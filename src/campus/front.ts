import * as THREE from 'three';
import { alongLine, Pieces, type Point, type Site, slab } from './gates';

/* The oval lawn in front of the main gate: 中央大學 written in clipped yellow hedge for whoever comes up the road,
   the stone emblem in the middle, and a hedge with round bushes all the way round.
   Data in data/ncu/landmarks.json under `oval`, traced from the 2024 aerial photo, in metres in the campus frame. */
export interface Hedge { /** Strokes: a line and how wide the hedge on it is. */ lines: [Point[], number][]; h: number }
export interface Oval {
  /** The kerb round the lawn. */
  kerb: Point[]; hedges: Hedge[];
  /** Round bushes along a line, and the low stone edge behind them. */
  balls: { p: Point[]; step: number; r: number }; edge: Point[];
  /** Three corners of the stone emblem; the last one points down the road. */
  emblem: [Point, Point, Point];
  board: { at: Point; dir: Point };
  /** Road signs: place, which way they face, and which sign. */
  signs: [number, number, number, number, 'stop' | 'round' | 'slope'][];
}

const TOP = new THREE.Color('#c3c24a'), SIDE = new THREE.Color('#6d7a2c');
const noise = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

/** How far a point is inside the hedge, in metres; below zero is outside. */
export function depthIn(lines: Hedge['lines'], x: number, z: number): number {
  let best = -Infinity;
  for (const [line, w] of lines) for (let i = Math.min(1, line.length - 1); i < line.length; i++) {
    const [ax, az] = line[Math.max(0, i - 1)], dx = line[i][0] - ax, dz = line[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.max(best, w / 2 - Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** A clipped hedge as one skin over a fine grid: steep sides, a flat top with an uneven, leafy surface. */
function clipped({ lines, h }: Hedge, ground: Site['ground'], step: number) {
  const pad = Math.max(...lines.map(([, w]) => w)) / 2 + step * 2, all = lines.flatMap(([l]) => l), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const x0 = Math.min(...xs) - pad, z0 = Math.min(...zs) - pad, nx = Math.ceil((Math.max(...xs) + pad - x0) / step) + 1, nz = Math.ceil((Math.max(...zs) + pad - z0) / step) + 1;
  const deep = new Float32Array(nx * nz).fill(-1), at = new Int32Array(nx * nz).fill(-1);
  // Each piece of a stroke only looks at the grid around itself.
  for (const [line, w] of lines) for (let i = Math.min(1, line.length - 1); i < line.length; i++) {
    const a = line[Math.max(0, i - 1)], b = line[i], r = w / 2 + step * 1.5, one: Hedge['lines'] = [[[a, b], w]];
    for (let v = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - z0) / step)); v < nz && z0 + v * step < Math.max(a[1], b[1]) + r; v++)
      for (let u = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r - x0) / step)); u < nx && x0 + u * step < Math.max(a[0], b[0]) + r; u++) deep[v * nx + u] = Math.max(deep[v * nx + u], depthIn(one, x0 + u * step, z0 + v * step));
  }
  const pos: number[] = [], col: number[] = [], index: number[] = [], c = new THREE.Color();
  const vertex = (k: number) => {
    if (at[k] < 0) {
      const u = k % nx, v = Math.floor(k / nx), n = noise(u, v), m = noise(v + 0.5, u), t = Math.min(1, Math.max(0, deep[k] / 0.26)), x = x0 + u * step + (n - 0.5) * step * 0.45, z = z0 + v * step + (m - 0.5) * step * 0.45;
      at[k] = pos.length / 3;
      pos.push(x, ground(x, z) + (t > 0 ? h * (1 - (1 - t) ** 2) * (0.92 + n * 0.14) : -0.15), z);
      c.lerpColors(SIDE, TOP, Math.min(1, t * 0.72 + m * 0.4)).multiplyScalar(0.82 + n * 0.3).toArray(col, col.length);
    }
    return at[k];
  };
  for (let v = 0; v + 1 < nz; v++) for (let u = 0; u + 1 < nx; u++) {
    const k = v * nx + u;
    if (Math.max(deep[k], deep[k + 1], deep[k + nx], deep[k + nx + 1]) <= 0) continue;
    const [p, q, r, s] = [k, k + 1, k + nx, k + nx + 1].map(vertex);
    index.push(p, r, q, q, r, s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/** The university's triangle, laid on the slope in grey stone: a raised rim, bars across it and a square seal. */
function emblem([a, b, tip]: Oval['emblem'], ground: Site['ground'], solid: Pieces) {
  const on = (g: THREE.BufferGeometry) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + ground(p.getX(i), p.getZ(i))); g.computeVertexNormals(); return g; };
  const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], half: Point = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2];
  /** `t` from the wide side to the tip, `s` from one edge to the other. */
  const at = (t: number, s: number): Point => [mid[0] + (tip[0] - mid[0]) * t + half[0] * s * (1 - t), mid[1] + (tip[1] - mid[1]) * t + half[1] * s * (1 - t)];
  const bar = (p: Point, q: Point, w: number, up: number, c: string) => solid.beam(c, w, 0.16, p, q, ground(...p) + up, ground(...q) + up);
  solid.add(on(slab([a, b, tip], 1).translate(0, -0.58, 0)), '#8f8e87');
  for (const [p, q] of [[at(0.03, -0.96), at(0.03, 0.96)], [at(0.03, 0.96), at(0.95, 0)], [at(0.95, 0), at(0.03, -0.96)]]) bar(p, q, 0.5, 0.38, '#b0aea5');
  for (const t of [0.13, 0.22, 0.31, 0.4, 0.49, 0.58, 0.67]) for (const s of [-1, 1]) if (t > 0.5) { if (s > 0) bar(at(t, -0.62), at(t, 0.62), 0.34, 0.36, '#a5a39a'); } else bar(at(t, s * 0.4), at(t, s * 0.8), 0.34, 0.36, '#a5a39a');
  // The seal, square on the ground however narrow the triangle gets.
  const l = Math.hypot(...half), n: Point = [half[0] / l, half[1] / l], u = Math.hypot(tip[0] - mid[0], tip[1] - mid[1]), d: Point = [(tip[0] - mid[0]) / u, (tip[1] - mid[1]) / u], c = at(0.27, 0), sq = (r: number) => ([[-r, -r], [-r, r], [r, r], [r, -r], [-r, -r]] as Point[]).map(([i, j]): Point => [c[0] + d[0] * i + n[0] * j, c[1] + d[1] * i + n[1] * j]);
  for (const r of [1.9, 1.25, 0.6]) { const p = sq(r); for (let i = 1; i < 5; i++) bar(p[i - 1], p[i], 0.3, 0.37, r > 1 && r < 1.5 ? '#76756f' : '#b4b2a8'); }
  for (const s of [-0.75, -0.25, 0.25, 0.75]) { const p = at(-0.01, s); solid.box('#a19f96', 0.6, 0.3, 0.6, p[0], ground(...p) + 0.36, p[1]); }
}

