// Integration loader. Every file in this folder (except index.js and files
// starting with "_") is an integration module that default-exports:
//
//   {
//     id: "canvas",               // URL-safe id; routes mount at /api/int/<id>
//     name: "Canvas LMS",         // display name
//     panel: "canvas",            // which frontend panel renders it (public/js/panels/<panel>.js)
//     async status() { return { configured: true/false, ...anything } },
//     router(config) { return express.Router() }   // its API routes
//   }
//
// Copy _template.js to add a new one (Google Calendar, Spotify, Notion, ...).
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function loadIntegrations(app, config) {
  const files = (await fs.readdir(here)).filter((f) => f.endsWith(".js") && f !== "index.js" && !f.startsWith("_"));
  const loaded = [];
  for (const f of files) {
    try {
      const mod = (await import(pathToFileURL(path.join(here, f)).href)).default;
      if (!mod?.id) continue;
      app.use(`/api/int/${mod.id}`, mod.router(config));
      loaded.push(mod);
      console.log(`  integration loaded: ${mod.name}`);
    } catch (e) {
      console.error(`  integration ${f} failed to load:`, e.message);
    }
  }
  return loaded;
}
