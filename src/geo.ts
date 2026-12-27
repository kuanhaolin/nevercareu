/** Lat/lon (WGS84, treated as TWD97) to Taiwan TM2 metres, and the campus frame. Mirrors tools/geo.py. */
const A = 6378137, F = 1 / 298.257222101, E2 = F * (2 - F), K0 = 0.9999;

export function toTM2(lat: number, lon: number): { e: number; n: number } {
  const p = (lat * Math.PI) / 180, d = ((lon - 121) * Math.PI) / 180;
  const ep = E2 / (1 - E2), s = Math.sin(p), co = Math.cos(p), t = Math.tan(p) ** 2, c = ep * co * co, a = d * co;
  const nu = A / Math.sqrt(1 - E2 * s * s), e4 = E2 * E2, e6 = e4 * E2;
  const m = A * ((1 - E2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * p - ((3 * E2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * p)
    + ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * p) - ((35 * e6) / 3072) * Math.sin(6 * p));
  return {
    e: 250000 + K0 * nu * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * ep) * a ** 5) / 120),
    n: K0 * (m + nu * Math.tan(p) * ((a * a) / 2 + ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * ep) * a ** 6) / 720)),
  };
}

/** How far clockwise north has turned on screen for an eye looking at `aim` (x east, z south). 0 when north is up. */
export const azimuth = (eye: { x: number; z: number }, aim: { x: number; z: number }) => Math.atan2(eye.x - aim.x, eye.z - aim.z);

/** Local metres around a school: x east, z south. */
export class LocalFrame {
  private readonly mx: number;
  private readonly my = 110770;
  constructor(readonly lat0: number, readonly lon0: number) {
    this.mx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  }
  fromLatLon(lat: number, lon: number) {
    return { x: (lon - this.lon0) * this.mx, z: -(lat - this.lat0) * this.my };
  }
  toLatLon(x: number, z: number) {
    return { lat: this.lat0 - z / this.my, lon: this.lon0 + x / this.mx };
  }
}
