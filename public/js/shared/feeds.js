// Public, key-free data feeds. Used by the local server and, where the service
// allows it, straight from the browser on the GitHub Pages version.
async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`);
  return r.json();
}

// ---- prediction markets ----
// Markets that are all but settled aren't interesting to watch.
const undecided = (p) => p > 0.01 && p < 0.99;
export async function polymarket() {
  const events = await getJson("https://gamma-api.polymarket.com/events?limit=24&active=true&closed=false&order=volume24hr&ascending=false");
  return events.map((e) => {
    const top = (e.markets || []).filter((m) => !m.closed).map((m) => {
      try { return { label: m.groupItemTitle || JSON.parse(m.outcomes)[0], p: Number(JSON.parse(m.outcomePrices)[0]), v: Number(m.volume24hr) || 0 }; } catch { return null; }
    }).filter((m) => m && undecided(m.p)).sort((a, b) => b.v - a.v)[0]; // the most traded outcome
    return { id: "pm" + e.id, title: e.title, url: `https://polymarket.com/event/${encodeURIComponent(e.slug)}`, volume: Number(e.volume24hr) || 0, unit: "$", ...top };
  }).filter((e) => e.p != null).slice(0, 12);
}
// Kalshi has no "busiest" list, so count the most recent trades and look those markets up.
export async function kalshi() {
  const api = "https://api.elections.kalshi.com/trade-api/v2/markets";
  const { trades = [] } = await getJson(`${api}/trades?limit=1000`);
  const money = {};
  for (const t of trades) if (!t.ticker.startsWith("KXMVE")) money[t.ticker] = (money[t.ticker] || 0) + Number(t.count_fp) * Number(t.yes_price_dollars);
  const top = Object.entries(money).sort((a, b) => b[1] - a[1]).slice(0, 30).map(([t]) => t);
  if (!top.length) return [];
  const { markets = [] } = await getJson(`${api}?tickers=${top.map(encodeURIComponent).join(",")}`);
  return markets.map((m) => {
    const bid = Number(m.yes_bid_dollars), ask = Number(m.yes_ask_dollars);
    return { id: m.ticker, title: m.title, label: m.yes_sub_title || "Yes", p: bid && ask ? (bid + ask) / 2 : Number(m.last_price_dollars), url: `https://kalshi.com/markets/${encodeURIComponent(m.event_ticker.split("-")[0].toLowerCase())}`, volume: Number(m.volume_24h_fp) || 0, unit: "contracts" };
  }).filter((m) => undecided(m.p)).sort((a, b) => money[b.id] - money[a.id]).slice(0, 12);
}

// ---- Bitcoin (Coinbase Exchange) ----
export const withChange = (o) => ({ ...o, change: o.from ? o.price - o.from : null, pct: o.from ? ((o.price - o.from) / o.from) * 100 : null });
export async function bitcoin(range) {
  const [days, step] = { "1d": [1, 300], "5d": [5, 3600], "1mo": [30, 21600], "6mo": [182, 86400], "1y": [365, 86400], "5y": [1826, 86400] }[range];
  const end = Date.now(), span = 290 * step * 1000;
  let rows = [];
  for (let a = end - days * 864e5; a < end; a += span) {
    const b = Math.min(end, a + span);
    rows.push(...(await getJson(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=${step}&start=${new Date(a).toISOString()}&end=${new Date(b).toISOString()}`)));
  }
  rows.sort((p, q) => p[0] - q[0]);
  if (!rows.length) throw new Error("No Bitcoin data");
  const thin = Math.ceil(rows.length / 300);
  return withChange({ symbol: "BTC-USD", name: "Bitcoin", price: rows.at(-1)[4], from: rows[0][3], points: rows.filter((_, i) => i % thin === 0 || i === rows.length - 1).map((r) => [r[0] * 1000, r[4]]) });
}

// ---- weather (Open-Meteo) ----
export async function places(q) {
  const d = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=6&name=${encodeURIComponent(String(q || "").slice(0, 80))}`);
  return (d.results || []).map((p) => ({ name: [p.name, p.admin1, p.country_code].filter(Boolean).join(", "), lat: p.latitude, lon: p.longitude, us: p.country_code === "US" }));
}
export function weather(lat, lon, us) {
  return getJson(`https://api.open-meteo.com/v1/forecast?latitude=${Number(lat)}&longitude=${Number(lon)}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day&hourly=temperature_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&forecast_days=7&forecast_hours=24&timezone=auto${us ? "&temperature_unit=fahrenheit&wind_speed_unit=mph" : ""}`);
}
