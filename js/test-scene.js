// Test scene for look and speed: one block of benches, 600 people, soft shadows, one camera move.
// Nothing here is a historical claim: seats, colours and people are only filling material for the test.
import * as T from "../lib/three.js";
import { person, rounded, sweep, PART } from "./models.js";

const { Fn, float, vec2, vec3, vec4, mix, sin, cos, abs, fract, floor, pow, clamp, smoothstep, step, length, atan, hash, attribute, instancedBufferAttribute,
  uv, texture, time, positionGeometry, normalGeometry, normalLocal, positionWorld, normalView, positionViewDirection, vertexStage, varying, select, uniform,
  mx_noise_float, mx_fractal_noise_float, screenUV, screenCoordinate, interleavedGradientNoise, vogelDiskSample } = T;
const $ = (id) => document.getElementById(id), query = new URLSearchParams(location.search);
export const PEOPLE = 600, ROWS = 12, FIRST = 14.5, DEPTH = 0.98, RISE = 0.25;

// ---- Picture ----
const canvas = $("stage");
const renderer = new T.WebGPURenderer({ canvas, antialias: true, powerPreference: "high-performance", forceWebGL: query.has("webgl") });
await renderer.init();
const backend = renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2";
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(36, 1, 0.1, 120);
scene.backgroundNode = mix(T.color("#2a4a4c"), T.color("#071013"), smoothstep(0.0, 0.8, screenUV.distance(vec2(0.42, 0.25))));

// ---- Light: a glass ceiling. It lights the scene softly and is reflected in the polished wood. ----
{
  const sky = new T.Scene(), panel = (w, d, x, z, colour, strength) => {
    const m = new T.Mesh(new T.BoxGeometry(w, 0.1, d), new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(strength) })); m.position.set(x, 9, z); sky.add(m);
  };
  const room = new T.Mesh(new T.BoxGeometry(30, 20, 30), new T.MeshBasicMaterial({ color: "#3b2a1d", side: T.DoubleSide })); sky.add(room);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) panel(3.6, 3.6, x * 4.4, z * 4.4, "#ffe9c6", 5.5);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(sky, 0.02).texture; scene.environmentIntensity = 0.2;
}
const sun = new T.DirectionalLight("#ffdcaa", 5.2);
sun.position.set(-17, 19, -24); sun.target.position.set(0, 1, -18);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 16, bottom: -16, near: 4, far: 50 });
sun.shadow.normalBias = 0.018; sun.shadow.bias = -0.0003; sun.shadow.autoUpdate = false;
// Softer edges than the built-in filter: 12 samples in a spiral around each point, turned a little for every pixel.
const SAMPLES = 12, SOFT = 4.2 / 2048;
sun.shadow.filterNode = Fn(({ depthTexture, shadowCoord }) => {
  const turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2);
  let light = float(0);
  for (let i = 0; i < SAMPLES; i++) light = light.add(texture(depthTexture, shadowCoord.xy.add(vogelDiskSample(i, SAMPLES, turn).mul(SOFT))).compare(shadowCoord.z));
  return light.div(SAMPLES);
});
// The front light has no shadow. It comes in low, so it reaches the faces and hardly touches the desks: the soft shadows stay visible.
const front = new T.DirectionalLight("#ffe9d2", 1.5); front.position.set(5, 6, 8); front.target.position.set(0, 1, -18);
scene.add(sun, sun.target, front, front.target);

// ---- Wood: a small TSL program paints the grain once into a picture. After that it costs one look-up per pixel. ----
const grain = new T.RenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.MirroredRepeatWrapping, wrapT: T.MirroredRepeatWrapping, anisotropy: 8 });
{
  const paint = new T.MeshBasicNodeMaterial();
  paint.colorNode = Fn(() => {
    const p = uv(), bend = mx_fractal_noise_float(p.mul(vec2(1.6, 6)), 3).mul(0.035);
    const rings = sin(p.y.add(bend).mul(150)).mul(0.5).add(0.5).pow(1.4); // broad year rings
    const fibre = mx_fractal_noise_float(p.mul(vec2(7, 210)), 3).mul(0.5).add(0.5); // fine lines along the wood
    const pores = smoothstep(0.42, 0.75, mx_noise_float(p.mul(vec2(28, 420))));
    const cloud = mx_fractal_noise_float(p.mul(vec2(3, 7)).add(9), 2).mul(0.5).add(0.5);
    return vec3(clamp(rings.mul(0.22).add(fibre.mul(0.5)).add(cloud.mul(0.34)), 0, 1), pores, cloud);
  })();
  renderer.setRenderTarget(grain); new T.QuadMesh(paint).render(renderer); renderer.setRenderTarget(null);
}
const wood = (dark, light, rough, shade = float(1)) => {
  const m = new T.MeshStandardNodeMaterial(), g = texture(grain.texture, uv());
  m.colorNode = mix(T.color(dark), T.color(light), g.r).mul(g.g.mul(-0.4).add(1)).mul(shade);
  m.roughnessNode = float(rough).add(g.g.mul(0.25)).sub(g.b.mul(0.12));
  return m;
};

