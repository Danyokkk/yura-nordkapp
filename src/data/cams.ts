// The road cameras of Finland (Fintraffic, a new picture every ten minutes or so) and of Norway (norway.ts): open pictures of the real road. No key is needed.
import { nearest, type RoadPt } from '../core/roads.ts';
import { norCams, norPicture, norShots, norwegian } from './norway.ts';

export interface Cam { id: string; lat: number; lon: number }
/** a camera beside his road; fin: kilometres along the road from there to the finish */
export interface RoadCam extends Cam { fin: number }
/** One picture of a camera. way: 1 looks where he goes, -1 where he comes from, 0 down at the asphalt, 2 aside; at: when it was taken, unix ms */
export interface View { id: string; way: 1 | -1 | 0 | 2; at: number }
export interface Feature {
  id: string; geometry: { coordinates: number[] };
  properties: { collectionStatus?: string; municipality?: string; presets?: { id: string; inCollection?: boolean; direction?: string; presentationName?: string }[]; roadAddress?: { roadNumber?: number } };
}
type Times = { id: string; measuredTime: string }[];

const API = 'https://tie.digitraffic.fi/api/weathercam/v1/stations';
async function ask<T>(path = ''): Promise<T> {
  const r = await fetch(API + path, { signal: AbortSignal.timeout(12e3) }); if (!r.ok) throw Error('cameras ' + r.status);
  return r.json() as Promise<T>;
}

/** The cameras that work now. */
export const working = (l: Feature[]): Cam[] => l.flatMap(({ id, geometry: { coordinates: [lon, lat] }, properties: p }) => (p.collectionStatus === 'GATHERING' && p.presets?.some((q) => q.inCollection) ? [{ id, lat, lon }] : []));
/** A country is asked for its cameras once; after a mistake again in five minutes at the earliest. */
function once(get: () => Promise<Cam[]>): () => Promise<Cam[]> {
  let list: Promise<Cam[]> | null = null, failed = 0;
  return () => (!list && Date.now() - failed < 3e5 ? Promise.resolve([]) : (list ??= get().catch((e) => { list = null; failed = Date.now(); console.warn(e); return []; })));
}
const finland = once(async () => working((await ask<{ features: Feature[] }>()).features)), norway = once(norCams);
/** All of them; when one country does not answer, the other one is still there. */
export const cams = async (): Promise<Cam[]> => (await Promise.all([finland(), norway()])).flat();
/** Those beside a road that is given as latitude, longitude and kilometres to its end, in the order he passes them. */
export function beside(l: Cam[], road: RoadPt[], reach = 0.35): RoadCam[] {
  // squares of five kilometres and the part of the road in each of them, so that a camera is not compared with the whole way from Kyiv
  const cells = new Map<number, [number, number]>(), key = (lat: number, lon: number): number => Math.floor(lat * 20) * 1e4 + Math.floor(lon * 10);
  road.forEach(([lat, lon], i) => { if (lat < 59 || lon < 19) return; const k = key(lat, lon), c = cells.get(k); if (c) c[1] = i; else cells.set(k, [i, i]); });
  return l.flatMap((q) => {
    let lo = Infinity, hi = -1; for (const a of [-0.05, 0, 0.05]) for (const b of [-0.1, 0, 0.1]) { const c = cells.get(key(q.lat + a, q.lon + b)); if (c) { lo = Math.min(lo, c[0]); hi = Math.max(hi, c[1]); } }
    if (hi < 0) return []; const part = road.slice(Math.max(0, lo - 1), hi + 2), n = nearest(part, q.lat, q.lon); if (n.i < 1 || n.d > reach) return [];
    const x = part[n.i - 1][2], y = part[n.i][2]; return [{ ...q, fin: x + (y - x) * n.t }];
  }).sort((p, q) => q.fin - p.fin);
}
/** The one that tells most about his road: the nearest, rather ahead of him than behind. rem: his own kilometres to the finish; most: further away it tells nothing */
export function best(l: RoadCam[], rem: number, most = 40): { cam: RoadCam; km: number } | null {
  let b: { cam: RoadCam; km: number } | null = null, s = most;
  for (const cam of l) { const km = rem - cam.fin, q = km >= 0 ? km : -1.7 * km; if (q < s) { s = q; b = { cam, km }; } }
  return b;
}

/** roads whose kilometres are counted against his way: to Tornio, and from the Norwegian border to Kaamanen */
const AGAINST = new Set([29, 92]);
/** The pictures of one camera: first the road ahead of him, then the road behind, the rest after them. */
export function order(f: Feature, times: Times, now = Date.now()): View[] {
  const turn = AGAINST.has(f.properties.roadAddress?.roadNumber ?? 0) ? -1 : 1, rank = { 1: 0, [-1]: 1, 2: 2, 0: 3 };
  return (f.properties.presets ?? []).flatMap((p): View[] => {
    const at = Date.parse(times.find((t) => t.id === p.id)?.measuredTime ?? ''); if (!p.inCollection || !(now - at < 6 * 36e5)) return []; // an old picture says nothing about now
    return [{ id: p.id, at, way: p.direction === 'INCREASING_DIRECTION' ? turn as 1 | -1 : p.direction === 'DECREASING_DIRECTION' ? -turn as 1 | -1 : /tienpinta/i.test(p.presentationName ?? '') ? 0 : 2 }];
  }).sort((a, b) => rank[a.way] - rank[b.way]);
}
const TOWNS: Record<string, string> = { Tornio: 'Торніо', Kemi: 'Кемі', Keminmaa: 'Кемінмаа', Tervola: 'Тервола', Rovaniemi: 'Рованіємі', Sodankylä: 'Соданкюля', Inari: 'Інарі', Utsjoki: 'Утсйокі' };
/** «Соданкюля, траса 4» */
export const place = ({ properties: p }: Feature): string => [TOWNS[p.municipality ?? ''] ?? p.municipality, p.roadAddress?.roadNumber && `траса ${p.roadAddress.roadNumber}`].filter(Boolean).join(', ');
export interface Shots { place: string; views: View[] }
const about = new Map<string, Promise<Feature>>();
/** Where a camera stands and what it sees now. */
export async function shots(id: string): Promise<Shots> {
  if (norwegian(id)) return norShots(id);
  let f = about.get(id); if (!f) about.set(id, f = ask<Feature>('/' + id).catch((e) => { about.delete(id); throw e; }));
  const [a, d] = await Promise.all([f, ask<{ presets: Times }>(`/${id}/data`)]); return { place: place(a), views: order(a, d.presets) };
}
/** The address of a picture; small: 384 by 216 points instead of 1280 by 720. Norway has one size only. */
export const picture = (v: View, small = false): string => norwegian(v.id) ? norPicture(v) : `https://weathercam.digitraffic.fi/${v.id}.jpg?${small ? 'thumbnail=true&' : ''}t=${v.at / 1000}`;
