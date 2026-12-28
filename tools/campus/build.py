"""OpenStreetMap + DTM + hand corrections -> public/data/ncu/campus.json.

Lengths are decimetres in the campus frame (tools/geo.py): x east, z south.
"""
import json, math, pathlib, sys
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import geo, streets

OSM, OUT = ROOT / 'data/osm', ROOT / 'public/data/ncu/campus.json'
HALF, STEP = 1250, 20                                  # terrain: 2.5 km square, 20 m grid
WIDTH = {'secondary': 14, 'tertiary': 11, 'unclassified': 8, 'residential': 6, 'service': 5, 'track': 3, 'cycleway': 3,
         'pedestrian': 5, 'footway': 2.2, 'path': 1.6, 'steps': 2.5}
FLOOR = {'dorm': 3.3, 'house': 3.3, 'teaching': 3.8, 'guard': 3.4}
# Ponds on OpenStreetMap that are dry and overgrown in the 2024 aerial photo
DRY = {490994265, 965284353}
# Colours of the courts by OSM id, picked by eye from a satellite photo (2026-12-27)
COURTS = {202690901: '#69788d', 202691084: '#69788d', 202811160: '#587f70', 202811158: '#85848f', 202811161: '#85848f', 202811159: '#6d8b8b', 202805077: '#858e97', 268851918: '#c9c2ae'}
OFF_CAMPUS = {'中大雲鼎': 14, '水悅莊園': 12}            # floors, estimated


def metres(geometry):
    return [((q['lon'] - geo.LON0) * geo.MX, -(q['lat'] - geo.LAT0) * geo.MY) for q in geometry]


def join(ways):
    """Stitch the member ways of a multipolygon into closed rings."""
    segs, out = [metres(w['geometry']) for w in ways if w.get('geometry')], []
    while segs:
        ring, grew = segs.pop(0), True
        while ring[0] != ring[-1] and grew:
            grew = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]: ring = ring + s[1:]
                elif s[-1] == ring[-1]: ring = ring + s[::-1][1:]
                else: continue
                segs.pop(i); grew = True
                break
        out.append(ring)
    return out


def inside(x, z, ring):
    c, j = False, len(ring) - 1
    for i in range(len(ring)):
        (xi, zi), (xj, zj) = ring[i], ring[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
        j = i
    return c


def area(r):
    return abs(sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(r, r[1:] + r[:1]))) / 2


def clip_x(ring, at, west):
    """The part of an open ring on one side of the line x = at."""
    keep, out = (lambda p: p[0] <= at) if west else (lambda p: p[0] >= at), []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if keep(a): out.append(a)
        if keep(a) != keep(b):
            t = (at - a[0]) / (b[0] - a[0])
            out.append((at, a[1] + (b[1] - a[1]) * t))
    return out


def flat(ring):
    return [v for x, z in ring for v in (round(x * 10), round(z * 10))]


def terrain():
    m = np.memmap(ROOT / 'data/raw/dtm/taiwan/DEM_tawiwan_V2025.tif', '<f4', 'r', offset=8, shape=(18852, 10035))
    n = 2 * HALF // STEP + 1
    x, z = np.meshgrid(-HALF + STEP * np.arange(n), -HALF + STEP * np.arange(n))
    e, no = geo.to_tm2(*geo.campus_to_latlon(x, z))
    c, r = (e - 150980) / 20, (2799160 - no) / 20
    i, j = c.astype(int), r.astype(int)
    u, v = c - i, r - j
    g = lambda dj, di: np.asarray(m[j.min():j.max() + 2, i.min():i.max() + 2])[j + dj - j.min(), i + di - i.min()].astype(float)
    h = (g(0, 0)*(1-u) + g(0, 1)*u)*(1-v) + (g(1, 0)*(1-u) + g(1, 1)*u)*v
    assert h.min() > 0, 'terrain has blanks here'
    return {'n': n, 'step': STEP, 'h': [int(q) for q in np.round(h * 10).ravel()]}


