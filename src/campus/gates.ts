import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* The campus gates: guard booth, traffic island, lifting barriers and the markings on the road.
   Shapes come from data/ncu/gates.json, in metres in the campus frame (x east, z south). */
export type Point = [number, number];
export interface Arm { at: Point; to: Point }
export interface Booth { x: number; z: number; w: number; d: number; h: number; wall: string; roof: string; flare?: boolean; sign?: boolean; notice?: boolean }
type Ink = { c?: keyof typeof INK; w?: number };
type Mark = Ink & ({ line: Point[] } | { hatch: Point[] } | { arrow: Point; dir: Point } | { text: string; at: Point; dir: Point });
export interface Gate {
  /** Which side the camera looks from when the place is picked. */
  from?: Point;
  name: string; aliases: string[]; note: string; x: number; z: number; stand: Point; dist: number;
  apron: Point[]; islands: Point[][]; booth?: Booth; arms: Arm[]; poles: Point[]; bollards: Point[]; shrubs: [number, number, number][]; paint: Mark[];
  house?: { name: string; p: Point[]; awning: Point[] };
  bar?: 'white'; cones?: Point[]; blocks?: Point[]; globes?: Point[]; rails?: Point[][]; kerbs?: Point[][]; hedges?: Point[][];
  /** Two stone gateposts and the rail between them that the sliding gate runs on. */
  pillars?: [Point, Point]; track?: [Point, Point];
  walls?: Point[][]; fences?: Point[][]; hoops?: Point[][]; paving?: Point[][]; mirror?: Point;
  hut?: { x: number; z: number; w: number; d: number };
  /** Thick branches: x, height above the ground, z of both ends, then the radius at both ends. */
  limbs?: number[][];
  /** x, z, width, height, height above the ground, colour; the face looks north. */
  /** Plain walls: height, colour, and how far apart their piers stand. */
  lowWalls?: { p: Point[]; h: number; c: string; piers?: number }[];
  /** Ways that stay open even where a wall is drawn close by. */
  pass?: Point[][];
  /** Orange reflector posts, a sluice valve, lamps with two globes. */
  posts?: Point[]; valve?: Point; twins?: Point[];
  /** Round boulders: x, z, radius. */
  boulders?: [number, number, number][];
  /** The name on a stone wall: middle, which way it faces, width, height above the ground. */
  plaques?: { text: string; sub: string; at: Point; dir: Point; w: number; y: number }[];
  boards?: [number, number, number, number, number, string][];
  /** x, z, 1 for a pine, size. Planted by scene.js, like the groves. */
  trees?: [number, number, 0 | 1, number][]; groves?: { p: Point[]; pine: number }[];
}
export interface Site { scene: THREE.Scene; ground: (x: number, z: number) => number; house: (name: string) => { y0: number; top: number } | undefined; calm: boolean; small: boolean }

const INK = { white: '#ebe8de', orange: '#d9834a', yellow: '#dcae3c', red: '#b5483c', tan: '#bfa58d', green: '#a3bd98', steel: '#4b4e50', concrete: '#cdc8b8' };
const OPEN = 1.45, SPEED = 2.4, REACH = 7, KERB = 0.16, PIVOT = 0.95;

export function inRing([x, z]: Point, ring: Point[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c;
  }
  return c;
}

/** Points every `step` metres along a line, and its end. */
export function alongLine(line: Point[], step: number): Point[] {
  const out: Point[] = [];
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], l = Math.hypot(bx - ax, bz - az);
    for (; left < l; left += step) out.push([ax + ((bx - ax) * left) / l, az + ((bz - az) * left) / l]);
    left -= l;
  }
  return [...out, line[line.length - 1]];
}

/** The walls stand back from the edge of the roof. */
export function boothWalls({ x, z, w, d }: Booth): Point[] {
  const a = w / 2 - 0.6, b = d / 2 - 0.6;
  return [[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b]];
}

/** Lines a walker cannot cross. */
export function barriers({ rails = [], walls = [], lowWalls = [], fences = [], pillars, hut }: Gate): Point[][] {
  const box: Point[][] = [];
  if (hut) { const a = hut.w / 2, b = hut.d / 2, { x, z } = hut; box.push([[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b], [x - a, z - b]]); }
  return [...rails, ...walls, ...lowWalls.map((w) => w.p), ...fences, ...(pillars ?? []).map(([x, z]): Point[] => [[x - 0.4, z - 0.1], [x + 0.4, z + 0.1]]), ...box];
}

