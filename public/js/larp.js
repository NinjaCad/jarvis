// Decorative stars: good-looking graphs that mean nothing. Drawn only while open.
const TAU = Math.PI * 2;
const rnd = (n) => Array.from({ length: n }, () => Math.random());
const rgba = (h, a) => `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(",")},${a})`;
const text = (g, s, x, y, c, size = 10, align = "left") => { g.fillStyle = c; g.font = `600 ${size + 1}px ${getComputedStyle(document.body).fontFamily}`; g.textAlign = align; g.fillText(s, x, y); };
const DIM = "#6d7a80";

const scenes = {
  pulsar() { // radar sweep + bars
    const blips = rnd(38).map((a) => ({ a: a * TAU, r: 0.15 + Math.random() * 0.82, s: 1 + Math.random() * 2.4 })), bars = rnd(11);
    return (g, W, H, t, c) => {
      const R = Math.min(W * 0.27, H * 0.42), x = R + 22, y = H / 2, a = (t * 0.9) % TAU;
      g.strokeStyle = rgba(c, 0.22);
      for (let i = 1; i <= 4; i++) { g.beginPath(); g.arc(x, y, (R * i) / 4, 0, TAU); g.stroke(); }
      g.beginPath(); g.moveTo(x - R, y); g.lineTo(x + R, y); g.moveTo(x, y - R); g.lineTo(x, y + R); g.stroke();
      for (let i = 0; i < 34; i++) { g.fillStyle = rgba(c, 0.18 * (1 - i / 34)); g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a - (i + 1) * 0.025, a - i * 0.025); g.fill(); }
      for (const b of blips) { const age = (a - b.a + TAU) % TAU; g.fillStyle = rgba(c, 0.15 + 0.85 * Math.max(0, 1 - age / 3)); g.beginPath(); g.arc(x + Math.cos(b.a) * b.r * R, y + Math.sin(b.a) * b.r * R, b.s, 0, TAU); g.fill(); }
      const bx = x + R + 34, bw = (W - bx - 18) / bars.length;
      text(g, "EMISSION BANDS", bx, y - R + 8, DIM);
      bars.forEach((b, i) => { const h = (0.25 + 0.7 * Math.abs(Math.sin(t * (0.4 + b * 0.5) + i))) * R * 1.6; g.fillStyle = i % 4 === 1 ? rgba(c, 0.4) : c; g.fillRect(bx + i * bw, y + R - h, bw - 5, h); });
    };
  },
  darkmatter() { // rotating wireframe sphere
    const n = 90, p = Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
    const e = [];
    p.forEach((a, i) => p.map((b, j) => [j, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2]).sort((x, y) => x[1] - y[1]).slice(1, 6).forEach(([j]) => i < j && e.push([i, j])));
    return (g, W, H, t, c) => {
      const R = Math.min(W, H) * 0.36, ca = Math.cos(t * 0.3), sa = Math.sin(t * 0.3);
      const q = p.map(([x, y, z], i) => { const k = 1 + 0.06 * Math.sin(t * 1.3 + i); const X = x * ca - z * sa, Z = x * sa + z * ca; return [W / 2 + X * R * k, H / 2 + (y * 0.95 - Z * 0.25) * R * k, Z]; });
      for (const [i, j] of e) { g.strokeStyle = rgba(c, 0.18 + 0.3 * (1 + q[i][2])); g.beginPath(); g.moveTo(q[i][0], q[i][1]); g.lineTo(q[j][0], q[j][1]); g.stroke(); }
      q.forEach((v, i) => { g.fillStyle = i % 13 === 0 ? "#ff8f45" : rgba("#ffffff", 0.35 + 0.3 * (1 + v[2])); g.beginPath(); g.arc(v[0], v[1], i % 13 === 0 ? 3.4 : 1.7, 0, TAU); g.fill(); });
      text(g, `MASS ${(26.8 + Math.sin(t * 0.4) * 0.3).toFixed(3)}%`, 16, H - 14, DIM); text(g, `θ ${((t * 17) % 360).toFixed(1)}°`, W - 16, H - 14, DIM, 10, "right");
    };
  },
  synapse() { // layered signal flow + ring gauges
    const cols = [2, 4, 5, 4, 7], links = [];
    cols.slice(0, -1).forEach((n, k) => { for (let i = 0; i < n; i++) for (let j = 0; j < cols[k + 1]; j++) if (Math.random() < 0.65) links.push([k, i, j, Math.random(), 0.15 + Math.random() * 0.35]); });
    return (g, W, H, t, c) => {
      const gh = H * 0.68, X = (k) => 24 + (k * (W - 48)) / 4, Y = (k, i) => 18 + ((i + 0.5) * (gh - 18)) / cols[k];
      for (const [k, i, j, o, s] of links) {
        const x0 = X(k), y0 = Y(k, i), x1 = X(k + 1), y1 = Y(k + 1, j), m = (x0 + x1) / 2;
        g.strokeStyle = rgba(c, 0.28); g.beginPath(); g.moveTo(x0, y0); g.bezierCurveTo(m, y0, m, y1, x1, y1); g.stroke();
        const u = (t * s + o) % 1, v = 1 - u, bx = v ** 3 * x0 + 3 * v * v * u * m + 3 * v * u * u * m + u ** 3 * x1, by = v ** 3 * y0 + 3 * v * v * u * y0 + 3 * v * u * u * y1 + u ** 3 * y1;
        g.fillStyle = "#fff"; g.beginPath(); g.arc(bx, by, 1.8, 0, TAU); g.fill();
      }
      cols.forEach((n, k) => { for (let i = 0; i < n; i++) { const h = (gh / n) * 0.5; g.fillStyle = c; g.fillRect(X(k) - 3, Y(k, i) - h / 2, 6, h); } });
      [0.64, 0.81, 0.36].forEach((b, i) => {
        const r = H * 0.1, x = W * (0.2 + i * 0.3), y = H * 0.85, f = b + 0.06 * Math.sin(t * 0.8 + i * 2);
        g.lineWidth = 5; g.strokeStyle = rgba(c, 0.16); g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
        g.strokeStyle = c; g.beginPath(); g.arc(x, y, r, -TAU / 4, -TAU / 4 + f * TAU); g.stroke(); g.lineWidth = 1;
        text(g, Math.round(f * 100) + "%", x, y + 4, "#dfe7ea", 11, "center");
      });
    };
  },
  quantum() { // drift line, noisy line, bars
    const ph = rnd(9).map((x) => x * TAU), bars = rnd(8);
    return (g, W, H, t, c) => {
      const line = (y, amp, color, f) => { g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath(); for (let x = 16; x <= W - 16; x += 3) { const v = y + amp * f(x / 40 + t * 0.7); x === 16 ? g.moveTo(x, v) : g.lineTo(x, v); } g.stroke(); g.lineWidth = 1; };
      line(H * 0.16, H * 0.05, "#5ee6c8", (x) => Math.sin(x * 0.35) + 0.4 * Math.sin(x * 0.9 + ph[0]));
      line(H * 0.38, H * 0.03, c, (x) => Math.sin(x * 6 + ph[1]) + 1.1 * Math.sin(x * 2.3 + ph[2]) + 0.7 * Math.sin(x * 11));
      const bw = (W - 32) / bars.length, base = H - 26;
      g.setLineDash([4, 4]); g.strokeStyle = rgba(c, 0.6); g.beginPath(); g.moveTo(16, H * 0.66); g.lineTo(W - 16, H * 0.66); g.stroke(); g.setLineDash([]);
      bars.forEach((b, i) => { const h = H * 0.4 * (0.2 + 0.75 * Math.abs(Math.sin(t * 0.35 + b * 9))); g.fillStyle = h > H * 0.3 ? "#5ee6c8" : c; g.fillRect(16 + i * bw, base - h, bw - 8, h); text(g, "q" + i, 16 + i * bw + (bw - 8) / 2, H - 10, DIM, 9, "center"); });
      text(g, "PHASE DRIFT", 16, 14, DIM); text(g, "NOISE FLOOR", 16, H * 0.3, DIM);
    };
  },
  wormhole() { // tunnel
    const s = rnd(120).map((a) => ({ a: a * TAU, z: Math.random() }));
    return (g, W, H, t, c) => {
      const x = W / 2, y = H / 2, R = Math.min(W, H) * 0.47;
      for (let i = 0; i < 18; i++) {
        const z = ((i / 18 + t * 0.06) % 1) ** 2.2, k = z * R, ox = Math.sin(t * 0.5 + i * 0.2) * 18 * (1 - z), oy = Math.cos(t * 0.4 + i * 0.2) * 14 * (1 - z);
        g.strokeStyle = rgba(i % 5 === 0 ? "#a88bfa" : c, 0.12 + z * 0.6);
        g.beginPath(); for (let j = 0; j <= 10; j++) { const a = (j / 10) * TAU + t * 0.15 + i * 0.12; g.lineTo(x + ox + Math.cos(a) * k, y + oy + Math.sin(a) * k); } g.stroke();
      }
      for (const p of s) { const z = ((p.z + t * 0.12) % 1) ** 2.4; g.fillStyle = rgba("#ffffff", z); g.beginPath(); g.arc(x + Math.cos(p.a + t * 0.1) * z * R, y + Math.sin(p.a + t * 0.1) * z * R, 0.5 + z * 1.8, 0, TAU); g.fill(); }
      text(g, `TRANSIT ${(t * 3.7 % 100).toFixed(1)}%`, 16, H - 14, DIM); text(g, "EXIT: UNKNOWN", W - 16, H - 14, DIM, 10, "right");
    };
  },
};

export function mountLarp(el, star, wins) {
  el.innerHTML = `<canvas class="larp"></canvas>`;
  const cv = el.firstChild, g = cv.getContext("2d"), draw = scenes[star.id]();
  let live = false;
  const loop = (now) => {
    if (!wins.isOpen(star.id)) { live = false; return; }
    const d = Math.min(devicePixelRatio, 2), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, W, H);
    draw(g, W, H, now / 1000, star.color);
    requestAnimationFrame(loop);
  };
  wins.onShow(star.id, () => { if (!live) { live = true; requestAnimationFrame(loop); } });
}
