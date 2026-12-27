import * as THREE from 'three';
import { inRing, Pieces, slab, hedge, alongLine, type Point, type Site } from './gates';

/* The waffle shop in front of the management building: two shipping containers on a timber deck,
   with steps down to the road. Shapes come from data/ncu/cafe.json, in metres in the campus frame. */
interface Box { x: number; z: number; w: number; d: number; h: number }
export interface Cafe {
  name: string; aliases: string[]; note: string; x: number; z: number; stand: Point; dist: number; from: Point;
  /** Height of one step; the deck is one riser above the top step. */
  rise: number; deck: Point[]; steps: Point[][];
  /** The container that sells, and the one with seats inside. */
  shop: Box; room: Box; fence: Point[]; tables: Point[]; bin: Point; lamp: Point; hedges: Point[][];
  trees: [number, number, 0 | 1, number][];
}
type Ground = Site['ground'];
interface Lamp { map: THREE.Texture; x: number; z: number; w: number; h: number }

export const boxRing = ({ x, z, w, d }: Box): Point[] => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];

/** Things on the deck that a walker goes around: the fence, and tables with their chairs. */
export const cafeStops = ({ fence, tables, bin }: Cafe) => ({ lines: [fence], spots: [...tables.map((t) => [...t, 0.95] as const), [...bin, 0.4] as const] });

const levels = (c: Cafe, ground: Ground) => {
  const foot = Math.max(...c.steps[c.steps.length - 1].map((p) => ground(...p)));
  return { top: foot + c.rise * (c.steps.length + 1), step: (i: number) => foot + c.rise * (c.steps.length - i) };
};

/** Height of the timber at a place, or undefined beside it. */
export function cafeFloor(c: Cafe, ground: Ground) {
  const { top, step } = levels(c, ground);
  return (x: number, z: number): number | undefined => {
    if (inRing([x, z], c.deck)) return top;
    const i = c.steps.findIndex((s) => inRing([x, z], s));
    return i < 0 ? undefined : step(i);
  };
}

const WHITE = '#e9e7e1', RIB = '#dcdad4', WOOD = '#b48a55', TAUPE = '#a99488', DARK = '#23282a';

function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Weathered boards running east to west, 15 cm each; the picture covers 2.4 m. */
const planks = () => picture(512, 512, (g) => {
  let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 16; i++) {
    const y = i * 32, v = 128 + r() * 30;
    g.fillStyle = `rgb(${v + 18},${v - 2},${v - 22})`; g.fillRect(0, y, 512, 32);
    for (let k = 0; k < 26; k++) { g.fillStyle = r() < 0.5 ? 'rgba(70,45,30,.13)' : 'rgba(235,220,200,.12)'; g.fillRect(r() * 512, y + r() * 30, 40 + r() * 190, 1 + r() * 2); }
    g.fillStyle = 'rgba(38,26,18,.8)'; g.fillRect(0, y, 512, 3); g.fillRect(((i * 197) % 512), y, 3, 32);
  }
});

function waffle(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#d99a4e'; g.fill(); g.clip();
  g.strokeStyle = '#b97733'; g.lineWidth = r * 0.12;
  for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(x + k * r * 0.4, y - r); g.lineTo(x + k * r * 0.4, y + r); g.moveTo(x - r, y + k * r * 0.4); g.lineTo(x + r, y + k * r * 0.4); g.stroke(); }
  g.restore();
}