export function walkerNear({ at, to }: Arm, x: number, z: number): boolean {
  const dx = to[0] - at[0], dz = to[1] - at[1];
  const t = Math.min(1, Math.max(0, ((x - at[0]) * dx + (z - at[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(at[0] + dx * t - x, at[1] + dz * t - z) < REACH;
}

/** Angle of a barrier after dt seconds: up while somebody is near, down otherwise. */
export function nextLift(angle: number, near: boolean, dt: number, calm: boolean): number {
  const goal = near ? OPEN : 0;
  if (calm) return goal;
  return near ? Math.min(goal, angle + SPEED * dt) : Math.max(goal, angle - SPEED * dt);
}

const trace = (g: CanvasRenderingContext2D, p: Point[], close = true) => {
  g.beginPath();
  p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
  if (close) g.closePath();
};

/** Asphalt under a gate, painted into the ground picture. The kerb goes down before the roads, so it does not cut across them. */
export function paintApron(g: CanvasRenderingContext2D, { apron, paving = [] }: Gate, part: 'kerb' | 'asphalt') {
  if (part === 'asphalt') for (const p of paving) { trace(g, p); g.fillStyle = '#b5ada0'; g.fill(); }
  trace(g, apron);
  if (part === 'kerb') { g.strokeStyle = '#cfcabd'; g.lineWidth = 1.6; g.stroke(); } else { g.fillStyle = '#7a7b79'; g.fill(); }
}

function drawMark(g: CanvasRenderingContext2D, m: Mark) {
  g.strokeStyle = g.fillStyle = INK[m.c ?? 'white'];
  g.lineWidth = m.w ?? 0.2;
  if ('line' in m) { trace(g, m.line, false); g.stroke(); return; }
  if ('hatch' in m) {
    trace(g, m.hatch); g.stroke();
    g.save(); g.clip(); g.lineWidth = 0.32;
    const [x, z] = m.hatch[0];
    for (let i = -14; i < 15; i++) { g.beginPath(); g.moveTo(x + i * 0.85 - 12, z - 12); g.lineTo(x + i * 0.85 + 12, z + 12); g.stroke(); }
    g.restore();
    return;
  }
  const [x, z] = 'arrow' in m ? m.arrow : m.at;
  g.save(); g.translate(x, z); g.rotate(Math.atan2(m.dir[0], -m.dir[1]));
  if ('arrow' in m) {
    g.fillRect(-0.09, -0.6, 0.18, 2.6);
    trace(g, [[0, -2], [0.42, -0.5], [-0.42, -0.5]]); g.fill();
  } else {
    g.scale(0.011, 0.02); g.font = '600 100px "PingFang TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m.text, 0, 0);
  }
  g.restore();
}

/** Lane markings need more detail than the ground picture has, so they lie on it as a sheet of their own. */
export function markings(gate: Pick<Gate, 'apron' | 'paint'>, { ground, small }: Site) {
  const xs = gate.apron.map((p) => p[0]), zs = gate.apron.map((p) => p[1]);
  const x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, d = Math.max(...zs) - z0, s = small ? 24 : 40;
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(d * s);
  const g = c.getContext('2d')!;
  g.scale(s, s); g.translate(-x0, -z0); g.lineJoin = 'round';
  gate.paint.forEach((m) => drawMark(g, m));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(w, d, Math.ceil(w), Math.ceil(d)).rotateX(-Math.PI / 2).translate(x0 + w / 2, 0, z0 + d / 2);
  drape(geo, (x, z) => ground(x, z) + 0.04);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  mesh.receiveShadow = true;
  return mesh;
}

function drape(geo: THREE.BufferGeometry, height: (x: number, z: number) => number) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + height(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  return geo;
}

/** Collects coloured pieces and joins them into one mesh. */
export class Pieces {
  private list: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, color: string) {
    const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    g.deleteAttribute('uv');
    this.list.push(g);
  }
  /** A beam from one point to another; ya and yb are the heights of its underside. */
  beam(color: string, w: number, h: number, [ax, az]: Point, [bx, bz]: Point, ya: number, yb: number) {
    const l = Math.hypot(bx - ax, bz - az), g = new THREE.BoxGeometry(w, h, Math.hypot(l, yb - ya) + 0.02).rotateX(-Math.atan2(yb - ya, l)).rotateY(Math.atan2(bx - ax, bz - az));
    this.add(g.translate((ax + bx) / 2, (ya + yb) / 2 + h / 2, (az + bz) / 2), color);
  }
  /** A block whose top and bottom differ in size. */
  taper(color: string, [w0, d0]: Point, [w1, d1]: Point, h: number, x: number, y: number, z: number) {
    const g = new THREE.BoxGeometry(1, h, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const up = p.getY(i) > 0; p.setX(i, p.getX(i) * (up ? w1 : w0)); p.setZ(i, p.getZ(i) * (up ? d1 : d0)); }
    g.computeVertexNormals();
    this.add(g.translate(x, y + h / 2, z), color);
  }
  /** A round branch between two points. */
  limb(color: string, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) {
    const v = b.clone().sub(a), g = new THREE.CylinderGeometry(rb, ra, v.length(), 9).translate(0, v.length() / 2, 0);
    this.add(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate(a.x, a.y, a.z), color);
  }
  /** An upturned U of steel tube, w wide along `turn`. */
  hoop(color: string, w: number, h: number, x: number, y: number, z: number, turn: number) {
    const r = w / 2;
    for (const s of [-r, r]) this.add(new THREE.CylinderGeometry(0.035, 0.035, h - r, 7).translate(s, (h - r) / 2, 0).rotateY(turn).translate(x, y, z), color);
    this.add(new THREE.TorusGeometry(r, 0.035, 7, 14, Math.PI).translate(0, h - r, 0).rotateY(turn).translate(x, y, z), color);
  }
  box(color: string, w: number, h: number, d: number, x: number, y: number, z: number) { this.add(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color); }
  get some() { return this.list.length > 0; }
  mesh(material: THREE.Material) {
    const m = new THREE.Mesh(mergeGeometries(this.list), material);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

const shrink = (ring: Point[], by: number): Point[] => {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  return ring.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((cx - x) / l) * by, z + ((cz - z) / l) * by]; });
};

/** A slab with this outline, standing on y = 0. */
export function slab(ring: Point[], h: number, hole?: Point[]) {
  const path = <T extends THREE.Path>(t: T, r: Point[]) => { r.forEach(([x, z], i) => (i ? t.lineTo(x, -z) : t.moveTo(x, -z))); return t; };
  const s = path(new THREE.Shape(), ring);
  if (hole) s.holes.push(path(new THREE.Path(), hole));
  return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2);
}

function booth(b: Booth, y: number, solid: Pieces, glass: Pieces, lights: Pieces) {
  const w = b.w - 1.2, d = b.d - 1.2, eaves = b.h - (b.flare ? 0.62 : 0.75);
  solid.box(b.wall, w, eaves + 1, d, b.x, y - 1, b.z);
  if (b.flare) {
    const rim = '#e6dfcd', top = y + eaves;
    solid.box(rim, w + 0.7, 0.12, d + 0.7, b.x, top, b.z);
    solid.taper(rim, [w + 0.35, d + 0.35], [b.w - 0.1, b.d - 0.1], 0.3, b.x, top + 0.12, b.z);
    solid.box(rim, b.w, 0.18, b.d, b.x, top + 0.42, b.z);
    solid.box(b.roof, b.w - 0.3, 0.05, b.d - 0.3, b.x, top + 0.59, b.z);
    solid.box('#3c4043', 1.6, 0.05, 3.9, b.x, top + 0.62, b.z);
    solid.box('#e4e4de', 0.75, 0.5, 0.95, b.x - 0.4, top + 0.62, b.z - 1.2);
    for (const s of [-1, 1]) for (const t of [-1, 1]) solid.box('#cbab98', 0.36, eaves, 0.36, b.x + s * (w / 2 - 0.14), y, b.z + t * (d / 2 - 0.14));
    solid.box('#a9705d', w + 0.1, 0.24, d + 0.1, b.x, y + 0.98, b.z);
  } else {
    solid.box(b.wall, b.w - 0.6, 0.22, b.d - 0.6, b.x, y + eaves, b.z);
    solid.box(b.roof, b.w, 0.3, b.d, b.x, y + eaves + 0.22, b.z);
    solid.box(b.roof, b.w - 0.9, 0.23, b.d - 0.9, b.x, y + eaves + 0.52, b.z);
    solid.box('#c9cac6', 1, 0.55, 0.7, b.x + w * 0.2, y + b.h, b.z);
  }
  for (const s of [-1, 1]) {
    const front = !!b.sign && s < 0, z = b.z + (s * d) / 2, back = !!b.notice && s > 0, low = front ? 0.25 : back ? 0.95 : 1.22, high = front ? eaves - 0.73 : back ? eaves - 1.4 : b.flare ? eaves - 0.83 : 2.25, side = b.flare ? eaves - 2.05 : 1.25, from = b.flare ? low : 1;
    glass.box('#1d2a30', w * 0.74, high - from, b.flare ? 0.14 : 0.06, b.x, y + from, z);
    glass.box('#1d2a30', b.flare ? 0.14 : 0.06, side, d * 0.74, b.x + (s * w) / 2, y + (b.flare ? 1.22 : 1), b.z);
    for (const t of [-0.37, 0, 0.37]) {
      solid.box('#dcdad2', 0.07, high - from, b.flare ? 0.2 : 0.12, b.x + t * w, y + from, z);
      solid.box('#dcdad2', b.flare ? 0.2 : 0.12, side, 0.07, b.x + (s * w) / 2, y + (b.flare ? 1.22 : 1), b.z + t * d);
    }
    solid.box('#dcdad2', w * 0.78, 0.08, b.flare ? 0.24 : 0.16, b.x, y + from - 0.06, z);
    solid.box('#dcdad2', b.flare ? 0.24 : 0.16, 0.08, d * 0.78, b.x + (s * w) / 2, y + (b.flare ? 1.16 : 0.94), b.z);
    if (front) {
      solid.box('#dcdad2', w * 0.78, 0.1, 0.22, b.x, y + high - 0.53, z);
      solid.box('#5d2a22', w * 0.84, 0.6, 0.2, b.x, y + eaves - 0.64, z - 0.08);
      [['#e2b93a', 0.1], ['#dd7a35', 0.2], ['#c8402f', 0.18]].reduce((h, [c, t]) => { lights.box(c as string, w * 0.82, t as number, 0.06, b.x, y + h, z - 0.19); return h + (t as number) + 0.02; }, eaves - 0.6);
    }
    if (back) {
      solid.box('#3d4596', w * 0.9, 1.2, 0.12, b.x, y + eaves - 1.3, z + 0.1);
      for (const [c, l, t, up] of [['#ecc94b', 0.5, 0.15, 0.94], ['#e8e6f2', 0.74, 0.08, 0.72], ['#e8e6f2', 0.66, 0.08, 0.52], ['#e8e6f2', 0.78, 0.08, 0.32], ['#7fb4dd', 0.5, 0.06, 0.12]] as const) solid.box(c, w * l, t, 0.02, b.x, y + eaves - 1.3 + up, z + 0.17);
      for (const s2 of [-0.35, 0.1]) { solid.add(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 9).translate(b.x + s2, y + 0.42, z + 0.75), '#e2843a'); solid.add(new THREE.CylinderGeometry(0.053, 0.053, 0.12, 9).translate(b.x + s2, y + 0.62, z + 0.75), '#f0eee6'); }
      solid.add(new THREE.CylinderGeometry(0.025, 0.03, 2.2, 7).translate(b.x + 0.5, y + b.h + 1.1, b.z + 0.8), '#d8d8d2');
      for (const s2 of [-1, 1]) { solid.box('#33373a', 0.08, 0.3, 0.08, b.x + s2 * (b.w / 2 - 0.25), y + b.h - 0.05, b.z + b.d / 2 - 0.25); solid.box('#33373a', 0.2, 0.18, 0.42, b.x + s2 * (b.w / 2 - 0.2), y + b.h + 0.22, b.z + b.d / 2 - 0.15); }
    }
  }
}

/** A bar that points along +x and turns up around its near end. */
function bar(length: number, white: boolean) {
  const p = new Pieces(), n = Math.round(length / 0.55), step = length / n;
  if (white) {
    p.add(new THREE.BoxGeometry(length, 0.1, 0.05).translate(length / 2, 0, 0), '#f5f3ec');
    p.add(new THREE.BoxGeometry(0.55, 0.26, 0.03).translate(length * 0.55, 0, -0.045), '#f5f3ec');
    p.add(new THREE.BoxGeometry(0.5, 0.16, 0.09).translate(-0.2, 0, 0), '#4a4d4f');
    return p;
  }
  for (let i = 0; i < n; i++) p.add(new THREE.BoxGeometry(step, 0.11, 0.05).translate((i + 0.5) * step, 0, 0), i % 2 ? '#c8402f' : '#f3f1ea');
  p.add(new THREE.BoxGeometry(0.5, 0.16, 0.09).translate(-0.2, 0, 0), '#4a4d4f');
  return p;
}

/** A clipped hedge plant: a box with an uneven skin. */
export function hedge(x: number, y: number, z: number, turn: number, i: number) {
  const g = new THREE.BoxGeometry(1.75, 0.8, 0.85, 7, 4, 4), p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const a = p.getX(k), b = p.getY(k), c = p.getZ(k), n = 1 + 0.07 * Math.sin(a * 9 + i * 2.1) * Math.sin(b * 11 + i) * Math.sin(c * 10 + a * 3) - 0.09 * (Math.abs(a) > 0.8 && b > 0.3 ? 1 : 0);
    p.setXYZ(k, a * n, b * n, c * n);
  }
  g.computeVertexNormals();
  return g.rotateY(turn).translate(x, y + 0.38, z);
}

