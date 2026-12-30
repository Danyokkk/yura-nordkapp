// Works beside the page for the map close to the ground: builds the houses, street lamps and trees of a map tile
// and turns satellite pictures, which are taken in summer, into the same place under snow.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { Frame } from '../core/frame.ts';
import { raw, rng } from '../core/houses.ts';
import { pictureAt } from '../data/tiles.ts';
import { homes, within } from '../data/ways.ts';

/** z14 tile: address of the vector tiles, how many trees at most */
export interface AskTown { id: number; kind: 'town'; tiles: string; x: number; y: number; trees: number }
export interface AskSnow { id: number; kind: 'snow'; z: number; x: number; y: number }
export interface Part { v: ArrayBuffer; ix: Uint32Array; /** first corner, x and z of every house */ at: Float32Array }
/** everything in metres around the middle of the tile, x to the west, z to the north. lamps: x, z; trees: x, z, height, kind and luck */
export interface Town { parts: Part[]; lamps: Float32Array; trees: Float32Array }
/** bytes of one corner of a house */
export const STEP = 24;

const post = self.postMessage.bind(self) as (m: unknown, t?: Transferable[]) => void;
const stop = new Map<number, AbortController>();

// ---------------------------------------------------------------- houses
const root = (c: number): number => Math.round(Math.sqrt(Math.max(0, Math.min(1, c))) * 255);
/** Corners in 24 bytes: place in 1/32 m and the door in 1/64 m; normal and kind; along and up in 1/64 m; colour (as square roots) and seed; length of the wall in 1/64 m, floors and height */
function pack(list: Parameters<typeof raw>[0], x0: number, z0: number): Part {
  const r = raw(list, () => 0, x0, z0, true), n = r.D.length, v = new ArrayBuffer(n * STEP), d = new DataView(v), s = (o: number, a: number): void => d.setInt16(o, Math.max(-32767, Math.min(32767, Math.round(a))), true);
  for (let i = 0; i < n; i++) {
    const o = i * STEP, w = r.W[i * 4 + 1], floors = Math.floor(w + 0.001), high = Math.max(0, (w - floors) * 100);
    s(o, r.P[i * 3] * 32); s(o + 2, r.P[i * 3 + 1] * 32); s(o + 4, r.P[i * 3 + 2] * 32); s(o + 6, r.D[i] * 64);
    for (let k = 0; k < 3; k++) d.setInt8(o + 8 + k, Math.round(r.Q[i * 3 + k] * 127)); d.setInt8(o + 11, Math.round(r.W[i * 4 + 3] * 20));
    s(o + 12, r.U[i * 2] * 64); s(o + 14, r.U[i * 2 + 1] * 64);
    for (let k = 0; k < 3; k++) d.setUint8(o + 16 + k, root(r.C[i * 3 + k])); d.setUint8(o + 19, Math.round(r.W[i * 4 + 2] * 91));
    d.setUint16(o + 20, Math.min(65535, Math.round(r.W[i * 4] * 64)), true); d.setUint16(o + 22, Math.min(15, floors) * 4096 + Math.min(4095, Math.round(high * 100)), true);
  }
  return { v, ix: new Uint32Array(r.ix), at: new Float32Array(r.H) };
}
/** Every lamp stands beside a street where people live, trees in the forest and a few in the gardens. */
async function town(q: AskTown, signal: AbortSignal): Promise<Town> {
  const z = 14, a = await fetch(q.tiles.replace('{z}/{x}/{y}', `${z}/${q.x}/${q.y}`), { signal }); if (!a.ok) throw Error('tile ' + a.status); const t = new VectorTile(new PbfReader(new Uint8Array(await a.arrayBuffer()))), n = 2 ** z;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (q.y + 0.5)) / n))) * 180) / Math.PI, f = new Frame(lat, ((q.x + 0.5) / n - 0.5) * 360), list = homes(t, z, q.x, q.y, f), out: Town = { parts: [], lamps: new Float32Array(0), trees: new Float32Array(0) };
  for (let i = 0; i < list.length; i += 400) out.parts.push(pack(list.slice(i, i + 400), 0, 0));
  const E = 4096, X = (x: number, e: number): number => f.x((q.x + x / e) / n), Z = (y: number, e: number): number => f.z((q.y + y / e) / n), half = (f.x(q.x / n) - f.x((q.x + 1) / n)) / 2;
  const rings = (layer: string, is: (p: Record<string, unknown>) => boolean): [number, number][][] => { const L = t.layers[layer], o: [number, number][][] = []; for (let i = 0; i < (L?.length ?? 0); i++) { const v = L.feature(i); if (v.type === 3 && is(v.properties)) for (const r of v.loadGeometry()) o.push(r.map((p): [number, number] => [X(p.x, v.extent || E), Z(p.y, v.extent || E)])); } return o; };
  const live = rings('landuse', (p) => /residential|commercial|retail|industrial|suburb|neighbourhood/.test('' + p.class)), lamps: number[] = [], L = t.layers.transportation, r = rng(q.x * 31 + q.y);
  /** where roads run, on a grid of 8 metres: no tree stands there */
  const N = Math.ceil((half * 2) / 8), full = new Uint8Array(N * N), block = (x: number, zz: number, w: number): void => { for (let a = Math.floor((x - w + half) / 8); a <= Math.floor((x + w + half) / 8); a++) for (let b = Math.floor((zz - w + half) / 8); b <= Math.floor((zz + w + half) / 8); b++) if (a >= 0 && b >= 0 && a < N && b < N) full[b * N + a] = 1; };
  for (let i = 0; i < (L?.length ?? 0); i++) {
    const v = L.feature(i), c = ('' + v.properties.class).replace('_construction', ''), lit = /^(primary|secondary|tertiary|minor|trunk)$/.test(c), wide = { motorway: 13, trunk: 10, primary: 8, secondary: 7, tertiary: 6, minor: 5, service: 4 }[c]; if (v.type !== 2 || !wide || v.properties.brunnel === 'tunnel') continue; const e = v.extent || E;
    for (const l of v.loadGeometry()) {
      let left = 8 + r() * 24, side = r() < 0.5 ? 1 : -1;
      for (let k = 0; k + 1 < l.length; k++) {
        const ax = X(l[k].x, e), az = Z(l[k].y, e), dx = X(l[k + 1].x, e) - ax, dz = Z(l[k + 1].y, e) - az, len = Math.hypot(dx, dz) || 1; for (let s = 0; s <= len; s += 7) block(ax + (dx * s) / len, az + (dz * s) / len, wide);
        if (!lit) continue; while (left < len) { const x = ax + (dx * left) / len, zz = az + (dz * left) / len, o = wide * 0.5 + 1.6; left += 38; side = -side; if (Math.abs(x) > half || Math.abs(zz) > half || !live.some((h) => within(x, zz, h))) continue; lamps.push(x - (dz / len) * o * side, zz + (dx / len) * o * side); } left -= len;
      }
    }
  }
  out.lamps = new Float32Array(lamps);
  if (q.trees) {
    for (const h of list) block(h.x, h.z, Math.sqrt(h.ring.length > 8 ? 160 : 60)); const wood = rings('landcover', (p) => p.class === 'wood'), wet = rings('water', () => true), o: number[] = [], bounds = (g: [number, number][][]) => g.map((p) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, zz] of p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, zz); d = Math.max(d, zz); } return { p, a, b, c, d }; }), W = bounds(wood), S = bounds(wet), H = bounds(live);
    const inside = (g: typeof W, x: number, zz: number): boolean => { let c = false; for (const h of g) if (x >= h.a && x <= h.b && zz >= h.c && zz <= h.d && within(x, zz, h.p)) c = !c; return c; }, gap = Math.max(6.5, Math.sqrt((half * half * 4) / q.trees)), m = Math.floor((half * 2) / gap);
    for (let i = 0; i < m * m && o.length < q.trees * 4; i++) {
      const x = ((i % m) + 0.1 + 0.8 * r()) * gap - half, zz = (Math.floor(i / m) + 0.1 + 0.8 * r()) * gap - half, luck = r(), a = Math.floor((x + half) / 8), b = Math.floor((zz + half) / 8); if (full[b * N + a]) continue;
      const w = inside(W, x, zz); if (luck > (w ? 0.93 : lat > 69.8 ? 0 : inside(H, x, zz) ? 0.22 : W.length ? 0.012 : 0) || inside(S, x, zz)) continue; o.push(x, zz, (w ? 8 : 6) + 9 * r() ** 1.3, Math.floor(r() * 3) + r() * 0.99);
    }
    for (let i = o.length / 4 - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); for (let k = 0; k < 4; k++) { const e = o[i * 4 + k]; o[i * 4 + k] = o[j * 4 + k]; o[j * 4 + k] = e; } } // in any order: far away only a part of them is drawn
    out.trees = new Float32Array(o);
  }
  return out;
}

