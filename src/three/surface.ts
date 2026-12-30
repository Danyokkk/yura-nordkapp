// Close-up detail of snow and asphalt, and the footprints around Yura. The graphics card draws these pictures once at the start, nothing is downloaded.
import { LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, ClampToEdgeWrapping, Scene, ShaderMaterial, WebGLRenderTarget, type Texture, type Wrapping } from 'three';
import { gl, lite, onBack } from './gl.ts';

/** metres covered by one repeat of each picture; every size fits the 320 m tile a whole number of times */
export const SNOW_M = 320 / 103, ASPH_M = 320 / 128;
/** the trampled place: metres to the left of the road centre and along the tile, and its size */
export const TRAMPLE = { d: -9.4, z: -4.6, size: 8 };

const COMMON = /* glsl */ `
precision highp float; precision highp int;
varying vec2 vP;
uvec2 pcg(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec2 h2(ivec2 c, int P, int s) { ivec2 w = ((c % P) + P) % P; return vec2(pcg(uvec2(w + ivec2(s * 57 + 11, s * 131 + 7)))) / 4294967295.; }
float vn(vec2 p, int P, int s) { vec2 q = p * float(P); ivec2 i = ivec2(floor(q)); vec2 f = fract(q), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h2(i, P, s).x, h2(i + ivec2(1, 0), P, s).x, u.x), mix(h2(i + ivec2(0, 1), P, s).x, h2(i + ivec2(1, 1), P, s).x, u.x), u.y); }
float fbm(vec2 p, int P, int n, int s) { float a = .5, r = 0., k = 0.; for (int i = 0; i < n; i++) { r += a * vn(p, P, s + i); k += a; a *= .5; P *= 2; } return r / k; }
/** round crumbs of different size */
float crumbs(vec2 p, int P, float fill, int s) { vec2 q = p * float(P); ivec2 i = ivec2(floor(q)); vec2 f = fract(q); float r = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 o = ivec2(x, y); vec2 h = h2(i + o, P, s), g = h2(i + o, P, s + 9); if (g.x > fill) continue; float R = .28 + .5 * g.y * g.y; vec2 d = vec2(o) + h - f; float k = 1. - dot(d, d) / (R * R); if (k > 0.) r = max(r, sqrt(k) * R); }
  return r; }
`;
const SNOW = /* glsl */ `${COMMON}
float low(vec2 p) { return .055 * fbm(p, 3, 3, 1); }
float top(vec2 p) { float m = smoothstep(.42, .66, fbm(p, 5, 3, 21)); vec2 w = p + .02 * vec2(vn(p, 9, 31), vn(p, 9, 32));
  float rip = .010 * fbm(vec2(w.x, w.y) , 14, 2, 41);
  return rip + .05 * crumbs(w, 17, .30 * m, 3) + .034 * crumbs(w, 41, .16 + .4 * m, 4) + .016 * crumbs(w, 97, .22 + .3 * m, 5) + .0032 * vn(p, 190, 6) + .002 * vn(p, 380, 7); }
void main() { vec2 e = vec2(1. / SIZE, 0.); float a = top(vP), h = a + low(vP), hx = top(vP + e.xy) + low(vP + e.xy), hy = top(vP + e.yx) + low(vP + e.yx);
  vec2 s = vec2(hx - h, hy - h) / (e.x * METRES); gl_FragColor = vec4(.5 + clamp(s / 1.2, -1., 1.) * .5, clamp(.25 + a * 16., 0., 1.), h2(ivec2(gl_FragCoord.xy), 4096, 77).x); }`;
const ASPH = /* glsl */ `${COMMON}
float H(vec2 p) { return .0075 * crumbs(p, 210, .9, 2) + .004 * crumbs(p, 120, .55, 5) + .003 * fbm(p, 24, 3, 8); }
void main() { vec2 e = vec2(1. / SIZE, 0.); float h = H(vP), hx = H(vP + e.xy), hy = H(vP + e.yx); vec2 q = vP * 210.; ivec2 c = ivec2(floor(q));
  vec2 s = vec2(hx - h, hy - h) / (e.x * METRES); float stone = h2(c, 210, 12).x * h2(c, 210, 12).x;
  gl_FragColor = vec4(.5 + clamp(s / 1.2, -1., 1.) * .5, clamp(.18 + .5 * stone + 34. * h, 0., 1.), fbm(vP, 5, 4, 15)); }`;
