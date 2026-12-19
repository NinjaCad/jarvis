// Pop-ups: one draggable, resizable window per star, tied to it by a line.
export function createWindows(stars, galaxy) {
  const root = document.getElementById("windows"), svg = document.getElementById("tethers");
  const wins = {}, open = []; // open: ids, last = front
  let z = 20;

  stars.forEach((s) => {
    const el = document.createElement("section");
    el.className = "win glass hidden";
    el.id = "win-" + s.id;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", s.name);
    el.style.setProperty("--c", s.color);
    el.innerHTML = `<header><i class="dot"></i><span class="t"></span><span class="s"></span>${s.sim ? '<em title="Decorative. These numbers are made up.">SIM</em>' : ""}<button class="pin" aria-pressed="false" title="Keep open when you click elsewhere">Pin</button><button class="x" aria-label="Close">✕</button></header><div class="win-body"><div class="ws-pane"></div></div>`;
    root.appendChild(el);
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("stroke", s.color);
    svg.appendChild(line);
    const w = (wins[s.id] = { s, el, line, body: el.querySelector(".ws-pane"), hooks: [] });
    title(s.id, s.name, s.sub);

    el.addEventListener("pointerdown", () => front(s.id), true);
    el.querySelector(".x").onclick = () => hide(s.id);
    const pin = el.querySelector(".pin");
    pin.onclick = () => { w.pinned = !w.pinned; pin.setAttribute("aria-pressed", w.pinned); };
    const head = el.querySelector("header");
    head.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const dx = e.clientX - el.offsetLeft, dy = e.clientY - el.offsetTop;
      head.setPointerCapture(e.pointerId);
      const move = (m) => {
        el.style.left = Math.min(innerWidth - 80, Math.max(80 - el.offsetWidth, m.clientX - dx)) + "px";
        el.style.top = Math.min(innerHeight - 40, Math.max(0, m.clientY - dy)) + "px";
      };
      const up = () => { head.removeEventListener("pointermove", move); head.removeEventListener("pointerup", up); head.removeEventListener("pointercancel", up); };
      head.addEventListener("pointermove", move);
      head.addEventListener("pointerup", up);
      head.addEventListener("pointercancel", up);
    });
  });

  function title(id, name, sub) {
    const { el } = wins[id];
    el.querySelector(".t").textContent = name;
    el.querySelector(".s").textContent = sub || "";
  }
  function front(id) {
    const w = wins[id];
    const i = open.indexOf(id);
    if (i === -1 || i === open.length - 1) return;
    open.splice(i, 1); open.push(id);
    w.el.style.zIndex = ++z;
    galaxy.focus(id);
  }
  function show(id) {
    const w = wins[id];
    if (!w) return;
    if (open.includes(id)) { front(id); return; }
    const p = galaxy.pos(id), W = Math.min(w.s.w, innerWidth - 24), H = Math.min(w.s.h, innerHeight - 118);
    const cx = (v) => Math.min(innerWidth - W - 14, Math.max(14, v)), cy = (v) => Math.min(innerHeight - H - 40, Math.max(74, v));
    // Beside the star if there's room, otherwise wherever covers the open pop-ups least.
    let best = null;
    for (const x0 of [p.x < innerWidth / 2 ? p.x + 70 : p.x - 70 - W, p.x < innerWidth / 2 ? p.x - 70 - W : p.x + 70, 12, innerWidth]) for (const y0 of [p.y - H * 0.4, 0, innerHeight]) {
      const x = cx(x0), y = cy(y0);
      let cost = Math.hypot(x + W / 2 - p.x, y + H / 2 - p.y) * 20;
      for (const o of open) { const e = wins[o].el; cost += 2 * Math.max(0, Math.min(x + W, e.offsetLeft + e.offsetWidth) - Math.max(x, e.offsetLeft)) * Math.max(0, Math.min(y + H, e.offsetTop + e.offsetHeight) - Math.max(y, e.offsetTop)); }
      if (p.x > x - 20 && p.x < x + W + 20 && p.y > y - 20 && p.y < y + H + 40) cost += 60000;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    let { x, y } = best;
    for (const o of open) { const e = wins[o].el; if (Math.abs(e.offsetLeft - x) < 24 && Math.abs(e.offsetTop - y) < 24) { x = cx(x + 34); y = cy(y + 34); } }
    Object.assign(w.el.style, { left: x + "px", top: y + "px", width: W + "px", height: H + "px", zIndex: ++z, transformOrigin: `${p.x - x}px ${p.y - y}px` });
    w.el.classList.remove("hidden");
    open.push(id);
    galaxy.mark(id, true);
    galaxy.focus(id);
    w.hooks.forEach((f) => f());
  }
  function hide(id) {
    const i = open.indexOf(id);
    if (i === -1) return;
    open.splice(i, 1);
    wins[id].el.classList.add("hidden");
    wins[id].line.setAttribute("d", "");
    galaxy.mark(id, false);
    galaxy.focus(open.at(-1) || null);
  }
  // Close everything that isn't pinned (except the one about to be shown).
  const dismiss = (keep) => open.filter((id) => id !== keep && !wins[id].pinned).forEach(hide);

  // Line from each star to the nearest edge of its window.
  galaxy.onFrame = () => {
    for (const id of open) {
      const { el, line } = wins[id], p = galaxy.pos(id);
      const l = el.offsetLeft, t = el.offsetTop, r = l + el.offsetWidth, b = t + el.offsetHeight;
      if (p.x > l && p.x < r && p.y > t && p.y < b) { line.setAttribute("d", ""); continue; }
      const x = p.x < l ? l : p.x > r ? r : p.x, y = Math.min(b, Math.max(t, p.y));
      const m = (p.x + x) / 2;
      line.setAttribute("d", p.x < l || p.x > r ? `M${p.x} ${p.y}C${m} ${p.y} ${m} ${y} ${x} ${y}` : `M${p.x} ${p.y}L${x} ${y}`);
    }
  };
  return { show, hide, dismiss, hideFront: () => open.length && hide(open.at(-1)), title, body: (id) => wins[id]?.body, onShow: (id, f) => wins[id].hooks.push(f), isOpen: (id) => open.includes(id) };
}
