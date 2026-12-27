import * as THREE from 'three';
import { alongLine, type Gate, markings, Pieces, type Point, type Site, slab } from './gates';

/* The streets around the campus: shop signs and arcades, power lines, motorcycle parks and the small
   gates for people on foot. Built by tools/campus/build.py, in metres in the campus frame. */
export interface Lot { name: string; aliases?: string[]; note: string; x: number; z: number; stand: Point; from?: Point; p: Point[]; rows: [Point, Point][]; fill: number }
export interface Street {
  /** Name, middle of the sign on the wall, which way the wall faces, width, storey. */
  signs: [string, number, number, number, number, number, number][];
  /** Both ends of a shop wall and which way it faces. */
  fronts: [number, number, number, number, number, number][];
  poles: Point[]; wires: number[][]; lots: Lot[];
  /** Motorcycles left along a kerb, outside any car park. */
  curbs: Pick<Lot, 'rows' | 'fill'>[];
  wickets: { at: Point; dir: Point; w: number; rails: number }[]; sheds: { p: Point[]; c: string }[];
}

const STALL = 0.92, SCALE = 88, TALL = 0.9;
/** The same number between 0 and 1 for the same seed, so nothing jumps between visits. */
export const chance = (seed: number) => { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Where motorcycles stand in a park: along each row, some stalls left empty. */
export function parked({ rows, fill }: Pick<Lot, 'rows' | 'fill'>): { x: number; z: number; turn: number; n: number }[] {
  return rows.flatMap(([a, b], r) => {
    const stalls = alongLine([a, b], STALL).slice(0, -1), turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + Math.PI / 2;
    return stalls.flatMap(([x, z], i) => {
      const n = r * 1000 + i, t = 0.5 / stalls.length;
      return chance(n + rows[0][0][0]) < fill ? [{ x: x + (b[0] - a[0]) * t, z: z + (b[1] - a[1]) * t, turn: turn + (chance(n + 5) - 0.5) * 0.16 + (chance(n + 9) < 0.12 ? Math.PI : 0), n }] : [];
    });
  });
}

const BOARDS = [['#c5392c', '#fff6e6'], ['#f0c23b', '#7a1f16'], ['#1f7a4c', '#fdf8e8'], ['#f5f1e6', '#b3271e'], ['#22548c', '#ffffff'], ['#2a2a2c', '#f3cf62'], ['#dd7328', '#fffaf0'], ['#efe4cb', '#5a3520']];
const boardOf = (name: string) => (/7-eleven/i.test(name) ? ['#f6f4ec', '#12784a'] : BOARDS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % BOARDS.length]);

