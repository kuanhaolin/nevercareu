import * as THREE from 'three';
import { alongLine, type Gate, markings, Pieces, type Point, type Site, slab } from './gates';
import { buildOutskirts, type Prop } from './outskirts';

/* The streets around the campus: shop signs and arcades, power lines, motorcycle parks and the small
   gates for people on foot. Built by tools/campus/build.py, in metres in the campus frame. */
export interface Lot { name: string; aliases?: string[]; note: string; x: number; z: number; stand: Point; from?: Point; p: Point[]; rows: [Point, Point][]; fill: number }
/** Rows of parked motorcycles; `along` when they stand nose to tail against a wall. */
export type Row = Pick<Lot, 'rows' | 'fill'> & { along?: boolean; /** Bicycles, standing at a slant. */ bikes?: boolean; /** Cars side by side. */ cars?: boolean };
/** A fence or wall along a yard. */
export interface Yard { p: Point[]; h: number; kind: 'tin' | 'wall' | 'planks' | 'rail' | 'arm' | 'concrete' | 'mesh' | 'brick' | 'bricks' | 'timber' | 'block' | 'post'; c?: string; /** Barbed wire on top. */ wire?: 1 }
/** One house as photos show it, from one point on the wall to another. */
export interface Face {
  p: [Point, Point]; tile?: string;
  /** What the ground floor is: a shutter, glass, a food stall, an open arcade, claw machines, boards, a bare wall, windows above a low wall, a door and a window, or a bright room with shelves of parcels. */
  front?: 'shutter' | 'glass' | 'stall' | 'open' | 'claw' | 'wood' | 'wall' | 'low' | 'door' | 'shelf';
  /** Colour of that front. */
  c?: string;
  /** Awning: one colour, two for stripes, none for no awning. */
  cover?: string[];
  /** Colour of the sheet metal storey on top. */
  top?: string;
  /** A wooden platform before the door; black diamonds on the wall. */
  deck?: 1; gems?: 1;
}
export interface Street {
  /** Name, middle of the sign on the wall, which way the wall faces, width, storey (-1: only the sign that sticks out over the street). */
  signs: [string, number, number, number, number, number, number][];
  /** Colours seen on houses without a sign, on the wall itself. */
  tiles: [string, number, number][];
  /** Both ends of a shop wall, which way it faces, metres from there to the asphalt, which building it is, and 1 for a home without a shop. */
  fronts: [number, number, number, number, number, number, number, number, number?][];
  poles: Point[]; wires: number[][]; lots: Lot[];
  /** Motorcycles left along a kerb, outside any car park. */
  curbs: Row[];
  wickets: { at: Point; dir: Point; w: number; rails: number }[]; sheds: { p: Point[]; c: string }[];
  lines: Rule[]; paint: { line: Point[]; w: number; c: Ink }[]; walls: Yard[];
  /** Small temples: middle, width, depth, turn. */
  temples: { x: number; z: number; w: number; d: number; turn: number }[];
  trees: [number, number, 0 | 1, number][];
  faces: Face[];
  /** Potted plants: place and size. */
  pots: [number, number, number][];
  props: Prop[];
  /** Patches of trees, each with the share of pines; planted by scene.js. */
  groves: { p: Point[]; pine: number }[];
  /** Wild bushes along a line: size, line. */
  bushes: [number, Point[]][];
}

