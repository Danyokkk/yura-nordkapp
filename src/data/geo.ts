import { TILES } from '../core/config.ts';
import { LANDS, dist, type Land } from '../core/route.ts';
import type { Place } from './names.ts';

export type { Place };

type Ring = [number, number][];
export type Shapes = Record<string, Ring[]>;
let shapes: Shapes | null = null;
/** the server brings the borders itself */
export const useShapes = (s: Shapes): void => { shapes = s; };
export async function loadLands(): Promise<Shapes> {
  shapes ??= await fetch(`/data/lands.json?v=${__BUILD__}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  return shapes!;
}
const inside = (x: number, y: number, r: Ring): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};
/** The country a point is in. Coasts are simplified, so a point just off shore belongs to the nearest one within 15 km. */
export function landAt(lat: number, lon: number): Land | null {
  if (!shapes) return null;
  for (const l of LANDS) if (shapes[l.id]?.some((r) => inside(lon, lat, r))) return l;
  let best: Land | null = null, bd = 15;
  for (const l of LANDS) for (const r of shapes[l.id] ?? []) for (const p of r) {
    if (Math.abs(p[1] - lat) > 0.2) continue;
    const d = dist(lat, lon, p[1], p[0]);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

let last: { lat: number; lon: number; place: Place | null } | null = null, tilesUrl: string | null = null;
/** the server has already looked around this place */
export function knownPlace(lat: number, lon: number, place: Place | null, tiles: string | null): void { tilesUrl ??= tiles; if (place) last = { lat, lon, place }; }

/** Address of the vector tiles; asked for only when the server has not said it. */
export const tilesAddress = async (): Promise<string> => (tilesUrl ??= (await (await fetch(TILES)).json()).tiles[0] as string);

/** Nearest known town and the road he is on, read from the same vector tiles the map uses. */
export async function placeNear(lat: number, lon: number): Promise<Place | null> {
  if (last && dist(last.lat, last.lon, lat, lon) < 0.4) return last.place;
  const { placeAt, tilesFrom } = await import('./around.ts');
  const place = await placeAt(tilesFrom(await tilesAddress()), lat, lon);
  last = { lat, lon, place };
  return place;
}