function signboards({ signs }: Street, { ground, small }: Site, solid: Pieces) {
  const k = small ? 0.5 : 1, across = signs.filter((s) => s[6] === 0 && s[0].length < 8 && chance(s[1] + s[2]) < 0.5);
  const CELL = 512, ROW = 84, TOP = Math.ceil(signs.length / 4) * ROW, UP = 250, PER = 28;
  const W = 2048, H = TOP + Math.ceil(across.length / PER) * (UP + 6), c = document.createElement('canvas');
  c.width = W * k; c.height = H * k;
  const g = c.getContext('2d')!, pos: number[] = [], uv: number[] = [], nor: number[] = [];
  g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = (n: number) => { g.font = `700 ${n}px "PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif`; };
  /** A picture on a wall: middle, the way it runs, the way it faces, size, and its place on the canvas. */
  const quad = (x: number, y: number, z: number, [rx, rz]: Point, [nx, nz]: Point, w: number, h: number, [u, v, uw, vh]: number[]) => {
    const at = (s: number, t: number) => { pos.push(x + rx * w * s, y + h * t, z + rz * w * s); nor.push(nx, 0, nz); uv.push((u + uw * (s + 0.5)) / W, 1 - (v + vh * (0.5 - t)) / H); };
    for (const [s, t] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) at(s, t);
  };
  signs.forEach(([name, x, z, nx, nz, w, level], i) => {
    const px = w * SCALE, u = (i % 4) * CELL + 2, v = Math.floor(i / 4) * ROW + 2, [back, ink] = boardOf(name), h = TALL * SCALE;
    g.fillStyle = back; g.fillRect(u - 2, v - 2, px + 4, ROW);
    if (/7-eleven/i.test(name)) [['#e2703a', 0], ['#c8372d', 1], ['#1d8a56', 2]].forEach(([col, n]) => { g.fillStyle = col as string; g.fillRect(u, v + 4 + (n as number) * 6, px, 5); });
    g.fillStyle = ink; let size = 58; font(size);
    const room = px - 22, wide = g.measureText(name).width; if (wide > room) font(size = Math.max(20, (size * room) / wide));
    g.fillText(name, u + px / 2, v + h / 2 + 3);
    const y = ground(x, z) + 3.62 + level * 1.02, run: Point = [nz, -nx];
    solid.beam('#4b4d4d', 0.2, TALL + 0.08, [x + nx * 0.12 - run[0] * w * 0.5, z + nz * 0.12 - run[1] * w * 0.5], [x + nx * 0.12 + run[0] * w * 0.5, z + nz * 0.12 + run[1] * w * 0.5], y - TALL / 2 - 0.04, y - TALL / 2 - 0.04);
    quad(x + nx * 0.235, y, z + nz * 0.235, run, [nx, nz], w, TALL, [u, v, px, h]);
  });
  across.forEach(([name, x, z, nx, nz, w], i) => {
    const u = (i % PER) * 72 + 2, v = TOP + Math.floor(i / PER) * (UP + 6) + 2, [back, ink] = boardOf(name), letters = [...name.replace(/\s/g, '')], step = Math.min(58, (UP - 14) / letters.length);
    g.fillStyle = back; g.fillRect(u - 2, v - 2, 70, UP + 4); g.fillStyle = ink; font(step * 0.86);
    letters.forEach((l, n) => g.fillText(l, u + 33, v + UP / 2 + (n - (letters.length - 1) / 2) * step));
    const run: Point = [nz, -nx], s = (w / 2 - 0.2) * (i % 2 ? 1 : -1), cx = x + run[0] * s + nx * 0.72, cz = z + run[1] * s + nz * 0.72, y = ground(x, z) + 5.75, hw = 66 / SCALE, hh = UP / SCALE;
    solid.beam('#4b4d4d', 0.14, hh + 0.08, [cx - nx * hw * 0.52, cz - nz * hw * 0.52], [cx + nx * hw * 0.52, cz + nz * hw * 0.52], y - hh / 2 - 0.04, y - hh / 2 - 0.04);
    for (const d of [-1, 1]) quad(cx + run[0] * d * 0.085, y, cz + run[1] * d * 0.085, [-nx * d, -nz * d], [run[0] * d, run[1] * d], hw, hh, [u, v, 66, UP]);
  });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.6, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true;
  return { mesh, material };
}

interface Road { w: number; p: Point[] }
const apart = (x: number, z: number, line: Point[]) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};

/** White edge lines and a yellow broken centre line, left out where streets meet. */
export function lineStrips(town: Road[], all: Road[], closed: (x: number, z: number) => boolean) {
  const strips: { a: Point; b: Point; w: number; c: 'white' | 'yellow' }[] = [];
  const boxed = all.map((r) => { const xs = r.p.map((q) => q[0]), zs = r.p.map((q) => q[1]), m = r.w; return { r, x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m }; });
  for (const road of town) {
    const line = alongLine(road.p, 1.5), side = line.map((_, i): Point => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    const open = (x: number, z: number) => !closed(x, z) && !boxed.some((o) => o.r !== road && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && apart(x, z, o.r.p) < o.r.w / 2);
    const lay = (off: number, w: number, c: 'white' | 'yellow', on: (i: number) => boolean) => {
      for (let i = 1; i < line.length; i++) {
        const at = (k: number): Point => [line[k][0] + side[k][0] * off, line[k][1] + side[k][1] * off], a = at(i - 1), b = at(i);
        if (on(i) && Math.hypot(a[0], a[1]) < 1150 && open((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) strips.push({ a, b, w, c });
      }
    };
    for (const s of [-1, 1]) lay(s * (road.w / 2 - 0.3), 0.13, 'white', () => true);
    if (road.w >= 6) lay(0, 0.13, 'yellow', (i) => i % 6 < 3);
  }
  return strips;
}

export function roadLines(town: Road[], all: Road[], ground: Site['ground'], closed: (x: number, z: number) => boolean, lamp: { map: THREE.Texture; x: number; z: number; w: number; h: number }) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], white = new THREE.Color('#e4e3db'), yellow = new THREE.Color('#e0b440');
  for (const { a, b, w, c } of lineStrips(town, all, closed)) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = (-(b[1] - a[1]) / l) * w / 2, pz = ((b[0] - a[0]) / l) * w / 2;
    for (const [q, s] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]] as [Point, number][]) { const x = q[0] + px * s, z = q[1] + pz * s; pos.push(x, ground(x, z) + 0.035, z); uv.push((x - lamp.x) / lamp.w, 1 - (z - lamp.z) / lamp.h); (c === 'white' ? white : yellow).toArray(col, col.length); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: '#ffffff', emissiveMap: lamp.map, emissiveIntensity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return { mesh: m, night(n: number) { material.emissiveIntensity = n * 0.7; } };
}

