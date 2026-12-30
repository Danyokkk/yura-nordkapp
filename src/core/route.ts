import { CP_KM, TOTAL, V_MAX } from './config.ts';
import { KYIV } from './format.ts';

export interface Stop {
  name: string;
  lat: number;
  lon: number;
  /** km by road from the previous stop (scaled so that the sum is TOTAL) */
  km: number;
  /** point used for road routing (Lviv was bypassed on the M-06) */
  via: [number, number];
  /** checkpoint number, 0 for ordinary cities */
  cp: number;
}

// name, lat, lon, km from previous[, via lat, via lon[, checkpoint]]
const RAW: [string, number, number, number, number?, number?, number?][] = [
  ['Київ', 50.45, 30.52, 0],
  ['Житомир', 50.25, 28.66, 141],
  ['Рівне', 50.62, 26.25, 190],
  ['Дубно', 50.42, 25.73, 46],
  ['Броди', 50.08, 25.15, 63],
  ['Львів', 49.84, 24.03, 95, 49.87353, 24.16451],
  ['Шегині', 49.8, 22.97, 102],
  ['Гамбург', 53.55, 9.99, 1165, undefined, undefined, 1],
  ['Коллінг', 55.49, 9.47, 239, undefined, undefined, 2],
  ['Копенгаген', 55.68, 12.57, 230, undefined, undefined, 3],
  ['Стокгольм', 59.33, 18.07, 658, undefined, undefined, 4],
  ['Рованіємі', 66.5, 25.73, 1144, undefined, undefined, 5],
  ['Нордкап', 71.17, 25.78, 709, undefined, undefined, 6],
];
const rawSum = RAW.reduce((a, r) => a + r[3], 0);

export const R: Stop[] = RAW.map(([name, lat, lon, km, vLat, vLon, cp]) => ({
  name, lat, lon, km: km * (TOTAL / rawSum), via: [vLat ?? lat, vLon ?? lon], cp: cp ?? 0,
}));
export const LAST = R.length - 1;
export const CP_COUNT = R[LAST].cp;

export const CUM: number[] = [0];
for (let i = 1; i < R.length; i++) CUM.push(CUM[i - 1] + R[i].km);

/** Distance in km. Same flat formula as the original site, so the totals agree. */
export function dist(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return Math.hypot((lon2 - lon1) * Math.cos((lat1 * Math.PI) / 180), lat2 - lat1) * 111.2;
}

export interface Projection { d: number; km: number; i: number; t: number }

/** Projects a position onto the schematic route: how many km are done. `d` is in degrees of latitude. */
export function project(lat: number, lon: number): Projection {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: Projection | null = null;
  for (let i = 1; i < R.length; i++) {
    const ax = R[i - 1].lon * k, ay = R[i - 1].lat, bx = R[i].lon * k, by = R[i].lat, px = lon * k, py = lat;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(ax + dx * t - px, ay + dy * t - py);
    if (!best || d < best.d) best = { d, km: CUM[i - 1] + t * R[i].km, i, t };
  }
  return best!;
}

const far = new WeakMap<ArrayLike<number>, number>();
/** km on the route of a point of the track. Remembered: statistics and simulation both ask for all of them. */
export function kmOf(p: ArrayLike<number>): number { let k = far.get(p); if (k == null) far.set(p, (k = project(p[0], p[1]).km)); return k; }

export function pointAt(km: number): [number, number] {
  let i = 1;
  while (i < LAST && CUM[i] < km) i++;
  const t = (km - CUM[i - 1]) / R[i].km;
  return [R[i - 1].lat + (R[i].lat - R[i - 1].lat) * t, R[i - 1].lon + (R[i].lon - R[i - 1].lon) * t];
}

export function lineTo(km: number): [number, number][] {
  const p: [number, number][] = [];
  for (let i = 0; i < R.length && CUM[i] < km; i++) p.push([R[i].lat, R[i].lon]);
  p.push(pointAt(km));
  return p;
}

/** First city not passed yet; R.length when everything is passed. */
export function nextIdx(done: number): number {
  let i = 1;
  while (i < R.length && CUM[i] <= done + 0.5) i++;
  return i;
}

