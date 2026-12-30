// What the 3D scene must show, taken from live data only: sun, moon, stars, clouds, snow, wind, aurora and what Yura is doing.
import { geomagLat, moonPos, sunPos, type SkyPos } from '../core/sun.ts';
import { gmst } from '../core/stars.ts';
import { LAST, R, dist } from '../core/route.ts';
import { kindOf, type Fall } from '../data/weather.ts';
import type { Act, Room } from '../core/doing.ts';
import { shown } from '../core/show.ts';
import { KYIV, zoneShift } from '../core/format.ts';
import { doing, heading, live, numbers, pos, scene, standing, type Doing, type Scene } from '../live.ts';

export type Kind = 'station' | 'burger' | 'hotel' | 'flat' | 'wc' | 'bedroom';
/** which room shows where he is: shops, cafés and waiting halls have the one of the station, without its pumps; of a restroom one sees the door; where he lives he sleeps in a bedroom */
export const roomOf = (c: Pick<Cond, 'act' | 'room'>): Kind => (c.act === 'wc' || c.act === 'bath' ? 'wc' : c.act === 'sleeping' && (c.room === 'flat' || c.room === 'hotel') ? 'bedroom' : c.room === 'burger' ? 'burger' : c.room === 'hotel' || c.room === 'flat' ? c.room : 'station');
/** the room around him; null: he is outdoors */
export const around = (c: Pick<Cond, 'doing' | 'act' | 'room'>): Kind | null => (c.doing === 'rest' ? roomOf(c) : null);
export interface Cond {
  t: number; lat: number; lon: number;
  /** when his phone told this place, unix ms; the address of the map tiles, when the server has said it */
  at: number; tiles: string | null;
  /** direction of the road ahead, degrees from north; it is +Z of the scene */
  heading: number;
  sun: SkyPos; moon: SkyPos & { lit: number };
  /** local sidereal angle, degrees: turns the star sky */
  sidereal: number;
  cloud: number; fall: Fall; power: number;
  /** 0 clear air .. 1 thick fog; vis: how far one sees, metres */
  fog: number; vis: number;
  wind: number; windDir: number; temp: number;
  /** depth of the snow on the ground, metres; load: how much lies on branches and roofs, 0..1 */
  snow: number; load: number;
  /** km to the edge of the aurora oval in the north, negative when he is under it; null without data */
  oval: number | null; kp: number;
  doing: Doing; speed: number; still: number;
  /** what he does while he rests, and who says so: his phone, his stream or the map */
  act: Act | null; by: Scene['by']; over?: boolean;
  /** what kind of room he sits in; at a filling station the yard is in sight; its name on the map */
  room: Room | null; fuel: boolean; spot: string | null;
  /** where that place stands, latitude and longitude */
  door: [number, number] | null;
  /** the time on the wall where he is, as if it were UTC, ms; the country */
  clock: number; land: string;
  /** number of the road he is on, as «E 4» */
  road: string | null;
  /** he stands at the globe of Nordkapp: the way is done */
  goal: boolean;
  /** spruces and birches along the road, 0..1: the forest ends in Lapland, the last birches before the Barents Sea */
  spruce: number; birch: number;
}
/** in Norway roads are narrower and have yellow lines, and the heights of the ground are known better */
export const inNorway = (c: Pick<Cond, 'land' | 'lat'>): boolean => (c.land ? c.land === 'no' : c.lat > 69.4);
const fade = (from: number, to: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return 1 - t * t * (3 - 2 * t); };

/** Bearing of the planned road over the next kilometre or so; his own heading when he moves by car. */
export function roadBearing(): number {
  const r = live.planner.route, [la, lo] = pos();
  if (doing() !== 'car' && r && live.planner.roadRem != null) {
    let i = 1;
    while (i < r.length - 1 && dist(la, lo, r[i][0], r[i][1]) < 0.9) i++;
    const b = r[i];
    return ((Math.atan2((b[1] - lo) * Math.cos((la * Math.PI) / 180), b[0] - la) * 180) / Math.PI + 360) % 360;
  }
  return heading();
}

const q = new URLSearchParams(location.search);
/** ?sim=alt:-8,cloud:10,fall:snow,... lets me and streamers look at any sky; never used without the parameter */
const sim = Object.fromEntries((q.get('sim') ?? '').split(',').filter(Boolean).map((x) => x.split(':'))) as Record<string, string>;
if (import.meta.env.DEV) Object.assign(window, { sim });

