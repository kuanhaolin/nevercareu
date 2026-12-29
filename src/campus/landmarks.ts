import * as THREE from 'three';
import { buildOval, type Oval } from './front';
import { inRing, slab, type Point, type Site } from './gates';

/* What makes a campus building recognisable: its own wall pattern with real pillars and floor slabs, and the
   parts that stand out from the box (domes, porches, drums, an arched roof), plus the lake and the sculptures.
   Shapes come from data/ncu/landmarks.json, in metres in the campus frame; heights count from the building's ground. */

export type Side = 'N' | 'E' | 'S' | 'W';
/** One way to dress a wall. A wall without one is bare. */
export interface Skin {
  /** Width of one bay, and the number of floors with windows. */
  bay: number; rows?: number;
  glass?: 'full' | 'punch' | 'small' | 'ribbon' | 'breeze';
  /** Wall colour between the windows, and colour of the glass. */
  c?: string; tint?: Tint;
  /** Where the windows start and stop, and the bare strips at both ends (west or north end first). */
  from?: number; to?: number; ends?: [number, number];
  /** Pillars and floor slabs: thickness, how far they stick out, colour. */
  fin?: [number, number, string]; slab?: [number, number, string];
}
type Dress = string | Skin | null;
export type Look = { all?: Dress; inner?: Dress; bare?: number } & Partial<Record<Side, Dress | [number, Dress][]>>;
export interface Block { p: Point[]; hole?: Point[]; y: Point; c: string; roof?: string; rim?: number; look?: Look }
export type Part =
  | { k: 'box'; at: Point; s: [number, number, number]; y?: number; turn?: number; c: string; stop?: number }
  | { k: 'row'; p: [Point, Point]; n: number; s: Point; round?: 1; y: Point; c: string }
  | { k: 'slab'; p: Point[]; hole?: Point[]; y: Point; c: string; floor?: 1 }
  | { k: 'beam'; p: [Point, Point]; s: Point; y: Point; c: string }
  | { k: 'dome'; at: Point; r: number; y: number; h: number; c: string }
  | { k: 'drum'; at: Point; r: number; r2?: number; y: Point; c: string; arc?: Point }
  | { k: 'tower'; at: Point; r: number; y: Point; rows: number; c: string; glass?: string; band?: number }
  | { k: 'gable'; p: [number, number, number, number]; y: number; h: number; c: string; roof: string; ridge?: 'z'; over?: number }
  | { k: 'port'; p: [number, number, number, number]; y: Point; c: string }
  | { k: 'vault'; p: [number, number, number, number]; y: number; h: number; c: string; roof: string }
  /** The letter M as two round arches, `at` below its middle. */
  | { k: 'arches'; at: Point; y: number; w: number; h: number; d?: number; turn?: number; c: string }
  | { k: 'disc'; at: Point; face: Side; r: number; y: number; c: string }
  | { k: 'pane'; p: [Point, Point]; face: Side; y: Point; bay: number; rows: number; glass?: Skin['glass']; tint?: Tint; c?: string }
  | { k: 'stairs'; p: [Point, Point]; face: Side; n: number; run?: number; rise?: number; c: string }
  | { k: 'arcade'; p: Point[]; step: number; h: number; c: string; roof: string };
/** `turn` is for walls that do not look straight north, east, south or west. */
export interface Sign { text: string; at: Point; face: Side; turn?: number; y: number; h: number; c: string }
export interface Landmark { of: string; hide?: 1; h?: number; look?: Look; blocks?: Block[]; parts?: Part[]; signs?: Sign[]; solar?: [number, number, number, number, number?][] }
export interface Isle { p: Point[]; h: number }
export interface Landmarks {
  skins: Record<string, Skin>; landmarks: Landmark[];
  isles: Isle[]; paths: Point[][];
  bridge: { p: [Point, Point]; w: number; h: number };
  pavilion: { at: Point; r: number }; taichi: Point; bulb: Point; silver: [number, number, number, number, number][]; rocks: [number, number, number][];
  /** The lawn in front of the main gate. */
  oval: Oval;
  gates: [number, number, number][]; clear: Point[][]; trees: [number, number, 0 | 1, number][];
}
/** The part of a building that this file needs. */
export interface Shell { name: string; p: Point[]; holes: Point[][]; y0: number; low: number; h: number; floors: number; wall?: string; roof?: string; glass?: string }

const TINTS = { dark: [0.045, 0.06, 0.068], blue: [0.05, 0.12, 0.4], sky: [0.1, 0.36, 0.58], teal: [0.04, 0.2, 0.22], green: [0.03, 0.17, 0.1], grey: [0.12, 0.15, 0.17], bronze: [0.09, 0.055, 0.035] } as const;
export type Tint = keyof typeof TINTS;
const STYLE = { full: 5, punch: 6, small: 6.3, ribbon: 7, breeze: 7.8 } as const, BARE = 9;
const NORMAL: Record<Side, Point> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

/** Where walls and roofs go: they join the ones of all other buildings, so windows shine and light up the same way. */
export interface Out {
  wall(q: { a: Point; b: Point; n: Point; y: Point; u: Point; v: Point; style: number; rows: number; high: boolean; color: string; tint: readonly number[] }): void;
  roof(ring: Point[], holes: Point[][], y: number, color: string): void;
}

