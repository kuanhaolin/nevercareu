"""Download raw terrain into data/raw/ (about 270 MB, not committed).

Source index: https://data.gov.tw/dataset/176927 (MOI 20 m DTM, 2025 edition, Open Government Data License v1).
Green Island, Guishan Island and one 155 km2 block in the Hsinchu/Miaoli mountains are missing there,
so those come from the public AWS Terrain Tiles.
"""
import csv, io, math, pathlib, shutil, urllib.parse, urllib.request, zipfile

RAW = pathlib.Path(__file__).resolve().parents[2] / 'data/raw'
UA = {'User-Agent': 'campus-map/0.1'}
INDEX = ('https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/A964612F-0D64-4C81-BFE5-6C1F2BA61DED'
         '/resource/A0B94F67-8ADF-48A1-8DF0-C60719AD2B28/download')
WANT = {'不分幅_台灣20MDEM(2025)': 'taiwan', '不分幅_澎湖20MDEM(2025)': 'penghu'}
# south, west, north, east
PATCHES = {'綠島': (22.62, 121.46, 22.70, 121.52), '龜山島': (24.82, 121.92, 24.86, 121.98),
           '新竹苗栗山區缺塊': (24.43, 121.00, 24.58, 121.145)}
Z = 12


def get(url):
    return urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(url, safe=':/()?=&'), headers=UA), timeout=60)


def tile(lat, lon):
    n = 2**Z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def main():
    (RAW / 'dtm').mkdir(parents=True, exist_ok=True)
    if not all((RAW / 'dtm' / d).is_dir() for d in WANT.values()):
        rows = csv.DictReader(io.StringIO(get(INDEX).read().decode('utf-8-sig')))
        for r in rows:
            d = WANT.get(r['圖資名稱'])
            if not d or (RAW / 'dtm' / d).is_dir():
                continue
            z = RAW / 'dtm' / f'{d}.zip'
            with get(r['連結網址'].strip().replace(':443', '')) as src, open(z, 'wb') as out:
                shutil.copyfileobj(src, out, 1 << 20)
            zipfile.ZipFile(z).extractall(RAW / 'dtm' / d)
    t = RAW / 'terrarium'
    t.mkdir(exist_ok=True)
    for s, w, n, e in PATCHES.values():
        (x0, y0), (x1, y1) = tile(n, w), tile(s, e)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                p = t / f'{Z}_{x}_{y}.png'
                if not p.exists():
                    p.write_bytes(get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png').read())
                print(p.name, p.stat().st_size)


if __name__ == '__main__':
    main()