// ---- Seats: three wedges with two aisles, exactly 600 places ----
const radius = (i) => FIRST + i * DEPTH, AISLE = 0.62, SPAN = 1.62;
const share = Array.from({ length: ROWS }, (_, i) => radius(i)), sum = share.reduce((a, b) => a + b);
const seats = [], wedges = [];
{
  let given = 0, carry = 0;
  for (let i = 0; i < ROWS; i++) for (let w = 0; w < 3; w++) {
    const r = radius(i), gap = AISLE / r, from = Math.PI / 2 + SPAN / 2 - w * SPAN / 3 - gap, to = Math.PI / 2 + SPAN / 2 - (w + 1) * SPAN / 3 + gap;
    carry += PEOPLE * share[i] / sum / 3;
    const n = Math.round(carry) - given; given += n;
    wedges.push({ r, h: i * RISE, from: to, to: from, n, i });
    for (let k = 0; k < n; k++) seats.push({ r, h: i * RISE, a: from + (to - from) * (k + 0.5) / n, t: (w + (k + 0.5) / n) / 3 });
  }
}

// ---- Benches ----
const add = (parts, material, cast = true, receive = true) => { const m = new T.Mesh(T.mergeGeometries(parts), material); m.castShadow = cast; m.receiveShadow = receive; m.frustumCulled = false; scene.add(m); return m; };
const ring = length(positionWorld.xz), row = fract(ring.sub(FIRST - 0.6).div(DEPTH)); // 0 = in front of the desk, 1 = next step
const angle = atan(positionWorld.z.negate(), positionWorld.x), third = SPAN / 3;
const toAisle = abs(fract(angle.sub(Math.PI / 2 - SPAN / 2).div(third).add(0.5)).sub(0.5)).mul(third).mul(ring); // metres to the next aisle
const under = smoothstep(AISLE + 0.25, AISLE - 0.1, toAisle); // 1 in the aisle, 0 between the benches
const A0 = Math.PI / 2 - SPAN / 2, A1 = Math.PI / 2 + SPAN / 2, OUT = 0.055;
const tops = [], brass = [], fronts = [], panels = [], slabs = [], backs = [], ends = [], runners = [];
for (let i = 0; i < ROWS; i++) {
  const r = radius(i), h = i * RISE;
  tops.push(sweep(rounded(r - 0.6, i === ROWS - 1 ? r + 1.05 : r + 0.42, i ? h - RISE - 0.05 : -0.35, h, 0.012, 1), A0 - OUT, A1 + OUT));
  brass.push(sweep(rounded(r - 0.612, r - 0.575, h - 0.028, h + 0.006, 0.005, 1), A0 - OUT, A1 + OUT));
  for (const a of [A0 + third, A1 - third]) {
    const w = (AISLE - 0.17) / r;
    runners.push(sweep(rounded(r - 0.62, r + 0.37, h - RISE - 0.02, h + 0.014, 0.012, 1), a - w, a + w));
  }
}
for (const w of wedges) {
  const { r, h, from, to, n } = w;
  fronts.push(sweep(rounded(r - 0.54, r - 0.5, h, h + 0.72, 0.006, 1), from, to));
  slabs.push(sweep(rounded(r - 0.6, r - 0.17, h + 0.715, h + 0.755, 0.016, 3), from - 0.002, to + 0.002));
  brass.push(sweep(rounded(r - 0.552, r - 0.535, h + 0.085, h + 0.1, 0.003, 1), from, to));
  backs.push(sweep(rounded(r + 0.17, r + 0.215, h + 0.36, h + 0.9, 0.02, 3), from, to), sweep(rounded(r - 0.02, r + 0.19, h + 0.37, h + 0.42, 0.015, 2), from, to));
  const each = (to - from) / n;
  for (let k = 0; k < n; k++) panels.push(sweep(rounded(r - 0.553, r - 0.53, h + 0.16, h + 0.62, 0.009, 1), from + each * (k + 0.12), from + each * (k + 0.88), 0.03));
  for (const a of [from, to]) { const half = 0.035 / r; ends.push(sweep(rounded(r - 0.62, r - 0.1, h, h + 0.8, 0.025, 3), a - half, a + half), sweep(rounded(r + 0.12, r + 0.25, h, h + 0.94, 0.025, 3), a - half, a + half)); }
}
const hollow = mix(smoothstep(0.0, 0.16, row).oneMinus().mul(0.75).add(smoothstep(0.75, 1.0, row).mul(0.5)).add(0.25), float(1), under); // darker under the benches
const low = (y0, y1, dark) => { const y = fract(positionWorld.y.div(RISE)).mul(0).add(positionWorld.y.sub(floor(ring.sub(FIRST - 0.63).div(DEPTH)).mul(RISE))); return mix(float(dark), float(1), smoothstep(y0, y1, y)); };
add(tops, wood("#3b2012", "#83502b", 0.72, hollow));
add(fronts, wood("#2a130b", "#5e3219", 0.42, low(0, 0.5, 0.45)));
add(panels, wood("#46240f", "#96592a", 0.36, low(0.1, 0.6, 0.6)));
add(slabs, wood("#5a3014", "#b0703a", 0.38));
add(backs, wood("#2f160c", "#6d3b1d", 0.4, low(0.3, 0.85, 0.55)));
add(ends, wood("#4a2611", "#9a5c2c", 0.34, low(0, 0.6, 0.6)));
add(brass, new T.MeshStandardMaterial({ color: "#d8a24a", metalness: 0.9, roughness: 0.3 }), false);
const carpet = new T.MeshStandardNodeMaterial({ roughness: 1 });
carpet.colorNode = mix(T.color("#5d1119"), T.color("#7d1c22"), hash(floor(positionWorld.xz.mul(90)).dot(vec2(1, 157)))).mul(hollow.mul(0.4).add(0.6));
add(runners, carpet, false);
const floorMaterial = new T.MeshStandardNodeMaterial({ roughness: 0.95 });
floorMaterial.colorNode = mix(T.color("#12302f"), T.color("#1d4a45"), hash(floor(positionWorld.xz.mul(70)).dot(vec2(1, 157)))).mul(smoothstep(FIRST - 0.6, FIRST - 2.2, ring).mul(0.55).add(0.45));
add([sweep(rounded(10.5, FIRST - 0.58, -0.35, 0, 0.02, 1), A0 - OUT, A1 + OUT)], floorMaterial, false);
add([sweep(rounded(10.3, radius(ROWS - 1) + 1.15, -0.62, -0.33, 0.08, 4), A0 - OUT - 0.012, A1 + OUT + 0.012)], wood("#1f0d07", "#4a2614", 0.75), false);

