// File explorer panel: browse, preview, open in Finder, hand files to the assistant.
export default {
  mount(el, { api, bus, frame, esc, bytes, toast }, opts = {}) {
    // opts.start: first folder, opts.buttons: extra toolbar html, opts.silent: don't share the folder with Terminal
    const { body, tools } = frame(el, "", `${opts.buttons || ""}<button class="f-up">Up</button><button class="f-home">${opts.start ? "My Drive" : "Home"}</button><button class="f-hidden" title="Show hidden files">Hidden</button>`);
    body.insertAdjacentHTML("beforebegin", `<div class="crumbs"><input class="f-path" aria-label="Folder" spellcheck="false" /></div>`);
    body.innerHTML = `<ul class="file-list"></ul>`;
    const list = body.querySelector("ul");
    const pathInput = el.querySelector(".f-path");
    let home = opts.start || "~", cur = null, parent = null, hidden = false;

    async function go(p) {
      try {
        const d = await api(`/api/files/list?path=${encodeURIComponent(p || "~")}&hidden=${hidden ? 1 : 0}`);
        cur = d.path;
        parent = d.parent;
        pathInput.value = cur;
        list.innerHTML = d.items
          .map(
            (it, i) => `<li data-i="${i}" title="${esc(it.path)}">
              <span class="ico">${it.dir ? "▣" : "▢"}</span>
              <span>${esc(it.name)}</span>
              <span class="meta">${it.dir ? "" : bytes(it.size)}</span></li>`,
          )
          .join("") || `<li><span></span><span class="muted">(empty)</span><span></span></li>`;
        list.querySelectorAll("li[data-i]").forEach((li) => {
          const it = d.items[li.dataset.i];
          li.onclick = () => (it.dir ? go(it.path) : preview(it));
        });
        if (!opts.silent) bus.emit("files:cwd", cur);
      } catch (e) {
        toast(e.message);
      }
    }

    const openFile = (it, reveal) => api("/api/files/open", { method: "POST", body: { path: it.path, reveal } }).catch((er) => toast(er.message));
    async function preview(it) {
      if (/\.(gdoc|gsheet|gslides|gform|gdraw)$/i.test(it.name)) return openFile(it, false); // opens in the browser
      el.querySelector(".preview")?.remove();
      const box = document.createElement("div");
      box.className = "preview";
      box.innerHTML = `<div class="bar"><span class="name">${esc(it.name)}</span>
        <button data-a="ask">Ask JARVIS</button><button data-a="open">Open</button><button data-a="reveal">Finder</button><button data-a="close">✕</button></div>
        <pre>Loading...</pre>`;
      el.appendChild(box);
      const pre = box.querySelector("pre");
      try {
        const f = await api(`/api/files/read?path=${encodeURIComponent(it.path)}`);
        pre.textContent = f.binary ? `Binary file (${bytes(f.size)}). Use Open to view it.` : f.content + (f.truncated ? "\n\n... (truncated)" : "");
      } catch (e) {
        pre.textContent = e.message;
      }
      box.querySelector(".bar").onclick = (e) => {
        const a = e.target.dataset.a;
        if (a === "close") box.remove();
        if (a === "open" || a === "reveal") openFile(it, a === "reveal");
        if (a === "ask") bus.emit("draft", `Take a look at ${it.path} and `);
      };
    }

    pathInput.addEventListener("keydown", (e) => e.key === "Enter" && go(pathInput.value));
    tools.querySelector(".f-up").onclick = () => parent && go(parent);
    tools.querySelector(".f-home").onclick = () => go(home);
    tools.querySelector(".f-hidden").onclick = (e) => {
      hidden = !hidden;
      e.target.classList.toggle("active", hidden);
      go(cur);
    };
    go(home);
    return { go: (p) => { home = p; go(p); } };
  },
};
