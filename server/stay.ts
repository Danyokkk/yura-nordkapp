// Where he lives for a night when neither the map nor the chat can tell it: somebody who knows has told us. Only a moment is written here, never an address:
// the place is wherever his phone was then, and the word ends by itself when he goes away from it.
import { dist } from '../src/core/route.ts';
import type { TrackPt } from '../src/core/track.ts';

/** he has rented a flat; at: any moment while he was in it, unix ms */
export const TOLD: number[] = [Date.parse('2026-12-27T17:33:00+02:00')];
const LONG = 2 * 864e5;
export const inFlat = (trk: TrackPt[], lat: number, lon: number, now: number, all = TOLD): boolean =>
  all.some((at) => { const p = now >= at && now - at < LONG ? trk.findLast((x) => x[2] * 1e3 <= at) : null; return !!p && dist(p[0], p[1], lat, lon) < 0.15; });
