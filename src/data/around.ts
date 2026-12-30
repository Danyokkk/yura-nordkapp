// What stands around him, read from the same open vector tiles the map draws. The server does it for everybody; the page only when the server is silent.
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { dist } from '../core/route.ts';
import { called, unmanned, type Kind, type Spot } from '../core/where.ts';
import { asked } from './asked.ts';
import { nameOf, type Place } from './names.ts';

interface Tile { t: VectorTile; x: number; y: number; z: number; /** the file itself */ raw?: Uint8Array }
export type Get = (z: number, x: number, y: number) => Promise<Tile>;

/** tiles: address with {z}, {x} and {y}. Every tile is asked for once. */
export function tilesFrom(tiles: string, ms = 6000): Get {
  const had = new Map<string, Promise<Tile>>();
  return (z, x, y) => {
    const k = `${z}/${x}/${y}`; let p = had.get(k);
    if (!p) had.set(k, (p = asked(tiles.replace('{z}/{x}/{y}', k), AbortSignal.timeout(ms)).then(async (r) => {
      if (!r.ok) throw Error('tile ' + r.status);
      const raw = new Uint8Array(await r.arrayBuffer()); return { t: new VectorTile(new PbfReader(raw)), x, y, z, raw };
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
      const [lo, la] = where(f, a).coordinates as [number, number], km = dist(lat, lon, la, lo), [name, uk] = nameOf(p);
      // a big town 12 km away says more than a village 3 km away, and a name in Ukrainian is easier to read
      const s = km / (kind === 'city' ? 4 : kind === 'town' ? 2.5 : 1) + (uk ? 0 : 4);
      if (name && s < score) { score = s; best = { name, kind, km, road: null }; }
    }
    if (best) break;
  }
  try { const ref = await roadAt(get, lat, lon); if (best && ref) best.road = ref; } catch { /* no road number, not a problem */ }
  return best;
}
/** The number that is known all over Europe goes first: in Finland the map writes «4» and keeps «E 75» beside it. */
export function refOf(p: Record<string, string>): string {
  if (/^E ?\d/.test(p.ref)) return p.ref;
  for (let i = 1; i < 7; i++) if (p[`route_${i}_network`] === 'e-road' && p[`route_${i}_ref`]) return p[`route_${i}_ref`];
  return p.ref;
}
/** «E 4.15» is a slip road of the E 4, «E 08» is the E 8 */
export const roadName = (ref: string): string => ref.split(';')[0].trim().replace(/^(E ?)0+(?=\d)/, '$1').replace(/^(E ?\d+)\.\d+$/, '$1').replace(/\s+/g, '\u00a0');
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
      if (d < m) { m = d; ref = refOf(p); }
    }
  }
  return ref && roadName(ref);
}

/** The map's points of interest as places where somebody on the road may be: by subclass, then by class. */
const KIND: Record<string, Kind> = {
  fuel: 'fuel', fast_food: 'burger', cafe: 'cafe', restaurant: 'cafe', food_court: 'cafe', bar: 'cafe', pub: 'cafe', bakery: 'cafe', ice_cream: 'cafe',
  supermarket: 'shop', convenience: 'shop', mall: 'shop', department_store: 'shop', kiosk: 'shop', general: 'shop', outdoor: 'shop', hotel: 'hotel', hostel: 'hotel', motel: 'hotel', guest_house: 'hotel',
  station: 'station', halt: 'station', bus_station: 'station', ferry_terminal: 'station', bus_stop: 'stop', border_control: 'border', toilets: 'wc',
  museum: 'sight', attraction: 'sight', viewpoint: 'sight', castle: 'sight', monument: 'sight', gallery: 'sight', theme_park: 'sight', zoo: 'sight', place_of_worship: 'sight', fort: 'sight', ruins: 'sight',
};
const REACH = 350;
/** Everything around him that the tiles know, nearest first. The server asks OpenStreetMap itself, which knows more; this is for when it does not answer. */
export async function spotsAt(get: Get, lat: number, lon: number): Promise<Spot[]> {
  const [fx, fy] = spotOf(14, lat, lon), edge = REACH / ((40075e3 * Math.cos((lat * Math.PI) / 180)) / 2 ** 14), at = new Set<string>();
  for (const dx of [-edge, edge]) for (const dy of [-edge, edge]) at.add(`${Math.floor(fx + dx)}/${Math.floor(fy + dy)}`);
  const list = await Promise.all([...at].map((k) => { const [x, y] = k.split('/').map(Number); return get(14, x, y).catch(() => null); }));
  if (list.every((t) => !t)) throw Error('no tiles');
  const out: Spot[] = [];
  for (const a of list) {
    const L = a?.t.layers.poi;
    for (let i = 0; i < (L?.length ?? 0); i++) {
      const f = L!.feature(i), p = f.properties as Record<string, string>, kind = KIND[p.subclass]; if (!kind) continue;
      const [lo, la] = where(f, a!).coordinates as [number, number], m = dist(lat, lon, la, lo) * 1000, name = p['name:uk'] || (kind === 'sight' && p['name:en']) || p['name:latin'] || p.name || null; if (m > REACH || (!name && (kind === 'sight' || kind === 'stop' || kind === 'shop'))) continue;
      const s: Spot = { kind, name: called(kind, name), m: Math.round(m), at: [+la.toFixed(6), +lo.toFixed(6)] }; if (kind === 'fuel' && unmanned(name)) s.staff = false;
      if (!out.some((o) => o.kind === kind && o.name === s.name && dist(la, lo, ...o.at!) < 0.15)) out.push(s);
    }
  }
  return out.sort((a, b) => a.m - b.m).slice(0, 40);
}
