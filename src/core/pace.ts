import { CAR_HOLD_MS, CAR_KMH, IDLE_MS, MIN_DAYS, SPEED_MS } from './config.ts';
import { dist } from './route.ts';

/** rem: km to the finish, el: days since the start, left: days to the deadline. Result in km per day. */
export function pace(done: number, rem: number, el: number, left: number): { his: number | null; need: number | null } {
  return { his: el > 0 ? done / Math.max(el, MIN_DAYS) : null, need: left > 0 ? rem / left : null };
}

/** The original formula: chance = 50% x his pace / required pace, limited to 1..99. */
export function chance(done: number, rem: number, el: number, left: number): number | null {
  if (rem < 1) return 100;
  if (left <= 0) return 0;
  const p = pace(done, rem, el, left);
  return p.his == null ? null : Math.max(1, Math.min(99, (50 * p.his) / p.need!));
}

export interface Fix { lat: number; lon: number; at: number }

/** Speed in km/h from coordinates over the SPEED_MS window; null while there is less than 10 s of data. */
export function speedOf(tr: Fix[], p: Fix): number | null {
  tr.push(p);
  while (tr.length > 2 && p.at - tr[1].at >= SPEED_MS) tr.shift();
  const o = tr[0];
  return p.at - o.at >= 1e4 ? dist(o.lat, o.lon, p.lat, p.lon) / ((p.at - o.at) / 36e5) : null;
}

/** One report of his phone, as the service passes it on: metres a second, degrees, what the phone feels. */
export interface Report { speed?: unknown; heading?: unknown; activity?: unknown; reportedAt?: unknown; location?: { latitude: number; longitude: number } }
/** Are speed and direction left over from an earlier drive? The service keeps the last ones when the phone sends none, as it does indoors. A phone that lies still has no speed, somebody on foot not that of a car. And no drive gives exactly the same two numbers twice while the position stays behind. */
export function leftover(d: Report, before?: Report | null): boolean {
  const v = typeof d.speed === 'number' ? d.speed * 3.6 : 0, a = before?.location, b = d.location; if (v <= 5) return false;
  if (d.activity === 'still' || ((d.activity === 'walking' || d.activity === 'running') && v > 20)) return true;
  if (!before || !a || !b || before.speed !== d.speed || typeof d.heading !== 'number' || before.heading !== d.heading) return false;
  const h = (Number(d.reportedAt) - Number(before.reportedAt)) / 36e5; return h > 0 && dist(a.latitude, a.longitude, b.latitude, b.longitude) < 0.3 * v * h;
}

export type Mode = 'car' | 'walk';
/** "car": driving or just drove; "walk": on foot or standing (also when no points came for IDLE_MS). */
export function mode(kmh: number | null, now: number, lastCar: number, seen: number): Mode {
  return now - seen >= IDLE_MS || (kmh != null && kmh <= CAR_KMH && now - lastCar >= CAR_HOLD_MS) ? 'walk' : 'car';
}