const STALL = 0.92, SCALE = 88, TALL = 0.9;
/** The same number between 0 and 1 for the same seed, so nothing jumps between visits. */
export const chance = (seed: number) => { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/** Where motorcycles stand: along each row, some stalls left empty. */
export function parked({ rows, fill, along, bikes, cars }: Row): { x: number; z: number; turn: number; n: number; half: number; wide: number }[] {
  const [half, wide] = cars ? [1.9, 1.5] : [0.6, 0.7];
  return rows.flatMap(([a, b], r) => {
    const stalls = alongLine([a, b], along ? (cars ? 5.2 : 2.1) : bikes ? 0.62 : cars ? 2.6 : STALL).slice(0, -1), turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + (along ? 0 : bikes ? 0.85 : Math.PI / 2);
    return stalls.flatMap(([x, z], i) => {
      const n = r * 1000 + i, t = 0.5 / stalls.length;
      return chance(n + rows[0][0][0]) < fill ? [{ x: x + (b[0] - a[0]) * t, z: z + (b[1] - a[1]) * t, turn: turn + (chance(n + 5) - 0.5) * (cars ? 0.05 : 0.16) + (chance(n + 9) < 0.12 ? Math.PI : 0), n, half, wide }] : [];
    });
  });
}

const BOARDS = [['#c5392c', '#fff6e6'], ['#f0c23b', '#7a1f16'], ['#1f7a4c', '#fdf8e8'], ['#f5f1e6', '#b3271e'], ['#22548c', '#ffffff'], ['#2a2a2c', '#f3cf62'], ['#dd7328', '#fffaf0'], ['#efe4cb', '#5a3520']];
/** What photos of a shop show: the colours of its sign, stripes along the foot of it, the tiles of its house, and its awning (two colours: striped). */
interface Look { back: string; ink: string; band?: string[]; tile?: string; cover?: string[] }
const look = (back: string, ink: string, tile?: string, band?: string[], cover?: string[]): Look => ({ back, ink, tile, band, cover });
const GREEN = ['#3f8a55'];
const KNOWN: [RegExp, Look][] = [
  [/7-eleven/i, look('#f6f4ec', '#12784a', '#c9c4b4', ['#e8772e', '#12784a', '#c9302c'])], [/全家/, look('#f7f8f6', '#1b6fb0', '#b9b9b6', ['#2f9a58', '#2f7fc0'])], [/^OK/i, look('#f6f5f1', '#d2262d', undefined, ['#d2262d'])],
  // 中央路, from the back gate southwards.
  [/^滿分小舖/, look('#b9b6c6', '#2b2a33', '#8d9296', ['#c8473c'], ['#6f6a66'])], [/^福泉豆花/, look('#f0d24a', '#2c5d8f', '#dfe0dd')], [/^欣德印刷/, look('#2f9bd8', '#ffffff', '#9a958c')], [/^清心福全/, look('#1f3a31', '#f2efe6', '#a5604f')],
  [/^體育用品/, look('#2b3f8e', '#e9c23c', '#8f8b80', undefined, ['#c4483c', '#efe9d8'])], [/^我家/, look('#2f7fb0', '#f3e6b0', '#8f8b80', undefined, ['#c4483c', '#efe9d8'])], [/^食間/, look('#2c4150', '#e0584a', '#d8d3c4', undefined, ['#5b463f'])],
  [/^米豆/, look('#cdbb9b', '#5a3420', '#b07a62')], [/^秘密基地/, look('#eef0ea', '#7a4a8a', '#a9a79c', undefined, ['#3b56a8', '#eef0f2'])], [/^醬泥熊/, look('#f2c32e', '#2a2320', '#8a8780', ['#2a2320'], ['#d9d3c0'])],
  [/^亞佳影印/, look('#2f4fb0', '#ffffff', '#8d5a48', undefined, ['#d8c25a', '#efe9d8'])], [/八方雲集/, look('#f3cf2e', '#1d1a17', '#a0604c', ['#c9252c'])], [/^紅樓/, look('#c23a35', '#f6e3c0', '#c9cfae')], [/^大中央/, look('#b02a33', '#efe9df', '#cdc1ac')],
  [/^迷路/, look('#f3f1ec', '#26211f', '#c9cfae', ['#5b4660'])], [/^阿米玲/, look('#d9a3a6', '#6e2130', '#d9dbd8')], [/^哈堡堡/, look('#f1f0e8', '#2b6b40', '#b0675a', ['#2f7a48'], GREEN)],
  [/^漢林大漢堡/, look('#cfbf95', '#8a5a1c', '#d4cec4', undefined, GREEN)], [/^飽咖咖/, look('#232427', '#f1f1ee', '#d4cec4', undefined, ['#4a6f9a'])], [/^花路/, look('#e79ac4', '#2a2024', '#a5493f')], [/^麥克小姐/, look('#d9d7d0', '#2a2420', '#d8d9d5')],
  [/^尚臻/, look('#2a2b2e', '#f3f1ec', '#96655a', ['#c0392f'])], [/^樂活堡/, look('#5b5870', '#e9e7ee', '#96655a')], [/^歐姆萊斯/, look('#f4e9cf', '#33251c', '#bfa67f', ['#e2953c'])], [/^美式早餐屋/, look('#8a1e2c', '#ffffff', '#bfa67f', ['#23366b'])],
  [/^新福/, look('#1d1d1f', '#f4f2ec')], [/^萊客堡/, look('#b3203c', '#ffffff', '#b4b2ab', ['#39393b'], GREEN)], [/^熊屋/, look('#f2f1ee', '#1d1c1c', '#cfcabd')], [/^粒古/, look('#c9c7cc', '#2a292b', '#cfcabd', undefined, ['#d9b3bd'])], [/^惟客/, look('#e9e2d3', '#8e3b32', '#c9bda2')],
  [/^香米/, look('#c8241f', '#ffe14d', '#a19b90')], [/^七武海/, look('#a3262b', '#ffffff', '#b8b0a0', undefined, GREEN)],
  [/重慶酸辣粉/, look('#e4e0d8', '#c9322c', '#c9c6be')], [/^初來炸到/, look('#e8791e', '#3a1a10')], [/^奇東/, look('#ece3cb', '#3a2a1c', '#a65a45', ['#d9a13c'])],
  // 民族路, 2026.
  [/^蝦皮/, look('#ee4d2d', '#ffffff')], [/^佑承/, look('#f4f4f2', '#c8282c', undefined, ['#c8282c'])], [/^烏薩騎/, look('#f3f3f0', '#1f2022')], [/^風味便當/, look('#f0e2c0', '#b3271e', undefined, ['#d98a3a'])], [/^滿分雞排/, look('#dcb98a', '#3a2416')], [/^豐米/, look('#d2302c', '#fff3dc', undefined, ['#f0dcb0', '#d2302c'])],
  [/^美豐/, look('#2f7a4c', '#fdf6d8')], [/^林爸/, look('#f4f3ee', '#1f1f20')], [/^浮競/, look('#f4f3f0', '#2b2b2e', undefined, ['#e8bf2c'])], [/^真忻/, look('#c9302c', '#ffffff')], [/^德惠行/, look('#ede6cf', '#2f7a4c', undefined, ['#2f5f9a'])],
  [/^94狂/, look('#1d1c1f', '#ee7fae')], [/^宏峻/, look('#c9302c', '#ffffff')], [/^瑞成/, look('#f2f3f1', '#2455a0')], [/^鴻順/, look('#d9d2bf', '#8a5a4a')], [/^捷創/, look('#f0c430', '#1f2326', undefined, ['#1f2326'])], [/^喬元/, look('#f3f4f2', '#2a4f94', undefined, ['#2c3f6e'])], [/^本店主打/, look('#c9302c', '#ffe9b0')],
  [/^傳統檳榔/, look('#2f6a4c', '#f3b8ae')], [/^御皇/, look('#efbf45', '#c0302a', undefined, ['#8a5a24'])], [/^國鼎/, look('#f5f3ec', '#c9302c', undefined, ['#c9302c'])], [/^瑞林/, look('#2f66b0', '#ffffff')], [/^三圓/, look('#f3f4f3', '#2455a0', undefined, ['#2455a0'])], [/^振和/, look('#cf2f2a', '#ffffff')], [/^庭園早餐/, look('#4a3528', '#f3ead8')],
  [/^檳榔/, look('#2f7a4c', '#ffe14d')], [/^正達/, look('#f0c430', '#c0302a')], [/^力天/, look('#2f5fae', '#ffffff')],
  // 宵夜街.
  [/^一品鍋/, look('#5a2f22', '#f3e3c8')], [/^Main/, look('#f4f3ee', '#24262a', undefined, ['#3f9ccb'])], [/^宵夜屋/, look('#23479b', '#f0c23b', undefined, ['#c9302c'])], [/^祐桑/, look('#f3efe6', '#b5322b')], [/^男子漢/, look('#f6f3ec', '#c9302c')],
  [/^桃園市召會/, look('#e6e2e4', '#a3262b')], [/^樵夫/, look('#efe8da', '#1d1b1a')], [/^廣東腸粉/, look('#d9cfbd', '#3a2a22')], [/^來來/, look('#cc332c', '#f6f3ee', undefined, ['#2f55a8'])], [/^饕客/, look('#6b1f1c', '#f3ead8')], [/^東東/, look('#e9dcc0', '#1f1c1a')],
  [/^超好夾/, look('#f0d42a', '#c9302c', undefined, ['#2f8a4c'])], [/^夏克/, look('#8a5a3e', '#1f1a18')], [/^臭豆腐/, look('#cfc9e2', '#8a1f2a')], [/^程饌/, look('#f0e03a', '#c9302c', undefined, ['#5d9a48'])], [/^比大爺/, look('#f3f3f1', '#23262b', undefined, ['#b5322b'])],
  // 五興路331巷.
  [/^曼尼/, look('#f2f1ed', '#1f1f1f')], [/^高冠/, look('#e9e7e3', '#2a2a2c', undefined, ['#c9402f'])], [/^傻師傅/, look('#cf3a3c', '#f6f1ec')], [/^咖哩老師/, look('#26272b', '#e6c14a')], [/^全曜/, look('#23306f', '#f1f1f4')], [/^楊滇風/, look('#1f3f94', '#f6e9df', undefined, ['#d2452f'])], [/^瑞麟/, look('#cf4a5c', '#fdf0e6', undefined, ['#f0d83a'])],
  [/^崇德/, look('#efece4', '#cc4a34')], [/^喜樂/, look('#c5322c', '#ffffff')], [/^25/, look('#232325', '#e9e6df')], [/^香煎/, look('#d98a76', '#3a2420')], [/^中央極品/, look('#2b2523', '#efece4')],
  [/^Backdoor/, look('#26282c', '#e9e6df', '#e2e2dc', undefined, ['#7fa08a'])],
  // Elsewhere.
  [/麥味登/, look('#12403b', '#f4f2ea')], [/^霸王/, look('#f4d22c', '#a3201a')], [/^韓林/, look('#d8321f', '#fff3dc')], [/^香恬園/, look('#b03358', '#fbe9e4', '#c98f8c')],
];
/** A name that is a colour is a house without a sign, of which only the tiles are known. */
const lookOf = (name: string): Look | undefined => (name[0] === '#' ? look('', '', name) : KNOWN.find(([re]) => re.test(name))?.[1]);
const boardOf = (name: string): Look => { const [back, ink] = BOARDS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % BOARDS.length]; return lookOf(name) ?? { back, ink }; };

/** Height of a storey and width of a window bay on the houses outside, as the wall shader draws them. */
const STOREY = 3.3, BAY = 3.4;
const TILES = ['#e1dfd8', '#d6d1c5', '#b4b6b3', '#a8685a', '#cdc1ac', '#dad6cc', '#c9b7a4', '#b98f84', '#a9a79c', '#d3d4bf'];
export interface House { from: number; to: number; bays: number; tile: string; seed: number; cover?: string[]; face?: Face }
/** A row of shops is a row of narrow houses, one or two windows wide, each with tiles of its own. */
export function houses(ax: number, az: number, bx: number, bz: number, signs: readonly (readonly [string, number, number, ...number[]])[], faces: readonly Face[] = []): House[] {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / BAY)), base = ax * 1.7 + az * 0.9, out: House[] = [];
  const along = ([x, z]: Point) => ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l || 1), off = ([x, z]: Point) => Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / (l || 1);
  const here = faces.filter((f) => f.p.every((q) => off(q) < 0.3)).map((f) => ({ f, s: Math.min(...f.p.map(along)), e: Math.max(...f.p.map(along)) }));
  const faceAt = (k: number) => here.find(({ s, e }) => (k + 0.5) / n > s && (k + 0.5) / n < e)?.f;
  for (let k = 0; k < n;) {
    const seed = base + k * 7.3, face = faceAt(k);
    // A house seen on a photo is as wide as it is there; the others are one or two windows wide.
    let bays = 1;
    if (face) while (k + bays < n && faceAt(k + bays) === face) bays++;
    else if (k + 1 < n && chance(seed) >= 0.55 && !faceAt(k + 1)) bays = 2;
    const from = k / n, to = (k + bays) / n;
    const mine = signs.find(([name, x, z]) => {
      const t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (l * l || 1);
      return lookOf(name)?.tile && t >= from && t < to && Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) / (l || 1) < 0.5;
    });
    let tile = Math.floor(chance(seed + 3) * TILES.length);
    if (TILES[tile] === out.at(-1)?.tile) tile = (tile + 1) % TILES.length;
    out.push({ from, to, bays, seed, tile: face?.tile ?? (mine && lookOf(mine[0])!.tile) ?? TILES[tile], cover: face?.cover ?? (mine && lookOf(mine[0])!.cover), face });
    k += bays;
  }
  return out;
}