// ---- 600 people in two draw calls. Place and looks are three small lists; the graphics chip does the rest. ----
const COLOURS = ["#7d1016", "#c3202f", "#c79a13", "#2b2b30", "#3f8dbb", "#24509a", "#2c5a45"]; // the party colours of the app, only as a test pattern
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const data = (list, size, f) => instancedBufferAttribute(new T.InstancedBufferAttribute(new Float32Array(list.flatMap(f)), size));
const place = (list, forward = 0, up = 0) => data(list, 4, (s) => [(s.r - forward) * Math.cos(s.a), s.h + up, -(s.r - forward) * Math.sin(s.a), s.a - Math.PI / 2]);
seats.forEach((s, i) => {
  s.i = i;
  const shade = 0.42 + rnd(i, 3) * 0.3, c = new T.Color(COLOURS[Math.min(6, Math.floor(s.t * 7 + (rnd(i, 1) - 0.5) * 0.02))]).multiplyScalar(shade + 0.45);
  s.cloth = [c.r, c.g, c.b, rnd(i, 4)];
  s.looks = [rnd(i, 5), rnd(i, 6), rnd(i, 7), rnd(i, 8)];
});
const turnY = Fn(([p, a]) => { const c = cos(a), s = sin(a); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); });
const alive = uniform(1);
function crowd(list, folded) {
  const where = place(list), cloth = data(list, 4, (s) => s.cloth), looks = data(list, 4, (s) => s.looks), kind = attribute("kind", "vec2"), headPart = T.max(kind.y, 0);
  const is = (n) => step(abs(kind.x.sub(n)), 0.5);
  const woman = step(looks.x, 0.09), bald = step(0.87, looks.x), beard = step(looks.y, 0.38).mul(woman.oneMinus());
  const m = new T.MeshStandardNodeMaterial();
  m.positionNode = Fn(() => {
    const seen = float(1).sub(is(PART.hair).mul(clamp(bald.add(woman), 0, 1)).mul(step(1.262, positionGeometry.y))).sub(is(PART.bob).mul(woman.oneMinus())).sub(is(PART.beard).mul(beard.oneMinus()));
    const p = mix(vec3(0, 1.23, 0), positionGeometry, clamp(seen, 0, 1)).toVar(), n = normalGeometry.toVar();
    p.xz.mulAssign(float(1).sub(is(PART.skin).mul(bald.oneMinus()).mul(smoothstep(1.27, 1.29, positionGeometry.y)).mul(0.07))); // no skin through the hair
    // Everybody looks somewhere else and slowly turns the head
    const t = time.mul(alive).mul(0.32).add(looks.z.mul(40)), look = sin(t).add(sin(t.mul(2.3).add(looks.w.mul(9))).mul(0.5)).mul(0.26).add(looks.w.sub(0.5).mul(0.7));
    const nod = sin(t.mul(1.7)).mul(0.05).add(looks.y.sub(0.5).mul(0.2)), neck = vec3(0, 1.1, 0);
    const h = p.sub(neck), tip = (v) => vec3(v.x, v.y.mul(cos(nod)).sub(v.z.mul(sin(nod))), v.y.mul(sin(nod)).add(v.z.mul(cos(nod))));
    p.assign(mix(p, turnY(tip(h), look).add(neck), headPart)); n.assign(mix(n, turnY(tip(n), look), headPart));
    const lean = look.mul(0.22).mul(smoothstep(0.75, 1.0, p.y));
    p.assign(turnY(p, lean)); n.assign(turnY(n, lean));
    p.mulAssign(vec3(cloth.w.mul(0.2).add(0.92).sub(woman.mul(0.08)), looks.w.mul(0.05).add(0.98).sub(woman.mul(0.035)), 1));
    normalLocal.assign(turnY(n, where.w));
    return turnY(p, where.w).add(where.xyz);
  })();
  const tone = vertexStage(Fn(() => {
    const skin = mix(vec3(0.78, 0.47, 0.32), vec3(0.6, 0.33, 0.21), looks.y), age = looks.z;
    const hair = mix(mix(vec3(0.018, 0.012, 0.01), vec3(0.11, 0.055, 0.025), age.mul(2)), mix(vec3(0.3, 0.17, 0.07), vec3(0.42, 0.41, 0.39), smoothstep(0.68, 0.72, age)), step(0.58, age));
    const shirt = vec3(0.72, 0.7, 0.64), tie = mix(cloth.rgb.mul(0.8), mix(vec3(0.16, 0.02, 0.025), vec3(0.03, 0.05, 0.1), step(0.5, looks.w)), step(0.45, looks.y));
    const far = smoothstep(8, 24, length(T.cameraPosition.sub(where.xyz))), dark = mix(vec3(0.022, 0.024, 0.03), vec3(0.06, 0.055, 0.05), looks.w);
    const suit = mix(mix(dark, cloth.rgb, 0.34), mix(dark, cloth.rgb, 0.86), far), c = suit.toVar();
    c.assign(mix(c, skin, is(PART.skin))); c.assign(mix(c, hair, clamp(is(PART.hair).add(is(PART.bob)).add(is(PART.beard)), 0, 1)));
    c.assign(mix(c, shirt, is(PART.shirt))); c.assign(mix(c, mix(tie, shirt, woman), is(PART.tie)));
    c.assign(mix(c, suit.mul(0.6), is(PART.lapel))); c.assign(mix(c, vec3(0.012), is(PART.eye)));
    const y = positionGeometry.y; // less light reaches the lap and the neck
    return c.mul(mix(float(0.3), float(1), smoothstep(0.6, 0.98, y))).mul(float(1).sub(smoothstep(0.045, 0.0, abs(y.sub(1.09))).mul(0.45).mul(is(PART.skin))));
  })());
  const fabric = vertexStage(clamp(is(PART.suit).add(is(PART.lapel)), 0, 1)), edge = pow(normalView.dot(positionViewDirection).saturate().oneMinus(), 3);
  m.colorNode = tone.add(tone.mul(edge).mul(fabric).mul(1.6)); // a soft edge, as on wool
  m.roughnessNode = mix(float(0.52), float(0.88), fabric);
  const mesh = new T.Mesh(person(folded), m);
  mesh.count = list.length; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh); return mesh;
}
const crossed = (s) => rnd(s.i, 9) < 0.36;
crowd(seats.filter((s) => !crossed(s)), false); crowd(seats.filter(crossed), true);

