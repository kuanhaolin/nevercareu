import * as THREE from 'three';
import { alongLine, inRing, Pieces, type Point, type Site } from './gates';
import { names } from './landmarks';

/* What stands along the outer edge of the campus: the water tower, the dishes and masts of the
   weather and radio stations, a mirror at the bend and wild bushes. Data in data/ncu/around.json, in metres. */
export type Prop =
  | { kind: 'water'; at: Point; h: number }
  /** A big dish on its foot, on a low building of w by d by h; `aim` is where it looks, `tilt` how far from straight up. */
  | { kind: 'dish'; at: Point; r: number; y: number; aim: number; tilt: number; base?: [number, number, number]; turn?: number }
  | { kind: 'radome'; at: Point; r: number; base: [number, number, number]; turn?: number }
  | { kind: 'lookout'; at: Point; r: number; h: number }
  | { kind: 'mast'; at: Point; h: number }
  /** A field of small aerials in rows. */
  | { kind: 'aerials'; p: Point[]; step: number; turn: number }
  | { kind: 'gauge'; at: Point }
  | { kind: 'box'; at: Point; s: [number, number, number]; turn?: number; c: string }
  | { kind: 'mirror'; at: Point; dir: Point }
  /** Royal palms, one at each point. */
  | { kind: 'palms'; p: Point[]; h: number }
  /** A guard hut with a tiled roof. */
  | { kind: 'hut'; at: Point; s: [number, number, number]; turn?: number; c: string; roof: string }
  /** The gate of a housing estate: pillars, beams between them and a small tower at the end. */
  | { kind: 'arch'; p: Point[]; h: number; c: string }
  /** The gate of a temple across a road, between two pillars, open up to h; the words on its two boards are read from the south. */
  | { kind: 'paifang'; p: [Point, Point]; h: number; text: [string, string] }
  /** A traffic light on an arm over the road, or one amber lamp on the post. */
  | { kind: 'signal'; at: Point; dir: Point; reach: number };

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WHITE = '#e9e9e4';

/** Things a walker bumps into: [x, z, radius]. */
export const propStops = (props: Prop[]): [number, number, number][] => props.flatMap((p): [number, number, number][] => {
  if (p.kind === 'aerials') return [];
  if (p.kind === 'paifang') return p.p.map(([x, z]) => [x, z, 0.7]);
  if (p.kind === 'palms' || p.kind === 'arch') return p.p.map(([x, z], i) => [x, z, p.kind === 'palms' ? 0.35 : i === p.p.length - 1 ? 1.6 : 0.8]);
  const s = p.kind === 'water' ? 2.7 : p.kind === 'lookout' ? p.r + 0.6 : p.kind === 'mast' ? 1.2 : p.kind === 'dish' || p.kind === 'radome' ? (p.base ? Math.max(p.base[0], p.base[1]) / 2 : 1) : p.kind === 'box' || p.kind === 'hut' ? Math.max(p.s[0], p.s[2]) / 2 : 0.3;
  return [[...p.at, s]];
});

/** Where the small aerials of a field stand. */
export function aerials({ p, step, turn }: { p: Point[]; step: number; turn: number }): Point[] {
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, n = Math.ceil(Math.hypot(Math.max(...xs) - cx, Math.max(...zs) - cz) / step), out: Point[] = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const a = i * step, b = j * step, q: Point = [cx + a * Math.cos(turn) - b * Math.sin(turn), cz + a * Math.sin(turn) + b * Math.cos(turn)];
    if (inRing(q, p)) out.push(q);
  }
  return out;
}

/** A shallow bowl with a rim, opening upwards, its lowest point at the origin. */
function bowl(r: number) {
  const deep = r * 0.3, line: THREE.Vector2[] = [], n = 8;
  for (let i = 0; i <= n; i++) line.push(new THREE.Vector2(Math.max(0.001, (r * i) / n), deep * (i / n) ** 2 - 0.12));
  for (let i = n; i >= 0; i--) line.push(new THREE.Vector2(Math.max(0.001, (r * i) / n), deep * (i / n) ** 2));
  return new THREE.LatheGeometry(line, 28);
}

