// Close to the ground the map shows what really stands there: every house with its roof and windows, street lamps, trees.
// It is one layer inside the map's own picture, so hills hide what is behind them.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import { sizeOf } from './cape.ts';
import { Frame } from '../core/frame.ts';
import { FRONT, ROOF } from '../three/real/front.ts';
import { askTown } from './ground.ts';
import { DONE, YOUNG, patience } from './programs.ts';

/** bytes of one corner of a house, see ground.worker.ts */
const STEP = 24;
/** from here on the houses stand there; the plain boxes of the map serve above */
export const NEAR = 14.2;

/** light of the place, in linear colours */
export interface TownLight {
  /** light from the whole sky and straight from the sun or the moon, and where that comes from (east, up, north) */
  sky: [number, number, number]; key: [number, number, number]; dir: [number, number, number];
  /** the far land melts into this */
  fog: [number, number, number];
  /** how dark it is, 0..1; how many people are still awake */
  dark: number; awake: number;
  /** metres of snow on the roofs */
  snow: number;
}

const HOUSE_V = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_pos; layout(location=1) in vec4 a_nor; layout(location=2) in vec2 a_uv; layout(location=3) in vec4 a_col; layout(location=4) in vec2 a_wall; layout(location=5) in float a_base;
uniform mat4 u_m; uniform float u_lift, u_grow;
out vec2 v_at; out float v_w; flat out vec3 v_nor, v_col; flat out vec4 v_wall; flat out float v_door;
void main() {
  vec3 p = a_pos.xyz / 32.; if (p.y > 0.) p.y *= u_grow; p.y += a_base * u_lift; gl_Position = u_m * vec4(p, 1.); v_w = gl_Position.w;
  v_at = a_uv / 64.; v_nor = a_nor.xyz / 127.; v_col = a_col.rgb * a_col.rgb; v_door = a_pos.w / 64.; float f = floor(a_wall.y / 4096.); v_wall = vec4(a_wall.x / 64., f + (a_wall.y - f * 4096.) / 10000., a_col.a * 255. / 91., a_nor.w / 20.);
}`;
const LIGHT = `uniform vec3 u_sky, u_key, u_dir, u_fog; uniform float u_dark, u_awake, u_snow, u_far;
vec3 shade(vec3 c, vec3 n) { return c * (u_sky * (.62 + .38 * n.y) + u_key * max(0., dot(n, u_dir))); }
vec4 seen(vec3 c, float w) { c = mix(c, u_fog, smoothstep(.35, 1.1, w / u_far) * .85); c = max(c, 0.); c = c / (1. + max(0., max(c.r, max(c.g, c.b)) - .7) * .55); return vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.); }`;
const HOUSE_F = `#version 300 es
precision highp float;
in vec2 v_at; in float v_w; flat in vec3 v_nor, v_col; flat in vec4 v_wall; flat in float v_door; out vec4 o;
${LIGHT}
float vh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(vh(i), vh(i + vec2(1, 0)), f.x), mix(vh(i + vec2(0, 1)), vh(i + vec2(1, 1)), f.x), f.y); }
#define AWAKE u_awake
${FRONT}${ROOF}
void main() {
  vec3 c = v_col, lit = vec3(0.), nn = normalize(v_nor); float soft = length(fwidth(v_at)), n = mix(vn(v_at * 1.7 + v_wall.z * 91.) * .6 + vn(v_at * 5.3) * .4, .5, smoothstep(.2, .8, soft)), g = 0., foot = 1.;
  if (v_wall.w > 1.5 && v_wall.w < 2.5) { c *= .85 + .3 * n; if (nn.y > .8) c = mix(c, vec3(.83, .87, .92), smoothstep(.02, .09, u_snow)); }
  else if (v_wall.w > .5 && v_wall.w < 1.5) { if (nn.y > .98) c = mix(c * (.8 + .4 * n), vec3(.83, .87, .92) * (.86 + .12 * n + .16 * vn(v_at * .13 + v_wall.z * 53.)), smoothstep(.02, .09, u_snow) * .95); else c = roof(v_at, v_wall.z, soft, n, nn.y, u_snow, c); }
  else { g = front(v_at, v_wall, v_door, soft, n, u_dark, 0., clamp(u_snow * 5., 0., 1.), c, lit); foot = mix(.62, 1., smoothstep(0., 3.2, v_at.y)); }
  vec3 s = shade(c, nn) * foot + lit * 1.7 + g * u_sky * .30;
  if (v_wall.w < .5 || v_wall.w > 2.5) s += c * vec3(1., .72, .44) * .20 * u_dark * exp(-max(0., v_at.y) * .28); // light from the street
  o = seen(s, v_w);
}`;
const GLOW_V = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_at; uniform mat4 u_m; uniform float u_lift, u_size, u_high, u_px, u_near; out vec2 v_q; out float v_k;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; v_q = q; vec3 p = vec3(a_at.x, a_at.z * u_lift + u_high, a_at.y);
  if (u_px > 0.) { gl_Position = u_m * vec4(p, 1.); v_k = gl_Position.w; gl_PointSize = clamp(u_px / gl_Position.w, 3., 60.); return; }
  p.xz += q * u_size; gl_Position = u_m * vec4(p, 1.); v_k = gl_Position.w; gl_Position.z -= u_near / max(1., gl_Position.w); // a little nearer than the ground it lies on
}`;
const GLOW_F = `#version 300 es
precision highp float;
in vec2 v_q; in float v_k; out vec4 o; uniform float u_dark, u_far, u_px;
void main() {
  float a; vec3 c; if (u_px > 0.) { float r = length(gl_PointCoord - .5) * 2.; a = (1. - smoothstep(.10, .42, r)) * 1.2 + .34 * exp(-r * r * 5.) * (1. - smoothstep(.7, 1., r)); c = vec3(1., .84, .60); }
  else { float r = dot(v_q, v_q); a = max(0., exp(-r * 3.4) - .034) * .50; c = vec3(1., .73, .42); }
  o = vec4(c * a * u_dark * (1. - smoothstep(.45, 1.25, v_k / u_far)), 0.);
}`;
const TREE_V = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_v; layout(location=1) in vec4 a_t; layout(location=2) in float a_base;
uniform mat4 u_m; uniform float u_lift, u_grow, u_t; out vec3 v_n; out float v_w, v_up, v_s; out vec2 v_p;
void main() {
  float kind = floor(a_t.w), luck = fract(a_t.w), a = luck * 43., c = cos(a), s = sin(a), h = a_t.z * u_grow, w = h * mix(.17, .24, fract(luck * 7.)); vec3 v = a_v.xyz; if (kind > 1.5) { w *= .9; if (a_v.w > -.5) v.y = .32 + v.y * .68; else v.y = a_v.y < 0. ? a_v.y : .5; } // a pine has a bare trunk
  v.xz = mat2(c, -s, s, c) * v.xz; vec3 n = normalize(vec3(v.x, .35, v.z)); vec3 p = vec3(a_t.x + v.x * w + sin(u_t + a * 9.) * v.y * v.y * .05, v.y * h, a_t.y + v.z * w); p.y += a_base * u_lift; gl_Position = u_m * vec4(p, 1.); v_w = gl_Position.w; v_n = n; v_up = a_v.y; v_s = a_v.w; v_p = vec2(a * 3. + atan(v.x, v.z) * 2.2, a_v.y * 9.);
}`;
const TREE_F = `#version 300 es
precision highp float;
in vec3 v_n; in float v_w, v_up, v_s; in vec2 v_p; out vec4 o;
${LIGHT}
float vh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(vh(i), vh(i + vec2(1, 0)), f.x), mix(vh(i + vec2(0, 1)), vh(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float n = vn(v_p * 2.3) * .6 + vn(v_p * 6.1) * .4, load = smoothstep(.02, .25, u_snow); vec3 c = mix(vec3(.016, .034, .022), vec3(.050, .080, .044), n) * mix(.30, 1.25, smoothstep(-.1, .35, v_s) * (1. - smoothstep(.55, 1.05, v_s))); if (v_s < -.5) c = vec3(.06, .045, .035);
  float lies = smoothstep(.04, .20, v_s) * (1. - smoothstep(.34, .72, v_s)) * smoothstep(.34, .62, n + .16 * v_up); c = mix(c, vec3(.74, .80, .88), load * lies * .92); // snow on the branches, dark below the next ones
  o = seen(shade(c, normalize(v_n)) * mix(.55, 1., smoothstep(0., .5, v_up)), v_w);
}`;

interface Prog { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
interface Piece { vao: WebGLVertexArrayObject; base: WebGLBuffer; n: number; at: Float32Array; corners: number }
interface Spots { vao: WebGLVertexArrayObject; base: WebGLBuffer; n: number; at: Float32Array; /** numbers per place */ step: number }
interface Block { x: number; y: number; f: Frame; cx: number; cy: number; ctl: AbortController; here: boolean; born: number; houses: Piece[]; lamps: Spots | null; trees: Spots | null; buffers: WebGLBuffer[]; /** heights of the ground were taken when the hills had this many tiles */ level: number }

/** A spruce of several skirts with ragged rims: x, y, z and the place in its skirt, 0 at the rim and 1 at the trunk. */
function spruce(sides: number, tiers: number): Float32Array {
  const o: number[] = []; for (let t = 0; t < tiers; t++) {
    const k = t / tiers, y0 = 0.05 + k * 0.80, y1 = Math.min(1, y0 + 1.15 / tiers + 0.06), r = (1 - k) ** 0.85, n = sides * 2, at = (i: number): [number, number, number] => { const a = ((i + t * 0.6) / n) * 6.2832, w = i % 2 ? 0.80 : 1; return [Math.sin(a) * r * w, y0 + (i % 2 ? 0.035 : 0) * (1 - k * 0.6), Math.cos(a) * r * w]; };
    for (let i = 0; i < n; i++) o.push(...at(i), 0, ...at(i + 1), 0, 0, y1, 0, 1);
  }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 6.2832, b = ((i + 1) / 3) * 6.2832; o.push(Math.sin(a) * 0.09, -0.12, Math.cos(a) * 0.09, -1, Math.sin(b) * 0.09, -0.12, Math.cos(b) * 0.09, -1, 0, 0.3, 0, -1); }
  return new Float32Array(o);
}

export class TownLayer implements CustomLayerInterface {
  id = 'houses'; type = 'custom' as const; renderingMode = '3d' as const;
  light: TownLight = { sky: [0.4, 0.45, 0.5], key: [0.3, 0.3, 0.3], dir: [0, 0.7, 0.7], fog: [0.6, 0.65, 0.7], dark: 0, awake: 1, snow: 0.4 };
  /** hidden for the street map */
  on = true;
  /** a slow graphics card gets fewer trees */
  share = 1;
  /** the houses around the middle of the picture stand (or do not any more) */
  onReady: (v: boolean) => void = () => {};
  private map!: MlMap; private gl!: WebGL2RenderingContext; private small: boolean; private tiles: () => string | null; private blocks = new Map<string, Block>();
  private progs: Record<string, Prog | null> = {}; private making: Record<string, { p: WebGLProgram; at: number } | undefined> = {};
  private tree: { b: WebGLBuffer; n: number } | null = null; private ready = false; private dem = 0; private todo: (() => void)[] = []; private slow = 0;

  constructor(small: boolean, tiles: () => string | null) { this.small = small; this.tiles = tiles; }

  onAdd(map: MlMap, gl: WebGL2RenderingContext): void {
    this.map = map; this.gl = gl; this.progs = {}; this.making = {}; this.blocks.clear(); this.todo = []; this.tree = null; this.say(false); // may be added again after the graphics card was lost
    if (!this.wired) { this.wired = true; const look = (): void => { clearTimeout(this.slow); this.slow = window.setTimeout(() => this.look(), 120); }; map.on('move', () => { if (this.active) { if (!this.waits) { this.waits = true; setTimeout(() => { this.waits = false; this.look(); }, 260); } } }); map.on('moveend', look); map.on('idle', () => this.settle()); map.on('sourcedata', (e) => { if (e.sourceId === 'dem' && e.tile) { this.dem++; look(); } }); map.on('terrain', () => { this.dem++; look(); }); }
    this.look();
  }
  private wired = false; private waits = false;
  onRemove(_: MlMap, gl: WebGL2RenderingContext): void { for (const b of this.blocks.values()) this.drop(b); this.blocks.clear(); for (const p of Object.values(this.progs)) if (p) gl.deleteProgram(p.p); if (this.tree) gl.deleteBuffer(this.tree.b); this.progs = {}; this.tree = null; }

  private get active(): boolean { return this.on && this.map.getZoom() > NEAR - 0.5; }
  private say(v: boolean): void { if (v !== this.ready) { this.ready = v; this.onReady(v); } }
  /** Which tiles of the map have to stand: the nearest to the middle of the picture first. */
  look(): void {
    const m = this.map; if (!m) return; const url = this.tiles(), z = m.getZoom();
    if (!this.active || !url) { if (this.blocks.size && (z < 12.6 || !this.on)) { for (const b of this.blocks.values()) this.drop(b); this.blocks.clear(); } this.say(false); return; }
    const c = m.getCenter(), n = 2 ** 14, f = new Frame(c.lat, c.lng), r = this.small ? 1100 : 2600, turn = (m.getBearing() * Math.PI) / 180, lean = Math.sin((m.getPitch() * Math.PI) / 180), ahead = r * 0.42 * lean, ax = -Math.sin(turn) * ahead, az = Math.cos(turn) * ahead, side = f.k / n, want: { k: string; x: number; y: number; d: number }[] = [];
    for (const t of f.tiles(14, ax, az, r)) { const b = f.box(14, t.x, t.y), x = (b.w + b.e) / 2, zz = (b.n + b.s) / 2, d = Math.hypot(Math.max(0, Math.abs(x) - side / 2), Math.max(0, Math.abs(zz) - side / 2)); if (Math.hypot(x - ax, zz - az) < r || d < 1) want.push({ k: `${t.x}/${t.y}`, x: t.x, y: t.y, d }); }
    want.sort((a, b) => a.d - b.d); want.length = Math.min(want.length, this.small ? 6 : 26);
    const keep = new Set(want.map((w) => w.k)); for (const [k, b] of this.blocks) if (!keep.has(k) && (!b.here || this.blocks.size > want.length + (this.small ? 3 : 12))) { this.drop(b); this.blocks.delete(k); }
    let busy = [...this.blocks.values()].filter((b) => !b.here).length;
    for (const w of want) { if (busy >= 3) break; if (this.blocks.has(w.k)) continue; busy++; this.bring(w, url); }
    const mine = want.filter((w) => w.d < 60); this.say(mine.length > 0 && mine.every((w) => this.blocks.get(w.k)?.here)); this.settle();
  }
  private bring(w: { k: string; x: number; y: number; d: number }, url: string): void {
    const n = 2 ** 14, lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (w.y + 0.5)) / n))) * 180) / Math.PI, b: Block = { x: w.x, y: w.y, f: new Frame(lat, ((w.x + 0.5) / n - 0.5) * 360), cx: 0, cy: 0, ctl: new AbortController(), here: false, born: 0, houses: [], lamps: null, trees: null, buffers: [], level: -1 }; this.blocks.set(w.k, b);
    askTown(url, w.x, w.y, this.small ? 2600 : 12000, b.ctl.signal).then((t) => {
      if (this.blocks.get(w.k) !== b || this.gl.isContextLost()) return; const gl = this.gl;
      const spots = (at: Float32Array, step: number): Spots | null => (at.length ? { ...this.vao(b), n: at.length / step, at, step } : null);
      b.lamps = spots(t.lamps, 2); b.trees = spots(t.trees, 4);
      for (const p of t.parts) this.todo.push(() => {
        if (b.ctl.signal.aborted) return; const s = this.vao(b), corners = p.v.byteLength / STEP; gl.bindVertexArray(s.vao); const v = this.buffer(b, gl.ARRAY_BUFFER, new Uint8Array(p.v)); gl.bindBuffer(gl.ARRAY_BUFFER, v);
        gl.vertexAttribPointer(0, 4, gl.SHORT, false, STEP, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, false, STEP, 8); gl.vertexAttribPointer(2, 2, gl.SHORT, false, STEP, 12); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STEP, 16); gl.vertexAttribPointer(4, 2, gl.UNSIGNED_SHORT, false, STEP, 20); for (let i = 0; i < 6; i++) gl.enableVertexAttribArray(i);
        gl.bindBuffer(gl.ARRAY_BUFFER, s.base); gl.bufferData(gl.ARRAY_BUFFER, corners * 4, gl.DYNAMIC_DRAW); gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 0, 0); this.buffer(b, gl.ELEMENT_ARRAY_BUFFER, p.ix); gl.bindVertexArray(null);
        b.houses.push({ ...s, n: p.ix.length, at: p.at, corners });
      });
      this.todo.push(() => { if (b.ctl.signal.aborted) return; this.wire(b); b.here = true; b.level = -1; this.look(); }); this.run();
    }).catch((e) => { if (this.blocks.get(w.k) === b) this.blocks.delete(w.k); if ((e as Error).name !== 'AbortError') setTimeout(() => this.look(), 4000); });
  }
  private buffer(b: Block, target: number, d: ArrayBufferView): WebGLBuffer { const gl = this.gl, v = gl.createBuffer()!; gl.bindBuffer(target, v); gl.bufferData(target, d, gl.STATIC_DRAW); b.buffers.push(v); return v; }
  private vao(b: Block): { vao: WebGLVertexArrayObject; base: WebGLBuffer } { const base = this.gl.createBuffer()!; b.buffers.push(base); return { vao: this.gl.createVertexArray()!, base }; }
  /** lamps: place and height in one; trees: the same spruce many times */
  private wire(b: Block): void {
    const gl = this.gl;
    if (b.lamps) { gl.bindVertexArray(b.lamps.vao); gl.bindBuffer(gl.ARRAY_BUFFER, b.lamps.base); gl.bufferData(gl.ARRAY_BUFFER, b.lamps.n * 12, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); }
    if (b.trees) {
      if (!this.tree) { const d = spruce(this.small ? 4 : 6, this.small ? 3 : 4); this.tree = { b: gl.createBuffer()!, n: d.length / 4 }; gl.bindBuffer(gl.ARRAY_BUFFER, this.tree.b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); }
      gl.bindVertexArray(b.trees.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.tree.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      const v = this.buffer(b, gl.ARRAY_BUFFER, b.trees.at); gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.trees.base); gl.bufferData(gl.ARRAY_BUFFER, b.trees.n * 4, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    }
    gl.bindVertexArray(null);
  }
  private drop(b: Block): void { b.ctl.abort(); const gl = this.gl; for (const v of b.buffers) gl.deleteBuffer(v); for (const p of b.houses) gl.deleteVertexArray(p.vao); if (b.lamps) gl.deleteVertexArray(b.lamps.vao); if (b.trees) gl.deleteVertexArray(b.trees.vao); }

  /** Work in small bites between two pictures. */
  private running = false;
  private run(): void {
    if (this.running) return; this.running = true;
    const go = (): void => { const t = performance.now(); while (this.todo.length && performance.now() - t < 5) this.todo.shift()!(); if (this.todo.length) requestAnimationFrame(go); else { this.running = false; this.map.triggerRepaint(); } }; requestAnimationFrame(go);
  }
  /** Puts everything on the ground the map draws. The hills come in more detail step by step, so this is asked again. */
  settle(): void {
    const m = this.map, gl = this.gl; if (!m || !this.active) return; const k = this.lift, flat = !k;
    const list = [...this.blocks.values()].filter((b) => b.here && b.level !== this.dem); if (!list.length) return; const now = this.dem;
    for (const b of list) {
      b.level = now; const up = (x: number, z: number): number => { if (flat) return 0; const [lat, lon] = b.f.back(x, z); return (m.queryTerrainElevation([lon, lat]) ?? 0) / k; }, first = !b.born;
      for (const p of b.houses) this.todo.push(() => { if (b.ctl.signal.aborted) return; const h = p.at.length / 3, d = new Float32Array(p.corners); for (let i = 0; i < h; i++) d.fill(up(p.at[i * 3 + 1], p.at[i * 3 + 2]), p.at[i * 3], i + 1 < h ? p.at[i * 3 + 3] : p.corners); gl.bindBuffer(gl.ARRAY_BUFFER, p.base); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); });
      const l = b.lamps, t = b.trees;
      if (l) this.todo.push(() => { if (b.ctl.signal.aborted) return; const d = new Float32Array(l.n * 3); for (let i = 0; i < l.n; i++) { d[i * 3] = l.at[i * 2]; d[i * 3 + 1] = l.at[i * 2 + 1]; d[i * 3 + 2] = up(l.at[i * 2], l.at[i * 2 + 1]); } gl.bindBuffer(gl.ARRAY_BUFFER, l.base); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); });
      if (t) for (let a = 0; a < t.n; a += 700) this.todo.push(() => { if (b.ctl.signal.aborted) return; const e = Math.min(t.n, a + 700), d = new Float32Array(e - a); for (let i = a; i < e; i++) d[i - a] = up(t.at[i * 4], t.at[i * 4 + 1]); gl.bindBuffer(gl.ARRAY_BUFFER, t.base); gl.bufferSubData(gl.ARRAY_BUFFER, a * 4, d); });
      if (first) this.todo.push(() => { b.born = performance.now(); m.triggerRepaint(); });
    }
    this.run();
  }
  /** how much higher than they are the hills are drawn now; 0: the ground is flat */
  private get lift(): number { return (this.map.terrain as { exaggeration?: number } | null)?.exaggeration ?? 0; }

  /** Gives a program to the graphics card and takes it when it is ready; the page does not wait. */
  private prog(k: string, v: string, f: string): Prog | null {
    const had = this.progs[k]; if (had !== undefined) return had; const gl = this.gl; let m = this.making[k];
    if (!m) { const sh = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); return s; }, p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); this.making[k] = m = { p, at: performance.now() }; }
    if (gl.getExtension('KHR_parallel_shader_compile') && (performance.now() - m.at < YOUNG || !gl.getProgramParameter(m.p, DONE)) && performance.now() - m.at < patience()) { this.map.triggerRepaint(); return null; }
    this.making[k] = undefined; if (!gl.getProgramParameter(m.p, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error(k, gl.getProgramInfoLog(m.p), ...(gl.getAttachedShaders(m.p) ?? []).map((s) => gl.getShaderInfoLog(s))); this.progs[k] = null; return null; }
    const p = m.p, at = new Map<string, WebGLUniformLocation | null>(); return (this.progs[k] = { p, u: (n) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)!; } });
  }

  render(g: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const zoom = this.map.getZoom(); if (!this.on || zoom < NEAR - 0.5 || !this.blocks.size) return;
    const gl = g as WebGL2RenderingContext, home = this.prog('house', HOUSE_V, HOUSE_F), glow = this.prog('glow', GLOW_V, GLOW_F), tree = this.prog('tree', TREE_V, TREE_F); if (!home) return;
    const M = args.defaultProjectionData.mainMatrix as ArrayLike<number>, now = performance.now(), rise = Math.max(0, Math.min(1, (zoom - NEAR + 0.3) / 0.5)), l = this.light, k = this.lift, c = this.map.getCenter(), high = this.map.getCanvas().height, px = (512 * 2 ** zoom) / (new Frame(c.lat, c.lng).k), eye = sizeOf(this.map).H / 2 / Math.tan((this.map.getVerticalFieldOfView() * Math.PI) / 360), /** the camera counts in points of the screen, px of them are a metre in the middle of the picture */ far = (this.small ? 2600 : 5200) * px, list = [...this.blocks.values()].filter((b) => b.born); let more = false;
    if (rise <= 0) return;
    const mats = new Map<Block, Float32Array>(); for (const b of list) { const s = 1 / b.f.k, m = new Float32Array(16); for (let i = 0; i < 4; i++) { m[i] = -M[i] * s; m[4 + i] = M[8 + i] * s; m[8 + i] = -M[4 + i] * s; m[12 + i] = M[i] * b.f.x0 + M[4 + i] * b.f.y0 + M[12 + i]; } mats.set(b, m); }
    const grow = (b: Block): number => { const t = Math.min(1, (now - b.born) / 900); if (t < 1) more = true; return rise * (1 - (1 - t) ** 4); };
    const use = (p: Prog): void => { gl.useProgram(p.p); gl.uniform3fv(p.u('u_sky'), l.sky); gl.uniform3f(p.u('u_key'), ...l.key); gl.uniform3f(p.u('u_dir'), -l.dir[0], l.dir[1], l.dir[2]); gl.uniform3fv(p.u('u_fog'), l.fog); gl.uniform1f(p.u('u_dark'), l.dark); gl.uniform1f(p.u('u_awake'), l.awake); gl.uniform1f(p.u('u_snow'), l.snow); gl.uniform1f(p.u('u_far'), far); gl.uniform1f(p.u('u_lift'), k); };
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); use(home);
    for (const b of list) { gl.uniformMatrix4fv(home.u('u_m'), false, mats.get(b)!); gl.uniform1f(home.u('u_grow'), grow(b)); for (const p of b.houses) { gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.n, gl.UNSIGNED_INT, 0); } }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if (tree && this.tree) {
      use(tree); gl.uniform1f(tree.u('u_t'), (now / 1000) % 1000);
      for (const b of list) { if (!b.trees) continue; const [x, z] = b.f.at(c.lat, c.lng), h = b.f.k / 2 ** 15, d = Math.hypot(Math.max(0, Math.abs(x) - h), Math.max(0, Math.abs(z) - h)), n = Math.round(b.trees.n * this.share * (d < 150 ? 1 : d < 700 ? 0.5 : d < 1500 ? 0.24 : 0.1)); gl.uniformMatrix4fv(tree.u('u_m'), false, mats.get(b)!); gl.uniform1f(tree.u('u_grow'), grow(b)); gl.bindVertexArray(b.trees.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.tree.n, n); }
    }
    if (glow && l.dark > 0.02) {
      use(glow); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniform1f(glow.u('u_dark'), l.dark * rise); const near = sizeOf(this.map).H / 50;
      for (const pass of [0, 1]) {
        gl.uniform1f(glow.u('u_px'), pass ? 2.6 * px * eye * (high / sizeOf(this.map).H) : 0); gl.uniform1f(glow.u('u_size'), 15); gl.uniform1f(glow.u('u_high'), pass ? 7 : 0.35); gl.uniform1f(glow.u('u_near'), 2 * near * 2.5 * px);
        for (const b of list) { const q = b.lamps; if (!q) continue; gl.uniformMatrix4fv(glow.u('u_m'), false, mats.get(b)!); gl.bindVertexArray(q.vao); gl.vertexAttribDivisor(0, pass ? 0 : 1); if (pass) gl.drawArrays(gl.POINTS, 0, q.n); else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, q.n); }
      }
      gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.enable(gl.BLEND); gl.bindVertexArray(null);
    if (more) this.map.triggerRepaint();
  }
}
