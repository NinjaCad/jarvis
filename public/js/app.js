// Core runtime: auth token, API helpers, event bus, panel mounting.
import { STARS, EDGES } from "./stars.js";
import { createWindows } from "./windows.js";
import { mountLarp } from "./larp.js";

// ---- access token (from the link printed by the server) ----
const params = new URLSearchParams(location.search);
if (params.get("token")) {
  sessionStorage.setItem("jarvis-token", params.get("token"));
  history.replaceState(null, "", location.pathname);
}
const TOKEN = sessionStorage.getItem("jarvis-token") || "";

// Opened from the local server (the Mac app), or as a plain web page (GitHub Pages)?
export const LOCAL = ["127.0.0.1", "localhost"].includes(location.hostname);
const web = LOCAL ? null : await import("./web.js");

export async function api(path, { method = "GET", body } = {}) {
  if (web) return web.webApi(path, { method, body });
  const res = await fetch(path, {
    method,
    headers: { "x-jarvis-token": TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// POST and read a newline-delimited JSON stream. Returns an AbortController.
export function stream(path, body, onEvent) {
  const ctrl = new AbortController();
  const done = (async () => {
    const res = await fetch(path, {
      method: "POST",
      headers: { "x-jarvis-token": TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (line.trim()) onEvent(JSON.parse(line));
      }
    }
  })();
  return { abort: () => ctrl.abort(), done };
}

// ---- tiny event bus for panels to talk to each other ----
const listeners = {};
export const bus = {
  on(evt, fn) { (listeners[evt] ||= []).push(fn); },
  emit(evt, data) { (listeners[evt] || []).forEach((fn) => fn(data)); },
};

// ---- shared UI helpers ----
export function frame(el, title, toolsHtml = "") {
  el.innerHTML = `
    <div class="panel-head"><span class="title">${title}</span><span class="tools">${toolsHtml}</span></div>
    <div class="panel-body"></div>`;
  if (!toolsHtml && !title) el.querySelector(".panel-head").remove();
  return { head: el.querySelector(".panel-head"), body: el.querySelector(".panel-body"), tools: el.querySelector(".tools") };
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function bytes(n) {
  if (n == null) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i ? 1 : 0)} ${u[i]}`;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3200);
}

// Reactor readout. num/unit/sub optional; null keeps current.
export function setText(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
  return el;
}

// ---- clock ----
function tick() {
  const d = new Date();
  document.getElementById("clock-time").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  document.getElementById("clock-date").textContent = d
    .toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
setInterval(tick, 1000);
tick();

// ---- the galaxy, its pop-ups, and the list of stars on the left ----
// (galaxy.js waits for three.js, so it is loaded on demand, not at the top)
const $ = (id) => document.getElementById(id);
async function boot() {
  if (LOCAL) { // Apple's own rounded font, served from this Mac
    const f = new FontFace("Mac Rounded", "url(/sysfont/rounded.ttf)", { weight: "100 900" });
    f.load().then((x) => document.fonts.add(x), () => {});
  }
  const { createGalaxy } = await import("./galaxy.js");
  let wins;
  const open = (id) => wins.show(id);
  // Clicking a star swaps the current pop-up for the new one (pinned ones stay).
  const visit = (id) => { wins.dismiss(id); open(id); };
  const galaxy = createGalaxy({ stars: STARS, edges: EDGES, onOpen: visit });
  wins = createWindows(STARS, galaxy);

  // ---- the list of stars, itself a pop-up ----
  const index = $("index");
  index.innerHTML = STARS.map((s) => `<button data-id="${s.id}" style="--c:${s.color}"><i></i><span>${esc(s.name)}</span><em>${s.sim ? "sim" : ""}</em></button>`).join("");
  const item = (id) => index.querySelector(`[data-id="${id}"]`);
  index.onclick = (e) => { const b = e.target.closest("[data-id]"); if (b) { closeSheets(); visit(b.dataset.id); } };
  const meta = (id, text, warn = false) => { const e = item(id)?.querySelector("em"); if (e) { e.textContent = text; e.classList.toggle("amber", !!warn); } };
  const subtitle = (id, sub) => { STARS.find((x) => x.id === id).sub = sub; wins.title(id, STARS.find((x) => x.id === id).name, sub); };

  // ---- sheets: the star list and the typing prompt ----
  const sheets = { index: $("btn-list"), cmd: $("btn-ask") };
  const sheet = (id, on) => { $(id).classList.toggle("hidden", !on); sheets[id].setAttribute("aria-expanded", on); };
  const closeSheets = () => Object.keys(sheets).forEach((id) => sheet(id, false));
  const toggle = (id) => { const on = $(id).classList.contains("hidden"); closeSheets(); sheet(id, on); if (on && id === "cmd") $("cmd-in").focus(); };
  for (const id in sheets) sheets[id].onclick = () => toggle(id);
  wireCommand(visit, closeSheets);
  addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName);
    if ((e.key === "/" && !typing) || (e.key === "k" && e.metaKey)) { e.preventDefault(); toggle("cmd"); }
    if (e.key === "Escape") { if (Object.keys(sheets).some((id) => !$(id).classList.contains("hidden"))) closeSheets(); else wins.hideFront(); }
  });

  // ---- click outside to close. A drag only turns the galaxy. ----
  let down = null;
  addEventListener("pointerdown", (e) => {
    const t = e.target;
    if (!t.closest("#index, #cmd, .bar")) closeSheets();
    down = t.closest(".win, #index, #cmd, .bar, .star, footer, .toast") ? null : { x: e.clientX, y: e.clientY };
  }, true);
  addEventListener("pointerup", (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) wins.dismiss(); down = null; }, true);

  const refreshers = [], btn = $("btn-refresh");
  const refreshAll = async () => {
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = "Refreshing…";
    await Promise.allSettled(refreshers.map((f) => f()));
    btn.disabled = false; btn.textContent = "↻ Refresh";
    bus.emit("refreshed");
  };
  btn.onclick = refreshAll;
  const opener = (id) => () => open(id);
  const ctx = { api, stream, bus, frame, esc, bytes, toast, setText, wireTabs, meta, subtitle, onShow: wins.onShow, isOpen: wins.isOpen, links: [],
    // Nothing updates on a timer. Each star registers how to reload itself, and
    // the Refresh buttons are the only thing that calls it.
    onRefresh: (fn) => refreshers.push(fn), refreshAll };
  STARS.filter((s) => s.sim).forEach((s) => mountLarp(wins.body(s.id), s, wins));

  // One broken panel should never take the rest down with it.
  const mount = async (file, id, args) => {
    try { await (await import(`./panels/${file}.js`)).default.mount(...args); }
    catch (e) { console.error(file, e); wins.body(id).innerHTML = `<div class="panel-body amber">Couldn't load this star: ${esc(e.message)}</div>`; }
  };
  const b = wins.body;
  // These work everywhere, with or without the local server.
  const anywhere = () => {
    mount("site", "portfolio", [b("portfolio"), "portfolio", "https://caedmonjulian.com", ctx]);
    mount("site", "flashcards", [b("flashcards"), "flashcards", "https://caedmonjulian.com/flashcards/", ctx]);
    mount("stocks", "stocks", [b("stocks"), {}, ctx]);
    mount("markets", "markets", [b("markets"), {}, ctx]);
    for (const f of ["clock", "weather", "drive"]) mount(f, f, [b(f), ctx]);
  };

  if (!LOCAL) {
    anywhere();
    const yt = ["@ChristianTheologyAnimations", "@CarterPCsAnimated"];
    for (const s of STARS) {
      const el = b(s.id);
      if (s.yt != null) el.innerHTML = `<div class="panel-body"><p class="muted">Live numbers show in the Jarvis app on your Mac.</p><a class="btn" href="https://www.youtube.com/${yt[s.yt]}" target="_blank" rel="noopener">Open channel</a></div>`;
      else if (["jarvis", "canvas", "grades", "calendar", "reminders", "vault", "system", "battery", "claude", "terminal", "workspace"].includes(s.id)) el.innerHTML = `<div class="panel-body"><p class="muted">${esc(web.MAC_ONLY)}</p></div>`;
    }
    return;
  }
  if (!TOKEN) { toast("Open Jarvis from the Dock to unlock it."); return; }

  const [ints, links] = await Promise.all([api("/api/integrations").catch((e) => (toast(e.message), [])), api("/api/links").catch(() => [])]);
  const info = (id) => ints.find((i) => i.id === id) || { configured: false };
  ctx.links = links;
  await Promise.all([
    mount("battery", "battery", [b("battery"), ctx]),
    mount("core", "jarvis", [b("jarvis"), ctx]),
    mount("terminal", "terminal", [b("terminal"), { ...ctx, open: opener("terminal") }]),
    mount("calendar", "calendar", [b("calendar"), { ...ctx, info: info("calendar") }]),
  ]);
  anywhere();
  mount("system", "system", [b("system"), ctx]);
  mount("files", "workspace", [b("workspace"), ctx]);
  mount("canvas", "canvas", [{ todo: b("canvas"), grades: b("grades") }, info("canvas"), ctx]);
  mount("youtube", "yt0", [STARS.filter((s) => s.yt != null).map((s) => b(s.id)), info("youtube"), ctx]);
  mount("claude-usage", "claude", [b("claude"), info("claude-usage"), ctx]);
  for (const f of ["reminders", "vault"]) mount(f, f, [b(f), ctx]);
  wins.onShow("terminal", () => $("t-input")?.focus());
}

// Tabs inside a panel: buttons with data-ws switch the matching .ws-pane.
export function wireTabs(panel) {
  const buttons = [...panel.querySelectorAll("[data-ws]")];
  buttons.forEach((b) => (b.onclick = () => {
    buttons.forEach((x) => x.classList.toggle("active", x === b));
    panel.querySelectorAll(".ws-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== b.dataset.ws));
  }));
}

// The typing prompt: type a star's name to open it.
function wireCommand(open, close) {
  const input = $("cmd-in"), list = $("cmd-list");
  let hits = [], at = 0;
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    hits = STARS.filter((s) => q && `${s.name} ${s.sub} ${s.id}`.toLowerCase().includes(q)).slice(0, 6).map((s) => ({ s }));
    at = Math.min(at, Math.max(0, hits.length - 1));
    list.innerHTML = hits.map((h, i) => `<li data-i="${i}" class="${i === at ? "on" : ""}" style="--c:${h.s?.color || "#fff"}"><i></i>${esc(h.s.name)} <small>${esc(h.s.sub)}</small></li>`).join("") || (q ? `<li class="none">No star by that name</li>` : "");
  };
  const go = (h) => { if (!h) return; input.value = ""; at = 0; draw(); close(); open(h.s.id); };
  input.oninput = () => { at = 0; draw(); };
  input.onkeydown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % Math.max(1, hits.length); draw(); }
  };
  list.onpointerdown = (e) => { const li = e.target.closest("[data-i]"); if (li) { e.preventDefault(); go(hits[li.dataset.i]); } };
  $("cmd").onsubmit = (e) => { e.preventDefault(); go(hits[at]); };
}

boot();
