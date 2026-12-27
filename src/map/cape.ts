// The end of the way: the steel globe on the cliff of Nordkapp. It stands at its real place and, like Yura, is drawn larger than it is, so one sees the finish from everywhere.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import type { TownLight } from './town.ts';
import { DONE, patience } from './programs.ts';

/** The size of the window. Asking the page for it in every picture makes it lay itself out each time. */
export const win = { w: innerWidth, h: innerHeight }; addEventListener('resize', () => { win.w = innerWidth; win.h = innerHeight; });
/** The size of the map in points as the map wrote it on its canvas, for the same reason. Pixels of the canvas would not do: on very large screens there are fewer than the pixel ratio says. */
export const sizeOf = (m: MlMap): { W: number; H: number } => { const s = m.getCanvas().style; return { W: parseFloat(s.width) || innerWidth, H: parseFloat(s.height) || innerHeight }; };
/** metres from the snow to the top */
const TOP = 6;
const SIZES: [number, number][] = [[2, 34], [4.7, 54], [8, 82], [12, 112], [15.8, 250], [17.5, 360]];
/** its height on the screen in points, whatever the zoom */
export function tall(zoom: number): number {
  const s = win.w < 700 ? 0.8 : 1; if (zoom <= SIZES[0][0]) return SIZES[0][1] * s;
  for (let i = 1; i < SIZES.length; i++) { const [a, x] = SIZES[i - 1], [b, y] = SIZES[i]; if (zoom <= b) return (x + ((y - x) * (zoom - a)) / (b - a)) * s; }
  return SIZES[SIZES.length - 1][1] * s;
}
/** how steeply one looks down on it, radians: the same as on his figure */
export const steep = (pitch: number): number => ((13 + (90 - Math.min(80, pitch)) * 0.26) * Math.PI) / 180;

