// Wood, soft shadows, people and vote cards. The drawing instructions are written in TSL, the shader language of three.js,
// and run on the graphics chip. The processor only sends four numbers per person when somebody votes.
import * as T from "../lib/three.js";
import { person, PART } from "./models.js";

const { Fn, float, vec2, vec3, mix, sin, cos, abs, floor, pow, clamp, smoothstep, step, length, max, hash, attribute, instancedBufferAttribute,
  uv, texture, time, positionGeometry, normalGeometry, normalLocal, positionWorld, normalView, positionViewDirection, vertexStage, uniform,
  mx_noise_float, mx_fractal_noise_float, screenCoordinate, interleavedGradientNoise, vogelDiskSample } = T;

// ---- Wood: a small program paints the grain once into a picture. After that it costs one look-up per pixel. ----
export function woodworker(renderer) {
  const grain = new T.RenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.MirroredRepeatWrapping, wrapT: T.MirroredRepeatWrapping, anisotropy: 8 });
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
  return (dark, light, rough, shade = float(1)) => {
    const m = new T.MeshStandardNodeMaterial(), g = texture(grain.texture, uv());
    m.colorNode = mix(T.color(dark), T.color(light), g.r).mul(g.g.mul(-0.4).add(1)).mul(shade);
    m.roughnessNode = float(rough).add(g.g.mul(0.25)).sub(g.b.mul(0.12));
    return m;
  };
}

// Carpet: a colour with a fine woven noise
export function carpet(dark, light, shade = float(1)) {
  const m = new T.MeshStandardNodeMaterial({ roughness: 1 });
  m.colorNode = mix(T.color(dark), T.color(light), hash(floor(positionWorld.xz.mul(70)).add(4000).dot(vec2(1, 157)))).mul(shade);
  return m;
}

// ---- Soft shadow edges: 12 samples in a spiral around each point, turned a little for every pixel ----
export function softShadow(size, blur) {
  const SAMPLES = 12;
  return Fn(({ depthTexture, shadowCoord }) => {
    const turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2);
    let light = float(0);
    for (let i = 0; i < SAMPLES; i++) light = light.add(texture(depthTexture, shadowCoord.xy.add(vogelDiskSample(i, SAMPLES, turn).mul(blur / size))).compare(shadowCoord.z));
    return light.div(SAMPLES);
  });
}

// ---- People. Each list below holds a few numbers per person; the graphics chip works out the rest. ----
export const random = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const turnY = Fn(([p, a]) => { const c = cos(a), s = sin(a); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); });
const list = (people, size, f) => new T.InstancedBufferAttribute(new Float32Array(people.flatMap(f)), size);
export const alive = uniform(1); // 0 = heads stay still (for devices set to "reduce motion")

