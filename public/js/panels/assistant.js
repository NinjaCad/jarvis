// Assistant: the center of the HUD. Reactor ring + waveform, spoken/typed
// input, reply shown as a subtitle, full conversation in the LOG drawer.
// Engine is Claude Code (CLI) or the Anthropic API, chosen by the server.
import { md } from "../md.js";

export default {
  mount(root, { api, stream, bus, esc, toast, setCore, open }) {
    const $ = (id) => document.getElementById(id);
    const input = $("ai-input"), sendBtn = $("ai-send"), subtitle = $("subtitle"), toolLine = $("tool-line");
    const chat = $("chat"), drawer = $("transcript");
    let sessionId = localStorage.getItem("jarvis-session") || null;
    let cwd = null, running = null, startedAt = 0, lastSystem = null;
    let speak = localStorage.getItem("jarvis-voice") === "1";
    $("ai-voice").classList.toggle("active", speak);

    // ---------- waveform ----------
    const canvas = $("wave"), g = canvas.getContext("2d");
    let level = 0.12, target = 0.12;
    const BARS = 160;
    const phase = Array.from({ length: BARS }, () => Math.random() * Math.PI * 2);
    function draw(t) {
      requestAnimationFrame(draw);
      if (!canvas.offsetParent) return; // pop-up closed
      level += (target - level) * 0.06;
      const W = canvas.width, c = W / 2;
      g.clearRect(0, 0, W, W);
      const r0 = W * 0.235;
      for (let i = 0; i < BARS; i++) {
        const a = (i / BARS) * Math.PI * 2;
        const n = 0.5 + 0.5 * Math.sin(t / 260 + phase[i]) * Math.sin(t / 610 + i * 0.37);
        const len = W * (0.012 + level * 0.09 * n + (i % 4 === 0 ? 0.008 : 0));
        const x1 = c + Math.cos(a) * r0, y1 = c + Math.sin(a) * r0;
        const x2 = c + Math.cos(a) * (r0 + len), y2 = c + Math.sin(a) * (r0 + len);
        const x0 = c + Math.cos(a) * (r0 - len * 0.45), y0 = c + Math.sin(a) * (r0 - len * 0.45);
        g.strokeStyle = `rgba(210,242,252,${0.35 + 0.5 * n * Math.min(1, level * 2)})`;
        g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x2, y2); g.stroke();
      }
      const grd = g.createRadialGradient(c, c, 0, c, c, r0 * 0.95);
      grd.addColorStop(0, `rgba(190,240,255,${0.10 + level * 0.25})`);
      grd.addColorStop(1, "rgba(60,140,170,0)");
      g.fillStyle = grd;
      g.beginPath(); g.arc(c, c, r0 * 0.95, 0, Math.PI * 2); g.fill();
    }
    requestAnimationFrame(draw);

    // ---------- idle readout follows the system ----------
    bus.on("system", (s) => {
      lastSystem = s;
      if (!running && !listening) setCore("STANDING BY", "SYSTEM LOAD", s.cpu, "%");
    });
    setInterval(() => {
      if (running) $("r-num").textContent = Math.floor((Date.now() - startedAt) / 1000);
    }, 250);
    bus.on("cwd", (d) => (cwd = d));

    // ---------- transcript ----------
    const add = (cls, html) => {
      const div = document.createElement("div");
      div.className = `msg ${cls}`;
      div.innerHTML = html;
      chat.appendChild(div);
      drawer.querySelector(".panel-body").scrollTop = 1e9;
      return div;
    };
    $("ai-log").onclick = () => drawer.classList.toggle("hidden");
    $("log-close").onclick = () => drawer.classList.add("hidden");


    api("/api/claude/status")
      .then((s) => {
        add("sys", `ENGINE · ${s.mode === "cli" ? "CLAUDE CODE (" + esc(s.permissionMode) + ")" : "ANTHROPIC API · " + esc(s.model)}`);
        if (s.mode === "cli" && !s.claudeCodeFound) {
          subtitle.innerHTML = md("I can't find **Claude Code** on this Mac yet. Install it, or set `CLAUDE_MODE=api` in `.env`, then restart me.");
        }
      })
      .catch((e) => add("err", esc(e.message)));

    // ---------- voice out ----------
    const say = (text) => {
      if (!speak || !("speechSynthesis" in window)) return;
      const clean = text.replace(/```[\s\S]*?```/g, " code omitted. ").replace(/[#*`_>\[\]()|]/g, "").slice(0, 1400);
      const u = new SpeechSynthesisUtterance(clean);
      u.voice = speechSynthesis.getVoices().find((v) => /Daniel|Arthur|Oliver|en-GB/i.test(v.name + v.lang)) || null;
      u.rate = 1.03;
      u.onstart = () => (target = 0.7);
      u.onend = () => (target = 0.12);
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    };

    // ---------- send ----------
    async function send(text) {
      text = (text ?? input.value).trim();
      if (!text) return;
      if (running) return toast("Still working on the last request...");
      input.value = "";
      input.style.height = "";
      add("user", `<div class="who">YOU</div>${esc(text).replace(/\n/g, "<br>")}`);
      const bubble = add("ai", `<div class="who">JARVIS</div><div class="content"></div>`);
      let content = bubble.querySelector(".content");
      let segment = "", full = "";
      subtitle.innerHTML = `<div class="you">“${esc(text.length > 140 ? text.slice(0, 140) + "…" : text)}”</div><div class="cursor"></div>`;
      toolLine.textContent = "";
      document.body.classList.add("thinking");
      target = 0.45;
      startedAt = Date.now();
      setCore("PROCESSING", "SECONDS", "0", "s");
      sendBtn.textContent = "STOP";

      running = stream("/api/claude/chat", { message: text, sessionId, cwd }, (ev) => {
        if (ev.type === "session" && ev.sessionId) {
          sessionId = ev.sessionId;
          localStorage.setItem("jarvis-session", sessionId);
        } else if (ev.type === "text") {
          segment += ev.text;
          full += ev.text;
          content.innerHTML = md(segment);
          subtitle.innerHTML = md(segment) || "";
          subtitle.lastElementChild?.classList.add("cursor");
          subtitle.scrollTop = subtitle.scrollHeight;
          target = 0.85;
          setCore("RESPONDING");
        } else if (ev.type === "break") {
          target = 0.45;
        } else if (ev.type === "tool") {
          const i = ev.input || {};
          const arg = i.command || i.file_path || i.path || i.pattern || i.url || i.description || "";
          const line = `⟢ ${ev.name} ${typeof arg === "string" ? arg : ""}`;
          toolLine.textContent = line;
          const t = document.createElement("div");
          t.className = "tool-call";
          t.textContent = line;
          content.after(t);
          const next = document.createElement("div");
          next.className = "content";
          t.after(next);
          content = next;
          segment = "";
          setCore("EXECUTING");
        } else if (ev.type === "done") {
          if (ev.sessionId) {
            sessionId = ev.sessionId;
            localStorage.setItem("jarvis-session", sessionId);
          }
          if (ev.isError && ev.error) { add("err", esc(ev.error)); subtitle.innerHTML = `<span class="amber">${esc(ev.error)}</span>`; }
        } else if (ev.type === "error") {
          add("err", esc(ev.message));
          subtitle.innerHTML = `<span class="amber">${esc(ev.message)}</span>`;
        }
      });
      try {
        await running.done;
      } catch (e) {
        if (e.name !== "AbortError") { add("err", esc(e.message)); subtitle.innerHTML = `<span class="amber">${esc(e.message)}</span>`; }
      }
      subtitle.querySelectorAll(".cursor").forEach((c) => c.classList.remove("cursor"));
      if (!full && !subtitle.querySelector(".amber")) subtitle.innerHTML = `<span class="muted">Done.</span>`;
      // Show the final answer (the last text block) as the subtitle.
      if (segment) subtitle.innerHTML = md(segment);
      running = null;
      sendBtn.textContent = "SEND";
      document.body.classList.remove("thinking");
      target = 0.12;
      setCore("STANDING BY", "SYSTEM LOAD", lastSystem?.cpu ?? "--", "%");
      say(segment || full);
    }

    sendBtn.onclick = () => (running ? (running.abort(), toast("Stopped")) : send());
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    });
    input.addEventListener("input", () => {
      input.style.height = "auto";
      input.style.height = Math.min(input.scrollHeight, 120) + "px";
    });
    $("ai-new").onclick = () => {
      if (sessionId) api("/api/claude/reset", { method: "POST", body: { sessionId } }).catch(() => {});
      sessionId = null;
      localStorage.removeItem("jarvis-session");
      chat.innerHTML = "";
      add("sys", "NEW CONVERSATION");
      subtitle.innerHTML = md("Fresh start. What do you need?");
    };
    $("ai-voice").onclick = (e) => {
      speak = !speak;
      localStorage.setItem("jarvis-voice", speak ? "1" : "0");
      e.target.classList.toggle("active", speak);
      if (!speak) speechSynthesis?.cancel();
    };

    // ---------- voice in: hold the ring, press MIC, or Option+Space ----------
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null, listening = false, heard = "";
    function startListening() {
      if (!SR) return toast("Voice input needs Chrome or Safari");
      if (listening || running) return;
      speechSynthesis?.cancel();
      rec = new SR();
      rec.lang = navigator.language || "en-US";
      rec.interimResults = true;
      rec.continuous = true;
      heard = "";
      listening = true;
      document.body.classList.add("listening");
      $("ai-mic").classList.add("active");
      target = 0.6;
      setCore("LISTENING", "GO AHEAD", "··", "");
      subtitle.innerHTML = `<span class="muted">Listening…</span>`;
      rec.onresult = (e) => {
        heard = Array.from(e.results).map((r) => r[0].transcript).join("");
        subtitle.innerHTML = `<div class="you">“${esc(heard)}”</div>`;
      };
      rec.onerror = (e) => toast(`Mic: ${e.error}`);
      rec.onend = () => {
        listening = false;
        document.body.classList.remove("listening");
        $("ai-mic").classList.remove("active");
        target = 0.12;
        if (heard.trim()) send(heard);
        else setCore("STANDING BY", "SYSTEM LOAD", lastSystem?.cpu ?? "--", "%");
      };
      rec.start();
    }
    const stopListening = () => listening && rec?.stop();

    const reactor = $("reactor");
    let holdTimer = null;
    reactor.addEventListener("pointerdown", () => { holdTimer = setTimeout(startListening, 180); });
    const release = () => { clearTimeout(holdTimer); stopListening(); };
    reactor.addEventListener("pointerup", release);
    reactor.addEventListener("pointerleave", release);
    $("ai-mic").onclick = () => (listening ? stopListening() : startListening());
    window.addEventListener("keydown", (e) => {
      if (e.altKey && e.code === "Space") { e.preventDefault(); open(); listening ? stopListening() : startListening(); }
      if (e.key === "Escape" && !drawer.classList.contains("hidden")) drawer.classList.add("hidden");
    });

    // Other panels can hand things to the assistant.
    bus.on("ask", (text) => { open(); send(text); });
    bus.on("draft", (text) => { open(); input.value = text; input.focus(); });
  },
};
