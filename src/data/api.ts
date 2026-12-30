import { OSRM } from '../core/config.ts';
import { unpack, type Packed } from '../core/pack.ts';
import { along, decode, fromPolyline, nearest, type RoadPt } from '../core/roads.ts';
import { cleanTrack, decodeSeed, type TrackPt } from '../core/track.ts';

/** Does this host have our server functions? Unknown until the first answer. */
let hasApi: boolean | null = null;
const isJson = (r: Response) => /json/.test(r.headers.get('content-type') ?? '');

/** Points of the shared recording that are newer than this second; 0 asks for everything. */
export async function fetchTrack(after: number): Promise<TrackPt[] | null> {
  try {
    const r = await fetch('/api/track' + (after ? '?after=' + after : ''), { signal: AbortSignal.timeout(25e3) });
    if (r.ok && isJson(r)) { hasApi = true; return cleanTrack(await r.json()); }
    hasApi = false;
  } catch { /* offline */ }
  return null;
}
/** The snapshot that ships with the site: nearly the whole way in one small file, so the server only sends what is newer. */
export async function fetchSeed(): Promise<TrackPt[]> {
  const { d } = await fetch(`/data/track-seed.json?v=${__BUILD__}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))) as { d: number[] };
  return decodeSeed(d);
}

const CACHE = 'yuraRoad', CACHE_MS = 6 * 36e5;
/** the last roads that came, still with every bend: the piece to the next city and the whole way */
const known: (string | null)[] = [null, null];
let fine: { of: string; pts: RoadPt[] }[] = [];
const bends = (): typeof fine => (fine = known.flatMap((of) => (of ? [fine.find((f) => f.of === of) ?? { of, pts: decode(of, 0) }] : [])));
/** The way he took from one place to the next, along the known road with every bend of it. Null: nobody knows, straight on. */
export function between(a: [number, number], b: [number, number]): [number, number][] | null { for (const { pts } of bends()) { const w = along(pts, a, b); if (w) return w; } return null; }
/** The road ahead of a place with every bend of it, about so many km. Null when no known road leads by. */
export function closely(lat: number, lon: number, km = 6): [number, number][] | null {
  for (const { pts } of bends()) {
    const n = nearest(pts, lat, lon); if (n.d > 0.05) continue;
    const out: [number, number][] = [], from = pts[n.i - 1][2]; for (let i = n.i - 1; i < pts.length && pts[i][2] - from < km; i++) out.push([pts[i][0], pts[i][1]]); if (out.length > 2) return out;
  }
  return null;
}
/** The last whole route kept in this browser: the lines appear at once and the free road service gets fewer requests. */
export function cachedRoute(): { pts: RoadPt[]; n: number } | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) ?? 'null');
    if (!c || Date.now() - c.at >= CACHE_MS) return null; known[1] = c.g; return { pts: fromPolyline(c.g), n: c.n };
  } catch { return null; }
}

/** The planned road through his place as our server keeps it for everybody, a third of what OSRM sends. Null: there is none, OSRM is asked. */
export async function fetchRoad(): Promise<{ pts: RoadPt[]; n: number } | null> {
  const r = await fetch('/api/road', { signal: AbortSignal.timeout(5000) }); if (!r.ok || !isJson(r)) return null;
  const p = (await r.json()) as Packed; known[1] = p.near; return { pts: unpack(p), n: p.n };
}
/** Road route through the points, straight from OSRM as on the original site. When a network blocks it, our function asks instead. */
export async function fetchRoute(pts: [number, number][], n: number | null): Promise<RoadPt[]> {
  const path = pts.map((p) => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(';');
  const read = async (r: Response) => {
    const d = await r.json();
    if (d.code !== 'Ok') throw Error(d.code);
    const g = d.routes[0].geometry as string;
    if (n != null) try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), n, g })); } catch { /* storage is full or off */ }
    known[n != null ? 1 : 0] = g; return fromPolyline(g);
  };
  try { return await read(await fetch(OSRM + path + '?overview=full&geometries=polyline', { signal: AbortSignal.timeout(15e3) })); }
  catch (e) { if (!hasApi) throw e; }
  return read(await fetch('/api/route?p=' + encodeURIComponent(path), { signal: AbortSignal.timeout(25e3) }));
}