// people: { x, y, z, turn, cloth: [r, g, b, width], looks: [4 random numbers] }
// Returns one or two meshes with the same material and "act", the list that changes: [stands up, brightness, card, which card]
export function crowd(people, folded, details) {
  const act = list(people, 4, () => [0, 1, 0, 0]), clothList = list(people, 4, (s) => s.cloth);
  const where = instancedBufferAttribute(list(people, 4, (s) => [s.x, s.y, s.z, s.turn]));
  const cloth = instancedBufferAttribute(clothList), looks = instancedBufferAttribute(list(people, 4, (s) => s.looks)), now = instancedBufferAttribute(act);
  const kind = attribute("kind", "vec2"), is = (n) => step(abs(kind.x.sub(n)), 0.5);
  const headPart = max(kind.y, 0), armPart = max(kind.y.negate(), 0);
  const woman = step(looks.x, 0.09), bald = step(0.87, looks.x), beard = step(looks.y, 0.38).mul(woman.oneMinus());
  const m = new T.MeshStandardNodeMaterial();
  m.positionNode = Fn(() => {
    const seen = float(1).sub(is(PART.hair).mul(clamp(bald.add(woman), 0, 1)).mul(step(1.262, positionGeometry.y))).sub(is(PART.bob).mul(woman.oneMinus())).sub(is(PART.beard).mul(beard.oneMinus()));
    const p = mix(vec3(0, 1.23, 0), positionGeometry, clamp(seen, 0, 1)).toVar();
    // n1 to n3: the surface direction after each movement. New names on purpose: r188 forgets repeated changes to one variable here.
    p.xz.mulAssign(float(1).sub(is(PART.skin).mul(bald.oneMinus()).mul(smoothstep(1.27, 1.29, positionGeometry.y)).mul(0.07))); // no skin through the hair
    // The right arm goes up around the shoulder and holds the card
    const up = armPart.mul(clamp(now.z, 0, 1)), swing = up.mul(1.75), out = up.mul(folded ? 1.0 : 0.35), shoulder = vec3(-0.2, 0.93, 0);
    const raise = (v) => { const y = v.y.mul(cos(swing)).add(v.z.mul(sin(swing))), z = v.z.mul(cos(swing)).sub(v.y.mul(sin(swing))); return vec3(v.x.mul(cos(out)).sub(y.mul(sin(out))), v.x.mul(sin(out)).add(y.mul(cos(out))), z); };
    p.assign(mix(p, raise(p.sub(shoulder)).add(shoulder), step(0.001, armPart)));
    const n1 = mix(normalGeometry, raise(normalGeometry), step(0.001, armPart));
    // Everybody looks somewhere else and slowly turns the head
    const t = time.mul(alive).mul(0.32).add(looks.z.mul(40)), look = sin(t).add(sin(t.mul(2.3).add(looks.w.mul(9))).mul(0.5)).mul(0.26).add(looks.w.sub(0.5).mul(0.7));
    const nod = sin(t.mul(1.7)).mul(0.05).add(looks.y.sub(0.5).mul(0.2)), neck = vec3(0, 1.1, 0);
    const h = p.sub(neck), tip = (v) => vec3(v.x, v.y.mul(cos(nod)).sub(v.z.mul(sin(nod))), v.y.mul(sin(nod)).add(v.z.mul(cos(nod))));
    p.assign(mix(p, turnY(tip(h), look).add(neck), headPart));
    const n2 = mix(n1, turnY(tip(n1), look), headPart);
    const lean = look.mul(0.22).mul(smoothstep(0.75, 1.0, p.y)).mul(up.oneMinus());
    p.assign(turnY(p, lean));
    const n3 = turnY(n2, lean);
    p.mulAssign(vec3(cloth.w.mul(0.2).add(0.92).sub(woman.mul(0.08)), looks.w.mul(0.05).add(0.98).sub(woman.mul(0.035)), 1));
    p.y.addAssign(now.x.mul(smoothstep(0.4, 0.62, positionGeometry.y))); // standing up: the jacket grows longer, the desk hides the rest
    normalLocal.assign(turnY(n3, where.w));
    return turnY(p, where.w).add(where.xyz);
  })();
  const tone = vertexStage(Fn(() => {
    const skin = mix(vec3(0.78, 0.47, 0.32), vec3(0.6, 0.33, 0.21), looks.y), age = looks.z;
    const hair = mix(mix(vec3(0.018, 0.012, 0.01), vec3(0.11, 0.055, 0.025), age.mul(2)), mix(vec3(0.3, 0.17, 0.07), vec3(0.42, 0.41, 0.39), smoothstep(0.68, 0.72, age)), step(0.58, age));
    const shirt = vec3(0.72, 0.7, 0.64), tie = mix(cloth.rgb.mul(0.8), mix(vec3(0.16, 0.02, 0.025), vec3(0.03, 0.05, 0.1), step(0.5, looks.w)), step(0.45, looks.y));
    // Dark suits close up, clear party colours from far away
    const far = smoothstep(8, 24, length(T.cameraPosition.sub(where.xyz))), dark = mix(vec3(0.022, 0.024, 0.03), vec3(0.06, 0.055, 0.05), looks.w);
    const suit = mix(mix(dark, cloth.rgb, 0.34), mix(dark, cloth.rgb, 0.9), far), c = suit.toVar();
    c.assign(mix(c, skin, is(PART.skin))); c.assign(mix(c, hair, clamp(is(PART.hair).add(is(PART.bob)).add(is(PART.beard)), 0, 1)));
    c.assign(mix(c, shirt, is(PART.shirt))); c.assign(mix(c, mix(tie, shirt, woman), is(PART.tie)));
    c.assign(mix(c, suit.mul(0.6), is(PART.lapel))); c.assign(mix(c, vec3(0.012), is(PART.eye)));
    const y = positionGeometry.y; // less light reaches the lap and the neck
    return c.mul(mix(float(0.3), float(1), smoothstep(0.6, 0.98, y.add(now.x).add(armPart.mul(now.z))))).mul(float(1).sub(smoothstep(0.045, 0.0, abs(y.sub(1.09))).mul(0.45).mul(is(PART.skin)))).mul(now.y);
  })());
  const fabric = vertexStage(clamp(is(PART.suit).add(is(PART.lapel)), 0, 1)), edge = pow(normalView.dot(positionViewDirection).saturate().oneMinus(), 3);
  m.colorNode = tone.add(tone.mul(edge).mul(fabric).mul(1.6)); // a soft edge, as on wool
  m.roughnessNode = mix(float(0.52), float(0.88), fabric);
  const meshes = details.map((detail) => {
    const mesh = new T.Mesh(person(folded, detail), m);
    mesh.count = people.length; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
  });
  return { meshes, act, cloth: clothList };
}