const rgb = new Map<string, [number, number, number]>();
const paint = (c: string) => { let v = rgb.get(c); if (!v) rgb.set(c, (v = new THREE.Color(c).toArray() as [number, number, number])); return v; };
type V = [number, number, number];

/** Collects coloured faces and joins them into one mesh; boxes leave out the side that touches the wall. */
export class Batch {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  get faces() { return this.pos.length / 9; }
  /** Corners in order, seen from outside against the clock. */
  quad(a: V, b: V, c: V, d: V, color: string) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1, k = paint(color);
    for (const p of [a, b, c, a, c, d]) { this.pos.push(...p); this.nor.push(n[0] / l, n[1] / l, n[2] / l); this.col.push(...k); }
  }
  add(geo: THREE.BufferGeometry, color: string) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, n = g.attributes.normal.array, k = paint(color);
    for (let i = 0; i < p.length; i++) { this.pos.push(p[i]); this.nor.push(n[i]); }
    for (let i = 0; i < p.length; i += 3) this.col.push(...k);
  }
  /** A box on a wall: from a to b along it, sticking out by d along n. */
  ledge([ax, az]: Point, [bx, bz]: Point, [nx, nz]: Point, d: number, y0: number, y1: number, color: string) {
    // Seen from outside, a goes on the right and b on the left.
    if ((bx - ax) * -nz + (bz - az) * nx < 0) [ax, az, bx, bz] = [bx, bz, ax, az];
    const ox = nx * d, oz = nz * d, A: V = [ax + ox, y0, az + oz], B: V = [bx + ox, y0, bz + oz], C: V = [bx + ox, y1, bz + oz], D: V = [ax + ox, y1, az + oz];
    const E: V = [ax, y0, az], F: V = [bx, y0, bz], G: V = [bx, y1, bz], H: V = [ax, y1, az];
    this.quad(B, A, D, C, color); this.quad(A, E, H, D, color); this.quad(F, B, C, G, color); this.quad(C, D, H, G, color); this.quad(E, A, B, F, color);
  }
  box(color: string, w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) { this.add(new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y + h / 2, z), color); }
  mesh() {
    const g = new THREE.BufferGeometry();
    for (const [n, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

const turnOf = (ring: Point[]) => ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const sideOf = ([nx, nz]: Point): Side => (Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 'E' : 'W') : nz > 0 ? 'S' : 'N');

export interface Stretch { a: Point; b: Point; n: Point; skin: Skin | null }
/** Cuts the walls round a ring into stretches that share one pattern. */
export function stretches(ring: Point[], look: Look | undefined, skins: Record<string, Skin>, inner = false): Stretch[] {
  const out: Stretch[] = [], s = (turnOf(ring) > 0) !== inner ? 1 : -1;
  const skinOf = (d: Dress | undefined): Skin | null => { if (typeof d === 'string') { if (!skins[d]) throw new Error(`no wall pattern called ${d}`); return skins[d]; } return d ?? null; };
  ring.forEach((p, i) => {
    let a = p, b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) return;
    const n: Point = [((b[1] - a[1]) / l) * s, (-(b[0] - a[0]) / l) * s], side = sideOf(n), own = inner ? look?.inner : look?.[side], dress = own === undefined ? look?.all : own;
    if (side === 'N' || side === 'S' ? a[0] > b[0] : a[1] > b[1]) [a, b] = [b, a];
    const at = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (Array.isArray(dress)) {
      const all = dress.reduce((q, [w]) => q + w, 0);
      let from = 0;
      for (const [w, d] of dress) { out.push({ a: at(from / all), b: at((from + w) / all), n, skin: skinOf(d) }); from += w; }
    } else out.push({ a, b, n, skin: l < (look?.bare ?? 2.2) ? null : skinOf(dress) });
  });
  return out;
}

/** Dresses walls from height y[0] to y[1]; `floor` is where height 0 is. */
function walls(list: Stretch[], y: Point, floor: number, low: number, floors: number, color: string, tint: Tint, out: Out, solid: Batch) {
  let run = 0;
  const bottom = y[0] <= 0 ? low : floor + y[0], up = (h: number) => (h - floor) / 3.8;
  for (const { a, b, n, skin } of list) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (d: number): Point => [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l];
    const bare = (p: Point, q: Point, y0: number, y1: number) => { if (y1 - y0 > 0.01) out.wall({ a: p, b: q, n, y: [y0, y1], u: [0, 1], v: [up(y0), up(y1)], style: BARE, rows: 1, high: false, color, tint: TINTS[tint] }); };
    if (!skin) { bare(a, b, bottom, floor + y[1]); continue; }
    const rows = skin.rows ?? floors, y0 = floor + Math.max(y[0], y[0] + (skin.from ?? 0.35)), y1 = floor + (skin.to ? y[0] + skin.to : y[1] - 0.95), [e0, e1] = skin.ends ?? [0, 0];
    const w = l - e0 - e1;
    if (w < 1 || y1 - y0 < 1) { bare(a, b, bottom, floor + y[1]); continue; }
    const cells = Math.max(1, Math.round(w / skin.bay)), high = (y1 - y0) / rows, p = at(e0), q = at(l - e1);
    bare(a, b, bottom, y0); bare(a, b, y1, floor + y[1]);
    if (e0) bare(a, p, y0, y1);
    if (e1) bare(q, b, y0, y1);
    out.wall({ a: p, b: q, n, y: [y0, y1], u: [run, run + cells], v: [0, rows], style: STYLE[skin.glass ?? 'ribbon'], rows, high: y0 - floor > 2, color: skin.c ?? color, tint: TINTS[skin.tint ?? tint] });
    run += cells + 3;
    if (skin.fin) { const [t, d, c] = skin.fin; for (let i = 0; i <= cells; i++) { const m = e0 + (w * i) / cells; solid.ledge(at(Math.max(0, m - t / 2)), at(Math.min(l, m + t / 2)), n, d, y0, y1, c); } }
    if (skin.slab) { const [t, d, c] = skin.slab; for (let i = 0; i <= rows; i++) { const m = y0 + high * i; solid.ledge(p, q, n, d, Math.max(floor + y[0], m - t / 2), m + t / 2, c); } }
  }
}

