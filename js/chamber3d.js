// The 3D chamber. It only draws: it knows seats, votes and camera views, but no game rules.
// All models are built here from simple shapes. The room is a stylised model, not a reconstruction, and the figures show no real people.
import * as T from "../lib/three.js";
import { ROOM, rowRadius } from "./seats.js";
import { rounded, sweep } from "./models.js";
import { woodworker, carpet, softShadow, crowd, things, paper, voteCards, random, alive, CARD } from "./materials.js";

export const VOTE_COLOURS = { yes: "#2fb8a0", no: "#f0633f", abstain: "#f1e3c6" };
const INK = { yes: "#04352d", no: "#3d0d02", abstain: "#3b3222" };
const T_FOV = 34 * Math.PI / 180; // opening angle of the camera
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const { float, vec2, mix, fract, smoothstep, length, positionWorld, screenUV } = T;

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h; draw(c.getContext("2d"));
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
// The three vote cards side by side: tick, cross, dash
const cardPicture = () => canvasTexture(384, 128, (g) => {
  for (const [vote, i] of Object.entries(CARD)) {
    g.save(); g.translate(i * 128, 0);
    g.fillStyle = VOTE_COLOURS[vote]; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = INK[vote]; g.lineWidth = 17; g.lineCap = g.lineJoin = "round"; g.beginPath();
    if (vote === "yes") { g.moveTo(30, 66); g.lineTo(55, 92); g.lineTo(99, 36); }
    if (vote === "no") { g.moveTo(36, 36); g.lineTo(92, 92); g.moveTo(92, 36); g.lineTo(36, 92); }
    if (vote === "abstain") { g.moveTo(32, 64); g.lineTo(96, 64); }
    g.stroke(); g.restore();
  }
});
// Gives a shape made of flat faces a wood grain in real size: 2 metres of wood per picture, grain along the longer side
function measured(g, tall = false) {
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (tall) u.setXY(i, y / 2, (x + z) / 2); else if (Math.abs(n.getY(i)) > 0.7) u.setXY(i, x / 2, z / 2); else if (Math.abs(n.getX(i)) > 0.7) u.setXY(i, z / 2, y / 2 + 0.3); else u.setXY(i, x / 2, y / 2 + z);
  }
  return g;
}
const board = (w, h, d, x, y, z) => measured(new T.BoxGeometry(w, h, d).translate(x, y, z), h > w);

