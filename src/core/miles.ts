// What he passes on the way that is left: borders, the Arctic Circle, the edge of the polar night, the sea, the tunnel under it, the last road, the globe.
import { nearest } from './roads.ts';

/** the Arctic Circle in 2026, degrees north; it moves about 14 m a year */
export const CIRCLE = 66.564;
export type MileId = 'fi' | 'no' | 'circle' | 'dark' | 'sea' | 'tunnel' | 'turn' | 'end';
/** fin: kilometres along the road from there to the globe */
export interface Mile { id: MileId; fin: number }

/** the road reaches a fjord of the Arctic Ocean: behind Lakselv, or in Alta if he comes that way; the south mouth of the Nordkapp tunnel; the turn to Skarsvåg */
const SPOTS: [MileId, number, number][] = [['sea', 70.0808, 24.916], ['sea', 69.965, 23.3688], ['tunnel', 70.8914, 25.679], ['turn', 71.09148, 25.78156]];

/** road: points of latitude, longitude and kilometres to the finish, from him to the globe; land: the country of a point; dark: from there on the sun does not rise any more, kilometres to the finish. In the order he passes them. */
export function miles(road: ArrayLike<number>[], land: (lat: number, lon: number) => string | null, dark: number | null): Mile[] {
  const out: Mile[] = [], n = road.length; if (n < 2) return out;
  const add = (id: MileId, fin: number): void => { if (!out.some((m) => m.id === id)) out.push({ id, fin }); }, at = (i: number) => land(road[i][0], road[i][1]);
  // borders: in steps, then the exact point between two of them
  for (let i = 0, was = at(0), step = Math.max(1, Math.floor(n / 300)); i < n; i += step) {
    const l = at(i); if (!l || l === was) continue;
    if (was && (l === 'fi' || l === 'no')) { let a = Math.max(0, i - step), b = i; while (b - a > 1) { const c = (a + b) >> 1; if (at(c) === l) b = c; else a = c; } add(l, road[b][2]); }
    was = l;
  }
  if (road[0][0] < CIRCLE) for (let i = 1; i < n; i++) if (road[i][0] >= CIRCLE) { const a = road[i - 1], b = road[i], t = (CIRCLE - a[0]) / (b[0] - a[0] || 1); add('circle', a[2] + (b[2] - a[2]) * t); break; }
  if (dark != null) add('dark', dark);
  for (const [id, lat, lon] of SPOTS) { const s = nearest(road, lat, lon); if (s.d < 3 && s.i > 0) add(id, road[s.i - 1][2] + (road[s.i][2] - road[s.i - 1][2]) * s.t); }
  add('end', 0); return out.sort((a, b) => b.fin - a.fin);
}

/** Share of the simulated futures that have reached the globe by the time t, 0..1. ends: when they arrive, evenly picked, sorted. */
export function shareBy(ends: ArrayLike<number>, t: number): number {
  const n = ends.length; if (!n || t < ends[0]) return 0; if (t >= ends[n - 1]) return 1;
  let i = 1; while (ends[i] <= t) i++; return (i - 1 + (t - ends[i - 1]) / (ends[i] - ends[i - 1] || 1)) / (n - 1);
}
