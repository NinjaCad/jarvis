// Calendars, read-only, through their private iCal links (no login, no tokens).
// .env:  CALENDAR_FEEDS="Personal|https://...ics;Canvas|https://...ics"
// Treat those links like passwords; they never leave this server.
import { Router } from "express";
import ical from "node-ical";

const feeds = () => (process.env.CALENDAR_FEEDS || "").split(";").map((s) => { const i = s.indexOf("|"); return { name: s.slice(0, i).trim(), url: s.slice(i + 1).trim() }; }).filter((f) => f.name && /^https:\/\//.test(f.url));
let cache = { at: 0, data: null };

async function read(feed, from, to) {
  const r = await fetch(feed.url, { signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`${feed.name} calendar answered ${r.status}`);
  const out = [];
  for (const e of Object.values(await ical.async.parseICS(await r.text()))) {
    if (e?.type !== "VEVENT" || e.status === "CANCELLED" || !e.start) continue;
    const text = (v) => String(v?.val ?? v ?? "");
    try {
      for (const x of ical.expandRecurringEvent(e, { from, to })) {
        out.push({ title: text(x.summary) || "(busy)", start: x.start.toISOString(), end: x.end?.toISOString() || null, allDay: !!x.isFullDay, place: text(e.location), from: feed.name });
      }
    } catch {} // one malformed event shouldn't hide the rest
  }
  return out;
}
async function events() {
  if (cache.data && Date.now() - cache.at < 5 * 60e3) return cache.data;
  const from = new Date(Date.now() - 62 * 864e5), to = new Date(Date.now() + 190 * 864e5);
  const got = await Promise.allSettled(feeds().map((f) => read(f, from, to)));
  const data = {
    names: feeds().map((f) => f.name),
    events: got.flatMap((g) => g.value || []).sort((a, b) => a.start.localeCompare(b.start)),
    // Never include the link itself in an error.
    errors: got.flatMap((g, i) => (g.reason ? [/answered/.test(g.reason.message) ? g.reason.message : `${feeds()[i].name} calendar couldn't be read`] : [])),
  };
  cache = { at: data.errors.length ? Date.now() - 4 * 60e3 : Date.now(), data };
  return data;
}

export default {
  id: "calendar",
  name: "Calendars",
  panel: "calendar",
  async status() { return { configured: feeds().length > 0 }; },
  router() {
    const r = Router();
    r.get("/events", async (req, res, next) => {
            if (req.query.refresh === "1") cache.at = 0;
      try { res.json(await events()); } catch (e) { next(e); }
    });
    return r;
  },
};
