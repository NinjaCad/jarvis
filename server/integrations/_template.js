// Template for a new integration. Copy to e.g. `spotify.js`, change the id,
// and add a matching panel at public/js/panels/<panel>.js.
// Files starting with "_" are not loaded.
import { Router } from "express";

export default {
  id: "example",
  name: "Example Integration",
  panel: "example",
  async status() {
    return { configured: !!process.env.EXAMPLE_TOKEN };
  },
  router(_config) {
    const r = Router();
    r.get("/hello", (_req, res) => res.json({ hello: "world" }));
    return r;
  },
};