function signboards({ signs }: Street, { ground, small }: Site, solid: Pieces) {
  const k = small ? 0.5 : 1, across = signs.filter((s) => s[6] === -1 || s[6] === 0 && (/7-eleven/i.test(s[0]) || (s[0].length < 8 && chance(s[1] + s[2]) < 0.5)));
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
    const px = w * SCALE, u = (i % 4) * CELL + 2, v = Math.floor(i / 4) * ROW + 2, { back, ink, band } = boardOf(name), h = TALL * SCALE;
    g.fillStyle = back; g.fillRect(u - 2, v - 2, px + 4, ROW);
    if (/7-eleven/i.test(name)) [['#e2703a', 0], ['#c8372d', 1], ['#1d8a56', 2]].forEach(([col, n]) => { g.fillStyle = col as string; g.fillRect(u, v + 4 + (n as number) * 6, px, 5); });
    band?.forEach((c, i) => { const part = 0.24 / band.length; g.fillStyle = c; g.fillRect(u - 2, v + h * (0.76 + i * part), px + 4, h * part + (i === band.length - 1 ? 4 : 0)); });
    g.fillStyle = ink; let size = band ? 50 : 58; font(size);
    const room = px - 22, wide = g.measureText(name).width; if (wide > room) font(size = Math.max(20, (size * room) / wide));
    g.fillText(name, u + px / 2, v + h * (band ? 0.41 : 0.5) + 3);
    if (level < 0) return;
    const y = ground(x, z) + 3.62 + level * 1.02, run: Point = [nz, -nx];
    solid.beam('#4b4d4d', 0.2, TALL + 0.08, [x + nx * 0.12 - run[0] * w * 0.5, z + nz * 0.12 - run[1] * w * 0.5], [x + nx * 0.12 + run[0] * w * 0.5, z + nz * 0.12 + run[1] * w * 0.5], y - TALL / 2 - 0.04, y - TALL / 2 - 0.04);
    quad(x + nx * 0.235, y, z + nz * 0.235, run, [nx, nz], w, TALL, [u, v, px, h]);
  });
  across.forEach(([name, x, z, nx, nz, w], i) => {
    const u = (i % PER) * 72 + 2, v = TOP + Math.floor(i / PER) * (UP + 6) + 2, { back, ink } = boardOf(name), letters = [...name.replace(/\s/g, '')], step = Math.min(58, (UP - 14) / letters.length);
    g.fillStyle = back; g.fillRect(u - 2, v - 2, 70, UP + 4); g.fillStyle = ink; font(step * 0.86);
    if (/7-eleven/i.test(name)) { ['#e2703a', '#1d8a56', '#c8372d'].forEach((c, n) => { g.fillStyle = c; g.fillRect(u - 2, v + 8 + n * 14, 70, 10); g.fillRect(u - 2, v + UP - 46 + n * 14, 70, 10); }); g.fillStyle = '#e2703a'; font(104); g.fillText('7', u + 33, v + 106); g.fillStyle = '#12784a'; font(17); g.fillText('ELEVEN', u + 33, v + 176); }
    else letters.forEach((l, n) => g.fillText(l, u + 33, v + UP / 2 + (n - (letters.length - 1) / 2) * step));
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

interface Road { w: number; p: Point[]; n?: string }
/** Two pieces of one street that meet end to end: neither is a side street of the other. */
const joined = (a: Road, b: Road) => !!a.n && a.n === b.n && [a.p[0], a.p[a.p.length - 1]].some((q) => [b.p[0], b.p[b.p.length - 1]].some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.2));
const apart = (x: number, z: number, line: Point[]) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
};

/** How the asphalt is painted inside a box (north-west and south-east corner), where photos show something else than white edges and a broken yellow centre. */
export interface Rule {
  box: [number, number, number, number];
  /** Metres from the middle of the road to the white line; the asphalt outside it is for walking and parking. Only on roads wide enough. */
  half?: number;
  /** No stopping: a red line outside the white one, or in place of it with no centre line either. */
  red?: 'beside' | 'instead';
  /** Only this side of the road is red; the other keeps its white line. */
  only?: 'north' | 'south';
  double?: boolean;
  /** A green strip for walking along the west side. */
  walk?: boolean;
  /** No lines at all, as on a zebra crossing. */
  bare?: boolean;
}
type Ink = 'white' | 'yellow' | 'red' | 'green' | 'orange' | 'pale';
/** White edge lines and a yellow broken centre line as strips on the asphalt, left out where another road joins or a gate stands. */
export function lineStrips(town: Road[], all: Road[], closed: (x: number, z: number) => boolean, rules: Rule[] = []) {
  const strips: { a: Point; b: Point; w: number; c: Ink }[] = [];
  const ruleAt = ([x, z]: Point): Partial<Rule> => Object.assign({}, ...rules.filter(({ box: [x0, z0, x1, z1] }) => x > x0 && x < x1 && z > z0 && z < z1));
  const boxed = all.map((r) => { const xs = r.p.map((q) => q[0]), zs = r.p.map((q) => q[1]), m = r.w; return { r, x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, z0: Math.min(...zs) - m, z1: Math.max(...zs) + m }; });
  for (const road of town) {
    const line = alongLine(road.p, 1.5), side = line.map((_, i): Point => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    });
    const rule = line.map(ruleAt), edge = rule.map(({ half }) => (half && road.w > half * 2 + 1 ? half : road.w / 2 - 0.3));
    const others = boxed.filter((o) => o.r !== road && !joined(o.r, road)), open = (x: number, z: number) => !closed(x, z) && !others.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && apart(x, z, o.r.p) < o.r.w / 2);
    /** One line at `off(i)` from the middle, where `on(i)`; `bridged` when a break of a step or two is drawn over and scraps are dropped. */
    const lay = (off: (i: number) => number, w: number, c: Ink, on: (i: number) => boolean, bridged = true) => {
      let run: typeof strips = [], skipped: typeof strips = [];
      const end = () => { if (!bridged || run.length > 2) strips.push(...run); run = []; skipped = []; };
      for (let i = 1; i < line.length; i++) {
        const at = (k: number): Point => [line[k][0] + side[k][0] * off(k), line[k][1] + side[k][1] * off(k)], a = at(i - 1), b = at(i);
        const free = on(i) && !rule[i].bare && Math.hypot(a[0], a[1]) < 1150;
        if (free && open((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) { run.push(...skipped, { a, b, w, c }); skipped = []; }
        // A break of a step or two is no side street: it is drawn over.
        else if (free && bridged && run.length && skipped.length < 2) skipped.push({ a, b, w, c }); else end();
      }
      end();
    };
    for (const s of [-1, 1]) {
      const red = (i: number) => rule[i].red === 'instead' && (!rule[i].only || (s * side[i][1] > 0) === (rule[i].only === 'south'));
      lay((i) => s * edge[i], 0.13, 'white', (i) => !red(i));
      lay((i) => s * edge[i], 0.13, 'red', red);
      lay((i) => s * (edge[i] + 0.2), 0.13, 'red', (i) => rule[i].red === 'beside' && road.w > 6.4);
      const wide = (i: number) => road.w / 2 - edge[i] - 0.35;
      if (road.w > 8) lay((i) => s * (edge[i] + 0.32 + wide(i) / 2), Math.max(0.1, ...rule.map((r, i) => (r.walk ? wide(i) : 0))), 'green', (i) => !!rule[i].walk && s * side[i][0] < 0);
    }
    if (road.w >= 6) {
      lay(() => 0, 0.13, 'yellow', (i) => i % 6 < 3 && !rule[i].double && rule[i].red !== 'instead', false);
      for (const s of [-1, 1]) lay(() => s * 0.14, 0.12, 'yellow', (i) => !!rule[i].double);
    }
  }
  return strips;
}

