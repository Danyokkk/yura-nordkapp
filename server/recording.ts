// The recorder with its real sources. The points are kept in Vercel's runtime cache: it is part of every plan and needs no setup.
import { getCache } from '@vercel/functions';
import seedFile from '../public/data/track-seed.json' with { type: 'json' };
import { PULL_KEY } from '../src/core/config.ts';
import { cleanTrack, decodeSeed, type TrackPt } from '../src/core/track.ts';
import type { Raw } from './now.ts';
import { tick } from './recorder.ts';

const BEFORE = 'https://yura-nordkapp-live.netlify.app', KEY = 'yura-track', KEEP = 60 * 86400;
const get = async (url: string): Promise<unknown> => { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) throw Error(url + ' ' + r.status); return r.json(); };

export const seed: TrackPt[] = decodeSeed(seedFile.d);

let known: TrackPt[] = [], at = 0, busy: Promise<TrackPt[]> | null = null, now: Raw | null = null;
const num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);
/** Every point after the snapshot. The sources are asked at most once a minute, however many viewers there are. */
export function recent(): Promise<TrackPt[]> {
  if (Date.now() - at < 50e3) return Promise.resolve(known);
  return busy ??= tick({
    known, seed,
    async load() { return cleanTrack(await getCache().get(KEY)); },
    async save(more) { await getCache().set(KEY, more, { ttl: KEEP, name: 'route recording' }); },
    async pull() {
      const d = (await get(`https://rtirl.com/api/pull?key=${PULL_KEY}`)) as { location?: { latitude?: number; longitude?: number }; reportedAt?: number; speed?: number; heading?: number; altitude?: { EGM96?: number }; activity?: string } | null, l = d?.location, v = num(d?.speed);
      now = typeof l?.latitude === 'number' && typeof l.longitude === 'number' ? { lat: l.latitude, lon: l.longitude, at: Math.min(d?.reportedAt ?? Date.now(), Date.now()), kmh: v == null || v < 0 ? null : v * 3.6, heading: num(d?.heading), alt: num(d?.altitude?.EGM96), car: d?.activity === 'inVehicle' } : null;
      return now;
    },
    // the previous site keeps its own recording; take what it has for as long as it is online
    async older(after) { return cleanTrack(await get(`${BEFORE}/api/track?after=${after}`)); },
  }).then((t) => { known = t; at = Date.now(); return t; }).finally(() => { busy = null; });
}
/** the newest point of his phone as it is; null while he hides it */
export async function phone(): Promise<Raw | null> { await recent(); return now; }
