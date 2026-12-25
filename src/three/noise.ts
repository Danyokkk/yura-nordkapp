// Noise that repeats, in numbers (for hills and trees) and as a texture (for snow, asphalt, clouds and aurora).
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';

const hash = (x: number, y: number, s: number) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** value noise 0..1 that repeats every px, py cells */
export function vnoise(x: number, y: number, px: number, py: number, s = 0): number {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  const a = hash(mod(i, px), mod(j, py), s), b = hash(mod(i + 1, px), mod(j, py), s), c = hash(mod(i, px), mod(j + 1, py), s), d = hash(mod(i + 1, px), mod(j + 1, py), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, px: number, py: number, oct = 4, s = 0): number {
  let a = 0.5, sum = 0, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * vnoise(x, y, px, py, s + o); n += a; a *= 0.5; x *= 2; y *= 2; px *= 2; py *= 2; }
  return sum / n;
}
export const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

let tex: DataTexture | null = null;
/** R soft clouds, G fine grain, B ridges, A white noise. 256x256, repeats, has mipmaps so nothing flickers far away. */
export function noiseTex(): DataTexture {
  if (tex) return tex;
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, r = 1 - Math.abs(2 * fbm(x / 32, y / 32, 8, 8, 4, 40) - 1);
    d[i] = 255 * Math.min(1, Math.max(0, (fbm(x / 64, y / 64, 4, 4, 6, 1) - 0.22) * 1.8));
    d[i + 1] = 255 * fbm(x / 8, y / 8, 32, 32, 3, 20);
    d[i + 2] = 255 * r ** 2.2;
    d[i + 3] = 255 * hash(x, y, 99);
  }
  tex = new DataTexture(d, N, N, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
  return tex;
}