function roadSign(x: number, z: number, dir: Point, kind: Oval['signs'][number][4], ground: Site['ground'], solid: Pieces) {
  const y = ground(x, z), turn = Math.atan2(dir[0], dir[1]), face = (g: THREE.BufferGeometry, out: number, up: number, c: string) => solid.add(g.rotateX(Math.PI / 2).translate(0, up, out).rotateY(turn).translate(x, y, z), c);
  solid.add(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 8).translate(x, y + 1.3, z), '#5b4a40');
  if (kind === 'stop') {
    face(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 28), 0.05, 2.35, '#c4352b'); face(new THREE.CylinderGeometry(0.27, 0.27, 0.03, 28), 0.065, 2.35, '#2f55a0');
    solid.add(new THREE.BoxGeometry(0.07, 0.6, 0.02).rotateZ(0.78).translate(0, 2.35, 0.085).rotateY(turn).translate(x, y, z), '#c4352b');
  } else {
    // A three-sided disc is a triangle; one corner has to point up.
    face(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 3).rotateY(Math.PI), 0.05, 2.25, '#c4352b'); face(new THREE.CylinderGeometry(0.33, 0.33, 0.03, 3).rotateY(Math.PI), 0.066, 2.25, '#f1f0ea');
    if (kind === 'round') solid.add(new THREE.TorusGeometry(0.1, 0.028, 6, 18).translate(0, 2.23, 0.088).rotateY(turn).translate(x, y, z), '#1f2122');
    else solid.add(new THREE.BoxGeometry(0.26, 0.05, 0.02).rotateZ(-0.6).translate(0, 2.2, 0.088).rotateY(turn).translate(x, y, z), '#1f2122');
  }
  solid.add(new THREE.BoxGeometry(0.2, 0.42, 0.02).translate(0, 1.62, 0.05).rotateY(turn).translate(x, y, z), '#e9e8e2');
}

