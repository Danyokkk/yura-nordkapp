// The planet seen from far away: NASA December imagery with its snow, the real line between day and night, city lamps on the dark side
// and the aurora oval for the current Kp. One mesh, one draw call; it fades into the vector map around zoom 5–6.
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from 'maplibre-gl';
import { subsolar } from '../core/sun.ts';
import { uncovered } from '../core/device.ts';
import { DONE, YOUNG, patience } from './programs.ts';

const FRAG = `#version 300 es
precision highp float;
in vec2 v_m; out vec4 o;
uniform sampler2D u_dayW, u_dayE, u_litW, u_litE;
uniform vec3 u_sun; uniform vec4 u_eu; uniform float u_alpha, u_kp, u_t, u_lift, u_in;
const float PI = 3.14159265;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
void main(){
  float lon = (v_m.x - .5) * 2. * PI, lat = 2. * atan(exp(PI - v_m.y * 2. * PI)) - PI * .5;
  vec3 n = vec3(cos(lat)*cos(lon), cos(lat)*sin(lon), sin(lat));
  vec2 w = vec2(v_m.x, clamp(v_m.y, .001, .999));
  vec3 day = texture(u_dayW, w).rgb; float lit = texture(u_litW, w).r;
  vec2 e = (v_m - u_eu.xy) / u_eu.zw;
  vec2 k = smoothstep(vec2(0.), vec2(.06), e) * smoothstep(vec2(0.), vec2(.06), 1. - e);
  float inE = k.x * k.y;
  if (inE > 0.) { day = mix(day, texture(u_dayE, e).rgb, inE); lit = mix(lit, texture(u_litE, e).r, inE); }
  day = mix(vec3(.045, .11, .235), day, u_in); lit *= u_in; // open water until the pictures are here
  // December sea ice of the Arctic, which this imagery does not have
  float la = degrees(lat), floe = la + 3.2 * noise(vec2(lon * 9., la * .9)) + 1.6 * noise(vec2(lon * 31., la * 2.7)) - 3.0 * cos(lon - .35);
  float sea = max(smoothstep(.02, .16, day.b - day.r), step(v_m.y, .004)) * step(0., la);
  day = mix(day, vec3(.80,.87,.93) - .12 * noise(vec2(lon * 60., la * 5.)), smoothstep(76.5, 81.5, floe) * sea);
  float s = dot(n, u_sun);                       // sine of the sun altitude at this spot
  float sunUp = smoothstep(-.10, .20, s);
  vec3 warm = mix(vec3(1.0,.60,.42), vec3(1.0,.985,.96), smoothstep(.0, .26, s));
  vec3 c = pow(day, vec3(.92)) * warm * (.18 + .92 * pow(sunUp, .8)) * sunUp;
  float dark = 1. - smoothstep(-.20, .02, s);
  float lum = dot(day, vec3(.3,.59,.11));
  c += (vec3(.012,.026,.060) + day * vec3(.070,.105,.175) * u_lift + lum*lum*vec3(.03,.045,.075) * u_lift) * (1. - sunUp);  // moonlit land
  float lamps = lit * lit * 1.25 + lit * .22;
  c += lamps * vec3(1.0,.70,.33) * dark * 1.35;
  // aurora: an oval around the geomagnetic pole, only where it is dark
  const vec3 pole = vec3(.0476, -.1527, .9871);
  float g = degrees(asin(clamp(dot(n, pole), -1., 1.))), mid = 69.0 - 1.75 * u_kp, wd = 2.4 + .55 * u_kp;
  float rq = (g - mid) / wd, ring = exp(-rq * rq);
  float a = atan(n.y, n.x);
  float veil = .45 + .9 * noise(vec2(a * 22. + u_t * .3, g * .55)) * noise(vec2(a * 7. - u_t * .15, g * .22 + 4.));
  c += ring * veil * dark * (vec3(.10,.95,.50) * (.13 + .085 * u_kp) + vec3(.55,.12,.75) * .05 * u_kp * smoothstep(0., wd, g - mid));
  o = vec4(min(c, 1.), 1.) * u_alpha;
}`;

const HOST = '/img/earth/';
interface Prog { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null>; a: number }
/** how the map bends the ground: what the library hands to every own layer */
export type Bent = Pick<CustomRenderMethodInput['shaderData'], 'variantName' | 'vertexShaderPrelude' | 'define'>;
const frame = (): Promise<unknown> => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); }); });