const V = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_c; layout(location=1) in vec3 a_n; layout(location=2) in vec2 a_k;
uniform vec4 u_at; uniform vec2 u_half; uniform mat3 u_turn; uniform float u_thin;
out vec3 v_n, v_p; flat out float v_m;
void main() {
  vec3 p = a_c + a_n * (a_k.x > 0. ? max(a_k.x, u_thin) : 0.), v = u_turn * p * u_at.z; vec2 s = u_at.xy + vec2(v.x, -v.y) / (1. - v.z / u_at.w);
  gl_Position = vec4((s / u_half - 1.) * vec2(1., -1.), clamp(-v.z / 900., -1., 1.), 1.); v_n = a_n; v_p = p; v_m = a_k.y;
}`;
const F = `#version 300 es
precision highp float;
in vec3 v_n, v_p; flat in float v_m; out vec4 o; uniform vec3 u_sky, u_key, u_dir; uniform float u_dark;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 n = normalize(v_n), snow = vec3(.80, .85, .92), c; float r = length(v_p.xz), a = atan(v_p.z, v_p.x), t = vn(vec2(a * 7., v_p.y * 9.) + v_p.xz);
  if (v_m < .5) c = mix(vec3(.13, .135, .145), snow, smoothstep(.35, .95, n.y + (t - .5) * .5) * .62); // steel with frost on its upper side
  else { vec2 q = vec2(a * r / .27, v_p.y / .105); q.x += .5 * mod(floor(q.y), 2.); vec2 e = abs(fract(q) - .5); float fine = smoothstep(.75, .25, fwidth(v_p.y / .105)), joint = smoothstep(.38, .47, max(e.x, e.y)) * fine; c = vec3(.150, .146, .144) * (1. + (h(floor(q)) - .5) * .7 * fine) * (1. - .5 * joint); c = mix(c, snow * .86, max(smoothstep(.55, .9, n.y), smoothstep(.70, .84, t) * .32)); } // grey stone, snow on the steps
  vec3 s = c * (u_sky * (.62 + .38 * n.y) + u_key * max(0., dot(n, u_dir)));
  // four floodlights in the snow around it
  vec3 l = normalize(vec3(v_p.x * 1.1, 0., v_p.z * 1.1) + vec3(n.x, 0., n.z) * .5 - vec3(0., v_p.y * .55, 0.)); float up = mix(1.25, .62, clamp(v_p.y / 6., 0., 1.));
  s += (v_m < .5 ? mix(c, vec3(.62, .61, .58), .72) * 1.15 : c * .78) * vec3(1., .86, .64) * u_dark * up * (.34 + .66 * max(0., dot(n, l)));
  s = s / (1. + max(0., max(s.r, max(s.g, s.b)) - .7) * .55); o = vec4(mix(s * 12.92, 1.055 * pow(max(s, 0.), vec3(1. / 2.4)) - .055, step(.0031308, s)), 1.);
}`;
const GLOW_V = `#version 300 es
precision highp float;
uniform vec4 u_at; uniform vec2 u_half; uniform mat3 u_turn; uniform float u_flat; out vec2 v_q;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; v_q = q; vec3 v = u_flat > 0. ? u_turn * vec3(q.x, 0., q.y) * u_flat * u_at.z : u_turn * vec3(0., 3.8, 0.) * u_at.z + vec3(q, 0.) * 5.4 * u_at.z;
  gl_Position = vec4(((u_at.xy + vec2(v.x, -v.y)) / u_half - 1.) * vec2(1., -1.), 0., 1.);
}`;
const GLOW_F = `#version 300 es
precision highp float;
in vec2 v_q; out vec4 o; uniform float u_dark, u_flat;
void main() { float r = dot(v_q, v_q), e = smoothstep(1., .55, r); if (u_flat > 0.) o = vec4(vec3(1., .80, .52) * exp(-r * 3.6) * .62 * u_dark, (1. - u_dark) * .40 * exp(-r * 9.)) * e; else o = vec4(vec3(1., .84, .60) * exp(-r * 4.2) * .17 * u_dark * e, 0.); }`;

/** Eight numbers for every corner: a point of the middle line, the direction away from it, half the thickness of the bar (0: the point itself), 0 steel or 1 stone. */
function build(small: boolean): { at: Float32Array; ix: Uint16Array } {
  const at: number[] = [], ix: number[] = [], C = 3.83, R = 2.08, sides = small ? 4 : 6, D = Math.PI / 180;
  const tube = (pts: [number, number, number][], r: number, closed: boolean): void => {
    const n = pts.length, b = at.length / 8, sub = (a: number[], c: number[]) => a.map((v, i) => v - c[i]), unit = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a: number[], c: number[]) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    for (let i = 0; i < n; i++) {
      const p = pts[i], t = unit(sub(pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)])), away = unit(closed ? sub(p, [0, C, 0]) : [1, 0, 0]), x = unit(sub(away, t.map((v) => v * (away[0] * t[0] + away[1] * t[1] + away[2] * t[2])))), y = cross(t, x);
      for (let k = 0; k < sides; k++) { const a = ((k + 0.5) / sides) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); at.push(...p, x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s, r, 0); }
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) { const a = b + i * sides + k, c = b + i * sides + ((k + 1) % sides), d = b + ((i + 1) % n) * sides; ix.push(a, d + k, c, c, d + k, d + ((k + 1) % sides)); }
  };
  const ring = (n: number, f: (a: number) => [number, number, number]): [number, number, number][] => Array.from({ length: n }, (_, i) => f((i / n) * 2 * Math.PI)), N = small ? 28 : 48;
  for (let q = 0; q < 8; q++) { const a = (Math.PI * q) / 8; tube(ring(N, (t) => [Math.cos(a) * Math.cos(t) * R, C + Math.sin(t) * R, Math.sin(a) * Math.cos(t) * R]), 0.03, true); }
  for (const lat of [0, 22.5, -22.5, 45, -45, 67.5, -67.5]) tube(ring(N, (t) => [Math.cos(t) * Math.cos(lat * D) * R, C + Math.sin(lat * D) * R, Math.sin(t) * Math.cos(lat * D) * R]), lat ? 0.026 : 0.045, true);
  tube([[0, 1.7, 0], [0, C, 0], [0, C + R + 0.1, 0]], 0.045, false);
  /** a body turned around the axis: every edge of the outline is a face of its own */
  const turn = (out: [number, number][]): void => {
    const n = small ? 20 : 36; for (let i = 1; i < out.length; i++) {
      const [r0, y0] = out[i - 1], [r1, y1] = out[i], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = (r0 - r1) / l, b = at.length / 8;
      for (let k = 0; k <= n; k++) { const a = (k / n) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); at.push(c * r0, y0, s * r0, c * nr, ny, s * nr, 0, 1, c * r1, y1, s * r1, c * nr, ny, s * nr, 0, 1); }
      for (let k = 0; k < n; k++) { const a = b + k * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
  };
  turn([[1.98, -0.3], [1.95, 0.22], [1.91, 0.27], [1.56, 0.29], [1.53, 0.49], [1.49, 0.54], [1.15, 0.56], [1.12, 0.77], [1.08, 0.82], [0.74, 0.84], [0.64, 1.02], [0.54, 1.32], [0.49, 1.66], [0.46, 1.73], [0.2, 1.8], [0, 1.82]]);
  return { at: new Float32Array(at), ix: new Uint16Array(ix) };
}

export class CapeLayer implements CustomLayerInterface {
  id = 'cape'; type = 'custom' as const; renderingMode = '3d' as const;
  light: TownLight | null = null;
  /** where on the screen it stands, in points; null: out of sight */
  spot: () => { x: number; y: number } | null = () => null;
  private map!: MlMap; private small: boolean; private born = 0; private n = 0; private vao: WebGLVertexArrayObject | null = null; private made: WebGLBuffer[] = [];
  private progs: (WebGLProgram | null)[] = []; private since = 0; private ok = false; private at = new Map<string, WebGLUniformLocation | null>();
  constructor(small: boolean) { this.small = small; }

  onAdd(map: MlMap, g: WebGL2RenderingContext | WebGLRenderingContext): void {
    const gl = g as WebGL2RenderingContext, { at, ix } = build(this.small); this.map = map; this.n = ix.length; this.ok = false; this.at.clear();
    const sh = (t: number, s: string): WebGLShader => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
    this.progs = [[V, F], [GLOW_V, GLOW_F]].map(([v, f]) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); return p; }); this.since = performance.now();
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); const b = gl.createBuffer()!, e = gl.createBuffer()!; this.made = [b, e];
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    for (const [i, n, o] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, o); }
    gl.bindVertexArray(null);
  }
  onRemove(_: MlMap, g: WebGL2RenderingContext | WebGLRenderingContext): void { const gl = g as WebGL2RenderingContext; for (const p of this.progs) gl.deleteProgram(p); for (const b of this.made) gl.deleteBuffer(b); gl.deleteVertexArray(this.vao); this.progs = []; }

  render(g: WebGLRenderingContext | WebGL2RenderingContext, _: CustomRenderMethodInput): void {
    const gl = g as WebGL2RenderingContext, m = this.map, l = this.light; if (!l || !this.progs.length) return;
    const { W, H } = sizeOf(m), zoom = m.getZoom(), high = tall(zoom), p = this.spot();
    if (!p || p.x < -high || p.x > W + high || p.y < -30 || p.y > H + high * 1.2) return;
    if (!this.ok) {
      if (gl.getExtension('KHR_parallel_shader_compile') && this.progs.some((x) => !gl.getProgramParameter(x!, DONE)) && performance.now() - this.since < patience()) { m.triggerRepaint(); return; }
      const bad = this.progs.find((x) => !gl.getProgramParameter(x!, gl.LINK_STATUS)); if (bad) { if (!gl.isContextLost()) console.error('cape', gl.getProgramInfoLog(bad)); this.progs = []; return; } this.ok = true;
    }
    this.born ||= performance.now(); const t = Math.min(1, (performance.now() - this.born) / 700), k = (high / TOP) * (1 - (1 - t) ** 3); if (t < 1) m.triggerRepaint();
    const b = (m.getBearing() * Math.PI) / 180, e = steep(m.getPitch()), [cb, sb, ce, se] = [Math.cos(b), Math.sin(b), Math.cos(e), Math.sin(e)], turn = [cb, sb * se, -sb * ce, 0, ce, se, sb, -cb * se, cb * ce], eye = (H / 2 / Math.tan((m.getVerticalFieldOfView() * Math.PI) / 360));
    const use = (i: number): ((n: string) => WebGLUniformLocation | null) => { const q = this.progs[i]!; gl.useProgram(q); const u = (n: string): WebGLUniformLocation | null => { const key = i + n; if (!this.at.has(key)) this.at.set(key, gl.getUniformLocation(q, n)); return this.at.get(key)!; }; gl.uniform4f(u('u_at'), p.x, p.y, k, eye); gl.uniform2f(u('u_half'), W / 2, H / 2); gl.uniformMatrix3fv(u('u_turn'), false, turn); gl.uniform1f(u('u_dark'), l.dark); return u; };
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(null);
    // its light on the snow, or its shade by day; it lies on the hills whatever their pictures say
    const pool = (flat: number): void => { const u = use(1); gl.uniform1f(u('u_flat'), flat); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); }; pool(4.2);
    const u = use(0); gl.uniform1f(u('u_thin'), 0.62 / k); gl.uniform3fv(u('u_sky'), l.sky); gl.uniform3fv(u('u_key'), l.key); gl.uniform3f(u('u_dir'), l.dir[0], l.dir[1], -l.dir[2]);
    gl.disable(gl.BLEND); gl.depthFunc(gl.LEQUAL); gl.depthRange(0, 0.004); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null); gl.depthRange(0, 1); gl.enable(gl.BLEND);
    if (l.dark > 0.02) pool(0);
  }
}
