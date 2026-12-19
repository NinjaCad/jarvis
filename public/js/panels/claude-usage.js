// Claude usage panel: current 5-hour window, today, 7-day bars, top models.
const tok = (n) => {
  if (n == null) return "--";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + "K";
  return String(n);
};
const usd = (n) => (n >= 100 ? "$" + Math.round(n) : "$" + n.toFixed(2));
const hm = (ms) => {
  const m = Math.max(0, Math.round(ms / 6e4));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
};
const dayLbl = (iso) => new Date(iso + "T12:00").toLocaleDateString([], { weekday: "narrow" });

export default {
  mount(slot, info, { api, esc, meta }) {
    const el = document.createElement("div");
    const inPane = slot.classList.contains("ws-pane");
    el.className = inPane ? "p-usage in-pane" : "panel p-usage";
    el.innerHTML = `<div class="panel-head"><span class="title" title="Claude Code on this Mac, including JARVIS chats. Cost is an API-price estimate; your plan is not billed this.">Claude usage</span><span class="tools"><a class="u-refresh" style="cursor:pointer">REFRESH</a></span></div><div class="panel-body"></div>`;
    slot.appendChild(el);
    const body = el.querySelector(".panel-body");

    if (!info.configured) {
      body.innerHTML = `<div class="int-empty"><p>No Claude Code logs found yet.</p><p class="muted">Chat with JARVIS (or use Claude Code) and usage shows up here.</p></div>`;
      return;
    }

    const render = (d) => {
      const b = d.block;
      const scale = d.blockBudget || Math.max(d.biggestBlock, b?.tokens || 0, 1);
      const pct = b ? Math.min(100, (b.tokens / scale) * 100) : 0;
      const maxDay = Math.max(1, ...d.days.map((x) => x.tokens));
      body.innerHTML = `
        <div class="u-top">
          <div class="u-block">
            <div class="section-lbl">5-hour window</div>
            ${
              b
                ? `<div class="u-big">${tok(b.tokens)}<small>tokens</small></div>
                   <div class="u-meter"><i style="width:${pct.toFixed(1)}%"></i></div>
                   <div class="u-sub">${d.blockBudget ? `${Math.round(pct)}% of your budget` : pct >= 99.5 ? "your busiest window yet" : `${Math.round(pct)}% of your busiest window`} · resets in <b>${hm(b.end - Date.now())}</b></div>`
                : `<div class="u-big muted">Idle</div><div class="u-sub">No window open. One starts with your next message.</div>`
            }
          </div>
          <div class="u-stats">
            <div><span>TODAY</span><b>${tok(d.today.tokens)}</b><em>${usd(d.today.cost)}</em></div>
            <div><span>7 DAYS</span><b>${tok(d.week.tokens)}</b><em>${usd(d.week.cost)}</em></div>
            <div><span>30 DAYS</span><b>${tok(d.month.tokens)}</b><em>${usd(d.month.cost)}</em></div>
          </div>
        </div>
        <div class="u-bars">${d.days
          .map(
            (x, i) =>
              `<div class="u-bar${i === d.days.length - 1 ? " now" : ""}" title="${esc(x.date)}: ${tok(x.tokens)} tokens, ${usd(x.cost)}"><i style="height:${Math.max(3, (x.tokens / maxDay) * 100)}%"></i><span>${dayLbl(x.date)}</span></div>`,
          )
          .join("")}</div>
        <div class="u-models">${d.models.map((m) => `<span class="u-pill">${esc(m.name)} <b>${tok(m.tokens)}</b></span>`).join("")}</div>
        <div class="u-foot muted">Claude Code on this Mac. Cost is an API-price estimate; your plan isn't billed this.</div>`;
      meta("claude", tok((b || d.today).tokens));
    };

    const load = async (refresh) => {
      if (!body.innerHTML) body.innerHTML = `<div class="muted">Reading Claude logs…</div>`;
      try {
        render(await api(`/api/int/claude-usage/summary${refresh ? "?refresh=1" : ""}`));
      } catch (e) {
        body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`;
      }
    };
    el.querySelector(".u-refresh").onclick = () => load(true);
    load();
    setInterval(load, 60e3);
  },
};