/** The roof over the pavement, pillars and some lowered shutters. */
function arcades({ fronts }: Street, ground: Site['ground'], solid: Pieces) {
  fronts.forEach(([ax, az, bx, bz, nx, nz], i) => {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 3.6)), at = (t: number, out: number): Point => [ax + (bx - ax) * t + nx * out, az + (bz - az) * t + nz * out];
    const a = at(0, 0.72), b = at(1, 0.72), ya = ground(ax, az), yb = ground(bx, bz);
    solid.beam(['#5f7f68', '#aaa9a1', '#8f5145', '#c6c0b1', '#586c7d'][Math.floor(chance(i + 3) * 5)], 1.45, 0.1, a, b, ya + 2.98, yb + 2.98);
    for (let k = 0; k < n; k++) {
      const s = at((k + 0.08) / n, 0.07), e = at((k + 0.92) / n, 0.07), y = ground(...s), roll = chance(i * 31 + k);
      if (roll < 0.34) { solid.beam(['#b8bab6', '#a7aeb0', '#c4beb0'][Math.floor(roll * 8.8)], 0.08, 2.75, s, e, y, y); for (let r = 0; r < 5; r++) solid.beam('#8e918e', 0.1, 0.03, s, e, y + 0.4 + r * 0.5, y + 0.4 + r * 0.5); }
    }
  });
}