function dish(p: Pieces, x: number, y: number, z: number, r: number, aim: number, tilt: number) {
  // Tilted away from straight up towards `aim` (0 north, a quarter turn east).
  const turned = (g: THREE.BufferGeometry) => g.rotateX(-tilt).rotateY(-aim).translate(x, y, z);
  p.add(turned(bowl(r)), '#e4e2d8');
  const top = r * 0.78;
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.4, from = v(Math.cos(a) * r * 0.72, r * 0.16, Math.sin(a) * r * 0.72), way = v(0, top, 0).sub(from), g = new THREE.CylinderGeometry(0.05, 0.05, way.length(), 5).translate(0, way.length() / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), way.clone().normalize())).translate(from.x, from.y, from.z); p.add(turned(g), '#cfcfc9'); }
  p.add(turned(new THREE.CylinderGeometry(r * 0.09, r * 0.06, r * 0.16, 12).translate(0, top, 0)), '#d8d8d2');
}

function draw(q: Prop, p: Pieces, ground: Site['ground']) {
  if (q.kind === 'aerials' || q.kind === 'palms' || q.kind === 'paifang') return;
  if (q.kind === 'arch') {
    const base = Math.max(...q.p.map((a) => ground(...a))), end = q.p.length - 1;
    q.p.forEach(([x, z], i) => {
      const y = ground(x, z), h = base - y + q.h, w = i === end ? 2.5 : 1.15;
      p.box(q.c, w, h + (i === end ? 1.9 : 0.35) + 0.4, w, x, y - 0.4, z); p.box('#e3dcc8', w + 0.35, 0.22, w + 0.35, x, y + h + (i === end ? 1.9 : 0.35), z);
      if (i === end) { for (const s of [-1, 1]) for (const t of [-1, 1]) p.box(q.c, 0.4, 1.3, 0.4, x + s * 0.85, y + h + 2.1, z + t * 0.85); p.taper('#b9826f', [2.7, 2.7], [0.3, 0.3], 1.5, x, y + h + 3.4, z); }
      else p.taper('#c79a86', [1.2, 1.2], [0.2, 0.2], 0.8, x, y + h + 0.57, z);
    });
    for (let i = 1; i <= end; i++) { const a = q.p[i - 1], b = q.p[i]; p.beam(q.c, 0.7, 0.75, a, b, base + q.h - 0.8, base + q.h - 0.8); p.beam('#e3dcc8', 0.9, 0.16, a, b, base + q.h - 0.05, base + q.h - 0.05); }
    return;
  }
  const [x, z] = q.at, y = ground(x, z), box = (c: string, w: number, h: number, d: number, dx: number, dy: number, dz: number, turn = 0) => p.add(new THREE.BoxGeometry(w, h, d).translate(dx, dy + h / 2, dz).rotateY(turn).translate(x, y, z), c);
  if (q.kind === 'water') {
    // Four leaning legs with rings of beams, and the tank on top.
    const top = q.h - 4.6, leg = (s: number, t: number, h: number) => { const k = 2.4 - (0.9 * h) / top; return v(x + s * k, y + h, z + t * k); }, corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [s, t] of corner) p.limb(WHITE, leg(s, t, -0.4), leg(s, t, top), 0.42, 0.34);
    for (const h of [3.6, 7.4, 11]) if (h < top) corner.forEach(([s, t], i) => { const [a, b] = corner[(i + 1) % 4]; p.limb('#dcdcd6', leg(s, t, h), leg(a, b, h), 0.24, 0.24); });
    p.add(new THREE.CylinderGeometry(2.7, 2.1, 0.9, 20).translate(x, y + top + 0.35, z), '#d2d2cb');
    p.add(new THREE.CylinderGeometry(2.45, 2.45, 3.4, 20).translate(x, y + top + 2.4, z), WHITE);
    p.add(new THREE.CylinderGeometry(0.4, 2.6, 0.5, 20).translate(x, y + top + 4.35, z), '#8f8f89');
    for (const s of [-0.25, 0.25]) p.limb('#b9bcbb', v(x + 2.2 + s * 0.2, y, z + s), v(x + 2.2, y + top + 3, z + s), 0.035, 0.035);
  } else if (q.kind === 'dish') {
    const h = q.base?.[2] ?? 0;
    if (q.base) { box('#d6d4ca', q.base[0], h + 0.5, q.base[1], 0, -0.5, 0, q.turn); box('#f0f0ec', q.base[0] + 1.6, 0.35, q.base[1] + 1.6, 0, h, 0, q.turn); }
    p.add(new THREE.CylinderGeometry(q.r * 0.13, q.r * 0.26, q.y - h - 0.6, 14).translate(x, y + h + (q.y - h - 0.6) / 2, z), WHITE);
    p.add(new THREE.BoxGeometry(q.r * 0.42, q.r * 0.5, q.r * 0.42).rotateY(-q.aim).translate(x, y + q.y - q.r * 0.2, z), '#dfe0da');
    dish(p, x, y + q.y, z, q.r, q.aim, q.tilt);
  } else if (q.kind === 'radome') {
    const [w, d, h] = q.base;
    box('#cdbf9f', w, h + 0.5, d, 0, -0.5, 0, q.turn); box('#e6e2d4', w + 0.5, 0.25, d + 0.5, 0, h, 0, q.turn);
    const g = new THREE.IcosahedronGeometry(q.r, 2); g.computeVertexNormals();
    p.add(g.translate(x, y + h + q.r * 0.82, z), '#eef0ee');
    p.add(new THREE.CylinderGeometry(q.r * 0.6, q.r * 0.62, 0.7, 24).translate(x, y + h + 0.4, z), '#c9ccca');
  } else if (q.kind === 'lookout') {
    const { r, h } = q, floors = 4, step = h / floors;
    p.add(new THREE.CylinderGeometry(r * 0.42, r * 0.42, h, 12).translate(x, y + h / 2, z), '#dfe1de');
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; p.add(new THREE.BoxGeometry(0.42, h + 0.4, 0.42).rotateY(-a).translate(x + Math.cos(a) * r, y + h / 2 - 0.2, z + Math.sin(a) * r), WHITE); }
    for (let i = 1; i <= floors; i++) p.add(new THREE.CylinderGeometry(r + 0.35, r + 0.35, 0.34, 8).rotateY(Math.PI / 8).translate(x, y + i * step, z), '#f1f1ed');
    // The stairs climb around the outside.
    for (let i = 0; i < floors; i++) { const a = 0.5 + i * 1.5, at = (t: number, up: number) => v(x + Math.cos(a + t) * (r + 0.7), y + (i + up) * step, z + Math.sin(a + t) * (r + 0.7)); p.limb('#c9b23c', at(0, 0.05), at(1.25, 1), 0.14, 0.14); p.limb('#d8d8d2', at(0, 0.38), at(1.25, 1.33), 0.05, 0.05); }
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, b = a + Math.PI / 4, at = (t: number, up: number) => v(x + Math.cos(t) * r, y + h + up, z + Math.sin(t) * r); for (const up of [0.6, 1.1]) p.limb('#dcdcd6', at(a, up), at(b, up), 0.045, 0.045); p.limb('#dcdcd6', at(a, 0), at(a, 1.1), 0.05, 0.05); }
    p.add(new THREE.CylinderGeometry(0.4, 0.75, 2, 12).translate(x, y + h + 1, z), WHITE);
    dish(p, x, y + h + 2.2, z, r * 0.85, -0.5, 0.35);
  } else if (q.kind === 'mast') {
    // Red and white sections of steel lattice, held by wires.
    const part = 3.6, n = Math.round(q.h / part), at = (i: number, k: number) => { const s = 0.75 - (0.3 * k) / n; return v(x + (i % 4 === 0 || i % 4 === 3 ? -s : s), y + k * part, z + (i % 4 < 2 ? -s : s)); };
    for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) {
      const c = k % 2 ? '#f0efea' : '#c8382f';
      p.limb(c, at(i, k), at(i, k + 1), 0.075, 0.075); p.limb(c, at(i, k), at(i + 1, k + 0.5), 0.04, 0.04); p.limb(c, at(i + 1, k + 0.5), at(i, k + 1), 0.04, 0.04); p.limb(c, at(i, k + 1), at(i + 1, k + 1), 0.045, 0.045);
    }
    for (let i = 0; i < 3; i++) { const a = 0.4 + (i * Math.PI * 2) / 3, gx = x + Math.cos(a) * 15, gz = z + Math.sin(a) * 15; for (const k of [0.45, 0.9]) p.limb('#8f9492', v(gx, ground(gx, gz), gz), v(x, y + q.h * k, z), 0.018, 0.018); }
  } else if (q.kind === 'gauge') {
    for (const [s, t] of [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]]) box('#e6e6e0', 0.07, 1.2, 0.07, s, 0, t);
    box('#f3f3ef', 0.85, 0.72, 0.75, 0, 1.2, 0); box('#d9d9d2', 1.05, 0.09, 0.95, 0, 1.92, 0);
  } else if (q.kind === 'box') box(q.c, q.s[0], q.s[1] + 0.3, q.s[2], 0, -0.3, 0, q.turn);
  else if (q.kind === 'hut') {
    const [w, h, d] = q.s; box(q.c, w, h + 0.4, d, 0, -0.4, 0, q.turn); box('#33464b', w + 0.04, 0.95, d * 0.8, 0, h * 0.4, 0, q.turn); box('#33464b', w * 0.8, 0.95, d + 0.04, 0, h * 0.4, 0, q.turn);
    const g = new THREE.BoxGeometry(w + 1, 0.8, d + 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) { a.setX(i, a.getX(i) * 0.55); a.setZ(i, a.getZ(i) * 0.12); } g.computeVertexNormals();
    p.add(g.translate(0, h + 0.4, 0).rotateY(q.turn ?? 0).translate(x, y, z), q.roof); box(q.roof, w + 1.1, 0.1, d + 1.1, 0, h - 0.04, 0, q.turn);
  } else if (q.kind === 'signal') {
    const [dx, dz] = q.dir, l = Math.hypot(dx, dz), ex = x + (dx / l) * q.reach, ez = z + (dz / l) * q.reach, turn = Math.atan2(dx, dz), top = q.reach ? 5.9 : 3.4;
    p.limb('#9aa1a0', v(x, y - 0.2, z), v(x, y + top + 0.4, z), 0.1, 0.08);
    for (let i = 0; i < 6; i++) p.add(new THREE.CylinderGeometry(0.115, 0.115, 0.3, 10).translate(x, y + 0.35 + i * 0.3, z), i % 2 ? '#26282a' : '#e2b13a');
    if (q.reach) p.limb('#9aa1a0', v(x, y + top - 0.5, z), v(ex, y + top, ez), 0.07, 0.055);
    const lamp = (s: number, c: string) => p.add(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 14).rotateX(Math.PI / 2).translate(s, 0, 0).rotateY(turn + Math.PI / 2).translate(ex, y + top - 0.28, ez), c), n = q.reach ? [-0.36, 0, 0.36] : [0];
    p.add(new THREE.BoxGeometry(n.length * 0.38, 0.4, 0.26).rotateY(turn + Math.PI / 2).translate(ex, y + top - 0.28, ez), '#1f2324');
    n.forEach((s, i) => lamp(s, n.length > 1 ? ['#6b2a24', '#7a5a22', '#4fd08a'][i] : '#f0a92e'));
  } else if (q.kind === 'mirror') {
    const turn = Math.atan2(q.dir[0], q.dir[1]);
    for (let i = 0; i < 6; i++) p.add(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8).translate(x, y + 0.18 + i * 0.36, z), i % 2 ? '#26282a' : '#e2a83a');
    for (const [c, r, out] of [['#d9582b', 0.46, 0], ['#b9cbd3', 0.4, 0.03]] as const) p.add(new THREE.CylinderGeometry(r, r, 0.06, 22).rotateX(Math.PI / 2).translate(0, 2.5, out + 0.06).rotateY(turn).translate(x, y, z), c);
  }
}