/** Things along a gate's road: kerbs, a railing on its low wall, hedges, cones, lamps and signs. */
function roadside(gate: Gate, ground: Site['ground'], solid: Pieces, lights: Pieces) {
  const pairs = (line: Point[], step: number, f: (a: Point, b: Point, i: number) => void) => { const p = alongLine(line, step); for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > 0.05) f(p[i - 1], p[i], i); };
  const g = (p: Point) => ground(...p);
  for (const k of gate.kerbs ?? []) pairs(k, 3, (a, b) => solid.beam('#b9b4a6', 0.22, 0.4, a, b, g(a) - 0.25, g(b) - 0.25));
  for (const r of gate.rails ?? []) {
    pairs(r, 1.3, (a, b) => {
      solid.beam('#a8a294', 0.3, 0.8, a, b, g(a) - 0.3, g(b) - 0.3);
      for (const h of [0.78, 1.08, 1.36]) solid.beam('#54443a', 0.05, 0.06, a, b, g(a) + h, g(b) + h);
    });
    for (const p of alongLine(r, 1.3)) { solid.box('#4a3b32', 0.12, 1.02, 0.12, p[0], g(p) + 0.5, p[1]); solid.box('#e6e2d6', 0.15, 0.15, 0.15, p[0], g(p) + 0.5, p[1]); }
  }
  (gate.hedges ?? []).forEach((h, j) => pairs(h, 2.45, (a, b, i) => solid.add(hedge(a[0], g(a), a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]), i + j * 7), i % 3 ? '#7b9a4b' : '#89a755')));
  for (const [x, z] of gate.cones ?? []) {
    const y = ground(x, z);
    solid.box('#3a3a38', 0.38, 0.04, 0.38, x, y + 0.03, z);
    for (const [c, r0, r1, h0, h1] of [['#d9482b', 0.16, 0.11, 0.07, 0.32], ['#f2f0e8', 0.11, 0.08, 0.32, 0.48], ['#d9482b', 0.08, 0.03, 0.48, 0.74]] as const) solid.add(new THREE.CylinderGeometry(r1, r0, h1 - h0, 12).translate(x, y + (h0 + h1) / 2, z), c);
  }
  for (const [x, z] of gate.blocks ?? []) {
    const y = ground(x, z) + 0.03;
    solid.taper('#e0a92c', [1.25, 0.48], [1.15, 0.2], 0.85, x, y, z);
    for (let i = -2; i < 3; i++) solid.taper('#f0c23c', [0.13, 0.54], [0.12, 0.26], 0.8, x + i * 0.24, y, z);
  }
  for (const [x, z, w, h, up, c] of gate.boards ?? []) solid.box(c, w, h, 0.05, x, ground(x, z) + up, z);
  for (const [x, z] of gate.globes ?? []) {
    const y = ground(x, z);
    solid.add(new THREE.CylinderGeometry(0.05, 0.08, 3.3, 10).translate(x, y + 1.65, z), '#d5d0c1');
    lights.add(new THREE.SphereGeometry(0.23, 16, 12).translate(x, y + 3.46, z), '#ffe3b0');
  }
  for (const [x, z] of gate.twins ?? []) {
    const y = ground(x, z);
    solid.add(new THREE.CylinderGeometry(0.05, 0.07, 4.1, 10).translate(x, y + 2.05, z), '#3b4043');
    solid.box('#3b4043', 0.95, 0.05, 0.05, x, y + 4, z);
    for (const s of [-0.45, 0.45]) { solid.box('#3b4043', 0.05, 0.16, 0.05, x + s, y + 4, z); lights.add(new THREE.SphereGeometry(0.24, 16, 12).translate(x + s, y + 4.38, z), '#f0d68c'); }
  }
}

