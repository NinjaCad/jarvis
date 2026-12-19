// Assistant panel backend. Two engines:
//  - "cli": runs Claude Code (`claude -p ... --output-format stream-json`), which
//           already has file editing, shell, web, MCP, etc., and uses your Claude login.
//  - "api": calls the Anthropic API directly with a few local tools
//           (list/read files, and optionally run shell commands).
import { Router } from "express";
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { ndjson, expandHome } from "./util.js";

const SYSTEM_PROMPT = `You are JARVIS, a calm, witty, highly capable personal assistant living in a HUD dashboard on the user's own Mac.
Be concise and useful. Use Markdown for structure when it helps. You can see and act on the user's files and system through your tools.
Before doing anything destructive (deleting, overwriting, sending), say what you are about to do.`;

function findClaudeBin() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  // Common install spots (native installer, Homebrew, npm global), then the login shell's PATH.
  const home = os.homedir();
  const candidates = [
    path.join(home, ".local/bin/claude"),
    path.join(home, ".claude/local/claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    path.join(home, ".npm-global/bin/claude"),
  ];
  const found = candidates.find((c) => existsSync(c));
  if (found) return found;
  try {
    return execFileSync(process.env.SHELL || "/bin/zsh", ["-ilc", "command -v claude"], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop() || null;
  } catch {
    return null;
  }
}

export function claudeRouter(config) {
  const r = Router();
  const claudeBin = findClaudeBin();
  const requested = (process.env.CLAUDE_MODE || "auto").toLowerCase();
  const mode = requested === "auto" ? (claudeBin ? "cli" : "api") : requested;
  const model = process.env.CLAUDE_MODEL || "claude-opus-5-5";

  r.get("/status", (_req, res) => {
    res.json({
      mode,
      requested,
      claudeCodeFound: !!claudeBin,
      apiKeySet: !!process.env.ANTHROPIC_API_KEY,
      model: mode === "api" ? model : "Claude Code",
      permissionMode: process.env.CLAUDE_PERMISSION_MODE || "acceptEdits",
    });
  });

  r.post("/chat", async (req, res) => {
    const { message, sessionId, cwd } = req.body || {};
    if (!message) return res.status(400).json({ error: "message required" });
    const out = ndjson(res);
    let dir = path.resolve(expandHome(cwd, config.homeDir));
    try {
      await fs.access(dir);
    } catch {
      dir = config.homeDir;
    }
    try {
      if (mode === "cli") {
        if (!claudeBin) throw new Error("Claude Code isn't installed. Install it (npm i -g @anthropic-ai/claude-code) or set CLAUDE_MODE=api.");
        await runClaudeCode({ bin: claudeBin, message, sessionId, cwd: dir, out });
      } else {
        await runApi({ model, message, sessionId, cwd: dir, out, config });
      }
    } catch (e) {
      out.send({ type: "error", message: String(e.message || e) });
    }
    out.end();
  });

  r.post("/reset", (req, res) => {
    if (req.body?.sessionId) apiSessions.delete(req.body.sessionId);
    res.json({ ok: true });
  });

  return r;
}

// ---------------- Claude Code CLI engine ----------------
function runClaudeCode({ bin, message, sessionId, cwd, out }) {
  return new Promise((resolve) => {
    const args = [
      "-p", message,
      "--output-format", "stream-json",
      "--verbose",
      "--include-partial-messages",
      "--permission-mode", process.env.CLAUDE_PERMISSION_MODE || "acceptEdits",
      "--append-system-prompt", "You are running inside the user's JARVIS HUD dashboard. Keep replies concise and use Markdown.",
    ];
    if (sessionId) args.push("--resume", sessionId);

    const child = spawn(bin, args, { cwd, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let buf = "";
    let sawDelta = false;
    let stderr = "";

    const handle = (ev) => {
      switch (ev.type) {
        case "system":
          if (ev.subtype === "init") out.send({ type: "session", sessionId: ev.session_id, engine: "cli", model: ev.model });
          break;
        case "stream_event": {
          const e = ev.event;
          if (e?.type === "content_block_delta" && e.delta?.type === "text_delta") {
            sawDelta = true;
            out.send({ type: "text", text: e.delta.text });
          } else if (e?.type === "message_start") {
            sawDelta = false;
          }
          break;
        }
        case "assistant":
          for (const block of ev.message?.content || []) {
            if (block.type === "text" && !sawDelta) out.send({ type: "text", text: block.text });
            if (block.type === "tool_use") out.send({ type: "tool", name: block.name, input: block.input });
          }
          sawDelta = false;
          out.send({ type: "break" });
          break;
        case "result":
          out.send({
            type: "done",
            sessionId: ev.session_id,
            cost: ev.total_cost_usd,
            isError: ev.is_error,
            error: ev.is_error ? ev.result : undefined,
          });
          break;
      }
    };

    child.stdout.on("data", (d) => {
      buf += d.toString();
      let nl;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        try {
          handle(JSON.parse(line));
        } catch {
          /* ignore non-JSON lines */
        }
      }
    });
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("close", (code) => {
      if (code !== 0 && stderr) out.send({ type: "error", message: stderr.trim().slice(-2000) });
      resolve();
    });
    child.on("error", (e) => {
      out.send({ type: "error", message: e.message });
      resolve();
    });
    out.onClose(() => {
      if (child.exitCode === null) child.kill("SIGTERM");
    });
  });
}

// ---------------- Anthropic API engine ----------------
const apiSessions = new Map(); // sessionId -> messages[]
let anthropic = null;

const allowShell = () => process.env.JARVIS_API_ALLOW_SHELL === "true";

function apiTools() {
  const tools = [
    {
      name: "list_directory",
      description: "List files and folders in a directory on the user's Mac. Use ~ for the home folder.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { path: { type: "string", description: "Absolute path or ~/..." } },
        required: ["path"],
        additionalProperties: false,
      },
    },
    {
      name: "read_file",
      description: "Read a text file (first 200 KB) on the user's Mac.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
        additionalProperties: false,
      },
    },
  ];
  if (allowShell()) {
    tools.push({
      name: "run_command",
      description: "Run a shell command (zsh) on the user's Mac and return its output. Avoid destructive commands unless the user explicitly asked.",
      eager_input_streaming: true,
      input_schema: {
        type: "object",
        properties: { command: { type: "string" }, cwd: { type: "string" } },
        required: ["command"],
        additionalProperties: false,
      },
    });
  }
  return tools;
}

