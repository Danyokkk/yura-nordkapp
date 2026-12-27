// The recorder with its real sources. The points are kept in Vercel's runtime cache: it is part of every plan and needs no setup.
import { getCache } from '@vercel/functions';
import seedFile from '../public/data/track-seed.json' with { type: 'json' };
import { PULL_KEY } from '../src/core/config.ts';
import { cleanTrack, decodeSeed, type TrackPt } from '../src/core/track.ts';
import { reader } from '../src/data/tracker.ts';
import type { Raw } from './now.ts';
import { tick } from './recorder.ts';

const BEFORE = 'https://yura-nordkapp-live.netlify.app', KEY = 'yura-track', KEEP = 60 * 86400;
const get = async (url: string, ms = 6000): Promise<unknown> => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Error(url + ' ' + r.status); return r.json(); };

export const seed: TrackPt[] = decodeSeed(seedFile.d);

let known: TrackPt[] = [], at = 0, busy: Promise<TrackPt[]> | null = null, now: Raw | null = null, heard = 0; // heard: when the tracker answered last
const read = reader();
/** Every point after the snapshot. The sources are asked at most once a minute, however many viewers there are. */
export function recent(): Promise<TrackPt[]> {
  if (Date.now() - at < 50e3) return Promise.resolve(known);
  return busy ??= tick({
    known, seed,
    async load() { return cleanTrack(await getCache().get(KEY)); },
    async save(more) { await getCache().set(KEY, more, { ttl: KEEP, name: 'route recording' }); },
    async pull() {
      const url = `https://rtirl.com/api/pull?key=${PULL_KEY}`, e = read(await get(url, 3000).catch(() => get(url, 4000))); heard = Date.now(); // the same rules as on the page
      now = e.type === 'point' ? { lat: e.raw.lat, lon: e.raw.lon, at: e.raw.at, kmh: e.raw.gpsKmh, heading: e.raw.heading, alt: e.raw.alt, car: e.raw.car, still: e.raw.still } : null;
      return now;
    },
    // the previous site keeps its own recording; take what it has for as long as it is online
    async older(after) { return cleanTrack(await get(`${BEFORE}/api/track?after=${after}`)); },
  }).then((t) => { known = t; const n = Date.now(); at = n - heard < 20e3 ? n : n - 45e3; /* a silent tracker is asked again in five seconds */ return t; }).finally(() => { busy = null; });
}
/** The newest point of his phone as it is; null while he hides it. A tracker that has not answered for minutes is an error: nobody knows then whether he hides. */
export async function phone(): Promise<Raw | null> { await recent(); if (Date.now() - heard > 5 * 60e3) throw Error('the tracker is silent'); return now; }
