import { CAR_KMH, CP_KM, DEAD, START } from './config.ts';
import { KYIV } from './format.ts';
import { CUM, LANDS, LAST, R, dist, kmOf, type Land } from './route.ts';
import type { TrackPt } from './track.ts';

export interface Day { t: number; km: number; drive: number }
export interface Reached { t: number }
export interface TrackStats {
  days: Day[];
  /** ms on wheels, ms on foot or waiting (only where GPS was recorded) */
  drive: number;
  other: number;
  /** estimated number of rides: driving separated by stops of 10 minutes and more */
  rides: number;
  longestRide: { km: number; from: number; to: number } | null;
  bestDay: Day | null;
  /** when each stop of R was reached, unix ms */
  stops: (number | null)[];
  /** when each country was entered */
  lands: { land: Land; t: number | null }[];
}

const kyivDay = new Intl.DateTimeFormat('en-CA', { timeZone: KYIV, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Midnight in Kyiv for the day of `ms`. The trip is in December, Kyiv is UTC+2. */
export const dayStart = (ms: number): number => Date.parse(kyivDay.format(ms) + 'T00:00:00+02:00');

/**
 * Everything the recorded track can tell. One pass, about 11 thousand points.
 * landAt gives the country from real borders; without it (or where it does not know) the route scheme decides.
 */
export function trackStats(trk: TrackPt[], now: number, landAt?: (lat: number, lon: number) => Land | null): TrackStats {
  const byDay = new Map<number, Day>();
  for (let t = dayStart(START); t <= Math.min(now, DEAD); t += 864e5) byDay.set(t, { t, km: 0, drive: 0 });
  const stops: (number | null)[] = R.map((_, i) => (i ? null : START));
  const entered: (number | null)[] = LANDS.map((_, i) => (i ? null : START));
  let drive = 0, other = 0, best = 0, dayT = 0, day: Day | undefined;
  const rides: { km: number; from: number; to: number }[] = [];
  let ride: { km: number; from: number; to: number } | null = null, idleFrom = 0;
  const closeRide = () => { if (ride && ride.km > 3) rides.push(ride); ride = null; };

  for (let i = 0; i < trk.length; i++) {
    const p = trk[i], t = p[2] * 1e3;
    const at = kmOf(p);
    if (at > best && (i === 0 || at - best < 400)) best = at;
    for (let k = 1; k <= LAST; k++) {
      if (stops[k] == null && (best >= CUM[k] || (k < LAST && dist(p[0], p[1], R[k].lat, R[k].lon) <= CP_KM))) stops[k] = Math.max(t, START);
    }
    if (i % 8 === 0 || i === trk.length - 1) { // borders do not need every point
      const l = landAt?.(p[0], p[1]);
      if (l) { const k = LANDS.indexOf(l); for (let j = 1; j <= k; j++) entered[j] ??= Math.max(t, START); }
      else for (let k = 1; k < LANDS.length; k++) if (entered[k] == null && best >= LANDS[k].km + (landAt ? 150 : 0)) entered[k] = Math.max(t, START);
    }
    if (!i) continue;
    const a = trk[i - 1], km = dist(a[0], a[1], p[0], p[1]), dt = t - a[2] * 1e3;
    if (t >= dayT + 864e5 || !day) { dayT = dayStart(t); day = byDay.get(dayT); }
    if (day) day.km += km;
    if (p[3] || a[3]) { closeRide(); idleFrom = 0; continue; } // rebuilt from roads: the distance is real, the times are not
    if (dt <= 0) continue;
    const v = km / (dt / 36e5);
    if (v > CAR_KMH && dt < 9e5) {
      drive += dt;
      if (day) day.drive += dt;
      if (ride && idleFrom && t - dt - idleFrom >= 6e5) closeRide();
      ride ??= { km: 0, from: t - dt, to: t };
      ride.km += km; ride.to = t; idleFrom = 0;
    } else {
      other += dt;
      if (!idleFrom) idleFrom = t - dt;
      if (t - idleFrom >= 6e5) closeRide();
    }
  }
  closeRide();
  const days = [...byDay.values()];
  return {
    days, drive, other,
    rides: rides.length,
    longestRide: rides.reduce<typeof ride>((m, r) => (!m || r.km > m.km ? r : m), null),
    bestDay: days.reduce<Day | null>((m, d) => (!m || d.km > m.km ? d : m), null),
    stops,
    lands: LANDS.map((land, i) => ({ land, t: entered[i] })),
  };
}
