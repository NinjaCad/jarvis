// Claude usage: reads Claude Code's local session logs (~/.claude/projects/**/*.jsonl)
// and totals tokens per 5-hour window, per day, per model and per project.
// Nothing leaves your Mac. Cost is an estimate at API list prices; on a Pro/Max
// plan you aren't billed this, but it shows how much you're using.
//
// .env (all optional):
//   CLAUDE_USAGE_DIRS=~/.claude,~/.config/claude   where Claude Code keeps its logs
//   CLAUDE_USAGE_BLOCK_TOKENS=...                  your own 5-hour token budget, to draw a meter
import { Router } from "express";
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import readline from "node:readline";
import path from "node:path";
import os from "node:os";
import { expandHome } from "../util.js";

const DAY = 864e5;
const BLOCK = 5 * 36e5;
const KEEP_DAYS = 30;

// USD per million tokens: [input, output]. Cache writes cost 1.25x input (2x for 1-hour
// cache), cache reads 0.1x.
const PRICES = [
  [/fable-5-2|mythos-5-2/, 8, 40],
  [/fable|mythos/, 10, 50],
  [/opus-5-5/, 4, 20],
  [/opus-4-[01]|opus-4-2025|claude-3-opus/, 15, 75],
  [/opus/, 5, 25],
  [/sonnet-4-6|sonnet-4-5|sonnet-4-2|sonnet-4-0|sonnet-4-2025|3-[57]-sonnet/, 3, 15],
  [/sonnet/, 2, 10],
  [/haiku-5/, 0.1, 0.5],
  [/haiku-4/, 1, 5],
  [/haiku/, 0.8, 4],
];
const price = (model) => PRICES.find(([re]) => re.test(model)) || [null, 5, 25];
function cost(e) {
  const [, i, o] = price(e.model);
  return (e.in * i + e.out * o + (e.cw - e.cw1h) * i * 1.25 + e.cw1h * i * 2 + e.cr * i * 0.1) / 1e6;
}
const prettyModel = (m) =>
  m
    .replace(/^claude-/, "")
    .replace(/-\d{8}$/, "")
    .replace(/^(\w+)-(\d+)-(\d+)$/, "$1 $2.$3")
    .replace(/^(\w+)-(\d+)$/, "$1 $2")
    .replace(/^\w/, (c) => c.toUpperCase());

const dirs = () =>
  (process.env.CLAUDE_USAGE_DIRS || process.env.CLAUDE_CONFIG_DIR || "~/.claude,~/.config/claude")
    .split(",")
    .map((d) => path.join(expandHome(d.trim(), os.homedir()), "projects"));

async function listLogs() {
  const out = [];
  async function walk(d, depth) {
    let ents;
    try {
      ents = await fs.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory() && depth < 4) await walk(p, depth + 1);
      else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(p);
    }
  }
  for (const d of dirs()) await walk(d, 0);
  return out;
}

// Per-file cache so a refresh only re-reads logs that changed.
const fileCache = new Map(); // path -> { mtimeMs, size, entries }

