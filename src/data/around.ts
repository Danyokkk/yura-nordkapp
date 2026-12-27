// What stands around him, read from the same open vector tiles the map draws. The server does it for everybody; the page only when the server is silent.
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { dist } from '../core/route.ts';
import type { Spot } from '../core/doing.ts';
import { NAMES_UK, type Place } from './names.ts';

interface Tile { t: VectorTile; x: number; y: number; z: number }
export type Get = (z: number, x: number, y: number) => Promise<Tile>;

/** tiles: address with {z}, {x} and {y}. Every tile is asked for once. */
export function tilesFrom(tiles: string, ms = 6000): Get {
  const had = new Map<string, Promise<Tile>>();
  return (z, x, y) => {
    const k = `${z}/${x}/${y}`; let p = had.get(k);
    if (!p) had.set(k, (p = fetch(tiles.replace('{z}/{x}/{y}', k), { signal: AbortSignal.timeout(ms) }).then(async (r) => {
      if (!r.ok) throw Error('tile ' + r.status);
      return { t: new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))), x, y, z };
    })));
    p.catch(() => had.delete(k)); return p; // one that failed is asked for again next time
  };
}
const spotOf = (z: number, lat: number, lon: number): [number, number] => {
  const n = 2 ** z, s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const here = (get: Get, z: number, lat: number, lon: number): Promise<Tile> => { const [x, y] = spotOf(z, lat, lon); return get(z, Math.floor(x), Math.floor(y)); };
const where = (f: VectorTileFeature, a: Tile) => f.toGeoJSON(a.x, a.y, a.z).geometry as { type: string; coordinates: any };

/** Nearest known town and the road he is on. */
export async function placeAt(get: Get, lat: number, lon: number): Promise<Place | null> {
  let best: Place | null = null, score = Infinity;
  for (const z of [9, 7]) {
    const a = await here(get, z, lat, lon), L = a.t.layers.place;
    for (let i = 0; i < (L?.length ?? 0); i++) {
      const f = L.feature(i), p = f.properties as Record<string, string>, kind = p.class;
      if (kind !== 'city' && kind !== 'town' && kind !== 'village') continue;
      const [lo, la] = where(f, a).coordinates as [number, number], km = dist(lat, lon, la, lo), latin = p['name:latin'] || p.name, uk = p['name:uk'] || NAMES_UK[latin];
      // a big town 12 km away says more than a village 3 km away, and a name in Ukrainian is easier to read
      const s = km / (kind === 'city' ? 4 : kind === 'town' ? 2.5 : 1) + (uk ? 0 : 4);
      if (latin && s < score) { score = s; best = { name: uk || latin, kind, km, road: null }; }
    }
    if (best) break;
  }
  try { const ref = await roadAt(get, lat, lon); if (best && ref) best.road = ref; } catch { /* no road number, not a problem */ }
  return best;
}
/** «E 4.15» is a slip road of the E 4 */
export const roadName = (ref: string): string => ref.split(';')[0].trim().replace(/^(E ?\d+)\.\d+$/, '$1').replace(/\s+/g, '\u00a0');
/** number of the big road within 180 m, as «E 4» */
async function roadAt(get: Get, lat: number, lon: number): Promise<string | null> {
  const b = await here(get, 12, lat, lon), N = b.t.layers.transportation_name, k = Math.cos((lat * Math.PI) / 180);
  let m = 180, ref: string | null = null;
  for (let i = 0; i < (N?.length ?? 0); i++) {
    const f = N.feature(i), p = f.properties as Record<string, string>;
    if (!p.ref || !/motorway|trunk|primary|secondary/.test(p.class)) continue;
    const g = where(f, b);
    if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue; // shields are points without a line
    for (const l of g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]) for (let j = 1; j < l.length; j++) {
      const ax = (l[j - 1][0] - lon) * k, ay = l[j - 1][1] - lat, dx = (l[j][0] - l[j - 1][0]) * k, dy = l[j][1] - l[j - 1][1];
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + dx * t, ay + dy * t) * 111200;
      if (d < m) { m = d; ref = p.ref; }
    }
  }
  return ref && roadName(ref);
}

/** classes of the map's points of interest where somebody on the road sits down or shops; how near it must be to mean him, metres */
const KINDS: Record<string, [Spot['kind'], number]> = {
  fuel: ['fuel', 130], cafe: ['cafe', 60], fast_food: ['cafe', 60], restaurant: ['cafe', 60], bar: ['cafe', 45], bakery: ['cafe', 45], ice_cream: ['cafe', 40],
  shop: ['shop', 55], grocery: ['shop', 70], supermarket: ['shop', 80], convenience: ['shop', 60], lodging: ['hotel', 50],
};
/** The filling station, shop, café or hotel he stands at, if any. A filling station wins: its café and shop are part of it. */
export async function spotAt(get: Get, lat: number, lon: number): Promise<Spot | null> {
  const [fx, fy] = spotOf(14, lat, lon), edge = 140 / ((40075e3 * Math.cos((lat * Math.PI) / 180)) / 2 ** 14), at = new Set<string>();
  for (const dx of [-edge, edge]) for (const dy of [-edge, edge]) at.add(`${Math.floor(fx + dx)}/${Math.floor(fy + dy)}`);
  const list = await Promise.all([...at].map((k) => { const [x, y] = k.split('/').map(Number); return get(14, x, y).catch(() => null); }));
  if (list.every((t) => !t)) throw Error('no tiles');
  let best: Spot | null = null, score = 1;
  for (const a of list) {
    const L = a?.t.layers.poi;
    for (let i = 0; i < (L?.length ?? 0); i++) {
      const f = L!.feature(i), p = f.properties as Record<string, string>, k = KINDS[p.subclass] ?? KINDS[p.class]; if (!k || p.subclass === 'charging_station') continue; // the map calls a charging post in a car park «fuel» too
      const [lo, la] = where(f, a!).coordinates as [number, number], m = dist(lat, lon, la, lo) * 1000, s = (m / k[1]) * (k[0] === 'fuel' ? 0.6 : 1);
      if (m <= k[1] && s < score) { score = s; best = { kind: k[0], name: p['name:latin'] || p.name || null, m: Math.round(m), at: [+la.toFixed(6), +lo.toFixed(6)] }; }
    }
  }
  return best;
}
