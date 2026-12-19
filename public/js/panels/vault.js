// Vault star: linked Markdown notes with a live graph, like Obsidian's. The
// files sit in a normal folder, so Obsidian and Claude can both work on them.
import { md } from "../md.js";
const dayName = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default {
  mount(el, { api, esc, frame, meta, toast, bus, onShow, isOpen }) {
    const { body, tools } = frame(el, "", `<button id="v-graph">Graph</button><button id="v-day">Today's note</button><button id="v-new">New note</button><button id="v-finder">Finder</button><button id="v-ask" title="Opens Jarvis with a question started. Uses tokens only when you press Send.">Ask Jarvis</button>`);
    body.classList.add("vault");
    body.innerHTML = `<aside><input id="v-find" placeholder="find a note" aria-label="Find a note" /><ul class="file-list" id="v-list"></ul></aside>
      <div class="v-main"><canvas id="v-canvas"></canvas><div id="v-note" class="hidden"><div class="v-head"><b id="v-title"></b><span id="v-state"></span><button id="v-mode">Edit</button></div><textarea id="v-text" spellcheck="true" aria-label="Note text"></textarea><div id="v-read"></div><div id="v-back"></div></div>
      <form class="inline" id="v-cap"><input placeholder="quick thought, saved to today's note" aria-label="Quick thought" /><button>Save</button></form></div>`;
    const $ = (id) => el.querySelector(id);
    const cv = $("#v-canvas"), g = cv.getContext("2d"), text = $("#v-text");
    let notes = [], vault = "", cur = null, editing = false, timer = null, dirty = false, N = [], L = [], hot = null, live = false;
    const base = (n) => n.split("/").pop().toLowerCase();
    const find = (n) => notes.find((x) => x.name.toLowerCase() === n.toLowerCase()) || notes.find((x) => base(x.name) === base(n));

    async function load() {
      try {
        const d = await api("/api/brain/notes");
        notes = d.notes; vault = d.vault;
        meta("vault", `${notes.length} notes`);
        bus.emit("vault", notes);
        list(); build();
      } catch (e) { toast(e.message); }
    }
    function list() {
      const f = $("#v-find").value.toLowerCase();
      $("#v-list").innerHTML = notes.filter((n) => n.name.toLowerCase().includes(f)).slice(0, 300).map((n) => `<li><button data-n="${esc(n.name)}" class="${n.name === cur ? "active" : ""}">${esc(n.name)}</button></li>`).join("");
    }
    async function flush() {
      clearTimeout(timer);
      if (!dirty || !cur) return;
      const name = cur, t = text.value;
      dirty = false;
      try { await api("/api/brain/note", { method: "PUT", body: { name, text: t } }); if (cur === name) $("#v-state").textContent = "saved"; }
      catch (e) { if (cur === name) dirty = true; $("#v-state").textContent = "not saved"; toast(e.message); throw e; }
    }
    function show() {
      $("#v-mode").textContent = editing ? "Done" : "Edit";
      text.classList.toggle("hidden", !editing);
      $("#v-read").classList.toggle("hidden", editing);
      if (editing) text.focus();
      else $("#v-read").innerHTML = md(text.value).replace(/\[\[([^\]|#]+)(?:[^\]|]*)(?:\|([^\]]+))?\]\]/g, (_, n, a) => `<a class="wl${find(decode(n)) ? "" : " ghost"}" data-n="${n.trim()}">${a || n}</a>`) || `<p class="muted">Empty note.</p>`;
      const from = notes.filter((n) => n.name !== cur && n.links.some((l) => find(l)?.name === cur));
      $("#v-back").innerHTML = from.length ? `linked from ${from.map((n) => `<a class="wl" data-n="${esc(n.name)}">${esc(n.name)}</a>`).join(" ")}` : "";
    }
    const decode = (s) => { const t = document.createElement("textarea"); t.innerHTML = s; return t.value; };
    async function open(name, start) {
      try {
        await flush();
        name = find(name)?.name || name;
        const d = await api(`/api/brain/note?name=${encodeURIComponent(name)}`);
        cur = name; text.value = d.text ?? start ?? `# ${name.split("/").pop()}\n\n`;
        editing = d.text == null;
        dirty = false;
        $("#v-title").textContent = name; $("#v-state").textContent = d.text == null ? "new" : "";
        cv.classList.add("hidden"); $("#v-note").classList.remove("hidden");
        list(); show();
      } catch (e) { toast(e.message); }
    }
    async function graph() { try { await flush(); } catch { return; } cur = null; $("#v-note").classList.add("hidden"); cv.classList.remove("hidden"); await load(); run(); }
    text.oninput = () => { dirty = true; $("#v-state").textContent = "…"; clearTimeout(timer); timer = setTimeout(() => flush().catch(() => {}), 700); };
    $("#v-mode").onclick = async () => { if (editing) { try { await flush(); } catch { return; } await load(); } editing = !editing; show(); };
    $("#v-graph").onclick = graph;
    $("#v-day").onclick = () => open(dayName());
    $("#v-new").onclick = () => { let n = "Untitled", i = 2; while (find(n)) n = `Untitled ${i++}`; const name = $("#v-find").value.trim() || n; $("#v-find").value = ""; open(name); };
    $("#v-finder").onclick = () => api("/api/files/open", { method: "POST", body: { path: vault } }).catch((e) => toast(e.message));
    $("#v-ask").onclick = () => bus.emit("draft", `Look in my notes vault at ${vault} (read CLAUDE.md there first)${cur ? `, starting with the note "${cur}"` : ""}, and `);
    $("#v-find").oninput = list;
    el.addEventListener("click", (e) => { const n = e.target.closest("[data-n]")?.dataset.n; if (n) open(n); });
    $("#v-cap").onsubmit = async (e) => {
      e.preventDefault();
      const i = e.target.querySelector("input"), line = i.value.trim();
      if (!line) return;
      try { await flush(); await api("/api/brain/append", { method: "POST", body: { name: dayName(), line } }); i.value = ""; toast("Saved to today's note"); await load(); if (cur === dayName()) open(cur); } catch (er) { toast(er.message); }
    };

    // ---- graph: notes push apart, links pull together ----
    function build() {
      const old = Object.fromEntries(N.map((n) => [n.name, n]));
      N = notes.slice(0, 250).map((n) => old[n.name] || { name: n.name, x: (Math.random() - 0.5) * 200, y: (Math.random() - 0.5) * 200, vx: 0, vy: 0 });
      const at = Object.fromEntries(N.map((n, i) => [n.name, i]));
      L = [];
      notes.slice(0, 250).forEach((n, i) => n.links.forEach((l) => { const j = at[find(l)?.name]; if (j != null && j !== i) L.push([i, j]); }));
      N.forEach((n) => (n.deg = 0)); L.forEach(([a, b]) => { N[a].deg++; N[b].deg++; });
    }
    function frameGraph() {
      if (!isOpen("vault") || cv.classList.contains("hidden")) { live = false; return; }
      requestAnimationFrame(frameGraph);
      for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
        const a = N[i], b = N[j], dx = a.x - b.x, dy = a.y - b.y, f = 700 / (dx * dx + dy * dy + 60);
        a.vx += dx * f * 0.02; a.vy += dy * f * 0.02; b.vx -= dx * f * 0.02; b.vy -= dy * f * 0.02;
      }
      for (const [i, j] of L) { const a = N[i], b = N[j], dx = b.x - a.x, dy = b.y - a.y, f = (Math.hypot(dx, dy) - 85) * 0.0012; a.vx += dx * f * 0.3; a.vy += dy * f * 0.3; b.vx -= dx * f * 0.3; b.vy -= dy * f * 0.3; }
      for (const n of N) { n.vx = (n.vx - n.x * 0.002) * 0.86; n.vy = (n.vy - n.y * 0.002) * 0.86; n.x += n.vx; n.y += n.vy; }
      const d = Math.min(devicePixelRatio, 2), W = cv.clientWidth, H = cv.clientHeight;
      if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
      const far = Math.max(60, ...N.map((n) => Math.max(Math.abs(n.x) / (W / 2 - 50), Math.abs(n.y) / (H / 2 - 34)) * 100)), k = Math.min(1.5, 100 / far);
      cv._k = k;
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.translate(W / 2, H / 2);
      const near = new Set(L.flatMap(([a, b]) => (a === hot ? [b] : b === hot ? [a] : [])));
      for (const [i, j] of L) { g.strokeStyle = i === hot || j === hot ? "rgba(168,139,250,.95)" : "rgba(168,139,250,.32)"; g.beginPath(); g.moveTo(N[i].x * k, N[i].y * k); g.lineTo(N[j].x * k, N[j].y * k); g.stroke(); }
      g.font = `600 11px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = "center";
      N.forEach((n, i) => {
        const r = 3 + Math.min(8, Math.sqrt(n.deg) * 1.8);
        g.fillStyle = i === hot ? "#fff" : n.deg ? "#a88bfa" : "#5b6470";
        g.beginPath(); g.arc(n.x * k, n.y * k, r, 0, 7); g.fill();
        if (N.length < 60 || i === hot || near.has(i)) { g.fillStyle = i === hot ? "#fff" : "#9aa6ad"; g.fillText(n.name.split("/").pop().slice(0, 26), n.x * k, n.y * k + r + 13); }
      });
    }
    const run = () => { if (!live) { live = true; requestAnimationFrame(frameGraph); } };
    cv.onpointermove = (e) => {
      const r = cv.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (cv._k || 1), y = (e.clientY - r.top - r.height / 2) / (cv._k || 1);
      hot = null; let best = 20;
      N.forEach((n, i) => { const q = Math.hypot(n.x - x, n.y - y); if (q < best) { best = q; hot = i; } });
      cv.style.cursor = hot == null ? "" : "pointer";
    };
    cv.onclick = () => hot != null && open(N[hot].name);
    onShow("vault", () => { load(); run(); });
    load();
  },
};
