// The camera of the scene on PCs: light in full range, lens blur behind Yura, glow of lamps, soft contact shadows, film colour and grain.
import { DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Texture, type TextureDataType, type WebGLRenderer } from 'three';
import { prepare } from './prepare.ts';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const VIEW = /* glsl */ `uniform mat4 uInv; uniform sampler2D tDepth; vec3 viewAt(vec2 uv) { vec4 p = uInv * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); return p.xyz / p.w; }`;
/** how dark the corners between things are, from depth alone */
const AO = /* glsl */ `varying vec2 vUv; uniform vec2 uPx; uniform mat4 uProj; ${VIEW}
void main() {
  vec3 p = viewAt(vUv); if (p.z < -60.) { gl_FragColor = vec4(1.); return; }
  vec3 dx1 = viewAt(vUv + vec2(uPx.x, 0.)) - p, dx2 = p - viewAt(vUv - vec2(uPx.x, 0.)), dy1 = viewAt(vUv + vec2(0., uPx.y)) - p, dy2 = p - viewAt(vUv - vec2(0., uPx.y));
  vec3 n = normalize(cross(abs(dx1.z) < abs(dx2.z) ? dx1 : dx2, abs(dy1.z) < abs(dy2.z) ? dy1 : dy2));
  ivec2 g = ivec2(gl_FragCoord.xy) & 3; int m = g.x ^ g.y; float j = float(((m & 1) << 3) | ((g.y & 1) << 2) | (m & 2) | ((g.y & 2) >> 1)); // sixteen turns of the pattern, the blur after it covers exactly these sixteen points
  float R = .42 + .02 * -p.z, a = 6.2831853 * j / 16., o = 0.;
  vec2 k = vec2(uProj[0][0], uProj[1][1]) * .5 * R / -p.z; k = min(k, vec2(.12, .2));
  for (int i = 0; i < 14; i++) { float t = (float(i) + fract(j * .618 + .3)) / 14., b = a + float(i) * 2.39996; vec3 v = viewAt(vUv + vec2(cos(b), sin(b)) * t * k) - p; float d2 = dot(v, v);
    o += max(0., dot(v, n) - .012 - .0016 * -p.z) / (d2 + .012) * (1. - smoothstep(R * R * .25, R * R * 1.4, d2)) * R; }
  gl_FragColor = vec4(vec3(clamp(1. - o * .16, 0., 1.)), 1.);
}`;
/** 4 by 4 points in four reads; the picture moves by half a point, the last step moves it back */
const EVEN = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx;
void main() { float s = 0.; for (int i = 0; i < 4; i++) s += texture2D(tCol, vUv + (vec2(i & 1, i >> 1) * 2. - 1.5) * uPx).r; gl_FragColor = vec4(vec3(s * .25), 1.); }`;
/** how far out of focus a point is, in pixels of the half size picture */
const COC = /* glsl */ `uniform float uFocus, uBlur, uSky; ${VIEW}
float coc(vec2 uv) { float raw = texture2D(tDepth, uv).r; if (raw > .99995) return uBlur * uSky; float z = -viewAt(uv).z; float k = clamp((z - uFocus) / z, 0., 1.); return uBlur * k * (.35 + .65 * k); }`;
/** half size picture; alpha: how far out of focus */
const HALF = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx; ${COC}
void main() { vec4 s = vec4(0.); float m = 0.; for (int i = 0; i < 4; i++) { vec2 q = vUv + (vec2(i & 1, i >> 1) - .5) * uPx; float c = coc(q), w = .02 + c; vec3 l = min(texture2D(tCol, q).rgb, vec3(24.)); s += vec4(l * w, w); m = max(m, c); } gl_FragColor = vec4(s.rgb / s.a, m); }`;
const BLUR = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx;
void main() {
  vec4 c = texture2D(tCol, vUv); float R = c.a; if (R < .6) { gl_FragColor = c; return; }
  vec3 s = c.rgb; float w = 1., a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  for (int i = 1; i < 44; i++) { float r = sqrt(float(i) / 44.) * R, b = a * .06 + float(i) * 2.39996; vec4 t = texture2D(tCol, vUv + vec2(cos(b), sin(b)) * r * uPx);
    float k = smoothstep(r - 1.5, r + .5, t.a) * (1. + .6 * min(3., max(0., dot(t.rgb, vec3(.33)) - 1.))); s += t.rgb * k; w += k; }
  gl_FragColor = vec4(s / w, R);
}`;
/** closes the gaps between the samples of the blur */
const FILL = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx;
void main() { vec4 c = texture2D(tCol, vUv); float R = c.a; if (R < .6) { gl_FragColor = c; return; }
  vec3 s = c.rgb; float w = 1.; for (int i = 0; i < 12; i++) { float r = (i < 5 ? .16 : .32) * R, b = float(i) * 1.2566 + (i < 5 ? 0. : .4 + float(i) * -.359); vec4 t = texture2D(tCol, vUv + vec2(cos(b), sin(b)) * r * uPx); float k = smoothstep(r - 1.5, r + .5, t.a); s += t.rgb * k; w += k; }
  gl_FragColor = vec4(s / w, R); }`;