// ---------------------------------------------------------------- snow
const bitmap = async (z: number, x: number, y: number, signal?: AbortSignal): Promise<ImageBitmap> => { const r = await fetch(pictureAt(z, x, y), { signal }); if (!r.ok) throw Error('' + r.status); return createImageBitmap(await r.blob()); };
/** The surroundings of a picture, from three zoom steps further out: how bright the land is around every place. One of them serves 64 pictures. */
const wides = new Map<string, Promise<Float32Array | null>>();
const lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c * c * (c * 0.3 + 0.7); }
const lum = (d: Uint8ClampedArray, i: number): number => lin[d[i]] * 0.25 + lin[d[i + 1]] * 0.65 + lin[d[i + 2]] * 0.1;
function wide(z: number, x: number, y: number): Promise<Float32Array | null> {
  const k = `${z}/${x}/${y}`; let p = wides.get(k); if (p) return p;
  p = bitmap(z, x, y).then((b) => {
    const N = 64, c = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high'; c.drawImage(b, 0, 0, N, N); b.close(); const d = c.getImageData(0, 0, N, N).data, a = new Float32Array(N * N); for (let i = 0; i < N * N; i++) a[i] = lum(d, i * 4);
    let s = a; for (let pass = 0; pass < 2; pass++) { const o = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let sum = 0, n = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const e = i + u, g = j + v; if (e < 0 || g < 0 || e >= N || g >= N) continue; sum += s[g * N + e]; n++; } o[j * N + i] = sum / n; } s = o; }
    return s;
  }).catch(() => null);
  wides.set(k, p); if (wides.size > 40) wides.delete(wides.keys().next().value!); void p.then((v) => { if (!v) wides.delete(k); }); return p;
}
const hash = (x: number, y: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const out8 = new Uint8ClampedArray(1025); for (let i = 0; i < 1025; i++) { const c = i / 1024; out8[i] = 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); }
/** Up to zoom 11 the pictures come from another series than from 12 on, a darker one: the same moor would be a dark forest in the distance and white close by, with a straight edge between them.
 *  How much darker it is, by latitude, measured at 50 places along the road. */