const signText = () => picture(160, 592, (g) => {
  g.fillStyle = TAUPE; g.fillRect(0, 0, 160, 592);
  g.strokeStyle = g.fillStyle = '#f7f3ec'; g.lineWidth = 5; g.lineJoin = 'round';
  g.beginPath(); g.arc(80, 128, 40, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(56, 128); g.lineTo(80, 106); g.lineTo(104, 128); g.moveTo(64, 124); g.lineTo(64, 148); g.lineTo(96, 148); g.lineTo(96, 124); g.stroke();
  g.font = '700 58px "PingFang TC","Microsoft JhengHei",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...'小木屋鬆餅'].forEach((t, i) => g.fillText(t, 80, 222 + i * 68));
});

const mural = () => picture(512, 512, (g) => {
  g.fillStyle = '#f2ead9'; g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#e7c98f'; g.fillRect(0, 390, 512, 122);
  waffle(g, 150, 330, 96); waffle(g, 352, 352, 110); waffle(g, 262, 190, 70);
  g.fillStyle = '#c4573f'; for (const [x, y] of [[262, 118], [330, 236], [186, 226]]) { g.beginPath(); g.arc(x, y, 20, 0, 7); g.fill(); }
});

/** Steel ribs along a wall from a to b (metres along it), leaving out the openings. */
function ribs(p: Pieces, along: 'x' | 'z', from: number, to: number, face: number, y: number, h: number, holes: [number, number, number, number][] = []) {
  for (let u = from + 0.2; u < to - 0.1; u += 0.28) {
    const hole = holes.find(([a, b]) => u > a - 0.08 && u < b + 0.08), runs = hole ? [[0.14, hole[2]], [hole[3], h - 0.14]] : [[0.14, h - 0.14]];
    for (const [lo, hi] of runs) if (hi - lo > 0.1) along === 'x' ? p.box(RIB, 0.14, hi - lo, 0.05, u, y + lo, face) : p.box(RIB, 0.05, hi - lo, 0.14, face, y + lo, u);
  }
}

/** Corner posts and the beams between them. */
function frame(p: Pieces, b: Box, y: number) {
  for (const [x, z] of boxRing(b)) p.box(WHITE, 0.16, b.h, 0.16, x, y, z);
  for (const up of [0, b.h - 0.14]) {
    for (const s of [-1, 1]) { p.box(WHITE, b.w, 0.14, 0.12, b.x, y + up, b.z + (s * b.d) / 2); p.box(WHITE, 0.12, 0.14, b.d, b.x + (s * b.w) / 2, y + up, b.z); }
  }
}

/** A thin flat roof held a little above the container. */
function roof(p: Pieces, b: Box, y: number, side: number, front: number) {
  p.box('#6b6d6c', b.w - 0.5, 0.12, b.d - 0.5, b.x, y + b.h, b.z);
  p.box('#f3f2ee', b.w + side * 2, 0.15, b.d + side + front, b.x, y + b.h + 0.12, b.z + (front - side) / 2);
}

function shop(c: Cafe, y: number, p: Pieces, glass: Pieces, lights: Pieces) {
  const b = c.shop, west = b.x - b.w / 2, front = b.z + b.d / 2, X = (u: number) => west + u;
  p.box(WHITE, b.w - 0.04, b.h - 0.04, b.d - 0.04, b.x, y + 0.02, b.z);
  frame(p, b, y); roof(p, b, y, 0.65, 1.1);
  ribs(p, 'x', west, west + b.w, front, y, b.h, [[X(0.5), X(1.68), 0, 2.28], [X(2.02), X(5.38), 0.98, 2.3]]);
  ribs(p, 'x', west, west + b.w, b.z - b.d / 2, y, b.h);
  ribs(p, 'z', b.z - b.d / 2, front, west, y, b.h);
  // The doors at the far end keep their locking bars.
  for (const s of [-0.9, -0.35, 0.35, 0.9]) p.box('#cfcdc6', 0.05, b.h - 0.3, 0.05, west + b.w + 0.04, y + 0.15, b.z + s);
  p.box('#b9b7b0', 0.02, b.h - 0.2, 0.03, west + b.w + 0.01, y + 0.1, b.z);
  // Wash basin and sliding door, then the menu, then the counter.
  p.box('#d3d0c8', 0.52, 2.1, 0.04, X(0.86), y + 0.1, front + 0.01); p.box('#fbfaf6', 0.48, 0.62, 0.2, X(0.86), y + 0.12, front + 0.08);
  for (const u of [0.56, 1.64]) p.box(WOOD, 0.07, 2.2, 0.1, X(u), y + 0.06, front + 0.03);
  p.box(WOOD, 1.15, 0.07, 0.1, X(1.1), y + 2.2, front + 0.03);
  p.box('#5a93b8', 0.4, 1.2, 0.04, X(1.86), y + 0.85, front + 0.05); p.box('#f2efe6', 0.4, 0.16, 0.045, X(1.86), y + 1.89, front + 0.05);
  glass.box('#2b2f2e', 3.2, 1.2, 0.05, X(3.7), y + 1.04, front + 0.01);
  for (const u of [2.08, 5.32]) p.box(WOOD, 0.08, 1.34, 0.12, X(u), y + 0.98, front + 0.04);
  p.box(WOOD, 3.32, 0.08, 0.12, X(3.7), y + 2.24, front + 0.04); p.box('#c79c63', 3.4, 0.06, 0.42, X(3.7), y + 1, front + 0.2);
  for (const [color, u, up, w, h] of [['#e8c33d', 3.62, 1.62, 0.22, 0.22], ['#f3f0e6', 3.95, 1.68, 0.34, 0.24], ['#e9dcc4', 4.3, 1.5, 0.28, 0.36], ['#e6a15c', 5, 1.1, 0.36, 0.4], ['#f3f0e6', 3.15, 1.12, 0.24, 0.2]] as const) p.box(color, w, h, 0.02, X(u), y + up, front + 0.05);
  for (const u of [2.45, 3.35]) { p.box(DARK, 0.36, 0.17, 0.08, X(u), y + 2.36, front + 0.08); lights.box('#e0402c', 0.24, 0.08, 0.02, X(u), y + 2.4, front + 0.13); }
  for (const u of [0.3, 5.7]) { p.box('#d8cfbd', 0.12, 0.22, 0.12, X(u), y + 2, front + 0.08); lights.box('#ffd9a0', 0.1, 0.03, 0.1, X(u), y + 1.97, front + 0.08); }
  lights.box('#ffdfae', 4.6, 0.03, 0.05, b.x, y + b.h + 0.08, front + 0.5);
}

function room(c: Cafe, y: number, p: Pieces, clear: Pieces, lights: Pieces) {
  const b = c.room, north = b.z - b.d / 2, south = b.z + b.d / 2;
  p.box('#a9825a', b.w, 0.07, b.d, b.x, y, b.z); p.box(WHITE, b.w - 0.05, 0.08, b.d - 0.05, b.x, y + b.h - 0.1, b.z);
  for (const z of [north, south]) p.box(WHITE, b.w - 0.04, b.h - 0.06, 0.07, b.x, y + 0.03, z);
  frame(p, b, y); roof(p, b, y, 0.4, 0.4);
  ribs(p, 'x', b.x - b.w / 2, b.x + b.w / 2, north - 0.02, y, b.h);
  for (const s of [-1, 1]) {
    const x = b.x + (s * b.w) / 2;
    for (let i = 0; i < 5; i++) p.box(WOOD, 0.1, b.h - 0.28, 0.1, x, y + 0.14, north + 0.12 + (i * (b.d - 0.24)) / 4);
    p.box(WOOD, 0.1, 0.1, b.d - 0.2, x, y + b.h - 0.32, b.z); p.box(WOOD, 0.1, 0.1, b.d - 0.2, x, y + 0.13, b.z);
    clear.box('#b7c6c4', 0.02, b.h - 0.55, b.d - 0.3, x, y + 0.23, b.z);
  }
  for (const z of [-1.7, 0.2, 1.8]) { round(p, b.x - 0.45, y + 0.07, b.z + z, 0.32, WOOD); chair(p, b.x + 0.35, y + 0.07, b.z + z, Math.PI / 2, '#5b3f2f'); }
  lights.box('#ffdfae', 0.12, 0.03, b.d - 1, b.x, y + b.h - 0.14, b.z);
}

function round(p: Pieces, x: number, y: number, z: number, r: number, top: string) {
  p.add(new THREE.CylinderGeometry(r, r, 0.035, 20).translate(x, y + 0.72, z), top);
  p.add(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 8).translate(x, y + 0.36, z), '#2c2f30');
  p.add(new THREE.CylinderGeometry(0.2, 0.24, 0.03, 14).translate(x, y + 0.02, z), '#2c2f30');
}