export async function createChamber(canvas, layout, colours) {
  const { seats, blocks, total } = layout;
  const renderer = new T.WebGPURenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance",
    forceWebGL: new URLSearchParams(location.search).has("webgl") });
  await renderer.init();
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.3, 260);
  scene.backgroundNode = mix(T.color("#1f5f68"), T.color("#04161c"), smoothstep(0.05, 0.85, screenUV.distance(vec2(0.45, 0.4))));

  // ---- Light: a glass ceiling that is reflected in the wood, one light with soft shadows, a gentle front light, one lamp for the action ----
  {
    const sky = new T.Scene(), glow = (c, k) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide });
    sky.add(new T.Mesh(new T.BoxGeometry(30, 20, 30), glow("#3b2a1d", 1)));
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) { const m = new T.Mesh(new T.BoxGeometry(3.6, 0.1, 3.6), glow("#ffe9c6", 5.5)); m.position.set(x * 4.4, 9, z * 4.4); sky.add(m); }
    scene.environment = new T.PMREMGenerator(renderer).fromScene(sky, 0.02).texture; scene.environmentIntensity = 0.26;
  }
  const SHADOW = 2048;
  const sun = new T.DirectionalLight("#ffdcaa", 4.6);
  sun.position.set(-17, 25, -3); sun.target.position.set(0, 1, -6);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(SHADOW);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 20, bottom: -20, near: 4, far: 56 });
  sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0004;
  sun.shadow.filterNode = softShadow(SHADOW, 3.2);
  sun.shadow.autoUpdate = false; // the shadow is only redrawn when somebody moves
  const front = new T.DirectionalLight("#ffe9d2", 1.5); front.position.set(6, 11, 22); front.target.position.set(0, 1, -8);
  scene.add(sun, sun.target, front, front.target);
  const lamp = new T.SpotLight("#ffd58a", 0, 40, 0.34, 0.7, 1.2);
  scene.add(lamp, lamp.target);

  // ---- The room ----
  const wood = woodworker(renderer), model = new T.Group();
  scene.add(model);
  const put = (parts, material, cast = true, receive = true) => {
    const m = new T.Mesh(Array.isArray(parts) ? T.mergeGeometries(parts) : parts, material);
    m.castShadow = cast; m.receiveShadow = receive; model.add(m); return m;
  };
  const brass = new T.MeshStandardMaterial({ color: "#d8a24a", metalness: 0.9, roughness: 0.3 });
  const walnut = wood("#2a130b", "#5e3219", 0.42), oak = wood("#46240f", "#96592a", 0.4), light = wood("#5a3014", "#b0703a", 0.38), base = wood("#2f170c", "#6a3a1e", 0.5);
  const PAD = 0.045, OUT = 18.4, A0 = -PAD, A1 = Math.PI + PAD, FRONT = rowRadius(0) - 0.6;

  // The floating base: a half circle with a straight front
  const plate = (size, edge) => {
    const s = new T.Shape(), c = 3;
    s.absarc(0, 0, size, 0, Math.PI, false);
    s.lineTo(-size, -edge + c); s.quadraticCurveTo(-size, -edge, -size + c, -edge);
    s.lineTo(size - c, -edge); s.quadraticCurveTo(size, -edge, size, -edge + c);
    return s;
  };
  const slab = (size, edge, depth, top, bevel) => measured(new T.ExtrudeGeometry(plate(size, edge),
    { depth, curveSegments: 72, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4 })
    .rotateX(-Math.PI / 2).translate(0, top - depth - bevel, 0));
  put(slab(OUT + 0.9, 7.6, 0.7, 0, 0.12), base);
  put(slab(OUT + 0.5, 7.2, 0.18, -0.82, 0.06), brass, false);
  put(slab(OUT - 0.4, 6.6, 0.5, -1.05, 0.2), walnut, false);
  const ring = length(positionWorld.xz);
  put(new T.ExtrudeGeometry(plate(OUT - 1.6, 6.1), { depth: 0.03, curveSegments: 72, bevelEnabled: false }).rotateX(-Math.PI / 2),
    carpet("#12403c", "#1f5a52", smoothstep(FRONT, FRONT - 1.4, ring).mul(0.45).add(0.55)), false);

  // Rising rows with a brass edge. Every party has its own benches, with red carpet on the steps between them.
  const row = fract(ring.sub(FRONT).div(ROOM.depth)); // 0 = in front of the desk, 1 = next step
  const hollow = smoothstep(0.0, 0.16, row).oneMinus().mul(0.75).add(smoothstep(0.75, 1.0, row).mul(0.5)).add(0.25); // darker under the benches
  const steps = [], fronts = [], panels = [], tops = [], backs = [], ends = [], trims = [], runners = [];
  const height = (i) => 0.12 + i * ROOM.rise;
  for (let i = 0; i < ROOM.rows; i++) {
    const r = rowRadius(i), h = height(i), last = i === ROOM.rows - 1;
    steps.push(sweep(rounded(r - 0.6, last ? 17.65 : r + ROOM.depth - 0.58, 0, h, 0.012, 1), A0, A1));
    trims.push(sweep(rounded(r - 0.612, r - 0.575, h - 0.028, h + 0.006, 0.005, 1), A0, A1));
    blocks.forEach((b, k) => {
      const n = seats.filter((s) => s.party === b.party && s.row === i).length;
      if (k) { // the aisle to the left of this block, with a half step in between
        const from = b.from + 0.004, to = blocks[k - 1].to - 0.004;
        runners.push(sweep(rounded(r - 0.62, last ? r + 0.5 : r + 0.4, h - 0.05, h + 0.014, 0.01, 1), from, to));
        if (!last) runners.push(sweep(rounded(r - 0.1, r + 0.4, h, h + ROOM.rise / 2, 0.012, 1), from, to));
      }
      if (!n) return;
      const [from, to] = [b.to, b.from], each = (to - from) / n;
      fronts.push(sweep(rounded(r - 0.54, r - 0.5, h, h + 0.72, 0.006, 1), from, to));
      tops.push(sweep(rounded(r - 0.6, r - 0.17, h + 0.715, h + 0.755, 0.016, 2), from, to));
      trims.push(sweep(rounded(r - 0.552, r - 0.535, h + 0.085, h + 0.1, 0.003, 1), from, to, 0.08));
      backs.push(sweep(rounded(r + 0.17, r + 0.215, h + 0.36, h + 0.9, 0.02, 2), from, to), sweep(rounded(r - 0.02, r + 0.19, h + 0.37, h + 0.42, 0.015, 1), from, to));
      for (let s = 0; s < n; s++) panels.push(sweep(rounded(r - 0.553, r - 0.53, h + 0.16, h + 0.62, 0.009, 1), from + each * (s + 0.12), from + each * (s + 0.88), 0.05));
      for (const a of [from, to]) { const half = 0.03 / r; ends.push(sweep(rounded(r - 0.62, r - 0.1, h, h + 0.8, 0.025, 2), a - half, a + half), sweep(rounded(r + 0.12, r + 0.25, h, h + 0.94, 0.025, 2), a - half, a + half)); }
    });
  }
  const above = positionWorld.y.sub(T.floor(ring.sub(FRONT - 0.03).div(ROOM.depth)).mul(ROOM.rise)).sub(0.12); // height above the own step
  const low = (y0, y1, dark) => mix(float(dark), float(1), smoothstep(y0, y1, above));
  const floor = put(steps, wood("#3b2012", "#83502b", 0.72, hollow));
  put(fronts, wood("#2a130b", "#5e3219", 0.42, low(0, 0.5, 0.45)));
  put(panels, wood("#46240f", "#96592a", 0.36, low(0.1, 0.6, 0.6)), false);
  put(tops, light);
  put(backs, wood("#2f160c", "#6d3b1d", 0.4, low(0.3, 0.85, 0.55)));
  put(ends, wood("#4a2611", "#9a5c2c", 0.34, low(0, 0.6, 0.6)));
  put(trims, brass, false);
  put(runners, carpet("#5d1119", "#7d1c22"), false);

  // The panelled wall behind the last row, with pillars, two bands of brass and lamps
  const WALL = 9.2, curve = (r0, r1, y0, y1, bevel = 0.03, a0 = A0, a1 = A1) => sweep(rounded(r0, r1, y0, y1, bevel, 2), a0, a1, 0.05);
  const lit = mix(float(0.55), float(1.05), smoothstep(3.8, 8.4, positionWorld.y)); // the wall gets lighter towards the lamps
  put(curve(17.6, OUT, 0, WALL), wood("#3a1d0f", "#7b4623", 0.5, lit));
  put([curve(17.35, OUT + 0.2, WALL, WALL + 0.35, 0.08), curve(17.45, 17.64, 4.05, 5.1, 0.03), curve(17.4, 17.66, 5.1, 5.2, 0.03)], walnut);
  put([curve(17.3, 17.4, WALL + 0.1, WALL + 0.2), curve(17.38, 17.42, 5.13, 5.17, 0.01)], brass, false);
  const pillars = [], fields = [], frames = [], globes = [], arms = [], COUNT = 17, bay = Math.PI / COUNT;
  for (let i = 0; i <= COUNT; i++) {
    const a = bay * i, half = 0.016;
    pillars.push(curve(17.28, 17.64, 4.05, WALL, 0.04, a - half, a + half), curve(17.2, 17.64, WALL - 0.35, WALL, 0.04, a - half * 1.35, a + half * 1.35), curve(17.2, 17.64, 4.05, 5.3, 0.04, a - half * 1.35, a + half * 1.35));
    if (i === COUNT) break;
    const m = a + bay / 2;
    frames.push(curve(17.5, 17.62, 5.5, 8.75, 0.03, m - bay * 0.36, m + bay * 0.36));
    fields.push(curve(17.46, 17.52, 5.68, 8.57, 0.02, m - bay * 0.31, m + bay * 0.31));
    const x = 17 * Math.cos(a), z = -17 * Math.sin(a);
    if (i % 2 && i < COUNT) { globes.push(new T.SphereGeometry(0.24, 18, 12).translate(x, 7.4, z)); arms.push(new T.CylinderGeometry(0.035, 0.08, 0.7, 10).translate(x, 6.85, z), new T.SphereGeometry(0.1, 12, 8).translate(x, 6.5, z)); }
  }
  put(pillars, wood("#42210f", "#8a5128", 0.4)); put(frames, walnut, false); put(fields, wood("#55300f", "#a86a35", 0.42, lit), false); put(arms, brass, false);
  put(globes, new T.MeshStandardMaterial({ color: "#fff1cf", emissive: "#ffcf7d", emissiveIntensity: 1.7 }), false, false);

  // President's desk, speaker's desk and the long benches on both sides, all in real size
  const field = (x, y, z, w, h) => board(w, h, 0.03, x, y, z);
  put([board(8.4, 0.5, 3.4, 0, 0.25, 4.6), board(6.6, 0.5, 2.5, 0, 0.75, 5), board(2.4, 0.5, 1.6, 0, 0.25, 1.75)], wood("#3b2012", "#83502b", 0.6));
  put([board(4.4, 1, 0.5, 0, 1.5, 4.15), board(1.3, 1.05, 0.42, 0, 1.025, 1.2), board(5, 0.7, 0.4, -8.6, 0.6, 2.2), board(5, 0.7, 0.4, 8.6, 0.6, 2.2), board(1, 1.7, 0.12, 0, 1.85, 5.5)], walnut);
  put([-1.6, -0.53, 0.53, 1.6].map((x) => field(x, 1.5, 3.89, 0.86, 0.66)).concat(field(0, 1.05, 0.98, 0.96, 0.72), ...[-8.6, 8.6].map((m) => [-1.8, -0.6, 0.6, 1.8].map((x) => field(m + x, 0.6, 1.99, 0.98, 0.46)))), oak, false);
  put([board(4.7, 0.1, 0.75, 0, 2.05, 4.15), board(1.5, 0.06, 0.6, 0, 1.58, 1.24), board(5.2, 0.06, 0.62, -8.6, 0.98, 2.2), board(5.2, 0.06, 0.62, 8.6, 0.98, 2.2)], light);
  put([board(4.42, 0.05, 0.04, 0, 1.08, 3.89), board(1.32, 0.04, 0.04, 0, 0.6, 0.98), board(4.42, 0.03, 0.04, 0, 1.95, 3.89), board(1.32, 0.03, 0.04, 0, 1.5, 0.98),
    ...[-0.9, 0.9].flatMap((x) => [new T.CylinderGeometry(0.02, 0.05, 0.5, 10).translate(x * 2, 2.35, 4.05)])], brass, false);
  put([-1.8, 1.8].map((x) => new T.SphereGeometry(0.11, 14, 10).translate(x, 2.66, 4.05)), new T.MeshStandardMaterial({ color: "#fff1cf", emissive: "#ffcf7d", emissiveIntensity: 1.5 }), false, false);

  // A wall with the black, red and gold flags. It only rises when somebody speaks, otherwise it would block the view.
  const stage = new T.Group();
  const stagePart = (g, m) => { const x = new T.Mesh(Array.isArray(g) ? T.mergeGeometries(g) : g, m); x.receiveShadow = true; stage.add(x); };
  stagePart(board(15, 5.8, 0.35, 0, 2.9, 7), wood("#3a1d0f", "#7b4623", 0.5));
  stagePart([-5.6, -1.9, 0, 1.9, 5.6].map((x) => board(x ? 1.5 : 1.9, 3.7, 0.08, x, 3.3, 6.8)), wood("#55300f", "#a86a35", 0.42));
  stagePart([board(15.4, 0.3, 0.6, 0, 5.9, 7), ...[-7, -4.75, -2.9, 2.9, 4.75, 7].map((x) => board(0.34, 5.8, 0.5, x, 2.9, 6.9)), board(15, 0.5, 0.5, 0, 0.25, 6.9)], walnut);
  stagePart([board(15.2, 0.05, 0.62, 0, 5.72, 7), ...[-3.82, 3.82].map((x) => new T.CylinderGeometry(0.03, 0.03, 1.7, 8).rotateZ(Math.PI / 2).translate(x, 5.25, 6.6))], brass);
  for (const x of [-3.82, 3.82]) { // cloth with soft folds, seen from the chamber: black, red, gold from left to right
    const g = new T.PlaneGeometry(1.5, 3.9, 60, 1).rotateY(Math.PI).translate(x, 3.28, 6.6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, 6.6 + Math.sin(p.getX(i) * 17) * 0.045 * (p.getY(i) > 4 ? 0.5 : 1.3));
    g.computeVertexNormals();
    const cloth = new T.MeshStandardNodeMaterial({ roughness: 0.85, side: T.DoubleSide }), u = T.uv().x.mul(3);
    cloth.colorNode = mix(mix(T.color("#17181a"), T.color("#b01c26"), T.step(1, u)), T.color("#dfa31c"), T.step(2, u));
    stagePart(g, cloth);
  }
  model.add(stage);

  // ---- Deputies. Two drawing jobs for those with resting and with folded arms, each in a detailed and a light version. ----
  const people = seats.map((s, i) => {
    const c = new T.Color(colours[s.party]).multiplyScalar(0.86 + random(i, 3) * 0.28).lerp(new T.Color("#8a8f98"), 0.06), looks = [5, 6, 7, 8].map((k) => random(i, k));
    if (s.party === "NSDAP") looks[0] = 0.1 + looks[0] * 0.9; // this group had no women, see docs/THREE_NOTES.md
    return { ...s, i, x: s.r * Math.cos(s.angle), z: -s.r * Math.sin(s.angle), y: height(s.row), turn: s.angle - Math.PI / 2 + Math.sin(i * 12.9) * 0.05,
      cloth: [c.r, c.g, c.b, random(i, 4)], looks, base: new T.Color(colours[s.party]), glow: 1, lift: 0, card: 0, vote: null, start: 0 };
  });
  const groups = [false, true].map((folded) => {
    const own = people.filter((p) => (random(p.i, 9) < 0.36) === folded), g = crowd(own, folded, ["near", "far"]);
    own.forEach((p, k) => { p.act = g.act; p.place = k; });
    g.meshes.forEach((m) => model.add(m)); return g;
  });
  const detail = (near) => groups.forEach(({ meshes: [a, b] }) => { a.visible = near; b.visible = !near; });
  const cards = voteCards(people, cardPicture());
  model.add(cards.mesh);
  const desk = 0.755;
  model.add(things(people.filter((s) => random(s.i, 10) < 0.62), new T.BoxGeometry(0.2, 0.004, 0.28), paper(), 0.39, desk + 0.003));
  model.add(things(people.filter((s) => random(s.i, 11) < 0.2), new T.BoxGeometry(0.16, 0.035, 0.22).translate(0.2, 0, 0), new T.MeshStandardNodeMaterial({ color: "#3a1418", roughness: 0.6 }), 0.42, desk + 0.018));
  const tint = new T.Color(), hold = new T.Object3D();
  alive.value = calm.matches ? 0 : 1;

  // The president of the Reichstag and the speaker
  const single = (x, y, z, colour, looks, stand) => { const c = new T.Color(colour), g = crowd([{ x, y, z, turn: Math.PI, cloth: [c.r, c.g, c.b, 0.6], looks }], false, [stand ? "stand" : "near"]); model.add(g.meshes[0]); return g; };
  single(0, 1.345, 4.7, "#22343a", [0.4, 0.8, 0.9, 0.5]);
  const orator = single(0, 0.86, 1.62, "#777777", [0.5, 0.55, 0.2, 0.2], true);

  // ---- The floating ring above the wall: one tile for every seat ----
  const RING = 17.9, tilesMesh = new T.InstancedMesh(new T.BoxGeometry(0.075, 0.95, 0.16), new T.MeshStandardMaterial({ roughness: 0.35, emissive: "#ffffff", emissiveIntensity: 0.05 }), total);
  tilesMesh.frustumCulled = false;
  const tiles = people.map((p, i) => ({ a: Math.PI - Math.PI * (i + 0.5) / total, colour: p.base.clone(), target: p.base.clone() }));
  tiles.forEach((t, i) => {
    hold.position.set(RING * Math.cos(t.a), 0, -RING * Math.sin(t.a)); hold.rotation.set(0, t.a - Math.PI / 2, 0); hold.scale.setScalar(1); hold.updateMatrix();
    tilesMesh.setMatrixAt(i, hold.matrix); tilesMesh.setColorAt(i, t.colour);
  });
  const halo = new T.Group(), needle = new T.Mesh(new T.BoxGeometry(0.1, 1.9, 0.3).translate(0, 0, -RING), brass);
  halo.add(tilesMesh, needle, new T.Mesh(sweep(rounded(RING - 0.1, RING + 0.1, -0.62, -0.56, 0.01, 1), 0, Math.PI), brass));
  halo.position.y = 11.4;
  scene.add(halo);

  // Dust in the light
  const dust = new T.InstancedMesh(new T.SphereGeometry(0.022, 5, 4), new T.MeshBasicMaterial({ color: "#ffe6b0", transparent: true, opacity: 0.55 }), 130);
  for (let i = 0; i < 130; i++) {
    hold.position.set(Math.sin(i * 91.7) * 17, 2 + ((i * 37) % 100) / 8, Math.cos(i * 47.3) * 12 - 6); hold.rotation.set(0, 0, 0);
    hold.scale.setScalar(0.5 + ((i * 13) % 10) / 10); hold.updateMatrix(); dust.setMatrixAt(i, hold.matrix);
  }
  scene.add(dust);

  // A soft beam of light on the chosen party
  const beamMap = canvasTexture(128, 128, (g) => {
    const f = g.createLinearGradient(0, 0, 0, 128); f.addColorStop(0, "#6b5227"); f.addColorStop(1, "#000");
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  });
  const beam = new T.Mesh(new T.CylinderGeometry(0.6, 3.4, 15, 32, 1, true),
    new T.MeshBasicMaterial({ map: beamMap, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0 }));
  scene.add(beam);

  // ---- State of the picture ----
  let focus = null, voting = false, running = true, time = 0, moving = true, stageUp = 0, stageGoal = 0;
  let beamGoal = 0, quality = "high", ratio = 1, slow = 0, shift = [0, 0], shiftGoal = [0, 0], flight = null, idle = true, closeUp = false, close = false;
  const labels = {}; // points above each block, for the floating name plates
  for (const b of blocks) labels[b.party] = new T.Vector3(13.2 * Math.cos(b.middle), 5.6, -13.2 * Math.sin(b.middle));

  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minDistance: 4.5, maxDistance: 150, minPolarAngle: 0.3, maxPolarAngle: 1.42, rotateSpeed: 0.55 });
  controls.addEventListener("start", () => { flight = null; idle = false; });

  // Every view: direction to the camera, the point to look at, and how much room (width, height) must be visible
  const views = {
    intro: () => [[-15, 17, 49], [0, 4.6, -5], [43, 26]],
    overview: () => [[0, 17, 39], [0, 4.6, -6.5], [44, 23]],
    vote: () => [[0, 20, 36], [0, 4.6, -7], [44, 24]],
    speaker: () => [[3.6, 0.3, -11], [0.1, 2.1, 1.9], [4.7, 3.1]]
  };
  const partyView = (party) => {
    const b = blocks.find((x) => x.party === party), c = Math.cos(b.middle), s = Math.sin(b.middle);
    return [[c * -15, 9, s * 7 + 10], [c * 11.4, 2.7, -s * 11.4], [15, 12]];
  };
  // insets: how many pixels on each side are covered by panels
  let insets = { left: 0, right: 0, top: 0, bottom: 0 };
  function flyTo(name, party) {
    const [direction, look, [wide, high]] = name === "party" ? partyView(party) : views[name]();
    const target = new T.Vector3(...look), W = canvas.clientWidth || innerWidth, H = canvas.clientHeight || innerHeight;
    const perUnit = 2 * Math.tan(T_FOV / 2), freeW = Math.max(W * 0.25, W - insets.left - insets.right), freeH = Math.max(H * 0.25, H - insets.top - insets.bottom); // never less than a quarter, even in tiny windows
    const distance = Math.max(wide * H / freeW, high * H / freeH) / perUnit;
    const to = new T.Vector3(...direction).normalize().multiplyScalar(distance).add(target);
    idle = name === "intro";
    closeUp = name === "speaker" || name === "party"; // no dust in front of the camera
    stageGoal = name === "speaker" ? 1 : 0;
    flight = { from: camera.position.clone(), to, fromT: controls.target.clone(), target, t: calm.matches ? 1 : 0 };
  }

  function light3(x, y, z, strength) { lamp.target.position.set(x, y, z); lamp.position.set(x * 0.7, 19, z * 0.7 + 4); lampGoal = strength; }
  let lampGoal = 0;

  // Shows one party in full light and dims the others. No argument: everybody in full light.
  function highlight(parties) {
    focus = parties?.length ? new Set(parties) : null; moving = true;
    if (parties?.length === 1) {
      const p = labels[parties[0]];
      light3(p.x * 0.86, 2, p.z * 0.86, 190);
      beam.position.set(p.x * 0.86, 9.6, p.z * 0.86); beamGoal = 0.55;
    } else { lampGoal = 0; beamGoal = 0; }
  }

  // split = { SPD: { yes: 153, no: 0, abstain: 0 }, ... }. Whoever is left over did not take part.
  function showVotes(split) {
    voting = true; moving = true; time = 0; needle.visible = false; // a vote needs more yes than no, half of the house plays no role
    const used = {}, order = { yes: [], abstain: [], no: [], none: [] };
    for (const p of people) {
      const s = split[p.party] ?? {}, k = used[p.party] = (used[p.party] ?? -1) + 1;
      const [y, n, a] = [s.yes ?? 0, s.no ?? 0, s.abstain ?? 0];
      p.vote = k < y ? "yes" : k < y + n ? "no" : k < y + n + a ? "abstain" : null;
      p.start = calm.matches ? 0 : 0.3 + (1 - p.angle / Math.PI) * 2.6 + p.row * 0.05;
      p.card = 0; p.lift = 0;
      order[p.vote ?? "none"].push(p);
    }
    // The ring collects the votes: yes from the left, no from the right
    const early = (a, b) => a.start - b.start;
    order.yes.sort(early); order.no.sort(early).reverse();
    [...order.yes, ...order.abstain, ...order.none, ...order.no].forEach((p, i) => {
      tiles[i].target.set(p.vote ? VOTE_COLOURS[p.vote] : "#35525a"); tiles[i].start = p.start + 0.2;
    });
  }
  function clearVotes() {
    voting = false; moving = true; needle.visible = true;
    people.forEach((p, i) => { p.vote = null; p.start = 0; tiles[i].target.copy(p.base); tiles[i].start = 0; });
  }

  function movePeople(dt) {
    let busy = false;
    const k = 1 - Math.exp(-dt * 9), near = (a, b) => Math.abs(a - b) < 0.004;
    for (const p of people) {
      const on = p.vote !== null && time > p.start, bright = !focus || focus.has(p.party) || voting ? 1 : 0.4;
      const stand = on && p.vote === "yes" ? 0.24 : 0, card = on ? 1 : 0; // everybody holds up a card, those who say yes also stand up
      if (!near(stand, p.lift) || !near(card, p.card) || !near(bright, p.glow) || (p.vote && !on)) busy = true;
      p.lift += (stand - p.lift) * k; p.card += (card - p.card) * k; p.glow += (bright - p.glow) * k;
      p.act.setXYZ(p.place, p.lift, p.glow, p.card);
      cards.act.setXYZW(p.i, p.lift, 1, p.card < 0.01 ? 0 : p.card, CARD[p.vote] ?? 0);
      const t = tiles[p.i];
      if (time >= (t.start ?? 0)) t.colour.lerp(t.target, k);
      tilesMesh.setColorAt(p.i, t.colour);
    }
    for (const list of [groups[0].act, groups[1].act, cards.act, tilesMesh.instanceColor]) list.needsUpdate = true;
    sun.shadow.needsUpdate = true;
    moving = busy;
  }

  // ---- Every picture ----
  const longest = new URLSearchParams(location.search).has("debug") ? 0.6 : 0.05; // tests run on slow computers
  let last = performance.now(), frame = 0, onFrame = () => {};
  function tick(now) {
    if (!running) return;
    const raw = (now - last) / 1000;
    frame++;
    if (!moving && !flight && idle === false && quality === "low" && frame % 2) return; // saves battery
    last = now;
    const dt = Math.min(raw, longest), k = 1 - Math.exp(-dt * 5);
    time += dt;
    if (moving) movePeople(dt);
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / 1.7);
      const e = ease(flight.t);
      camera.position.lerpVectors(flight.from, flight.to, e);
      camera.position.y += Math.sin(e * Math.PI) * 1.6;
      controls.target.lerpVectors(flight.fromT, flight.target, e);
      if (flight.t === 1) flight = null;
    } else if (idle && !calm.matches) {
      camera.position.applyAxisAngle(camera.up, Math.cos(now / 9000) * dt * 0.05);
    }
    controls.update(dt);
    const range = Math.hypot(camera.position.x, camera.position.z + 8); // detailed figures only when the camera is close
    if (range < 32 !== close) { close = range < 32; detail(close); sun.shadow.needsUpdate = true; }
    if (Math.abs(stageGoal - stageUp) > 0.002) { stageUp += (stageGoal - stageUp) * k; sun.shadow.needsUpdate = true; }
    front.position.set(6 - stageUp * 1, 11 - stageUp * 5, 22 - stageUp * 44); front.intensity = 1.5 + stageUp * 1.3; // for a speech the front light comes from the benches
    stage.visible = stageUp > 0.02; stage.scale.y = Math.max(0.01, stageUp);
    lamp.intensity += (lampGoal - lamp.intensity) * k;
    beam.material.opacity += (beamGoal - beam.material.opacity) * k; beam.visible = beam.material.opacity > 0.01;
    if (!calm.matches) { halo.position.y = 11.4 + Math.sin(now / 1700) * 0.16; dust.rotation.y = now / 60000; dust.position.y = Math.sin(now / 4000) * 0.5; }
    dust.visible = quality === "high" && !closeUp;
    if (Math.abs(shift[0] - shiftGoal[0]) + Math.abs(shift[1] - shiftGoal[1]) > 0.5) shift = shift.map((s, i) => s + (shiftGoal[i] - s) * k);
    camera.setViewOffset(canvas.clientWidth, canvas.clientHeight, shift[0], shift[1], canvas.clientWidth, canvas.clientHeight);
    renderer.render(scene, camera);
    onFrame();
    // Too slow for a while? Then draw fewer pixels.
    if (document.visibilityState === "visible" && raw < 0.5) slow = raw > 0.03 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && ratio > 0.8) { slow = 0; ratio = Math.max(0.8, ratio - 0.3); renderer.setPixelRatio(ratio); }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function setQuality(level) {
    quality = level;
    ratio = level === "low" ? 1 : Math.min(devicePixelRatio, 1.75);
    renderer.setPixelRatio(ratio);
    renderer.shadowMap.enabled = level !== "low"; sun.castShadow = level !== "low";
    moving = true;
    resize();
  }
  setQuality("high");
  addEventListener("resize", resize);

  // Tap on a block: find the point on the rising floor and see whose angle it is
  const ray = new T.Raycaster(), point = new T.Vector2(), projected = new T.Vector3();
  function partyAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    point.set((clientX - r.left) / r.width * 2 - 1, 1 - (clientY - r.top) / r.height * 2);
    ray.setFromCamera(point, camera);
    ray.ray.origin.y -= 0.9; // the taps land on heads and shoulders, not on the floor
    const hit = ray.intersectObject(floor)[0];
    if (!hit || Math.hypot(hit.point.x, hit.point.z) > 17.2) return null;
    const a = Math.atan2(-hit.point.z, hit.point.x);
    return blocks.find((b) => a <= b.from + ROOM.gap / 2 && a >= b.to - ROOM.gap / 2)?.party ?? null;
  }
  // Where on the screen is the point above a block?
  function screenPoint(party) {
    projected.copy(labels[party]).project(camera);
    return { x: (projected.x + 1) / 2 * canvas.clientWidth, y: (1 - projected.y) / 2 * canvas.clientHeight, visible: projected.z < 1 };
  }

  camera.position.set(-19, 22, 42); controls.target.set(0, 3, -4);
  movePeople(0.016);
  // Prepare every drawing program before the first picture, also for what is still hidden, so that nothing stutters later
  await renderer.compileAsync(scene, camera);
  detail(false); orator.meshes[0].visible = false;
  await renderer.setAnimationLoop(tick);

  return {
    flyTo, highlight, showVotes, clearVotes, partyAt, screenPoint, setQuality, resize,
    backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2",
    setInsets(i) { insets = i; shiftGoal = [(i.right - i.left) / 2, (i.bottom - i.top) / 2]; },
    three: { renderer, scene, camera, controls, sun, front, lamp }, // for tests
    speaker(colour) {
      orator.meshes[0].visible = !!colour; sun.shadow.needsUpdate = true; beamGoal = 0;
      if (colour) { tint.set(colour); orator.cloth.setXYZ(0, tint.r, tint.g, tint.b); orator.cloth.needsUpdate = true; light3(0, 1.8, 1.6, 90); } else lampGoal = 0;
    },
    run(on) { running = on; last = performance.now(); },
    set onFrame(f) { onFrame = f; },
    get info() { return { calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, ratio }; }
  };
}
