// Open data of the Norwegian road administration (Statens vegvesen, licence NLOD, no key): the cameras along his last road,
// whether the end of that road is open today, and what its weather station near the globe measures.
import { zoneShift } from '../core/format.ts';
import type { Cam, Shots, View } from './cams.ts';

const ASK = 'https://ogckart-sn1.atlas.vegvesen.no/datex_3_1/ows?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=datex_3_1:';
export interface Row<P> { geometry: { coordinates: number[] } | null; properties: P }
async function ask<P>(layer: string, fields: string, where: string): Promise<Row<P>[]> {
  const r = await fetch(`${ASK}${layer}&propertyName=${fields}&${where}`, { signal: AbortSignal.timeout(12e3) }); if (!r.ok) throw Error('roads of Norway ' + r.status);
  const d = await r.json() as { features?: Row<P>[] }; if (!Array.isArray(d?.features)) throw Error('roads of Norway: no answer'); return d.features;
}

// ---------------------------------------------------------------- cameras
export interface CamRow { CAMERA_ID: string; DESCRIPTION: string | null; ORIENTATION_DESCRIPTION: string | null; STATUS_STILL_IMAGE_AVAILABILITY: string | null; ROAD_NUMBER: string | null }
export interface Site extends Cam { name: string; road: string; views: { id: string; way: View['way'] }[] }
/** cameras of Norway carry this before their number */
const NO = 'no:';
export const norwegian = (id: string): boolean => id.startsWith(NO);
/** the camera 1.6 km before the globe */
export const CAPE_CAM = NO + '2000012';
/** Places that cameras look at, degrees north. He goes north: a camera that looks at a place north of it looks ahead. */
const NORTH: Record<string, number> = { Nordkapp: 71.3, Honningsvåg: 70.98, Smørfjord: 70.53, Olderfjord: 70.48, Skaidi: 70.43, Lakselv: 70.05, Alta: 69.97, Porsangmoen: 69.93, Karasjok: 69.47, Kautokeino: 69.01, Finland: 68 };
/** they watch a slope for avalanches, not the road */
const SLOPES = new Set(['3001036', '3000679']);
/** The cameras that work now; one mast may look both ways. */
export function sites(rows: Row<CamRow>[]): Site[] {
  const out = new Map<string, Site>();
  for (const { geometry, properties: p } of rows) {
    const site = String(p.CAMERA_ID ?? '').split('_')[0], c = geometry?.coordinates; if (!/^\d+$/.test(site) || !c || SLOPES.has(site) || p.STATUS_STILL_IMAGE_AVAILABILITY !== 'videoOrImagesAvailable') continue;
    const id = NO + site, s = out.get(id) ?? out.set(id, { id, lat: c[1], lon: c[0], name: (p.DESCRIPTION ?? '').trim(), road: p.ROAD_NUMBER ?? '', views: [] }).get(id)!, to = NORTH[(p.ORIENTATION_DESCRIPTION ?? '').trim()];
    s.views.push({ id: NO + p.CAMERA_ID, way: to === undefined ? 2 : to > c[1] ? 1 : -1 });
  }
  for (const s of out.values()) s.views.sort((a, b) => ({ 1: 0, [-1]: 1, 2: 2, 0: 3 })[a.way]! - ({ 1: 0, [-1]: 1, 2: 2, 0: 3 })[b.way]!);
  return [...out.values()];
}
let known: Site[] = [], asking: Promise<Site[]> | null = null;
/** Two parts of the page want it in the same moment: the second one takes the answer of the first. */
export const norCams = (): Promise<Site[]> => (asking ??= (async () => known = sites(await ask<CamRow>('CctvSimple_v2', 'CAMERA_ID,GEOM,DESCRIPTION,ORIENTATION_DESCRIPTION,STATUS_STILL_IMAGE_AVAILABILITY,ROAD_NUMBER', 'bbox=68.4,20,71.4,28.6,urn:ogc:def:crs:EPSG::4326')))().finally(() => { setTimeout(() => { asking = null; }, 6e4); }));

const NAMES: Record<string, string> = { Nordkapp: 'Нордкап', Skarsvågkrysset: 'Поворот на Скарсвог', Skarsvågrevva: 'Дорога до Скарсвога', Kamøyværkrysset: 'Поворот на Камейвер', Vesterpollen: 'Вестерполлен', Vedbotn: 'Ведботн, Порсангер-фіорд', Gjøkenes: 'Біля Лаксельва', Karigasniemi: 'Кордон із Фінляндією' };
/** «Нордкап, траса E 69» */
export const norPlace = (s: Pick<Site, 'name' | 'road'>): string => [NAMES[s.name] ?? s.name, s.road && `траса ${s.road.replace(/^(E|R)(?=\d)/, (x) => (x === 'E' ? 'E ' : ''))}`].filter(Boolean).join(', ');
/** Where a camera stands and what it sees. It takes a new picture every minute and writes the time into it; how old the picture is nobody else tells. */
export async function norShots(id: string, now = Date.now()): Promise<Shots> {
  const s = known.find((x) => x.id === id) ?? (await norCams()).find((x) => x.id === id); if (!s) return { place: '', views: [] };
  const at = Math.floor(now / 6e4) * 6e4; return { place: norPlace(s), views: s.views.map((v) => ({ ...v, at })) };
}
export const norPicture = (v: View): string => `https://kamera.atlas.vegvesen.no/api/images/${v.id.slice(NO.length)}?t=${v.at / 1000}`;

