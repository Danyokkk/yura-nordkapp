// Puts the first answer together. Every part may be missing: a silent source leaves its field empty and nothing else.
import shapes from '../public/data/lands.json' with { type: 'json' };
import { TILES } from '../src/core/config.ts';
import type { Doze } from '../src/core/doing.ts';
import { dist } from '../src/core/route.ts';
import type { TrackPt } from '../src/core/track.ts';
import { home, local, where, type Spot } from '../src/core/where.ts';
import type { Heard } from '../src/core/words.ts';
import { placeAt, spotsAt, tilesFrom } from '../src/data/around.ts';
import { landAt, useShapes, type Shapes } from '../src/data/geo.ts';
import type { Place } from '../src/data/names.ts';
import type { Now } from '../src/data/now.ts';
import { elementsAround, spotsOf, type El } from './osm.ts';

export interface Raw { lat: number; lon: number; at: number; kmh: number | null; heading: number | null; alt: number | null; car: boolean; still?: boolean }
export interface Sources {
  /** the newest point of his phone, null while he hides it */
  phone(): Promise<Raw | null>;
  /** the end of the shared recording */
  last(): Promise<TrackPt>;
  tiles(): Promise<string | null>;
  place(tiles: string, lat: number, lon: number): Promise<Place | null>;
  /** every place around him; asked only while he stands */
  spots(tiles: string | null, lat: number, lon: number): Promise<Spot[]>;
  /** what the chat of his stream has said about this place so far */
  heard(lat: number, lon: number): Promise<Heard | null>;
  /** when he reached the globe, by the recording; null before that */
  goal?(): Promise<number | null>;
  /** he is known to live in a flat at this place, see stay.ts */
  flat?(lat: number, lon: number): Promise<boolean>;
  /** the picture of his stream has not changed for long, see watch.ts */
  sleep?(lat: number, lon: number): Promise<Doze | null>;
}

useShapes(shapes as unknown as Shapes);
let url: string | null = null, urlAt = 0;
/** the map service names a new address about once a week and keeps the old ones for a while */
export async function tileUrl(): Promise<string | null> {
  if (url && Date.now() - urlAt < 36e5) return url;
  try { const d = (await (await fetch(TILES, { signal: AbortSignal.timeout(5000) })).json()) as { tiles?: string[] }; if (d.tiles?.[0]) { url = d.tiles[0]; urlAt = Date.now(); } } catch { /* the one from before still works */ }
  return url;
}
let town: { lat: number; lon: number; p: Place | null } | null = null;
export async function placeOf(tiles: string, lat: number, lon: number): Promise<Place | null> {
  if (town && dist(town.lat, town.lon, lat, lon) < 0.03) return town.p;
  const p = await placeAt(tilesFrom(tiles), lat, lon); town = { lat, lon, p }; return p;
}

/** What OpenStreetMap has told about the last few places. It is asked once for each: the distances are counted again for every point. */
interface Known { lat: number; lon: number; all: El[] }
const known: Known[] = [], NEAR = 0.08; let refused = 0;
/** store: a memory that all processes share */
export interface Store { get(): Promise<Known | null>; set(k: Known): Promise<void> }
export async function spotsHere(store: Store, tiles: string | null, lat: number, lon: number): Promise<Spot[]> {
  const near = (k: Known | null | undefined): k is Known => !!k && dist(k.lat, k.lon, lat, lon) < NEAR;
  let k = known.find(near);
  if (!k) { const s = await store.get().catch(() => null); if (near(s)) known.push((k = s)); }
  if (!k && Date.now() - refused > 60e3) {
    try { k = { lat, lon, all: await elementsAround(lat, lon) }; known.push(k); await store.set(k).catch(() => {}); } catch { refused = Date.now(); } // asked too often or out of order: again in a minute
  }
  if (known.length > 6) known.shift();
  return k ? spotsOf(k.all, lat, lon) : tiles ? spotsAt(tilesFrom(tiles), lat, lon) : [];
}

/** he stands: his point has stayed within 100 m for two minutes, and the phone does not say that he rolls on */
export const stands = (p: Raw, since: number, now: number): boolean => now - since > 2 * 60e3 && !((p.kmh ?? 0) > 10 && now - p.at < 2 * 60e3);
/** the likeliest places, and those next to him that he hardly sits in: a sight, a stop */
function best(all: Spot[], p: Raw, since: number, now: number, tz: string | undefined, heard: Heard | null): Spot[] {
  const at = { kmh: p.kmh, still: now - since, fresh: now - p.at < 2 * 60e3, quiet: now - p.at }, t = tz ? local(now, tz) : null;
  if ((heard?.words.flat ?? 0) >= 3 && !all.some((s) => s.kind === 'flat')) all = [...all, { kind: 'flat', name: null, m: 0 }]; // not every house is marked on the map as one where people live
  const flat = home(all, at, t, { heard }); if (flat) return [{ kind: 'flat', name: null, m: flat.m, ...(flat.known && { known: true }) }]; // neither the house nor what stands around it: where he lives is nobody's business
  const v = where(all, at, t, { heard }), out = v.near.slice(0, 12);
  for (const s of all) if (out.length < 20 && !out.includes(s) && (s.name || s.kind === 'wc')) out.push(s); // a house where people live has no name here
  return out.sort((a, b) => a.m - b.m).map((s) => (s.kind === 'hotel' || s.kind === 'wc' ? { ...s, name: null } : s)); // in which hotel he sleeps is nobody's business, and the name of a restroom is the name of the house it is in
}

export async function answer(s: Sources, now = Date.now()): Promise<Now> {
  let silent = false as boolean; const [phone, last, tiles, goal] = await Promise.all([s.phone().catch(() => { silent = true; return null; }), s.last(), s.tiles().catch(() => null), s.goal?.().catch(() => null) ?? null]);
  const p: Raw = phone ?? { lat: last[0], lon: last[1], at: last[2] * 1e3, kmh: null, heading: null, alt: null, car: false };
  const since = Math.min(now, dist(last[0], last[1], p.lat, p.lon) < 0.15 ? last[2] * 1e3 : p.at), still = stands(p, since, now), land = landAt(p.lat, p.lon), flat = still && !!phone && !!(await s.flat?.(p.lat, p.lon).catch(() => false));
  const [place, all, heard, doze] = await Promise.all([
    tiles ? s.place(tiles, p.lat, p.lon).catch(() => null) : null,
    flat ? [{ kind: 'flat' as const, name: null, m: 0, known: true }] : still && phone ? s.spots(tiles, p.lat, p.lon).catch(() => []) : [], // when he hides where he is, nobody guesses it either
    still && phone ? s.heard(p.lat, p.lon).catch(() => null) : null,
    still && phone ? s.sleep?.(p.lat, p.lon).catch(() => null) ?? null : null,
  ]), spots = best(all, p, since, now, land?.tz, heard);
  return {
    lat: p.lat, lon: p.lon, at: Math.min(p.at, now), kmh: p.kmh, heading: p.heading, alt: p.alt, car: p.car, ...(p.still && { still: true }), hidden: !phone, ...(silent && { silent }), since,
    place, land: land?.id ?? null, goal, spots, heard, tiles, ...(doze && spots.some((x) => x.kind === 'flat' || x.kind === 'hotel') && { sleep: doze }),
  };
}