/** Solar panels: rows of dark modules just above the roof. */
function solar([x0, z0, x1, z1]: number[], y: number, solid: Batch) {
  const n = Math.max(1, Math.round((z1 - z0) / 3.4)), d = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const a = z0 + i * d + 0.12, b = z0 + (i + 1) * d - 0.12;
    solid.quad([x0, y + 0.35, b], [x1, y + 0.35, b], [x1, y + 0.85, a], [x0, y + 0.85, a], '#27314a');
    solid.quad([x1, y + 0.3, b], [x0, y + 0.3, b], [x0, y + 0.8, a], [x1, y + 0.8, a], '#8d9194');
    for (let x = x0 + 4; x < x1 - 1; x += 4) solid.quad([x, y + 0.37, b], [x + 0.16, y + 0.37, b], [x + 0.16, y + 0.87, a], [x, y + 0.87, a], '#8c97a8');
  }
}

/** A roof like a barrel over x0..x1, z0..z1, its ridge running west to east, with the two curved end walls. */
function vault([x0, z0, x1, z1]: [number, number, number, number], y: number, h: number, wall: string, roof: string, solid: Batch) {
  const n = 18, half = (z1 - z0) / 2, r = (half * half + h * h) / (2 * h), mid = (z0 + z1) / 2, at = (i: number): Point => { const z = -half + (2 * half * i) / n; return [mid + z, y + Math.sqrt(r * r - z * z) - (r - h)]; };
  for (let i = 0; i < n; i++) {
    const [za, ya] = at(i), [zb, yb] = at(i + 1);
    solid.quad([x0 - 0.8, yb + 0.45, zb], [x1 + 0.8, yb + 0.45, zb], [x1 + 0.8, ya + 0.45, za], [x0 - 0.8, ya + 0.45, za], roof);
    for (const [x, s] of [[x1, 1], [x0, -1]] as const) {
      const a: V = [x, y - 0.3, za], b: V = [x, y - 0.3, zb], c: V = [x, yb + 0.05, zb], d: V = [x, ya + 0.05, za];
      if (s > 0) solid.quad(b, a, d, c, wall); else solid.quad(a, b, c, d, wall);
      const e = x + s * 0.8, A: V = [e, ya, za], B: V = [e, yb, zb], C: V = [e, yb + 0.45, zb], D: V = [e, ya + 0.45, za];
      if (s > 0) solid.quad(B, A, D, C, '#a3a096'); else solid.quad(A, B, C, D, '#a3a096');
    }
  }
}

/** A roof of corrugated sheets with two slopes and wide eaves over x0..x1, z0..z1; the ridge runs west to east unless told otherwise. */
function gable([x0, z0, x1, z1]: [number, number, number, number], y: number, h: number, wall: string, roof: string, turned: boolean, over: number, solid: Batch) {
  const [u0, u1, v0, v1] = turned ? [z0, z1, x0, x1] : [x0, x1, z0, z1], mid = (v0 + v1) / 2, half = mid - v0, drop = (h * over) / half, top = y + h, shade = '#' + new THREE.Color(roof).multiplyScalar(0.8).getHexString();
  const at = (u: number, h: number, v: number): V => (turned ? [v, h, u] : [u, h, v]), face = (a: V, b: V, c: V, d: V, color: string) => (turned ? solid.quad(b, a, d, c, color) : solid.quad(a, b, c, d, color));
  const a = u0 - over * 0.7, b = u1 + over * 0.7, n = Math.max(4, Math.round((b - a) / 0.9)), T = 0.16;
  for (const s of [1, -1]) {
    const e = mid + s * (half + over), low = y - drop, [l, r] = s > 0 ? [a, b] : [b, a];
    for (let i = 0; i < n; i++) { const p = l + ((r - l) * i) / n, q = l + ((r - l) * (i + 1)) / n; face(at(p, low + T, e), at(q, low + T, e), at(q, top + T, mid), at(p, top + T, mid), i % 2 ? shade : roof); }
    face(at(r, low, e), at(l, low, e), at(l, top, mid), at(r, top, mid), '#c9c3b4');
    face(at(l, low - 0.05, e), at(r, low - 0.05, e), at(r, low + T, e), at(l, low + T, e), shade);
    const w = s > 0 ? u1 : u0, o = s > 0 ? b : a;
    face(at(w, y, mid + s * half), at(w, y, mid - s * half), at(w, top, mid), at(w, top, mid), wall);
    for (const k of [s, -s]) { const g = mid + k * (half + over), c = at(o, low, g), d = at(o, low + T, g), m = at(o, top + T, mid), t = at(o, top, mid); if (k === s) face(c, t, m, d, shade); else face(t, c, d, m, shade); }
  }
}

