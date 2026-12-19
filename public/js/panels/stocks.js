// Stocks star: S&P 500, the five biggest companies, Bitcoin, and your own extras.
const RANGES = [["1d", "1D"], ["5d", "5D"], ["1mo", "1M"], ["6mo", "6M"], ["1y", "1Y"], ["5y", "5Y"]];
const price = (n) => (n == null ? "--" : n.toLocaleString([], { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const move = (p) => (p == null ? `<span class="muted">--</span>` : `<span class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "▲" : "▼"} ${Math.abs(p).toFixed(2)}%</span>`);
const cap = (n) => (n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : `$${(n / 1e9).toFixed(0)}B`);
const label = (s) => ({ "^GSPC": "S&P 500", "BTC-USD": "Bitcoin" })[s] || s;
const path = (pts, W, H, pad = 2) => {
  const v = pts.map((p) => p[1]), lo = Math.min(...v), k = Math.max(...v) - lo || 1;
  return pts.map((p, i) => `${((i / Math.max(1, pts.length - 1)) * W).toFixed(1)},${(H - pad - ((p[1] - lo) / k) * (H - 2 * pad)).toFixed(1)}`).join(" ");
};

export default {
  mount(el, info, { api, esc, frame, meta, toast, onShow, isOpen }) {
    const { body, tools } = frame(el, "", `${RANGES.map(([k, l]) => `<button data-r="${k}">${l}</button>`).join("")}<button class="re">↻</button>`);
    body.innerHTML = `<div class="st-main" id="st-main"></div><div class="st-list" id="st-list"></div>
      <form class="inline" id="st-add"><input placeholder="add a ticker, e.g. TSLA" maxlength="12" aria-label="Add a ticker" /><button>Add</button></form>
      <div class="foot">Stocks: Yahoo Finance, refreshed every minute while open, may be delayed. Biggest five: Nasdaq. Bitcoin: Coinbase, last 24 hours.</div>`;
    const main = body.querySelector("#st-main"), list = body.querySelector("#st-list");
    let sel = "^GSPC", range = "1d", extra = [], quotes = [], req = 0;
    const save = () => api("/api/brain/store/watchlist", { method: "PUT", body: { value: extra } }).catch((e) => toast(e.message));

    async function chart() {
      const id = ++req;
      tools.querySelectorAll("[data-r]").forEach((b) => b.classList.toggle("active", b.dataset.r === range));
      list.querySelectorAll("[data-s]").forEach((b) => b.classList.toggle("active", b.dataset.s === sel));
      let q;
      try { q = await api(`/api/int/stocks/chart?symbol=${encodeURIComponent(sel)}&range=${range}`); }
      catch (e) { if (id === req) main.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; return; }
      if (id !== req) return;
      const up = q.pct >= 0, pts = q.points.length > 1 ? path(q.points, 600, 170, 8) : "";
      const t = (p) => p && new Date(p[0]).toLocaleString([], range === "1d" ? { hour: "numeric", minute: "2-digit" } : range === "5d" ? { weekday: "short" } : { month: "short", day: "numeric", year: range === "5y" || range === "1y" ? "numeric" : undefined });
      main.innerHTML = `<div class="st-top"><div><span>${esc(label(sel))}</span><b>${price(q.price)}</b></div><div class="r">${move(q.pct)}<small>${RANGES.find((r) => r[0] === range)[1]}${q.high52 ? ` · 52w ${price(q.low52)} – ${price(q.high52)}` : ""}${q.stale ? " · last known" : ""}</small></div></div>
        <div class="st-chart ${up ? "up" : "down"}"><svg viewBox="0 0 600 170" preserveAspectRatio="none">${pts ? `<polygon points="0,170 ${pts} 600,170"/><polyline points="${pts}"/>` : ""}</svg><u></u><output></output></div>
        <div class="axis"><span>${t(q.points[0]) || ""}</span><span>${t(q.points.at(-1)) || ""}</span></div>`;
      const box = main.querySelector(".st-chart"), cur = box.querySelector("u"), out = box.querySelector("output");
      box.onpointermove = (e) => {
        const r = box.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), p = q.points[Math.round(f * (q.points.length - 1))];
        if (!p) return;
        cur.style.left = f * 100 + "%";
        out.textContent = `${price(p[1])}  ${new Date(p[0]).toLocaleString([], { month: "short", day: "numeric", ...(range === "1d" || range === "5d" ? { hour: "numeric", minute: "2-digit" } : { year: "numeric" }) })}`;
      };
    }
    function draw() {
      list.innerHTML = quotes.map((q) => `<button data-s="${esc(q.symbol)}" class="${q.symbol === sel ? "active" : ""}" title="${esc(q.name || q.error)}">
        <b>${esc(label(q.symbol))}</b><small>${q.cap ? cap(q.cap) : extra.includes(q.symbol) ? `<i data-x="${esc(q.symbol)}" title="Remove">remove</i>` : ""}</small>
        <svg class="${q.pct >= 0 ? "up" : "down"}" viewBox="0 0 80 22" preserveAspectRatio="none">${q.points?.length > 1 ? `<polyline points="${path(q.points, 80, 22)}"/>` : ""}</svg>
        <span>${q.price == null ? "no data" : price(q.price)}</span>${move(q.pct)}</button>`).join("");
      list.querySelectorAll("[data-s]").forEach((b) => (b.onclick = (e) => {
        if (e.target.dataset.x) { extra = extra.filter((s) => s !== e.target.dataset.x); if (sel === e.target.dataset.x) sel = "^GSPC"; save(); load(); return; }
        sel = b.dataset.s; chart();
      }));
      const sp = quotes[0];
      if (sp?.pct != null && sp.symbol === "^GSPC") meta("stocks", `${sp.pct >= 0 ? "+" : ""}${sp.pct.toFixed(2)}%`, sp.pct < 0);
    }
    async function load() {
      try {
        const d = await api(`/api/int/stocks/quotes?extra=${encodeURIComponent(extra.join(","))}`);
        quotes = d.quotes;
        if (d.webOnly) { if (sel === "^GSPC") sel = "BTC-USD"; body.querySelector(".foot").textContent = "Stock prices need the Jarvis app on your Mac. Bitcoin: Coinbase, live."; body.querySelector("#st-add").classList.add("hidden"); }
        draw();
        if (d.topError) toast(d.topError);
      } catch (e) { list.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; }
      if (isOpen("stocks")) chart();
    }
    tools.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { range = b.dataset.r; chart(); }));
    tools.querySelector(".re").onclick = load;
    body.querySelector("#st-add").onsubmit = (e) => {
      e.preventDefault();
      const i = e.target.querySelector("input"), s = i.value.trim().toUpperCase();
      if (!/^[\^A-Z0-9.\-=]{1,12}$/.test(s)) return toast("That doesn't look like a ticker");
      i.value = "";
      if (!quotes.some((q) => q.symbol === s)) { extra.push(s); save(); }
      sel = s; load();
    };
    onShow("stocks", chart);
    api("/api/brain/store/watchlist").then((d) => (extra = Array.isArray(d.value) ? d.value : [])).catch(() => {}).finally(load);
    let n = 0; // every minute while you're looking, every 5 minutes otherwise
    setInterval(() => { if (!document.hidden && (isOpen("stocks") || ++n % 5 === 0)) load(); }, 60e3);
  },
};
