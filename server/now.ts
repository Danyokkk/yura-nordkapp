// Puts the first answer together. Every part may be missing: a silent source leaves its field empty and nothing else.
import shapes from '../public/data/lands.json' with { type: 'json' };
import { TILES } from '../src/core/config.ts';
import { together, type Look, type Spot } from '../src/core/doing.ts';
import { dist } from '../src/core/route.ts';
import type { TrackPt } from '../src/core/track.ts';
import { placeAt, spotAt, tilesFrom } from '../src/data/around.ts';
import { landAt, useShapes, type Shapes } from '../src/data/geo.ts';
import type { Place } from '../src/data/names.ts';
import type { Now } from '../src/data/now.ts';

export interface Raw { lat: number; lon: number; at: number; kmh: number | null; heading: number | null; alt: number | null; car: boolean }
export interface Around { place: Place | null; spot: Spot | null }
export interface Sources {
  /** the newest point of his phone, null while he hides it */
  phone(): Promise<Raw | null>;
  /** the end of the shared recording */
  last(): Promise<TrackPt>;
  tiles(): Promise<string | null>;
  around(tiles: string, lat: number, lon: number): Promise<Around>;
  looks: Look[]; eyes: boolean;
}

useShapes(shapes as unknown as Shapes);
let url: string | null = null, urlAt = 0;
/** the map service names a new address about once a week and keeps the old ones for a while */
export async function tileUrl(): Promise<string | null> {
  if (url && Date.now() - urlAt < 36e5) return url;
  try { const d = (await (await fetch(TILES, { signal: AbortSignal.timeout(5000) })).json()) as { tiles?: string[] }; if (d.tiles?.[0]) { url = d.tiles[0]; urlAt = Date.now(); } } catch { /* the one from before still works */ }
  return url;
}
let seen: { lat: number; lon: number; a: Around } | null = null;
export async function aroundAt(tiles: string, lat: number, lon: number): Promise<Around> {
  if (seen && dist(seen.lat, seen.lon, lat, lon) < 0.03) return seen.a;
  const get = tilesFrom(tiles), [place, spot] = await Promise.allSettled([placeAt(get, lat, lon), spotAt(get, lat, lon)]);
  const a = { place: place.status === 'fulfilled' ? place.value : null, spot: spot.status === 'fulfilled' ? spot.value : null };
  if (place.status === 'fulfilled' && spot.status === 'fulfilled') seen = { lat, lon, a };
  return a;
}

export async function answer(s: Sources, now = Date.now()): Promise<Now> {
  const [phone, last, tiles] = await Promise.all([s.phone().catch(() => null), s.last(), s.tiles().catch(() => null)]);
  const p: Raw = phone ?? { lat: last[0], lon: last[1], at: last[2] * 1e3, kmh: null, heading: null, alt: null, car: false };
  const a = tiles ? await s.around(tiles, p.lat, p.lon).catch(() => null) : null;
  return {
    lat: p.lat, lon: p.lon, at: Math.min(p.at, now), kmh: p.kmh, heading: p.heading, alt: p.alt, car: p.car, hidden: !phone,
    since: Math.min(now, dist(last[0], last[1], p.lat, p.lon) < 0.15 ? last[2] * 1e3 : p.at),
    place: a?.place ?? null, land: landAt(p.lat, p.lon)?.id ?? null, spot: a?.spot ?? null,
    look: phone ? together(s.looks, now) : null, // when he hides where he is, nobody tells what kind of place it is either
    eyes: s.eyes, tiles,
  };
}