const BRIGHT = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uPx; uniform float uCut;
void main() { vec3 s = vec3(0.); for (int i = 0; i < 4; i++) { vec3 c = texture2D(tCol, vUv + (vec2(i & 1, i >> 1) - .5) * 2. * uPx).rgb; float l = max(c.r, max(c.g, c.b)); s += c * smoothstep(uCut, uCut * 2.4, l) / (1. + l * .12); } gl_FragColor = vec4(s * .25, 1.); }`;
const GAUSS = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol; uniform vec2 uDir;
void main() { vec3 s = texture2D(tCol, vUv).rgb * .1964; for (int i = 1; i < 6; i++) { float x = float(i) * 1.5 - .5, w = exp(-x * x / 18.) * .2466 ; s += (texture2D(tCol, vUv + uDir * x).rgb + texture2D(tCol, vUv - uDir * x).rgb) * w * .72; } gl_FragColor = vec4(s, 1.); }`;
const LAST = /* glsl */ `varying vec2 vUv; uniform sampler2D tCol, tSoft, tAo, tG1, tG2; uniform vec2 uHalf; uniform float uT, uGlow, uAo, uGrain; ${COC}
float n(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT) * 43758.5453); }
void main() {
  // the sharp picture decides pixel by pixel what is out of focus, so nothing behind him bleeds over his outline
  vec3 c = mix(texture2D(tCol, vUv).rgb, texture2D(tSoft, vUv).rgb, smoothstep(.7, 1.9, coc(vUv)));
  float ao = texture2D(tAo, vUv + .5 * uHalf).r;
  c *= mix(vec3(1.), mix(vec3(.10, .13, .20), vec3(1.), ao), uAo);
  c += (texture2D(tG1, vUv).rgb * .55 + texture2D(tG2, vUv).rgb * .75) * uGlow;
  vec2 q = vUv - .5; c *= 1. - dot(q, q) * .42;
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float l = dot(gl_FragColor.rgb, vec3(.3, .6, .1)); gl_FragColor.rgb += (n(gl_FragCoord.xy) - .5) * uGrain * (1.15 - l);
}`;

