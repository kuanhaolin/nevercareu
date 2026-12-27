"""Raw DTM -> public/data/taiwan/{height.dat,meta.json}.

One 250 m grid in TWD97 TM2 (EPSG:3826), rows north to south. Two planes, gzip:
  height  uint16: 0 = no land in the cell, else round((metres + 100) * 2)
  cover   uint8:  share of the cell that is land, 0-255
Height is stored as the residual of a gradient predictor, low bytes then high bytes.
"""
import gzip, json, math, pathlib, sys
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import geo
from fetch import PATCHES, Z, tile

RAW, OUT = ROOT / 'data/raw', ROOT / 'public/data/taiwan'
CELL, W, H = 250, 1200, 1600
E0, N1 = 70_000, 2_810_000                       # west edge, north edge
SRC = {'taiwan': ('DEM_tawiwan_V2025.tif', 10035, 18852, 150980, 2799160),
       'penghu': ('DEM_Penghu_V2025.tif', 2105, 3456, 282140, 2634100)}


def raster(name):
    f, w, h, e, n = SRC[name]
    return np.memmap(RAW / 'dtm' / name / f, '<f4', 'r', offset=8, shape=(h, w)), e, n


def add(total, count, e, n, v, weight=1.0):
    c, r = ((e - E0) // CELL).astype(int), ((N1 - n) // CELL).astype(int)
    ok = (c >= 0) & (c < W) & (r >= 0) & (r < H)
    i = r[ok] * W + c[ok]
    total += np.bincount(i, v[ok] * weight, W * H)
    count += np.bincount(i, np.full(i.size, weight), W * H)


def main():
    total, count = np.zeros(W * H), np.zeros(W * H)
    m, e0, n0 = raster('taiwan')
    ee = e0 + 20.0 * np.arange(m.shape[1])
    for r in range(0, m.shape[0], 512):
        b = np.asarray(m[r:r + 512], dtype=float)
        y, x = np.nonzero(b > -1000)
        add(total, count, ee[x], n0 - 20.0 * (y + r), b[y, x])
    m, e0, n0 = raster('penghu')                 # its own TM2 zone, central meridian 119
    y, x = np.nonzero(np.asarray(m) > -1000)
    lat, lon = geo.from_tm2(e0 + 20.0 * x, n0 - 20.0 * y, 119.0)
    add(total, count, *geo.to_tm2(lat, lon), np.asarray(m, dtype=float)[y, x])
    empty = count * 400 < .9 * CELL**2           # patches only top up cells the survey left (partly) blank
    pt, pc = np.zeros(W * H), np.zeros(W * H)
    for s, w, n, e in PATCHES.values():
        (x0, y0), (x1, y1) = tile(n, w), tile(s, e)
        for tx in range(x0, x1 + 1):
            for ty in range(y0, y1 + 1):
                a = np.asarray(Image.open(RAW / f'terrarium/{Z}_{tx}_{ty}.png').convert('RGB'), dtype=float)
                h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
                yy, xx = np.nonzero(h > 1)
                k = 256 * 2**Z
                lon = (tx * 256 + xx + .5) / k * 360 - 180
                lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (ty * 256 + yy + .5) / k))))
                ok = (lat > s) & (lat < n) & (lon > w) & (lon < e)
                px = 40075016.7 / k * math.cos(math.radians((s + n) / 2))
                add(pt, pc, *geo.to_tm2(lat[ok], lon[ok]), h[yy, xx][ok], px * px / 400)
    total += np.where(empty, pt, 0); count += np.where(empty, pc, 0)
    land = count > 0
    height = np.where(land, total / np.maximum(count, 1e-9), 0).reshape(H, W)
    cover = np.clip(np.round(count * 400 / CELL**2 * 255), 0, 255).astype(np.uint8).reshape(H, W)
    q = np.where(land.reshape(H, W), np.round((height + 100) * 2), 0).astype(np.int32)
    p = np.pad(q, ((1, 0), (1, 0)))
    res = (q - (p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1])).astype(np.int16).astype(np.uint16)
    blob = (res & 255).astype(np.uint8).tobytes() + (res >> 8).astype(np.uint8).tobytes() + cover.tobytes()
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'height.dat').write_bytes(gzip.compress(blob, 9, mtime=0))
    top = int(np.argmax(height)); r, c = divmod(top, W)
    meta = {'cols': W, 'rows': H, 'cell': CELL, 'west': E0, 'north': N1, 'crs': 'EPSG:3826',
            'highest': {'m': round(float(height[r, c]), 1), 'e': E0 + (c + .5) * CELL, 'n': N1 - (r + .5) * CELL},
            'source': ['內政部 20 公尺網格數值地形模型 DTM（2025 年版），政府資料開放授權條款第 1 版',
                       '綠島、龜山島、新竹苗栗山區一塊約 155 平方公里的缺漏：Terrain Tiles on AWS（Mapzen，SRTM 等）']}
    (OUT / 'meta.json').write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    np.save(RAW / 'taiwan_250.npy', height.astype(np.float32)); np.save(RAW / 'taiwan_cover.npy', cover)
    print(meta['highest'], 'land km2', round(cover.sum() / 255 * CELL**2 / 1e6), 'bytes', (OUT / 'height.dat').stat().st_size)


if __name__ == '__main__':
    main()
