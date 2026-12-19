// File explorer API: list folders, read text files, open/reveal in Finder.
import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { expandHome } from "./util.js";

const MAX_READ = 1024 * 1024; // 1 MB preview cap

export function filesRouter(config) {
  const r = Router();
  const resolve = (p) => path.resolve(expandHome(p, config.homeDir));

  r.get("/list", async (req, res, next) => {
    try {
      const dir = resolve(req.query.path);
      const showHidden = req.query.hidden === "1";
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const items = await Promise.all(
        entries
          .filter((e) => showHidden || !e.name.startsWith("."))
          .map(async (e) => {
            const full = path.join(dir, e.name);
            let size = null, mtime = null;
            try {
              const s = await fs.stat(full);
              size = s.size;
              mtime = s.mtimeMs;
            } catch {}
            return { name: e.name, path: full, dir: e.isDirectory(), size, mtime };
          }),
      );
      items.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
      res.json({ path: dir, parent: path.dirname(dir), items });
    } catch (e) {
      next(e);
    }
  });

  // Google Drive for Mac keeps each account in its own folder here.
  r.get("/drives", async (_req, res) => {
    const base = path.join(config.homeDir, "Library", "CloudStorage");
    const names = (await fs.readdir(base).catch(() => [])).filter((n) => n.startsWith("GoogleDrive-"));
    res.json(names.map((n) => ({ email: n.slice(12), path: path.join(base, n, "My Drive") })));
  });

  r.get("/read", async (req, res, next) => {
    try {
      const file = resolve(req.query.path);
      const s = await fs.stat(file);
      if (s.isDirectory()) return res.status(400).json({ error: "That's a folder." });
      const fh = await fs.open(file, "r");
      const buf = Buffer.alloc(Math.min(s.size, MAX_READ));
      await fh.read(buf, 0, buf.length, 0);
      await fh.close();
      const binary = buf.subarray(0, 8000).includes(0);
      res.json({
        path: file,
        size: s.size,
        truncated: s.size > MAX_READ,
        binary,
        content: binary ? null : buf.toString("utf8"),
      });
    } catch (e) {
      next(e);
    }
  });

  // Open with the default app, or reveal in Finder.
  r.post("/open", async (req, res, next) => {
    try {
      const target = resolve(req.body.path);
      await fs.access(target);
      const args = req.body.reveal ? ["-R", target] : [target];
      const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
      spawn(opener, process.platform === "darwin" ? args : [target], { stdio: "ignore", detached: true }).unref();
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  return r;
}