/** A bistro chair facing along `turn`. */
function chair(p: Pieces, x: number, y: number, z: number, turn: number, color: string) {
  const put = (g: THREE.BufferGeometry, c: string) => p.add(g.rotateY(turn).translate(x, y, z), c);
  put(new THREE.BoxGeometry(0.44, 0.04, 0.42).translate(0, 0.43, 0), color);
  put(new THREE.BoxGeometry(0.44, 0.34, 0.035).rotateX(-0.16).translate(0, 0.68, 0.22), color);
  for (const s of [-0.23, 0.23]) {
    put(new THREE.BoxGeometry(0.03, 0.03, 0.44).translate(s, 0.63, 0.02), '#33302f');
    for (const t of [-0.18, 0.2]) put(new THREE.BoxGeometry(0.028, t < 0 ? 0.63 : 0.84, 0.028).translate(s, t < 0 ? 0.315 : 0.42, t), '#33302f');
  }
}

function lantern(p: Pieces, lights: Pieces, x: number, y: number, z: number) {
  const iron = '#39474a';
  p.add(new THREE.CylinderGeometry(0.16, 0.2, 0.34, 12).translate(x, y + 0.17, z), iron);
  p.add(new THREE.CylinderGeometry(0.045, 0.07, 3, 10).translate(x, y + 1.6, z), iron);
  p.box(iron, 0.8, 0.05, 0.05, x, y + 2.72, z);
  for (const s of [-0.36, 0.36]) {
    lights.taper('#ffe2a6', [0.15, 0.15], [0.26, 0.26], 0.34, x + s, y + 2.8, z);
    p.taper(iron, [0.32, 0.32], [0.06, 0.06], 0.16, x + s, y + 3.14, z); p.box(iron, 0.17, 0.05, 0.17, x + s, y + 2.76, z);
  }
}

