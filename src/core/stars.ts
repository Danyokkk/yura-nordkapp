// The real night sky: bright stars (J2000), so the Big Dipper stands where it stands above him, and a dust of faint ones along the Milky Way.
const D = Math.PI / 180;
/** right ascension in hours, declination in degrees, magnitude, colour index (0 blue, 1 yellow, 2 red) */
export const BRIGHT: [number, number, number, number][] = [
  // Great Bear, Little Bear, Cassiopeia
  [11.062, 61.75, 1.8, 1.1], [11.031, 56.38, 2.4, 0], [11.897, 53.69, 2.4, 0], [12.257, 57.03, 3.3, 0.1], [12.9, 55.96, 1.8, 0], [13.399, 54.93, 2.2, 0.1], [13.792, 49.31, 1.9, 0],
  [2.53, 89.26, 2, 0.6], [14.845, 74.16, 2.1, 1.5], [15.345, 71.83, 3, 0.1], [0.675, 56.54, 2.2, 1.2], [0.153, 59.15, 2.3, 0.3], [0.945, 60.72, 2.4, 0], [1.43, 60.24, 2.7, 0.1], [1.907, 63.67, 3.4, 0],
  // Orion and Sirius
  [5.92, 7.41, 0.5, 1.9], [5.242, -8.2, 0.1, 0], [5.419, 6.35, 1.6, 0], [5.533, -0.3, 2.2, 0], [5.604, -1.2, 1.7, 0], [5.679, -1.94, 1.8, 0], [5.796, -9.67, 2.1, 0], [6.752, -16.72, -1.5, 0],
  // the winter circle and the rest of the northern sky
  [5.278, 46, 0.1, 0.8], [5.992, 44.95, 1.9, 0.1], [4.599, 16.51, 0.9, 1.5], [5.438, 28.61, 1.7, 0], [7.655, 5.23, 0.4, 0.4], [7.755, 28.03, 1.1, 1], [7.577, 31.89, 1.6, 0],
  [3.405, 49.86, 1.8, 0.5], [3.136, 40.96, 2.1, 0], [3.791, 24.11, 2.9, 0], [3.771, 24.12, 3.7, 0], [3.82, 24.05, 3.6, 0], [3.763, 24.47, 4, 0], [3.756, 24.37, 4.2, 0],
  [18.616, 38.78, 0, 0], [20.69, 45.28, 1.3, 0.1], [19.846, 8.87, 0.8, 0.2], [20.37, 40.26, 2.2, 0.7], [20.77, 33.97, 2.5, 1], [19.75, 45.13, 2.9, 0], [19.512, 27.96, 3.1, 1.1],
  [14.261, 19.18, 0, 1.2], [15.578, 26.71, 2.2, 0], [10.139, 11.97, 1.4, 0], [11.818, 14.57, 2.1, 0.1], [10.333, 19.84, 2.2, 1.1], [13.42, -11.16, 1, 0],
  [0.14, 29.09, 2.1, 0], [1.162, 35.62, 2.1, 1.6], [2.065, 42.33, 2.2, 1.4], [23.063, 15.21, 2.5, 0], [23.063, 28.08, 2.4, 1.7], [0.221, 15.18, 2.8, 0], [2.12, 23.46, 2, 1.2],
  [21.31, 62.59, 2.5, 0.2], [17.943, 51.49, 2.2, 1.5], [17.507, 52.3, 2.8, 1], [16.4, 61.51, 2.7, 0.9],
];
/** Greenwich sidereal angle, degrees */
export const gmst = (t: number): number => (((280.46061837 + 360.98564736629 * (t / 864e5 - 10957.5)) % 360) + 360) % 360;

export interface Star { x: number; y: number; z: number; m: number; c: number }
const vec = (ra: number, dec: number): [number, number, number] => [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
/** Unit vectors in the equatorial frame (z to the celestial pole): the bright ones, then n faint ones, denser along the Milky Way. */
export function stars(n: number): Star[] {
  const out: Star[] = BRIGHT.map(([ra, dec, m, c]) => { const [x, y, z] = vec(ra * 15 * D, dec * D); return { x, y, z, m, c }; });
  const pole = vec(192.86 * D, 27.13 * D);
  let s = 20261217;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  while (out.length < BRIGHT.length + n) {
    const [x, y, z] = vec(rnd() * 2 * Math.PI, Math.asin(2 * rnd() - 1)), off = Math.abs(x * pole[0] + y * pole[1] + z * pole[2]);
    if (rnd() > 0.34 + 0.66 * Math.exp(-((off / 0.17) ** 2))) continue;
    out.push({ x, y, z, m: 3.2 + 3.1 * Math.sqrt(rnd()), c: rnd() * 1.6 });
  }
  return out;
}