export function roadLines(town: Road[], all: Road[], ground: Site['ground'], closed: (x: number, z: number) => boolean, lamp: { map: THREE.Texture; x: number; z: number; w: number; h: number }, rules: Rule[], extra: Street['paint'] = []) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], white = new THREE.Color('#e4e3db'), yellow = new THREE.Color('#e0b440'), red = new THREE.Color('#c0473b'), green = new THREE.Color('#5c9078'), orange = new THREE.Color('#cf7a45'), pale = new THREE.Color('#b9b6ab');
  const more = extra.flatMap(({ line, w, c }) => { const q = alongLine(line, 1.5); return q.slice(1).map((b, i) => ({ a: q[i], b, w, c })); });
  for (const { a, b, w, c } of [...lineStrips(town, all, closed, rules), ...more]) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, px = (-(b[1] - a[1]) / l) * w / 2, pz = ((b[0] - a[0]) / l) * w / 2;
    for (const [q, s] of [[a, -1], [a, 1], [b, 1], [a, -1], [b, 1], [b, -1]] as [Point, number][]) { const x = q[0] + px * s, z = q[1] + pz * s; pos.push(x, ground(x, z) + 0.035, z); uv.push((x - lamp.x) / lamp.w, 1 - (z - lamp.z) / lamp.h); ({ white, yellow, red, green, orange, pale })[c].toArray(col, col.length); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, emissive: '#ffffff', emissiveMap: lamp.map, emissiveIntensity: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return { mesh: m, night(n: number) { material.emissiveIntensity = n * 0.7; } };
}