export interface Shot { focus: number; blur: number; sky: number; glow: number; ao: number; t: number }
export class Film {
  private r: WebGLRenderer; private quad = new Mesh(new PlaneGeometry(2, 2)); private s = new Scene(); private c = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private main: WebGLRenderTarget; private ao: WebGLRenderTarget; private even: WebGLRenderTarget; private half: WebGLRenderTarget; private soft: WebGLRenderTarget; private fill: WebGLRenderTarget; private q: WebGLRenderTarget[]; private e: WebGLRenderTarget[];
  private inv = { value: new Matrix4() }; private proj = { value: new Matrix4() }; private px = { value: new Vector2() }; private hpx = { value: new Vector2() }; private depth: { value: Texture | null } = { value: null };
  private focus = { value: 5 }; private blur = { value: 8 }; private sky = { value: 1 };
  private mAo: ShaderMaterial; private mEven: ShaderMaterial; private mHalf: ShaderMaterial; private mBlur: ShaderMaterial; private mFill: ShaderMaterial; private mBright: ShaderMaterial; private mGauss: ShaderMaterial; private mLast: ShaderMaterial;
  constructor(r: WebGLRenderer) {
    this.r = r; this.quad.frustumCulled = false; this.s.add(this.quad);
    const rt = (type: TextureDataType) => new WebGLRenderTarget(4, 4, { type, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.main = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(4, 4) });
    this.ao = rt(UnsignedByteType); this.even = rt(UnsignedByteType); this.half = rt(HalfFloatType); this.soft = rt(HalfFloatType); this.fill = rt(HalfFloatType); this.q = [rt(HalfFloatType), rt(HalfFloatType)]; this.e = [rt(HalfFloatType), rt(HalfFloatType)];
    const m = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) => new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    const V = { uInv: this.inv, tDepth: this.depth }, C = { ...V, uFocus: this.focus, uBlur: this.blur, uSky: this.sky };
    this.mAo = m(AO, { ...V, uProj: this.proj, uPx: this.hpx }); this.mEven = m(EVEN, { tCol: { value: this.ao.texture }, uPx: this.hpx });
    this.mHalf = m(HALF, { ...C, tCol: { value: this.main.texture }, uPx: this.px });
    this.mBlur = m(BLUR, { tCol: { value: this.half.texture }, uPx: this.hpx }); this.mFill = m(FILL, { tCol: { value: this.fill.texture }, uPx: this.hpx });
    this.mBright = m(BRIGHT, { tCol: { value: null }, uPx: { value: new Vector2() }, uCut: { value: 1.25 } });
    this.mGauss = m(GAUSS, { tCol: { value: null }, uDir: { value: new Vector2() } });
    this.mLast = m(LAST, { ...C, tCol: { value: this.main.texture }, tSoft: { value: this.soft.texture }, tAo: { value: this.even.texture }, tG1: { value: this.q[0].texture }, tG2: { value: this.e[0].texture }, uHalf: this.hpx, uT: { value: 0 }, uGlow: { value: 0.5 }, uAo: { value: 1 }, uGrain: { value: 0.03 } });
  }
  /** the programs of all steps, before the first picture */
  async prepare(): Promise<void> {
    const all: [ShaderMaterial, WebGLRenderTarget | null][] = [[this.mAo, this.ao], [this.mEven, this.even], [this.mHalf, this.half], [this.mBlur, this.fill], [this.mFill, this.soft], [this.mBright, this.q[0]], [this.mGauss, this.q[1]], [this.mLast, null]];
    for (const [mat, to] of all) await prepare(new Mesh(this.quad.geometry, mat), this.c, { scene: this.s, as: (f) => { const was = this.r.getRenderTarget(); this.r.setRenderTarget(to); try { f(); } finally { this.r.setRenderTarget(was); } } });
  }
  /** what the scene is drawn into: programs are made for it */
  get target(): WebGLRenderTarget { return this.main; }
  size(w: number, h: number): void {
    const W = Math.max(8, Math.round(w)), H = Math.max(8, Math.round(h)), d = (k: number) => [Math.max(4, Math.round(W / k)), Math.max(4, Math.round(H / k))] as const;
    if (this.main.width === W && this.main.height === H) return;
    this.main.setSize(W, H); for (const t of [this.ao, this.even, this.half, this.soft, this.fill]) t.setSize(...d(2)); for (const t of this.q) t.setSize(...d(4)); for (const t of this.e) t.setSize(...d(10));
    this.px.value.set(1 / W, 1 / H); this.hpx.value.set(1 / this.half.width, 1 / this.half.height);
  }
  private pass(mat: ShaderMaterial, to: WebGLRenderTarget | null): void { this.quad.material = mat; this.r.setRenderTarget(to); this.r.render(this.s, this.c); }
  private glow(from: WebGLRenderTarget, pair: WebGLRenderTarget[], cut: number): void {
    const u = this.mBright.uniforms, g = this.mGauss.uniforms, [a, b] = pair;
    u.tCol.value = from.texture; u.uPx.value.set(1 / from.width, 1 / from.height); u.uCut.value = cut; this.pass(this.mBright, a);
    for (let i = 0; i < 2; i++) { g.tCol.value = a.texture; g.uDir.value.set((1 + i) / a.width, 0); this.pass(this.mGauss, b); g.tCol.value = b.texture; g.uDir.value.set(0, (1 + i) / a.height); this.pass(this.mGauss, a); }
  }
  render(scene: Scene, cam: PerspectiveCamera, o: Shot): void {
    const r = this.r;
    r.setRenderTarget(this.main); r.render(scene, cam);
    this.inv.value.copy(cam.projectionMatrixInverse); this.proj.value.copy(cam.projectionMatrix); this.depth.value = this.main.depthTexture;
    const shadow = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (o.ao > 0) { this.pass(this.mAo, this.ao); this.pass(this.mEven, this.even); }
    this.focus.value = o.focus; this.blur.value = o.blur * this.half.height / 540; this.sky.value = o.sky; this.pass(this.mHalf, this.half); this.pass(this.mBlur, this.fill); this.pass(this.mFill, this.soft);
    this.glow(this.half, this.q, 1.25); this.glow(this.q[0], this.e, 0.02);
    const l = this.mLast.uniforms; l.uT.value = (o.t * 7.13) % 61; l.uGlow.value = o.glow; l.uAo.value = o.ao; this.pass(this.mLast, null);
    r.shadowMap.autoUpdate = shadow;
  }
}