// Papers and books on the desks
function things(list, geometry, material, forward, y) {
  const where = place(list, forward, y), own = data(list, 2, (s) => [(rnd(s.i, 12) - 0.5) * 0.6, (rnd(s.i, 13) - 0.5) * 0.2]);
  material.positionNode = Fn(() => {
    normalLocal.assign(turnY(normalGeometry, where.w.add(own.x)));
    return turnY(turnY(positionGeometry, own.x).add(vec3(own.y, 0, 0)), where.w).add(where.xyz);
  })();
  const mesh = new T.Mesh(geometry, material); mesh.count = list.length; mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; scene.add(mesh);
}
const paper = new T.MeshStandardNodeMaterial({ roughness: 0.9 });
{ const lines = step(0.55, fract(uv().y.mul(16))).mul(step(0.12, uv().x)).mul(step(uv().x, mix(float(0.6), float(0.9), hash(floor(uv().y.mul(16)))))).mul(step(0.12, uv().y)).mul(step(uv().y, 0.86));
  paper.colorNode = mix(vec3(0.7, 0.66, 0.56), vec3(0.3, 0.27, 0.24), lines.mul(0.55)); }
things(seats.filter((s) => rnd(s.i, 10) < 0.62), new T.BoxGeometry(0.2, 0.004, 0.28), paper, 0.39, 0.757);
things(seats.filter((s) => rnd(s.i, 11) < 0.2), new T.BoxGeometry(0.16, 0.035, 0.22).translate(0.2, 0, 0), new T.MeshStandardNodeMaterial({ color: "#3a1418", roughness: 0.6 }), 0.42, 0.772);