/** A thin sloping roof on posts to park under. */
function port([x0, z0, x1, z1]: [number, number, number, number], y: number, [north, south]: Point, color: string, solid: Batch) {
  const n = Math.max(3, Math.round((x1 - x0) / 0.8)), shade = '#' + new THREE.Color(color).multiplyScalar(0.82).getHexString();
  for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n; solid.quad([a, y + south, z1], [b, y + south, z1], [b, y + north, z0], [a, y + north, z0], i % 2 ? shade : color); }
  solid.quad([x1, y + south - 0.08, z1], [x0, y + south - 0.08, z1], [x0, y + north - 0.08, z0], [x1, y + north - 0.08, z0], '#a7a59d');
  for (const [x, z] of portPosts([x0, z0, x1, z1])) solid.box('#8f918d', 0.12, 1 + (z < (z0 + z1) / 2 ? north : south) - 0.05, 0.12, x, y - 1, z);
}
export const portPosts = ([x0, z0, x1, z1]: number[]): Point[] => [x0 + 0.3, x1 - 0.3].flatMap((x): Point[] => [[x, z0 + 0.3], [x, z1 - 0.3]]);

export const columns = ({ p: [a, b], n }: { p: [Point, Point]; n: number }): Point[] => Array.from({ length: n }, (_, i) => { const t = n > 1 ? i / (n - 1) : 0.5; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; });
/** The posts of a covered walk. */
export const posts = ({ p, step }: { p: Point[]; step: number }): Point[] => p.slice(1).flatMap((b, i) => { const a = p[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + (i === p.length - 2 ? 1 : 0) }, (_, k): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });

function build(part: Part, y: number, out: Out, solid: Batch, ground: Site['ground']) {
  if (part.k === 'box') solid.box(part.c, ...part.s, part.at[0], y + (part.y ?? 0), part.at[1], part.turn ?? 0);
  else if (part.k === 'row') {
    const [a, b] = part.p, turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (const [x, z] of columns(part)) {
      const y0 = part.y[0] <= 0 ? -1 : part.y[0], h = part.y[1] - y0;
      if (part.round) solid.add(new THREE.CylinderGeometry(part.s[0] / 2, part.s[0] / 2, h, 14, 1, true).translate(x, y + y0 + h / 2, z), part.c);
      else solid.box(part.c, part.s[0], h, part.s[1], x, y + y0, z, turn);
    }
  } else if (part.k === 'slab') solid.add(slab(part.p, part.y[1] - part.y[0], part.hole).translate(0, y + part.y[0], 0), part.c);
  else if (part.k === 'beam') {
    const [a, b] = part.p, [w, h] = part.s, l = Math.hypot(b[0] - a[0], b[1] - a[1]), rise = part.y[1] - part.y[0];
    solid.add(new THREE.BoxGeometry(w, h, Math.hypot(l, rise)).rotateX(-Math.atan2(rise, l)).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])).translate((a[0] + b[0]) / 2, y + (part.y[0] + part.y[1]) / 2 + h / 2, (a[1] + b[1]) / 2), part.c);
  } else if (part.k === 'dome') solid.add(new THREE.SphereGeometry(part.r, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, part.h / part.r, 1).translate(part.at[0], y + part.y, part.at[1]), part.c);
  else if (part.k === 'drum') {
    const h = part.y[1] - part.y[0], [from, to] = part.arc ?? [0, 360], g = new THREE.CylinderGeometry(part.r2 ?? part.r, part.r, h, 36, 1, !!part.arc, (from * Math.PI) / 180, ((to - from) * Math.PI) / 180);
    solid.add(g.translate(part.at[0], y + part.y[0] + h / 2, part.at[1]), part.c);
  } else if (part.k === 'tower') {
    // A round glass bay: dark glass behind, a light band under the windows of every floor.
    const { at: [x, z], r, rows, y: [from, to] } = part, high = (to - from) / rows, band = high * (part.band ?? 0.45);
    solid.add(new THREE.CylinderGeometry(r - 0.3, r - 0.3, to - from, 32).translate(x, y + (from + to) / 2, z), part.glass ?? '#56646a');
    for (let i = 0; i <= rows; i++) { const h = i === rows ? 0.6 : band; solid.add(new THREE.CylinderGeometry(r, r, h, 32).translate(x, y + from + i * high + h / 2, z), part.c); }
  } else if (part.k === 'vault') vault(part.p, y + part.y, part.h, part.c, part.roof, solid);
  else if (part.k === 'gable') gable(part.p, y + part.y, part.h, part.c, part.roof, part.ridge === 'z', part.over ?? 1, solid);
  else if (part.k === 'port') port(part.p, y, part.y, part.c, solid);
  else if (part.k === 'arches') {
    const { w, h, d = 0.12 } = part, t = w * 0.13, r = w / 4 + t / 4;
    for (const s of [-1, 1]) {
      const m = new THREE.Shape(); m.absellipse(0, 0, r, h, Math.PI, 0, true); m.lineTo(r - t, 0); m.absellipse(0, 0, r - t, h - t * 0.9, 0, Math.PI, false);
      solid.add(new THREE.ExtrudeGeometry(m, { depth: d, bevelEnabled: false, curveSegments: 20 }).translate(s * (w / 2 - r), 0, -d / 2).rotateY(part.turn ?? 0).translate(part.at[0], y + part.y, part.at[1]), part.c);
    }
  } else if (part.k === 'disc') { const [nx, nz] = NORMAL[part.face]; solid.add(new THREE.CylinderGeometry(part.r, part.r, 0.3, 32).rotateX(Math.PI / 2).rotateY(Math.atan2(nx, nz)).translate(part.at[0], y + part.y, part.at[1]), part.c); }
  else if (part.k === 'pane') {
    const [a, b] = part.p, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = NORMAL[part.face];
    out.wall({ a, b, n, y: [y + part.y[0], y + part.y[1]], u: [0, Math.max(1, Math.round(l / part.bay))], v: [0, part.rows], style: STYLE[part.glass ?? 'full'], rows: part.rows, high: part.y[0] > 2, color: part.c ?? '#dcdad3', tint: TINTS[part.tint ?? 'dark'] });
  } else if (part.k === 'stairs') {
    const [a, b] = part.p, [nx, nz] = NORMAL[part.face], run = part.run ?? 0.38, rise = part.rise ?? 0.15;
    for (let i = 0; i < part.n; i++) { const d = run * (i + 1); solid.ledge([a[0], a[1]], [b[0], b[1]], [nx, nz], d, y - 1.2, y + rise * (part.n - i), part.c); }
  } else {
    const line = part.p;
    for (const [x, z] of posts(part)) solid.box(part.c, 0.7, part.h + 0.6, 0.7, x, ground(x, z) - 0.6, z);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      solid.box(part.roof, l + 1.6, 0.55, 2.4, (a[0] + b[0]) / 2, (ground(...a) + ground(...b)) / 2 + part.h, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
    }
  }
}

