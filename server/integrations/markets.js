// Prediction markets. Reads your local paper-trading folder (positions.csv and
// backtest_results.txt), plus live prices from Polymarket's and
// Kalshi's public APIs.
// Read-only: there is no login and no way to place an order from here.
import { Router } from "express";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { existsSync, readdirSync } from "node:fs";
import { expandHome } from "../util.js";
import { polymarket, kalshi } from "../../public/js/shared/feeds.js";

const HOME = path.join(os.homedir(), "claude"), NAME = "prediction-market-trading";
// TRADING_DIR, else the usual folder, else its newest backup (shown as archived).
function dir() {
  if (process.env.TRADING_DIR) return path.resolve(expandHome(process.env.TRADING_DIR, os.homedir()));
  if (existsSync(path.join(HOME, NAME))) return path.join(HOME, NAME);
  try { const b = readdirSync(HOME).filter((f) => f.startsWith(NAME + "-backup")).sort().pop(); if (b) return path.join(HOME, b); } catch {}
  return path.join(HOME, NAME);
}
const read = (f) => fs.readFile(path.join(dir(), f), "utf8").catch((e) => { if (e.code === "ENOENT") return null; throw e; });

function csv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

async function book() {
  const text = await read("positions.csv");
  if (!text) return null;
  const rows = csv(text), now = Date.now(), sum = (a, f) => a.reduce((t, r) => t + (Number(f(r)) || 0), 0);
  const open = rows.filter((r) => r.status === "open"), done = rows.filter((r) => r.status === "won" || r.status === "lost");
  const ends = (r) => new Date(r.end).getTime();
  const byCent = Array.from({ length: 10 }, (_, i) => ({ cent: i + 1, n: 0 }));
  for (const r of open) { const b = byCent[Math.min(9, Math.max(0, Math.round(Number(r.yes_bid) * 100) - 1))]; b.n++; }
  let run = 0;
  return {
    open: open.length, stake: sum(open, (r) => r.stake),
    ifAllWin: sum(open, (r) => r.contracts * (1 - r.no_cost - r.fee_per_contract)),
    waiting: open.filter((r) => ends(r) < now).length,
    settled: done.length, won: done.filter((r) => r.status === "won").length, pnl: sum(done, (r) => r.pnl), settledStake: sum(done, (r) => r.stake),
    curve: done.sort((a, b) => a.settled_at.localeCompare(b.settled_at)).map((r) => (run += Number(r.pnl) || 0)),
    byCent,
    next: open.filter((r) => ends(r) >= now).sort((a, b) => ends(a) - ends(b)).slice(0, 8).map((r) => ({ title: r.title, end: r.end, yes: Number(r.yes_bid), no: Number(r.no_cost) })),
    lastScan: rows.reduce((m, r) => (r.opened_at > m ? r.opened_at : m), ""),
  };
}
async function backtest() {
  const text = await read("backtest_results.txt");
  if (!text) return [];
  return text.split(/^=== Entry /m).slice(1).map((s) => {
    const h = s.match(/^(\d+) day\(s\).*?: (\d+) bets/), m = s.match(/theta=0\.11 slip=1\.0c: avg return\/bet ([+-][\d.]+)%\s+95% CI \[([+-][\d.]+)%, ([+-][\d.]+)%\]/);
    return h && m ? { days: +h[1], bets: +h[2], ret: +m[1], lo: +m[2], hi: +m[3] } : null;
  }).filter(Boolean);
}
// Both feeds at once, shared by every open window, never asked more than every 10 seconds.
let live = { at: 0, data: null };
async function busiest() {
  if (Date.now() - live.at < 10e3) return live.data;
  const one = (f) => f().then((data) => ({ data }), (e) => ({ error: e.message }));
  live = { at: Date.now(), data: Promise.all([one(polymarket), one(kalshi)]).then(([p, k]) => ({ polymarket: p, kalshi: k })) };
  return live.data;
}

export default {
  id: "markets",
  name: "Prediction markets",
  panel: "markets",
  async status() { return { configured: (await read("positions.csv")) != null, dir: dir() }; },
  router() {
    const r = Router();
    r.get("/book", async (_q, res, next) => { try { const [b, t] = await Promise.all([book(), backtest()]); res.json({ book: b, backtest: t, dir: dir(), archived: /-backup/.test(dir()) }); } catch (e) { next(e); } });
    r.get("/live", async (_q, res, next) => { try { res.json(await busiest()); } catch (e) { next(e); } });
    return r;
  },
};