/** Boot prints and penguin feet pressed into the snow where they have been standing. */
const TRACKS = /* glsl */ `${COMMON}
#define N 46
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float sole(vec2 p) { float a = length((p - vec2(0., .062)) / vec2(.056, .092)) - 1., b = length((p - vec2(-.004, -.098)) / vec2(.041, .058)) - 1., c = length((p - vec2(-.002, -.03)) / vec2(.038, .075)) - 1.; return min(min(a, b), c) * .05; }
float boot(vec2 p) { float d = sole(p); float in_ = (1. - smoothstep(-.007, .006, d)), tread = smoothstep(-.3, .35, sin(p.y * 210. + abs(p.x) * 60.)) * (1. - smoothstep(-.014, -.004, d));
  return -in_ * (.034 + .009 * tread) + .012 * exp(-(d - .014) * (d - .014) / .000144); }
float claw(vec2 p) { float r = 1.; for (int i = -1; i <= 1; i++) { vec2 q = rot(p, float(i) * .42); q.y -= .045; r = min(r, length(q / vec2(.013, .052)) - 1.); } r = min(r, length(p / vec2(.026, .026)) - 1.); return -.014 * (1. - smoothstep(-.2, .25, r)) + .004 * exp(-(r - .45) * (r - .45) / .09); }
float H(vec2 m) { float h = 0., rim = 0.;
  for (int i = 0; i < N; i++) {
    vec2 r = h2(ivec2(i, 3), 4096, 51), q = h2(ivec2(i, 9), 4096, 52); vec2 c; float a; bool pen = i >= 34;
    if (i < 18) { float t = float(i) * 2.4; c = vec2(cos(t), sin(t)) * (.10 + .55 * r.x) ; a = 2.64 + (r.y - .5) * 1.5; }                    // stamping on the spot
    else if (i < 34) { float k = float(i - 18); c = vec2(-.35 - .10 * k + (mod(k, 2.) - .5) * .17 + (r.x - .5) * .05, .5 + .235 * k); a = 2.78 + (r.y - .5) * .22; }   // the way he came
    else { c = vec2(.82, -.42) + vec2((r.x - .5) * .8, (r.y - .5) * .75); a = 2.64 + (q.x - .5) * 1.8; }
    vec2 p = rot(m - c, a); if (dot(p, p) > .09) continue; if (!pen && mod(float(i), 2.) < 1.) p.x = -p.x;
    float b = pen ? claw(p) : boot(p); if (b < 0.) h = min(h, b); else rim = max(rim, b); }
  return h + rim * step(-.004, h); }
void main() { vec2 e = vec2(1. / SIZE, 0.), m = vP * METRES + vec2(ORG); float n = .004 * fbm(vP, 180, 2, 3), h = H(m), hx = H(m + e.xy * METRES), hy = H(m + e.yx * METRES);
  float pack = (1. - smoothstep(.3, 1.35, length(m * vec2(1., .9)))); float g = crumbs(vP, 260, .45, 6) * .010 * pack, gx = crumbs(vP + e.xy, 260, .45, 6) * .010 * pack, gy = crumbs(vP + e.yx, 260, .45, 6) * .010 * pack;
  vec2 s = vec2(hx + gx - h - g, hy + gy - h - g) / (e.x * METRES); gl_FragColor = vec4(.5 + clamp(s / 1.6, -1., 1.) * .5, clamp(1. + h * 26. + n, 0., 1.), pack); }`;

/** one boot print, for the trail behind him when he walks */
const BOOT = TRACKS.slice(0, TRACKS.indexOf('float claw')) + /* glsl */ `
void main() { vec2 e = vec2(1. / SIZE, 0.), m = (vP - .5) * METRES; float h = boot(m), hx = boot(m + e.xy * METRES), hy = boot(m + e.yx * METRES);
  gl_FragColor = vec4(.5 + clamp(vec2(hx - h, hy - h) / (e.x * METRES) / 1.6, -1., 1.) * .5, clamp(1. + h * 26., 0., 1.), 1.); }`;

interface Bake { rt: WebGLRenderTarget; board: Scene }
const plans: Bake[] = [], eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
function into<T>(b: Bake, f: () => T): T { const r = gl(), was = r.getRenderTarget(); r.setRenderTarget(b.rt); try { return f(); } finally { r.setRenderTarget(was); } }
const draw = (b: Bake): void => into(b, () => gl().render(b.board, eye));
function plan(frag: string, size: number, metres: number, wrap: Wrapping, defs: Record<string, string> = {}): Texture {
  const rt = new WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: wrap, wrapT: wrap, anisotropy: lite ? 4 : 12 });
  const mat = new ShaderMaterial({ vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false, defines: { SIZE: size.toFixed(1), METRES: metres.toFixed(6), ...defs } });
  const m = new Mesh(new PlaneGeometry(2, 2), mat), board = new Scene(); m.frustumCulled = false; board.add(m); plans.push({ rt, board }); return rt.texture;
}
/** drawn: the card draws them, once; until then they are empty */
interface Surfaces { snow: Texture; asph: Texture; tracks: Texture; boot: Texture; drawn: () => Promise<void> }
let all: Surfaces | null = null;
export function surfaces(): Surfaces {
  if (all) return all;
  const big = lite ? 512 : 1024, t = {
    snow: plan(SNOW, big, SNOW_M, RepeatWrapping), asph: plan(ASPH, big, ASPH_M, RepeatWrapping),
    tracks: plan(TRACKS, big, TRAMPLE.size, ClampToEdgeWrapping, { ORG: `${(TRAMPLE.d + 5.15).toFixed(3)}, ${TRAMPLE.z.toFixed(3)}` }),
    boot: plan(BOOT, 256, 0.4, ClampToEdgeWrapping),
  };
  let ready: Promise<void> | null = null; onBack(() => { if (ready) plans.forEach(draw); });
  // on a first visit the card needs up to three seconds to translate these programs: it does so on the side, while the models are loading
  return (all = { ...t, drawn: () => (ready ??= Promise.all(plans.map(async (b) => { await into(b, () => gl().compileAsync(b.board, eye)); draw(b); })).then(() => {})) });
}