// ---------------------------------------------------------------- the last 13 km, from the turn to Skarsvåg to the globe
export interface RoadRow { SITUATION_ID: string; SECONDARY_TYPES: string | null; DESCRIPTION: string | null; START_TIME: string | null; END_TIME: string | null; COORDINATES_FOR_DISPLAY_LATITUDE: number | null }
/** open: whoever wants may drive; convoy: only behind the snow plough; closed: nobody. from: when the winter rules begin, if that is still ahead */
export interface LastRoad { state: 'open' | 'convoy' | 'closed'; from: number | null }
const TURN = 71.0935; // north of the turn to Skarsvåg there is only the road to the globe
export function lastRoad(rows: Row<RoadRow>[], now = Date.now()): LastRoad {
  const groups = new Map<string, { shut: boolean; convoy: boolean }>(); let from: number | null = null;
  for (const { properties: p } of rows) {
    if (!((p.COORDINATES_FOR_DISPLAY_LATITUDE ?? 0) > TURN)) continue;
    const t = `${p.SECONDARY_TYPES ?? ''} ${p.DESCRIPTION ?? ''}`, convoy = /convoyService/.test(p.SECONDARY_TYPES ?? '') || /kolonnekjøring/i.test(p.DESCRIPTION ?? ''), shut = /roadClosed|carriagewayClosures|closedPermanently|stengt/i.test(t); if (!convoy && !shut) continue;
    const a = Date.parse(p.START_TIME ?? '') || 0, b = Date.parse(p.END_TIME ?? '') || Infinity; if (b <= now) continue;
    if (a > now) { from = Math.min(from ?? Infinity, a); continue; }
    const g = groups.get(p.SITUATION_ID) ?? groups.set(p.SITUATION_ID, { shut: false, convoy: false }).get(p.SITUATION_ID)!; g.shut ||= shut; g.convoy ||= convoy;
  }
  const l = [...groups.values()]; return { state: l.some((g) => g.shut && !g.convoy) ? 'closed' : l.some((g) => g.convoy) ? 'convoy' : 'open', from };
}
export const askLastRoad = async (): Promise<LastRoad> => lastRoad(await ask<RoadRow>('SituationSimple_v2', 'SITUATION_ID,SECONDARY_TYPES,DESCRIPTION,START_TIME,END_TIME,COORDINATES_FOR_DISPLAY_LATITUDE', `CQL_FILTER=${encodeURIComponent("ROAD_NUMBER='E69'")}`));

/** When the convoy leaves the turn to Skarsvåg, by the clocks of Norway: vegvesen.no, winter 2026/27. */
export const CONVOY = ['08:30', '10:00', '12:00', '14:30', '19:30'];
export function nextConvoy(now = Date.now()): number {
  const day = 864e5, shift = zoneShift('Europe/Oslo', now), midnight = Math.floor((now + shift) / day) * day - shift;
  for (const d of [0, 1]) for (const c of CONVOY) { const [h, m] = c.split(':').map(Number), t = midnight + d * day + h * 36e5 + m * 6e4; if (t > now) return t; }
  return midnight + day;
}

// ---------------------------------------------------------------- the weather station beside the same camera
export interface CapeWeather { temp: number | null; /** km/h */ wind: number | null; gust: number | null; at: number }
export interface AirRow { AIR_TEMPERATURE: number | null; WIND_SPEED: number | null; MAXIMUM_WIND_SPEED: number | null; MEASUREMENT_TIME: string | null }
export function capeWeather(rows: Row<AirRow>[], now = Date.now()): CapeWeather | null {
  const p = rows[0]?.properties, at = Date.parse(p?.MEASUREMENT_TIME ?? ''), n = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null), speed = (x: unknown): number | null => { const v = n(x); return v == null ? null : v * 3.6; };
  if (!p || !(now - at < 2 * 36e5)) return null; // the station is silent
  return { temp: n(p.AIR_TEMPERATURE), wind: speed(p.WIND_SPEED), gust: speed(p.MAXIMUM_WIND_SPEED), at };
}
export const askCapeWeather = async (): Promise<CapeWeather | null> => capeWeather(await ask<AirRow>('WeatherSimple_v2', 'AIR_TEMPERATURE,WIND_SPEED,MAXIMUM_WIND_SPEED,MEASUREMENT_TIME', `CQL_FILTER=${encodeURIComponent("RECORD_ID='2000012'")}`));
