// Predictions star: live Polymarket and Kalshi prices, your paper-trading book
// and backtest results. Nothing here can place a real order.
const usd = (n, sign) => `${n < 0 ? "-" : sign ? "+" : ""}$${Math.abs(n).toLocaleString([], { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 })}`;
const vol = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);

export default {
  mount(el, info, { api, esc, frame, meta, bus, onShow, isOpen }) {
    const { body, tools } = frame(el, "", `<button data-t="live" class="active">Live markets</button><button data-t="book">Paper book</button><button data-t="test">Backtest</button><button class="re">↻</button>`);
    let tab = "live", d = null;
    const views = {
      book() {
        const b = d.book;
        if (!b) return `<div class="int-empty">No <code>positions.csv</code> in <code>${esc(d.dir)}</code>. Set <code>TRADING_DIR</code> in .env if you moved it.</div>`;
        const max = Math.max(1, ...b.byCent.map((x) => x.n)), lo = Math.min(0, ...b.curve), hi = Math.max(0, ...b.curve), y = (v) => 60 - ((v - lo) / (hi - lo || 1)) * 56 - 2;
        return `<div class="kpis"><div><b>${b.open}</b>open bets</div><div><b>${usd(b.stake)}</b>fake money in play</div><div><b>${b.settled ? `${b.won}/${b.settled}` : "0"}</b>${b.settled ? "won" : "settled"}</div><div><b class="${b.pnl < 0 ? "down" : b.pnl > 0 ? "up" : ""}">${b.settled ? usd(b.pnl, true) : "--"}</b>profit so far</div></div>
          ${d.archived ? `<div class="note"><span>Archived test from your backup folder. It isn't settling new bets.</span></div>` : `<div class="note"><span>${b.waiting ? `<b>${b.waiting}</b> bets have passed their end date and need settling.` : "Nothing waiting to settle."}</span><button id="mk-run" title="Runs paper.py settle, scan and report in the Terminal star">Run daily check</button></div>`}
          ${b.curve.length > 1 ? `<div class="section-lbl">Profit over settled bets</div><svg class="curve" viewBox="0 0 600 60" preserveAspectRatio="none"><line x1="0" x2="600" y1="${y(0)}" y2="${y(0)}"/><polyline points="${b.curve.map((v, i) => `${((i / (b.curve.length - 1)) * 600).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/></svg>` : ""}
          <div class="section-lbl">Open bets by Yes price when bought</div><div class="vbars">${b.byCent.map((x) => `<div title="${x.n} bets at ${x.cent}c"><span>${x.n}</span><i style="height:${(x.n / max) * 100}%"></i><u>${x.cent}c</u></div>`).join("")}</div>
          <div class="foot">If every open bet wins: ${usd(b.ifAllWin, true)}. Each bet that loses costs its full $10.</div>
          <div class="section-lbl">Ending next</div>${b.next.map((r) => `<div class="row"><a title="${esc(r.title)}">${esc(r.title)}<span class="sub">NO at ${(r.no * 100).toFixed(0)}c</span></a><span class="r">${new Date(r.end).toLocaleDateString([], { month: "short", day: "numeric" })}</span></div>`).join("")}`;
      },
      test() {
        if (!d.backtest.length) return `<div class="muted">No backtest results found.</div>`;
        const m = Math.max(...d.backtest.flatMap((r) => [Math.abs(r.lo), Math.abs(r.hi)])) * 1.1, x = (v) => 50 + (v / m) * 50;
        return `<div class="section-lbl">Return per bet after fees and 1c slippage</div><div class="ci">${d.backtest.map((r) => `<div><span>${r.days} day${r.days > 1 ? "s" : ""} before end<small>${r.bets.toLocaleString()} bets</small></span><div class="track"><u></u><i class="${r.ret < 0 ? "down" : "up"}" style="left:${x(r.lo)}%;width:${x(r.hi) - x(r.lo)}%"></i><em style="left:${x(r.ret)}%"></em></div><b class="${r.ret < 0 ? "down" : "up"}">${r.ret > 0 ? "+" : ""}${r.ret.toFixed(2)}%</b></div>`).join("")}</div>
          <div class="foot">Dot = average, bar = 95% confidence range, centre line = break even. From backtest_results.txt.</div>`;
      },
    };
    let last = {}, timer = null, feed = null;
    function drawLive() {
      if (!feed) { body.innerHTML = `<div class="muted">Contacting Polymarket and Kalshi…</div>`; return; }
      const row = (e) => { const was = last[e.id], c = was == null || Math.abs(was - e.p) < 0.0005 ? "" : e.p > was ? "up" : "down"; return `<div class="row ${c && "moved"}"><a href="${esc(e.url)}" target="_blank" rel="noopener" title="${esc(e.title)}">${esc(e.title)}<span class="sub">${esc(e.label)} · ${e.unit === "$" ? vol(e.volume) : vol(e.volume).replace("$", "") + " contracts"} traded today</span></a><b class="pct ${c}">${c === "up" ? "▲ " : c === "down" ? "▼ " : ""}${(e.p * 100).toFixed(e.p < 0.1 || e.p > 0.9 ? 1 : 0)}%</b></div>`; };
      const side = (n, f) => `<div><div class="section-lbl">${n}</div>${f.error ? `<div class="int-empty">${esc(f.error)}</div>` : f.data.map(row).join("")}</div>`;
      const top = body.scrollTop;
      body.innerHTML = `<div class="live-line"><i></i>Live · updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" })}</div><div class="two">${side("Polymarket", feed.polymarket)}${side("Kalshi", feed.kalshi)}</div>`;
      body.scrollTop = top;
    }
    // Fresh prices every 15 seconds, only while this tab is on screen.
    async function poll() {
      clearTimeout(timer);
      if (tab !== "live" || !isOpen("markets")) return;
      if (!document.hidden) {
        try {
          const next = await api("/api/int/markets/live");
          if (feed) for (const f of [feed.polymarket, feed.kalshi]) (f.data || []).forEach((e) => (last[e.id] = e.p));
          feed = next;
          if (tab === "live") drawLive();
        } catch (e) { if (!feed) body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; }
      }
      clearTimeout(timer);
      timer = setTimeout(poll, 15e3);
    }
    async function draw() {
      tools.querySelectorAll("[data-t]").forEach((b) => b.classList.toggle("active", b.dataset.t === tab));
      if (tab === "live") return drawLive();
      if (!d) return;
      body.innerHTML = views[tab]();
      const run = body.querySelector("#mk-run");
      if (run) run.onclick = () => bus.emit("terminal:run", { command: `cd '${d.dir.replace(/'/g, "'\\''")}' && python3 paper.py settle && python3 paper.py scan && python3 paper.py report`, done: load });
    }
    async function load() {
      try {
        d = await api("/api/int/markets/book");
        if (d.book) meta("markets", d.book.settled ? usd(d.book.pnl, true) : `${d.book.open} open`, d.book.pnl < 0);
        await draw();
      } catch (e) { body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; }
    }
    tools.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); poll(); }));
    tools.querySelector(".re").onclick = () => { load(); poll(); };
    let first = true;
    onShow("markets", () => { if (!first) load(); first = false; poll(); });
    load();
  },
};
