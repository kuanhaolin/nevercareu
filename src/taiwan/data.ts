export interface TaiwanMeta { cols: number; rows: number; cell: number; west: number; north: number; source: string[] }
export interface TaiwanGrid extends TaiwanMeta {
  /** Metres above sea level; 0 where there is no land. */
  height: Float32Array;
  /** Share of the cell that is land, 0-255. */
  cover: Uint8Array;
}

/** Undo tools/taiwan/build.py: residual low bytes, residual high bytes, cover. */
export function decodeGrid(raw: Uint8Array, meta: TaiwanMeta): TaiwanGrid {
  const { cols, rows } = meta, n = cols * rows;
  if (raw.length !== n * 3) throw new Error(`台灣地形檔大小不對：${raw.length}`);
  const q = new Uint16Array(n), height = new Float32Array(n);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    const left = c ? q[i - 1] : 0, up = r ? q[i - cols] : 0, diag = c && r ? q[i - cols - 1] : 0;
    q[i] = raw[i] + raw[n + i] * 256 + left + up - diag;
    height[i] = q[i] ? q[i] / 2 - 100 : 0;
  }
  return { ...meta, height, cover: raw.subarray(n * 2) };
}

export async function loadTaiwan(): Promise<{ grid: TaiwanGrid; sea: HTMLImageElement }> {
  const base = `${import.meta.env.BASE_URL}data/taiwan/`;
  const sea = new Image();
  sea.src = `${base}sea.webp`;
  const [meta, file] = await Promise.all([fetch(`${base}meta.json`), fetch(`${base}height.dat`), sea.decode()]);
  if (!meta.ok || !file.ok || !file.body) throw new Error('台灣地形下載失敗');
  const plain = file.body.pipeThrough(new DecompressionStream('gzip'));
  return { grid: decodeGrid(new Uint8Array(await new Response(plain).arrayBuffer()), await meta.json()), sea };
}

/** Separable box blur, repeated twice, on a grid shrunk by `k`. */
export function shrinkBlur(src: ArrayLike<number>, cols: number, rows: number, k: number, radius: number) {
  const w = Math.floor(cols / k), h = Math.floor(rows / k);
  let a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    let s = 0;
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) s += src[(r * k + y) * cols + c * k + x];
    a[r * w + c] = s / (k * k);
  }
  const pass = (from: Float32Array, to: Float32Array, len: number, lines: number, step: number, jump: number) => {
    for (let l = 0; l < lines; l++) {
      let s = 0;
      const at = (i: number) => from[l * jump + Math.min(len - 1, Math.max(0, i)) * step];
      for (let i = -radius; i <= radius; i++) s += at(i);
      for (let i = 0; i < len; i++) { to[l * jump + i * step] = s / (2 * radius + 1); s += at(i + radius + 1) - at(i - radius); }
    }
  };
  for (let t = 0; t < 2; t++) { pass(a, b, w, h, 1, w); pass(b, a, h, w, w, 1); }
  return { data: a, w, h };
}
