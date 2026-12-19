// Canvas LMS: fills the CANVAS (what's due), GRADES and CALENDAR stars.
const DAY = 864e5;
export function when(iso) {
  if (!iso) return { text: "NO DATE", cls: "" };
  const d = new Date(iso), now = new Date();
  const h = (d - now) / 36e5;
  if (h < 0) return { text: "OVERDUE", cls: "amber" };
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((d - startOfToday) / DAY);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (days === 0) return { text: `TODAY ${time}`, cls: h < 6 ? "amber" : "" };
  if (days === 1) return { text: `TMRW ${time}`, cls: "" };
  if (days < 7) return { text: d.toLocaleDateString([], { weekday: "short" }), cls: "" };
  return { text: d.toLocaleDateString([], { month: "short", day: "numeric" }), cls: "" };
}

export default {
  mount(slots, info, { api, bus, esc, frame, meta }) {
    const site = info.baseUrl ? `<a class="btn" href="${esc(info.baseUrl)}" target="_blank" rel="noopener">Open Canvas</a>` : "";
    const a = frame(slots.todo, "", `${site}<button class="re" title="Check Canvas again">↻ Refresh</button>`);
    const b = frame(slots.grades, "", `${site}<button class="re" title="Check Canvas again">↻ Refresh</button>`);
    if (!info.configured) {
      a.body.innerHTML = `<div class="int-empty"><p>Connect Canvas to see what's due.</p><p>1. In Canvas: <em>Account → Settings → + New Access Token</em>.</p>
        <p>2. Add to Jarvis's <code>.env</code> file:</p><pre>CANVAS_BASE_URL=https://yourschool.instructure.com
CANVAS_TOKEN=paste-token-here</pre><p>3. Quit and reopen Jarvis.</p></div>`;
      b.body.innerHTML = `<div class="int-empty muted">Grades appear here once Canvas is connected.</div>`;
      return;
    }
    const render = (d) => {
      const next = d.next, top = next[0];
      const missing = d.upcoming.filter((t) => t.missing && !t.submitted).length;
      const week = d.upcoming.filter((t) => !t.submitted && new Date(t.due) >= Date.now() && new Date(t.due) - Date.now() < 7 * DAY).length;
      const row = (t) => {
        const w = when(t.due);
        return `<div class="row"><a href="${esc(t.url || "#")}" target="_blank" rel="noopener" title="${esc(t.title)}">${esc(t.title)}
          <span class="sub">${esc(t.course || "")}${t.points != null ? ` · ${t.points} PTS` : ""}</span></a><span class="r ${t.missing ? "amber" : w.cls}">${t.missing ? "MISSING" : w.text}</span></div>`;
      };
      a.body.innerHTML = `<div class="kpis"><div><b class="${missing ? "amber" : ""}">${missing}</b>missing</div><div><b>${week}</b>due in 7 days</div></div>` + (next.length
        ? `<div class="section-lbl">Next up</div><div class="headline" title="${esc(top.title)}">${esc(top.title)}</div>${next.map(row).join("")}<button class="wide" id="cv-plan">Plan my week with Jarvis</button>`
        : `<div class="int-empty">Nothing outstanding.</div>`);
      b.body.innerHTML = d.courses.map((c) => {
        const pct = typeof c.score === "number" ? c.score : null;
        return `<div class="course"><div class="top"><a class="name" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a>
          <span class="grade">${pct == null ? "--" : pct.toFixed(1) + "%"}${c.grade ? " · " + esc(c.grade) : ""}</span></div>
          <div class="bar"><i class="${pct != null && pct < 80 ? "low" : ""}" style="width:${Math.min(100, pct ?? 0)}%"></i></div></div>`;
      }).join("") || `<div class="int-empty muted">No active courses.</div>`;
      a.body.querySelector("#cv-plan")?.addEventListener("click", () => {
        const lines = next.map((t) => `- ${t.title} (${t.course}) due ${t.due || "n/a"}${t.points != null ? `, ${t.points} pts` : ""}${t.missing ? ", MISSING" : ""}`).join("\n");
        const g = d.courses.map((c) => `- ${c.name}: ${c.score ?? "n/a"}%`).join("\n");
        bus.emit("ask", `Here's my Canvas status. Today is ${new Date().toDateString()}.\n\nOutstanding work:\n${lines || "(none)"}\n\nGrades:\n${g}\n\nMake me a short, realistic plan for what to work on next and in what order, with rough time estimates.`);
      });
      meta("canvas", missing ? `${missing} missing` : `${week} due`, missing > 0);
      const scored = d.courses.filter((c) => typeof c.score === "number");
      meta("grades", scored.length ? `${(scored.reduce((t, c) => t + c.score, 0) / scored.length).toFixed(0)}% avg` : "--");
      bus.emit("canvas:summary", d);
    };
    const load = async () => {
      a.body.innerHTML = b.body.innerHTML = `<div class="muted">Contacting Canvas…</div>`;
      try { render(await api("/api/int/canvas/summary")); }
      catch (e) { a.body.innerHTML = b.body.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; meta("canvas", "offline", true); }
    };
    // Canvas is checked when Jarvis opens and when you press Refresh (no timer).
    a.tools.querySelector(".re").onclick = b.tools.querySelector(".re").onclick = load;
    load();
  },
};
