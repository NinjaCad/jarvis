// Weather from Open-Meteo (free, no key). It only receives the place you pick.
import { Router } from "express";
import { places, weather } from "../../public/js/shared/feeds.js";
const cache = new Map();
export default {
  id: "weather",
  name: "Weather",
  panel: "weather",
  async status() { return { configured: true }; },
  router() {
    const r = Router();
    r.get("/places", async (req, res, next) => { try { res.json(await places(req.query.q)); } catch (e) { next(e); } });
    r.get("/now", async (req, res, next) => {
      const lat = Number(req.query.lat), lon = Number(req.query.lon), us = req.query.us === "1", k = `${lat},${lon},${us}`;
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return res.status(400).json({ error: "Pick a place first" });
      try {
        const c = cache.get(k);
        if (c && Date.now() - c.at < 10 * 60e3) return res.json(c.d);
        const d = await weather(lat, lon, us);
        cache.set(k, { at: Date.now(), d });
        res.json(d);
      } catch (e) { next(e); }
    });
    return r;
  },
};
