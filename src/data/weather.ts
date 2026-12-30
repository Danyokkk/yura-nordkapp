import { WEATHER } from '../core/config.ts';

export interface Weather {
  temp: number; feels: number | null; code: number; wind: number | null; windDir: number | null;
  cloud: number | null; visibility: number | null; snowDepth: number | null;
  /** when it was fetched */
  at: number;
}
const FIELDS = 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,visibility,snow_depth';
const num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : null);

function parse(o: any): Weather | null {
  const c = o?.current, temp = num(c?.temperature_2m);
  if (temp == null) return null;
  return {
    temp, feels: num(c.apparent_temperature), code: num(c.weather_code) ?? 3, wind: num(c.wind_speed_10m), windDir: num(c.wind_direction_10m),
    cloud: num(c.cloud_cover), visibility: num(c.visibility), snowDepth: num(c.snow_depth), at: Date.now(),
  };
}
/** Current weather for several points in one request. */
export async function fetchWeather(pts: [number, number][], signal?: AbortSignal): Promise<(Weather | null)[]> {
  const r = await fetch(`${WEATHER}?current=${FIELDS}&latitude=${pts.map((p) => p[0].toFixed(3))}&longitude=${pts.map((p) => p[1].toFixed(3))}`, { signal: signal ?? AbortSignal.timeout(15e3) });
  if (!r.ok) throw Error('weather ' + r.status);
  const d = await r.json();
  return (Array.isArray(d) ? d : [d]).map(parse);
}
/** How much snow lies on branches and roofs there, 0..1: snowfall, thaw, rain and wind of the last four days played through hour by hour. */
export async function fetchLoad(lat: number, lon: number): Promise<number | null> {
  const r = await fetch(`${WEATHER}?hourly=temperature_2m,snowfall,rain,wind_speed_10m&past_days=4&forecast_days=1&timezone=UTC&latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`, { signal: AbortSignal.timeout(15e3) });
  if (!r.ok) return null;
  const h = (await r.json())?.hourly;
  return Array.isArray(h?.time) ? snowLoad(h.time.map((x: string) => Date.parse(x + 'Z')), h.temperature_2m, h.snowfall, h.rain, h.wind_speed_10m, Date.now()) : null;
}
export function snowLoad(time: number[], temp: (number | null)[], snow: (number | null)[], rain: (number | null)[], wind: (number | null)[], now: number): number {
  let k = 0;
  for (let i = 0; i < time.length && time[i] <= now; i++) {
    const t = temp[i] ?? 0, w = wind[i] ?? 0;
    k += (snow[i] ?? 0) * 0.22 + (t < -4 ? 0.006 : 0); // centimetres of fresh snow; rime in the frost
    if (t > 0) k -= t * 0.035 + (rain[i] ?? 0) * 0.12;
    if (w > 20) k -= (w - 20) * 0.004;
    k = Math.max(0, Math.min(1, k));
  }
  return k;
}
/** Only the temperature of one spot, for the map tooltip. */
export async function fetchTemp(lat: number, lon: number, signal: AbortSignal): Promise<number | null> {
  const r = await fetch(`${WEATHER}?current=temperature_2m&latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}`, { signal });
  if (!r.ok) throw Error('weather ' + r.status);
  return num((await r.json())?.current?.temperature_2m);
}

export type Fall = 'none' | 'snow' | 'rain' | 'sleet';
interface Kind { text: string; fall: Fall; power: number; fog: number }
const K = (text: string, fall: Fall = 'none', power = 0, fog = 0): Kind => ({ text, fall, power, fog });
const CODES: Record<number, Kind> = {
  0: K('ясно'), 1: K('майже ясно'), 2: K('мінлива хмарність'), 3: K('хмарно'),
  45: K('туман', 'none', 0, 1), 48: K('туман із памороззю', 'none', 0, 1),
  51: K('мряка', 'rain', 0.2), 53: K('мряка', 'rain', 0.3), 55: K('густа мряка', 'rain', 0.4, 0.3),
  56: K('крижана мряка', 'sleet', 0.3), 57: K('крижана мряка', 'sleet', 0.5),
  61: K('невеликий дощ', 'rain', 0.4), 63: K('дощ', 'rain', 0.7), 65: K('сильний дощ', 'rain', 1, 0.2),
  66: K('крижаний дощ', 'sleet', 0.6), 67: K('сильний крижаний дощ', 'sleet', 1),
  71: K('невеликий сніг', 'snow', 0.35), 73: K('сніг', 'snow', 0.65), 75: K('сильний снігопад', 'snow', 1, 0.4), 77: K('снігова крупа', 'snow', 0.4),
  80: K('короткий дощ', 'rain', 0.5), 81: K('злива', 'rain', 0.8), 82: K('сильна злива', 'rain', 1, 0.2),
  85: K('сніговий заряд', 'snow', 0.7, 0.2), 86: K('сильний сніговий заряд', 'snow', 1, 0.4),
  95: K('гроза', 'rain', 1, 0.2), 96: K('гроза з градом', 'rain', 1, 0.2), 99: K('гроза з градом', 'rain', 1, 0.3),
};
export const kindOf = (code: number): Kind => CODES[code] ?? CODES[3];

/** Points for the temperature labels of the map: [lat, lon, °C] */
export type TempPoint = [number, number, number];
/** Used when the site's own weather function is not available: a sparse set along the way that is left. */
const SPARSE: [number, number][] = [
  [71.17, 25.78], [70.98, 26.03], [70.62, 25.75], [70.06, 25.78], [69.33, 23.14], [69.33, 27.71], [68.64, 26.66], [68.19, 24.55], [67.73, 25.96],
  [67.19, 28.94], [66.35, 22.44], [65.57, 19.28], [65.64, 27.01], [64.53, 20.33], [63.84, 19.28], [62.81, 16.46], [63.45, 22.79], [66.77, 25.43],
];
export async function fetchTempPoints(): Promise<{ at: number; points: TempPoint[] }> {
  try {
    const r = await fetch('/api/weather', { signal: AbortSignal.timeout(25e3) });
    if (r.ok && /json/.test(r.headers.get('content-type') ?? '')) {
      const d = await r.json();
      if (Array.isArray(d?.points)) return { at: Math.min(d.at ?? Date.now(), Date.now()), points: d.points };
    }
  } catch { /* no server function here */ }
  const w = await fetchWeather(SPARSE);
  return { at: Date.now(), points: SPARSE.flatMap((p, i) => (w[i] ? [[p[0], p[1], w[i]!.temp] as TempPoint] : [])) };
}

/** Planetary K index: how strong the aurora is now, 0..9. */
export async function fetchKp(): Promise<number | null> {
  const r = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', { signal: AbortSignal.timeout(15e3) });
  if (!r.ok) return null;
  const d = await r.json(), l = d?.[d.length - 1];
  const v = Array.isArray(l) ? parseFloat(l[1]) : parseFloat(l?.Kp);
  return isFinite(v) ? v : null;
}
