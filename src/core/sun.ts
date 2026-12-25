// Sun and moon position. Compact astronomical formulas, good to about 0.1 degree: enough for light, sunrise and polar night.
const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD), cos = (d: number) => Math.cos(d * RAD), tan = (d: number) => Math.tan(d * RAD);
const J2000 = Date.UTC(2000, 0, 1, 12);
const OBL = 23.4397;
const days = (ms: number) => (ms - J2000) / 864e5;

export interface SkyPos { alt: number; az: number }

function sunCoords(d: number) {
  const M = 357.5291 + 0.98560028 * d;
  const L = M + 1.9148 * sin(M) + 0.02 * sin(2 * M) + 0.0003 * sin(3 * M) + 282.9372;
  return { dec: Math.asin(sin(OBL) * sin(L)) / RAD, ra: Math.atan2(sin(L) * cos(OBL), cos(L)) / RAD, L, M };
}
function horizontal(d: number, lat: number, lon: number, ra: number, dec: number): SkyPos {
  const H = 280.16 + 360.9856235 * d + lon - ra;
  return {
    alt: Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)) / RAD,
    az: (Math.atan2(sin(H), cos(H) * sin(lat) - tan(dec) * cos(lat)) / RAD + 180 + 360) % 360,
  };
}

/** Altitude above the horizon and azimuth from north (clockwise), degrees. */
export function sunPos(ms: number, lat: number, lon: number): SkyPos {
  const d = days(ms), c = sunCoords(d);
  return horizontal(d, lat, lon, c.ra, c.dec);
}

/** Point on Earth where the sun is overhead. */
export function subsolar(ms: number): { lat: number; lon: number } {
  const d = days(ms), c = sunCoords(d);
  const lon = c.ra - (280.16 + 360.9856235 * d);
  return { lat: c.dec, lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
}

export function moonPos(ms: number, lat: number, lon: number): SkyPos & { lit: number } {
  const d = days(ms);
  const L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d;
  const l = L + 6.289 * sin(M), b = 5.128 * sin(F);
  const ra = Math.atan2(sin(l) * cos(OBL) - tan(b) * sin(OBL), cos(l)) / RAD;
  const dec = Math.asin(sin(b) * cos(OBL) + cos(b) * sin(OBL) * sin(l)) / RAD;
  const s = sunCoords(d);
  const phi = Math.acos(sin(s.dec) * sin(dec) + cos(s.dec) * cos(dec) * cos(s.ra - ra)) / RAD;
  return { ...horizontal(d, lat, lon, ra, dec), lit: (1 - cos(phi)) / 2 };
}

export const HORIZON = -0.833; // sunrise and sunset: upper limb plus refraction

export interface DayInfo { noon: number; noonAlt: number; rise: number | null; set: number | null; length: number }

/** Sunrise, solar noon and sunset for the solar day around `ms`. length in ms: 0 in polar night, 24 h in polar day. */
export function dayInfo(ms: number, lat: number, lon: number): DayInfo {
  // solar noon: hour angle is zero
  const d0 = days(ms), c0 = sunCoords(d0);
  let H = (280.16 + 360.9856235 * d0 + lon - c0.ra) % 360;
  if (H > 180) H -= 360;
  if (H < -180) H += 360;
  const noon = ms - (H / 360.9856235) * 864e5;
  const noonAlt = sunPos(noon, lat, lon).alt;
  if (noonAlt < HORIZON) return { noon, noonAlt, rise: null, set: null, length: 0 };
  const edge = (dir: 1 | -1): number | null => {
    let a = 0, b = 12 * 36e5; // offset from noon
    if (sunPos(noon + dir * b, lat, lon).alt > HORIZON) return null;
    for (let i = 0; i < 32; i++) { const m = (a + b) / 2; if (sunPos(noon + dir * m, lat, lon).alt > HORIZON) a = m; else b = m; }
    return noon + dir * a;
  };
  const rise = edge(-1), set = edge(1);
  return { noon, noonAlt, rise, set, length: rise && set ? set - rise : 864e5 };
}

/** Sky phases by sun altitude; the whole site is lit by this. */
export type Phase = 'day' | 'low' | 'civil' | 'nautical' | 'night';
export const phaseOf = (alt: number): Phase =>
  alt >= 8 ? 'day' : alt >= HORIZON ? 'low' : alt >= -6 ? 'civil' : alt >= -12 ? 'nautical' : 'night';

/** Geomagnetic latitude (dipole), degrees. */
export function geomagLat(lat: number, lon: number): number {
  const pLat = 80.8, pLon = -72.7;
  return Math.asin(sin(lat) * sin(pLat) + cos(lat) * cos(pLat) * cos(lon - pLon)) / RAD;
}
/** 0..1: how well placed a spot is to see the aurora for a given Kp, not counting clouds and daylight. */
export function auroraReach(kp: number, lat: number, lon: number): number {
  const edge = 66.5 - 2 * kp; // equatorward edge of the oval for this Kp
  const g = geomagLat(lat, lon);
  return Math.max(0, Math.min(1, (g - (edge - 4)) / 6)); // visible low on the horizon about 4 degrees south of the oval
}
