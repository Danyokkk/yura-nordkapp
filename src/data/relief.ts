// The real height of the ground, from the open height tiles the map uses for its hills (Mapterhorn). One point covers one or two metres here.
import type { Frame } from '../core/frame.ts';

export const DEM = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp', DEM_PX = 512;

let cv: HTMLCanvasElement | OffscreenCanvas | null = null, honest: boolean | null = null;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export function board(w: number, h: number): Ctx {
  const make = (): HTMLCanvasElement | OffscreenCanvas => (typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h));
  return make().getContext('2d', { willReadFrequently: true }) as Ctx;
}
/** Some private browsers change the points of a picture a little when a page reads them. In a height tile that would be mountains. */
export function trusted(): boolean {
  if (honest != null) return honest;
  const c = board(16, 16), d = c.createImageData(16, 16); for (let i = 0; i < 256; i++) d.data.set([(i * 7) & 255, (i * 13) & 255, (i * 29) & 255, 255], i * 4);
  c.putImageData(d, 0, 0); const b = c.getImageData(0, 0, 16, 16).data; return (honest = d.data.every((v, i) => v === b[i]));
}
/** The points of a picture as they are in the file. */
export async function points(img: ImageBitmap): Promise<Uint8ClampedArray> {
  const w = img.width, h = img.height;
  if (!trusted()) {
    const f = new VideoFrame(img, { timestamp: 0 }), out = new Uint8ClampedArray(w * h * 4), kind = f.format ?? ''; if (!/^(RGB|BGR)[AX]$/.test(kind)) { f.close(); throw Error('no honest pixels'); }
    await f.copyTo(out, { layout: [{ offset: 0, stride: w * 4 }] }); f.close();
    if (kind[0] === 'B') for (let i = 0; i < out.length; i += 4) { const t = out[i]; out[i] = out[i + 2]; out[i + 2] = t; }
    return out;
  }
  if (!cv || cv.width < w || cv.height < h) cv = board(w, h).canvas;
  const c = cv.getContext('2d', { willReadFrequently: true }) as Ctx; c.clearRect(0, 0, w, h); c.drawImage(img, 0, 0); return c.getImageData(0, 0, w, h).data;
}
/** A picture from the net, decoded beside the page. Three tries: on the road the line breaks. */
export async function bitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap | null> {
  for (let n = 1; ; n++) try {
    const r = await fetch(url, { signal: signal ?? AbortSignal.timeout(15e3) }); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw Error('' + r.status);
    return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch (e) { if (n > 2 || signal?.aborted) throw e; await new Promise((f) => setTimeout(f, n * 900)); }
}

const id = (z: number, x: number, y: number): number => (z * 1048576 + x) * 1048576 + y;
export class Relief {
  private f: Frame; private had = new Map<number, Promise<boolean>>(); private grid = new Map<number, Float32Array>();
  // the tile asked last, one per zoom: neighbours in the scene are neighbours in the tile
  private lastK = new Float64Array(20).fill(-1); private lastG: (Float32Array | undefined)[] = [];
  /** something new has come */
  version = 0;
  constructor(f: Frame) { this.f = f; }
  private load(z: number, x: number, y: number): Promise<boolean> {
    const k = id(z, x, y); let p = this.had.get(k);
    if (!p) this.had.set(k, (p = bitmap(DEM.replace('{z}/{x}/{y}', `${z}/${x}/${y}`)).then(async (b) => {
      if (!b) return false;
      const d = await points(b), n = DEM_PX * DEM_PX, g = new Float32Array(n); b.close();
      for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = d[j] * 256 + d[j + 1] + d[j + 2] / 256 - 32768;
      this.grid.set(k, g); this.lastK.fill(-1); this.version++; return true;
    })));
    p.catch(() => this.had.delete(k)); return p;
  }
  /** Asks for the heights around a place. True when all of them exist. */
  async need(zoom: number, x: number, z: number, r: number): Promise<boolean> { return (await Promise.all(this.f.tiles(zoom, x, z, r).map((t) => this.load(t.z, t.x, t.y)))).every(Boolean); }
  /** Drops the fine tiles that lie far behind. */
  forget(x: number, z: number, far: number): void {
    for (const k of [...this.grid.keys()]) { const y = k % 1048576, tx = Math.floor(k / 1048576) % 1048576, tz = Math.floor(k / 1048576 / 1048576); if (tz < 13) continue; const b = this.f.box(tz, tx, y); if (Math.abs((b.w + b.e) / 2 - x) > far || Math.abs((b.n + b.s) / 2 - z) > far) { this.grid.delete(k); this.had.delete(k); } }
    this.lastK.fill(-1);
  }
  /** Height above the sea, metres; from tiles of this zoom or the finest coarser ones that are here. */
  at(x: number, z: number, zoom: number): number {
    const mx = this.f.mx(x), my = this.f.my(z);
    for (let q = zoom; q > 3; q--) {
      const n = 2 ** q, fx = mx * n, fy = my * n, tx = Math.floor(fx), ty = Math.floor(fy), k = id(q, tx, ty); let g = this.lastG[q];
      if (this.lastK[q] !== k) { this.lastK[q] = k; g = this.lastG[q] = this.grid.get(k); }
      if (!g) continue;
      const N = DEM_PX, u = Math.max(0, Math.min(N - 1.001, (fx - tx) * N - 0.5)), v = Math.max(0, Math.min(N - 1.001, (fy - ty) * N - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * N + i;
      return (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + N] * (1 - a) + g[o + N + 1] * a) * b;
    }
    return 0;
  }
}