/** Level of the ground floor and number of storeys of a building. */
type Building = (i: number) => { y0: number; floors: number };
/** Chain stores: glass all along the front and a striped board over the whole width. */
const CHAINS: [RegExp, string[]][] = [[/7-eleven/i, ['#e2703a', '#1d8a56', '#c8372d']], [/^OK/i, ['#d2262d', '#f4f4ee', '#d2262d', '#d2262d', '#f4f4ee', '#d2262d']], [/^全家/, ['#2f9a58', '#f7f8f6', '#2f7fc0']]];
/** The pavement, the roof over it, some lowered shutters and glass fronts. */
function arcades({ fronts, signs, tiles, faces }: Street, ground: Site['ground'], solid: Pieces, panes: Pieces, house: Building) {
  const marks = [...signs, ...tiles];
  fronts.forEach(([ax, az, bx, bz, nx, nz, room, id, home], i) => {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / BAY)), at = (t: number, out: number): Point => [ax + (bx - ax) * t + nx * out, az + (bz - az) * t + nz * out];
    const { y0, floors } = house(id), row = houses(ax, az, bx, bz, marks, faces);
    // Metres along this wall where a chain store sits, six to either side of its sign.
    const chain = CHAINS.flatMap(([re, bands]) => signs.filter(([name]) => re.test(name)).map(([, x, z]) => ({ bands, t: ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l, off: Math.abs((x - ax) * nx + (z - az) * nz) })).filter((q) => q.off < 0.4 && q.t > 0 && q.t < l))[0];
    const inStore = (m: number) => !!chain && Math.abs(m - chain.t) < 6;
    row.forEach(({ from, to, seed, cover, face }, h) => {
      // Each house has its own cover over the pavement: sheet metal, canvas or stripes, and some have none.
      const kind = Math.floor(chance(seed + 11) * 10), deep = 0.95 + chance(seed + 13) * 0.75, y = 2.8 + chance(seed + 17) * 0.18, gap = 0.04 / l;
      const strip = (color: string, s: number, e: number, thick = 0.08) => solid.beam(color, deep, thick, at(s, deep / 2), at(e, deep / 2), ground(...at(s, 0)) + y, ground(...at(e, 0)) + y);
      const colours = cover ?? (kind < 6 ? [['#c9ccc8', '#aeb3b1', '#3f8a55', '#4a6f9a', '#8f5145', '#c6c0b1'][kind]] : kind < 8 && !home ? [['#b83a2e', '#2f7a4f'][kind - 6], '#efe9d8'] : []);
      if (!face?.front && inStore(((from + to) / 2) * l)) { /* the board below takes the place of an awning */ }
      else if (colours.length === 1) strip(colours[0], from + gap, to - gap);
      else if (colours.length) for (let k = 0, m = Math.max(4, Math.round(((to - from) * l) / 0.5)); k < m; k++) strip(colours[k % 2], from + ((to - from) * k) / m, from + ((to - from) * (k + 1)) / m);
      if (face?.top && floors > 2) {
        // A storey of sheet metal put on the roof, with a window in each bay.
        const y = y0 + STOREY * (floors - 1) + 0.1, m = Math.round((to - from) * n);
        solid.beam(face.top, 0.16, STOREY + 0.5, at(from, 0.05), at(to, 0.05), y, y); solid.beam('#5d6263', 0.5, 0.09, at(from, 0.12), at(to, 0.12), y + STOREY + 0.5, y + STOREY + 0.5);
        for (let k = 0; k < m; k++) solid.beam('#39444b', 0.2, 1, at(from + ((k + 0.3) / m) * (to - from), 0.05), at(from + ((k + 0.7) / m) * (to - from), 0.05), y + 1.2, y + 1.2);
      }
      if (face?.gems) for (let k = 0, m = Math.round((to - from) * n); k < m; k++) { const [x, z] = at(from + ((k + 0.03) / m) * (to - from) + 0.5 / l, 0.03); solid.add(new THREE.BoxGeometry(0.95, 0.95, 0.08).rotateZ(Math.PI / 4).scale(0.8, 1.25, 1).rotateY(Math.atan2(nx, nz)).translate(x, y0 + STOREY * 1.55, z), '#2b2c2e'); }
      if (face?.deck) { const wide = Math.min(1.5, Math.max(0.7, room)); solid.beam('#7d5a45', wide, 0.5, at(from + gap, wide / 2), at(to - gap, wide / 2), ground(...at(from, 0)) - 0.24, ground(...at(to, 0)) - 0.24); solid.beam('#94705a', wide + 0.04, 0.03, at(from + gap, wide / 2), at(to - gap, wide / 2), ground(...at(from, 0)) + 0.26, ground(...at(to, 0)) + 0.26); }
      // A drain pipe where two houses meet.
      if (h) { const [x, z] = at(from, 0.08), g = ground(x, z); solid.box(chance(seed + 19) < 0.6 ? '#b9bdbc' : '#8b8f8d', 0.11, y0 + STOREY * floors - g, 0.11, x, g, z); }
    });
    // Tiles as far as the asphalt; where the wall stands right at it, only the cover of the drain.
    const wide = room > 0.6 ? Math.min(room - 0.05, 4.5) : 0.5, parts = Math.max(1, Math.round(l / 4)), lift = 0.05 + (i % 3) * 0.006;
    for (let k = 0; k < parts; k++) {
      const s = at(k / parts, wide / 2), e = at((k + 1) / parts, wide / 2);
      solid.beam(room > 0.6 ? ['#b9b3a6', '#a9a8a2', '#b3a08f'][i % 3] : '#8f908b', wide, 0.4, s, e, ground(...s) - 0.4 + lift, ground(...e) - 0.4 + lift);
    }
    for (let k = 0; k < n; k++) {
      const s = at((k + 0.08) / n, 0.07), e = at((k + 0.92) / n, 0.07), y = ground(...s), roll = chance(i * 31 + k), face = row.find((h) => (k + 0.5) / n < h.to)?.face, front = face?.front;
      const panel = (c: string, out: number, h0: number, h1: number, t0 = 0.08, t1 = 0.92) => solid.beam(c, out, h1 - h0, at((k + t0) / n, out / 2 + 0.03), at((k + t1) / n, out / 2 + 0.03), y + h0, y + h0);
      if (front && front !== 'shutter' && front !== 'glass' && front !== 'door') {
        const c = face!.c;
        if (front === 'wall') panel(c ?? face!.tile ?? '#a3a29c', 0.08, 0, 3.05, 0, 1);
        else if (front === 'wood') { panel(c ?? '#7c5640', 0.08, 0, 3, 0, 1); for (let r = 0; r < 9; r++) panel('#4f3a2e', 0.1, 0.3 + r * 0.31, 0.33 + r * 0.31, 0, 1); panel('#33393b', 0.12, 0.25, 2.3, 0.12, 0.36); panel('#55666d', 0.12, 0.95, 2.2, 0.46, 0.9); }
        else if (front === 'low') { panel(c ?? '#a98f77', 0.14, 0, 1.15, 0, 1); for (let r = 0; r < 6; r++) panel('#8a735f', 0.17, 0.12 + r * 0.17, 0.15 + r * 0.17, 0, 1); panes.beam('#8fa9b3', 0.06, 1.6, s, e, y + 1.15, y + 1.15); panel('#b9a48e', 0.16, 2.75, 3.05, 0, 1); }
        else if (front === 'shelf') {
          // White inside, with a strip light, parcels on coloured shelves and the shutter rolled up at the right-hand end.
          const last = k === ((bx - ax) * nz - (bz - az) * nx > 0 ? n - 1 : 0), [s0, s1] = !last ? [0.06, 0.94] : (bx - ax) * nz - (bz - az) * nx > 0 ? [0.04, 0.68] : [0.32, 0.96], wide = s1 - s0;
          panes.beam('#fbfaf6', 0.06, 3, at(k / n, 0.05), at((k + 1) / n, 0.05), y, y); panel('#ffffff', 0.12, 2.6, 2.76, 0, 1);
          for (let r = 0; r < 4; r++) {
            panel(c ?? '#ee4d2d', 0.34, 0.18 + r * 0.56, 0.22 + r * 0.56, s0, s1);
            for (let m = 0; m < 6; m++) { const seed = i * 7 + k * 31 + r * 13 + m, t = s0 + (wide * (m + 0.12)) / 6; if (chance(seed) < 0.82) panel(['#c39a6b', '#b38655', '#efeee9', '#d9c3a1', '#8f9496'][Math.floor(chance(seed + 3) * 5)], 0.28, 0.22 + r * 0.56, 0.22 + r * 0.56 + 0.2 + chance(seed + 5) * 0.22, t, t + (wide * (0.6 + chance(seed + 7) * 0.28)) / 6); }
          }
          for (const t of [s0, s0 + wide / 2, s1]) panel('#e9e7e0', 0.36, 0.05, 2.3, t - 0.01, t + 0.01);
          panel(c ?? '#ee4d2d', 0.12, 2.76, 3.02, 0, 1);
          if (last) { const [r0, r1] = s0 < 0.1 ? [0.72, 0.99] : [0.01, 0.28]; panel('#a9acab', 0.12, 0, 2.76, r0, r1); for (let r = 0; r < 8; r++) panel('#8d908f', 0.14, 0.3 + r * 0.31, 0.33 + r * 0.31, r0, r1); }
        } else {
          // Open to the street: dark inside, with posts, and what stands in the opening.
          panel(front === 'open' ? '#77716a' : '#5b5650', 0.07, 0, 2.9, 0, 1); panel('#a9a39a', 0.13, 0, 2.95, 0, 0.07); panel('#c9c4b6', 0.1, 2.6, 2.95, 0, 1);
          if (front === 'stall') { panel('#b4b9ba', 0.75, 0, 0.92, 0.12, 0.78); panel('#d4d8d8', 0.8, 0.92, 0.97, 0.1, 0.8); panel(c ?? '#c9402f', 0.8, 0.28, 0.72, 0.16, 0.74); panel('#8d9496', 0.45, 0.97, 1.4, 0.2, 0.45); panel('#e9e2cf', 0.09, 1.75, 2.35, 0.14, 0.5); }
          else if (front === 'claw') for (let m = 0; m < 4; m++) { const t = 0.13 + m * 0.21; panel('#e8bf2c', 0.7, 0, 1.95, t, t + 0.18); panel(['#c9dbe2', '#e3c7d5', '#c9dbe2', '#d7e0c9'][m], 0.74, 0.85, 1.65, t + 0.02, t + 0.16); }
          else { panel(c ?? '#8d867c', 0.1, 0, 2.2, 0.2, 0.42); panel('#55636b', 0.1, 0.8, 2.2, 0.52, 0.88); }
        }
      } else if (!front && chain && inStore(((k + 0.5) / n) * l)) {
        const p = at(k / n, 0.08), q = at((k + 1) / n, 0.08), top = (o: number): [number, number] => [ground(...at(chain.t / l, 0)) + o, ground(...at(chain.t / l, 0)) + o];
        solid.beam('#d9dbd6', 0.1, 3, at(k / n, 0.03), at((k + 1) / n, 0.03), y, y); panes.beam('#8fa9b3', 0.06, 2.45, s, e, y + 0.28, y + 0.28);
        solid.beam('#f4f4ee', 0.18, 0.92, p, q, ...top(3.16)); chain.bands.forEach((c, j) => solid.beam(c, 0.2, 0.13, p, q, ...top(3.2 + j * 0.15)));
        for (const o of [0.24, 2.72]) solid.beam('#7d8583', 0.13, 0.07, s, e, y + o, y + o);
      } else if (front ? front === 'shutter' : roll < (home ? 0.78 : 0.34)) {
        // A home keeps its car or its scooters behind the shutter.
        const colour = face?.c ?? (home ? ['#b8bab6', '#a59c8c', '#7f7164', '#c4beb0', '#8f988c', '#9b8f86'][Math.floor(roll * 7.6) % 6] : ['#b8bab6', '#a7aeb0', '#c4beb0', '#6a5145'][Math.floor(roll * 11.7) % 4]);
        solid.beam(colour, 0.08, 2.75, s, e, y, y); for (let r = 0; r < 5; r++) solid.beam('#8e918e', 0.1, 0.03, s, e, y + 0.4 + r * 0.5, y + 0.4 + r * 0.5);
      } else if (front ? front === 'door' : home) {
        solid.beam('#a79f92', 0.08, 2.75, s, e, y, y);
        for (const [t, u, c, h] of [[0.2, 0.5, '#4a4f50', 2.2], [0.62, 0.86, '#5d6a70', 1.1]] as const) solid.beam(c, 0.12, h, at((k + t) / n, 0.07), at((k + u) / n, 0.07), y + 2.2 - h, y + 2.2 - h);
      }
      // On a slope the glass front in the wall picture is above or below the street, so it is built here instead.
      else if (Math.abs(y - house(id).y0) > 0.45) {
        const c = at((k + 0.5) / n, 0.09);
        solid.beam('#d3d1c8', 0.1, 2.95, at(k / n, 0.03), at((k + 1) / n, 0.03), y, y); panes.beam('#6d838c', 0.06, 2.3, s, e, y + 0.35, y + 0.35);
        for (const h of [0.3, 2.62]) solid.beam('#8f9492', 0.12, 0.07, s, e, y + h, y + h);
        solid.box('#8f9492', 0.09, 2.35, 0.09, c[0], y + 0.33, c[1]);
      }
    }
  });
}

