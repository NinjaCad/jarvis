// Jarvis Hub - local server.
// Binds to 127.0.0.1 only and requires a per-launch access token, so other
// websites and other machines can't talk to it.
import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { spawn } from "node:child_process";

import { systemRouter } from "./system.js";
import { filesRouter } from "./files.js";
import { shellRouter } from "./shell.js";
import { claudeRouter } from "./claude.js";
import { linksRouter } from "./links.js";
import { brainRouter } from "./brain.js";
import { loadIntegrations } from "./integrations/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 7777);
const HOST = "127.0.0.1";
const TOKEN = process.env.JARVIS_TOKEN || crypto.randomBytes(18).toString("base64url");

export const config = {
  homeDir: process.env.JARVIS_HOME_DIR || os.homedir(),
};

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "5mb" }));

// Block DNS-rebinding: only accept requests addressed to localhost.
app.use((req, res, next) => {
  const host = (req.headers.host || "").split(":")[0];
  if (host !== "127.0.0.1" && host !== "localhost") return res.status(403).send("Forbidden host");
  next();
});

// Static UI (no secrets in it).
app.use(express.static(path.join(here, "..", "public")));
// Apple's rounded system font, read from this Mac (it can't be shipped with the app).
app.get("/sysfont/rounded.ttf", (_req, res) => res.sendFile("/System/Library/Fonts/SFNSRounded.ttf", (e) => e && !res.headersSent && res.status(404).end()));

// Everything under /api needs the token.
app.use("/api", (req, res, next) => {
  const supplied = req.get("x-jarvis-token") || req.query.token;
  const ok =
    typeof supplied === "string" &&
    supplied.length === TOKEN.length &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(TOKEN));
  if (!ok) return res.status(401).json({ error: "Missing or bad access token. Use the link printed in the terminal." });
  next();
});

app.use("/api/system", systemRouter());
app.use("/api/files", filesRouter(config));
app.use("/api/shell", shellRouter(config));
app.use("/api/claude", claudeRouter(config));
app.use("/api/links", linksRouter());
app.use("/api/brain", brainRouter(config));

const integrations = await loadIntegrations(app, config);
app.get("/api/integrations", async (_req, res) => {
  const list = await Promise.all(
    integrations.map(async (i) => ({
      id: i.id,
      name: i.name,
      panel: i.panel,
      weight: i.weight ?? 1,
      column: i.column || "left",
      ...(await i.status().catch((e) => ({ configured: false, error: String(e.message || e) }))),
    })),
  );
  res.json(list);
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: String(err.message || err) });
});

// Open the dashboard: its own Chrome app window if Chrome is installed
// (OPEN_MODE=app, the default), otherwise a normal browser tab.
function openWindow(url) {
  if (process.platform !== "darwin") return;
  const chrome = "/Applications/Google Chrome.app";
  const args =
    (process.env.OPEN_MODE || "app") === "app" && fs.existsSync(chrome)
      ? ["-na", "Google Chrome", "--args", `--app=${url}`, "--new-window", "--window-size=1600,1000"]
      : [url];
  spawn("open", args, { stdio: "ignore", detached: true }).unref();
}

const stateDir = process.env.JARVIS_STATE_DIR || path.join(here, "..", ".jarvis");
const server = app.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/?token=${TOKEN}`;
  // Remember this instance so the launcher can stop it before starting a new one.
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(path.join(stateDir, "pid"), String(process.pid));
    fs.writeFileSync(path.join(stateDir, "url"), url, { mode: 0o600 });
  } catch {}
  console.log("\n  J.A.R.V.I.S. hub online");
  console.log(`  Open: ${url}\n`);
  if ((process.env.OPEN_BROWSER ?? "true") !== "false") openWindow(url);
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`\n  Port ${PORT} is already in use (probably an older Jarvis).`);
    console.error(`  Stop it with:  lsof -ti tcp:${PORT} | xargs kill   or set PORT in .env\n`);
    process.exit(1);
  }
  throw e;
});
const cleanup = () => {
  try {
    if (fs.readFileSync(path.join(stateDir, "pid"), "utf8") === String(process.pid)) {
      fs.unlinkSync(path.join(stateDir, "pid"));
      fs.rmSync(path.join(stateDir, "url"), { force: true });
    }
  } catch {}
  process.exit(0);
};
process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);
