import { GLOBE, NAME, TRACK_STEP } from './config.ts';
import { dist } from './route.ts';

/** [lat, lon, unix seconds] is a GPS point. A fourth element 1 marks a point rebuilt from roads: its time is only for ordering. */
export type TrackPt = [number, number, number] | [number, number, number, number];

const num = (x: unknown): x is number => typeof x === 'number' && isFinite(x);

export function record(trk: TrackPt[], lat: number, lon: number, at: number): boolean {
  const l = trk[trk.length - 1], t = Math.round(at / 1e3);
  if (l && (t <= l[2] || dist(l[0], l[1], lat, lon) < TRACK_STEP)) return false;
  trk.push([+lat.toFixed(5), +lon.toFixed(5), t]);
  return true;
}

export const cleanTrack = (t: unknown): TrackPt[] =>
  Array.isArray(t) ? t.filter((p) => Array.isArray(p) && (p.length === 3 || p.length === 4) && p.every(num)) : [];

export function parseTrack(raw: string | null): TrackPt[] {
  try { return cleanTrack(JSON.parse(raw as string)); } catch { return []; }
}

/** The snapshot that ships with the site: differences between neighbours, 5 decimals. */
export function decodeSeed(d: number[]): TrackPt[] {
  const out: TrackPt[] = [];
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < d.length; i += 4) {
    a += d[i]; b += d[i + 1]; c += d[i + 2];
    out.push(d[i + 3] ? [a / 1e5, b / 1e5, c, 1] : [a / 1e5, b / 1e5, c]);
  }
  return out;
}

/** Two recordings into one, ordered by time, with the same TRACK_STEP. */
export function merge(a: TrackPt[], b: TrackPt[]): TrackPt[] {
  const out: TrackPt[] = [];
  for (const p of [...a, ...b].sort((x, y) => x[2] - y[2])) {
    if (record(out, p[0], p[1], p[2] * 1e3) && p[3]) out[out.length - 1][3] = 1;
  }
  return out;
}

/** The journey itself: the recording up to the globe of Nordkapp and his time around it. What comes after that is his way home. at: when he got there, unix ms; null as long as he has not. */
export function journey(trk: TrackPt[]): { trk: TrackPt[]; at: number | null } {
  const here = (p: TrackPt | undefined): boolean => !!p && Math.abs(p[0] - GLOBE[0]) < 0.02 && dist(p[0], p[1], ...GLOBE) < 1.2, i = trk.findIndex(here);
  if (i < 0) return { trk, at: null };
  let k = i + 1; while (here(trk[k])) k++;
  return { trk: k < trk.length ? trk.slice(0, k) : trk, at: trk[i][2] * 1e3 };
}

type AnyPt = ArrayLike<number | null>;
/** Km from the start of the line for every vertex. A thinned road knows itself how long the way to a point was, see pack.ts. */
export function trackCum(trk: ArrayLike<AnyPt>): number[] {
  const c = [0];
  for (let i = 1; i < trk.length; i++) {
    c.push(c[i - 1] + (trk[i][4] ?? dist(trk[i - 1][0]!, trk[i - 1][1]!, trk[i][0]!, trk[i][1]!)));
  }
  return c;
}

/** Length of the line and then straight to pos, km. */
export function roadKm(pts: ArrayLike<AnyPt>, pos: [number, number]): number {
  const l = pts[pts.length - 1];
  return trackCum(pts)[pts.length - 1] + dist(l[0]!, l[1]!, pos[0], pos[1]);
}

export interface At { lat: number; lon: number; t: number | null; i: number }

/** Where he was after covering share f (0..1) of the recorded distance. t is null where no real time exists. */
export function trackAt(trk: ArrayLike<AnyPt>, cum: number[], f: number): At {
  const km = f * cum[cum.length - 1];
  // binary search for the first vertex at or beyond km (the original scanned linearly, same answer)
  let lo = 1, hi = trk.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < km) lo = m + 1; else hi = m; }
  const i = lo, a = trk[i - 1], b = trk[i], d = cum[i] - cum[i - 1];
  const k = d ? Math.min(1, Math.max(0, (km - cum[i - 1]) / d)) : 1;
  return {
    lat: a[0]! + (b[0]! - a[0]!) * k,
    lon: a[1]! + (b[1]! - a[1]!) * k,
    t: a[2] == null || b[2] == null || a[3] || b[3] ? null : a[2] + (b[2] - a[2]) * k,
    i,
  };
}

/** GPX with real GPS points only. */
export const gpx = (trk: TrackPt[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="yura-nordkapp-live" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${NAME}: Київ – Нордкап</name><trkseg>\n${trk
    .filter((p) => !p[3])
    .map((p) => `<trkpt lat="${p[0]}" lon="${p[1]}"><time>${new Date(p[2] * 1e3).toISOString()}</time></trkpt>`)
    .join('\n')}\n</trkseg></trk></gpx>\n`;
