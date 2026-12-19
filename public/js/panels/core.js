// Jarvis star: the ring, this Mac's load, and one button that refreshes every star.
export default {
  mount(el, { bus, refreshAll, meta }) {
    el.innerHTML = `<div class="center">
  <div class="reactor" id="reactor"><svg class="rings" viewBox="0 0 400 400" aria-hidden="true"><circle cx="200" cy="200" r="190" class="r-thin"/><g class="spin s60"><circle cx="200" cy="200" r="182" class="r-ticks"/></g><g class="spin s40 rev"><circle cx="200" cy="200" r="168" class="r-seg"/></g><g class="spin s25"><path d="M200 22 A178 178 0 0 1 368 140" class="r-arc"/><path d="M200 378 A178 178 0 0 1 40 280" class="r-arc"/></g></svg>
    <div class="r-label"><div id="r-state">Jarvis</div><div class="r-num"><span id="r-num">--</span><small id="r-unit">%</small></div><div id="r-sub">System load</div></div></div>
  <button class="wide" id="core-refresh">↻ Refresh everything</button><div class="foot" id="core-when"></div></div>`;
    const stamp = () => {
      const t = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      el.querySelector("#core-when").textContent = `Last refreshed ${t}. Nothing updates until you press Refresh.`;
      meta("jarvis", t);
    };
    bus.on("system", (s) => { el.querySelector("#r-num").textContent = s.cpu; });
    bus.on("refreshed", stamp);
    el.querySelector("#core-refresh").onclick = refreshAll;
    stamp();
  },
};