/** A royal palm: a grey trunk, a smooth green neck and long bent leaves. */
function palm(h: number) {
  const p = new Pieces();
  p.add(new THREE.CylinderGeometry(0.17, 0.27, h, 9).translate(0, h / 2, 0), '#a7a196'); p.add(new THREE.CylinderGeometry(0.1, 0.18, 1.5, 9).translate(0, h + 0.7, 0), '#7f9f57');
  for (let i = 0; i < 13; i++) {
    const turn = i * 2.4, rise = 0.95 - (i % 4) * 0.33, pos: number[] = [], at = (t: number, s: number): number[] => { const out = 0.1 + t * 2.7 * (0.85 + rise * 0.1), w = 0.5 * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * s; return [out, h + 1.4 + rise * 1.5 * t - 2.1 * t * t - Math.abs(s) * 0.16, w]; };
    for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const [a, b, c, d] = [at(k / 4, 0), at((k + 1) / 4, 0), at((k + 1) / 4, s), at(k / 4, s)]; for (const q of [a, b, c, a, c, d]) pos.push(...q); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // Leaves are lit from above on both sides.
    const n = g.attributes.normal; for (let k = 0; k < n.count; k++) if (n.getY(k) < 0) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
    p.add(g.rotateY(turn), ['#587f3d', '#6b9148', '#4d7337'][i % 3]);
  }
  return p.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
}

