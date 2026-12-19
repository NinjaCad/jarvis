// Quick-launch buttons shown in the header. Configure in .env:
//   QUICK_LINKS="Calendar|https://calendar.google.com;Master's Canvas|https://school.instructure.com"
// If QUICK_LINKS isn't set, sensible defaults are used.
import { Router } from "express";

export function quickLinks() {
  const raw = process.env.QUICK_LINKS;
  let links;
  if (raw) {
    links = raw
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const i = s.indexOf("|");
        return { label: s.slice(0, i).trim(), url: s.slice(i + 1).trim() };
      });
  } else {
    links = [{ label: "Calendar", url: "https://calendar.google.com/calendar/u/0/r" }];
    if (process.env.MASTERS_CANVAS_URL) links.push({ label: "Master's Canvas", url: process.env.MASTERS_CANVAS_URL });
    if (process.env.CANVAS_BASE_URL) links.push({ label: "Canvas", url: process.env.CANVAS_BASE_URL });
  }
  return links.filter((l) => l.label && /^https?:\/\//.test(l.url));
}

export function linksRouter() {
  const r = Router();
  r.get("/", (_req, res) => res.json(quickLinks()));
  return r;
}