function powerLines({ poles, wires }: Street, { scene, ground }: Site, built: (x: number, z: number) => boolean) {
  const spots = poles.filter(([x, z]) => !built(x, z)), way = new Map<string, number>(), key = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`, lines: number[] = [];
  const HIGH = 9.1;
  for (const w of wires) for (let i = 2; i < w.length; i += 2) {
    const [ax, az, bx, bz] = [w[i - 2], w[i - 1], w[i], w[i + 1]], l = Math.hypot(bx - ax, bz - az);
    if (l < 3 || l > 130) continue;
    const px = -(bz - az) / l, pz = (bx - ax) / l, turn = Math.atan2(-pz, px), ya = ground(ax, az), yb = ground(bx, bz), sag = Math.min(1.1, l * 0.018);
    for (const k of [key(ax, az), key(bx, bz)]) if (!way.has(k)) way.set(k, turn);
    for (const [off, h] of [[-0.75, HIGH], [0, HIGH], [0.75, HIGH], [0.16, 6.6]]) {
      const at = (t: number) => [ax + (bx - ax) * t + px * off, ya + (yb - ya) * t + h - 4 * sag * t * (1 - t), az + (bz - az) * t + pz * off];
      for (let s = 0; s < 6; s++) lines.push(...at(s / 6), ...at((s + 1) / 6));
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  scene.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#23282b', transparent: true, opacity: 0.55 })));
  const p = new Pieces();
  p.add(new THREE.CylinderGeometry(0.12, 0.19, 9.7, 8).translate(0, 4.55, 0), '#aca89d');
  p.box('#6d7072', 1.8, 0.1, 0.1, 0, HIGH - 0.12, 0);
  p.box('#dfe0dc', 0.09, 0.16, 0.09, -0.75, HIGH - 0.06, 0); p.box('#dfe0dc', 0.09, 0.16, 0.09, 0.75, HIGH - 0.06, 0);
  scatter(scene, p, spots.map(([x, z]) => ({ x, y: ground(x, z), z, turn: way.get(key(x, z)) ?? 0 })));
}

function scatter(scene: THREE.Scene, p: Pieces, at: { x: number; y: number; z: number; turn: number; tint?: THREE.Color }[]) {
  const one = p.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), m = new THREE.InstancedMesh(one.geometry, one.material, at.length), o = new THREE.Object3D();
  at.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.y = q.turn; o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (q.tint) m.setColorAt(i, q.tint); });
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere();
  scene.add(m);
}

/** A parked scooter, its front along +x. White parts take the colour of the instance. */
function scooter() {
  const p = new Pieces(), wheel = (x: number) => p.add(new THREE.CylinderGeometry(0.23, 0.23, 0.1, 12).rotateX(Math.PI / 2).translate(x, 0.23, 0), '#1d1f20');
  wheel(-0.6); wheel(0.62);
  p.taper('#ffffff', [0.86, 0.34], [0.74, 0.26], 0.42, -0.42, 0.3, 0);
  p.box('#ffffff', 0.62, 0.1, 0.32, 0.12, 0.27, 0);
  p.add(new THREE.BoxGeometry(0.1, 0.72, 0.36).rotateZ(0.25).translate(0.47, 0.63, 0), '#ffffff');
  p.box('#232527', 0.78, 0.13, 0.28, -0.36, 0.71, 0);
  p.box('#232527', 0.08, 0.06, 0.66, 0.38, 0.99, 0);
  p.box('#f1e9cf', 0.06, 0.13, 0.17, 0.5, 0.86, 0);
  p.box('#b3261d', 0.05, 0.09, 0.18, -0.86, 0.62, 0);
  return p;
}

export function buildStreets(street: Street, site: Site, built: (x: number, z: number) => boolean) {
  const { scene, ground } = site, solid = new Pieces(), steel = '#c6cacb';
  const boards = signboards(street, site, solid);
  arcades(street, ground, solid);
  powerLines(street, site, built);

  const tints = ['#2b2d30', '#e9e8e4', '#7b2620', '#29435f', '#8f9497', '#3c4a3c', '#c9a23b'].map((c) => new THREE.Color(c));
  scatter(scene, scooter(), [...street.lots, ...street.curbs].flatMap((l) => parked(l).map((s) => ({ ...s, y: ground(s.x, s.z) + 0.02, tint: tints[Math.floor(chance(s.n + 17) * tints.length)] }))));
  for (const lot of street.lots) {
    const paint: Gate['paint'] = lot.rows.flatMap(([a, b]) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), px = (-(b[1] - a[1]) / l) * 1.02, pz = ((b[0] - a[0]) / l) * 1.02;
      const side = (s: number): Gate['paint'][number] => ({ line: [[a[0] + px * s, a[1] + pz * s], [b[0] + px * s, b[1] + pz * s]], w: 0.09, c: 'yellow' });
      return [side(1), side(-1), ...alongLine([a, b], STALL).map(([x, z]): Gate['paint'][number] => ({ line: [[x - px, z - pz], [x + px, z + pz]], w: 0.07 }))];
    });
    scene.add(markings({ apron: lot.p, paint }, site));
    const edge = [...lot.p, lot.p[0]];
    for (let i = 1; i < edge.length; i++) if (Math.hypot(edge[i][0] - edge[i - 1][0], edge[i][1] - edge[i - 1][1]) > 9) solid.beam('#b7b2a6', 0.22, 0.45, edge[i - 1], edge[i], ground(...edge[i - 1]) - 0.25, ground(...edge[i]) - 0.25);
  }

  for (const { at: [x, z], dir: [dx, dz], w, rails } of street.wickets) {
    const px = -dz, pz = dx, len = w * 0.56;
    if (w < 4) for (const s of [-1, 1]) {
      const cx = x + px * s * (w / 2 + 0.25), cz = z + pz * s * (w / 2 + 0.25), y = ground(cx, cz);
      solid.box('#85868a', 0.42, 1.95, 0.42, cx, y - 0.3, cz); solid.box('#a3a4a6', 0.5, 0.08, 0.5, cx, y + 1.65, cz);
    }
    for (let i = 0; i < rails; i++) {
      const s = i % 2 ? -1 : 1, off = (i - (rails - 1) / 2) * 1.3, c: Point = [x + dx * off + px * s * (w / 2 - len / 2), z + dz * off + pz * s * (w / 2 - len / 2)], y = ground(...c);
      const a: Point = [c[0] - (px * len) / 2, c[1] - (pz * len) / 2], b: Point = [c[0] + (px * len) / 2, c[1] + (pz * len) / 2];
      for (const h of [0.5, 1.02]) solid.beam(steel, 0.07, 0.07, a, b, y + h, y + h);
      for (const q of [a, c, b]) solid.add(new THREE.CylinderGeometry(0.045, 0.045, 1.3, 9).translate(q[0], y + 0.44, q[1]), steel);
      solid.beam('#c8402f', 0.075, 0.075, [a[0] + (b[0] - a[0]) * 0.35, a[1] + (b[1] - a[1]) * 0.35], [a[0] + (b[0] - a[0]) * 0.65, a[1] + (b[1] - a[1]) * 0.65], y + 1.02, y + 1.02);
    }
  }
  for (const { p, c } of street.sheds) {
    const y = ground(...p[0]);
    solid.add(slab(p, 0.1).translate(0, y + 2.6, 0), c);
    for (const [ax, az] of alongLine([...p, p[0]], 4.4)) solid.box('#8d918f', 0.1, 2.9, 0.1, ax, y - 0.3, az);
  }
  scene.add(solid.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), boards.mesh);
  return { night(n: number) { boards.material.emissiveIntensity = 0.05 + n * 0.85; } };
}
