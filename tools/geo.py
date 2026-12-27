"""Lat/lon (WGS84 ~= TWD97) <-> Taiwan TM2 metres, plus the campus frame."""
import numpy as np

A, F = 6378137.0, 1 / 298.257222101
E2 = F * (2 - F)
K0, E0 = 0.9999, 250000.0


def _merid(p):
    e4, e6 = E2**2, E2**3
    return A * ((1 - E2/4 - 3*e4/64 - 5*e6/256) * p - (3*E2/8 + 3*e4/32 + 45*e6/1024) * np.sin(2*p)
                + (15*e4/256 + 45*e6/1024) * np.sin(4*p) - (35*e6/3072) * np.sin(6*p))


def to_tm2(lat, lon, lon0=121.0):
    """EPSG:3826 (lon0=121) or EPSG:3825 for Penghu, Kinmen, Matsu (lon0=119)."""
    p, d = np.radians(lat), np.radians(np.asarray(lon) - lon0)
    ep = E2 / (1 - E2)
    n = A / np.sqrt(1 - E2 * np.sin(p)**2)
    t, c, a = np.tan(p)**2, ep * np.cos(p)**2, d * np.cos(p)
    e = E0 + K0 * n * (a + (1 - t + c) * a**3/6 + (5 - 18*t + t*t + 72*c - 58*ep) * a**5/120)
    m = K0 * (_merid(p) + n * np.tan(p) * (a*a/2 + (5 - t + 9*c + 4*c*c) * a**4/24 + (61 - 58*t + t*t + 600*c - 330*ep) * a**6/720))
    return e, m


def from_tm2(e, n, lon0=121.0):
    """Inverse by fixed-point iteration on the forward transform."""
    e, n = np.asarray(e, float), np.asarray(n, float)
    lat, lon = n / 110700.0, lon0 + (e - E0) / 102000.0
    for _ in range(12):
        fe, fn = to_tm2(lat, lon, lon0)
        lat = lat + (n - fn) / 110700.0
        lon = lon + (e - fe) / (111320.0 * np.cos(np.radians(lat)))
    return lat, lon


# Campus frame: metres from this point, x east, z south (kept from the prototype).
LAT0, LON0 = 24.9685, 121.1925
MX, MY = 111320 * np.cos(np.radians(LAT0)), 110770.0


def campus_to_latlon(x, z):
    return LAT0 - np.asarray(z) / MY, LON0 + np.asarray(x) / MX