/** Dark letters on a pale stone slab. */
function plaque({ text, sub, at: [x, z], dir: [dx, dz], w, y }: NonNullable<Gate['plaques']>[number], ground: Site['ground']) {
  const c = document.createElement('canvas'), h = w * 0.24; c.width = 1024; c.height = 246;
  const g = c.getContext('2d')!; g.fillStyle = '#a7aaaa'; g.fillRect(0, 0, 1024, 246); g.fillStyle = '#25282a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 118px "PingFang TC","Microsoft JhengHei",serif'; g.fillText(text, 512, 98); g.font = '600 46px Georgia,serif'; g.fillText(sub, 512, 196);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.75 }));
  m.position.set(x, ground(x, z) + y, z); m.rotation.y = Math.atan2(dx, dz); m.receiveShadow = true;
  return m;
}

/** The stone gateposts with the folded gate, the walls beside them, and what stands on the pavement outside. */
function gateway(gate: Gate, ground: Site['ground'], solid: Pieces) {
  const run = (line: Point[], step: number, f: (a: Point, b: Point, ya: number, yb: number, i: number) => void) => { const p = alongLine(line, step); for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > 0.05) f(p[i - 1], p[i], ground(...p[i - 1]), ground(...p[i]), i); };
  const courses = [0.42, 0.84, 1.26, 1.68, 2.1];
  for (const w of gate.walls ?? []) run(w, 4, (a, b, ya, yb) => {
    solid.beam('#98968f', 0.3, 2.75, a, b, ya - 0.4, yb - 0.4);
    solid.beam('#aeaca4', 0.4, 0.1, a, b, ya + 2.35, yb + 2.35);
    for (const h of courses) solid.beam('#7f7d76', 0.32, 0.035, a, b, ya + h, yb + h);
  });
  for (const { p, h, c, piers } of gate.lowWalls ?? []) {
    run(p, 3, (a, b, ya, yb) => {
      solid.beam(c, 0.22, h + 0.4, a, b, ya - 0.4, yb - 0.4);
      solid.beam('#96938b', 0.28, 0.09, a, b, ya + h, yb + h);
    });
    if (piers) for (const [x, z] of alongLine(p, piers)) solid.box('#8d8a83', 0.2, h + 0.35, 0.32, x, ground(x, z) - 0.35, z);
  }
  for (const [x, z] of gate.posts ?? []) {
    const y = ground(x, z), tube = (color: string, r: number, h: number, up: number) => solid.add(new THREE.CylinderGeometry(r, r, h, 10).translate(x, y + up + h / 2, z), color);
    tube('#d98a1e', 0.13, 0.05, 0); tube('#eda12b', 0.045, 0.75, 0.03);
    for (const up of [0.42, 0.56, 0.7]) tube('#f3f1ea', 0.048, 0.06, up);
  }
  for (const [x, z, r] of gate.boulders ?? []) solid.add(new THREE.SphereGeometry(r, 14, 10).scale(1, 0.8, 1).translate(x, ground(x, z) + r * 0.55, z), '#a9a69d');
  if (gate.valve) {
    const [x, z] = gate.valve, y = ground(x, z), green = '#7fa23c';
    solid.box('#54585a', 1.5, 0.03, 0.9, x, y + 0.005, z);
    for (const a of [-0.32, 0.32]) for (const b of [-0.2, 0.2]) solid.box(green, 0.05, 0.5, 0.05, x + a, y, z + b);
    for (const b of [-0.2, 0.2]) solid.box(green, 0.7, 0.05, 0.05, x, y + 0.48, z + b);
    solid.box(green, 0.12, 0.05, 0.45, x, y + 0.5, z);
    solid.add(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 8).translate(x, y + 0.48, z), '#4c5153');
    solid.add(new THREE.TorusGeometry(0.17, 0.022, 6, 18).rotateX(Math.PI / 2).translate(x, y + 0.72, z), green);
  }
  if (gate.pillars) {
    const [p, q] = gate.pillars, l = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, turn = Math.atan2(-dz, dx);
    for (const [[x, z], s] of [[p, 1], [q, -1]] as const) {
      const y = ground(x, z), a: Point = [x - dx * 0.52, z - dz * 0.52], b: Point = [x + dx * 0.52, z + dz * 0.52];
      solid.beam('#74757a', 0.95, 2.9, a, b, y - 0.4, y - 0.4);
      for (const h of courses) solid.beam('#57585c', 0.98, 0.04, a, b, y + h, y + h);
      solid.beam('#8b8c90', 1.05, 0.09, a, b, y + 2.5, y + 2.5);
      for (let i = 0; i < 4; i++) { const t = s * (0.78 + i * 0.2); solid.hoop('#c4c8ca', 0.62, 1.7, x + dx * t, y, z + dz * t, turn + Math.PI / 2); }
      for (const h of [0.35, 0.95]) solid.beam('#a9adaf', 0.5, 0.05, [x + dx * s * 0.72, z + dz * s * 0.72], [x + dx * s * 1.44, z + dz * s * 1.44], y + h, y + h);
    }
  }
  for (const f of gate.fences ?? []) {
    run(f, 2.2, (a, b, ya, yb, i) => { for (let k = 0; k < 5; k++) solid.beam((i + k) % 3 ? '#8d7a67' : '#97836f', 0.07, 0.24, a, b, ya + 0.2 + k * 0.33, yb + 0.2 + k * 0.33); });
    for (const p of alongLine(f, 2.2)) solid.box('#908d87', 0.17, 2.2, 0.17, p[0], ground(...p) - 0.3, p[1]);
  }
  for (const h of gate.hoops ?? []) for (const p of alongLine(h, 0.8)) solid.hoop('#cfd3d4', 0.95, 1.05, p[0], ground(...p), p[1], 0);
  if (gate.mirror) {
    const [x, z] = gate.mirror, y = ground(x, z);
    for (const s of [-0.22, 0.22]) for (let i = 0; i < 8; i++) solid.box(i % 2 ? '#e3b13a' : '#26282a', 0.1, 0.21, 0.1, x + s, y + i * 0.21, z);
    solid.box('#d9643a', 0.32, 0.62, 0.04, x, y + 1.2, z + 0.06);
    solid.add(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8).translate(x, y + 1.3, z - 0.06), '#8f9294');
    const face = (g: THREE.BufferGeometry, c: string) => solid.add(g.rotateX(0.12).rotateY(-0.25).translate(x, y + 2.75, z + 0.08), c);
    face(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 28).rotateX(Math.PI / 2), '#b9c8cf');
    face(new THREE.TorusGeometry(0.51, 0.05, 8, 32), '#d9643a');
  }
  if (gate.hut) {
    const { x, z, w, d } = gate.hut, y = ground(x, z), tile = '#6d564b', brick = '#a0604b';
    solid.box('#aaa598', w + 1, 0.55, d + 1, x, y - 0.4, z);
    solid.box(brick, w, 2.7, d, x, y, z);
    for (const s of [-1, 1]) for (const t of [-1, 1]) solid.box('#8b8479', 0.32, 2.7, 0.32, x + s * (w / 2 + 0.55), y, z + t * (d / 2 + 0.55));
    solid.box('#2b3236', w * 0.62, 1.3, d + 0.06, x, y + 1, z); solid.box('#2b3236', w + 0.06, 1.3, d * 0.5, x, y + 1, z);
    solid.taper(tile, [w + 2, d + 2], [w * 0.5, d * 0.5], 1.35, x, y + 2.7, z);
    solid.box(brick, w * 0.46, 1, d * 0.46, x, y + 3.9, z);
    solid.taper(tile, [w * 0.7, d * 0.75], [w * 0.16, 0.12], 0.95, x, y + 4.9, z);
  }
  for (const [xa, ha, za, xb, hb, zb, ra, rb] of gate.limbs ?? []) { const y = ground(xa, za); solid.limb('#5f4b3d', new THREE.Vector3(xa, y + ha - (ha ? 0 : 0.3), za), new THREE.Vector3(xb, y + hb, zb), ra, rb); }
}

