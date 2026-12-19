// Terminal panel: run a shell command and stream its output.
// This runs real commands as you, on your Mac. The server only listens on
// 127.0.0.1 and needs the access token, so only you can reach it.
import { Router } from "express";
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { ndjson, expandHome } from "./util.js";

export function shellRouter(config) {
  const r = Router();
  const shell = process.env.SHELL || (process.platform === "win32" ? "powershell.exe" : "/bin/zsh");

  r.post("/run", (req, res) => {
    const { command, cwd } = req.body || {};
    if (!command || typeof command !== "string") return res.status(400).json({ error: "command required" });

    let dir = path.resolve(expandHome(cwd, config.homeDir));
    if (!fs.existsSync(dir)) dir = config.homeDir;

    const out = ndjson(res);
    // Append `pwd` after the command so the panel can follow `cd`.
    const marker = "__JARVIS_CWD__";
    const wrapped = `${command}\n__jarvis_rc=$?; printf '\\n${marker}%s\\n' "$PWD"; exit $__jarvis_rc`;
    const child = spawn(shell, ["-lc", wrapped], { cwd: dir, env: process.env });

    let tail = "";
    child.stdout.on("data", (d) => {
      tail += d.toString();
      const idx = tail.lastIndexOf("\n" + marker);
      if (idx === -1) {
        // keep a little back in case the marker is split across chunks
        const keep = marker.length + 2;
        if (tail.length > keep) {
          out.send({ type: "stdout", data: tail.slice(0, -keep) });
          tail = tail.slice(-keep);
        }
      }
    });
    child.stderr.on("data", (d) => out.send({ type: "stderr", data: d.toString() }));
    child.on("close", (code) => {
      let newCwd = dir;
      const idx = tail.lastIndexOf(marker);
      if (idx !== -1) {
        newCwd = tail.slice(idx + marker.length).trim() || dir;
        tail = tail.slice(0, idx).replace(/\n$/, "");
      }
      if (tail) out.send({ type: "stdout", data: tail });
      out.send({ type: "exit", code, cwd: newCwd });
      out.end();
    });
    child.on("error", (e) => {
      out.send({ type: "stderr", data: String(e.message) });
      out.send({ type: "exit", code: -1, cwd: dir });
      out.end();
    });
    out.onClose(() => {
      if (child.exitCode === null) child.kill("SIGTERM");
    });
  });

  return r;
}