/** Draws one landmark in place of the plain box: walls and roofs through `out`, everything else into `solid`. */
export function dress(b: Shell, mark: Landmark, skins: Record<string, Skin>, out: Out, solid: Batch, ground: Site['ground']) {
  const { y0 } = b, tint = (b.glass as Tint) ?? 'dark', wall = b.wall ?? '#cdc9be', h = mark.h ?? b.h, flat = b.roof ?? '#a5a299';
  if (!mark.hide) {
    walls(stretches(b.p, mark.look, skins), [0, h + 1], y0, b.low, b.floors, wall, tint, out, solid);
    for (const hole of b.holes) walls(stretches(hole, mark.look, skins, true), [0, h + 1], y0, b.low, b.floors, wall, tint, out, solid);
    out.roof(b.p, b.holes, y0 + h, flat);
  }
  for (const k of mark.blocks ?? []) {
    const rim = k.rim ?? 0.9, top = k.y[1] + rim;
    walls(stretches(k.p, k.look, skins), [k.y[0], top], y0, b.low, b.floors, k.c, tint, out, solid);
    if (k.hole) walls(stretches(k.hole, k.look, skins, true), [k.y[0], top], y0, b.low, b.floors, k.c, tint, out, solid);
    out.roof(k.p, k.hole ? [k.hole] : [], y0 + k.y[1], k.roof ?? flat);
    if (k.y[0] > 0) out.roof(k.p, k.hole ? [k.hole] : [], y0 + k.y[0], k.c);
  }
  for (const p of mark.parts ?? []) build(p, y0, out, solid, ground);
  for (const [x0, z0, x1, z1, y] of mark.solar ?? []) solar([x0, z0, x1, z1], y0 + (y ?? h), solid);
}

/** Things a walker bumps into: [x, z, radius]. */
export const landmarkStops = ({ landmarks, silver, rocks, gates, pavilion, taichi, bulb }: Landmarks): [number, number, number][] => [
  ...landmarks.flatMap(({ parts = [] }) => parts.flatMap((p): [number, number, number][] => (p.k === 'row' && p.y[0] <= 0 ? columns(p).map(([x, z]) => [x, z, Math.max(...p.s) / 2 + 0.2]) : p.k === 'arcade' ? posts(p).map(([x, z]) => [x, z, 0.6]) : (p.k === 'drum' || p.k === 'tower') && p.y[0] <= 1 ? [[...p.at, p.r + 0.3]] : p.k === 'port' ? portPosts(p.p).map(([x, z]) => [x, z, 0.25]) : p.k === 'box' && p.stop ? [[...p.at, p.stop]] : []))),
  ...silver.map(([x, z, s]): [number, number, number] => [x, z, s * 0.8]), ...rocks.map(([x, z, r]): [number, number, number] => [x, z, r + 0.2]),
  ...gates.flatMap((g) => gatePiers(g).map(([x, z]): [number, number, number] => [x, z, 0.5])),
  ...pavilionPosts(pavilion).map(([x, z]): [number, number, number] => [x, z, 0.35]), [...taichi, 4], [...bulb, 1.3],
];
const pavilionPosts = ({ at: [x, z], r }: Landmarks['pavilion']): Point[] => Array.from({ length: 6 }, (_, i): Point => { const a = (i * Math.PI) / 3 + Math.PI / 6; return [x + Math.sin(a) * r, z + Math.cos(a) * r]; });