export interface Fitting { x: number; y: number; z: number; turn: number; wide?: number }
/** Air conditioners beside the windows and cages of steel bars over some, from the second storey up. */
export function fittings({ fronts, signs, tiles, faces }: Pick<Street, 'fronts' | 'signs' | 'tiles' | 'faces'>, house: Building, ground: Site['ground']) {
  const coolers: Fitting[] = [], cages: Fitting[] = [], hoods: Fitting[] = [], marks = [...signs, ...tiles];
  fronts.forEach(([ax, az, bx, bz, nx, nz, , id], i) => {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / BAY)), { y0, floors } = house(id), turn = Math.atan2(nx, nz), row = houses(ax, az, bx, bz, marks, faces);
    const spot = (t: number, storey: number, up: number, out: number) => ({ x: ax + (bx - ax) * t + nx * out, y: y0 + STOREY * (storey + up), z: az + (bz - az) * t + nz * out, turn });
    for (let k = 0; k < n; k++) if (row.find((h) => (k + 0.5) / n < h.to)?.face?.front === 'wall' && chance(i * 41 + k) < 0.6) { const q = spot((k + 0.55) / n, 0, 0, 0.1); coolers.push({ ...q, y: ground(q.x, q.z) + 2.05 + chance(i + k) * 0.4 }); }
    for (let f = 1; f < Math.min(floors, 6); f++) for (let k = 0; k < n; k++) {
      const seed = i * 97 + f * 13 + k, mid = spot((k + 0.5) / n, f, 0.3, 0);
      if (mid.y < ground(mid.x, mid.z) + 3.45) continue;
      if (mid.y < ground(mid.x, mid.z) + 6 && signs.some((s) => Math.hypot(s[1] - mid.x, s[2] - mid.z) < s[5] / 2 + 1.9)) continue;
      const own = row.find((h) => (k + 0.5) / n < h.to)!, full = chance(own.seed + 23) < 0.45;
      if (chance(own.seed + 37) < 0.3) hoods.push({ ...spot((k + 0.5) / n, f, 0.8, 0), wide: (l / n) * 0.66 });
      else if (chance(own.seed + 29 + f) < 0.5) cages.push({ ...spot((k + 0.5) / n, f, full ? 0.27 : 0.3, 0), wide: (l / n) * (full ? 0.97 : 0.56) + (full ? 0 : 0.1) });
      if (chance(seed + 0.5) < 0.5) coolers.push(spot((k + 0.86) / n, f, full ? 0.8 : 0.3, full ? 0.1 : 0.02));
    }
  });
  return { coolers, cages, hoods };
}

function powerLines({ poles, wires }: Street, { scene, ground }: Site) {
  const way = new Map<string, number>(), key = (x: number, z: number) => `${Math.round(x)},${Math.round(z)}`, lines: number[] = [];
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
  for (let i = 0; i < 6; i++) p.add(new THREE.CylinderGeometry(0.2, 0.2, 0.22, 8).translate(0, 0.4 + i * 0.22, 0), i % 2 ? '#26282a' : '#dba42b');
  p.box('#6d7072', 1.8, 0.1, 0.1, 0, HIGH - 0.12, 0);
  p.box('#dfe0dc', 0.09, 0.16, 0.09, -0.75, HIGH - 0.06, 0); p.box('#dfe0dc', 0.09, 0.16, 0.09, 0.75, HIGH - 0.06, 0);
  scatter(scene, p, poles.map(([x, z]) => ({ x, y: ground(x, z), z, turn: way.get(key(x, z)) ?? 0 })));
}

function scatter(scene: THREE.Scene, p: Pieces, at: { x: number; y: number; z: number; turn: number; wide?: number; size?: number; tint?: THREE.Color }[]) {
  const one = p.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })), m = new THREE.InstancedMesh(one.geometry, one.material, at.length), o = new THREE.Object3D();
  at.forEach((q, i) => { o.position.set(q.x, q.y, q.z); o.rotation.y = q.turn; o.scale.setScalar(q.size ?? 1); o.scale.x *= q.wide ?? 1; o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (q.tint) m.setColorAt(i, q.tint); });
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

/** A green sheet over a window, one metre wide so that it can be stretched to fit. */
function hood() {
  const p = new Pieces();
  p.add(new THREE.BoxGeometry(1, 0.03, 0.62).rotateX(0.55).translate(0, 0, 0.27), '#4f9270');
  for (const x of [-0.46, 0.46]) p.add(new THREE.BoxGeometry(0.03, 0.03, 0.56).rotateX(0.05).translate(x, -0.18, 0.27), '#9aa39d');
  return p;
}

/** A parked car, its front along +x. White parts take the colour of the instance. */
function car() {
  const p = new Pieces();
  p.taper('#ffffff', [4.2, 1.72], [4.1, 1.66], 0.5, 0, 0.28, 0); p.taper('#ffffff', [4.05, 1.66], [3.7, 1.5], 0.16, 0, 0.78, 0);
  p.taper('#2a3238', [2.7, 1.52], [1.75, 1.26], 0.5, -0.25, 0.92, 0); p.taper('#ffffff', [1.78, 1.28], [1.6, 1.2], 0.05, -0.25, 1.42, 0);
  for (const x of [-1.32, 1.34]) for (const z of [-0.78, 0.78]) p.add(new THREE.CylinderGeometry(0.31, 0.31, 0.2, 14).rotateX(Math.PI / 2).translate(x, 0.31, z), '#1b1d1e');
  for (const z of [-0.58, 0.58]) { p.box('#f3f0e2', 0.06, 0.15, 0.36, 2.06, 0.6, z); p.box('#a32a22', 0.06, 0.15, 0.36, -2.07, 0.62, z); }
  p.box('#26292b', 0.06, 0.18, 1.1, 2.09, 0.36, 0);
  return p;
}

/** A small temple hall seen from its front, which faces +z: red columns under a swept orange roof with a coloured ridge. Its walls are a building of the map. */
function temple(w: number, d: number) {
  const p = new Pieces(), eave = 3.7, v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z), bright = ['#3f8f7a', '#e2b93a', '#c9403a', '#3f6fa9', '#e58a3a'];
  p.box('#b9b3a6', w + 1.6, 0.35, d + 3.4, 0, -0.2, 0.8);
  for (let i = 0; i < 4; i++) { const x = -w / 2 + 0.3 + (i * (w - 0.6)) / 3; p.add(new THREE.CylinderGeometry(0.17, 0.2, 3.5, 10).translate(x, 1.8, d / 2 + 1.7), '#b8402f'); }
  // Doors in the middle, a round window on either side.
  p.box('#5b1f1a', w * 0.36, 2.7, 0.12, 0, 0.1, d / 2 + 0.06); for (const x of [-w * 0.09, w * 0.09]) p.box('#d8a63f', 0.08, 2.4, 0.14, x, 0.2, d / 2 + 0.08);
  for (const x of [-w * 0.34, w * 0.34]) { p.add(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 24).rotateX(Math.PI / 2).translate(x, 1.75, d / 2 + 0.06), '#d8c9a4'); p.add(new THREE.CylinderGeometry(0.48, 0.48, 0.18, 24).rotateX(Math.PI / 2).translate(x, 1.75, d / 2 + 0.06), '#2f5f55'); }
  p.box('#3c6f63', w, 0.35, 0.2, 0, 3.2, d / 2 + 1.7); p.box('#d8b04a', w, 0.1, 0.24, 0, 3.5, d / 2 + 1.7);
  p.taper('#dd7a3c', [w + 1.8, d + 4.4], [w - 0.6, 0.7], 1.7, 0, eave, 0.7); p.box('#a8482c', w + 1.9, 0.12, d + 4.5, 0, eave - 0.1, 0.7);
  p.box('#efe5cf', w - 0.4, 0.42, 0.34, 0, eave + 1.65, 0.7);
  for (let i = 0; i < 14; i++) p.box(bright[i % 5], (w - 0.8) / 15, 0.24 + (i % 3) * 0.08, 0.3, -w / 2 + 0.75 + (i * (w - 1.5)) / 13, eave + 2.05, 0.7);
  for (const s of [-1, 1]) {
    // The ridge ends sweep up, and a dragon looks to the middle.
    p.limb('#3f8f7a', v(s * (w / 2 - 0.5), eave + 1.9, 0.7), v(s * (w / 2 + 0.75), eave + 2.9, 0.7), 0.17, 0.06);
    p.limb('#e2b93a', v(s * 2.6, eave + 2.2, 0.7), v(s * 1.7, eave + 3, 0.7), 0.13, 0.15); p.limb('#3f8f7a', v(s * 1.7, eave + 3, 0.7), v(s * 0.8, eave + 2.8, 0.7), 0.15, 0.09); p.limb('#c9403a', v(s * 1.7, eave + 3, 0.7), v(s * 1.9, eave + 3.45, 0.7), 0.06, 0.02);
    for (const z of [d / 2 + 2.7, -d / 2 - 1.3]) p.limb('#c9593a', v(s * (w / 2 - 0.2), eave + 1.45, 0.7), v(s * (w / 2 + 1), eave + 0.25, z), 0.1, 0.13);
  }
  p.add(new THREE.SphereGeometry(0.2, 12, 9).translate(0, eave + 2.75, 0.7), '#e8b33a');
  return p;
}