export class Earth implements CustomLayerInterface {
  id = 'earth'; type = 'custom' as const; renderingMode = '2d' as const;
  kp = 2;
  /** hides the layer for the street and satellite maps */
  on = true;
  /** the moment to light the planet for; null means now. The replay moves it */
  time: number | null = null;
  /** keeps the planet on screen for this many zoom levels longer: during the flight the ground tiles are still on their way */
  hold = 0;
  ready: Promise<void>;
  private done!: () => void;
  private map: MlMap | null = null;
  private progs = new Map<string, Prog>();
  /** given to the graphics card, not ready yet: the planet appears a moment later and the page does not wait */
  private making = new Map<string, { p: WebGLProgram; at: number }>();
  private tex: WebGLTexture[] = [];
  /** when the pictures came, 0 before that */
  private born = 0;
  /** it should be on the screen already and waits for its program or its pictures: then it fades in */
  private late = false;
  private vbo: WebGLBuffer | null = null;
  private ibo: WebGLBuffer | null = null;
  private count = 0;
  private small: boolean;

  /** the pictures are asked for only when the planet is really on screen */
  private lazy: boolean; private load: (() => void) | null = null; private gl: WebGL2RenderingContext | null = null;

  constructor(small: boolean, lazy = false) {
    this.small = small; this.lazy = lazy;
    this.ready = new Promise((r) => { this.done = r; });
  }

