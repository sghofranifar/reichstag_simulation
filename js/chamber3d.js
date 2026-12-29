// The 3D chamber. It only draws: it knows seats, votes and camera views, but no game rules.
// All models are built here from simple shapes. The room is a stylised model, not a reconstruction.
import * as T from "../lib/three.js";
import { ROOM, rowRadius } from "./seats.js";

const WOOD = "#8a5a36", WOOD_DARK = "#5b3821", BRASS = "#d9a441", IVORY = "#ecdcc0";
export const VOTE_COLOURS = { yes: "#2fb8a0", no: "#f0633f", abstain: "#f1e3c6" };
const T_FOV = 34 * Math.PI / 180; // opening angle of the camera
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

// A curved block: a piece of a ring with height. Angles as in seats.js (0 = right, pi = left).
function arcBlock(r0, r1, y0, y1, a0, a1, steps = 64) {
  const pos = [], nor = [], uv = [], idx = [];
  const at = (r, a, y) => [r * Math.cos(a), y, -r * Math.sin(a)];
  const face = (point, normal, tex) => { // one strip along the curve
    const base = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * i / steps;
      for (const side of [0, 1]) { pos.push(...point(a, side)); nor.push(...normal(a)); uv.push(...tex(a, side)); }
      if (i < steps) { const k = base + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  };
  const mid = (r0 + r1) / 2;
  face((a, s) => at(s ? r1 : r0, a, y1), () => [0, 1, 0], (a, s) => [a * mid * 0.25, (s ? r1 : r0) * 0.25]);
  face((a, s) => at(r0, a, s ? y1 : y0), (a) => [-Math.cos(a), 0, Math.sin(a)], (a, s) => [a * r0 * 0.25, (s ? y1 : y0) * 0.25]);
  face((a, s) => at(r1, a, s ? y0 : y1), (a) => [Math.cos(a), 0, -Math.sin(a)], (a, s) => [a * r1 * 0.25, (s ? y0 : y1) * 0.25]);
  for (const [a, dir] of [[a0, -1], [a1, 1]]) { // the two flat ends
    const base = pos.length / 3;
    for (const [r, y] of [[r0, y0], [r1, y0], [r0, y1], [r1, y1]]) {
      pos.push(...at(r, a, y)); nor.push(-Math.sin(a) * dir, 0, -Math.cos(a) * dir); uv.push(r * 0.25, y * 0.25);
    }
    idx.push(...(dir < 0 ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]).map((n) => base + n));
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function canvasTexture(size, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

// Wood grain, painted with many thin lines. Fixed "random" numbers, so it always looks the same.
function woodTexture() {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return canvasTexture(512, (g, n) => {
    g.fillStyle = "#fff"; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) {
      const y = rnd() * n, bend = rnd() * 5;
      g.strokeStyle = `rgba(70,35,10,${0.03 + rnd() * 0.11})`; g.lineWidth = 0.6 + rnd() * 2.4;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(n / 3, y + bend, n * 2 / 3, y - bend, n, y); g.stroke();
    }
    g.fillStyle = "rgba(40,18,5,.32)";
    for (let i = 0; i < 4; i++) g.fillRect(0, i * n / 4, n, 2); // gaps between the boards
  }, true);
}

const cardTexture = (sign, back, ink) => canvasTexture(128, (g) => {
  g.fillStyle = back; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = ink; g.lineWidth = 17; g.lineCap = g.lineJoin = "round"; g.beginPath();
  if (sign === "yes") { g.moveTo(30, 66); g.lineTo(55, 92); g.lineTo(99, 36); }
  if (sign === "no") { g.moveTo(36, 36); g.lineTo(92, 92); g.moveTo(92, 36); g.lineTo(36, 92); }
  if (sign === "abstain") { g.moveTo(32, 64); g.lineTo(96, 64); }
  g.stroke();
});

export async function createChamber(canvas, layout, colours) {
  const { seats, blocks, total } = layout;
  const renderer = new T.WebGPURenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance",
    forceWebGL: new URLSearchParams(location.search).has("webgl") });
  await renderer.init();
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.5, 260);
  scene.backgroundNode = T.mix(T.color("#1b6470"), T.color("#062029"),
    T.smoothstep(0.05, 0.85, T.screenUV.distance(T.vec2(0.45, 0.4))));

  // ---- Light: a big soft window light, a warm fill and one lamp that follows the action ----
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;
  scene.add(new T.HemisphereLight("#d8eef0", "#7a4a26", 0.55));
  const sun = new T.DirectionalLight("#ffe2b8", 3.1);
  sun.position.set(-15, 24, 13);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -20, near: 5, far: 62 });
  sun.shadow.normalBias = 0.05; sun.shadow.bias = -0.0006; sun.shadow.radius = 4;
  sun.shadow.autoUpdate = false; // the shadow is only redrawn when somebody moves
  scene.add(sun, sun.target);
  const lamp = new T.SpotLight("#ffd58a", 0, 40, 0.34, 0.7, 1.2);
  scene.add(lamp, lamp.target);

  // ---- The room ----
  const grain = woodTexture();
  const wood = (colour, rough = 0.55) => new T.MeshStandardMaterial({ color: colour, map: grain, roughness: rough });
  const model = new T.Group();
  scene.add(model);
  const put = (geometry, material, cast = true) => {
    const m = new T.Mesh(geometry, material);
    m.castShadow = cast; m.receiveShadow = true; model.add(m); return m;
  };
  const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const walnut = wood(WOOD_DARK), oak = wood(WOOD), light = wood("#b98250", 0.5);
  const brass = new T.MeshStandardMaterial({ color: BRASS, metalness: 0.85, roughness: 0.28 });
  const PAD = 0.045, OUT = 18.4;

  // The floating base: a half circle with a straight front
  const base = (size, front) => {
    const s = new T.Shape(), c = 3;
    s.absarc(0, 0, size, 0, Math.PI, false);
    s.lineTo(-size, -front + c); s.quadraticCurveTo(-size, -front, -size + c, -front);
    s.lineTo(size - c, -front); s.quadraticCurveTo(size, -front, size, -front + c);
    return s;
  };
  const slab = (size, front, depth, top, bevel) => new T.ExtrudeGeometry(base(size, front),
    { depth, curveSegments: 72, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 })
    .rotateX(-Math.PI / 2).translate(0, top - depth - bevel, 0);
  put(slab(OUT + 0.9, 7.6, 0.7, 0, 0.12), walnut);
  put(slab(OUT + 0.5, 7.2, 0.18, -0.82, 0.06), brass, false);
  put(slab(OUT - 0.4, 6.6, 0.5, -1.05, 0.2), walnut, false);
  put(new T.ExtrudeGeometry(base(OUT - 1.6, 6.1), { depth: 0.03, curveSegments: 72, bevelEnabled: false }).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: "#2c6a63", roughness: 0.95 }), false); // the carpet

  // Rising rows, one curved desk per block and row, brass edge on every step
  const tiers = [], desks = [], lips = [], edges = [];
  for (let i = 0; i < ROOM.rows; i++) {
    const r = rowRadius(i), h = 0.12 + i * ROOM.rise, d = ROOM.depth / 2;
    tiers.push(arcBlock(r - d, i === ROOM.rows - 1 ? 17.6 : r + d, 0, h, -PAD, Math.PI + PAD, 80));
    edges.push(arcBlock(r - d - 0.015, r - d + 0.03, h - 0.02, h + 0.015, -PAD, Math.PI + PAD, 80));
    for (const b of blocks) {
      if (!seats.some((s) => s.party === b.party && s.row === i)) continue;
      const n = Math.max(3, Math.round((b.from - b.to) * 26));
      desks.push(arcBlock(r - 0.4, r - 0.3, h, h + 0.36, b.to, b.from, n));
      lips.push(arcBlock(r - 0.46, r - 0.2, h + 0.36, h + 0.4, b.to, b.from, n));
    }
  }
  const floor = put(T.mergeGeometries(tiers), oak);
  put(T.mergeGeometries(desks), walnut);
  put(T.mergeGeometries(lips), light);
  put(T.mergeGeometries(edges), brass, false);

  // The panelled wall behind the last row, with pillars, a cornice and lamps
  const wallTop = 9.2;
  put(arcBlock(17.6, OUT, 0, wallTop, -PAD, Math.PI + PAD, 96), oak);
  put(arcBlock(17.35, OUT + 0.2, wallTop, wallTop + 0.35, -PAD, Math.PI + PAD, 96), walnut);
  put(arcBlock(17.3, 17.42, wallTop + 0.1, wallTop + 0.2, -PAD, Math.PI + PAD, 96), brass, false);
  put(arcBlock(17.45, 17.62, 4.2, 5.1, -PAD, Math.PI + PAD, 96), walnut);
  const pillars = [], panels = [], globes = [], arms = [];
  const COUNT = 17;
  for (let i = 0; i < COUNT; i++) {
    const a = Math.PI * (i + 0.5) / COUNT, step = Math.PI / COUNT;
    pillars.push(arcBlock(17.2, 17.62, 4.2, wallTop, a + step / 2 - 0.014, a + step / 2 + 0.014, 2));
    panels.push(arcBlock(17.5, 17.62, 5.6, 8.6, a - step * 0.34, a + step * 0.34, 5));
    if (i % 2 === 0) continue;
    const x = 16.95 * Math.cos(a), z = -16.95 * Math.sin(a);
    globes.push(new T.SphereGeometry(0.3, 18, 12).translate(x, 7.35, z));
    arms.push(new T.CylinderGeometry(0.05, 0.09, 0.8, 8).translate(x, 6.75, z));
  }
  put(T.mergeGeometries(pillars), walnut);
  put(T.mergeGeometries(panels), light);
  put(T.mergeGeometries(arms), brass, false);
  put(T.mergeGeometries(globes), new T.MeshStandardMaterial({ color: "#fff1cf", emissive: "#ffcf7d", emissiveIntensity: 1.7 }), false);

  // President's desk, speaker's desk and the long benches on both sides
  put(T.mergeGeometries([box(8.4, 0.5, 3.4, 0, 0.25, 4.2), box(6.6, 0.5, 2.5, 0, 0.75, 4.6), box(2.6, 0.55, 1.5, 0, 0.28, 1.7)]), oak);
  put(T.mergeGeometries([box(4.4, 1, 0.5, 0, 1.5, 3.75), box(1.5, 1.05, 0.42, 0, 1.05, 1.15), box(5, 0.7, 0.4, -8.6, 0.6, 2.2), box(5, 0.7, 0.4, 8.6, 0.6, 2.2)]), walnut);
  put(T.mergeGeometries([box(4.7, 0.1, 0.75, 0, 2.03, 3.75), box(1.75, 0.09, 0.62, 0, 1.6, 1.15), box(5.2, 0.08, 0.62, -8.6, 0.98, 2.2), box(5.2, 0.08, 0.62, 8.6, 0.98, 2.2)]), light);
  put(T.mergeGeometries([box(4.42, 0.06, 0.04, 0, 1.2, 3.49), box(1.52, 0.06, 0.04, 0, 0.75, 0.93), box(0.1, 0.34, 0.1, 0.45, 1.8, 1.15)]), brass, false);

  // A wall with the black, red and gold flags. It only rises when somebody speaks, otherwise it would block the view.
  const stage = new T.Group();
  const flat = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const stagePart = (g, m) => { const x = new T.Mesh(g, m); x.receiveShadow = true; stage.add(x); };
  stagePart(box(13, 5.4, 0.35, 0, 2.7, 6.6), oak);
  stagePart(box(13.4, 0.3, 0.6, 0, 5.5, 6.6), walnut);
  stagePart(T.mergeGeometries([-6, -2.1, 2.1, 6].map((x) => box(0.36, 5.4, 0.5, x, 2.7, 6.5))), walnut);
  for (const x of [-4.05, 4.05]) ["#e8b321", "#c4202b", "#17181a"].forEach((c, i) => stagePart(box(0.62, 3.6, 0.06, x + (i - 1) * 0.62, 3.1, 6.36), flat(c)));
  model.add(stage);

  // ---- Deputies: turned wooden figures, all drawn in two calls ----
  const v2 = (x, y) => new T.Vector2(x, y);
  const coat = new T.LatheGeometry([v2(0, 0), v2(0.25, 0), v2(0.255, 0.05), v2(0.2, 0.22), v2(0.205, 0.44), v2(0.2, 0.56), v2(0.13, 0.66), v2(0.075, 0.71), v2(0, 0.72)], 14);
  coat.scale(1.06, 1, 0.86);
  const head = new T.SphereGeometry(0.142, 14, 10).scale(0.94, 1.1, 1).translate(0, 0.84, 0);
  const many = (geometry, material, count) => {
    const m = new T.InstancedMesh(geometry, material, count);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; model.add(m); return m;
  };
  const bodies = many(coat, new T.MeshStandardMaterial({ roughness: 0.42 }), total);
  const heads = many(head, new T.MeshStandardMaterial({ roughness: 0.5 }), total);
  bodies.castShadow = heads.castShadow = bodies.receiveShadow = true;
  const cards = {};
  for (const [vote, ink] of [["yes", "#04352d"], ["no", "#3d0d02"], ["abstain", "#3b3222"]])
    cards[vote] = many(new T.PlaneGeometry(0.46, 0.46), new T.MeshBasicMaterial({ map: cardTexture(vote, VOTE_COLOURS[vote], ink), side: T.DoubleSide, toneMapped: false }), total);

  const people = seats.map((s, i) => ({
    ...s, i, x: s.r * Math.cos(s.angle), z: -s.r * Math.sin(s.angle), y: 0.12 + s.row * ROOM.rise,
    turn: s.angle - Math.PI / 2 + Math.sin(i * 12.9) * 0.12, size: 1 + Math.sin(i * 7.3) * 0.055,
    base: new T.Color(colours[s.party]), glow: 1, lift: 0, card: 0, vote: null, start: 0
  }));
  const ivory = new T.Color(IVORY), hold = new T.Object3D(), tint = new T.Color(), zero = new T.Matrix4().makeScale(0, 0, 0);

  // The speaker and the president of the Reichstag
  const extra = many(coat, bodies.material, 2), extraHeads = many(head, heads.material, 2);
  extra.castShadow = true;
  const placeExtra = (i, x, y, z, turn, colour) => {
    hold.position.set(x, y, z); hold.rotation.set(0, turn, 0); hold.scale.setScalar(colour ? 1.65 : 0); hold.updateMatrix();
    extra.setMatrixAt(i, hold.matrix); extraHeads.setMatrixAt(i, hold.matrix);
    extra.setColorAt(i, tint.set(colour ?? "#000")); extraHeads.setColorAt(i, ivory);
    for (const m of [extra, extraHeads]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  };
  placeExtra(0, 0, 1.45, 4.75, Math.PI, "#22343a");
  placeExtra(1, 0, 1, 1.85, 0, null);

  // ---- The floating ring above the wall: one tile for every seat ----
  const RING = 17.9, ring = many(new T.BoxGeometry(0.075, 0.95, 0.16), new T.MeshStandardMaterial({ roughness: 0.35, emissive: "#ffffff", emissiveIntensity: 0.05 }), total);
  const tiles = people.map((p, i) => ({ a: Math.PI - Math.PI * (i + 0.5) / total, colour: p.base.clone(), target: p.base.clone() }));
  tiles.forEach((t, i) => {
    hold.position.set(RING * Math.cos(t.a), 0, -RING * Math.sin(t.a)); hold.rotation.set(0, t.a - Math.PI / 2, 0); hold.scale.setScalar(1); hold.updateMatrix();
    ring.setMatrixAt(i, hold.matrix); ring.setColorAt(i, t.colour);
  });
  const halo = new T.Group(), needle = new T.Mesh(new T.BoxGeometry(0.1, 1.9, 0.3).translate(0, 0, -RING), brass);
  halo.add(ring, needle, new T.Mesh(arcBlock(RING - 0.1, RING + 0.1, -0.62, -0.56, 0, Math.PI, 96), brass));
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
  const beamMap = canvasTexture(128, (g) => {
    const f = g.createLinearGradient(0, 0, 0, 128); f.addColorStop(0, "#6b5227"); f.addColorStop(1, "#000");
    g.fillStyle = f; g.fillRect(0, 0, 128, 128);
  });
  const beam = new T.Mesh(new T.CylinderGeometry(0.6, 3.4, 15, 32, 1, true),
    new T.MeshBasicMaterial({ map: beamMap, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, opacity: 0 }));
  scene.add(beam);

  // ---- State of the picture ----
  let focus = null, voting = false, running = true, time = 0, moving = true, stageUp = 0, stageGoal = 0;
  let beamGoal = 0, quality = "high", ratio = 1, slow = 0, shift = [0, 0], shiftGoal = [0, 0], flight = null, idle = true, closeUp = false;
  const labels = {}; // points above each block, for the floating name plates
  for (const b of blocks) labels[b.party] = new T.Vector3(13.2 * Math.cos(b.middle), 5.6, -13.2 * Math.sin(b.middle));

  const controls = new T.OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minDistance: 9, maxDistance: 150, minPolarAngle: 0.3, maxPolarAngle: 1.42, rotateSpeed: 0.55 });
  controls.addEventListener("start", () => { flight = null; idle = false; });

  // Every view: direction to the camera, the point to look at, and how much room (width, height) must be visible
  const views = {
    intro: () => [[-15, 17, 49], [0, 4.6, -5], [43, 26]],
    overview: () => [[0, 17, 39], [0, 4.6, -6.5], [44, 23]],
    vote: () => [[0, 20, 36], [0, 4.6, -7], [44, 24]],
    speaker: () => [[4.4, 1.15, -11], [0, 2.5, 2.6], [8.5, 5.6]]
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
    const perUnit = 2 * Math.tan(T_FOV / 2), freeW = W - insets.left - insets.right, freeH = H - insets.top - insets.bottom;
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
    for (const p of people) {
      const on = p.vote && time > p.start, bright = !focus || focus.has(p.party) || voting ? 1 : 0.3;
      const liftGoal = on && p.vote === "yes" ? 0.36 : !voting && focus?.has(p.party) ? 0.1 : 0, cardGoal = on ? 1 : 0;
      const k = 1 - Math.exp(-dt * 9);
      if (Math.abs(liftGoal - p.lift) + Math.abs(cardGoal - p.card) + Math.abs(bright - p.glow) > 0.004 || (p.vote && !on)) busy = true;
      p.lift += (liftGoal - p.lift) * k; p.card += (cardGoal - p.card) * k; p.glow += (bright - p.glow) * k;
      hold.position.set(p.x, p.y + p.lift, p.z); hold.rotation.set(0, p.turn, 0); hold.scale.setScalar(p.size); hold.updateMatrix();
      bodies.setMatrixAt(p.i, hold.matrix); heads.setMatrixAt(p.i, hold.matrix);
      bodies.setColorAt(p.i, tint.copy(p.base).multiplyScalar(p.glow)); heads.setColorAt(p.i, tint.copy(ivory).multiplyScalar(0.35 + p.glow * 0.65));
      for (const [vote, mesh] of Object.entries(cards)) {
        if (p.vote !== vote || p.card < 0.01) { mesh.setMatrixAt(p.i, zero); continue; }
        hold.position.y = p.y + p.lift + 1.32; hold.rotation.set(-0.5, 0, 0); hold.scale.setScalar(p.card * (1 + Math.sin(Math.min(1, p.card) * Math.PI) * 0.5)); hold.updateMatrix();
        mesh.setMatrixAt(p.i, hold.matrix);
      }
      const t = tiles[p.i];
      if (time >= (t.start ?? 0)) t.colour.lerp(t.target, k);
      ring.setColorAt(p.i, t.colour);
    }
    for (const m of [bodies, heads, ...Object.values(cards)]) m.instanceMatrix.needsUpdate = true;
    for (const m of [bodies, heads, ring]) m.instanceColor.needsUpdate = true;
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
    if (Math.abs(stageGoal - stageUp) > 0.002) { stageUp += (stageGoal - stageUp) * k; sun.shadow.needsUpdate = true; }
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
    sun.shadow.mapSize.setScalar(2048); moving = true;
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
  await renderer.setAnimationLoop(tick);

  return {
    flyTo, highlight, showVotes, clearVotes, partyAt, screenPoint, setQuality, resize,
    backend: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL 2",
    setInsets(i) { insets = i; shiftGoal = [(i.right - i.left) / 2, (i.bottom - i.top) / 2]; },
    three: { renderer, scene, camera }, // for tests
    speaker(colour) { placeExtra(1, 0, 1, 1.85, Math.PI, colour); sun.shadow.needsUpdate = true; if (colour) light3(0, 1.5, 1.6, 110); else lampGoal = 0; beamGoal = 0; },
    run(on) { running = on; last = performance.now(); },
    set onFrame(f) { onFrame = f; },
    get info() { return { calls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, ratio }; }
  };
}
