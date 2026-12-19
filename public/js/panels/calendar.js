// Calendar star: month view with Google Calendar events and Canvas due dates.
export default {
  mount(el, { api, bus, esc, frame, meta, links, info, onRefresh }) {
    const url = links.find((l) => /calendar/i.test(l.label))?.url || "https://calendar.google.com/calendar/u/0/r";
    const { body, tools } = frame(el, "", `<button data-m="-1" aria-label="Previous month">‹</button><button data-m="0">Today</button><button data-m="1" aria-label="Next month">›</button><button class="re" title="Check again">↻</button><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Google Calendar</a>`);
    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth(), sel = now.toDateString(), due = [], events = [], names = [], error = "";
    const COLORS = ["#5cb0ff", "#ff8f45", "#b79bff", "#67dd8c", "#f46fa6"], color = (n) => COLORS[names.indexOf(n) % COLORS.length];
    // Canvas lists the same work in its calendar and its to-do list. Keep the to-do copy, which knows if it's done.
    const plain = (t) => t.replace(/\s*\[[^\]]*\]\s*$/, "").trim().toLowerCase();
    const shown = () => { const have = new Set(due.map((t) => plain(t.title || "") + new Date(t.due).toDateString())); return events.filter((e) => e.from !== "Canvas" || !have.has(plain(e.title) + new Date(e.start).toDateString())); };
    const hm = (d) => new Date(d).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    // Does this event touch the given day? (end is exclusive)
    const on = (e, day) => { const a = new Date(day), b = new Date(a); b.setDate(b.getDate() + 1); const s = new Date(e.start), f = e.end ? new Date(e.end) : s; return s < b && (f > a || s >= a); };
    function draw() {
      const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(), today = new Date().toDateString();
      const dueOn = (d) => due.filter((t) => new Date(t.due).toDateString() === d);
      const events = shown();
      let h = `<div class="cal-t">${new Date(y, m).toLocaleDateString([], { month: "long", year: "numeric" })}</div><div class="cal">${["S", "M", "T", "W", "T", "F", "S"].map((d) => `<u>${d}</u>`).join("")}${"<span></span>".repeat(first)}`;
      for (let i = 1; i <= days; i++) {
        const d = new Date(y, m, i).toDateString();
        h += `<button data-d="${d}" class="${d === today ? "now" : ""} ${d === sel ? "sel" : ""}">${i}<i>${events.filter((e) => on(e, d)).slice(0, 3).map((e) => `<em style="background:${color(e.from)}"></em>`).join("")}${dueOn(d).slice(0, 3).map((t) => `<em class="${t.submitted ? "done" : ""}"></em>`).join("")}</i></button>`;
      }
      const ev = events.filter((e) => on(e, sel)), ca = dueOn(sel);
      body.innerHTML = h + `</div><div class="legend">${names.map((n) => `<span><em style="background:${color(n)}"></em>${esc(n)}</span>`).join("")}${names.includes("Canvas") ? "" : "<span><em></em>Canvas due</span>"}</div><div class="section-lbl">${new Date(sel).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}</div>` +
        ev.map((e) => `<div class="row"><a title="${esc(e.title)}">${esc(e.title)}<span class="sub">${esc(e.from)}${e.place ? " · " + esc(e.place) : ""}</span></a><span class="r">${e.allDay ? "All day" : hm(e.start)}</span></div>`).join("") +
        ca.map((t) => `<div class="row"><a href="${esc(t.url || "#")}" target="_blank" rel="noopener">${esc(t.title)}<span class="sub">${esc(t.course || "")}</span></a><span class="r amber">${t.submitted ? "Done" : "Due " + hm(t.due)}</span></div>`).join("") +
        (ev.length + ca.length ? "" : `<div class="muted">Nothing on this day.</div>`) +
        (error ? `<div class="int-empty amber">${esc(error)}</div>` : "") +
        (info?.configured ? "" : `<div class="note tall"><span>Add your calendars with <code>CALENDAR_FEEDS</code> in Jarvis's .env file.</span></div>`);
      body.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => { sel = b.dataset.d; draw(); }));
    }
    async function load(force) {
      if (!info?.configured) return;
      try { const d = await api(`/api/int/calendar/events${force === true ? "?refresh=1" : ""}`); events = d.events; names = d.names; error = d.errors.join(". "); const next = events.find((e) => !e.allDay && new Date(e.start) > Date.now()); if (next) meta("calendar", `next ${new Date(next.start).toLocaleDateString([], { weekday: "short" })} ${hm(next.start)}`); }
      catch (e) { error = e.message; }
      draw();
    }
    tools.querySelectorAll("[data-m]").forEach((b) => (b.onclick = () => {
      const k = +b.dataset.m, d = k ? new Date(y, m + k, 1) : new Date();
      y = d.getFullYear(); m = d.getMonth();
      if (!k) sel = d.toDateString();
      draw();
    }));
    tools.querySelector(".re").onclick = () => load(true);
    bus.on("canvas:summary", (d) => { due = d.upcoming.filter((t) => t.due); draw(); });
    meta("calendar", now.toLocaleDateString([], { month: "short", day: "numeric" }));
    draw();
    load();
    onRefresh(() => load(true));
  },
};