/** A plant in a clay pot. */
function plant() {
  const p = new Pieces();
  p.taper('#9a5a43', [0.3, 0.3], [0.42, 0.42], 0.36, 0, 0, 0); p.box('#4a3b30', 0.36, 0.03, 0.36, 0, 0.35, 0);
  for (const [x, y, z, r, c] of [[0, 0.75, 0, 0.36, '#4c7a3e'], [0.22, 0.98, 0.1, 0.27, '#5d8c48'], [-0.2, 1.02, -0.12, 0.29, '#44703a'], [0.02, 1.28, 0.02, 0.24, '#6a9a50']] as const) p.add(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.85, 1).translate(x, y, z), c);
  return p;
}

/** A parked bicycle, its front along +x. The frame takes the colour of the instance. */
function bicycle() {
  const p = new Pieces(), v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z), tube = (c: string, a: THREE.Vector3, b: THREE.Vector3, r = 0.022) => p.limb(c, a, b, r, r);
  for (const x of [-0.52, 0.52]) { p.add(new THREE.TorusGeometry(0.31, 0.024, 5, 16).translate(x, 0.33, 0), '#1f2122'); tube('#9a9ea0', v(x, 0.33, -0.05), v(x, 0.33, 0.05), 0.03); }
  tube('#ffffff', v(-0.52, 0.33), v(-0.08, 0.3)); tube('#ffffff', v(-0.52, 0.33), v(-0.2, 0.74)); tube('#ffffff', v(-0.08, 0.3), v(-0.24, 0.86));
  tube('#ffffff', v(-0.08, 0.3), v(0.36, 0.76)); tube('#ffffff', v(-0.18, 0.7), v(0.35, 0.82)); tube('#ffffff', v(0.52, 0.33), v(0.34, 0.95));
  p.box('#232527', 0.26, 0.06, 0.14, -0.26, 0.86, 0); p.box('#3a3d3f', 0.05, 0.04, 0.54, 0.31, 0.95, 0); p.box('#54585a', 0.26, 0.2, 0.3, 0.52, 0.74, 0);
  return p;
}

/** The outdoor half of an air conditioner on its bracket, its back at z = 0 and its fan along +z. */
function cooler() {
  const p = new Pieces();
  p.box('#dedfda', 0.84, 0.58, 0.3, 0, 0, 0.2); p.box('#8b8e8c', 0.7, 0.05, 0.36, 0, -0.06, 0.18);
  p.add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 12).rotateX(Math.PI / 2).translate(-0.12, 0.29, 0.36), '#4c5152');
  return p;
}

/** A cage over a window, one metre wide so that it can be stretched to fit. */
function cage() {
  const p = new Pieces(), high = 1.62, deep = 0.42, bar = '#c9ccca';
  p.box('#b3b6b3', 1, 0.05, deep, 0, 0, deep / 2); p.box('#a7b0ad', 1.03, 0.05, deep + 0.08, 0, high, deep / 2);
  for (let i = 0; i < 9; i++) p.box(bar, 0.016, high, 0.03, -0.49 + i * 0.1225, 0, deep);
  for (const y of [0.4, 0.85, 1.25]) p.box(bar, 1, 0.03, 0.03, 0, y, deep);
  for (const x of [-0.49, 0.49]) for (const z of [0.1, 0.25]) p.box(bar, 0.016, high, 0.03, x, 0, z);
  return p;
}

