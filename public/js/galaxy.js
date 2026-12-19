// The main screen: a Milky Way style spiral (three.js) with named stars on it.
// Each star is a small node network; fibre bundles and moving pulses link them.
// Drag to turn, scroll to zoom. Names are HTML buttons placed over the canvas.
let THREE = null;
try { THREE = await import("../vendor/three/three.module.min.js"); } catch { console.warn("three.js not found; run npm install"); }

const VERT = `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float px;
void main(){ vC=color; vA=alpha; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=max(1.,size*px/-p.z); gl_Position=projectionMatrix*p; }`;
const FRAG = `varying vec3 vC; varying float vA; uniform float gain;
void main(){ float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),1.8); gl_FragColor=vec4(vC*a*vA*gain,1.); }`;

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);

export function createGalaxy({ stars, edges, onOpen }) {
  const canvas = document.getElementById("galaxy");
  const layer = document.getElementById("stars");
  const screen = {}; // id -> {x, y}
  const nodes = {};
  for (const s of stars) {
    const b = document.createElement("button");
    b.className = `star${s.core ? " core" : ""}${s.sim ? " sim" : ""}`;
    b.style.setProperty("--c", s.color);
    b.innerHTML = `<i></i><span class="tag"></span>`;
    b.querySelector(".tag").textContent = s.name;
    b.setAttribute("aria-label", `Open ${s.name}`);
    b.onclick = () => onOpen(s.id);
    layer.appendChild(b);
    nodes[s.id] = { s, el: b, tag: b.querySelector(".tag"), side: 0 };
    screen[s.id] = { x: innerWidth / 2 + s.x * 60, y: innerHeight / 2 + s.z * 50 };
  }

  let hover = null, focus = null;
  for (const id in nodes) {
    const el = nodes[id].el;
    el.onpointerenter = el.onfocus = () => (hover = id);
    el.onpointerleave = el.onblur = () => (hover = null);
  }

  // Keep names from sitting on top of each other: try below, above, right, left.
  function placeTags() {
    const boxes = Object.values(nodes).map((n) => ({ x0: screen[n.s.id].x - 12, x1: screen[n.s.id].x + 12, y0: screen[n.s.id].y - 12, y1: screen[n.s.id].y + 12, id: n.s.id }));
    const hit = (a) => boxes.some((b) => b.id !== a.id && a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);
    for (const n of Object.values(nodes)) {
      const { x, y } = screen[n.s.id], w = (n.w ||= n.tag.offsetWidth) / 2, gap = n.s.core ? 34 : 16, id = n.s.id;
      const at = [
        { x0: x - w, x1: x + w, y0: y + gap, y1: y + gap + 20, id },
        { x0: x - w, x1: x + w, y0: y - gap - 20, y1: y - gap, id },
        { x0: x + gap, x1: x + gap + 2 * w, y0: y - 10, y1: y + 10, id },
        { x0: x - gap - 2 * w, x1: x - gap, y0: y - 10, y1: y + 10, id },
      ];
      let k = n.side;
      if (hit(at[k])) k = Math.max(0, at.findIndex((b) => !hit(b)));
      if (k !== n.side || !n.el.dataset.side) { n.side = k; n.el.dataset.side = ["b", "t", "r", "l"][k]; }
      boxes.push(at[k]);
    }
  }
  const putLabels = () => {
    for (const id in nodes) nodes[id].el.style.transform = `translate(${screen[id].x.toFixed(1)}px,${screen[id].y.toFixed(1)}px)`;
  };
  const api = {
    pos: (id) => screen[id],
    focus: (id) => { focus = id; wake(); },
    rename(id, name) { nodes[id].tag.textContent = name; nodes[id].w = 0; nodes[id].el.setAttribute("aria-label", `Open ${name}`); },
    mark(id, on) { nodes[id].el.classList.toggle("open", on); },
    onFrame: null,
  };
  let lastInput = 0;
  const wake = () => (lastInput = performance.now());

  let renderer;
  if (THREE) {
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" }); } catch {}
  }
  if (!renderer) { // no WebGL: a flat map of the same stars
    const flat = () => {
      for (const s of stars) screen[s.id] = { x: innerWidth / 2 + s.x * innerWidth * 0.042, y: innerHeight / 2 + s.z * innerHeight * 0.052 };
      putLabels(); placeTags(); api.onFrame?.();
    };
    addEventListener("resize", flat);
    setTimeout(flat);
    return api;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setClearColor(0x05070a);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const px = { value: 600 };
  const add = THREE.AdditiveBlending;
  const mats = [];
  function points(list, gain = 1) {
    const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), a = new Float32Array(n);
    list.forEach((d, i) => { p.set(d.p, i * 3); c.set([d.c.r, d.c.g, d.c.b], i * 3); s[i] = d.s; a[i] = d.a; });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.setAttribute("size", new THREE.BufferAttribute(s, 1));
    g.setAttribute("alpha", new THREE.BufferAttribute(a, 1));
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { px, gain: { value: gain } }, blending: add, depthWrite: false, depthTest: false, transparent: true });
    mats.push(m);
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    return o;
  }
  const col = (h) => new THREE.Color(h);
  const mix = (a, b, t) => a.clone().lerp(b, t);

  // ---- the spiral: central bar, four arms, haze, pink star-forming knots ----
  const warm = col("#ffcf94"), pale = col("#cdd9ff"), blue = col("#6f92ff"), violet = col("#8a63e8"), pink = col("#ff6aa8"), teal = col("#58d8c6");
  const disc = [];
  const N = innerWidth < 900 ? 14000 : 42000;
  const armAt = (arm, r) => (arm * Math.PI) / 2 + 2.35 * Math.log(r / 1.1) + 0.5;
  for (let i = 0; i < N; i++) {
    if (i < N * 0.2) { // bar and bulge
      const x = gauss() * 1.25, z = gauss() * 0.55, t = 0.5;
      disc.push({ p: [x * Math.cos(t) - z * Math.sin(t), gauss() * 0.28, x * Math.sin(t) + z * Math.cos(t)], c: mix(warm, pale, Math.random() * 0.45), s: 0.03 + Math.random() * 0.04, a: 0.5 });
      continue;
    }
    const r = 1.3 + Math.pow(Math.random(), 0.8) * 10.5;
    const major = i % 5 < 3 ? (i % 2) * 2 : 1 + (i % 2) * 2; // two arms brighter, like the Milky Way
    const loose = Math.random() < 0.2;
    const th = loose ? Math.random() * 6.283 : armAt(major, r) + (gauss() * 0.36) / Math.sqrt(r) ;
    const f = r / 11.5;
    const c = f < 0.3 ? mix(warm, pale, f / 0.3) : mix(pale, Math.random() < 0.6 ? blue : violet, Math.min(1, (f - 0.3) * 1.7));
    const knot = !loose && Math.random() < 0.018;
    disc.push({ p: [r * Math.cos(th), gauss() * 0.12 * (1.4 - f), r * Math.sin(th)], c: knot ? pink : c, s: knot ? 0.15 : 0.034 + Math.pow(Math.random(), 6) * 0.11, a: (knot ? 0.75 : loose ? 0.4 : 1) * (1.2 - f * 0.5) });
  }
  for (let i = 0; i < 520; i++) { // soft haze along the arms
    const r = 1.4 + Math.random() * 8.5, th = armAt(i % 4, r) + gauss() * 0.16;
    disc.push({ p: [r * Math.cos(th), 0, r * Math.sin(th)], c: r < 3 ? warm : [blue, violet, violet, pink, teal][i % 5], s: 1.4 + Math.random() * 2, a: 0.06 });
  }
  disc.push({ p: [0, 0, 0], c: warm, s: 7, a: 0.3 }, { p: [0, 0, 0], c: pale, s: 2.4, a: 0.4 });
  const spiral = points(disc, 1);
  scene.add(spiral);
  const far = [];
  for (let i = 0; i < 1800; i++) {
    const v = new THREE.Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(70 + Math.random() * 40);
    far.push({ p: v.toArray(), c: mix(pale, warm, Math.random() * 0.6), s: 0.25 + Math.pow(Math.random(), 5) * 0.6, a: 0.5 });
  }
  scene.add(points(far));

  // ---- the named stars and their node networks ----
  const map = new THREE.Group();
  scene.add(map);
  const lineMat = (opacity) => new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: add, depthWrite: false, depthTest: false });
  function lines(segs, opacity) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(segs.flatMap((s) => s.p), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(segs.flatMap((s) => [s.c.r, s.c.g, s.c.b]), 3));
    const o = new THREE.LineSegments(g, lineMat(opacity));
    o.frustumCulled = false;
    return o;
  }
  for (const s of stars) {
    const n = nodes[s.id], c = col(s.color), g = new THREE.Group(), dots = [], segs = [];
    n.v = new THREE.Vector3(s.x, s.core ? 0.1 : (Math.sin(s.x * 7 + s.z * 3) * 0.35) + 0.25, s.z);
    g.position.copy(n.v);
    const spread = s.core ? 0.95 : 0.62, count = s.core ? 120 : s.sim ? 45 : 75;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const p = new THREE.Vector3(gauss(), gauss() * 0.6, gauss()).multiplyScalar(spread * (0.35 + Math.random() * 0.5));
      pts.push(p);
      const lit = Math.random() < 0.12;
      dots.push({ p: p.toArray(), c: lit ? col("#ffffff") : c, s: lit ? 0.12 : 0.05 + Math.random() * 0.09, a: 0.9 });
      if (i % 2 === 0) segs.push({ p: [0, 0, 0], c: mix(c, col("#ffffff"), 0.3) }, { p: p.toArray(), c: c.clone().multiplyScalar(0.35) });
      else if (i > 4) { const q = pts[(Math.random() * i) | 0]; if (q.distanceTo(p) < spread) segs.push({ p: p.toArray(), c: c.clone().multiplyScalar(0.5) }, { p: q.toArray(), c: c.clone().multiplyScalar(0.5) }); }
    }
    dots.push({ p: [0, 0, 0], c, s: s.core ? 2.6 : 1.5, a: 0.5 }, { p: [0, 0, 0], c: col("#ffffff"), s: s.core ? 0.7 : 0.4, a: 1 });
    n.dots = points(dots);
    n.web = lines(segs, 0.4);
    g.add(n.dots, n.web);
    n.g = g;
    map.add(g);
  }

  // ---- fibre bundles between stars, with pulses running along them ----
  const links = edges.filter(([a, b]) => nodes[a] && nodes[b]).map(([a, b]) => {
    const A = nodes[a], B = nodes[b], ca = col(A.s.color), cb = col(B.s.color), len = A.v.distanceTo(B.v), segs = [];
    const bend = new THREE.Vector3((B.v.z - A.v.z) * 0.16, 0.35, (A.v.x - B.v.x) * 0.16);
    const mid = A.v.clone().lerp(B.v, 0.5).add(bend);
    const curve = new THREE.QuadraticBezierCurve3(A.v, mid, B.v);
    for (let k = 0; k < 7; k++) {
      const j = () => gauss() * 0.06 * len * 0.4;
      const e = () => new THREE.Vector3(gauss() * 0.1, gauss() * 0.06, gauss() * 0.1);
      const cv = k ? new THREE.QuadraticBezierCurve3(A.v.clone().add(e()), mid.clone().add(new THREE.Vector3(j(), j() * 0.6, j())), B.v.clone().add(e())) : curve;
      const p = cv.getPoints(22);
      for (let i = 0; i < 22; i++) segs.push({ p: p[i].toArray(), c: mix(ca, cb, i / 22) }, { p: p[i + 1].toArray(), c: mix(ca, cb, (i + 1) / 22) });
    }
    const o = lines(segs, 0.2);
    map.add(o);
    return { a, b, curve, o, ca, cb };
  });
  const pulses = links.flatMap((l, i) => [0, 1].map((k) => ({ l, t: (i * 0.37 + k * 0.5) % 1, v: 0.07 + Math.random() * 0.08 })));
  const pulsePts = points(pulses.map((p) => ({ p: [0, 0, 0], c: mix(p.l.ca, col("#ffffff"), 0.6), s: 0.2, a: 1 })));
  map.add(pulsePts);

  // ---- camera: drag, zoom, drift ----
  let yaw = 0, pitch = 0.95, dist = 18.5, uYaw = 0, uPitch = 0.95, uDist = 18.5, drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); document.body.classList.add("dragging"); });
  canvas.addEventListener("pointermove", (e) => {
    wake();
    if (!drag) return;
    uYaw += (e.clientX - drag.x) * 0.004;
    uPitch = Math.min(1.5, Math.max(0.4, uPitch + (e.clientY - drag.y) * 0.003));
    drag = { x: e.clientX, y: e.clientY };
  });
  const drop = () => { drag = null; document.body.classList.remove("dragging"); };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); wake(); uDist = Math.min(30, Math.max(8, uDist + e.deltaY * 0.012)); }, { passive: false });
  canvas.addEventListener("dblclick", () => { uYaw = 0; uPitch = 0.95; uDist = 18.5; });

  let boost = 1, boostTo = 1;
  addEventListener("jarvis:state", (e) => (boostTo = ["PROCESSING", "RESPONDING", "EXECUTING"].includes(e.detail) ? 4 : e.detail === "LISTENING" ? 2 : 1));

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 1.3 ? 60 : 45;
    camera.updateProjectionMatrix();
    px.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    wake();
  };
  addEventListener("resize", resize);
  resize();

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const look = new THREE.Vector3(), want = new THREE.Vector3(), v = new THREE.Vector3(), tmp = new THREE.Vector3();
  let t = 0, last = performance.now(), frameNo = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    // 60 fps while you interact, about 30 when left alone (easier on the battery)
    if (now - lastInput > 4000 && boost < 1.1 && now - last < 30) return;
    const dt = Math.min((now - last) / 1000, 0.06);
    last = now;
    boost += (boostTo - boost) * 0.05;
    if (!still) t += dt;
    const k = 1 - Math.exp(-dt * 5);

    if (!still) spiral.rotation.y -= dt * 0.012 * boost;
    yaw += (uYaw + (still ? 0 : Math.sin(t * 0.06) * 0.1) - yaw) * k;
    pitch += (uPitch - pitch) * k;
    dist += (uDist - (focus ? 1.5 : 0) - dist) * k;
    want.set(0, 0, 0.25);
    if (focus) want.lerp(nodes[focus].v, 0.22);
    look.lerp(want, k);
    map.rotation.y = yaw;
    spiral.rotation.x = 0;
    camera.position.set(look.x, look.y + Math.sin(pitch) * dist, look.z + Math.cos(pitch) * dist);
    camera.lookAt(look);

    for (const id in nodes) {
      const n = nodes[id], on = id === hover || id === focus;
      n.g.rotation.y = t * 0.08 * (n.s.x > 0 ? 1 : -1);
      const sc = n.g.scale.x + ((on ? 1.35 : 1) - n.g.scale.x) * k;
      n.g.scale.setScalar(sc);
      n.web.material.opacity += ((on ? 0.95 : 0.4) - n.web.material.opacity) * k;
    }
    for (const l of links) {
      const on = [l.a, l.b].some((x) => x === hover || x === focus);
      l.o.material.opacity += ((on ? 0.75 : 0.2) - l.o.material.opacity) * k;
    }
    const pa = pulsePts.geometry.attributes.position;
    pulses.forEach((p, i) => { p.t = (p.t + dt * p.v * boost) % 1; p.l.curve.getPoint(p.t, tmp); pa.setXYZ(i, tmp.x, tmp.y, tmp.z); });
    pa.needsUpdate = true;

    renderer.render(scene, camera);
    map.updateMatrixWorld();
    for (const id in nodes) {
      v.copy(nodes[id].v).applyMatrix4(map.matrixWorld).project(camera);
      screen[id] = { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
    }
    putLabels();
    if (frameNo++ % 15 === 0) placeTags();
    api.onFrame?.();
  }
  requestAnimationFrame(frame);
  document.fonts?.ready.then(() => Object.values(nodes).forEach((n) => (n.w = 0)));
  return api;
}