/** The white board by the road: the name of the university, and boards below it that are too small to read from here. */
function nameBoard({ at: [x, z], dir }: Oval['board'], ground: Site['ground'], solid: Pieces) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 768;
  const g = c.getContext('2d')!, pill = (y: number, w: number, h: number) => { g.fillStyle = '#f1f1ec'; g.beginPath(); g.roundRect(384 - w / 2, y, w, h, h / 2); g.fill(); g.lineWidth = 5; g.strokeStyle = '#a9b0b3'; g.stroke(); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#d9a63a'; g.beginPath(); g.moveTo(314, 14); g.lineTo(454, 14); g.lineTo(384, 122); g.closePath(); g.fill(); g.fillStyle = '#2b4a78'; g.beginPath(); g.moveTo(340, 30); g.lineTo(428, 30); g.lineTo(384, 98); g.closePath(); g.fill();
  pill(118, 700, 132); g.fillStyle = '#27313c'; g.font = '700 64px "PingFang TC","Microsoft JhengHei",serif'; g.fillText('國立中央大學', 384, 168); g.font = '600 30px Georgia,serif'; g.fillText('National Central University', 384, 222);
  for (let i = 0; i < 5; i++) { const y = 264 + i * 100; pill(y, 716, 84); g.fillStyle = '#c4443a'; g.beginPath(); g.arc(72, y + 42, 26, 0, 7); g.fill(); g.fillStyle = '#5c666e'; g.fillRect(130, y + 22, 430 + (i * 53) % 90, 16); g.fillRect(130, y + 50, 330 + (i * 71) % 150, 9); g.fillStyle = i === 3 ? '#2f6db0' : '#c4443a'; g.fillRect(668, y + 20, 44, 44); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.3), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.6, side: THREE.DoubleSide })), y = ground(x, z), turn = Math.atan2(dir[0], dir[1]);
  m.position.set(x, y + 2.75, z); m.rotation.y = turn; m.castShadow = true;
  for (const s of [-0.85, 0.85]) solid.add(new THREE.CylinderGeometry(0.07, 0.07, 3.9, 10).translate(s, 1.95, -0.1).rotateY(turn).translate(x, y, z), '#6f7476');
  return m;
}

export function buildOval(oval: Oval, { scene, ground, small }: Site) {
  const solid = new Pieces(), leaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  for (const h of oval.hedges) { const m = new THREE.Mesh(clipped(h, ground, small ? 0.42 : 0.28), leaf); m.castShadow = m.receiveShadow = true; scene.add(m); }
  for (const [line, c, w, h] of [[[...oval.kerb, oval.kerb[0]], '#a86a5a', 0.28, 0.17], [oval.edge, '#7f7d73', 0.3, 0.24]] as [Point[], string, number, number][]) {
    const p = alongLine(line, 2.4);
    for (let i = 1; i < p.length; i++) if (Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) > 0.05) solid.beam(c, w, h + 0.3, p[i - 1], p[i], ground(...p[i - 1]) - 0.3, ground(...p[i]) - 0.3);
  }
  const ball = new THREE.IcosahedronGeometry(1, small ? 2 : 3), v = ball.attributes.position, tint = new Float32Array(v.count * 3), dark = new THREE.Color('#2f5329'), light = new THREE.Color('#5c8a45'), c = new THREE.Color();
  for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i), n = Math.sin(x * 9 + z * 7) * Math.cos(y * 8 + x * 5), k = 1 + 0.05 * n; v.setXYZ(i, x * k, y * k, z * k); c.lerpColors(dark, light, Math.min(1, Math.max(0, 0.45 + y * 0.45 + n * 0.2))).toArray(tint, i * 3); }
  ball.setAttribute('color', new THREE.BufferAttribute(tint, 3)); ball.computeVertexNormals();
  const at = alongLine(oval.balls.p, oval.balls.step), m = new THREE.InstancedMesh(ball, leaf, at.length), o = new THREE.Object3D();
  at.forEach(([x, z], i) => { const s = oval.balls.r * (0.86 + noise(i, 3) * 0.28); o.position.set(x, ground(x, z) + s * 0.62, z); o.rotation.y = noise(i, 7) * 6; o.scale.set(s, s * 0.88, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m);
  emblem(oval.emblem, ground, solid);
  for (const [x, z, dx, dz, kind] of oval.signs) roadSign(x, z, [dx, dz], kind, ground, solid);
  scene.add(nameBoard(oval.board, ground, solid), solid.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
}
