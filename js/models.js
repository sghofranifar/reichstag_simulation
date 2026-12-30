// Shapes of the people and benches. Everything is built from numbers here, no model is downloaded.
import * as T from "../lib/three.js";

// Collects points and triangles. Every point also knows which part it belongs to and whether it moves with the head.
class Shape {
  pos = []; kind = []; idx = [];
  get size() { return this.pos.length / 3; }
  point(p, part, head = 0) { this.pos.push(...p); this.kind.push(part, head); return this.size - 1; }
  // A tube through several rings. Ring: { at: [x, y, z], a: half width, b: half depth }
  // arm: how much each ring follows the raised arm (0 to 1). It is stored as a negative number in the place of "head".
  tube(rings, sides, part, head, arm) {
    const first = this.size, v = (x) => new T.Vector3(...x), move = (i) => (arm ? -(arm[i] ?? 1) : head);
    rings.forEach((r, i) => {
      const along = v(rings[Math.min(i + 1, rings.length - 1)].at).sub(v(rings[Math.max(i - 1, 0)].at)).normalize();
      const u = new T.Vector3(1, 0, 0).addScaledVector(along, -along.x).normalize(), w = along.clone().cross(u);
      for (let j = 0; j < sides; j++) {
        const t = j / sides * Math.PI * 2, p = v(r.at).addScaledVector(u, r.a * Math.cos(t)).addScaledVector(w, r.b * Math.sin(t));
        this.point(p.toArray(), part, move(i));
      }
    });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < sides; j++) {
      const k = first + i * sides + j, n = first + i * sides + (j + 1) % sides;
      this.idx.push(k, n, k + sides, n, n + sides, k + sides);
    }
    const a = this.point(rings[0].at, part, move(0)), b = this.point(rings.at(-1).at, part, move(rings.length - 1)), end = first + (rings.length - 1) * sides;
    for (let j = 0; j < sides; j++) this.idx.push(a, first + (j + 1) % sides, first + j, b, end + j, end + (j + 1) % sides);
  }
  // A grid of points; f(i, j) gives the place of each point
  sheet(ni, nj, f, part, head, flip) {
    const first = this.size;
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) this.point(f(i / ni, j / nj), part, head);
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const k = first + i * (nj + 1) + j, q = [k, k + 1, k + nj + 1, k + 1, k + nj + 2, k + nj + 1];
      this.idx.push(...(flip ? q.reverse() : q));
    }
  }
  blob([x, y, z], a, h, b, part, head, sides = 5, arm) {
    this.tube([-0.9, -0.2, 0.55, 0.95].map((k) => { const s = Math.sqrt(1 - k * k); return { at: [x, y + k * h, z], a: a * s, b: b * s }; }), sides, part, head, arm);
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("kind", new T.Float32BufferAttribute(this.kind, 2));
    g.setIndex(this.idx); g.computeVertexNormals();
    return g;
  }
}

export const PART = { suit: 0, skin: 1, hair: 2, shirt: 3, tie: 4, bob: 5, beard: 6, lapel: 7, eye: 8 };