async function parseFile(file, since) {
  const entries = [];
  const fallbackProject = path.basename(path.dirname(file)).replace(/^-/, "").split("-").pop();
  const rl = readline.createInterface({ input: createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"usage"')) continue;
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    const u = j.message?.usage;
    const model = j.message?.model;
    if (!u || !model || model === "<synthetic>" || !j.timestamp) continue;
    const ts = Date.parse(j.timestamp);
    if (!(ts >= since)) continue;
    entries.push({
      ts,
      key: j.message.id && j.requestId ? `${j.message.id}:${j.requestId}` : null,
      model,
      project: j.cwd ? path.basename(j.cwd) : fallbackProject,
      in: u.input_tokens || 0,
      out: u.output_tokens || 0,
      cw: u.cache_creation_input_tokens || 0,
      cw1h: Math.min(u.cache_creation?.ephemeral_1h_input_tokens || 0, u.cache_creation_input_tokens || 0),
      cr: u.cache_read_input_tokens || 0,
      logged: typeof j.costUSD === "number" ? j.costUSD : null,
    });
  }
  return entries;
}

async function collect() {
  const since = Date.now() - KEEP_DAYS * DAY;
  const files = await listLogs();
  const seen = new Set(files);
  for (const k of fileCache.keys()) if (!seen.has(k)) fileCache.delete(k);
  for (const f of files) {
    let st;
    try {
      st = await fs.stat(f);
    } catch {
      continue;
    }
    if (st.mtimeMs < since) continue;
    const c = fileCache.get(f);
    if (c && c.mtimeMs === st.mtimeMs && c.size === st.size) continue;
    try {
      fileCache.set(f, { mtimeMs: st.mtimeMs, size: st.size, entries: await parseFile(f, since) });
    } catch {}
  }
  const keys = new Set();
  const all = [];
  for (const { entries } of fileCache.values())
    for (const e of entries) {
      if (e.ts < since) continue;
      if (e.key) {
        if (keys.has(e.key)) continue;
        keys.add(e.key);
      }
      all.push(e);
    }
  all.sort((a, b) => a.ts - b.ts);
  return { all, files: files.length };
}

const tokens = (e) => e.in + e.out + e.cw + e.cr;
function sum(list) {
  const t = { tokens: 0, input: 0, output: 0, cacheWrite: 0, cacheRead: 0, cost: 0, messages: list.length };
  for (const e of list) {
    t.tokens += tokens(e);
    t.input += e.in;
    t.output += e.out;
    t.cacheWrite += e.cw;
    t.cacheRead += e.cr;
    t.cost += e.logged ?? cost(e);
  }
  t.cost = Math.round(t.cost * 100) / 100;
  return t;
}
function groupTop(list, by, n) {
  const m = new Map();
  for (const e of list) {
    const k = by(e);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(e);
  }
  return [...m]
    .map(([name, l]) => ({ name, ...sum(l) }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, n);
}

// 5-hour windows the way Claude's plan limits count them: a window starts at the
// hour of your first message and lasts 5 hours; a gap of 5h+ starts a new one.
function currentBlock(all, now) {
  let start = null;
  let last = -Infinity;
  for (const e of all) {
    if (start === null || e.ts - start >= BLOCK || e.ts - last >= BLOCK) {
      start = Math.floor(e.ts / 36e5) * 36e5;
    }
    last = e.ts;
  }
  if (start === null || now - start >= BLOCK || now - last >= BLOCK) return null;
  const list = all.filter((e) => e.ts >= start);
  const s = sum(list);
  const mins = Math.max(1, (now - start) / 6e4);
  return { start, end: start + BLOCK, ...s, burnPerMin: Math.round(s.tokens / mins) };
}

function largestPastBlock(all) {
  let best = 0;
  let start = null;
  let last = -Infinity;
  let acc = 0;
  for (const e of all) {
    if (start === null || e.ts - start >= BLOCK || e.ts - last >= BLOCK) {
      best = Math.max(best, acc);
      start = Math.floor(e.ts / 36e5) * 36e5;
      acc = 0;
    }
    acc += tokens(e);
    last = e.ts;
  }
  return Math.max(best, acc);
}

let cache = { at: 0, data: null };
async function summary(force) {
  if (!force && cache.data && Date.now() - cache.at < 30e3) return cache.data;
  const now = Date.now();
  const { all, files } = await collect();
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const from = midnight.getTime() - i * DAY;
    const l = all.filter((e) => e.ts >= from && e.ts < from + DAY);
    const s = sum(l);
    days.push({ date: new Date(from).toISOString().slice(0, 10), tokens: s.tokens, cost: s.cost });
  }
  const week = all.filter((e) => e.ts >= midnight.getTime() - 6 * DAY);
  const budget = Number(process.env.CLAUDE_USAGE_BLOCK_TOKENS) || null;
  const data = {
    files,
    block: currentBlock(all, now),
    blockBudget: budget,
    biggestBlock: largestPastBlock(all),
    today: sum(all.filter((e) => e.ts >= midnight.getTime())),
    week: sum(week),
    month: sum(all),
    days,
    models: groupTop(week, (e) => prettyModel(e.model), 4),
    projects: groupTop(week, (e) => e.project, 4),
    lastActivity: all.length ? all[all.length - 1].ts : null,
    updated: now,
  };
  cache = { at: now, data };
  return data;
}

export default {
  id: "claude-usage",
  name: "Claude Usage",
  panel: "claude-usage",
  column: "right",
  weight: 1,
  async status() {
    const files = await listLogs();
    return { configured: files.length > 0, logs: files.length };
  },
  router() {
    const r = Router();
    r.get("/summary", async (req, res, next) => {
      try {
        res.json(await summary(req.query.refresh === "1"));
      } catch (e) {
        next(e);
      }
    });
    return r;
  },
};
