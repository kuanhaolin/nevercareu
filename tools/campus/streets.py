"""Shop fronts along the streets around the campus: which wall each shop's sign hangs on.

Everything here is in metres in the campus frame (x east, z south).
"""
import math

DRIVE = {'secondary', 'tertiary', 'unclassified', 'residential', 'service', 'pedestrian', 'living_street'}


def closest(x, z, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = min(1, max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return a[0] + dx * t, a[1] + dz * t


def inside(x, z, ring):
    c = False
    for (xi, zi), (xj, zj) in zip(ring, ring[-1:] + ring[:-1]):
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
    return c


def street_walls(rings, roads):
    """Walls that face a street a few steps away: (a, b, outward normal, which ring)."""
    walls = []
    boxes = [(min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r)) for r in rings]
    built = lambda x, z: any(l <= x <= r and t <= z <= d and inside(x, z, ring) for (l, r, t, d), ring in zip(boxes, rings))
    for house, ring in enumerate(rings):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            l = math.dist(a, b)
            if l < 2.4: continue
            nx, nz = (b[1] - a[1]) / l, -(b[0] - a[0]) / l
            mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
            if inside(mx + nx * .4, mz + nz * .4, ring): nx, nz = -nx, -nz
            if built(mx + nx * 1.2, mz + nz * 1.2): continue
            for kind, width, line in roads:
                q = min((closest(mx, mz, p, r) for p, r in zip(line, line[1:])), key=lambda q: math.dist(q, (mx, mz)))
                d = math.dist(q, (mx, mz))
                if kind in DRIVE and d < width / 2 + 6 and (q[0] - mx) * nx + (q[1] - mz) * nz > d * .6:
                    walls.append((a, b, (nx, nz), house))
                    break
    return walls


def terraces(rows):
    """Houses side by side, given one by one with where each starts and ends (x): their outlines, their fronts and the signs on them."""
    houses, faces, signs = [], [], []
    for t in rows:
        line, back = sorted(t['line']), t['back']             # every house runs back the same way, so that neighbours share one wall
        def at(x):
            a, b = next((a, b) for a, b in zip(line, line[1:]) if x <= b[0] or b is line[-1])
            return [x, round(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]), 2)]
        for k, h in enumerate(t['houses']):
            a, b = (at(x) for x in sorted(h['x']))
            ring = [a, b] + [[round(q[0] + back[0], 2), round(q[1] + back[1], 2)] for q in (b, a)]
            houses.append({'id': f"{t['id']}{k}", 'floors': h['floors'], 'p': ring, 'floorsSource': '街景'} | ({} if h.get('corner') else {'wall': h['tile']}))
            faces.append({'p': [a, b]} | {k: h[k] for k in ('tile', 'front', 'c', 'cover', 'top') if k in h})
            if 'sign' in h: signs.append([h['sign'], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    return houses, faces, signs


def painted(paint):
    """Road lines drawn by hand: `off` moves one sideways, `dash` breaks it up (metres on, metres off), `hatch` lays bars across it at an angle."""
    out = []
    for p in paint:
        if not {'off', 'dash', 'hatch'} & p.keys(): out.append(p); continue
        line, run = p['line'], [0]
        for a, b in zip(line, line[1:]): run.append(run[-1] + math.dist(a, b))
        def at(s, off=0):
            k = max(i for i in range(len(line) - 1) if run[i] <= max(s, 0))
            (ax, az), (bx, bz), l = line[k], line[k + 1], run[k + 1] - run[k]
            ux, uz = (bx - ax) / l, (bz - az) / l
            return [round(ax + ux * (s - run[k]) - uz * off, 1), round(az + uz * (s - run[k]) + ux * off, 1)]
        same, off, on, gap = {'w': p['w'], 'c': p['c']}, p.get('off', 0), *p.get('dash', p.get('hatch', (0, 0)))
        if 'hatch' in p: out += [{'line': [at(s, -on / 2), at(s + on, on / 2)]} | same for s in (gap * k for k in range(int((run[-1] - on) / gap) + 1))]
        elif 'dash' in p: out += [{'line': [at(s, off), at(s + on, off)]} | same for s in ((on + gap) * k for k in range(int(run[-1] / (on + gap))))]
        else: out.append({'line': [at(s, off) for s in run]} | same)
    return out


def signs(shops, walls, broad=()):
    """Give every shop a place on the nearest street wall; neighbours move along the wall or up a storey. On the houses in `broad` a sign is as wide as the house."""
    taken, out = {}, []
    for name, x, z in shops:
        reach = sorted((math.dist(closest(x, z, a, b), (x, z)), k) for k, (a, b, *_) in enumerate(walls))
        width = min(5.2, max(2.3, len(name) * .52 + .9))
        best = None
        for d, k in reach[:6]:
            if d > 16: break
            a, b, n, house = walls[k]
            l = math.dist(a, b)
            w = min(5.6 if house in broad else width, l - .2)
            q = closest(x, z, a, b)
            at = min(l - w / 2 - .1, max(w / 2 + .1, math.dist(a, q)))
            for level in (0, 1):
                used = [(c, v) for c, v, h in taken.get(k, []) if h == level]
                spots = [at] + [c + s * ((v + w) / 2 + .15) for c, v in used for s in (-1, 1)]
                spots = [s for s in spots if w / 2 <= s <= l - w / 2 and all(abs(s - c) >= (v + w) / 2 + .1 for c, v in used)]
                if spots:
                    s = min(spots, key=lambda s: abs(s - at))
                    cost = d + abs(s - at) + level * 4
                    if not best or cost < best[0]: best = (cost, k, s, w, level)
        if not best: continue
        _, k, s, w, level = best
        a, b, n, _ = walls[k]
        l = math.dist(a, b)
        taken.setdefault(k, []).append((s, w, level))
        out.append([name, round(a[0] + (b[0] - a[0]) * s / l, 1), round(a[1] + (b[1] - a[1]) * s / l, 1), round(n[0], 3), round(n[1], 3), round(w, 1), level])
    return out


class Ground:
    """What stands where outside: the asphalt and the houses."""

    def __init__(self, roads, rings):
        self.legs = [(a, b, width / 2) for kind, width, line in roads if kind in DRIVE for a, b in zip(line, line[1:])]
        self.houses = [(min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r), r) for r in rings]

    def near(self, x, z, r=12):
        """The same, with only what lies within r metres, so that many questions about one place stay quick."""
        g = Ground((), ())
        g.legs = [(a, b, w) for a, b, w in self.legs if math.dist(closest(x, z, a, b), (x, z)) < w + r]
        g.houses = [h for h in self.houses if h[0] - r < x < h[1] + r and h[2] - r < z < h[3] + r]
        return g

    def clear(self, x, z):
        """Metres from the asphalt; below zero is on it."""
        return min((math.dist(closest(x, z, a, b), (x, z)) - w for a, b, w in self.legs), default=99)

    def wall(self, x, z):
        """Metres from the nearest house; below zero is inside one."""
        best = 99
        for *_, ring in self.houses:
            d = min(math.dist(closest(x, z, a, b), (x, z)) for a, b in zip(ring, ring[1:] + ring[:1]))
            best = min(best, -d if inside(x, z, ring) else d)
        return best


def beside(poles, ground):
    """OpenStreetMap has many power poles a metre or so off: move those to the nearest free spot at the side of the road."""
    out = []
    for x, z in poles:
        g = ground.near(x, z)
        spots = [(0, x, z)] + [(r / 4, x + math.cos(a * math.pi / 16) * r / 4, z + math.sin(a * math.pi / 16) * r / 4) for r in range(1, 33) for a in range(32)]
        # Shops often stand right at the asphalt; a pole there is let onto the edge of it.
        for kerb, wall in ((.15, .3), (-.2, .25), (-.3, .1)):
            hit = next((s for s in spots if g.clear(s[1], s[2]) >= kerb and g.wall(s[1], s[2]) >= wall), None)
            if hit: break
        out.append([round(hit[1], 1), round(hit[2], 1)] if hit else [x, z])
    return out


def fronts(walls, shops, ground, near=32):
    """Street walls close to a shop get an arcade roof and shutters: both ends, the way out, room before the asphalt, building."""
    out = []
    for a, b, n, house in walls:
        if not any(math.dist(closest(x, z, a, b), (x, z)) < near for _, x, z in shops): continue
        g, l, room = ground.near((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, math.dist(a, b) / 2 + 8), math.dist(a, b), 6
        for k in range(int(l) + 2):
            t = min(1, k / l)
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            room = min(room, next((r / 10 for r in range(0, 60) if g.clear(x + n[0] * r / 10, z + n[1] * r / 10) <= 0 or r > 3 and g.wall(x + n[0] * r / 10, z + n[1] * r / 10) < .2), 6))
        out.append([round(v, 1) for v in (*a, *b)] + [round(v, 3) for v in n] + [round(max(0, room), 1), house])
    return out


def kerbside(rows, ground, keep):
    """Motorcycles before the shops: nose to the wall where there is room, else a few close along the wall. `keep` are spots to leave open."""
    out = []
    for ax, az, bx, bz, nx, nz, room, _ in rows:
        l = math.dist((ax, az), (bx, bz))
        if l < 4: continue
        ux, uz, deep = (bx - ax) / l, (bz - az) / l, room >= 2.3
        step, off, half = (.92, room - 1.05, .95) if deep else (2.1, .55, .35)
        g, run = ground.near((ax + bx) / 2, (az + bz) / 2, l / 2 + 6), []
        for k in range(int((l - 1) / step) + 1):
            t = .5 + k * step
            x, z = ax + ux * t + nx * off, az + uz * t + nz * off
            ok = all(math.dist((x, z), q) > r for q, r in keep) and g.clear(x, z) > (.6 if deep else -.6) and all(g.wall(x + nx * s, z + nz * s) > .15 for s in (-half, half))
            if ok: run.append((x, z))
            if run and (not ok or k == int((l - 1) / step)):
                # The row runs from the near side of its first stall to just short of the far side of its last.
                s, e = run[0], run[-1]
                s, e = (s[0] - ux * step / 2, s[1] - uz * step / 2), (e[0] + ux * (step / 2 - .15), e[1] + uz * (step / 2 - .15))
                out.append({'rows': [[[round(s[0], 1), round(s[1], 1)], [round(e[0], 1), round(e[1], 1)]]], 'fill': .62 if deep else .3} | ({} if deep else {'along': True}))
                run = []
    return out


def off_walls(curbs, ground, room=.4):
    """Rows of bicycles and cars drawn by hand, without the stretches that would stand in a wall."""
    out = []
    for c in curbs:
        if not (c.get('bikes') or c.get('cars')): out.append(c); continue
        for a, b in c['rows']:
            n, run = max(1, int(math.dist(a, b) / .3)), []
            for k in range(n + 2):
                q = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
                if k <= n and ground.wall(*q) > (1.2 if c.get('cars') else room): run.append(q); continue
                if len(run) > 4: out.append(c | {'rows': [[[round(v, 1) for v in run[0]], [round(v, 1) for v in run[-1]]]]})
                run = []
    return out


def on_walls(tiles, rows, reach=8):
    """Colours of houses, given somewhere before the house, moved onto the wall they belong to."""
    out = []
    for c, x, z in tiles:
        q = min((closest(x, z, tuple(r[:2]), tuple(r[2:4])) for r in rows), key=lambda q: math.dist(q, (x, z)))
        assert math.dist(q, (x, z)) < reach, f'no wall near {c} {x} {z}'
        out.append([c, round(q[0], 1), round(q[1], 1)])
    return out


def dist_to(point, row):
    """Metres from a point to the wall of a row."""
    return math.dist(closest(*point, tuple(row[:2]), tuple(row[2:4])), point)


def on_fronts(faces, rows, reach=4):
    """Houses drawn by hand, both ends moved onto the street wall that they belong to."""
    out = []
    for f in faces:
        ends = lambda r: [closest(*q, tuple(r[:2]), tuple(r[2:4])) for q in f['p']]
        far = lambda r: sum(math.dist(a, b) for a, b in zip(ends(r), f['p']))
        r = min(rows, key=far)
        assert far(r) < reach and math.dist(*ends(r)) > 1.5, f'no wall for {f} {r[:4]} {far(r):.1f}'
        out.append(f | {'p': [[round(v, 2) for v in q] for q in ends(r)]})
    return out
