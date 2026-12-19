// System diagnostics panel: live readings from this Mac.
function gauge(label, id) {
  const C = 2 * Math.PI * 34;
  return `<div class="gauge">
    <svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="g-bg"/>
      <circle cx="40" cy="40" r="34" class="g-fg" id="${id}" stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 40 40)"/>
      <text x="40" y="46" class="g-val" id="${id}-v">--</text></svg>
    <div class="g-lbl">${label}</div></div>`;
}
function setGauge(id, pct) {
  const C = 2 * Math.PI * 34;
  const el = document.getElementById(id);
  if (!el) return;
  el.style.strokeDashoffset = `${C * (1 - Math.min(pct, 100) / 100)}px`;
  el.classList.toggle("hot", pct >= 80);
  document.getElementById(id + "-v").textContent = `${Math.round(pct)}%`;
}
const dur = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `${d ? d + "d " : ""}${h}h ${m}m`;
};
function spark(svg, data, max) {
  // Stretch whatever history we have across the full width.
  const n = Math.max(data.length, 2);
  const m = Math.max(max ?? Math.max(...data, 1), 1);
  const pts = data.map((v, i) => `${(i / (n - 1)) * 100},${30 - (v / m) * 27}`).join(" ");
  svg.querySelector("polyline").setAttribute("points", pts);
  svg.querySelector("polygon").setAttribute("points", data.length > 1 ? `0,30 ${pts} 100,30` : "");
}
const push = (arr, v) => { arr.push(v); if (arr.length > 40) arr.shift(); };

export default {
  mount(el, { api, bus, frame, bytes, esc, meta, toast }) {
    const { body } = frame(el, "System", `<span id="sys-os"></span>`);
    body.innerHTML = `
      <div class="gauges">${gauge("CPU", "g-cpu")}${gauge("MEMORY", "g-mem")}${gauge("DISK", "g-disk")}</div>
      <div class="sys-grid">
        <div><div class="section-lbl">CPU cores</div>
          <div class="cores" id="sys-cores"></div>
          <svg class="spark" id="sp-cpu" viewBox="0 0 100 30" preserveAspectRatio="none"><polygon/><polyline/></svg></div>
        <div><div class="section-lbl">Network</div>
          <div class="io-row"><span>▼ <b id="net-down">--</b></span><span>▲ <b id="net-up">--</b></span></div>
          <svg class="spark" id="sp-net" viewBox="0 0 100 30" preserveAspectRatio="none"><polygon/><polyline/></svg></div>
      </div>
      <div class="io-row muted" id="disk-io"></div>
      <div class="section-lbl">Top processes</div>
      <table class="procs"><thead><tr><th>Process</th><th>CPU</th><th>Mem</th></tr></thead><tbody id="sys-procs"></tbody></table>
      <dl class="kv" id="sys-kv"></dl>`;
    let offline = false;
    const hist = { cpu: [], net: [] };
    const rate = (b) => (b == null ? "--" : `${bytes(b)}/s`);

    const refresh = async () => {
      try {
        const s = await api("/api/system");
        offline = false;
        bus.emit("system", s);
        meta("system", `${s.cpu}% cpu`);
        document.getElementById("sys-os").textContent = s.osVersion || "";
        setGauge("g-cpu", s.cpu);
        setGauge("g-mem", (s.mem.used / s.mem.total) * 100);
        if (s.disk?.total) setGauge("g-disk", (s.disk.used / s.disk.total) * 100);

        document.getElementById("sys-cores").innerHTML = s.perCore
          .map((p, i) => `<div class="core-bar" title="Core ${i + 1}: ${p}%"><i style="height:${Math.max(p, 2)}%" class="${p > 80 ? "hot" : ""}"></i></div>`)
          .join("");
        push(hist.cpu, s.cpu);
        spark(document.getElementById("sp-cpu"), hist.cpu, 100);

        document.getElementById("net-down").textContent = rate(s.net.down);
        document.getElementById("net-up").textContent = rate(s.net.up);
        push(hist.net, s.net.down + s.net.up);
        spark(document.getElementById("sp-net"), hist.net);
        document.getElementById("disk-io").innerHTML =
          s.disk?.read != null ? `<span>Disk read <b>${rate(s.disk.read)}</b></span><span>write <b>${rate(s.disk.write)}</b></span>` : "";

        document.getElementById("sys-procs").innerHTML = (s.processes?.top || []).slice(0, 5)
          .map((p) => `<tr><td title="PID ${p.pid}">${esc(p.name.split("/").pop())}</td><td>${p.cpu.toFixed(1)}%</td><td>${bytes(p.rss)}</td></tr>`)
          .join("");

        const b = s.battery;
        const rows = [
          ["Host", `${s.hostname}${s.model ? " · " + s.model : ""}`],
          ["Chip", `${s.cpuModel || s.arch} · ${s.cores} cores`],
          ["Memory", `${bytes(s.mem.used)} / ${bytes(s.mem.total)}${s.mem.swapUsed ? ` · swap ${bytes(s.mem.swapUsed)}` : ""}`],
          s.mem.wired != null && ["Mem detail", `app ${bytes(s.mem.app)} · wired ${bytes(s.mem.wired)} · compressed ${bytes(s.mem.compressed)}`],
          s.disk?.total && ["Disk", `${bytes(s.disk.free)} free of ${bytes(s.disk.total)}`],
          b && ["Power", `${b.percent}% · ${b.state}${b.remaining ? ` · ${b.remaining} left` : ""}`],
          b?.health && ["Battery", `health ${b.health}% · ${b.cycles ?? "?"} cycles${b.temperatureC ? ` · ${b.temperatureC}°C` : ""}`],
          ["Load", s.load.map((x) => x.toFixed(2)).join(" / ")],
          ["Processes", s.processes?.count ?? "--"],
          ["Uptime", dur(s.uptime)],
          ["Network", s.net.interfaces.map((n) => `${n.name} ${n.address}`).join(", ") || "offline"],
        ].filter(Boolean);
        document.getElementById("sys-kv").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd title="${esc(v)}">${esc(v)}</dd>`).join("");
      } catch (e) {
        if (!offline) { offline = true; toast("Jarvis stopped. Open it again from the Dock."); }
      }
    };
    refresh();
    setInterval(refresh, 2000);
  },
};