/** A roof of round tiles from x0 to x1 with its lowest edge at y: it sags in the middle and its corners sweep up. */
function tiled(p: Pieces, x0: number, x1: number, y: number, h: number, d: number) {
  const n = Math.max(8, Math.round((x1 - x0) / 0.26)), mid = (x0 + x1) / 2, half = (x1 - x0) / 2, lift = (t: number) => 0.5 * Math.abs(t) ** 3;
  const eave = (t: number, s: number) => [mid + half * t, y + lift(t), s * d / 2], hip = (t: number, s: number) => [mid + half * t * 0.94, y + h * 0.42 + lift(t) * 0.7, s * d * 0.23], ridge = (t: number) => [mid + half * t * 0.86, y + h + lift(t) * 0.6, 0];
  const face = (c: string, ...q: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([q[0], q[1], q[2], q[0], q[2], q[3]].flat(), 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(12, 2)); p.add(g, c); };
  for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n, [l, r] = s > 0 ? [a, b] : [b, a], c = i % 2 ? '#a8432a' : '#cf6238';
    face(c, eave(l, s), eave(r, s), hip(r, s), hip(l, s)); face(c, hip(l, s), hip(r, s), ridge(r), ridge(l));
    face('#8a3a26', eave(r, -s), eave(l, -s), eave(l, 0), eave(r, 0)); face('#7c2f22', eave(l, 0), eave(r, 0), eave(r, s), eave(l, s));
    const low = (t: number) => { const [u, v, w] = eave(t, s); return [u, v - 0.13, w]; }; face('#d9a24a', low(l), low(r), eave(r, s), eave(l, s));
  }
  for (const t of [-1, 1]) {
    const [u, w] = ridge(t), end = t * 0.75, side = [eave(t, 1), ridge(t), eave(t, -1)]; face('#8a3a26', ...(t > 0 ? [side[0], side[2], side[1], side[1]] : [side[2], side[0], side[1], side[1]]));
    p.limb('#b04a2c', v(u - t * 0.5, w + 0.08, 0), v(u + end * 0.5, w + 0.36, 0), 0.13, 0.09); p.limb('#d8703f', v(u + end * 0.5, w + 0.36, 0), v(u + end * 0.8, w + 0.95, 0), 0.09, 0.03);
    for (const s of [1, -1]) { const [a, b, c] = eave(t, s), [e, f, g] = ridge(t); p.limb('#b04a2c', v(e, f, g), v(a, b + 0.08, c), 0.09, 0.09); p.limb('#d8703f', v(a, b + 0.08, c), v(a + t * 0.32, b + 0.5, c + s * 0.12), 0.09, 0.03); }
  }
  p.limb('#b04a2c', v(ridge(-1)[0], y + h + 0.12, 0), v(ridge(1)[0], y + h + 0.12, 0), 0.13, 0.13);
}

