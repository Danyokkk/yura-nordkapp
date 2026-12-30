// Noise that repeats, in numbers (for hills and trees) and as a texture (for snow, asphalt, clouds and aurora).
import { untouched } from '../core/device.ts';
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
export { rng } from '../core/houses.ts';
/** fbm() for a whole picture of N x N points, cell: points between two grid points of the first octave. Every grid point is worked out once, that is six times faster. */
function layer(N: number, cell: number, oct: number, s: number): Float64Array {
  const out = new Float64Array(N * N), at = new Uint16Array(N), w = new Float64Array(N); let a = 0.5, n = 0;
  for (let o = 0; o < oct; o++, cell /= 2, a *= 0.5) {
    const p = N / cell, W = p + 1, g = new Float64Array(W * W); n += a;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) g[j * W + i] = hash(i % p, j % p, s + o);
    for (let k = 0; k < N; k++) { const q = k / cell, f = q - (at[k] = Math.floor(q)); w[k] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) { const i = at[y] * W + at[x], u = w[x], v = w[y], A = g[i], B = g[i + 1], C = g[i + W]; out[k] += a * (A + (B - A) * u + (C - A) * v + (A - B - C + g[i + W + 1]) * u * v); }
  }
  for (let k = 0; k < out.length; k++) out[k] /= n; return out;
}

let tex: DataTexture | null = null;
const N = 256, LAYERS = [() => layer(N, 64, 6, 1), () => layer(N, 8, 3, 20), () => layer(N, 32, 4, 40)];
/** R soft clouds, G fine grain, B ridges, A white noise. 256x256, repeats, has mipmaps so nothing flickers far away. */
export const noiseTex = (): DataTexture => (tex ??= paint(LAYERS.map((f) => f())));
/** The same in steps, before somebody needs it: the page can answer in between. */
export async function noiseAhead(): Promise<void> { const l: Float64Array[] = []; for (const f of LAYERS) { if (tex) return; l.push(f()); await untouched(); } tex ??= paint(l); await untouched(); }
function paint([soft, grain, ridge]: Float64Array[]): DataTexture {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x, i = k * 4, r = 1 - Math.abs(2 * ridge[k] - 1);
    d[i] = 255 * Math.min(1, Math.max(0, (soft[k] - 0.22) * 1.8));
    d[i + 1] = 255 * grain[k];
    d[i + 2] = 255 * r ** 2.2;
    d[i + 3] = 255 * hash(x, y, 99);
  }
  const t = new DataTexture(d, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