const DARKER = 11, DIM = [50, 1.15, 54, 1.25, 57, 1.7, 62, 1.7, 65.5, 1.35, 66.7, 1.45, 67.4, 1.33, 68.4, 1.14, 68.8, 1.18, 69.2, 1.6, 69.5, 2.2, 69.8, 2.3, 70.05, 1.6, 70.5, 1.35, 71.2, 1.3];
/** y: where on the map, 0 to 1 from north to south */
function dim(y: number): number {
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI; let i = 0; while (i < DIM.length - 4 && lat > DIM[i + 2]) i += 2;
  const t = Math.max(0, Math.min(1, (lat - DIM[i]) / (DIM[i + 2] - DIM[i]))); return DIM[i + 1] + (DIM[i + 3] - DIM[i + 1]) * t;
}
/** Forest stays dark and carries snow on its crowns, open land turns white but keeps its furrows, paths and shadows. */
async function snow(q: AskSnow, signal: AbortSignal): Promise<ImageBitmap> {
  const up = Math.min(3, q.z), k = 2 ** up, [b, w] = await Promise.all([bitmap(q.z, q.x, q.y, signal), wide(q.z - up, Math.floor(q.x / k), Math.floor(q.y / k))]), N = b.width, cv = new OffscreenCanvas(N, N), c = cv.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(b, 0, 0); b.close(); const im = c.getImageData(0, 0, N, N), d = im.data, ox = ((q.x % k) / k) * 64, oy = ((q.y % k) / k) * 64, step = 64 / k / N, near = smooth(13, 16, q.z), y0 = q.y / 2 ** q.z, e0 = dim(y0), e1 = dim(y0 + 1 / 2 ** q.z);
  for (let j = 0; j < N; j++) for (let i = 0, more = e0 + ((e1 - e0) * (j + 0.5)) / N, own = q.z > DARKER ? 1 : more, far = q.z - up > DARKER ? 1 : more; i < N; i++) {
    const o = (j * N + i) * 4, L = lum(d, o) * own, r = lin[d[o]] * own, g = lin[d[o + 1]] * own, bl = lin[d[o + 2]] * own; let m = 0.09;
    if (w) { const fx = Math.max(0, Math.min(62.99, ox + (i + 0.5) * step - 0.5)), fy = Math.max(0, Math.min(62.99, oy + (j + 0.5) * step - 0.5)), a = Math.floor(fx), e = Math.floor(fy), u = fx - a, v = fy - e, p = e * 64 + a; m = (w[p] * (1 - u) + w[p + 1] * u) * (1 - v) + (w[p + 64] * (1 - u) + w[p + 65] * u) * v; m *= far; }
    const rel = L / (m + 0.008), grain = hash(q.x * 256 + i, q.y * 256 + j) - 0.5;
    // green or dark: crowns of trees and their shadows
    const green = smooth(0.0, 0.012, g - Math.max(r, bl) + 0.004), dark = 1 - smooth(0.030, 0.085, L), tree = Math.max(dark * (0.45 + 0.55 * green), smooth(0.9, 0.55, rel) * dark), top = smooth(0.7, 1.6, rel);
    const lit = 0.60 + 0.34 * Math.min(1.25, rel) + 0.03 * grain, s = Math.min(1, lit); let R = 0.80 * s, G = 0.86 * s, B = 0.93 * s;
    const f = (0.055 + 0.16 * top + 0.05 * grain * (0.4 + near)) * (0.6 + 0.4 * Math.min(1.4, rel)); R += (f * 0.80 - R) * tree; G += (f * 1.0 - G) * tree; B += (f * 1.12 - B) * tree;
    // red roofs and brick keep a little of their colour, bare earth lies under the snow
    const hue = smooth(1.5, 2.6, (r + 0.004) / (g + 0.004)) * 0.6 * (1 - tree) * near; R += (r * 1.7 - R) * hue * 0.5; G += (g * 1.7 - G) * hue * 0.5; B += (bl * 1.7 - B) * hue * 0.5;
    d[o] = out8[Math.max(0, Math.min(1024, (R * 1024) | 0))]; d[o + 1] = out8[Math.max(0, Math.min(1024, (G * 1024) | 0))]; d[o + 2] = out8[Math.max(0, Math.min(1024, (B * 1024) | 0))];
  }
  c.putImageData(im, 0, 0); return cv.transferToImageBitmap();
}

self.addEventListener('message', (e: MessageEvent<AskTown | AskSnow | { id: number; kind: 'stop' }>) => {
  const q = e.data; if (q.kind === 'stop') { stop.get(q.id)?.abort(); return; }
  const a = new AbortController(); stop.set(q.id, a);
  const run = q.kind === 'town' ? town(q, a.signal).then((t) => post({ id: q.id, ok: t }, [...t.parts.flatMap((p) => [p.v, p.ix.buffer, p.at.buffer]), t.lamps.buffer, t.trees.buffer])) : snow(q, a.signal).then((b) => post({ id: q.id, ok: b }, [b]));
  run.catch((x) => post({ id: q.id, no: '' + x })).finally(() => stop.delete(q.id));
});