export function buildGates(gates: Gate[], site: Site) {
  const { scene, ground, calm } = site;
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const glassM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.2, emissive: '#ffc583', emissiveIntensity: 0 });
  const lightM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#ffffff' });
  lightM.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=vColor.rgb;'); };
  const bars: { arm: Arm; pivot: THREE.Object3D }[] = [];

  for (const gate of gates) {
    const solid = new Pieces(), glass = new Pieces(), lights = new Pieces();
    for (const ring of gate.islands) {
      const on = (geo: THREE.BufferGeometry, y: number) => drape(geo, (x, z) => ground(x, z) + y);
      solid.add(on(slab(ring, 0.6), KERB - 0.6), '#cf7f45');
      solid.add(on(slab(shrink(ring, 0.28), 0.6), KERB - 0.585), gate.shrubs.length ? '#7f9158' : '#b3afa4');
    }
    if (gate.booth) booth(gate.booth, Math.max(...boothWalls(gate.booth).map((p) => ground(...p))) + KERB, solid, glass, lights);
    roadside(gate, ground, solid, lights);
    gateway(gate, ground, solid);
    for (const [x, z, r] of gate.shrubs) solid.add(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.8, 1).translate(x, ground(x, z) + KERB + r * 0.45, z), '#55753c');
    for (const [x, z] of gate.poles) { solid.box('#e3a02c', 0.13, 3.9, 0.13, x, ground(x, z), z); solid.box('#3b3f42', 0.16, 0.14, 0.34, x, ground(x, z) + 3.3, z); }
    gate.bollards.forEach(([x, z], i) => { for (let k = 0; k < 5; k++) solid.add(new THREE.CylinderGeometry(0.055, 0.055, 0.17, 8).translate(x, ground(x, z) + 0.085 + k * 0.17, z), k % 2 ? '#f0eee6' : i % 2 ? '#2f3133' : '#e2843a'); });

    for (const arm of gate.arms) {
      const [x, z] = arm.at, y = ground(x, z), dx = arm.to[0] - x, dz = arm.to[1] - z;
      solid.box('#e0a030', 0.8, 0.2, 0.8, x, y - 0.02, z);
      solid.box('#e3a02c', 0.36, 1.08, 0.36, x, y, z);
      const pivot = bar(Math.hypot(dx, dz), gate.bar === 'white').mesh(paint), turn = new THREE.Group();
      turn.position.set(x, y + PIVOT, z); turn.rotation.y = Math.atan2(-dz, dx);
      pivot.position.z = 0.24;
      turn.add(pivot); scene.add(turn);
      bars.push({ arm, pivot });
    }

    const at = gate.house && site.house(gate.house.name);
    if (gate.house && at) {
      const { p, awning } = gate.house;
      solid.add(slab(shrink(p, -0.45), 0.32, shrink(p, 0.3)).translate(0, at.top + 0.72, 0), '#55504c');
      solid.add(slab(shrink(p, -0.2), 0.22, shrink(p, 0.3)).translate(0, at.top + 0.5, 0), '#6c655f');
      solid.add(slab(awning, 0.1).translate(0, at.y0 + 3.05, 0), '#cdbf9f');
    }
    scene.add(solid.mesh(paint), markings(gate, site), ...(gate.plaques ?? []).map((q) => plaque(q, site.ground)));
    if (glass.some) scene.add(glass.mesh(glassM));
    if (lights.some) scene.add(lights.mesh(lightM));
  }

  return {
    /** Lifts the barriers near the walker. True while something moves, so the shadows can follow. */
    update(dt: number, walker: { x: number; z: number } | null): boolean {
      let moved = false;
      for (const { arm, pivot } of bars) {
        const next = nextLift(pivot.rotation.z, !!walker && walkerNear(arm, walker.x, walker.z), dt, calm);
        if (next !== pivot.rotation.z) { pivot.rotation.z = next; moved = true; }
      }
      return moved;
    },
    night(n: number) { glassM.emissiveIntensity = n * 0.75; lightM.emissiveIntensity = 0.12 + n * 1.5; },
  };
}