function validInput(name, input) {
  if (!input || typeof input !== "object") return false;
  if (name === "run_command") return typeof input.command === "string" && (input.cwd === undefined || typeof input.cwd === "string");
  return typeof input.path === "string";
}

async function execTool(name, input, ctx) {
  const resolveP = (p) => path.resolve(ctx.cwd, expandHome(p, ctx.config.homeDir));
  if (name === "list_directory") {
    const dir = resolveP(input.path);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.slice(0, 500).map((e) => (e.isDirectory() ? e.name + "/" : e.name)).join("\n") || "(empty)";
  }
  if (name === "read_file") {
    const fh = await fs.open(resolveP(input.path), "r");
    const buf = Buffer.alloc(200 * 1024);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    await fh.close();
    return buf.subarray(0, bytesRead).toString("utf8");
  }
  if (name === "run_command" && allowShell()) {
    return await new Promise((resolve) => {
      const child = spawn(process.env.SHELL || "/bin/zsh", ["-lc", input.command], {
        cwd: input.cwd ? resolveP(input.cwd) : ctx.cwd,
      });
      let o = "";
      child.stdout.on("data", (d) => (o += d));
      child.stderr.on("data", (d) => (o += d));
      const timer = setTimeout(() => child.kill("SIGTERM"), 120_000);
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve(`exit ${code}\n${o.slice(-50_000)}`);
      });
    });
  }
  throw new Error(`Unknown tool ${name}`);
}

async function runApi({ model, message, sessionId, cwd, out, config }) {
  if (!anthropic) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY or an `ant auth login` profile
  }
  const id = sessionId && apiSessions.has(sessionId) ? sessionId : crypto.randomUUID();
  const messages = apiSessions.get(id) || [];
  apiSessions.set(id, messages);
  out.send({ type: "session", sessionId: id, engine: "api", model });

  const startLen = messages.length;
  messages.push({ role: "user", content: message });
  try {
    await apiLoop({ model, messages, cwd, out, config });
  } catch (e) {
    // Roll back a failed turn (but keep complete tool exchanges' pairing intact).
    messages.length = startLen;
    throw e;
  }
  out.send({ type: "done", sessionId: id });
}

async function apiLoop({ model, messages, cwd, out, config }) {
  const Anthropic = anthropic.constructor;
  const system = `${SYSTEM_PROMPT}\nUser's home folder: ${os.homedir()}. Working folder: ${cwd}.${
    allowShell() ? "" : " You cannot run shell commands in this mode; suggest commands for the user's Terminal panel instead."
  }`;

  let jsonRetries = 0;
  for (let turn = 0; turn < 25; turn++) {
    const stream = anthropic.beta.messages.stream({
      model,
      max_tokens: 64000,
      system,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools: apiTools(),
      messages,
    });
    stream.on("text", (t) => out.send({ type: "text", text: t }));
    out.onClose(() => stream.abort());

    let msg;
    try {
      msg = await stream.finalMessage();
      jsonRetries = 0;
    } catch (err) {
      if (out.closed) return;
      if (err instanceof Anthropic.APIError || jsonRetries++ >= 2) throw err;
      continue;
    }

    messages.push({ role: "assistant", content: msg.content });
    out.send({ type: "break" });

    if (msg.stop_reason === "refusal") {
      out.send({ type: "error", message: "Claude declined this request." });
      break;
    }
    if (msg.stop_reason === "pause_turn") continue;
    const toolUses = msg.content.filter((b) => b.type === "tool_use");
    if (msg.stop_reason === "max_tokens" && toolUses.length) throw new Error("Response was cut off (max_tokens).");
    if (msg.stop_reason !== "tool_use" || toolUses.length === 0) break;

    const results = [];
    for (const tu of toolUses) {
      out.send({ type: "tool", name: tu.name, input: tu.input });
      if (!validInput(tu.name, tu.input)) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: JSON.stringify({ INVALID_JSON: JSON.stringify(tu.input) }) });
        continue;
      }
      try {
        results.push({ type: "tool_result", tool_use_id: tu.id, content: String(await execTool(tu.name, tu.input, { cwd, config })) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: String(e.message || e) });
      }
    }
    messages.push({ role: "user", content: results });
  }
}