def main():
    fix = {b['osm']: b for b in json.loads((ROOT / 'data/ncu/buildings.json').read_text())['buildings']}
    rel = json.loads((OSM / 'campus.json').read_text())['elements'][0]
    campus = join([m for m in rel['members'] if m['type'] == 'way' and m.get('role') != 'inner'])
    buildings, roads, areas, used, shown, old = [], [], [], set(), set(), []
    gates = json.loads((ROOT / 'data/ncu/gates.json').read_text())['gates']   # in metres
    by_hand = json.loads((ROOT / 'data/ncu/around.json').read_text())            # in metres
    cafe = json.loads((ROOT / 'data/ncu/cafe.json').read_text())                 # in metres
    cafe.pop('_說明')
    landmarks = json.loads((ROOT / 'data/ncu/landmarks.json').read_text())       # in metres
    landmarks.pop('_說明')
    roofs = json.loads((ROOT / 'data/ncu/roofs.json').read_text())['roofs']
    moved = {r['osm']: r for g in gates for r in g.pop('roads', [])} | {r['osm']: r for r in by_hand['roads'] if 'osm' in r}   # roads that OpenStreetMap has in the wrong place

    def put(osm, tags, ring, holes, f, on):
        dorm = tags['building'] == 'dormitory' and f.get('name') not in ('松果館', '校長宿舍')
        a, name = area(ring), f.get('name') or tags.get('name', '')
        source = f.get('floorsSource', '推估')
        if f.get('style') == 'hall':
            style, floors, height = 'hall', 0, f['height']
        else:
            floors = f.get('floors') or OFF_CAMPUS.get(name)
            if not floors and tags.get('building:levels'): floors, source = int(float(tags['building:levels'])), 'OpenStreetMap'
            if not floors: floors = (2 if a < 700 else 3) if on else ([2, 3, 3, 4, 4, 5][osm % 6] if a < 900 else [2, 3][osm % 2])
            style = f.get('style') or ('dorm' if dorm else 'teaching' if on and a > 300 else 'house')
            height = f.get('height') or round(floors * FLOOR[style] + .6, 1)
        b = {'id': f"{osm}{f.get('suffix', '')}", 'name': name, 'show': int(bool(name) and name not in shown), 'on': int(on), 'style': style,
             'floors': floors, 'h': height, 'src': source, 'p': flat(ring), 'holes': [flat(h) for h in holes]}
        for k in ('code', 'aliases', 'wall', 'glass', 'roof', 'notice'):
            if f.get(k): b[k] = f[k]
        if not on and 'roof' not in b and str(osm) in roofs: b['roof'] = roofs[str(osm)]
        if late and not on or f.get('late'): b['late'] = 1
        shown.add(name)
        buildings.append(b)

    # The first download stops at z = 654; the second one reaches the junction at the far end of the back street.
    first, second = (json.loads((OSM / f).read_text())['elements'] for f in ('osm.json', 'around.json'))
    known = {e['id'] for e in first}
    late = False
    for e in first + [None] + [e for e in second if e['id'] not in known and e['type'] != 'node' and {'building', 'highway'} & e.get('tags', {}).keys()]:
        if e is None:
            late = True                                 # drawn with dice of their own, so the campus keeps its trees
            continue
        t = e.get('tags', {})
        if e['type'] == 'way': outer, inner = [metres(e['geometry'])], []
        elif e['type'] == 'relation':
            outer, inner = (join([m for m in e['members'] if m.get('role') == k]) for k in ('outer', 'inner'))
        else: continue
        if 'building' in t:
            for o in outer:
                if len(o) < 4: continue
                o = o[:-1]
                cx, cz = (sum(p[k] for p in o) / len(o) for k in (0, 1))
                on, f = any(inside(cx, cz, r) for r in campus), fix.get(e['id'], {})
                used.add(e['id'])
                if f.get('dice'): old.append({'at': len(buildings), 'p': flat(o)} | ({'gone': 1} if f.get('gone') else {}) | ({'late': 1} if late else {}))
                if f.get('gone'): continue
                if 'outline' in f: o, inner = [tuple(p) for p in f['outline']], []
                if 'shift' in f: o = [(x + f['shift'][0], z + f['shift'][1]) for x, z in o]
                if f.get('split') == 'x':
                    mid = (min(p[0] for p in o) + max(p[0] for p in o)) / 2
                    for k, part in enumerate(f['parts']): put(e['id'], t, clip_x(o, mid, k == 0), [], part | {'suffix': 'ab'[k]}, on)
                else: put(e['id'], t, o, [h[:-1] for h in inner], f, on)
        elif 'highway' in t and e['type'] == 'way':
            r = moved.pop(e['id'], None)
            if r and r.get('drop'): continue
            path = lambda r: r.get('p', []) + (outer[0][r['from']:r.get('to')] if 'from' in r else []) + r.get('end', [])
            roads.append([t['highway'], (r or {}).get('n', t.get('name', '')), r['w'] if r else WIDTH.get(t['highway'], 4), flat(path(r) if r else outer[0])])
            if r and 'trees' in r: roads[-1].append([r['trees']['w'], flat(path(r['trees']))])      # the line that its trees were laid out along
        else:
            k = 'scrub' if e['id'] in DRY else t.get('natural') or t.get('leisure') or t.get('landuse')
            more = [{'c': COURTS[e['id']]}] if e['id'] in COURTS else []
            if k: areas += [[k, t.get('name', ''), t.get('sport', ''), flat(o)] + more for o in outer if len(o) > 3]
    # The running track is a relation, which the main query does not ask for.
    for e in json.loads((OSM / 'track.json').read_text())['elements']:
        t = e['tags']
        areas += [[t['leisure'], t['name'], t['sport'], flat(o)] for o in join([m for m in e['members'] if m['role'] == 'outer'])]
    assert not moved, f'moved roads not found: {list(moved)}'
    roads += [[r['k'], r.get('n', ''), r['w'], flat(r['p'])] + ([0] if r.get('trees') == 0 else []) for r in by_hand['roads'] if 'osm' not in r]
    areas += [[k, n, '', flat(p), {'c': c}] for k, n, p, c in by_hand['areas']]
    for g in gates:
        if 'walk' in g: roads.append(['footway', '', WIDTH['footway'], flat(g.pop('walk'))])
        if 'house' in g: put('gate', {'building': 'yes'}, g['house']['p'], [], g['house'], True)
    for b in by_hand['buildings']: put(b['id'], {'building': 'university' if b.get('on') else 'yes'}, b['p'], [], b, bool(b.get('on')))
    missing = set(fix) - used
    assert not missing, f'corrections for unknown buildings: {missing}'

    shut = [[(x / 10, z / 10) for x, z in zip(b['p'][::2], b['p'][1::2])] for b in buildings if b.get('notice')]
    water, shops = [], []
    for e in json.loads((OSM / 'extra.json').read_text())['elements']:
        t = e.get('tags', {})
        if e['type'] == 'way': water.append([t.get('waterway'), t.get('name', ''), flat(metres(e['geometry']))])
        else:
            (x, z), = metres([e])
            if t.get('amenity') in ('restaurant', 'cafe', 'fast_food') and z > 150 and t.get('name') and not any(inside(x, z, r) for r in shut): shops.append([t['name'], round(x), round(z)])
    # Everything along the streets outside: shops with their signs, power poles, car parks.
    m = lambda f: [(x / 10, z / 10) for x, z in zip(f[::2], f[1::2])]
    seen = {n for n, _, _ in shops}
    stores, poles, wires = [], [], []
    for e in second:
        t = e.get('tags', {})
        if e['type'] == 'node':
            (x, z), = metres([e])
            if t.get('power') == 'pole' and abs(x) < 1000 and abs(z) < 1000: poles.append([round(x, 1), round(z, 1)])
            food = t.get('amenity') in ('restaurant', 'cafe', 'fast_food', 'bar')
            if t.get('name') and (food or 'shop' in t) and z > 150 and not any(inside(x, z, r) for r in shut + campus):
                stores.append((t['name'], x, z))
                if t['name'] not in seen: seen.add(t['name']); shops.append([t['name'], round(x), round(z)])
        elif t.get('power') and 'geometry' in e:
            line = [p for p in metres(e['geometry']) if abs(p[0]) < 1000 and abs(p[1]) < 1000]
            if len(line) > 1: wires.append([round(v, 1) for p in line for v in p])
        elif 'parking' in t.get('amenity', '') and 'geometry' in e:
            areas.append(['parking', t.get('name', ''), t['amenity'], flat(metres(e['geometry']))])
    known = {n for n, _, _ in stores}
    stores += [(n, x, z) for n, x, z in shops if n not in known and not any(inside(x, z, r) for r in campus)]
    # What Street View shows instead: shops that are gone, and shops that are new or stand a little elsewhere.
    changed = set(by_hand['closed']) | {n for n, _, _ in by_hand['shops']}
    stores = [s for s in stores if s[0] not in changed | set(by_hand['quiet'])] + [tuple(s[:3]) for s in by_hand['shops'] + by_hand['signs']]
    shops = [s for s in shops if s[0] not in changed] + [[n, round(x), round(z)] for n, x, z in by_hand['shops']]
    outside = [(i, m(b['p'])) for i, b in enumerate(buildings) if not b['on']]
    around = [(k, w, m(l)) for k, _, w, l, *_ in roads]
    walls = streets.street_walls([p for _, p in outside], [r for r in around if any(abs(x) < 560 and 230 < z < 940 for x, z in r[2])])
    halls = {str(t.pop('osm')) for t in by_hand['temples']}
    walls = [(a, b, n, outside[k][0]) for a, b, n, k in walls if buildings[outside[k][0]]['id'] not in halls]
    ground = streets.Ground(around, [m(b['p']) for b in buildings])
    beside = streets.beside(poles, ground)
    moved = {tuple(a): b for a, b in zip(poles, beside)}
    wires = [[v for p in zip(w[::2], w[1::2]) for v in moved.get(p, p)] for w in wires]
    rows = streets.fronts(walls, stores, ground)
    signed = streets.signs(stores, walls)
    for name, x, z, *hang in by_hand['signs']:          # on this wall only the sign that sticks out over the street
        if hang: min((s for s in signed if s[0] == name), key=lambda s: math.dist(s[1:3], (x, z)))[6] = -1
    # Along the southern half a wall without a sign is a home, even with a shop round the corner.
    beside_door = streets.fronts(walls, [('', x, z) for x, z in by_hand['homes']], ground, 7)
    homes = [r + [1] for r in beside_door if not any(streets.dist_to(s[1:3], r) < 1 for s in signed)]
    rows = [r for r in rows if r + [1] not in homes]
    tiles = streets.on_walls(by_hand['tiles'], rows + homes)
    faces = streets.on_fronts(by_hand['faces'], rows + homes)
    by_hand['curbs'] = streets.off_walls(by_hand['curbs'], ground)
    keep = [(tuple(w['at']), 6) for w in by_hand['wickets']] + [((g['x'], g['z']), 25) for g in gates] + [(tuple(p), 1.1) for p in beside]
    keep += [(q, 2.1) for r in by_hand['curbs'] for a, b in r['rows'] for q in ((a[0] + (b[0] - a[0]) * k / 40, a[1] + (b[1] - a[1]) * k / 40) for k in range(41))]
    keep += [((x, z), .9) for x, z, _ in by_hand['pots']]
    keep += [((a[0] + (b[0] - a[0]) * k / 12, a[1] + (b[1] - a[1]) * k / 12), 1.3) for f in faces if f.get('deck') or f.get('front') in ('stall', 'claw') for a, b in [f['p']] for k in range(13)]
    street = {'faces': faces, 'signs': signed, 'tiles': tiles, 'fronts': rows + homes, 'poles': beside, 'wires': wires} | {k: by_hand[k] for k in ('lots', 'curbs', 'wickets', 'sheds', 'lines', 'paint', 'walls', 'temples', 'trees', 'pots', 'props', 'groves', 'bushes')}
    street['curbs'] = by_hand['curbs'] + streets.kerbside(rows, ground, keep)
    print('poles moved', sum(a != b for a, b in zip(poles, beside)), 'farthest', round(max(math.dist(a, b) for a, b in zip(poles, beside)), 1), 'kerbside rows', len(street['curbs']))
    print('shops', len(stores), 'signs', len(street['signs']), 'fronts', len(street['fronts']), 'poles', len(poles))
    data = {'terrain': terrain(), 'campus': [flat(c) for c in campus], 'buildings': buildings, 'old': old, 'roads': roads, 'areas': areas, 'water': water, 'shops': shops, 'gates': gates, 'street': street, 'cafe': cafe, 'landmarks': landmarks}
    known = {b[k] for b in buildings if b['on'] for k in ('id', 'name')}
    assert all(m['of'] in known for m in landmarks['landmarks']), [m['of'] for m in landmarks['landmarks'] if m['of'] not in known]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    from collections import Counter
    print('buildings', len(buildings), 'on campus', sum(b['on'] for b in buildings), Counter(b['src'] for b in buildings if b['on']), 'bytes', OUT.stat().st_size)


if __name__ == '__main__':
    main()
