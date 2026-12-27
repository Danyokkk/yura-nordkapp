// What the real ground looks like from above: satellite pictures, and a second set of pictures drawn from the map that say where water, forest and roads are.
// Four squares around him, each four times as wide as the one before, are kept on the graphics card as layers of one picture.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Texture, UnsignedByteType, Vector3, WebGLArrayRenderTarget } from 'three';
import type { VectorTile } from '@mapbox/vector-tile';
import { bitmap, board, points, trusted } from '../../data/relief.ts';
import type { Get } from '../../data/around.ts';
import type { Frame } from '../../core/frame.ts';
import { gl, lite, onBack } from '../gl.ts';
import { task } from '../prepare.ts';

export const PICTURE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const LEVELS = 4;
/** zoom of the pictures and of the map sheets in every square */
const ZOOM = [17, 15, 13, 11], SHEET = [14, 14, 12, 10];
/** so many picture tiles fit across one square */
const ACROSS = lite ? 2 : 4, PX = 256 * ACROSS;

/** points of a drawn sheet along its side */
export const MASK_PX = lite ? 512 : 1024;
export interface Mask { tex: Texture; /** red: water (half: lakes and rivers, full: the sea), green: forest, blue: roads and houses */ px: Uint8ClampedArray; n: number }
const WIDTH: Record<string, number> = { motorway: 11, trunk: 9, primary: 8, secondary: 7, tertiary: 6.5, minor: 5.5, service: 4, track: 2.6, path: 0, rail: 3 };
/** one drawing board per size: what is drawn is read at once and only the points are kept */
const boards = new Map<number, ReturnType<typeof board>>();
/** Draws water, forest and roads of a map tile into the three colours of a picture; metres: how wide the tile is. */
export function mask(t: VectorTile, metres: number, size = MASK_PX): Mask {
  const own = !trusted(), c = (own ? null : boards.get(size)) ?? board(size, size), k = size / 4096; if (!own) boards.set(size, c); c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.fillRect(0, 0, size, size); c.globalCompositeOperation = 'lighten'; c.lineCap = 'round'; c.lineJoin = 'round';
  const each = (name: string, f: (p: Record<string, string | number | boolean>, path: () => void, type: number) => void): void => {
    const L = t.layers[name]; for (let i = 0; i < (L?.length ?? 0); i++) { const v = L.feature(i), s = (size / (v.extent || 4096)); f(v.properties, () => { c.beginPath(); for (const r of v.loadGeometry()) { r.forEach((p, j) => (j ? c.lineTo(p.x * s, p.y * s) : c.moveTo(p.x * s, p.y * s))); if (v.type === 3) c.closePath(); } }, v.type); }
  };
  const m = 4096 / metres * k; // points of the picture per metre
  each('landcover', (p, path, type) => { if (type !== 3) return; const g = p.class === 'wood' ? 255 : p.subclass === 'scrub' || p.subclass === 'heath' ? 60 : p.class === 'wetland' ? 45 : 0; if (g) { path(); c.fillStyle = `rgb(0,${g},0)`; c.fill('evenodd'); } });
  each('landuse', (p, path, type) => { if (type === 3 && p.class === 'residential') { path(); c.fillStyle = 'rgb(0,34,0)'; c.fill('evenodd'); } }); // gardens
  each('water', (p, path, type) => { if (type !== 3 || p.brunnel === 'tunnel') return; path(); c.fillStyle = p.class === 'ocean' ? '#f00' : 'rgb(140,0,0)'; c.fill('evenodd'); });
  each('waterway', (p, path) => { const w = p.class === 'river' ? 9 : p.class === 'canal' ? 6 : 1.6; if (p.brunnel === 'tunnel' || w * m < 0.5) return; path(); c.strokeStyle = 'rgb(140,0,0)'; c.lineWidth = w * m; c.stroke(); });
  each('transportation', (p, path, type) => {
    if (p.brunnel === 'tunnel') return; if (type === 3) { path(); c.fillStyle = '#00f'; c.fill(); return; }
    const w = WIDTH[('' + p.class).replace('_construction', '')] ?? 0; if (!w) return; path(); c.strokeStyle = p.class === 'track' ? 'rgb(0,0,120)' : '#00f'; c.lineWidth = Math.max(w * m, 0.8); c.stroke();
  });
  each('building', (_, path, type) => { if (type !== 3) return; path(); c.fillStyle = 'rgb(0,0,90)'; c.fill(); });
  const px = c.getImageData(0, 0, size, size).data, tex = own ? new Texture(c.canvas as HTMLCanvasElement) : new DataTexture(px, size, size); tex.flipY = false; tex.minFilter = tex.magFilter = LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  return { tex, px, n: size };
}

