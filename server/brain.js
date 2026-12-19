// Second brain storage. Notes are plain Markdown files in a vault folder that
// Obsidian can open as it is (VAULT_DIR in .env, default ./vault). Flashcards
// and the stock watchlist are small JSON files in ./data.
import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expandHome } from "./util.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEYS = new Set(["flashcards", "watchlist", "weather"]);

const SEED = {
  "CLAUDE.md": "# How to use this vault\n\nThis is Caedmon's second brain: plain Markdown notes, kept flat (no deep folders).\n\n- Link notes by putting their name in double square brackets, like the links in [[Home]].\n- Daily notes are named YYYY-MM-DD.\n- Read [[Home]] first, then only the notes a question needs.\n- Never delete a note. Add to it.\n",
  "Home.md": "# Home\n\n- [[School]]\n- [[YouTube]]\n- [[Trading]]\n- [[Ideas]]\n",
  "School.md": "# School\n\nBack to [[Home]].\n",
  "YouTube.md": "# YouTube\n\nChristian Theology Animations and CarterPCs Animated. Video ideas go in [[Ideas]].\n",
  "Trading.md": "# Trading\n\nPaper trading on Polymarket US (fake money): `~/claude/prediction-market-trading`.\n",
  "Ideas.md": "# Ideas\n\nFor [[YouTube]], [[School]] and everything else.\n",
};

export function brainRouter(config) {
  const r = Router();
  const vault = path.resolve(expandHome(process.env.VAULT_DIR || path.join(root, "vault"), config.homeDir));
  const data = path.join(root, "data");
  const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

  const fileFor = (name) => {
    const clean = String(name || "").replace(/\.md$/i, "").trim();
    const full = path.resolve(vault, clean + ".md");
    if (!clean || clean.length > 160 || !full.startsWith(vault + path.sep) || clean.split("/").some((p) => p.startsWith("."))) throw new Error("That note name won't work.");
    return full;
  };
  const write = async (file, text) => { // never leave a half-written file
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file + ".tmp", text);
    await fs.rename(file + ".tmp", file);
  };
  async function seed() {
    try { await fs.access(vault); } catch {
      await fs.mkdir(vault, { recursive: true });
      for (const [f, t] of Object.entries(SEED)) await fs.writeFile(path.join(vault, f), t);
    }
  }
  async function walk(dir, out = []) {
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, out);
      else if (e.name.endsWith(".md")) out.push(full);
      if (out.length >= 2000) break;
    }
    return out;
  }

  r.get("/notes", wrap(async (_req, res) => {
    await seed();
    const notes = await Promise.all((await walk(vault)).map(async (f) => {
      const [text, st] = await Promise.all([fs.readFile(f, "utf8"), fs.stat(f)]);
      return { name: path.relative(vault, f).replace(/\.md$/, ""), mtime: st.mtimeMs, links: [...new Set([...text.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim()))] };
    }));
    notes.sort((a, b) => b.mtime - a.mtime);
    res.json({ vault, notes });
  }));
  r.get("/note", wrap(async (req, res) => {
    const text = await fs.readFile(fileFor(req.query.name), "utf8").catch((e) => { if (e.code === "ENOENT") return null; throw e; });
    res.json({ text });
  }));
  r.put("/note", wrap(async (req, res) => {
    if (typeof req.body.text !== "string") return res.status(400).json({ error: "text required" });
    await write(fileFor(req.body.name), req.body.text);
    res.json({ ok: true });
  }));
  // Quick capture: add one line to a note (today's daily note by default).
  r.post("/append", wrap(async (req, res) => {
    const file = fileFor(req.body.name), line = String(req.body.line || "").trim();
    if (!line) return res.status(400).json({ error: "Nothing to add" });
    const old = await fs.readFile(file, "utf8").catch(() => `# ${path.basename(file, ".md")}\n\n`);
    await write(file, old.replace(/\n*$/, "\n") + `- ${line}\n`);
    res.json({ ok: true });
  }));

  r.get("/store/:key", wrap(async (req, res) => {
    if (!KEYS.has(req.params.key)) return res.status(404).json({ error: "Unknown store" });
    const t = await fs.readFile(path.join(data, req.params.key + ".json"), "utf8").catch((e) => { if (e.code === "ENOENT") return "null"; throw e; });
    res.json({ value: JSON.parse(t) });
  }));
  r.put("/store/:key", wrap(async (req, res) => {
    if (!KEYS.has(req.params.key)) return res.status(404).json({ error: "Unknown store" });
    await write(path.join(data, req.params.key + ".json"), JSON.stringify(req.body.value ?? null, null, 1));
    res.json({ ok: true });
  }));
  return r;
}