// ---- The camera move: from a seat in the first row up to the whole block ----
const v = (...x) => new T.Vector3(...x);
const path = new T.CatmullRomCurve3([v(-7.6, 1.55, -10.1), v(-4.4, 1.65, -10.9), v(-0.6, 2.2, -9.6), v(3.2, 5.6, -2.5), v(0.6, 14.5, 12)]);
const look = new T.CatmullRomCurve3([v(-10.6, 1.15, -13.2), v(-6.6, 1.25, -15.4), v(-0.6, 1.5, -17.5), v(0.6, 1.4, -18), v(0, -0.4, -17)]);
const LENGTH = 9, controls = new T.OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: 2.5, maxDistance: 34, minPolarAngle: 0.35, maxPolarAngle: 1.45, rotateSpeed: 0.5 });
let move = null;
const at = (t) => { const s = t * t * t * (t * (t * 6 - 15) + 10); path.getPoint(s, camera.position); look.getPoint(s, controls.target); camera.lookAt(controls.target); };
const play = () => new Promise((done) => { move?.done(); controls.enabled = false; move = { t: 0, done }; });
const stop = () => { const m = move; move = null; controls.enabled = true; m?.done(); };

// ---- Size and sharpness ----
let sharp = Math.min(devicePixelRatio, 2);
function resize() {
  const w = innerWidth, h = innerHeight, wide = 2 * Math.atan(Math.tan(0.44) * 1.2 / Math.min(1.45, Math.max(w / h, 0.62)));
  renderer.setPixelRatio(sharp); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = wide * 180 / Math.PI; camera.updateProjectionMatrix();
}
addEventListener("resize", resize);

