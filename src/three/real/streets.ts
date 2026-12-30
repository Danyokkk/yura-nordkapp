// The other roads around him: side streets, yards, forest tracks, bridges over his road. Pieces of their lines, laid on the measured ground.
import { BufferAttribute, BufferGeometry } from 'three';
import { CLASSES, curve, thin, type Way } from '../../core/course.ts';
import { smooth } from '../../core/frame.ts';
import { lite } from '../gl.ts';

/** metres between two rows, rows in one piece */
const ROW = lite ? 8 : 5, LONG = 20;
export interface Lane { way: Way; /** x and z of the middle */ p: number[][]; x: number; z: number; /** first and last point of the whole line and metres to this piece: a bridge goes straight between them */ from: number[]; to: number[]; at: number; all: number; /** the least and the greatest x and z */ box: [number, number, number, number] }
/** Cuts a line into smooth pieces; used: the parts of it that already belong to his road. */
export function lanes(w: Way, used: [number, number][] | undefined): Lane[] {
  const n = w.p.length / 2, spans: [number, number][] = [], out: Lane[] = []; if (w.over === 'tunnel') return out;
  let a0 = 0; for (const [a, b] of (used ?? []).slice().sort((p, q) => p[0] - q[0])) { spans.push([a0, a]); a0 = Math.max(a0, b); } spans.push([a0, n - 1]);
  for (const [a, b] of spans) {
    if (b - a < 1) continue; const raw: number[][] = []; for (let i = a; i <= b; i++) raw.push([w.p[i * 2], w.p[i * 2 + 1]]);
    let all = 0; for (let i = 1; i < raw.length; i++) all += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); if (all < 3) continue;
    const line = curve(thin(raw, 0.25), Math.min(ROW, all / 2)), end = raw[raw.length - 1]; line.push(end);
    for (let i = 0; i + 1 < line.length; i += LONG) { const p = line.slice(i, i + LONG + 1), m = p[p.length >> 1], X = p.map((q) => q[0]), Z = p.map((q) => q[1]); out.push({ box: [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)], way: w, p, x: m[0], z: m[1], from: raw[0], to: end, at: i * Math.min(ROW, all / 2), all }); }
  }
  return out;
}
/** height: what one can stand on there; gap: metres to the edge of the asphalt of his road, below 0 on it */
export interface Under { height(x: number, z: number): number; gap(x: number, z: number): number }
/** The ends of a line that lie in this piece, with the direction into it. */
const ends = (l: Lane): number[][] => { const p = l.p, n = p.length - 1, out: number[][] = [], add = (a: number[], b: number[]): void => { const q = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; out.push([a[0], a[1], (b[0] - a[0]) / q, (b[1] - a[1]) / q]); }; if (Math.hypot(p[0][0] - l.from[0], p[0][1] - l.from[1]) < 0.1) add(p[0], p[1]); if (Math.hypot(p[n][0] - l.to[0], p[n][1] - l.to[1]) < 0.1) add(p[n], p[n - 1]); return out; };
/** One street goes on as the other: that is no crossing. */
const follows = (a: Lane, b: Lane): boolean => ends(a).some((p) => ends(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2 && p[2] * q[2] + p[3] * q[3] < -0.8));
/** The streets that meet this one: first those that lie on top there, the greater ones, then the others. */
function meeting(l: Lane, all: Lane[]): [Lane[], Lane[]] {
  const out: [Lane[], Lane[]] = [[], []], [a, b, c, d] = l.box, rank = CLASSES.indexOf(l.way.cls), me = all.indexOf(l); if (l.way.over) return out;
  all.forEach((o, i) => { const m = l.way.half + o.way.half + 7; if (o.way === l.way || o.way.over || o.box[0] > b + m || o.box[1] < a - m || o.box[2] > d + m || o.box[3] < c - m || follows(l, o)) return; const r = CLASSES.indexOf(o.way.cls); out[r < rank || (r === rank && i < me) ? 0 : 1].push(o); });
  return out;
}
/** Metres from a place to the edge of the nearest of these streets, below 0 on it. */
function away(list: Lane[], x: number, z: number): number {
  let d = 99;
  for (let k = 0; k < list.length; k++) { // asked for every point of every street: no small arrays here
    const l = list[k], p = l.p, b = l.box, half = l.way.half, m = half + 9; if (x < b[0] - m || x > b[1] + m || z < b[2] - m || z > b[3] + m) continue;
    let ax = p[0][0], az = p[0][1], best = 1e9;
    for (let i = 1; i < p.length; i++) { const q = p[i], bx = q[0] - ax, bz = q[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1))), ex = x - ax - bx * t, ez = z - az - bz * t; best = Math.min(best, ex * ex + ez * ez); ax = q[0]; az = q[1]; }
    d = Math.min(d, Math.sqrt(best) - half);
  }
  return d;
}
/** a street gets wider over the last metres before his road */
const MOUTH = 8;
interface Row { x: number; z: number; ux: number; uz: number; s: number; h: number; /** the part of it that lies beside his road, metres to the left of the middle */ lo: number; hi: number; /** his road is close */ close: boolean }
/** The rows of a piece: every one is cut off where his road begins, so the street ends along its edge, however the two lie to each other. */
function rows(l: Lane, g: Under, meets: Lane[]): Row[][] {
  const p = l.p, n = p.length, h0 = l.way.half, S = [0], D = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)], q = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / q, (b[1] - a[1]) / q]; }), out: Row[][] = [];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const total = S[n - 1], over = l.way.over === 'bridge'; let i = 0;
  /** null: all of it lies on his road */
  const at = (s: number): Row | null => {
    while (i > 0 && S[i] > s) i--; while (i < n - 2 && S[i + 1] < s) i++; const t = Math.max(0, Math.min(1, (s - S[i]) / (S[i + 1] - S[i] || 1))), m = (a: number, b: number) => a + (b - a) * t; let ux = m(D[i][0], D[i + 1][0]), uz = m(D[i][1], D[i + 1][1]); const q = Math.hypot(ux, uz) || 1; ux /= q; uz /= q;
    const x = m(p[i][0], p[i + 1][0]), z = m(p[i][1], p[i + 1][1]), r: Row = { x, z, ux, uz, s, h: h0, lo: -h0, hi: h0, close: false }; if (over) return r; // it passes above
    const e = g.gap(x, z); if (e > MOUTH + h0 + 4) return r;
    const steep = Math.abs(g.gap(x + ux, z + uz) - e); r.close = true; const h = (r.h = h0 + Math.max(0, 1 - Math.max(0, e) / MOUTH) ** 2 * smooth(0.55, 0.95, steep) * Math.min(3.4, h0 * 0.95));
    const on = (d: number): boolean => g.gap(x + uz * d, z - ux * d) < 0, a = on(-h), b = on(h), c = on(0); r.lo = -h; r.hi = h; if (c && a === b) return null; // lengthwise into his road: a wide row would lie right across it
    const cut = (d0: number, d1: number): number => { for (let k = 0; k < 6; k++) { const d = (d0 + d1) / 2; if (on(d)) d0 = d; else d1 = d; } return d1; }; // from a place on his road to one beside it
    if (a) r.lo = cut(-h, c ? h : 0); if (b) r.hi = cut(h, c ? -h : 0); if (r.hi - r.lo < 0.1) return null; return r;
  };
  let line: Row[] = [], last: number | null = null;
  const edge = (a: number, b: number): Row | null => { let r: Row | null = null; for (let k = 0; k < 5; k++) { const m = (a + b) / 2, q = at(m); if (q) { r = q; a = m; } else b = m; } return r; }; // from a row beside his road to one on it
  for (let s = 0, end = false; !end; ) {
    if (s >= total) { s = total; end = true; } const r = at(s);
    if (r) { if (!line.length && last !== null) { const e = edge(s, last); if (e) line.push(e); } line.push(r); } else if (line.length) { const e = edge(line[line.length - 1].s, s); if (e) line.push(e); if (line.length > 1) out.push(line); line = []; }
    last = s; const e = over ? 99 : r ? g.gap(r.x, r.z) : 0; s += e < 2.5 ? 1 : e < MOUTH + h0 + 4 || (r && meets.length && away(meets, r.x, r.z) < h0 + 3) ? 2 : ROW;
  }
  if (line.length > 1) out.push(line); return out;
}
/** One surface out of many pieces, in metres around (x0, z0); all: the streets that may cross these. */
export function pave(list: Lane[], g: Under, x0: number, z0: number, all: Lane[] = list): BufferGeometry | null {
  const P: number[] = [], Q: number[] = [], U: number[] = [], A: number[] = [], R: number[] = [], ix: number[] = [];
  for (const l of list) { const [above, below] = meeting(l, all), meets = [...above, ...below]; for (const line of rows(l, g, meets)) {
    const h0 = l.way.half, over = l.way.over === 'bridge', C = 7, n = line.length, mid: number[] = [], tilt: number[] = [], w = (i: number): number => (line[Math.min(n - 1, i + 1)].s - line[Math.max(0, i - 1)].s) / 2;
    const ya = over ? g.height(l.from[0], l.from[1]) : 0, yb = over ? g.height(l.to[0], l.to[1]) : 0;
    for (const { x, z, ux, uz } of line) { const yl = g.height(x + uz * h0, z - ux * h0), yr = g.height(x - uz * h0, z + ux * h0); mid.push((g.height(x, z) * 2 + yl + yr) / 4); tilt.push(Math.max(-0.1, Math.min(0.1, (yl - yr) / (2 * h0)))); }
    line.forEach(({ x, z, ux, uz, s, h, lo, hi, close }, i) => {
      // where his road cuts it off there is no shoulder: its points lie together under the edge
      const none = (d: number): boolean => close && (g.gap(x + uz * d, z - ux * d) < 0.6 || g.gap(x + uz * d * 0.8, z - ux * d * 0.8) < 0.6), cl = lo > -h || none(-h - 2.3), cr = hi < h || none(h + 2.3), cols = over ? [-h - 0.92, -h - 0.9, -h, 0, h, h + 0.9, h + 0.92] : [cl ? lo - 0.02 : -h - 2.3, cl ? lo - 0.01 : -h - 0.8, lo, (lo + hi) / 2, hi, cr ? hi + 0.01 : h + 0.8, cr ? hi + 0.02 : h + 2.3], along = l.at + s;
      let sum = 0, y = 0; for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) { const q = Math.max(0, 1 - Math.abs(line[k].s - s) / (ROW * 1.05)) * w(k); sum += q; y += mid[k] * q; } y = over ? ya + (yb - ya) * Math.min(1, along / l.all) + 0.05 : (sum ? y / sum : mid[i]) + 0.05;
      const taper = !over && close && (lo > -h || hi < h) ? 1 - smooth(0, 2, hi - lo) : 0; // where his road leaves only a narrow strip of it, that strip runs out in the snow
      const t = over ? 0 : tilt[i], base = P.length / 3, Y: number[] = [], cross = meets.length > 0 && away(meets, x, z) < h + 7;
      for (const d of cols) {
        const px = x + uz * d, pz = z - ux * d, e = Math.abs(d) - h, plane = y + t * d, k = over ? 0 : smooth(0, 1.4, e), ground = over ? 0 : g.height(px, pz), near = close ? Math.max(0, 1 - Math.max(0, g.gap(px, pz)) / MOUTH) ** 2 : 0, own = plane * (1 - k) + (ground + (e > 1.5 ? -0.22 : 0.03)) * k; let open = 0;
        let v = over && e > 0.91 ? plane - 1.1 : near ? own * (1 - near) + (ground + (e > 1.5 ? -0.22 : 0.035)) * near : own, worn = smooth(0.2, 0.9, near); if (close && !over && e < 0.5) v = Math.max(v, Math.min(ground + 0.03 + 0.03 * smooth(0, 2.5, g.gap(px, pz)), v + 0.1)); // the shoulder of his road does not come up through it
        if (cross) { // where another street comes in: no shoulder, the same packed snow on both, and the greater one on top
          const o = away(above, px, pz), q = Math.min(o, away(below, px, pz)), m = (open = Math.max(0, 1 - Math.max(0, q) / 6) ** 2); worn = Math.max(worn, smooth(0.2, 0.9, m)); v = e > 0.5 && q < 0.7 ? ground - 0.4 : v * (1 - m) + (e > 0.5 ? v : ground + (o < 0.3 ? 0.012 : 0.04)) * m;
        }
        Y.push(v); P.push(px - x0, v, pz - z0); U.push(d, along); A.push(px, pz, (h0 > 2.95 ? 0 : -1) - 0.3 * (1 - open) * Math.min(1, taper * 2), over || e > 1.5 ? 1 : close ? 1 - smooth(9, 15, g.gap(px, pz)) : 0); R.push(ux, uz, h - taper, worn); // third: a narrow street, and how much of an edge its narrow end keeps beside his road; fourth: close to him, where feet and wheels stand on it
      }
      const up = i && !over ? (mid[i] - mid[i - 1]) / (Math.hypot(x - line[i - 1].x, z - line[i - 1].z) || 1) : 0;
      for (let c = 0; c < C; c++) { const e = Math.max(0, c - 1), f = Math.min(C - 1, c + 1), dd = cols[f] - cols[e], sd = (over && (c < 1 || c > C - 2)) || dd < 0.05 ? 0 : (Y[f] - Y[e]) / dd, v = 1 / Math.hypot(sd, 1, up); Q.push((-sd * uz - up * ux) * v, v, (sd * ux - up * uz) * v); }
      if (i) for (let c = 1; c < C; c++) { const v = base + c; ix.push(v - C - 1, v - 1, v - C, v - C, v - 1, v); }
    });
  } }
  if (!ix.length) return null;
  const o = new BufferGeometry(); for (const [k, v, n] of [['position', P, 3], ['normal', Q, 3], ['uv', U, 2], ['aP', A, 4], ['aRoad', R, 4]] as const) o.setAttribute(k, new BufferAttribute(new Float32Array(v), n)); o.setIndex(ix); o.computeBoundingSphere(); return o;
}
