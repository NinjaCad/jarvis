// The GitHub Pages version has no local server behind it. This answers the
// requests a plain web page can handle; everything private stays on the Mac.
import { polymarket, bitcoin, places, weather } from "./shared/feeds.js";
export const MAC_ONLY = "This star shows private things from your Mac, so it only works in the Jarvis app there.";

export async function webApi(path, { method = "GET", body } = {}) {
  const u = new URL(path, "http://x"), q = u.searchParams, p = u.pathname.replace(/^\/api\//, "");
  if (p === "int/weather/places") return places(q.get("q"));
  if (p === "int/weather/now") return weather(q.get("lat"), q.get("lon"), q.get("us") === "1");
  if (p === "int/markets/book") return { book: null, backtest: [] };
  if (p === "int/markets/live") return { polymarket: await polymarket().then((data) => ({ data }), (e) => ({ error: e.message })), kalshi: { error: "Kalshi doesn't allow websites to read its prices. It works in the Jarvis app on your Mac." } };
  if (p === "int/stocks/quotes") return { quotes: [await bitcoin("1d")], topError: null, webOnly: true };
  if (p === "int/stocks/chart" && q.get("symbol") === "BTC-USD") return bitcoin(q.get("range"));
  if (p.startsWith("brain/store/")) {
    const k = "jarvis-store-" + p.split("/").pop();
    if (method === "PUT") { localStorage.setItem(k, JSON.stringify(body.value ?? null)); return { ok: true }; }
    return { value: JSON.parse(localStorage.getItem(k) || "null") };
  }
  throw new Error(MAC_ONLY);
}