/** Next checkpoint row in R; -1 when all are passed. */
export function cpIdx(done: number): number {
  let i = nextIdx(done);
  while (i < R.length && !R[i].cp) i++;
  return i < R.length ? i : -1;
}

/** Km to checkpoint i: by road when known, otherwise in a straight line. */
export function cpKm(i: number, rem: number, fin: number | null | undefined, pos: [number, number]): number {
  return fin != null ? Math.max(0, rem - fin) : dist(pos[0], pos[1], R[i].lat, R[i].lon);
}

export interface Land {
  id: string;
  name: string;
  /** «Юра у Швеції» */
  where: string;
  /** «Юра їде Швецією» */
  through: string;
  native: string;
  tz: string;
  km: number;
}
// lat, lon: the point where Yura enters the country (for Ukraine, the start)
const LAND_RAW: [string, string, string, string, string, string, number, number][] = [
  ['ua', 'Україна', 'в Україні', 'Україною', 'Україна', KYIV, 50.45, 30.52],
  ['pl', 'Польща', 'у Польщі', 'Польщею', 'Polska', 'Europe/Warsaw', 49.797, 22.947],
  ['de', 'Німеччина', 'у Німеччині', 'Німеччиною', 'Deutschland', 'Europe/Berlin', 51.7, 14.72],
  ['dk', 'Данія', 'у Данії', 'Данією', 'Danmark', 'Europe/Copenhagen', 54.81, 9.34],
  ['se', 'Швеція', 'у Швеції', 'Швецією', 'Sverige', 'Europe/Stockholm', 55.76, 12.99],
  ['fi', 'Фінляндія', 'у Фінляндії', 'Фінляндією', 'Suomi', 'Europe/Helsinki', 65.84, 24.14],
  ['no', 'Норвегія', 'у Норвегії', 'Норвегією', 'Norge', 'Europe/Oslo', 69.4, 25.85],
];
export const LANDS: Land[] = LAND_RAW.map(([id, name, where, through, native, tz, lat, lon]) => ({
  id, name, where, through, native, tz, km: project(lat, lon).km,
}));
/** Countries entered so far, including the current one. */
export const lands = (done: number): Land[] => LANDS.filter((c) => done >= c.km);

export interface State { done: number; km?: number; lat?: number; lon?: number; at?: number; follow: boolean }

/** Accepts a point: progress only grows, physically impossible jumps are ignored. */
export function step(s: Omit<State, 'follow'>, lat: number, lon: number, at: number): boolean {
  const p = project(lat, lon);
  if (s.at != null && Math.abs(p.km - s.km!) > (V_MAX * Math.max(0, at - s.at)) / 36e5 + 30) return false;
  s.lat = lat; s.lon = lon; s.at = at; s.km = p.km;
  if (p.km > s.done) s.done = p.km;
  // inside the city but still a few km from its point: the checkpoint counts. The finish does not: he has to get there
  const n = nextIdx(s.done);
  if (n < LAST && dist(lat, lon, R[n].lat, R[n].lon) <= CP_KM) s.done = CUM[n];
  return true;
}

const num = (x: unknown): x is number => typeof x === 'number' && isFinite(x);

export function parseState(raw: string | null): State {
  let s: Record<string, unknown> | undefined;
  try { s = JSON.parse(raw as string); } catch { /* broken JSON: start clean */ }
  if (!s || typeof s !== 'object') s = {};
  const o: State = { done: num(s.done) && s.done > 0 ? Math.min(s.done, TOTAL) : 0, follow: s.follow !== false };
  if (num(s.lat) && num(s.lon) && Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180) {
    o.lat = s.lat; o.lon = s.lon;
    if (num(s.at)) o.at = s.at;
  }
  if (s.v !== 2) o.done = o.lat != null ? project(o.lat, o.lon!).km : 0; // older scheme: other km scale
  return o;
}
export const ser = (s: State): string =>
  JSON.stringify({ v: 2, done: s.done, lat: s.lat, lon: s.lon, at: s.at, follow: s.follow });