/** places with food: he eats for twenty minutes, then rests for forty; in a flat he sits at his computer. That is drawn, no words say it */
const FOOD: ReadonlySet<Room | null> = new Set<Room | null>(['gas_station', 'burger', 'cafe']), eats = (still: number): boolean => Math.floor(still / 12e5) % 3 === 0;

export function cond(now = Date.now()): Cond {
  if (sim.h) now += +sim.h * 36e5;
  const [lat, lon] = sim.lat ? [+sim.lat, +(sim.lon ?? 25)] : pos(), w = live.weather, k = w ? kindOf(w.code) : null;
  const sun = sunPos(now, lat, lon), kp = +(sim.kp ?? live.kp ?? 0);
  if (sim.alt) sun.alt = +sim.alt;
  // metres a person sees through the air: measured when known, otherwise what the weather code says; sim fog 0..1
  const fore = shown(), seen = scene(now), act: Doing = fore === 'goal' ? 'stand' : fore ?? (sim.do as Doing) ?? seen.doing, room = (sim.room as Room) ?? seen.room, still = sim.still ? +sim.still * 6e4 : standing(now), goal = fore ? fore === 'goal' : act !== 'car' && (!!sim.goal || (numbers(now).finished && dist(lat, lon, R[LAST].lat, R[LAST].lon) < 5));
  const vis = Math.max(60, sim.fog ? 6000 / 30 ** +sim.fog : Math.min(w?.visibility ?? 3e4, k?.fog ? 6000 / 30 ** k.fog : 3e4));
  return {
    t: now, lat, lon, at: sim.lat ? 0 : live.seen, tiles: live.now?.tiles ?? null, heading: goal ? 0 : sim.head ? +sim.head : roadBearing(), // the globe looks north over the sea
    sun, moon: moonPos(now, lat, lon), sidereal: (gmst(now) + lon + 360) % 360,
    cloud: +(sim.cloud ?? w?.cloud ?? 40) / 100, fall: (sim.fall as Fall) ?? k?.fall ?? 'none', power: +(sim.power ?? k?.power ?? 0),
    fog: Math.max(0, Math.min(1, Math.log(6000 / vis) / Math.log(30))), vis,
    wind: +(sim.wind ?? w?.wind ?? 8) / 3.6, windDir: w?.windDir ?? 220, temp: +(sim.temp ?? w?.temp ?? -2),
    snow: Math.max(goal ? 0.3 : 0, +(sim.snow ?? w?.snowDepth ?? (lat > 60 ? 0.15 : 0))), // the weather grid sees the sea there, the plateau 307 m above it is white all winter
    load: Math.max(goal ? 0.45 : 0, +(sim.load ?? live.load ?? ((w?.temp ?? -2) < -1 && (w?.snowDepth ?? 0.2) > 0.1 ? 0.7 : 0.1))),
    oval: live.kp == null && !sim.kp ? null : (66.5 - 2 * kp - geomagLat(lat, lon)) * 111, kp,
    doing: goal ? 'stand' : act, goal, spruce: goal ? 0 : fade(67.4, 69.5, lat), birch: goal ? 0 : fade(69.8, 70.7, lat), speed: fore ? (fore === 'car' ? 85 : 5) : +(sim.v ?? live.speed ?? (act === 'car' ? live.ride.kmh : 0)), still, road: live.place?.road ?? null,
    act: (sim.act as Act) ?? seen.act ?? (act !== 'rest' ? null : room === 'flat' ? 'laptop' : FOOD.has(room) && eats(still) ? 'eating' : null), by: (sim.by as Scene['by']) ?? (sim.do ? (sim.do === 'rest' ? 'stream' : 'phone') : seen.by), over: seen.over, room: act === 'rest' ? room : null, fuel: act === 'rest' && room === 'gas_station', spot: sim.spot ?? (room === 'hotel' || room === 'flat' ? null : seen.spot?.name) ?? null, door: sim.lat || room === 'flat' ? null : seen.spot?.at ?? null, // nobody is shown which house he lives in
    clock: now + zoneShift(live.land?.tz ?? KYIV, now), land: sim.land ?? (sim.lat ? '' : live.land?.id ?? ''),
  };
}