  onAdd(map: MlMap, gl: WebGL2RenderingContext): void {
    this.map = map; this.gl = gl; this.progs.clear(); this.making.clear(); this.tex = []; // may be added again after the graphics card was lost
    const N = 128, M = 134, v: number[] = [], idx: number[] = [];
    for (let j = 0; j <= M; j++) {
      const y = j < 3 ? [-1.2, -0.35, -0.1][j] : j > M - 3 ? [1.1, 1.35, 2.2][j - M + 2] : (j - 3) / (M - 6);
      for (let i = 0; i <= N; i++) v.push(i / N, y);
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    this.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    this.ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.count = idx.length;
    this.born = 0;
    this.tex = [0, 1, 2, 3].map(() => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); return t; });
    gl.bindTexture(gl.TEXTURE_2D, null);
    const m = this.small ? '-m' : '';
    const get = async (f: string) => createImageBitmap(await (await fetch(HOST + f + '.webp')).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const load = this.load = (): void => { this.load = null; void Promise.all(['day-world', 'day-eu' + m, 'lights-world', 'lights-eu' + m].map(get)).then(async (im) => {
      const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), had = this.tex;
      for (const [i, b] of im.entries()) { // one picture at a time: together they would stop the map for half a second on a phone
        await frame(); await uncovered(); if (this.tex !== had || gl.isContextLost()) { im.forEach((b) => b.close()); return; }
        const t = gl.createTexture()!, lamps = i > 1; gl.deleteTexture(had[i]); had[i] = t;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        if (lamps) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, b); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); // the lamps are grey: a quarter of the memory
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        b.close(); gl.bindTexture(gl.TEXTURE_2D, null); if (this.bent && !this.late) { this.trial = this.bent; map.triggerRepaint(); await frame(); }
      }
      this.born = this.late ? performance.now() : 1;
      map.triggerRepaint();
      this.done();
    }).catch(() => { this.done(); setTimeout(() => { if (this.gl === gl && this.tex.length && !this.born) { this.load = load; map.triggerRepaint(); } }, 8000); }); }; // the line broke: open water until they are asked for again, when the planet is on the screen
    if (!this.lazy) this.load();
  }

  onRemove(_: MlMap, gl: WebGL2RenderingContext): void {
    this.tex.forEach((t) => gl.deleteTexture(t)); this.tex = [];
    this.progs.forEach((p) => gl.deleteProgram(p.p)); this.progs.clear();
    gl.deleteBuffer(this.vbo); gl.deleteBuffer(this.ibo);
  }

  /** It is quiet on the page: the planet gets its program and its pictures now, so that the first way up does not stop for them. */
  ahead(d: Bent, pictures: boolean): void { const gl = this.gl; if (!gl || gl.isContextLost()) return; this.bent = d; if (!this.progs.has(d.variantName)) { this.start(gl, d); this.trial = d; } if (pictures) this.load?.(); this.map!.triggerRepaint(); }
  /** it draws a single point first, out of sight: only then the graphics card has finished the program and taken the pictures */
  private trial: Bent | null = null; private bent: Bent | null = null;
  /** Gives the program to the graphics card without waiting for it. */
  private start(gl: WebGL2RenderingContext, d: Bent): { p: WebGLProgram; at: number } {
    let m = this.making.get(d.variantName);
    if (!m) {
      const sh = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es\n${d.vertexShaderPrelude}\n${d.define}\nin vec2 a_pos; out vec2 v_m;\nvoid main(){ v_m = a_pos; gl_Position = projectTile(a_pos); }`));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(p);
      this.making.set(d.variantName, m = { p, at: performance.now() });
    }
    return m;
  }
  private prog(gl: WebGL2RenderingContext, d: Bent): Prog | null {
    const had = this.progs.get(d.variantName);
    if (had) return had;
    const m = this.start(gl, d);
    if (gl.getExtension('KHR_parallel_shader_compile') && (performance.now() - m.at < YOUNG || !gl.getProgramParameter(m.p, DONE)) && performance.now() - m.at < patience()) { this.late = true; this.map!.triggerRepaint(); return null; }
    const p = m.p; this.making.delete(d.variantName); if (this.born && this.late) this.born = performance.now(); // it fades in from now on
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(p), ...(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s))); this.tex = []; return null; } // only the names and the borders show then
    const u: Prog['u'] = {};
    for (const n of ['u_projection_matrix', 'u_projection_fallback_matrix', 'u_projection_tile_mercator_coords', 'u_projection_clipping_plane', 'u_projection_transition', 'u_projection_tile_origin', 'u_projection_tile_origin_position',
      'u_dayW', 'u_dayE', 'u_litW', 'u_litE', 'u_sun', 'u_eu', 'u_alpha', 'u_kp', 'u_t', 'u_lift', 'u_in']) u[n] = gl.getUniformLocation(p, n);
    const out = { p, u, a: gl.getAttribLocation(p, 'a_pos') };
    this.progs.set(d.variantName, out);
    return out;
  }

  render(glAny: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    const gl = glAny as WebGL2RenderingContext, zoom = this.map!.getZoom();
    const alpha = Math.max(0, Math.min(1, (6.3 + this.hold - zoom) / 1.5));
    if (this.trial && this.tex.length > 3) { const was = this.late, p = this.prog(gl, this.trial); this.late = was; if (p) { this.trial = null; gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); this.paint(gl, p, args, 0); gl.disable(gl.SCISSOR_TEST); } }
    if (!this.on || alpha <= 0 || this.tex.length < 4) return;
    this.load?.();
    const pr = this.prog(gl, args.shaderData);
    if (pr) this.paint(gl, pr, args, alpha);
  }
  private paint(gl: WebGL2RenderingContext, pr: Prog, args: CustomRenderMethodInput, alpha: number): void {
    const d = args.defaultProjectionData, { u } = pr, sun = subsolar(this.time ?? Date.now()), r = Math.PI / 180;
    gl.useProgram(pr.p);
    gl.uniformMatrix4fv(u.u_projection_matrix, false, d.mainMatrix as unknown as Float32Array);
    gl.uniformMatrix4fv(u.u_projection_fallback_matrix, false, d.fallbackMatrix as unknown as Float32Array);
    gl.uniform4f(u.u_projection_tile_mercator_coords, ...d.tileMercatorCoords);
    gl.uniform4f(u.u_projection_clipping_plane, ...d.clippingPlane);
    gl.uniform1f(u.u_projection_transition, d.projectionTransition);
    if (u.u_projection_tile_origin) gl.uniform4f(u.u_projection_tile_origin, ...d.tileOrigin);
    if (u.u_projection_tile_origin_position) gl.uniform2f(u.u_projection_tile_origin_position, ...(d.tileOriginPosition as [number, number]));
    ['u_dayW', 'u_dayE', 'u_litW', 'u_litE'].forEach((n, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.uniform1i(u[n], i); });
    gl.uniform3f(u.u_sun, Math.cos(sun.lat * r) * Math.cos(sun.lon * r), Math.cos(sun.lat * r) * Math.sin(sun.lon * r), Math.sin(sun.lat * r));
    gl.uniform4f(u.u_eu, 13 / 32, 5 / 32, 8 / 32, 8 / 32);
    gl.uniform1f(u.u_alpha, alpha); gl.uniform1f(u.u_kp, this.kp); gl.uniform1f(u.u_t, (Date.now() / 1000) % 1000);
    gl.uniform1f(u.u_lift, 0.8);
    if (!this.born && alpha) this.late = true; const seen = this.born ? Math.min(1, (performance.now() - this.born) / 700) : 0; gl.uniform1f(u.u_in, seen);
    if (alpha && this.born && seen < 1) this.map!.triggerRepaint();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.enableVertexAttribArray(pr.a); gl.vertexAttribPointer(pr.a, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(pr.a);
    gl.activeTexture(gl.TEXTURE0);
  }
}