/** Fences and walls of the yards: rusty sheet metal, plain walls, wooden planks, steel railings. */
function yards(walls: Yard[], ground: Site['ground'], solid: Pieces) {
  const shade = (c: string, k: number) => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;
  walls.forEach(({ p, h, kind, c, wire }, n) => {
    const step = kind === 'tin' ? 0.9 : kind === 'concrete' || kind === 'brick' ? 2.4 : kind === 'arm' ? 0.55 : kind === 'planks' ? 0.24 : kind === 'block' ? 3.2 : kind === 'bricks' ? 3.4 : kind === 'timber' ? 2.4 : 2.2, line = alongLine(p, step), sheet = c ?? '#9fb0a2';
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], ya = ground(...a), yb = ground(...b), roll = chance(n * 61 + i);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
      if (kind === 'arm') { solid.beam(i % 2 ? '#f0efea' : '#c9302c', 0.07, 0.1, a, b, ya + h, yb + h); if (i === 1) { solid.box('#e3ab25', 0.4, h + 0.25, 0.4, a[0], ya, a[1]); solid.box('#3a3d3f', 0.42, 0.08, 0.42, a[0], ya + h + 0.25, a[1]); } continue; }
      if (kind === 'tin') { 
        // Sheets of one colour, a little faded each in its own way, now and then a rusty one; fine ribs across them.
        solid.beam(roll < 0.1 ? '#94694f' : `#${new THREE.Color(sheet).multiplyScalar(0.86 + roll * 0.2).getHexString()}`, 0.05, h + 0.3, a, b, ya - 0.3, yb - 0.3);
        for (const t of [0.12, 0.37, 0.62, 0.87]) solid.box(`#${new THREE.Color(sheet).multiplyScalar(0.72).getHexString()}`, 0.075, h, 0.075, a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t, a[1] + (b[1] - a[1]) * t);
        solid.beam('#7e837d', 0.09, 0.06, a, b, ya + h, yb + h);
      }
      else if (kind === 'concrete') {
        // Old bare concrete: every length has weathered in its own way, darkest along the top, with streaks running down.
        const bare = c ?? '#a19e94', part = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], up = (t: number) => ya + (yb - ya) * t;
        solid.beam(shade(bare, 0.84 + roll * 0.26), 0.24, h + 0.5, a, b, ya - 0.5, yb - 0.5);
        solid.beam(shade(bare, 0.5 + roll * 0.12), 0.27, 0.16, a, b, ya + h - 0.12, yb + h - 0.12);
        solid.beam(shade(bare, 0.62), 0.26, 0.2, a, b, ya, yb);
        for (let k = 0; k < 7; k++) { const t = chance(n * 17 + i * 5 + k) * 0.95, w = 0.008 + chance(i * 9 + k) * 0.035, l = h * (0.12 + chance(i * 3 + k * 7) * 0.6); solid.beam(shade(bare, 0.7 + (k % 3) * 0.06), 0.255, l, part(t), part(t + w), up(t) + h - l - 0.1, up(t + w) + h - l - 0.1); }
        if (wire) { solid.box('#8b8d8a', 0.06, 0.7, 0.06, a[0], ya + h, a[1]); for (const y of [0.22, 0.44, 0.66]) solid.beam('#7d807d', 0.022, 0.022, a, b, ya + h + y, yb + h + y); }
      }
      else if (kind === 'brick') {
        // A pale wall with diamonds of red brick.
        solid.beam(c ?? '#c3bcae', 0.24, h + 0.4, a, b, ya - 0.4, yb - 0.4); solid.beam('#8f8a80', 0.34, 0.1, a, b, ya + h, yb + h); solid.box(shade(c ?? '#c3bcae', 0.88), 0.36, h + 0.2, 0.36, a[0], ya, a[1]);
        const turn = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        for (const [s, d, k] of [[0.86, 0.27, '#9c5a4c'], [0.5, 0.29, '#b9b0a2'], [0.26, 0.31, '#8d8c8a']] as const) solid.add(new THREE.BoxGeometry(s, s, d).rotateZ(Math.PI / 4).scale(1.25, 0.95, 1).rotateY(turn).translate((a[0] + b[0]) / 2, (ya + yb) / 2 + h * 0.52, (a[1] + b[1]) / 2), k);
      }
      else if (kind === 'timber') {
        // The edge of the campus: a low weathered wall with round rails on it that look like wood.
        const v = (q: Point, y: number) => new THREE.Vector3(q[0], y, q[1]), brown = c ?? '#80573c', top = h + 0.86;
        solid.beam(shade('#cbc8bd', 0.8 + roll * 0.25), 0.32, h + 0.5, a, b, ya - 0.5, yb - 0.5); solid.beam(shade('#8f8c81', 0.85 + roll * 0.2), 0.34, 0.14, a, b, ya, yb); solid.beam(shade('#a5a297', 0.8 + roll * 0.3), 0.35, 0.06, a, b, ya + h, yb + h);
        solid.limb(brown, v(a, ya + h), v(a, ya + top + 0.06), 0.095, 0.09);
        for (const y of [h + 0.36, h + 0.74]) solid.limb(shade(brown, 0.92 + roll * 0.2), v(a, ya + y), v(b, yb + y), 0.06, 0.06);
      }
      else if (kind === 'block') {
        // Blocks of concrete in a row along the edge of a field, painted white long ago.
        const part = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], up = (t: number) => ya + (yb - ya) * t, p = part(0.16), q = part(0.84);
        solid.beam(shade('#d6d4ca', 0.82 + roll * 0.22), 0.46, h + 0.3, p, q, up(0.16) - 0.3, up(0.84) - 0.3); solid.beam(shade('#6f6e67', 0.8 + roll * 0.3), 0.48, h * 0.3, p, q, up(0.16), up(0.84));
        const m = part(0.5); solid.box('#c9402f', 0.09, 0.12, 0.09, m[0], up(0.5) + h, m[1]);
      }
      else if (kind === 'post') { const v = (q: Point, y: number) => new THREE.Vector3(q[0], y, q[1]); solid.box(c ?? '#8f8f88', 0.2, h + 0.3, 0.2, a[0], ya - 0.3, a[1]); solid.box('#b9b8b0', 0.22, 0.05, 0.22, a[0], ya + h, a[1]); for (const y of [0.42, 0.8]) solid.limb('#e4e4de', v(a, ya + h * y), v(b, yb + h * y), 0.028, 0.028); }
      else if (kind === 'bricks') {
        // Plain brickwork between concrete piers.
        const brick = c ?? '#a35a42';
        solid.beam(shade(brick, 0.88 + roll * 0.2), 0.24, h + 0.4, a, b, ya - 0.4, yb - 0.4); solid.beam('#8f8c83', 0.32, 0.09, a, b, ya + h, yb + h); solid.beam('#96938a', 0.34, 0.24, a, b, ya, yb); solid.box('#8b8982', 0.36, h + 0.35, 0.36, a[0], ya - 0.25, a[1]);
        for (let y = 0.42; y < h - 0.1; y += 0.3) solid.beam(shade(brick, 0.7), 0.25, 0.025, a, b, ya + y, yb + y);
        if (wire) for (const y of [0.18, 0.4]) solid.beam('#8d908d', 0.03, 0.03, a, b, ya + h + y, yb + h + y);
      }
      else if (kind === 'mesh') { const k = c ?? '#5d8a78'; solid.box(k, 0.08, h + 0.4, 0.08, a[0], ya - 0.3, a[1]); for (let r = 0; r < 7; r++) solid.beam(k, r % 6 ? 0.018 : 0.05, r % 6 ? 0.018 : 0.05, a, b, ya + 0.08 + (r * (h - 0.1)) / 6, yb + 0.08 + (r * (h - 0.1)) / 6); for (let r = 0; r < 6; r++) { const t = r / 6; solid.box(k, 0.016, h - 0.1, 0.016, a[0] + (b[0] - a[0]) * t, ya + (yb - ya) * t + 0.08, a[1] + (b[1] - a[1]) * t); } }
      else if (kind === 'wall') { solid.beam(c ?? '#aaa69c', 0.22, h + 0.4, a, b, ya - 0.4, yb - 0.4); solid.beam('#8f8c84', 0.3, 0.08, a, b, ya + h, yb + h); }
      else if (kind === 'planks') { const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (i % 9 === 0) solid.box('#5b3a2b', 0.13, h + 0.35, 0.13, m[0], ya - 0.15, m[1]); else solid.box(['#7a4b38', '#6b4030', '#875643'][i % 3], 0.1, h - 0.1 + (i % 2) * 0.12, 0.1, m[0], ya + 0.08, m[1]); if (i % 2) for (const y of [0.4, h - 0.35]) solid.beam('#62402f', 0.04, 0.09, a, line[Math.min(line.length - 1, i + 1)], ya + y, yb + y); }
      else { for (let k = 0; k < 5; k++) solid.beam(c ?? '#a9afae', 0.035, 0.035, a, b, ya + 0.15 + (k * (h - 0.2)) / 4, yb + 0.15 + (k * (h - 0.2)) / 4); solid.box(c ?? '#8d9391', 0.07, h + 0.3, 0.07, a[0], ya - 0.3, a[1]); }
    }
  });
}

export function buildStreets(street: Street, site: Site, house: Building) {
  const { scene, ground } = site, solid = new Pieces(), panes = new Pieces(), steel = '#c6cacb';
  const boards = signboards(street, site, solid);
  arcades(street, ground, solid, panes, house);
  powerLines(street, site);
  const { coolers, cages, hoods } = fittings(street, house, ground);
  scatter(scene, cooler(), coolers);
  scatter(scene, hood(), hoods);
  scatter(scene, plant(), street.pots.map(([x, z, size], i) => ({ x, y: ground(x, z), z, turn: i * 1.9, size: size * 0.68 })));
  scatter(scene, cage(), site.small ? cages.filter((_, i) => i % 2) : cages);

  const tints = ['#2b2d30', '#e9e8e4', '#7b2620', '#29435f', '#8f9497', '#3c4a3c', '#c9a23b'].map((c) => new THREE.Color(c));
  const stand = (rows: Row[]) => rows.flatMap((l) => parked(l).map((s) => ({ ...s, wide: 1, y: ground(s.x, s.z) + 0.02, tint: tints[Math.floor(chance(s.n + 17) * tints.length)] })));
  scatter(scene, scooter(), stand([...street.lots, ...street.curbs.filter((r) => !r.bikes && !r.cars)]));
  const paints = ['#e6e6e2', '#e6e6e2', '#a9adb0', '#4b4f53', '#24272a', '#39506b', '#7b2620'].map((c) => new THREE.Color(c));
  scatter(scene, car(), stand(street.curbs.filter((r) => r.cars)).map((q) => ({ ...q, wide: 1, tint: paints[Math.floor(chance(q.n + 23) * paints.length)] })));
  yards(street.walls, ground, solid);
  buildOutskirts(street, site, solid);
  for (const t of street.temples) scatter(scene, temple(t.w, t.d), [{ x: t.x, y: ground(t.x, t.z), z: t.z, turn: t.turn }]);
  scatter(scene, bicycle(), stand(street.curbs.filter((r) => r.bikes)));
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
  const glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, emissive: '#ffb765', emissiveIntensity: 0 });
  scene.add(solid.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), panes.mesh(glass), boards.mesh);
  return { night(n: number) { boards.material.emissiveIntensity = 0.05 + n * 0.85; glass.emissiveIntensity = n * 0.55; } };
}