/* ---------- the lake ---------- */
/** 0 in the middle of an island, 1 on its shore. */
export function reach(ring: Point[], x: number, z: number): number {
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length, dx = x - cx, dz = z - cz;
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], ex = bx - ax, ez = bz - az, det = dx * -ez + dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((ax - cx) * -ez + (az - cz) * ex) / det, u = (dx * (az - cz) - dz * (ax - cx)) / det;
    if (t > 0 && u >= 0 && u <= 1) return 1 / t;
  }
  return 9;
}
const MOUND: Point[] = [[1, -0.25], [0.94, 0.42], [0.8, 0.78], [0.5, 0.95], [0, 1]];
const mound = (k: number) => { for (let i = 1; i < MOUND.length; i++) { const [a, p] = MOUND[i - 1], [b, q] = MOUND[i]; if (k >= b) return p + ((q - p) * (a - k)) / (a - b); } return 1; };
/** How high the bridge is over the water at t = 0 (on the shore) .. 1 (on the island) of its length. */
const hump = (t: number, h: number) => 0.3 + 0.75 * t + h * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));

/** Height of the islands, the bridge and the steps in front of buildings; nothing elsewhere. */
export function landmarkFloor(d: Landmarks, ground: Site['ground'], base: (name: string) => number | undefined) {
  const [a, b] = d.bridge.p, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  const steps = d.landmarks.flatMap((m) => (m.parts ?? []).flatMap((p) => {
    const y = base(m.of);
    if (y === undefined) return [];
    if (p.k === 'slab' && p.floor) return [{ inside: (x: number, z: number) => inRing([x, z], p.p), y: () => y + p.y[1] }];
    if (p.k !== 'stairs') return [];
    const [[ax, az], [bx, bz]] = p.p, w = Math.hypot(bx - ax, bz - az), [nx, nz] = NORMAL[p.face], run = p.run ?? 0.38, rise = p.rise ?? 0.15;
    const along = (x: number, z: number) => ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / w, off = (x: number, z: number) => (x - ax) * nx + (z - az) * nz;
    return [{ inside: (x: number, z: number) => { const s = along(x, z), o = off(x, z); return s >= 0 && s <= w && o >= 0 && o < run * p.n; }, y: (x: number, z: number) => y + rise * (p.n - Math.floor(off(x, z) / run)) }];
  }));
  return (x: number, z: number): number | undefined => {
    const t = (x - a[0]) * ux + (z - a[1]) * uz, off = Math.abs((x - a[0]) * -uz + (z - a[1]) * ux);
    if (t >= 0 && t <= l && off <= d.bridge.w / 2) return ground(x, z) + hump(t / l, d.bridge.h);
    let best: number | undefined;
    for (const { p, h } of d.isles) if (inRing([x, z], p)) best = Math.max(best ?? -9, ground(x, z) + h * mound(reach(p, x, z)));
    if (best !== undefined) return best;
    for (const s of steps) if (s.inside(x, z)) return Math.max(s.y(x, z), ground(x, z));
    return undefined;
  };
}