// A seated person, looking towards +z. The seat is at 0, measures are metres.
// detail "far": about a quarter of the triangles, for people who are only a few pixels tall. "stand": with jacket and legs.
export function person(folded, detail = "near") {
  const s = new Shape(), P = PART, far = detail === "far", round = far ? 7 : 14, arms = far ? 4 : 7;
  // The body: [height, half width, half depth, shift]
  const body = [...(detail === "stand" ? [[0.2, 0.19, 0.135, 0], [0.3, 0.182, 0.132, 0]] : []), [0.42, 0.17, 0.13, 0], [0.6, 0.176, 0.13, 0.004], [0.76, 0.186, 0.13, 0.006], [0.88, 0.205, 0.129, 0], [0.94, 0.217, 0.12, -0.005], [0.985, 0.205, 0.106, -0.011], [1.015, 0.165, 0.092, -0.014], [1.04, 0.105, 0.077, -0.011], [1.055, 0.055, 0.056, -0.006]];
  s.tube(body.map(([y, a, b, z]) => ({ at: [0, y, z], a, b })), round, P.suit, 0);
  const front = (x, y, out) => { // the surface of the chest
    const i = Math.max(0, Math.min(body.length - 2, body.findIndex((r) => r[0] > y) - 1)), [p, q] = [body[i], body[i + 1]], t = (y - p[0]) / (q[0] - p[0]);
    const [a, b, z] = [1, 2, 3].map((k) => p[k] + (q[k] - p[k]) * t);
    return [x, y, z + b * Math.sqrt(Math.max(0, 1 - (x / a) ** 2)) + out];
  };
  if (detail === "stand") for (const x of [-0.085, 0.085]) {
    s.tube([[0.3, 0.09], [0, 0.075], [-0.34, 0.06]].map(([y, w]) => ({ at: [x, y, 0], a: w, b: w * 1.1 })), 10, P.suit, 0);
    s.blob([x, -0.355, 0.05], 0.05, 0.04, 0.12, P.eye, 0, 8);
  }
  const vee = (t) => 0.004 + 0.05 * t ** 0.85, high = (t) => 0.79 + 0.248 * t;
  s.sheet(far ? 2 : 6, far ? 2 : 4, (t, k) => front((k * 2 - 1) * vee(t), high(t), 0.007 + 0.006 * t), P.shirt, 0);
  s.sheet(far ? 2 : 6, 1, (t, k) => front((k * 2 - 1) * (0.02 - 0.009 * t), high(t), 0.013 + 0.006 * t), P.tie, 0);
  for (const side of [-1, 1]) {
    const lift = side < 0 ? [0, 0.5, 1] : undefined, whole = side < 0 ? [1] : undefined; // the right arm can hold up a card
    if (!far) s.sheet(6, 2, (t, k) => front(side * (vee(t) + k * (0.008 + 0.034 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.85))), high(t), 0.013 + 0.004 * t - 0.007 * k), P.lapel, 0, side < 0);
    const x = side, ring = (at, r) => ({ at, a: r, b: r });
    if (folded) {
      const up = side > 0 ? 0.045 : 0;
      s.tube([ring([x * 0.13, 0.955, -0.008], 0.03), ring([x * 0.18, 0.944, -0.006], 0.052), ring([x * 0.215, 0.915, 0], 0.056), ring([x * 0.24, 0.84, 0.035], 0.053), ring([x * 0.245, 0.765, 0.105], 0.05), ring([x * 0.15, 0.775 + up, 0.185], 0.043), ring([x * 0.02, 0.8 + up, 0.205], 0.036)], arms, P.suit, 0, lift);
      s.blob([x * -0.045, 0.808 + up, 0.198], 0.05, 0.026, 0.03, P.skin, 0, 5, whole);
    } else {
      s.tube([ring([x * 0.13, 0.955, -0.008], 0.03), ring([x * 0.18, 0.944, -0.006], 0.052), ring([x * 0.215, 0.915, 0], 0.056), ring([x * 0.24, 0.85, 0.045], 0.053), ring([x * 0.25, 0.795, 0.135], 0.049), ring([x * 0.2, 0.792, 0.25], 0.042), ring([x * 0.15, 0.79, 0.335], 0.035)], arms, P.suit, 0, lift);
      if (!far) s.tube([ring([x * 0.156, 0.789, 0.325], 0.033), ring([x * 0.142, 0.786, 0.35], 0.031)], 8, P.shirt, 0, whole);
      s.blob([x * 0.122, 0.777, 0.385], 0.034, 0.02, 0.046, P.skin, 0, 5, whole);
    }
  }
  s.tube([{ at: [0, 1.02, -0.01], a: 0.074, b: 0.079 }, { at: [0, 1.05, -0.007], a: 0.066, b: 0.071 }, { at: [0, 1.088, -0.002], a: 0.059, b: 0.063 }], round, P.shirt, 0);
  s.tube([{ at: [0, 1.05, -0.008], a: 0.046, b: 0.05 }, { at: [0, 1.15, -0.004], a: 0.046, b: 0.052 }], round, P.skin, 1);

  // The head, a little larger than life so that it reads from far away
  const skull = [[1.1, 0.018, 0.016, 0.046], [1.107, 0.04, 0.042, 0.038], [1.128, 0.057, 0.066, 0.026], [1.16, 0.069, 0.085, 0.013], [1.195, 0.078, 0.098, 0.006], [1.24, 0.084, 0.106, 0], [1.285, 0.082, 0.106, -0.004], [1.325, 0.068, 0.089, -0.008], [1.352, 0.041, 0.054, -0.011], [1.362, 0.015, 0.02, -0.012]];
  s.tube(skull.filter((_, i) => !far || i % 2 === 0 || i === 9).map(([y, a, b, z]) => ({ at: [0, y, z], a, b })), far ? 8 : 14, P.skin, 1);
  const shell = (turn, y, out) => {
    const i = Math.max(0, Math.min(skull.length - 2, skull.findIndex((r) => r[0] > y) - 1)), [p, q] = [skull[i], skull[i + 1]], t = (y - p[0]) / (q[0] - p[0]);
    const [a, b, z] = [1, 2, 3].map((k) => p[k] + (q[k] - p[k]) * t);
    return [Math.sin(turn) * (a + out), y, z + Math.cos(turn) * (b + out)];
  };
  const hair = (line, out, part) => s.sheet(far ? 3 : 5, far ? 9 : 14, (up, round) => { // from the hairline to the top of the head
    const turn = (round - 0.5) * Math.PI * 2, low = line(Math.PI - Math.abs(turn)), y = low + (1.361 - low) * Math.sin(up * Math.PI / 2);
    const p = shell(turn, y, out * (0.62 + 0.38 * Math.sin(Math.min(1, up * 2.2) * Math.PI / 2)));
    p[1] += up ** 3 * out * 0.9; return p;
  }, part, 1);
  const bend = (x) => x * x * (3 - 2 * x), part = (x, a, b) => bend(Math.max(0, Math.min(1, (x - a) / (b - a))));
  // 0 = back of the head, pi = forehead
  hair((d) => 1.15 + 0.045 * part(d, 1.0, 1.5) + 0.02 * part(d, 1.6, 1.9) + 0.095 * part(d, 1.95, 2.35), 0.012, P.hair);
  hair((d) => 1.115 + 0.18 * part(d, 2.15, 2.55), 0.026, P.bob);
  if (!far) for (const x of [-1, 1]) {
    s.blob([x * 0.084, 1.212, -0.004], 0.011, 0.026, 0.018, P.skin, 1, 5);
    s.blob([x * 0.031, 1.227, 0.0955], 0.0075, 0.0075, 0.0075, P.eye, 1, 5);
    s.sheet(1, 2, (t, k) => shell(x * (0.16 + k * 0.32) * 1, 1.246 + t * 0.009 + Math.sin(k * Math.PI) * 0.004, 0.0045), P.hair, 1, x < 0);
  }
  if (far) return s.geometry();
  const n = [[0, 1.232, 0.1], [-0.015, 1.188, 0.096], [0.015, 1.188, 0.096], [0, 1.193, 0.127]].map((p) => s.point(p, P.skin, 1));
  s.idx.push(n[0], n[1], n[3], n[0], n[3], n[2], n[1], n[2], n[3]);
  s.sheet(1, 6, (t, k) => shell((k - 0.5) * 0.62, 1.168 + t * 0.014 - Math.abs(k - 0.5) * 0.012, 0.007), P.beard, 1);
  return s.geometry();
}

