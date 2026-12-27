// Houses as people build them in the north, in plain numbers: their outlines come from the map, walls, roofs and doors are added here.
// The 3D scene and the map show the same houses; the map makes them beside the page, so nothing in here needs the 3D library.
import type { House } from '../data/ways.ts';

export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** wall colours: Falu red, white, ochre, grey, blue; and sheet metal for halls */
const WOOD: [number, number, number][] = [[0.23, 0.036, 0.022], [0.23, 0.036, 0.022], [0.20, 0.045, 0.028], [0.62, 0.61, 0.57], [0.60, 0.42, 0.17], [0.55, 0.47, 0.30], [0.27, 0.28, 0.28], [0.13, 0.20, 0.27], [0.10, 0.075, 0.055]], TIN: [number, number, number][] = [[0.42, 0.44, 0.46], [0.60, 0.61, 0.61], [0.20, 0.22, 0.25], [0.30, 0.10, 0.07]];
/** plaster and brick of the blocks of flats */
const FLAT: [number, number, number][] = [[0.60, 0.50, 0.32], [0.60, 0.58, 0.53], [0.33, 0.17, 0.12], [0.46, 0.46, 0.45], [0.56, 0.42, 0.29], [0.24, 0.12, 0.09]];
/** The smallest rectangle around the corners: middle, direction of the long side, half of both sides. */
export function frameOf(r: [number, number][]): { x: number; z: number; ux: number; uz: number; a: number; b: number; fill: number } {
  let best = { x: 0, z: 0, ux: 1, uz: 0, a: 1, b: 1, fill: 0 }, area = Infinity, own = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) own += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.4) continue; const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [x, z] of r) { const u = (x - r[0][0]) * ux + (z - r[0][1]) * uz, v = -(x - r[0][0]) * uz + (z - r[0][1]) * ux; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    const s = (a1 - a0) * (b1 - b0); if (s >= area) continue; area = s; const u = (a0 + a1) / 2, v = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
    best = { x: r[0][0] + u * ux - v * uz, z: r[0][1] + u * uz + v * ux, ux: long ? ux : -uz, uz: long ? uz : ux, a: (long ? a1 - a0 : b1 - b0) / 2, b: (long ? b1 - b0 : a1 - a0) / 2, fill: Math.abs(own) / 2 / s };
  }
  return best;
}
/** Cuts a ring of corners into triangles, one ear after another. */
export function ears(r: [number, number][]): [number, number, number][] {
  const v = r.map((_, i) => i), out: [number, number, number][] = []; let own = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) own += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  const turn = (a: number, b: number, c: number): number => ((r[b][0] - r[a][0]) * (r[c][1] - r[a][1]) - (r[b][1] - r[a][1]) * (r[c][0] - r[a][0])) * Math.sign(own);
  for (let i = 0, miss = 0; v.length > 3 && miss <= v.length; ) {
    const m = v.length; i %= m; const a = v[(i + m - 1) % m], b = v[i], c = v[(i + 1) % m], t = turn(a, b, c);
    if (Math.abs(t) < 1e-6) { v.splice(i, 1); miss = 0; continue; } // on a straight wall
    if (t > 0 && !v.some((p) => p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0)) { out.push([a, b, c]); v.splice(i, 1); miss = 0; } else { i++; miss++; }
  }
  for (let i = 1; i + 1 < v.length; i++) out.push([v[0], v[i], v[i + 1]]);
  return out;
}
type P3 = [number, number, number];
/** the corners of all faces one after another; W: length of the wall, floors + height / 100, seed, kind (0 wall, 0.25 gable, 1 roof, 2 wood and stone, 2.2 the edge of a roof, 3 hall); D: where on the wall the door is; H: for every house its first corner and where it stands */
export interface Raw { P: number[]; Q: number[]; U: number[]; C: number[]; W: number[]; D: number[]; H: number[]; ix: number[] }
const TRIM: P3 = [0.62, 0.61, 0.58], STONE: P3 = [0.24, 0.24, 0.235], ROOFS: P3 = [0.075, 0.07, 0.068];
/** how thick the edge of a roof is */
export const EDGE = 0.16;
const inside = (x: number, z: number, g: [number, number][]): boolean => { let c = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) if (g[i][1] > z !== g[j][1] > z && x < ((g[j][0] - g[i][0]) * (z - g[i][1])) / (g[j][1] - g[i][1]) + g[i][0]) c = !c; return c; };
/** All houses of a list, in metres around (x0, z0). far: for the map, where one looks from above: without porches and balconies, heights counted from the ground under each house */
export function raw(list: House[], height: (x: number, z: number) => number, x0: number, z0: number, far = false): Raw {
  const o: Raw = { P: [], Q: [], U: [], C: [], W: [], D: [], H: [], ix: [] }, { P, Q, U, C, W, D, H, ix } = o;
  /** corners of a flat face that turn left when seen from outside */
  const face = (c: number[][], uv: number[][], col: number[], w: [number, number, number, number], door = -1): void => {
    const b = P.length / 3, e = [0, 1, 2].map((k) => c[1][k] - c[0][k]), f = [0, 1, 2].map((k) => c[c.length - 1][k] - c[0][k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
    c.forEach((p, i) => { P.push(p[0] - x0, p[1], p[2] - z0); Q.push(n[0] / l, n[1] / l, n[2] / l); U.push(...uv[i]); C.push(...col); W.push(...w); D.push(door); }); for (let i = 2; i < c.length; i++) ix.push(b, b + i - 1, b + i);
  };
  for (const h of list) {
    const r = rng(h.key), f = frameOf(h.ring), size = 4 * f.a * f.b * f.fill; if (size < 9) continue; H.push(P.length / 3, h.x, h.z);
    let lo = 0, hi = 0; if (!far) { lo = 1e9; hi = -1e9; for (const [x, z] of h.ring) { const y = height(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); } }
    const seed = Math.floor(r() * 91) / 91, hall = size > 420 && (h.high < 8.2 || h.high > 4.9 && f.b > 13) || (f.fill < 0.62 && size > 260 && h.high < 8.2), shed = size < 42, high = Math.min(40, h.high > 5.6 || h.high < 4.9 ? h.high : hall ? 5.5 : shed ? 2.5 : seed > 0.55 ? 5.1 : 3.1);
    const base = (hi + lo) / 2, y0 = far ? -4 : lo - 0.4, y1 = base + high, floors = shed ? 0 : Math.max(1, Math.round(high / 2.9)), many = floors > 2 && !hall, pick = hall ? TIN : many ? FLAT : WOOD, col = shed ? WOOD[Math.floor(r() * 2.4)] : pick[Math.floor(r() * pick.length)], dim = col.map((c) => c * (0.86 + 0.28 * r())), told = floors + high / 100, side = r() < 0.5 ? 1 : -1, along = 0.3 + 0.4 * r(), extra = r();
    /** what stands out of a wall that starts at (x, z), goes to (dx, dz) and looks to (mx, mz): u along it, v away from it */
    const outside = (x: number, z: number, dx: number, dz: number, mx: number, mz: number, len: number, door: number): void => {
      if (far || hall || shed) return; const at = (u: number, v: number, y: number): P3 => [x + dx * u + mx * v, y, z + dz * u + mz * v];
      const quad = (c: P3[], to: P3, col: number[], w: [number, number, number, number] = [1, 0, seed, 2], uv: number[][] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.5]]): void => {
        const e = [0, 1, 2].map((k) => c[1][k] - c[0][k]), g = [0, 1, 2].map((k) => c[c.length - 1][k] - c[0][k]), look = (e[1] * g[2] - e[2] * g[1]) * to[0] + (e[2] * g[0] - e[0] * g[2]) * to[1] + (e[0] * g[1] - e[1] * g[0]) * to[2]; uv = uv.slice(0, c.length); if (look < 0) { c = [...c].reverse(); uv.reverse(); } face(c, uv, col, w); };
      const M: P3 = [mx, 0, mz], R: P3 = [dx, 0, dz], L: P3 = [-dx, 0, -dz], T: P3 = [0, 1, 0];
      const box = (u0: number, u1: number, v0: number, v1: number, a: number, b: number, col: number[], top = true): void => { quad([at(u0, v1, a), at(u1, v1, a), at(u1, v1, b), at(u0, v1, b)], M, col); quad([at(u0, v0, a), at(u0, v1, a), at(u0, v1, b), at(u0, v0, b)], L, col); quad([at(u1, v0, a), at(u1, v1, a), at(u1, v1, b), at(u1, v0, b)], R, col); if (top) quad([at(u0, v0, b), at(u1, v0, b), at(u1, v1, b), at(u0, v1, b)], T, col); };
      if (door > 0 && !many && high > 3 && extra < 0.62) { // a porch with a roof of its own
        const e = base + 2.52, t = e + 0.66, v = 1.45, run = Math.hypot(1.18, 0.7), slope = (s: number): void => quad([at(door + 1.18 * s, 0, e), at(door + 1.18 * s, v, e), at(door, v, t + 0.04), at(door, 0, t + 0.04)], [dx * s, 1, dz * s], ROOFS, [v, 0, seed, 1], [[0, 0], [v, 0], [v, run], [0, run]]);
        slope(1); slope(-1); quad([at(door - 1.02, v - 0.08, e - 0.2), at(door + 1.02, v - 0.08, e - 0.2), at(door + 1.02, v - 0.08, e + 0.03), at(door, v - 0.08, t), at(door - 1.02, v - 0.08, e + 0.03)], M, TRIM);
        for (const s of [-0.92, 0.92]) box(door + s - 0.06, door + s + 0.06, v - 0.24, v - 0.12, base, e - 0.2, TRIM, false);
        box(door - 1.05, door + 1.05, 0, v - 0.05, y0, base + 0.3, STONE); box(door - 0.62, door + 0.62, v - 0.05, v + 0.3, y0, base + 0.15, STONE);
      } else if (door > 0) { box(door - 0.95, door + 0.95, 0, 0.95, base + 2.72, base + 2.84, TRIM); box(door - 0.9, door + 0.9, 0, 0.9, y0, base + 0.3, STONE); }
      if (many && len > 9) { // balconies one above another
        const wide = 2.9 + 0.7 * ((seed * 53.77) % 1), n = Math.max(1, Math.floor((len - 0.8) / wide)), cell = len / n, own = extra < 0.4 ? dim.map((c) => c * 0.8) : extra < 0.7 ? [0.5, 0.51, 0.52] : [0.62, 0.6, 0.56];
        for (let i = seed > 0.5 ? 1 : 0; i < n; i += 2) { const u = (i + 0.5) * cell; if (door > 0 && Math.abs(u - door) < 2.4) continue; for (let k = 1; k < floors; k++) { const y = base + 0.35 + k * 2.85, w = Math.min(1.35, cell * 0.46); box(u - w, u + w, 0, 1.3, y - 0.14, y + 0.02, [0.5, 0.5, 0.49]); box(u - w, u + w, 0, 1.3, y + 0.1, y + 1.02, own, false); quad([at(u - w, 1.27, y + 0.1), at(u + w, 1.27, y + 0.1), at(u + w, 1.27, y + 1.02), at(u - w, 1.27, y + 1.02)], [-mx, 0, -mz], own); } }
      }
    };
    if (!hall && f.fill > 0.72 && f.b < 9) {
      // a pitched roof over the rectangle, with eaves
      const { ux, uz, a, b } = f, at = (u: number, v: number, y: number) => [f.x + u * ux - v * uz, y, f.z + u * uz + v * ux], pitch = shed ? 0.42 : many ? 0.4 : 0.62, top = y1 + b * pitch, uvw = (len: number, y: number) => [len, y - base], door = shed ? -1 : Math.max(1.4, Math.min(2 * a - 1.4, 2 * a * along));
      const wall = (u0: number, v0: number, u1: number, v1: number, gable: boolean, door = -1): void => { const l = Math.hypot(u1 - u0, v1 - v0), c = [at(u0, v0, y0), at(u1, v1, y0), at(u1, v1, y1)], t = [uvw(0, y0), uvw(l, y0), uvw(l, y1)]; if (gable) { c.push(at((u0 + u1) / 2, (v0 + v1) / 2, top)); t.push(uvw(l / 2, top)); } c.push(at(u0, v0, y1)); t.push(uvw(0, y1)); face(c, t, dim, [l, told, seed, gable ? 0.25 : 0], door); };
      wall(-a, -b, -a, b, true); wall(-a, b, a, b, false, side > 0 ? door : -1); wall(a, b, a, -b, true); wall(a, -b, -a, -b, false, side < 0 ? door : -1);
      for (const s of [1, -1]) { const p = at(-a * s, b * s, 0); outside(p[0], p[2], ux * s, uz * s, -uz * s, ux * s, 2 * a, s === side ? door : -1); }
      const o = shed ? 0.25 : 0.45, yo = y1 - o * pitch, th = EDGE, run = Math.hypot(b + o, top - yo);
      for (const s of [1, -1]) {
        const A = at(-(a + o) * s, (b + o) * s, yo + th), B = at((a + o) * s, (b + o) * s, yo + th), D = at((a + o) * s, 0, top + th), E = at(-(a + o) * s, 0, top + th), dn = (p: number[]) => [p[0], p[1] - th, p[2]], rim = (p: number[], q: number[]): void => { const l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); face([dn(p), dn(q), q, p], [[0, 0], [l, 0], [l, th], [0, th]], TRIM, [l, 0, seed, 2.2]); };
        face([A, B, D, E], [[0, 0], [2 * (a + o), 0], [2 * (a + o), run], [0, run]], ROOFS, [2 * (a + o), 0, seed, 1]); if (!far) { rim(A, B); rim(B, D); rim(E, A); }
      }
      if (!shed && r() < 0.75) { const u = a * (r() - 0.5), q = 0.38, yb = top - 0.5, yt = top + 0.95, k = [[-q, -q], [-q, q], [q, q], [q, -q]].map(([p, v]) => [u + p, v]); for (let i = 0; i < 4; i++) { const p = k[i], n = k[(i + 1) % 4]; face([at(p[0], p[1], yb), at(n[0], n[1], yb), at(n[0], n[1], yt), at(p[0], p[1], yt)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.20, 0.075, 0.055], [1, 0, seed, 2]); } face(k.map((p) => at(p[0], p[1], yt)), [[0, 0], [1, 0], [1, 1], [0, 1]], [0.05, 0.045, 0.04], [1, 0, seed, 2]); }
    } else {
      let own = 0; const g = h.ring; for (let i = 0, j = g.length - 1; i < g.length; j = i++) own += g[j][0] * g[i][1] - g[i][0] * g[j][1];
      const ring = own > 0 ? [...g].reverse() : g, y2 = y1 + 0.35, len = (i: number): number => { const p = ring[i], q = ring[(i + 1) % ring.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }; let front = 0; for (let i = 1; i < ring.length; i++) if (len(i) > len(front)) front = i; // turning so that walls look outwards; the door is in the longest one
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[(i + 1) % ring.length], l = len(i); if (l <= 0.2) continue; const door = i === front && l > 5 ? l * along : -1, dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l;
        face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y2, q[1]], [p[0], y2, p[1]]], [[0, y0 - base], [l, y0 - base], [l, y2 - base], [0, y2 - base]], dim, [l, told, seed, hall ? 3 : 0], door); outside(p[0], p[1], dx, dz, -dz, dx, l, door);
      }
      const b = P.length / 3; for (const [x, z] of ring) { P.push(x - x0, y1 + 0.1, z - z0); Q.push(0, 1, 0); U.push(x - x0, z - z0); C.push(0.09, 0.09, 0.095); W.push(1, 0, seed, 1); D.push(-1); }
      for (const t of ears(ring)) { const [i, j, k] = t, p = ring[i], q = ring[j], s = ring[k], up = (q[1] - p[1]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[1] - p[1]) > 0; ix.push(b + i, b + (up ? j : k), b + (up ? k : j)); }
      if (size > 260) { // air shafts and stairs to the roof, set back from its rim
        const { ux, uz, a, b: w } = f, n = Math.min(7, 1 + Math.floor(size / 420)); for (let i = 0; i < n; i++) {
          const u = (r() * 1.6 - 0.8) * a, v = (r() * 1.6 - 0.8) * w, p = 0.8 + r() * 1.5, q = 0.7 + r() * 0.9, up = y1 + 0.1 + 0.8 + r() * 1.1, k = [[-p, -q], [-p, q], [p, q], [p, -q]].map(([e, g]) => [f.x + (u + e) * ux - (v + g) * uz, f.z + (u + e) * uz + (v + g) * ux]);
          if (![[-1.6, -1.6], [-1.6, 1.6], [1.6, 1.6], [1.6, -1.6]].every(([e, g]) => inside(f.x + (u + e * p) * ux - (v + g * q) * uz, f.z + (u + e * p) * uz + (v + g * q) * ux, ring))) continue; const tone = 0.22 + 0.2 * r();
          for (let e = 0; e < 4; e++) { const c = k[e], d = k[(e + 1) % 4]; face([[c[0], y1, c[1]], [d[0], y1, d[1]], [d[0], up, d[1]], [c[0], up, c[1]]], [[0, 0], [1, 0], [1, 1], [0, 1]], [tone, tone, tone * 1.03], [1, 0, seed, 2]); }
          face(k.map(([x, z]) => [x, up, z]), [[0, 0], [1, 0], [1, 1], [0, 1]], [tone, tone, tone], [1, 0, seed, 2]);
        }
      }
    }
  }
  return o;
}