function lake(d: Landmarks, ground: Site['ground'], floor: (x: number, z: number) => number, solid: Batch) {
  for (const { p, h } of d.isles) {
    const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cz = p.reduce((s, q) => s + q[1], 0) / p.length, y = ground(cx, cz), east = turnOf(p) > 0;
    p.forEach((q, i) => {
      const r = p[(i + 1) % p.length];
      for (let k = 1; k < MOUND.length; k++) {
        const [m, u] = MOUND[k - 1], [n, v] = MOUND[k], at = (c: Point, f: number, g: number): V => [cx + (c[0] - cx) * f, y + h * g, cz + (c[1] - cz) * f], ring = [at(q, m, u), at(r, m, u), at(r, n, v), at(q, n, v)] as [V, V, V, V];
        const color = k === 1 ? '#8b7f63' : ['#6f8c4a', '#78964f', '#7f9d55'][(i + k) % 3];
        if (east) solid.quad(ring[1], ring[0], ring[3], ring[2], color); else solid.quad(...ring, color);
      }
    });
  }
  for (const line of d.paths) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 0.9));
    for (let k = 0; k < n; k++) {
      const p = (t: number): Point => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n], [x, z] = p(k + 0.5);
      solid.box(k % 2 ? '#a89f90' : '#9d9485', 1.6, 0.4, l / n + 0.03, x, floor(x, z) - 0.33, z, Math.atan2(b[0] - a[0], b[1] - a[1]));
    }
  }
  const { p: [a, b], w, h } = d.bridge, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = 22, u: Point = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], side: Point = [-u[1], u[0]], y = ground((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  const at = (t: number, s: number, up: number): V => [a[0] + u[0] * l * t + side[0] * s, y + up, a[1] + u[1] * l * t + side[1] * s];
  /** Underside: an arch in the middle, solid at both ends. */
  const under = (t: number) => { const k = (t - 0.5) / 0.27; return Math.abs(k) >= 1 ? -1 : Math.sqrt(1 - k * k) * (h + 0.3); };
  for (let i = 0; i < n; i++) {
    const t = i / n, v = (i + 1) / n, A = hump(t, h), B = hump(v, h);
    solid.quad(at(t, w / 2, A), at(v, w / 2, B), at(v, -w / 2, B), at(t, -w / 2, A), i % 2 ? '#aaa396' : '#b3ac9f');
    for (const s of [1, -1]) {
      const e = (s * w) / 2, o = e + s * 0.28, q = [at(t, o, under(t)), at(v, o, under(v)), at(v, o, B + 0.12), at(t, o, A + 0.12)] as [V, V, V, V], r = [at(t, e, A + 0.12), at(v, e, B + 0.12), at(v, o, B + 0.12), at(t, o, A + 0.12)] as [V, V, V, V];
      if (s > 0) { solid.quad(q[1], q[0], q[3], q[2], '#a8a399'); solid.quad(r[1], r[0], r[3], r[2], '#c2bcb0'); } else { solid.quad(...q, '#a8a399'); solid.quad(...r, '#c2bcb0'); }
    }
    solid.quad(at(t, -w / 2 - 0.28, under(t)), at(v, -w / 2 - 0.28, under(v)), at(v, w / 2 + 0.28, under(v)), at(t, w / 2 + 0.28, under(t)), '#8c877d');
  }
  const turn = Math.atan2(u[0], u[1]);
  for (const s of [1, -1]) for (let i = 0; i <= 8; i++) {
    const t = i / 8, [x, up, z] = at(t, s * (w / 2 + 0.14), hump(t, h));
    solid.box('#c4beb2', 0.24, 1.1, 0.24, x, up, z, turn);
    if (i === 8) continue;
    const [x2, up2, z2] = at(t + 1 / 8, s * (w / 2 + 0.14), hump(t + 1 / 8, h));
    for (const [lift, tall] of [[0.24, 0.34], [0.8, 0.14]]) solid.add(new THREE.BoxGeometry(0.13, tall, Math.hypot(l / 8, up2 - up)).rotateX(-Math.atan2(up2 - up, l / 8)).rotateY(turn).translate((x + x2) / 2, (up + up2) / 2 + lift + tall / 2, (z + z2) / 2), '#b5afa3');
  }
  const { at: [px, pz], r } = d.pavilion, py = floor(px, pz);
  solid.add(new THREE.CylinderGeometry(r + 0.75, r + 0.9, 1.1, 6).translate(px, py - 0.35, pz), '#aaa498');
  for (const [x, z] of pavilionPosts(d.pavilion)) solid.add(new THREE.CylinderGeometry(0.17, 0.19, 2.75, 10).translate(x, py + 1.55, z), '#b9b2a5');
  solid.add(new THREE.CylinderGeometry(r + 0.35, r + 0.35, 0.32, 6).translate(px, py + 2.95, pz), '#a59c8f');
  solid.add(new THREE.ConeGeometry(r + 1.5, 1.6, 6).translate(px, py + 3.9, pz), '#7f7268');
  solid.add(new THREE.ConeGeometry(0.4, 0.8, 6).translate(px, py + 4.95, pz), '#91857a');
  solid.add(new THREE.CylinderGeometry(0.55, 0.5, 0.75, 14).translate(px, py + 0.55, pz), '#8f897e');
}

/* ---------- sculptures ---------- */
/** A rough lump: a box whose corners are pulled about, with flat faces. */
function lump(w: number, h: number, d: number, seed: number) {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.sqrt((x / w) ** 2 + (y / h) ** 2 + (z / d) ** 2) * 2, f = r > 1.5 ? 0.8 : 1;
    const n = (k: number) => Math.sin(x * 3.1 + y * 5.7 * k + z * 4.3 + seed * k) * 0.09;
    p.setXYZ(i, x * f + n(1) * w, y * f + n(2) * h * 0.6, z * f + n(3) * d);
  }
  const q = g.toNonIndexed(); q.computeVertexNormals(); return q;
}

function sculptures(d: Landmarks, ground: Site['ground'], solid: Batch) {
  const metal = new Batch(), bright = new Batch(), [tx, tz] = d.taichi, ty = ground(tx, tz);
  solid.add(new THREE.CylinderGeometry(1, 1.02, 0.75, 32).scale(4.6, 1, 2.9).translate(tx, ty, tz), '#b3a297');
  // The bronze: a crouching left mass and a slimmer right one that carry a heavy slab across, with a gap below.
  const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx: number, ry: number, rz: number, c = '#62534a') => metal.add(g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(tx + x, ty + y, tz + z), c);
  put(lump(2.6, 2.7, 2.2, 1), -1.9, 1.75, 0, 0.1, 0.35, 0.16); put(lump(3.1, 1.8, 2.5, 5), -1.6, 3.35, 0.1, -0.08, 0.2, -0.12, '#6b5b51'); put(lump(3.4, 1.35, 2, 9), 0.7, 3.75, -0.1, 0.1, -0.15, -0.16, '#665750');
  put(lump(1.9, 3.1, 1.9, 12), 2.2, 2, 0, -0.06, -0.3, -0.14); put(lump(1.5, 1, 1.7, 15), 1.5, 0.75, 0.1, 0, 0.5, 0.3, '#5a4c44');
  const [bx, bz] = d.bulb, by = ground(bx, bz);
  solid.add(new THREE.CylinderGeometry(0.62, 1.2, 3.1, 24).translate(bx, by + 1.4, bz), '#9a9c9d'); solid.add(new THREE.CylinderGeometry(0.66, 0.64, 1.1, 24).translate(bx, by + 2.9, bz), '#d3d1c9');
  bright.add(new THREE.SphereGeometry(1, 24, 18).scale(0.95, 1.35, 0.95).translate(bx, by + 4.5, bz), '#c9ced2');
  // Five silver shapes on the lawn: [x, z, size, turn, kind].
  for (const [x, z, s, turn, kind] of d.silver) {
    const y = ground(x, z), g = kind === 1 ? new THREE.TorusGeometry(0.62, 0.34, 12, 26, Math.PI * 1.75).translate(0, 0.72, 0) : kind === 2 ? new THREE.CylinderGeometry(0.22, 0.72, 2.6, 18, 6).translate(0, 1.2, 0) : kind === 3 ? new THREE.TorusGeometry(0.95, 0.36, 12, 24, Math.PI).translate(0, -0.05, 0) : new THREE.SphereGeometry(0.85, 20, 14).scale(1.45, 0.72, 0.85).translate(0, 0.45, 0);
    if (kind === 2) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const h = p.getY(i) / 2.5; p.setX(i, p.getX(i) - 0.5 * h * h + 0.25 * h); } g.computeVertexNormals(); }
    bright.add(g.scale(s, s, s).rotateY(turn).translate(x, y, z), '#c3c8cb');
  }
  const dress = (b: Batch, roughness: number, metalness: number) => { const m = b.mesh(), k = m.material as THREE.MeshStandardMaterial; k.roughness = roughness; k.metalness = metalness; return m; };
  d.rocks.forEach(([x, z, r], i) => solid.add(new THREE.DodecahedronGeometry(r, 0).rotateY(i * 1.3).rotateX(0.35).translate(x, ground(x, z) + r * 0.72, z), ['#77756f', '#6a6a66', '#835a4c', '#6f6d68'][i % 4]));
  return [dress(metal, 0.5, 0.45), dress(bright, 0.28, 0.75)];
}