// ---- Benches: an outline [radius, height] is pulled along a curve around the centre of the room ----
export function rounded(r0, r1, y0, y1, bevel, steps = 3) {
  const out = [], corner = [[r1, y0, -1, 1], [r1, y1, -1, -1], [r0, y1, 1, -1], [r0, y0, 1, 1]];
  corner.forEach(([r, y, dr, dy], c) => {
    for (let i = 0; i <= steps; i++) {
      const t = (c - 1) * Math.PI / 2 + i / steps * Math.PI / 2, n = [Math.cos(t), Math.sin(t)];
      out.push({ p: [r + dr * bevel + n[0] * bevel, y + dy * bevel + n[1] * bevel], n });
    }
  });
  return out;
}
export function sweep(outline, a0, a1, step = 0.04) {
  const pos = [], nor = [], tex = [], idx = [], n = outline.length, steps = Math.max(1, Math.ceil((a1 - a0) / step));
  const long = [0]; // length along the outline, for the wood grain
  for (let k = 1; k <= n; k++) long.push(long[k - 1] + Math.hypot(outline[k % n].p[0] - outline[k - 1].p[0], outline[k % n].p[1] - outline[k - 1].p[1]));
  const mid = outline.reduce((x, o) => x + o.p[0], 0) / n, high = outline.reduce((x, o) => x + o.p[1], 0) / n;
  const put = (r, y, a, normal, u, v) => { pos.push(r * Math.cos(a), y, -r * Math.sin(a)); nor.push(...normal); tex.push(u, v); return pos.length / 3 - 1; };
  for (let k = 0; k <= n; k++) {
    const { p, n: m } = outline[k % n];
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * i / steps;
      put(p[0], p[1], a, [m[0] * Math.cos(a), m[1], -m[0] * Math.sin(a)], a * mid / 2, (long[k] + mid * 3.7 + high) / 2);
      if (k < n && i < steps) { const q = k * (steps + 1) + i, w = q + steps + 1; idx.push(q, q + 1, w, w, q + 1, w + 1); }
    }
  }
  for (const [a, dir] of [[a0, 1], [a1, -1]]) {
    const normal = [Math.sin(a) * dir, 0, Math.cos(a) * dir], c = put(mid, high, a, normal, mid / 2, high / 2);
    outline.forEach(({ p }) => put(p[0], p[1], a, normal, p[1] / 2, p[0] / 2));
    for (let k = 0; k < n; k++) { const q = c + 1 + k, w = c + 1 + (k + 1) % n; idx.push(c, ...(dir > 0 ? [q, w] : [w, q])); }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(tex, 2));
  g.setIndex(idx); return g;
}
