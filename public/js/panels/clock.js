// Clock star: local time, world clocks, and a countdown timer.
const ZONES = [["New York", "America/New_York"], ["Los Angeles", "America/Los_Angeles"], ["London", "Europe/London"], ["Jerusalem", "Asia/Jerusalem"], ["Tokyo", "Asia/Tokyo"]];
export default {
  mount(el, { meta, toast }) {
    el.innerHTML = `<div class="panel-body clock"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92"/>${Array.from({ length: 60 }, (_, i) => `<line x1="100" y1="${i % 5 ? 12 : 12}" x2="100" y2="${i % 5 ? 16 : 23}" transform="rotate(${i * 6} 100 100)"/>`).join("")}<path id="ck-arc"/><line id="ck-h" x1="100" y1="106" x2="100" y2="54"/><line id="ck-m" x1="100" y1="108" x2="100" y2="32"/><line id="ck-s" x1="100" y1="114" x2="100" y2="22"/></svg>
      <div><div class="ck-big" id="ck-t"></div><div class="zones">${ZONES.map(([n], i) => `<div><span>${n}</span><b id="ck-z${i}"></b></div>`).join("")}</div></div>
      <div class="timer"><b id="ck-left">25:00</b><div><button data-min="5">5m</button><button data-min="25">25m</button><button data-min="50">50m</button><button id="ck-go">Start</button><button id="ck-reset">Reset</button></div></div></div>`;
    const $ = (id) => el.querySelector("#" + id);
    let len = 25 * 60, left = len, end = 0;
    const show = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const beep = () => { try { const a = new AudioContext(); [0, 0.35, 0.7].forEach((t) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g).connect(a.destination); g.gain.setValueAtTime(0.15, a.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + t + 0.28); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.3); }); setTimeout(() => a.close(), 1500); } catch {} };
    function tick() {
      const d = new Date(), s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
      [["ck-s", s * 6], ["ck-m", m * 6], ["ck-h", h * 30]].forEach(([id, a]) => $(id).setAttribute("transform", `rotate(${a} 100 100)`));
      $("ck-t").textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
      ZONES.forEach(([, z], i) => ($("ck-z" + i).textContent = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: z })));
      if (end) {
        left = Math.max(0, (end - Date.now()) / 1000);
        if (!left) { end = 0; beep(); toast("Timer finished"); left = len; }
      }
      $("ck-left").textContent = show(Math.ceil(left));
      $("ck-go").textContent = end ? "Pause" : "Start";
      const f = Math.min(0.9999, left / len), a = f * Math.PI * 2;
      $("ck-arc").setAttribute("d", end ? `M100 2A98 98 0 ${f > 0.5 ? 1 : 0} 1 ${100 + 98 * Math.sin(a)} ${100 - 98 * Math.cos(a)}` : "");
      meta("clock", end ? show(Math.ceil(left)) : d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    }
    el.querySelectorAll("[data-min]").forEach((b) => (b.onclick = () => { len = left = b.dataset.min * 60; if (end) end = Date.now() + left * 1000; tick(); }));
    $("ck-go").onclick = () => { end = end ? 0 : Date.now() + left * 1000; tick(); };
    $("ck-reset").onclick = () => { end = 0; left = len; tick(); };
    setInterval(tick, 1000);
    tick();
  },
};
