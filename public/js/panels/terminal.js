// Terminal panel: run shell commands on your Mac with streamed output.
export default {
  mount(el, { stream, bus, frame, toast, open }) {
    const { body, tools } = frame(el, "Terminal", `<button id="t-sync" title="Jump to the folder open in Workspace">Sync</button><button id="t-clear">Clear</button>`);
    body.innerHTML = `<div class="term-out" id="t-out"></div>`;
    el.insertAdjacentHTML("beforeend", `<div class="term-in"><span class="prompt" id="t-prompt">~</span><span class="muted">❯</span><input id="t-input" spellcheck="false" placeholder="type a command, e.g. ls -la" /></div>`);
    const out = body.querySelector("#t-out");
    const input = el.querySelector("#t-input");
    const prompt = el.querySelector("#t-prompt");
    let cwd = "~";
    let filesCwd = null;
    let running = null;
    const history = JSON.parse(localStorage.getItem("jarvis-term-hist") || "[]");
    let hi = history.length;

    const setCwd = (d) => {
      cwd = d;
      prompt.textContent = d;
      prompt.title = d;
      bus.emit("cwd", d);
    };
    const write = (cls, text) => {
      const s = document.createElement("span");
      if (cls) s.className = cls;
      s.textContent = text;
      out.appendChild(s);
      body.scrollTop = body.scrollHeight;
    };

    bus.on("files:cwd", (d) => (filesCwd = d));
    tools.querySelector("#t-sync").onclick = () => filesCwd && setCwd(filesCwd);
    tools.querySelector("#t-clear").onclick = () => (out.innerHTML = "");

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp") { hi = Math.max(0, hi - 1); input.value = history[hi] || ""; e.preventDefault(); return; }
      if (e.key === "ArrowDown") { hi = Math.min(history.length, hi + 1); input.value = history[hi] || ""; e.preventDefault(); return; }
      if (e.key === "c" && e.ctrlKey && running) { running.abort(); write("err", "^C\n"); return; }
      if (e.key === "Enter") run(input.value.trim());
    });

    async function run(command) {
      if (!command || running) return;
      input.value = "";
      history.push(command);
      localStorage.setItem("jarvis-term-hist", JSON.stringify(history.slice(-200)));
      hi = history.length;
      if (command === "clear") { out.innerHTML = ""; return; }
      write("cmd", `❯ ${command}\n`);
      running = stream("/api/shell/run", { command, cwd }, (ev) => {
        if (ev.type === "stdout") write("", ev.data);
        if (ev.type === "stderr") write("err", ev.data);
        if (ev.type === "exit") {
          if (ev.code) write("exit", `[exit ${ev.code}]\n`);
          else if (!out.lastChild?.textContent.endsWith("\n")) write("", "\n");
          setCwd(ev.cwd);
        }
      });
      try { await running.done; } catch (er) { if (er.name !== "AbortError") write("err", er.message + "\n"); }
      running = null;
    }
    // Other stars can start a command here (the Predictions daily check does).
    bus.on("terminal:run", ({ command, done }) => {
      if (running) return toast("The terminal is busy. Try again when it finishes.");
      open();
      run(command).then(done);
    });

    write("exit", "Commands run as you on this Mac. Ctrl+C stops a running command.\n");
  },
};
