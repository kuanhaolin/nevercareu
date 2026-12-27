"""Sea floor around Taiwan -> public/data/taiwan/sea.webp, already coloured and shaded.

Depths: NOAA NCEI global elevation mosaic, 15 arc-seconds (about 450 m). Downloaded once to data/raw/sea/.
Neighbouring land is not part of this map: it is drawn as shallow sea.
"""
import concurrent.futures as cf, math, pathlib, sys, urllib.request
import numpy as np
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import geo

RAW, OUT = ROOT / 'data/raw/sea', ROOT / 'public/data/taiwan/sea.webp'
SERVICE = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_global_mosaic/ImageServer/exportImage'
WEST, SOUTH, EAST, NORTH, PER = 112, 16, 130, 32, 240      # degrees; 240 samples a degree
E0, N0, HALF, SIZE = 250000, 2610000, 760, 3072             # scene origin (TM2) and half width in km; same as src/taiwan/view.ts
SUN = np.array([-.66, .5, -.56]); SUN = SUN / np.linalg.norm(SUN)
# depth in metres, colour
RAMP = [(0, '#cfe1de'), (40, '#bfd8d9'), (120, '#aecdd2'), (300, '#9dc2cc'), (1000, '#84afbf'), (2200, '#6b9ab0'), (3600, '#5686a0'), (5000, '#457590'), (7500, '#33617e')]


def tile(k):
    w, s = WEST + k % 3 * 6, SOUTH + k // 3 * 8
    p = RAW / f'{w}_{s}.tif'
    if not p.exists():
        q = f'?bbox={w},{s},{w+6},{s+8}&bboxSR=4326&imageSR=4326&size={6*PER},{8*PER}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image'
        r = urllib.request.Request(SERVICE + q, headers={'User-Agent': 'campus-map/0.1'})
        p.write_bytes(urllib.request.urlopen(r, timeout=100).read())
    return w, s, np.array(Image.open(p))


def blur(a, r):
    for _ in range(2):
        for ax in (0, 1):
            pad = [(r + 1, r) if i == ax else (0, 0) for i in (0, 1)]
            c = np.cumsum(np.pad(a, pad, 'edge'), ax, dtype=np.float64)
            hi, lo = [slice(None)] * 2, [slice(None)] * 2
            hi[ax], lo[ax] = slice(2 * r + 1, None), slice(None, -2 * r - 1)
            a = ((c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)).astype(np.float32)
    return a


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    z = np.zeros(((NORTH - SOUTH) * PER, (EAST - WEST) * PER), np.float32)
    with cf.ThreadPoolExecutor(3) as ex:
        for w, s, a in ex.map(tile, range(6)):
            r, c = (NORTH - s - 8) * PER, (w - WEST) * PER
            z[r:r + a.shape[0], c:c + a.shape[1]] = a
    km = 2 * HALF / SIZE
    x, y = np.meshgrid(-HALF + km * (np.arange(SIZE) + .5), -HALF + km * (np.arange(SIZE) + .5))
    lat, lon = geo.from_tm2(E0 + x * 1000, N0 - y * 1000)
    u, v = (lon - WEST) * PER - .5, (NORTH - lat) * PER - .5
    i, j = np.clip(u.astype(int), 0, z.shape[1] - 2), np.clip(v.astype(int), 0, z.shape[0] - 2)
    a, b = u - i, v - j
    d = -((z[j, i]*(1-a) + z[j, i+1]*a)*(1-b) + (z[j+1, i]*(1-a) + z[j+1, i+1]*a)*b).astype(np.float32)
    # Land elsewhere becomes shoal. Taiwan itself is covered by its own model, so its shore may stay shallow.
    dry = blur((d < 1).astype(np.float32), 7)
    d = np.where(d < 18, 18, d)
    d = d * (1 - dry) + np.minimum(d, 30) * dry
    d = blur(d, 1) * .45 + d * .55
    # Shade: gentle on the shelf, bold on the slopes, so both read.
    gy, gx = np.gradient(d, km * 1000)
    k = 5.5
    n = np.stack([gx * k, np.ones_like(d), gy * k]); n /= np.linalg.norm(n, axis=0)
    lamp = np.clip((n * SUN[:, None, None]).sum(0), 0, None) / SUN[1]
    hollow = sum(np.clip((d - blur(d, r)) / s, -.6, 1) for r, s in ((6, 260), (18, 620), (51, 1300))) / 3
    shade = np.clip(.42 + .58 * lamp, .45, 1.42) * (1 - .34 * hollow)
    q = np.array([math.sqrt(p[0]) for p in RAMP]); rgb = np.array([[int(p[1][k:k+2], 16) / 255 for k in (1, 3, 5)] for p in RAMP]) ** 2.2
    lin = np.stack([np.interp(np.sqrt(np.clip(d, 0, None)), q, rgb[:, c]) for c in range(3)], -1)
    # Light is cool and thinned by the water above it: deep relief is softer.
    veil = np.interp(d, [0, 200, 6000], [.55, .9, .72])[..., None]
    lin = lin * (1 + (shade[..., None] - 1) * veil)
    img = Image.fromarray((np.clip(lin, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8))
    img.save(OUT, quality=84, method=6)
    img.save(ROOT / 'data/raw/sea/preview.png')
    print('depth', d.min(), d.max(), 'bytes', OUT.stat().st_size)


if __name__ == '__main__':
    main()
