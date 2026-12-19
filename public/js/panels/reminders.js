// Reminders star: your Apple Reminders. First open triggers the macOS permission question.
import { when } from "./canvas.js";
export default {
  mount(el, { api, esc, frame, meta, toast, bus, onShow, onRefresh }) {
    const { body, tools } = frame(el, "", `<button class="re">↻ Refresh</button>`);
    body.innerHTML = `<form class="inline" id="rm-add"><input id="rm-t" placeholder="new reminder" aria-label="New reminder" /><input id="rm-d" type="datetime-local" aria-label="Due" /><button>Add</button></form><div id="rm-list"></div>`;
    const list = body.querySelector("#rm-list");
    let busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      if (!list.innerHTML) list.innerHTML = `<div class="muted">Reading Reminders… macOS may ask for permission the first time.</div>`;
      try {
        const all = await api("/api/int/reminders/list");
        all.sort((a, b) => (a.due ? new Date(a.due) : Infinity) - (b.due ? new Date(b.due) : Infinity) || 0);
        meta("reminders", `${all.length} open`);
        bus.emit("reminders", all);
        list.innerHTML = all.slice(0, 200).map((r) => { const w = r.due ? when(r.due) : { text: "", cls: "" }; return `<div class="row"><button class="tick" data-id="${esc(r.id)}" aria-label="Mark done: ${esc(r.title)}"></button><a title="${esc(r.title)}">${esc(r.title)}<span class="sub">${esc(r.list)}</span></a><span class="r ${w.cls}">${w.text}</span></div>`; }).join("") || `<div class="muted">No open reminders.</div>`;
        list.querySelectorAll("[data-id]").forEach((b) => (b.onclick = async () => {
          b.disabled = true; b.classList.add("on");
          try { await api("/api/int/reminders/done", { method: "POST", body: { id: b.dataset.id } }); b.closest(".row").remove(); } catch (e) { b.disabled = false; b.classList.remove("on"); toast(e.message); }
        }));
      } catch (e) { list.innerHTML = `<div class="int-empty amber">${esc(e.message)}</div>`; }
      busy = false;
    }
    body.querySelector("#rm-add").onsubmit = async (e) => {
      e.preventDefault();
      const t = body.querySelector("#rm-t"), d = body.querySelector("#rm-d");
      if (!t.value.trim()) return;
      try { await api("/api/int/reminders/add", { method: "POST", body: { title: t.value.trim(), due: d.value ? new Date(d.value).toISOString() : null } }); t.value = d.value = ""; load(); } catch (er) { toast(er.message); }
    };
    tools.querySelector(".re").onclick = load;
    let seen = false; // not read until you first open this star
    onShow("reminders", () => { if (!seen) load(); seen = true; });
    onRefresh(() => seen && load());
    meta("reminders", "open to load");
  },
};