/** One bay of the granite pergola along the dorm street: two rows of flat arches on brick-faced piers, dark slats across the top. */
const GATE = { pier: 2.1, row: 1.3 };
const gatePiers = ([x, z, turn]: [number, number, number]): Point[] => [-1, 1].flatMap((a) => [-1, 1].map((d): Point => [x + Math.cos(turn) * a * GATE.pier + Math.sin(turn) * d * GATE.row, z - Math.sin(turn) * a * GATE.pier + Math.cos(turn) * d * GATE.row]));
function stoneGate([x, z, turn]: [number, number, number], ground: Site['ground'], solid: Batch) {
  const y = ground(x, z), s = new THREE.Shape([[-1.75, -0.6], [-2.45, -0.6], [-2.45, 3.3], [-2.2, 3.3], [-2.2, 3.75], [2.2, 3.75], [2.2, 3.3], [2.45, 3.3], [2.45, -0.6], [1.75, -0.6], [1.75, 2.55]].map(([a, b]) => new THREE.Vector2(a, b)));
  s.quadraticCurveTo(0, 3.55, -1.75, 2.55);
  const put = (g: THREE.BufferGeometry, c: string) => solid.add(g.rotateY(turn).translate(x, y, z), c);
  for (const d of [-1, 1]) {
    put(new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, d * GATE.row - 0.25), '#a9a8a4');
    for (const a of [-1, 1]) put(new THREE.BoxGeometry(0.56, 2.9, 0.62).translate(a * GATE.pier, 0.85, d * GATE.row), '#a85a40');
  }
  for (let i = 0; i < 11; i++) put(new THREE.BoxGeometry(0.1, 0.18, 3.9).translate(-2.1 + i * 0.42, 3.84, 0), '#45484a');
}

/** Names on the walls: letters only, cut out of the background. */
export function names(signs: (Sign & { base: number })[], small: boolean) {
  const ROW = 96, k = small ? 0.5 : 1, c = document.createElement('canvas'), W = 1024;
  c.width = W * k; c.height = signs.length * ROW * k;
  const g = c.getContext('2d')!, pos: number[] = [], uv: number[] = [], nor: number[] = [], H = signs.length * ROW;
  g.scale(k, k); g.textBaseline = 'middle'; g.font = '700 74px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  signs.forEach(({ text, at: [x, z], face, turn, y, h, c: ink, base }, i) => {
    const w = Math.min(W - 8, g.measureText(text).width), wide = (w / 74) * h, [nx, nz] = turn === undefined ? NORMAL[face] : [Math.sin(turn), Math.cos(turn)], run: Point = [nz, -nx], v = i * ROW;
    g.fillStyle = ink; g.fillText(text, 4, v + ROW / 2 + 3, W - 8);
    const put = (s: number, t: number) => { pos.push(x + nx * 0.06 + run[0] * wide * s, base + y + (h * ROW * t) / 74, z + nz * 0.06 + run[1] * wide * s); nor.push(nx, 0, nz); uv.push((4 + w * (s + 0.5)) / W, 1 - (v + ROW * (0.5 - t)) / H); };
    for (const [s, t] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) put(s, t);
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, roughness: 0.5, side: THREE.DoubleSide }));
}

/** Everything that is not a wall or a roof. */
export function buildLandmarks(d: Landmarks, solid: Batch, site: Site, base: (name: string) => number | undefined, floor: (x: number, z: number) => number) {
  const { scene, ground, small } = site;
  lake(d, ground, floor, solid);
  buildOval(d.oval, site);
  for (const g of d.gates) stoneGate(g, ground, solid);
  scene.add(...sculptures(d, ground, solid), solid.mesh(), names(d.landmarks.flatMap((m) => (m.signs ?? []).map((s) => ({ ...s, base: base(m.of) ?? 0 }))), !!small));
}