interface Tile { z: number; x: number; y: number; tex: Texture | null; wait: Promise<void> | null; px: Uint8ClampedArray | null }
export class Cover {
  rt: WebGLArrayRenderTarget;
  u: { uCov: { value: Texture }; uLev: { value: Vector3[] } };
  /** something new to see */
  version = 0;
  private f: Frame; private get: Get; private pics = new Map<string, Tile>(); private masks = new Map<string, { m: Mask | null; wait: Promise<void> | null; z: number; x: number; y: number }>();
  private at: { cx: number; cy: number; stale: number }[] = Array.from({ length: LEVELS }, () => ({ cx: NaN, cy: NaN, stale: 0 }));
  private s = new Scene(); private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1); private pool: Mesh[] = []; private gone = false; private off: () => void;
  constructor(f: Frame, get: Get) {
    this.f = f; this.get = get;
    this.rt = new WebGLArrayRenderTarget(PX, PX, LEVELS * 2, { type: UnsignedByteType, format: RGBAFormat, depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, anisotropy: lite ? 2 : 8 });
    this.u = { uCov: { value: this.rt.texture }, uLev: { value: Array.from({ length: LEVELS }, () => new Vector3(1e9, 1e9, 1)) } };
    this.off = onBack(() => { for (const a of this.at) a.stale = 3; });
  }
  dispose(): void { this.gone = true; this.off(); this.rt.dispose(); for (const t of this.pics.values()) { (t.tex?.image as ImageBitmap | undefined)?.close?.(); t.tex?.dispose(); } for (const m of this.masks.values()) m.m?.tex.dispose(); this.pics.clear(); this.masks.clear(); for (const q of this.pool) (q.material as ShaderMaterial).dispose(); }

  /** Asks for everything around a place. The nearest squares come first; the promise is the first two. */
  async need(x: number, z: number): Promise<void> {
    const f = this.f, first: Promise<void>[] = [];
    for (let i = 0; i < LEVELS; i++) {
      const n = 2 ** ZOOM[i], step = 32, mx = f.mx(x) * n * 256, my = f.my(z) * n * 256, a = this.at[i], far = PX / 8;
      if (Number.isNaN(a.cx) || Math.abs(mx - a.cx) > far || Math.abs(my - a.cy) > far) { a.cx = Math.round(mx / step) * step; a.cy = Math.round(my / step) * step; a.stale = 3; }
      const h = PX / 2, jobs: Promise<void>[] = [];
      for (let ty = Math.floor((a.cy - h) / 256); ty <= Math.floor((a.cy + h - 1) / 256); ty++) for (let tx = Math.floor((a.cx - h) / 256); tx <= Math.floor((a.cx + h - 1) / 256); tx++) jobs.push(this.picture(ZOOM[i], tx, ty, i));
      const b = this.span(i); for (const t of f.tiles(SHEET[i], (b.w + b.e) / 2, (b.n + b.s) / 2, (b.w - b.e) / 2 - 1)) jobs.push(this.sheet(t.z, t.x, t.y, i));
      const all = Promise.allSettled(jobs).then(() => {}); if (i < 2) first.push(all);
      if (i === 1) await Promise.race([all, new Promise((r) => setTimeout(r, 900))]); // the horizon waits until the ground at his feet is here
      if (this.gone) return;
    }
    this.forget(); await Promise.all(first);
  }
  /** the metres one square covers */
  span(i: number): { w: number; e: number; n: number; s: number } { const f = this.f, q = 2 ** ZOOM[i] * 256, a = this.at[i], h = PX / 2; return { w: f.x((a.cx - h) / q), e: f.x((a.cx + h) / q), n: f.z((a.cy - h) / q), s: f.z((a.cy + h) / q) }; }
  private picture(z: number, x: number, y: number, level: number): Promise<void> {
    const k = `${z}/${x}/${y}`; let t = this.pics.get(k); if (t?.wait) return t.wait;
    t = { z, x, y, tex: null, wait: null, px: null }; this.pics.set(k, t); const me = t;
    return (t.wait = bitmap(PICTURE.replace('{z}', '' + z).replace('{y}', '' + y).replace('{x}', '' + x)).then(async (b) => {
      if (!b || this.gone) return;
      if (level < 2) me.px = await points(b).catch(() => null);
      const tex = new Texture(b); tex.flipY = false; tex.minFilter = tex.magFilter = LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; me.tex = tex; this.at[level].stale |= 1;
    }).catch(() => { this.pics.delete(k); }));
  }
  private sheet(z: number, x: number, y: number, level: number): Promise<void> {
    const k = `${z}/${x}/${y}`, was = this.masks.get(k); if (was) { if (was.wait) return was.wait; }
    const me: { m: Mask | null; wait: Promise<void> | null; z: number; x: number; y: number } = { m: null, wait: null, z, x, y }; this.masks.set(k, me);
    return (me.wait = this.get(z, x, y).then(async (a) => { await task(); if (this.gone) return; me.m = mask(a.t, this.f.k / 2 ** z, z === 14 ? MASK_PX : 512); for (let i = 0; i < LEVELS; i++) if (SHEET[i] === z) this.at[i].stale |= 2; void level; this.version++; }).catch(() => { this.masks.delete(k); }));
  }
  private forget(): void {
    for (const [k, t] of this.pics) { const i = ZOOM.indexOf(t.z), a = this.at[i], far = PX * 0.5 + 600; if (Math.abs(t.x * 256 + 128 - a.cx) > far || Math.abs(t.y * 256 + 128 - a.cy) > far) { (t.tex?.image as ImageBitmap | undefined)?.close?.(); t.tex?.dispose(); this.pics.delete(k); } }
    for (const [k, t] of this.masks) { const i = SHEET.lastIndexOf(t.z), b = this.span(i), c = this.f.box(t.z, t.x, t.y), far = (b.w - b.e) * 0.6 + (c.w - c.e); if (Math.abs((c.w + c.e - b.w - b.e) / 2) > far || Math.abs((c.n + c.s - b.n - b.s) / 2) > far) { t.m?.tex.dispose(); this.masks.delete(k); } }
  }

  private quad(i: number, tex: Texture, x0: number, x1: number, y0: number, y1: number): void {
    let q = this.pool[i];
    if (!q) {
      q = this.pool[i] = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, r: { value: [0, 0, 0, 0] } },
        vertexShader: 'uniform vec4 r; varying vec2 v; void main() { vec2 q = position.xy + .5; v = vec2(q.x, 1. - q.y); gl_Position = vec4(mix(r.xy, r.zw, q), 0., 1.); }',
        fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }' }));
      q.frustumCulled = false; this.s.add(q);
    }
    q.visible = true; const u = (q.material as ShaderMaterial).uniforms; u.t.value = tex; u.r.value = [x0, y0, x1, y1];
  }
  /** Draws what has come into the layers; at most one square per call, so that no picture of the scene has to wait. True while there is more. */
  draw(): boolean {
    const i = this.at.findIndex((a) => a.stale && !Number.isNaN(a.cx)); if (i < 0) return false;
    const a = this.at[i], r = gl(), was = r.getRenderTarget(), f = this.f, h = PX / 2, what = a.stale; a.stale = 0;
    // the picture may only move together with what is drawn on it
    const pass = (layer: number, last: boolean, fill: () => number): void => {
      const n = fill(); for (let k = n; k < this.pool.length; k++) this.pool[k].visible = false;
      this.rt.texture.generateMipmaps = last; r.setRenderTarget(this.rt, layer); r.clear(); r.render(this.s, this.cam);
    };
    if (what & 1) pass(i, !(what & 2), () => { let n = 0; for (const t of this.pics.values()) if (t.z === ZOOM[i] && t.tex) { const x = (t.x * 256 - a.cx) / h, y = (a.cy - t.y * 256) / h, w = 256 / h; if (x < 1 && x + w > -1 && y > -1 && y - w < 1) this.quad(n++, t.tex, x, x + w, y - w, y); } return n; });
    if (what & 2) pass(i + LEVELS, true, () => {
      let n = 0; const q = 2 ** ZOOM[i] * 256;
      for (const t of this.masks.values()) if (t.z === SHEET[i] && t.m) { const s = q / 2 ** t.z, x = (t.x * s - a.cx) / h, y = (a.cy - t.y * s) / h, w = s / h; if (x < 1 && x + w > -1 && y > -1 && y - w < 1) this.quad(n++, t.m.tex, x, x + w, y - w, y); }
      return n;
    });
    r.setRenderTarget(was);
    const b = this.span(i); this.u.uLev.value[i].set((b.w + b.e) / 2, (b.n + b.s) / 2, 1 / (b.w - b.e)); void f;
    return this.at.some((q) => q.stale > 0);
  }

  // the same pictures for the questions of the page: where do trees stand
  private lastM: { k: string; m: Mask | null } = { k: '', m: null }; private lastP: { k: string; p: Uint8ClampedArray | null } = { k: '', p: null };
  /** Water, forest and roads at a place, 0..255 each, from the finest sheet that is here; null: nothing known. */
  what(x: number, z: number, out: [number, number, number], finest = 14): boolean {
    const mx = this.f.mx(x), my = this.f.my(z);
    for (const q of [14, 12, 10]) {
      if (q > finest) continue; const n = 2 ** q, fx = mx * n, fy = my * n, tx = Math.floor(fx), ty = Math.floor(fy), k = `${q}/${tx}/${ty}`;
      const m = this.lastM.k === k ? this.lastM.m : (this.masks.get(k)?.m ?? null); if (!m) continue; this.lastM = { k, m };
      const i = (Math.min(m.n - 1, Math.floor((fy - ty) * m.n)) * m.n + Math.min(m.n - 1, Math.floor((fx - tx) * m.n))) * 4; out[0] = m.px[i]; out[1] = m.px[i + 1]; out[2] = m.px[i + 2]; return true;
    }
    return false;
  }
  /** Colour of the satellite picture at a place, 0..255; false: no picture here yet. */
  colour(x: number, z: number, out: [number, number, number]): boolean {
    const mx = this.f.mx(x), my = this.f.my(z);
    for (const q of [ZOOM[0], ZOOM[1]]) {
      const n = 2 ** q, fx = mx * n, fy = my * n, tx = Math.floor(fx), ty = Math.floor(fy), k = `${q}/${tx}/${ty}`, p = this.lastP.k === k ? this.lastP.p : (this.pics.get(k)?.px ?? null); if (!p) continue; this.lastP = { k, p };
      const i = (Math.floor((fy - ty) * 256) * 256 + Math.floor((fx - tx) * 256)) * 4; out[0] = p[i]; out[1] = p[i + 1]; out[2] = p[i + 2]; return true;
    }
    return false;
  }
}
