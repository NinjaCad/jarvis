// Battery star: charge now, health, and a 24-hour history recorded while Jarvis is open.
const KEY = "jarvis-battery";
export default {
  mount(el, { bus, esc, meta, bytes }) {
    el.innerHTML = `<div class="panel-body"><div class="muted">Reading battery…</div></div>`;
    const body = el.firstChild;
    let hist = [];
    try { hist = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
    bus.on("system", (s) => {
      const b = s.battery;
      if (!b) { body.innerHTML = `<div class="muted">This Mac has no battery.</div>`; return; }
      const now = Date.now();
      if (!hist.length || now - hist.at(-1)[0] >= 5 * 60e3) {
        hist = hist.filter((h) => now - h[0] < 864e5).concat([[now, b.percent]]);
        localStorage.setItem(KEY, JSON.stringify(hist));
      }
      const charging = /^(charging|charged|finishing)/i.test(b.state) || /AC/i.test(b.source || "");
      meta("battery", `${b.percent}%${charging ? " ⚡" : ""}`, b.percent <= 20 && !charging);
      if (!el.offsetParent) return;
      const x = (t) => 600 - ((now - t) / 864e5) * 600, pts = [...hist, [now, b.percent]];
      const kv = [["State", b.state], b.remaining && [charging ? "Until full" : "Time left", b.remaining], b.health && ["Health", `${b.health}%`], b.cycles != null && ["Charge cycles", b.cycles], b.temperatureC && ["Temperature", `${b.temperatureC}°C`]].filter(Boolean);
      const hogs = [...(s.processes?.top || [])].slice(0, 5);
      body.innerHTML = `<div class="bat"><div class="bat-n ${b.percent <= 20 && !charging ? "down" : ""}">${b.percent}<small>%</small></div><div class="cells">${Array.from({ length: 20 }, (_, i) => `<i class="${i < Math.round(b.percent / 5) ? "on" : ""}"></i>`).join("")}</div></div>
        <div class="section-lbl">Last 24 hours</div><svg class="curve tall" viewBox="0 0 600 100" preserveAspectRatio="none"><line x1="0" x2="600" y1="50" y2="50"/>${pts.slice(1).map((p, i) => (p[0] - pts[i][0] < 16 * 60e3 ? `<polyline points="${x(pts[i][0]).toFixed(1)},${100 - pts[i][1]} ${x(p[0]).toFixed(1)},${100 - p[1]}"/>` : "")).join("")}</svg>
        <div class="axis"><span>24h ago</span><span>now</span></div><div class="foot">Recorded while Jarvis is open, so gaps are normal.</div>
        <dl class="kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
        <div class="section-lbl">Busiest apps right now</div>${hogs.map((p) => `<div class="row"><a>${esc(p.name.split("/").pop())}</a><span class="r">${p.cpu.toFixed(0)}% CPU</span></div>`).join("")}`;
    });
  },
};