// ---- Measuring. Three different clocks:
// frame = time from one picture to the next, cpu = work of the processor, gpu = work of the graphics chip (GPUTimer).
const gpuTimer = new T.GPUTimer(renderer);
let log = null, waiting = 0, gpuOk = null, last = 0;
const middle = (list, share = 0.5) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] : null);
const recent = { frame: [], gpu: [], cpu: [] }, keep = (list, x) => { list.push(x); if (list.length > 90) list.shift(); };
let shown = 0;
function frame(now) {
  const dt = Math.min(now - last, 500); last = now;
  if (move) { move.t = Math.min(1, move.t + Math.min(dt, log || query.has("debug") ? 500 : 60) / 1000 / LENGTH); at(move.t); if (move.t === 1) stop(); } else controls.update();
  const measure = gpuOk !== false && waiting < 3; // never more than three results on their way
  const cpu = performance.now();
  if (measure) gpuTimer.begin();
  renderer.render(scene, camera);
  if (measure) {
    const mine = log; waiting++;
    gpuTimer.end().then((r) => { waiting--; gpuOk = !!r; if (r?.delta > 0) { keep(recent.gpu, r.delta); mine?.gpu.push(r.delta); } });
  }
  const used = performance.now() - cpu;
  if (dt < 500) { keep(recent.frame, dt); keep(recent.cpu, used); log?.frame.push(dt); log?.cpu.push(used); }
  if (now - shown > 500) { shown = now; showLive(); }
}
const ms = (x) => (x === null ? "–" : `${x.toFixed(1)} ms`);
function showLive() {
  const f = middle(recent.frame);
  $("live").textContent = `${backend} · ${f ? Math.round(1000 / f) : "–"} pictures/s · GPU ${gpuOk === false ? "not measurable" : ms(middle(recent.gpu))} · CPU ${ms(middle(recent.cpu))}`;
}

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
let report = "";
async function speedTest() {
  $("panel").classList.add("busy"); $("result").hidden = true;
  const full = sharp, rows = [];
  const runs = [["Shadows drawn once", full, false], ["Shadows drawn for every picture", full, true], ["The same, less sharp", Math.max(1, full * 0.7), true]];
  for (const [i, [name, s, live]] of runs.entries()) {
    $("state").textContent = `Test ${i + 1} of 3: ${name}`;
    sharp = s; resize(); sun.shadow.autoUpdate = live; sun.shadow.needsUpdate = true;
    await wait(1); // let the picture settle first
    log = { frame: [], gpu: [], cpu: [] }; const mine = log;
    await play(); log = null; await wait(0.3);
    rows.push({ name, pixels: `${canvas.width} × ${canvas.height}`, frame: middle(mine.frame), slow: middle(mine.frame, 0.95), gpu: middle(mine.gpu), cpu: middle(mine.cpu), n: mine.frame.length });
  }
  sharp = full; resize(); sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
  const per = (r) => (r.frame ? Math.round(1000 / r.frame) : "–");
  $("result").innerHTML = `<table><thead><tr><th>Setting</th><th>Pictures per second</th><th>Slow pictures</th><th>GPU</th><th>CPU</th></tr></thead><tbody>${rows.map((r) =>
    `<tr><th>${r.name}<small>${r.pixels}</small></th><td>${per(r)}</td><td>${ms(r.slow)}</td><td>${ms(r.gpu)}</td><td>${ms(r.cpu)}</td></tr>`).join("")}</tbody></table>
    <p>Goal: 60 pictures per second, so 16.7 ms for each. "Slow pictures" is the time that 95 of 100 pictures stay below.${gpuOk === false ? " This browser does not allow GPU timing, so please judge by the pictures per second." : ""}</p><button id="copy" type="button">Copy the results</button>`;
  report = [`Reichstag test scene, three.js r${T.REVISION}, ${backend}`, `Screen ${screen.width} x ${screen.height}, pixel ratio ${devicePixelRatio}, window ${innerWidth} x ${innerHeight}`, ...rows.map((r) => `${r.name} (${r.pixels}): ${per(r)} fps, frame ${ms(r.frame)}, 95% below ${ms(r.slow)}, GPU ${ms(r.gpu)}, CPU ${ms(r.cpu)}, ${r.n} frames`)].join("\n");
  $("result").hidden = false; $("state").textContent = "Finished"; $("panel").classList.remove("busy");
}

$("play").addEventListener("click", () => play());
$("test").addEventListener("click", speedTest);
$("result").addEventListener("click", async (e) => {
  if (e.target.id !== "copy") return;
  try { await navigator.clipboard.writeText(report); e.target.textContent = "Copied"; }
  catch { const t = document.createElement("textarea"); t.rows = 6; t.readOnly = true; t.value = report; e.target.replaceWith(t); t.select(); }
});

resize(); at(query.has("debug") ? Number(query.get("t") ?? 1) : 0);
await renderer.compileAsync(scene, camera); // prepare all programs before the first picture, so that nothing stutters
sun.shadow.needsUpdate = true;
renderer.setAnimationLoop(frame);
$("loading").remove(); document.body.classList.add("ready");
if (query.has("debug")) window.lab = { T, renderer, scene, camera, controls, at, play, alive, sun, grain, info: renderer.info, get gpuOk() { return gpuOk; }, recent, speedTest, stop, stopLoop: () => renderer.setAnimationLoop(null) };
else if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play(); else at(1);