export function buildCafe(c: Cafe, { scene, ground }: Pick<Site, 'scene' | 'ground'>, lamp: Lamp) {
  const { top, step } = levels(c, ground), dark = { value: 0 };
  const solid = new Pieces(), glass = new Pieces(), clear = new Pieces(), lights = new Pieces();
  const boards = new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.85 });
  boards.map!.wrapS = boards.map!.wrapT = THREE.RepeatWrapping;
  // Street light falls on the boards as it does on the ground around them.
  boards.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { lampT: { value: lamp.map }, dark });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 lq;').replace('#include <begin_vertex>', `#include <begin_vertex>\nlq=vec2((position.x-(${lamp.x.toFixed(1)}))/${lamp.w.toFixed(1)},1.-(position.z-(${lamp.z.toFixed(1)}))/${lamp.h.toFixed(1)});`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 lq;uniform sampler2D lampT;uniform float dark;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*texture2D(lampT,lq).rgb*dark*1.05;');
  };
  const floor = (ring: Point[], y: number) => {
    solid.add(slab(ring, 1.2).translate(0, y - 1.2, 0), '#5c4236');
    const s = new THREE.Shape();
    ring.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y + 0.012, 0), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2.4, p.getZ(i) / 2.4);
    const m = new THREE.Mesh(g, boards);
    m.receiveShadow = true;
    scene.add(m);
  };
  floor(c.deck, top);
  c.steps.forEach((s, i) => floor(s, step(i)));

  shop(c, top, solid, glass, lights);
  room(c, top, solid, clear, lights);
  const [a, b] = c.fence, l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(l / 0.13);
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; solid.box(i % 3 ? '#b06f3b' : '#a4632f', 0.115, 2.05, 0.05, a[0] + (b[0] - a[0]) * t, top, a[1] + (b[1] - a[1]) * t); }
  solid.beam('#8f5a2e', 0.09, 0.09, a, b, top + 2.05, top + 2.05);
  c.tables.forEach(([x, z], i) => {
    round(solid, x, top, z, 0.44, '#43534f');
    for (let k = 0; k < 4; k++) { const t = i * 0.7 + (k * Math.PI) / 2; chair(solid, x + Math.sin(t) * 0.78, top, z + Math.cos(t) * 0.78, t, (i + k) % 5 ? '#54443e' : '#a9834f'); }
  });
  solid.taper('#25292a', [0.44, 0.44], [0.54, 0.54], 0.95, c.bin[0], top, c.bin[1]);
  lantern(solid, lights, c.lamp[0], top, c.lamp[1]);
  for (const [x, z] of c.trees) if (inRing([x, z], c.deck)) solid.add(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 16).translate(x, top + 0.01, z), '#33261d');
  c.hedges.forEach((h, j) => { const p = alongLine(h, 1.6); for (let i = 1; i < p.length; i++) solid.add(hedge(p[i - 1][0], ground(...p[i - 1]), p[i - 1][1], Math.atan2(-(p[i][1] - p[i - 1][1]), p[i][0] - p[i - 1][0]), i + j * 7), i % 3 ? '#8aa646' : '#9ab351'); });

  const glassM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#ffcf94', emissiveIntensity: 0 });
  const lightM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#ffffff' });
  lightM.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=vColor.rgb;'); };
  const pane = clear.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, transparent: true, opacity: 0.22, depthWrite: false }));
  pane.castShadow = false;
  scene.add(solid.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), glass.mesh(glassM), pane, lights.mesh(lightM));
  const signs: THREE.MeshStandardMaterial[] = [];
  const panel = (map: THREE.Texture, w: number, h: number, x: number, y: number, z: number) => { const face = new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: '#ffe6c4', emissiveMap: map, emissiveIntensity: 0 }), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face); signs.push(face); m.position.set(x, y + h / 2, z); m.receiveShadow = true; scene.add(m); };
  panel(signText(), 0.57, 2.1, c.shop.x - c.shop.w / 2 + 1.34, top + 0.1, c.shop.z + c.shop.d / 2 + 0.045);
  panel(mural(), 2.1, 2.1, c.room.x, top + 0.25, c.room.z + c.room.d / 2 + 0.05);
  return { night(n: number) { dark.value = n; for (const s of signs) s.emissiveIntensity = n * 0.4; glassM.emissiveIntensity = n * 0.8; lightM.emissiveIntensity = 0.12 + n * 1.5; } };
}
