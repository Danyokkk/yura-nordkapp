// The recording that all viewers share. It starts from the snapshot that ships with the site; this collects everything newer.
import { V_MAX } from '../src/core/config.ts';
import { dist } from '../src/core/route.ts';
import { merge, record, type TrackPt } from '../src/core/track.ts';

export interface Deps {
  /** what this site has saved since the snapshot */
  load(): Promise<TrackPt[]>;
  save(more: TrackPt[]): Promise<void>;
  /** where he is now, or null when the location is hidden */
  pull(): Promise<{ lat: number; lon: number; at: number } | null>;
  /** points from the recorder of the previous site, newer than the given second */
  older(after: number): Promise<TrackPt[]>;
  /** what this process still remembers: the storage may forget, and two processes may write at the same time */
  known: TrackPt[];
  seed: TrackPt[];
}
const none = (): TrackPt[] => [];

/** One run of the recorder. Returns every point after the snapshot. Nothing here throws: a source that is silent adds nothing. */
export async function tick(d: Deps): Promise<TrackPt[]> {
  const end = d.seed[d.seed.length - 1], here = d.pull().catch(() => null);
  const saved = (await d.load().catch(none)).filter((p) => p[2] > end[2]);
  let trk = merge([end, ...saved], d.known);
  const from = trk[trk.length - 1][2], theirs = (await d.older(from).catch(none)).filter((p) => p[2] > from);
  if (theirs.length) trk = merge(trk, theirs);
  const now = await here, last = trk[trk.length - 1];
  if (now && dist(last[0], last[1], now.lat, now.lon) / (Math.max(1, now.at / 1e3 - last[2]) / 3600) <= V_MAX) record(trk, now.lat, now.lon, now.at); // faster is a GPS jump
  const more = trk.slice(1);
  if (more.length > saved.length) await d.save(more).catch(() => {});
  return more;
}