// Papers and books on the desks. forward: metres in front of the person, y: height above the floor
export function things(people, geometry, material, forward, y) {
  const where = instancedBufferAttribute(list(people, 4, (s) => [s.x + Math.sin(s.turn) * forward, s.y + y, s.z + Math.cos(s.turn) * forward, s.turn]));
  const own = instancedBufferAttribute(list(people, 2, (s) => [(random(s.i, 12) - 0.5) * 0.6, (random(s.i, 13) - 0.5) * 0.2]));
  material.positionNode = Fn(() => {
    normalLocal.assign(turnY(normalGeometry, where.w.add(own.x)));
    return turnY(turnY(positionGeometry, own.x).add(vec3(own.y, 0, 0)), where.w).add(where.xyz);
  })();
  const mesh = new T.Mesh(geometry, material); mesh.count = people.length; mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}
export function paper() {
  const m = new T.MeshStandardNodeMaterial({ roughness: 0.9 }), line = floor(uv().y.mul(16));
  const lines = step(0.55, uv().y.mul(16).fract()).mul(step(0.12, uv().x)).mul(step(uv().x, mix(float(0.6), float(0.9), hash(line)))).mul(step(0.12, uv().y)).mul(step(uv().y, 0.86));
  m.colorNode = mix(vec3(0.7, 0.66, 0.56), vec3(0.3, 0.27, 0.24), lines.mul(0.55));
  return m;
}

// ---- Vote cards: one mesh for everybody. The picture holds the three signs side by side, so no vote is shown by colour alone. ----
export const CARD = { yes: 0, no: 1, abstain: 2 };
export function voteCards(people, picture) {
  const act = list(people, 4, () => [0, 1, 0, 0]), now = instancedBufferAttribute(act), where = instancedBufferAttribute(list(people, 4, (s) => [s.x, s.y, s.z, s.turn]));
  const m = new T.MeshBasicNodeMaterial({ side: T.DoubleSide, transparent: false, alphaTest: 0.5 });
  m.toneMapped = false;
  m.positionNode = Fn(() => {
    const size = now.z.mul(sin(clamp(now.z, 0, 1).mul(Math.PI)).mul(0.4).add(1)), p = positionGeometry.mul(size), tilt = 0.5;
    const facing = vec3(p.x, p.y.mul(Math.cos(tilt)), p.y.mul(-Math.sin(tilt))); // tilted back, towards the camera above the chamber
    const seat = T.cameraPosition.sub(where.xyz), round = T.atan(seat.x, seat.z); // every card turns to the reader
    return turnY(facing, round).add(turnY(vec3(-0.27, 1.42, 0.1), where.w)).add(where.xyz).add(vec3(0, now.x.add(now.z.mul(0.2)), 0));
  })();
  const colour = texture(picture, vec2(uv().x.add(vertexStage(now.w)).div(3), uv().y));
  m.colorNode = colour;
  const mesh = new T.Mesh(new T.PlaneGeometry(0.44, 0.44), m);
  mesh.count = people.length; mesh.frustumCulled = false; mesh.castShadow = false;
  return { mesh, act };
}