/** The painted gate itself, w between its pillars, looking to +z. */
function paifang(w: number, h: number) {
  const p = new Pieces(), side = w / 2, red = '#c24a47', gay = ['#2f8f86', '#e2b93a', '#c9403a', '#3f6fa9', '#e58a3a'];
  for (const s of [-1, 1]) {
    p.box('#a8a49a', 1.05, 0.9, 1.05, s * side, -0.4, 0); p.add(new THREE.CylinderGeometry(0.34, 0.38, h - 0.4, 16).translate(s * side, 0.45 + (h - 0.4) / 2, 0), red);
    p.box('#d8a63f', 0.86, 0.16, 0.86, s * side, h - 0.18, 0); p.box('#3f6fa9', 0.4, 1.3, 0.5, s * side, h, 0);
    // Between the lower beam and the big roof.
    p.box(red, 0.34, 2, 0.4, s * w * 0.25, h + 0.6, 0); p.box('#d8a63f', 0.44, 0.14, 0.5, s * w * 0.25, h + 1.1, 0);
  }
  p.box('#58a7a3', w + 1.9, 0.62, 0.42, 0, h, 0); p.box('#e2b93a', w + 1.95, 0.07, 0.46, 0, h + 0.6, 0); p.box('#e2b93a', w + 1.95, 0.07, 0.46, 0, h - 0.05, 0);
  p.box('#c4e6dc', w * 0.44, 0.5, 0.45, 0, h + 0.06, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.box(gay[(i * 2 + 3) % 5], 0.62, 0.42, 0.46, s * (w * 0.29 + i * 0.75), h + 0.1, 0);
  p.box('#e9e4d6', w * 0.46, 0.56, 0.3, 0, h + 0.74, 0); p.box('#2f8f86', w * 0.5, 0.4, 0.44, 0, h + 1.4, 0); p.box('#e2b93a', w * 0.5, 0.06, 0.48, 0, h + 1.8, 0);
  for (let i = 0; i < 9; i++) p.box(gay[i % 5], w * 0.04, 0.28, 0.48, (i - 4) * w * 0.054, h + 1.46, 0);
  // Brackets under the roofs.
  for (let i = 0; i < 9; i++) p.taper(gay[(i + 2) % 5], [0.2, 0.4], [0.34, 1.3], 0.42, (i - 4) * w * 0.066, h + 1.88, 0);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.taper(gay[(i + 1) % 5], [0.2, 0.4], [0.32, 1.1], 0.4, s * (w * 0.33 + i * 0.6), h + 0.68, 0);
  tiled(p, -w * 0.36, w * 0.36, h + 2.3, 1.05, 2.5); for (const s of [-1, 1]) tiled(p, s * w * 0.47 - 1.35, s * w * 0.47 + 1.35, h + 1.1, 0.75, 2.1);
  // Two dragons and a lotus on the ridge.
  const top = h + 3.5;
  for (const s of [-1, 1]) { p.limb('#2f8f86', v(s * w * 0.24, top, 0), v(s * w * 0.18, top + 0.55, 0), 0.1, 0.12); p.limb('#e2b93a', v(s * w * 0.18, top + 0.55, 0), v(s * w * 0.12, top + 0.15, 0), 0.12, 0.1); p.limb('#2f8f86', v(s * w * 0.12, top + 0.15, 0), v(s * w * 0.075, top + 0.6, 0), 0.11, 0.13); p.limb('#c9403a', v(s * w * 0.18, top + 0.6, 0), v(s * w * 0.2, top + 0.95, 0), 0.06, 0.02); }
  p.add(new THREE.SphereGeometry(0.24, 12, 9).scale(1.3, 1, 1).translate(0, top + 0.25, 0), '#e8688c'); p.add(new THREE.ConeGeometry(0.13, 0.4, 10).translate(0, top + 0.6, 0), '#f0a0b4');
  return p;
}

export function buildOutskirts({ props, bushes }: { props: Prop[]; bushes: [number, Point[]][] }, { scene, ground, small }: Site, solid: Pieces) {
  for (const q of props) draw(q, solid, ground);
  const o = new THREE.Object3D(), many = (geo: THREE.BufferGeometry, mat: THREE.Material, at: { x: number; y: number; z: number; turn: number; s: Point; c?: string }[]) => {
    const m = new THREE.InstancedMesh(geo, mat, at.length);
    at.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.y = q.turn; o.scale.set(q.s[0], q.s[1], q.s[0]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (q.c) m.setColorAt(i, new THREE.Color(q.c)); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
  };
  // Small aerials: a post with two crossed arms.
  const fields = props.flatMap((q) => (q.kind === 'aerials' ? aerials(q).map(([x, z]) => ({ x, y: ground(x, z), z, turn: q.turn, s: [1, 1] as Point })) : []));
  if (fields.length) {
    const metal = new THREE.MeshStandardMaterial({ color: '#c3c7c8', roughness: 0.6 });
    many(new THREE.BoxGeometry(0.09, 2, 0.09).translate(0, 1, 0), metal, fields);
    for (const [w, d] of [[2.6, 0.07], [0.07, 2.6]]) many(new THREE.BoxGeometry(w, 0.07, d).translate(0, 1.95, 0), metal, fields);
  }
  for (const q of props) if (q.kind === 'palms') {
    const { geometry, material } = palm(q.h), m = new THREE.InstancedMesh(geometry, material, q.p.length);
    q.p.forEach(([x, z], i) => { o.position.set(x, ground(x, z) - 0.1, z); o.rotation.y = i * 1.7; o.scale.setScalar(0.88 + ((i * 7) % 5) * 0.06); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
  }
  for (const q of props) if (q.kind === 'paifang') {
    const [[ax, az], [bx, bz]] = q.p, x = (ax + bx) / 2, z = (az + bz) / 2, y = ground(x, z), turn = Math.atan2(-(bz - az), bx - ax), m = paifang(Math.hypot(bx - ax, bz - az), q.h).mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    m.position.set(x, y, z); m.rotation.y = turn; scene.add(m);
    const at = (d: number): Point => [x + Math.sin(turn) * d, z + Math.cos(turn) * d];
    scene.add(names([{ text: q.text[0], at: at(0.17), face: 'S', turn, y: q.h + 1.02, h: 0.48, c: '#26282a', base: y }, { text: q.text[1], at: at(0.24), face: 'S', turn, y: q.h + 0.32, h: 0.52, c: '#b0141d', base: y }], !!small));
  }
  const wild = new THREE.IcosahedronGeometry(1, 1), p = wild.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 5) * Math.cos(p.getY(i) * 6 + p.getX(i) * 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  wild.computeVertexNormals();
  let seed = 7; const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  many(wild, new THREE.MeshStandardMaterial({ roughness: 0.95 }), bushes.flatMap(([size, line]) => alongLine(line, size * (small ? 1.5 : 1.15)).flatMap(([x, z]) => {
    // Weeds along a kerb come in tufts of every size, with bare grass between them.
    if (size < 1 && dice() < 0.45) return [];
    const s = size * (size < 1 ? 0.45 + dice() * 0.95 : 0.75 + dice() * 0.5), u = x + (dice() - 0.5) * size * 0.5, w = z + (dice() - 0.5) * size * 0.5;
    return [{ x: u, y: ground(u, w) + s * 0.2, z: w, turn: dice() * 6, s: [s, s * (0.55 + dice() * 0.35)] as Point, c: ['#5f7f3f', '#6d8f48', '#557538', '#7c9a52', '#4d6b35'][Math.floor(dice() * 5)] }];
  })));
}
