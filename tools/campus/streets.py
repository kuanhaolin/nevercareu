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
    """Walls that face a street a few steps away: (a, b, outward normal)."""
    walls = []
    boxes = [(min(p[0] for p in r), max(p[0] for p in r), min(p[1] for p in r), max(p[1] for p in r)) for r in rings]
    built = lambda x, z: any(l <= x <= r and t <= z <= d and inside(x, z, ring) for (l, r, t, d), ring in zip(boxes, rings))
    for ring in rings:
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
                    walls.append((a, b, (nx, nz)))
                    break
    return walls


def signs(shops, walls):
    """Give every shop a place on the nearest street wall; neighbours move along the wall or up a storey."""
    taken, out = {}, []
    for name, x, z in shops:
        reach = sorted((math.dist(closest(x, z, a, b), (x, z)), k) for k, (a, b, _) in enumerate(walls))
        width = min(5.2, max(2.3, len(name) * .52 + .9))
        best = None
        for d, k in reach[:6]:
            if d > 16: break
            a, b, n = walls[k]
            l = math.dist(a, b)
            w = min(width, l - .2)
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
        a, b, n = walls[k]
        l = math.dist(a, b)
        taken.setdefault(k, []).append((s, w, level))
        out.append([name, round(a[0] + (b[0] - a[0]) * s / l, 1), round(a[1] + (b[1] - a[1]) * s / l, 1), round(n[0], 3), round(n[1], 3), round(w, 1), level])
    return out


def fronts(walls, shops, near=32):
    """Street walls close to a shop get an arcade roof and shutters."""
    keep = [w for w in walls if any(math.dist(closest(x, z, w[0], w[1]), (x, z)) < near for _, x, z in shops)]
    return [[round(v, 1) for v in (*a, *b)] + [round(v, 3) for v in n] for a, b, n in keep]
