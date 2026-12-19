// Stock and Bitcoin prices, no key needed.
//   Stock charts: Yahoo Finance's public chart feed (unofficial, may be delayed)
//   Biggest companies: Nasdaq's stock screener
//   Bitcoin: Coinbase Exchange's public market data
// Only ticker symbols are ever sent. Yahoo limits how often it can be asked, so
// requests go one at a time, results are kept for a while, and when it says
// "too many requests" Jarvis stops asking for 10 minutes and shows the last prices.
import { Router } from "express";
import { bitcoin, withChange } from "../../public/js/shared/feeds.js";

const RANGES = { "1d": "5m", "5d": "30m", "1mo": "1d", "6mo": "1d", "1y": "1wk", "5y": "1mo" };
const KEEP = { "1d": 55e3, "5d": 15 * 60e3 }; // others: an hour
const SYMBOL = /^[\^A-Z0-9.\-=]{1,12}$/;
const cache = new Map(), busy = new Map();

// Fresh copy if it's recent, else fetch; if that fails, the last good copy.
async function cached(key, ms, fn) {
  const c = cache.get(key);
  if (c && Date.now() - c.at < ms) return c.data;
  if (!busy.has(key)) busy.set(key, fn().then((data) => { cache.set(key, { at: Date.now(), data }); return data; }).finally(() => busy.delete(key)));
  try { return await busy.get(key); } catch (e) { if (c) return { ...c.data, stale: true }; throw e; }
}
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; personal-dashboard)", Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Object.assign(new Error(`Price feed answered ${r.status}`), { status: r.status });
  return r.json();
}

let line = Promise.resolve(), pausedUntil = 0;
const yahoo = (url) => (line = line.catch(() => {}).then(async () => {
  if (Date.now() < pausedUntil) throw new Error("Yahoo asked Jarvis to slow down. Prices will be back in a few minutes.");
  await new Promise((ok) => setTimeout(ok, 350));
  try { return await getJson(url); } catch (e) { if (e.status === 429) { pausedUntil = Date.now() + 10 * 60e3; e.message = "Yahoo asked Jarvis to slow down. Prices will be back in a few minutes."; } throw e; }
}));

async function stockChart(symbol, range) {
  const d = await yahoo(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${RANGES[range]}`);
  const x = d.chart?.result?.[0];
  if (!x) throw new Error(d.chart?.error?.description || `No data for ${symbol}`);
  const m = x.meta, closes = x.indicators?.quote?.[0]?.close || [];
  const points = (x.timestamp || []).map((t, i) => [t * 1000, closes[i]]).filter((p) => p[1] != null);
  // One day compares with the previous close, longer ranges with their first point.
  return withChange({ symbol, name: m.shortName || m.longName || symbol, price: m.regularMarketPrice, from: range === "1d" ? (m.previousClose ?? m.chartPreviousClose) : points[0]?.[1], high52: m.fiftyTwoWeekHigh, low52: m.fiftyTwoWeekLow, points });
}
const chart = (symbol, range) => cached(`${symbol}|${range}`, symbol === "BTC-USD" && range === "1d" ? 20e3 : KEEP[range] || 36e5, () => (symbol === "BTC-USD" ? bitcoin(range) : stockChart(symbol, range)));

// Five biggest US-listed companies, counting Alphabet's two share classes once.
// This list carries prices too, used when the chart feed is unavailable.
const top5 = () => cached("top5", 15 * 60e3, async () => {
  const d = await getJson("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=15&offset=0");
  const seen = new Set(), list = [], n = (s) => Number(String(s).replace(/[$,%]/g, ""));
  for (const r of d.data?.table?.rows || []) {
    const co = r.name.split(/[ ,.]/)[0];
    if (seen.has(co)) continue;
    seen.add(co);
    list.push({ symbol: r.symbol.trim().replace("/", "-"), name: r.name, cap: n(r.marketCap), price: n(r.lastsale), pct: n(r.pctchange) });
    if (list.length === 5) break;
  }
  if (list.length < 5) throw new Error("Couldn't get the list of biggest companies");
  return { list };
});

export default {
  id: "stocks",
  name: "Stocks",
  panel: "stocks",
  async status() { return { configured: true }; },
  router() {
    const r = Router();
    r.get("/quotes", async (req, res) => {
      let top = [], topError = null;
      try { top = (await top5()).list; } catch (e) { topError = e.message; }
      const extra = String(req.query.extra || "").split(",").filter((s) => SYMBOL.test(s)).slice(0, 20);
      const symbols = [...new Set(["^GSPC", ...top.map((t) => t.symbol), "BTC-USD", ...extra])];
      const quotes = await Promise.all(symbols.map((s) => chart(s, "1d").catch((e) => ({ symbol: s, ...top.find((t) => t.symbol === s), error: e.message }))));
      res.json({ quotes: quotes.map((q) => ({ ...q, cap: top.find((t) => t.symbol === q.symbol)?.cap || null })), topError });
    });
    r.get("/chart", async (req, res, next) => {
      const { symbol, range } = req.query;
      if (!SYMBOL.test(symbol || "") || !Object.hasOwn(RANGES, range)) return res.status(400).json({ error: "Unknown symbol or range" });
      try { res.json(await chart(symbol, range)); } catch (e) { next(e); }
    });
    return r;
  },
};
