// The planned road in a small file. What lies ahead of him and around him is there with every point the page would keep itself; the long way behind him is thinned,
// and every point that is left knows how long the way to it was, so the kilometres stay the same.
import { ROAD_BEND, ROAD_STEP } from './config.ts';
import { decode, nearest, type RoadPt } from './roads.ts';
import { dist } from './route.ts';

/** n: number of the next city; d: three numbers for each point; own: length of the way he has done, for the first points; near: the road around him with all its bends */
export interface Packed { n: number; km: number; d: string; own: string; near: string }

/** km around him that stay as they are, metres by which the thinned line may leave the road, km between two points at most */
const AROUND = 40, OFF = 12, LONGEST = 3;

/** whole numbers as letters, the way Google's polylines do it */
const put = (v: number): string => { let s = '', x = v < 0 ? ~(v << 1) : v << 1; while (x >= 32) { s += String.fromCharCode((32 | (x & 31)) + 63); x >>= 5; } return s + String.fromCharCode(x + 63); };
function* take(s: string): Generator<number, void> { for (let i = 0; i < s.length;) { let b: number, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); yield r & 1 ? ~(r >> 1) : r >> 1; } }
const line = (l: RoadPt[]): string => { let s = '', a = 0, o = 0; for (const p of l) { const A = Math.round(p[0] * 1e5), O = Math.round(p[1] * 1e5); s += put(A - a) + put(O - o); a = A; o = O; } return s; };

/** The points without which the line would leave the road (Douglas and Peucker). */
function thin(p: RoadPt[]): number[] {
  const keep = new Uint8Array(p.length), todo: [number, number][] = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!; if (b - a < 2) continue; const A = p[a], k = Math.cos((A[0] * Math.PI) / 180) * 111200, x = (p[b][1] - A[1]) * k, y = (p[b][0] - A[0]) * 111200, l = x * x + y * y || 1; let far = -1, d = OFF;
    for (let i = a + 1; i < b; i++) { const u = (p[i][1] - A[1]) * k, v = (p[i][0] - A[0]) * 111200, t = Math.max(0, Math.min(1, (u * x + v * y) / l)), e = Math.hypot(u - x * t, v - y * t); if (e > d) { d = e; far = i; } }
    if (far < 0 && l > (LONGEST * 1000) ** 2) far = (a + b) >> 1; if (far > 0) { keep[far] = 1; todo.push([a, far], [far, b]); }
  }
  return p.flatMap((_, i) => (keep[i] ? [i] : []));
}

/** geometry: the answer of OSRM for the whole way; pos: where he is */
export function pack(geometry: string, n: number, pos: readonly number[]): Packed {
  const all = decode(geometry, 0), l = decode(geometry, ROAD_STEP, ROAD_BEND), here = l[Math.max(1, nearest(l, pos[0], pos[1]).i)][2];
  // the way he has done is measured from one point to the next, without those that are there only for a bend
  const own: number[] = [0]; let last = 0, sum = 0; for (let i = 1; i < l.length; i++) { const d = dist(l[last][0], l[last][1], l[i][0], l[i][1]); own.push(sum + d); if (!l[i][3]) { sum += d; last = i; } }
  let from = 0; for (let i = 0; i < l.length && l[i][2] < here - AROUND; i++) if (!l[i][3]) from = i;
  const kept = thin(l.slice(0, from + 1)); for (let i = from + 1; i < l.length; i++) kept.push(i);
  let d = '', o = '', a = 0, b = 0, k = 0, w = 0, q: RoadPt | null = null;
  for (const i of kept) {
    const p = l[i], A = Math.round(p[0] * 1e5), B = Math.round(p[1] * 1e5), K = Math.round(p[2] * 1000), guess = q ? Math.round(dist(q[0], q[1], p[0], p[1]) * 1000) : 0;
    d += put(A - a) + put(B - b) + put((K - k - guess) * 2 + (i > from ? p[3] ?? 0 : 0)); if (i <= from) { const W = Math.round(own[i] * 1000); o += put(W - w - (K - k)); w = W; } a = A; b = B; k = K; q = p;
  }
  return { n, km: l[l.length - 1][2], d, own: o, near: line(all.filter((p) => Math.abs(p[2] - here) < AROUND)) };
}
/** Points with the kilometres to the end, as fromPolyline() gives them; those far behind him carry the length of the way since the one before. */
export function unpack(p: Packed): RoadPt[] {
  const out: RoadPt[] = [], more = take(p.own), get = take(p.d); let a = 0, b = 0, k = 0, q: RoadPt | null = null;
  for (;;) {
    const x = get.next().value; if (x == null) return out; const y = get.next().value!, z = get.next().value!, lat = (a += x) / 1e5, lon = (b += y) / 1e5, step: number = (z >> 1) + (q ? Math.round(dist(q[0], q[1], lat, lon) * 1000) : 0), w = more.next().value; k += step;
    out.push((q = w != null ? [lat, lon, p.km - k / 1000, 0, (step + w) / 1000] : z & 1 ? [lat, lon, p.km - k / 1000, 1] : [lat, lon, p.km - k / 1000]));
  }
}
