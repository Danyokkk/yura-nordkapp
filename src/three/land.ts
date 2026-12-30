// A Nordic winter road that never ends: one 320 m tile with bends, hills, ploughed banks, forest and poles, shown three times and moved under Yura.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, ShaderChunk, Vector2, Vector3, Vector4, type Material, type Object3D, type Sprite } from 'three';
import { best, lite, meshes } from './gl.ts';
import { glow } from './fall.ts';
import { fbm, noiseTex, rng, vnoise } from './noise.ts';
import { task } from './prepare.ts';
import { ASPH_M, SNOW_M, TRAMPLE, surfaces } from './surface.ts';
import { lying, pic, thawCaps, thawRock, thawTree } from './thaw.ts';

export const L = 320;
/** where Yura stands inside the tile: a ploughed lay-by with a lamp and the distance sign */
export const SPOT = 150;
/** how many things can leave a soft contact shadow */
export const BLOBS = 6;
const W = (2 * Math.PI) / L, mod = (a: number) => ((a % L) + L) % L;
export const roadX = (z: number): number => 9 * Math.sin(W * z + 0.55) + 2.6 * Math.sin(2 * W * z + 2);
export const roadY = (z: number): number => 0.95 * Math.sin(2 * W * z + 0.4) + 0.4 * Math.sin(3 * W * z);
export const slopeX = (z: number): number => (roadX(z + 1) - roadX(z - 1)) / 2;
export const slopeY = (z: number): number => (roadY(z + 1) - roadY(z - 1)) / 2;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const HALF = 3.6;
/** how much wider the shoulder is at the lay-by */
const bayAt = (z: number): number => 3.4 * (1 - smooth(9, 19, Math.abs(z - SPOT)));
/** d: metres from the road centre, positive to the left of the direction of travel (+X) */
export function height(d: number, z: number): number {
  const zz = mod(z), a = Math.abs(d), bay = d < 0 ? bayAt(zz) : 0, e = a - HALF;
  if (e <= 0) return roadY(z) + 0.05 * (1 - (a / HALF) ** 2);
  const n = fbm((d + 200) / 9, zz / 10, 64, L / 10, 3, 5), fine = vnoise((d + 200) / 1.3, zz / 1.25, 512, L / 1.25, 9);
  const flat = 1.05 + bay, bank = Math.exp(-(((e - flat - 0.85) / 0.62) ** 2)) * (0.36 + 0.5 * n + 0.07 * (fine - 0.5));
  const ditch = -0.55 * Math.exp(-(((e - flat - 3.4) / 1.5) ** 2)), out = smooth(flat + 3, flat + 26, e);
  const hills = (fbm((d + 200) / 34, zz / 40, 16, L / 40, 3, 30) - 0.42) * 15 * smooth(flat + 5, 95, e) + out * (0.5 + 0.022 * a);
  return roadY(z) + 0.02 + Math.min(1, e / 0.5) * 0.03 * fine + bank + ditch + hills * out + (e > flat ? (n - 0.5) * 0.5 * smooth(flat, flat + 3, e) : 0);
}
/** At the end of the way there is no road: a bare plateau 307 m above the sea. Its level in the scene, metres. */
const PLATEAU = 0.06;
let flat = false;
/** the ground under a place given in tile coordinates */
export const ground = (x: number, z: number): number => (flat ? roadY(SPOT) + PLATEAU : height(x - roadX(z), z));

const COLS = [0, 0.6, 1.2, 1.8, 2.4, 3, 3.35, 3.6, 3.9, 4.25, 4.6, 4.95, 5.2, 5.4, 5.6, 5.85, 6.15, 6.6, 7.1, 7.6, 8.2, 8.9, 9.8, 11, 12.6, 14.8, 17.6, 21, 25.5, 31, 38, 47, 58, 72, 92, 120, 160];
let made: BufferGeometry | null = null;
export const tile = (): BufferGeometry => (made ??= relief());
function relief(): BufferGeometry {
  const xs = [...COLS.slice(1).reverse().map((x) => -x), ...COLS], n = xs.length, rows = lite ? 160 : 320, g = new BufferGeometry();
  const p = new Float32Array(n * (rows + 1) * 3), nn = new Float32Array(p.length), u = new Float32Array(n * (rows + 1) * 2), idx: number[] = [], v = new Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const z = (j / rows) * L, b = Math.abs(xs[i]), d = xs[i] - (xs[i] < 0 ? bayAt(z) * smooth(3.6, 4.95, b) * (1 - smooth(14, 60, b)) : 0), k = j * n + i, // the columns follow the bank around the lay-by
      e = Math.max(0.12, Math.abs(d) * 0.05);
    p.set([roadX(z) + d, height(d, z), z], k * 3); u.set([d, z], k * 2);
    const sx = (height(d + e, z) - height(d - e, z)) / (2 * e), sz = (height(d, z + 0.8) - height(d, z - 0.8)) / 1.6 - sx * slopeX(z);
    v.set(-sx, 1, -sz).normalize(); nn.set([v.x, v.y, v.z], k * 3);
    if (j < rows && i < n - 1) idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
  }
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(nn, 3)); g.setAttribute('uv', new BufferAttribute(u, 2)); g.setIndex(idx);
  return g;
}

/** Road and snow in one material: wet asphalt in the wheel tracks, packed snow between them, dirty banks, footprints, drifting snow, glints. */
export interface GroundU {
  uSnow: { value: number }; uWet: { value: number }; uGlint: { value: number };
  /** drifting snow over the road, 0..1, and where the wind blows */
  uDrift: { value: number }; uWind: { value: Vector2 }; uT: { value: number };
  /** place in the tile up to which he has walked, below 0 when he stands; and how far from the road centre he walks */
  uTrail: { value: Vector2 };
  /** soft shadows where things touch the ground: x, z, half width, half length */
  uBlob: { value: Vector4[] };
  /** street lamps in tile coordinates (x of the road centre already taken away), w: strength; the lamp that is a real light has 0 */
  uLamp: { value: Vector4[] };
  /** 1: the plateau of Nordkapp instead of the road */
  uFlat: { value: number };
  /** real roads: where he stands (metres from the centre, metres along), and 1 when the lines on them are yellow */
  uStand: { value: Vector2 }; uYellow: { value: number };
}
/** What a material is for (its uniforms bring uPost, the street lamps in the scene): the drawn road, a real road, or the real ground beside it (see three/real/look.ts). */
export interface Real { road: boolean; uniforms: Record<string, { value: unknown }>; pars: string; land: string }
/** metres from him to the edge of the cliff */
const EDGE = 27;
export function groundMat(real?: Real, shared?: GroundU): { mat: MeshStandardMaterial; u: GroundU } {
  const mat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 }), t = surfaces();
  if (real) { mat.defines = { ...mat.defines, REAL: '', ...(real.road ? { ROAD: '' } : {}) }; mat.customProgramCacheKey = () => (real.road ? 'real-road' : 'real-land'); } else mat.defines = { ...mat.defines, ROAD: '' };
  const u: GroundU = shared ?? { uSnow: { value: 0.5 }, uWet: { value: 0.5 }, uGlint: { value: 1 }, uDrift: { value: 0 }, uWind: { value: new Vector2(1, 0) }, uT: { value: 0 }, uTrail: { value: new Vector2(-1, 0) }, uBlob: { value: Array.from({ length: BLOBS }, () => new Vector4()) }, uLamp: { value: Array.from({ length: 4 }, () => new Vector4()) }, uFlat: { value: 0 }, uStand: { value: new Vector2(0, 1e6) }, uYellow: { value: 0 } };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, real?.uniforms ?? {}, { uDepth: lying.depth, uN: { value: noiseTex() }, uSnowT: { value: t.snow }, uAsphT: { value: t.asph }, uTracks: { value: t.tracks }, uBoot: { value: t.boot }, uGrass: { value: pic('grass') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying vec2 vG; varying vec3 vWo; varying float vLevel; uniform float uFlat;
#ifdef REAL
varying vec2 vP; varying vec3 vEx, vEz; // place in the map; its axes as the eye sees them
#ifdef ROAD
attribute vec4 aP; attribute vec4 aRoad; varying float vH, vWorn, vBlank; varying vec3 vRx, vRz; // half width; 1 where two roads meet; 1 where no line runs in the middle, -1 on narrow roads; across and along the road
#endif
#endif`)
      .replace('#include <project_vertex>', `#include <project_vertex>
#if defined(REAL) && defined(ROAD)
if (aP.w < 1.) { float far = max(1., length(mvPosition.xyz)); vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1. - (1. - aP.w) * (.3 + .004 * far) / far), 1.); gl_Position.z = q.z / q.w * gl_Position.w; } // small bumps of the ground do not come up through a side street
#endif`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (uFlat > .5) objectNormal = vec3(0., 1., 0.);\nvLevel = objectNormal.y;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vG = uv; vWo = (modelMatrix * vec4(position, 1.)).xyz;
#ifdef REAL
vEx = normalize((modelViewMatrix * vec4(1., 0., 0., 0.)).xyz); vEz = normalize((modelViewMatrix * vec4(0., 0., 1., 0.)).xyz);
#ifdef ROAD
vP = aP.xy; vBlank = aP.z; vH = aRoad.z; vWorn = aRoad.w; vRx = vEx * aRoad.y - vEz * aRoad.x; vRz = vEx * aRoad.x + vEz * aRoad.y;
#else
vP = uv;
#endif
#endif
if (uFlat > .5) { // level snow up to the edge of the cliff, then nothing: the sea lies far below
  float edge = ${EDGE.toFixed(1)} + 2.2 * sin(vWo.x * .09 + 1.) + 1.1 * sin(vWo.x * .27), far = smoothstep(5., 14., length(vWo.xz));
  float y = ${PLATEAU.toFixed(3)} + far * (.16 * sin(vWo.x * .31 + 1.) * sin(vWo.z * .27) + .3 * (1. - smoothstep(-60., 0., vWo.z))) - max(0., vWo.z - edge) * 16.;
  transformed.y += y - vWo.y; vWo.y = y; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vG; varying vec3 vWo; varying float vLevel; uniform float uFlat, uSnow, uWet, uGlint, uDrift, uT, uDepth; uniform vec2 uWind, uTrail; uniform vec4 uBlob[${BLOBS}], uLamp[4]; uniform sampler2D uN, uSnowT, uAsphT, uTracks, uBoot, uGrass; float gSnow, gRough, gAo; vec2 gSlope;
#ifdef REAL
varying vec2 vP; varying vec3 vEx, vEz; float gLand; vec2 gLandSlope; uniform vec2 uStand; uniform float uYellow;
#ifdef ROAD
varying float vH, vWorn, vBlank; varying vec3 vRx, vRz; float gWall = 0.;
#endif
${real?.pars ?? ''}
#endif`)
      .replace('#include <color_fragment>', `
#ifdef ROAD
{ vec2 g = vG; float mid = abs(g.x);
#ifdef REAL
  float worn = max(vWorn, 0.), kerb = clamp(-vWorn, 0., 1.); // packed snow where roads meet; the strip beside the asphalt of a bridge
  bool one = vBlank < -.65 || vH < 2.95; float shut = vBlank < 0. ? clamp((-vBlank - (vBlank < -.65 ? 1. : 0.)) / .3, 0., 1.) : 0.; // a narrow road: everybody drives in the middle, also where it gets wider before a greater one
  float a = mid - vH + 3.6, centre = one ? 0. : (vH - .35) * .5, wayOff = smoothstep(45., 260., length(vViewPosition)), broadly = texture2D(uN, vP * .0061).b - .5; // everything below counts from the edge of a road that is 3.6 m wide on each side
#else
  float a = mid, centre = 1.75;
#endif
  float n = texture2D(uN, g * vec2(.045, .021875)).r, st = texture2D(uN, g * vec2(.42, .01875)).g, fine = texture2D(uN, g * vec2(.37, .36875)).g, few = smoothstep(.0, .14, uDepth);
  if (uFlat > .5) a = 30. + abs(vWo.x);
  float off = smoothstep(3.35, 3.95, a + (n - .5) * .9), lane = abs(mid - centre), lq = (lane - .78) / .34, tr = exp(-lq * lq);
#ifdef REAL
  if (vBlank > -.65) tr *= one ? (1. - smoothstep(2.75, 2.95, vH)) : smoothstep(2.95, 2.995, vH); // where a road changes from one to the other the tracks scatter
  float cov = (n - .5) * .7 + (st - .5) * .55 + broadly * .9 + (smoothstep(2.4, 3.6, a) * .55 + exp(-mid * mid * 5.) * .3) * few - (1. - few) * .8 + (uSnow - .5) * 1.5 - tr * (.95 - uSnow * .5);
  // where roads meet, cars turn in every direction: no single tracks, packed snow without an edge, the same on both roads
  vec4 pn = texture2D(uN, vP * .07); cov = mix(cov, (pn.g - .5) * .8 + (pn.r - .5) * .9 + broadly * .9 + .3 * few - (1. - few) * .8 + (uSnow - .5) * 1.5, worn); off *= 1. - worn * (1. - shut); tr *= 1. - worn;
  gSnow = max(off, mix(smoothstep(-.12, .40, cov) * mix(.55, 1., smoothstep(.2, .8, cov)), clamp(uSnow * 1.1 - .12 + broadly * .5, .06, .8) * few, .72 * wayOff)); // from far away the tracks melt into one grey
#else
  float cov = (n - .5) * .9 + (st - .5) * .9 + (smoothstep(2.4, 3.6, a) * .55 + exp(-mid * mid * 5.) * .3) * few - (1. - few) * .8 + (uSnow - .5) * 1.5 - tr * (.95 - uSnow * .5);
  gSnow = max(off, smoothstep(-.06, .34, cov) * mix(.55, 1., smoothstep(.2, .8, cov)));
#endif
  // snow that the wind drags over the road in thin tongues
  vec2 wv = vec2(dot(g, uWind), dot(g, vec2(-uWind.y, uWind.x)));
  float dr = texture2D(uN, vec2(wv.x * .05 - uT * .30, wv.y * .42)).r * texture2D(uN, vec2(wv.x * .017 - uT * .17, wv.y * .11 + .4)).r;
  gSnow = max(gSnow, smoothstep(.2, .52, dr) * uDrift * .62);
  // the surface close up
  vec4 s1 = texture2D(uSnowT, g / ${SNOW_M.toFixed(6)}), s2 = texture2D(uSnowT, g.yx / ${(320 / 29).toFixed(6)}), as = texture2D(uAsphT, g / ${ASPH_M.toFixed(6)});
  float bank = smoothstep(3.75, 4.5, a) * (1. - smoothstep(6., 8.5, a));
#ifdef REAL
  bank *= (g.x < 0. ? smoothstep(6., 12., abs(g.y - uStand.y)) : 1.) * (1. - worn) * (1. - kerb);
#else
  bank *= g.x < 0. ? smoothstep(6., 12., abs(g.y - ${SPOT.toFixed(1)})) : 1.;
#endif
  vec4 s3 = texture2D(uSnowT, g / ${(320 / 267).toFixed(6)}); gSnow = clamp(gSnow + (s3.z - .42) * 1.1 * gSnow * (1. - gSnow) * 4. * (1. - off), 0., 1.);
#ifdef REAL
  vec2 q = (g - uStand) / ${TRAMPLE.size.toFixed(1)} + vec2(${((-5.15 - TRAMPLE.d) / TRAMPLE.size).toFixed(4)}, ${(-TRAMPLE.z / TRAMPLE.size).toFixed(4)});
#else
  vec2 q = (g - vec2(${TRAMPLE.d.toFixed(2)}, ${(SPOT + TRAMPLE.z).toFixed(2)})) / ${TRAMPLE.size.toFixed(1)};
#endif
  vec4 tk = vec4(.5, .5, 1., 0.);
  if (uTrail.x < 0.) { if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) tk = texture2D(uTracks, q); }
  else {
#ifdef REAL
    float back = uTrail.x - g.y;
#else
    float back = mod(uTrail.x - g.y, 320.);
#endif
    float cell = g.y / ${(320 / 470).toFixed(6)}, sd = mod(floor(cell), 2.) * 2. - 1.; vec2 b = vec2((g.x - uTrail.y) - sd * .1, (fract(cell) - .5) * ${(320 / 470).toFixed(6)}) / .4 * vec2(sd, 1.) + .5;
    if (back > .12 && back < 70. && b.x > 0. && b.x < 1. && b.y > 0. && b.y < 1.) { tk = texture2D(uBoot, b); tk.x = .5 + (tk.x - .5) * sd; tk.a = .4; } }
  float road = (1. - off) * .72, pk = 1. - .75 * tk.a;
  gSlope = mix((as.xy - .5) * 2.4 * .5, ((s1.xy - .5) * 2.4 * .55 * (1. - road) * pk + (s2.yx - .5) * 2.4 * .27 * off * pk + (s3.xy - .5) * 2.4 * .95 * bank), gSnow) + (tk.xy - .5) * 3.2 * .8 * gSnow;
  gAo = mix(mix(.75, 1., as.z), mix(.84, 1., smoothstep(.2, .62, s1.z)) * mix(1., mix(.62, 1., smoothstep(.15, .7, s3.z)), bank) * mix(.42, 1., tk.z), gSnow);
  for (int i = 0; i < ${BLOBS}; i++) { vec4 b = uBlob[i]; if (b.z <= 0.) continue; vec2 e = (vWo.xz - b.xy) / b.zw; float d = dot(e, e); gAo *= 1. - .66 * exp(-d * (.55 + d * .8)); }
  vec3 asph = mix(vec3(.016, .018, .021), vec3(.135, .134, .136), as.z * as.z) * (.7 + .75 * as.w) * mix(1.3, .62, uWet);
  asph = mix(asph, vec3(.17, .175, .18), (1. - uWet) * .4 * n);
  float dash = step(fract(g.y / 12.), .28) * (1. - smoothstep(.06, .09, mid)) * step(.01, centre), edge = (1. - smoothstep(.045, .07, abs(a - 3.2))) * step(fract(g.y / 3.), .72);
  vec3 paint = vec3(.6);
#ifdef REAL
  dash *= step(vBlank, .02); edge *= step(.01, centre); if (uYellow > .5) paint = mix(paint, vec3(.62, .40, .045), step(mid, .3));
#endif
  asph = mix(asph, paint, max(dash, edge) * (.25 + .7 * st) * (.55 + .45 * as.z));
  float dirt = exp(-max(0., a - 3.3) / .75) * .55 * (1. - uSnow * .55) * (.45 + fine) + (1. - off) * .2;
  vec3 sn = mix(vec3(.85, .89, .94), vec3(.40, .385, .37), clamp(dirt, 0., .72)) * (.95 + .09 * n);
  float bare = 0.; vec3 soil = vec3(0.); gRough = mix(.86, .5, tr * road);
  // Thin snow lets last year's grass through, first where the wind and the sun take it away. In deep snow none of this is computed
  if (uDepth < .5) {
    float tuft = texture2D(uN, g * vec2(.93, .809375)).g, spot = texture2D(uN, g * vec2(.061, .05625) + .3).r, field = texture2D(uN, g * vec2(.029, .028125) + .2).r, broad = texture2D(uN, g * vec2(.017, .01875) + .6).b;
    // two copies of the picture at different angles hide the repeat; lighter blades are the higher ones
    vec3 grass = mix(texture2D(uGrass, g * .4).rgb, texture2D(uGrass, vec2(g.x * .26875 - g.y * .184375, g.x * .184375 + g.y * .26875) + .37).rgb, smoothstep(.40, .60, texture2D(uN, g * vec2(.111, .109375)).r)); float hb = clamp(sqrt(dot(grass, vec3(.3, .59, .11))) * 1.7 - .06, 0., 1.);
    grass = grass * 2. / (1. + 1.5 * grass) * mix(vec3(.80, .92, .70), vec3(1.16, 1.0, .84), smoothstep(.3, .7, spot)) * (.72 + .5 * tuft) * mix(1., .66, uWet);
    grass *= mix(vec3(1.12, 1.03, .92), vec3(.50, .55, .46), smoothstep(.42, .74, field * .7 + spot * .3)); // heather, moss, hollows
    // gravel along the asphalt and in the lay-by, with puddles when it is wet
#ifdef REAL
    float bay = 0.;
#else
    float bay = g.x < 0. ? (1. - smoothstep(8., 12.5, abs(g.y - ${SPOT.toFixed(1)}) + (n - .5) * 4.)) * (1. - smoothstep(6.7, 8.1, a + (spot - .5) * 2.6 + (tuft - .5))) : 0.;
#endif
    float grit = max((1. - smoothstep(4.1, 5.1, a + (n - .5) * 1.5 + (fine - .5) * .8)), bay);
    vec4 g2 = texture2D(uAsphT, g.yx * .390625); float peb = max(as.z, g2.z * .92), low = texture2D(uN, g * vec2(.19, .1875) + .11).r * .62 + texture2D(uN, g * vec2(.53, .53125) + .4).r * .38 + (peb - .5) * .05, pud = uWet * bay * smoothstep(.66, .70, low) * smoothstep(.9, 1., off) * smoothstep(.972, .99, vLevel); // water lies only where it is level
    vec3 grav = mix(vec3(.028, .025, .021), vec3(.27, .25, .225), peb * peb) * (.62 + .55 * fine) * mix(1., .55, uWet) * mix(1., .5, uWet * bay * smoothstep(.52, .67, low));
    float left = .012 + .15 * smoothstep(.36, .82, spot) + .055 * tuft + mix(.085 * hb, .05 * peb + .07 * fine, grit) + .03 * s1.z - .10 * smoothstep(.35, .85, broad) * smoothstep(6., 10., a) - uDepth * (1. + 2.2 * bank);
    bare = off * max(smoothstep(-.014, .016, left), 1. - smoothstep(.0, .025, uDepth));
    grit *= smoothstep(.0, .35, 1. - smoothstep(.30, .72, hb) * (1. - bay * .8) * smoothstep(3.9, 4.7, a)); soil = mix(mix(grass, grav, grit), vec3(.020, .021, .022), pud);
#ifdef REAL
    grit = mix(grit, .4, kerb); soil = mix(soil, vec3(.21, .206, .196) * (.7 + .55 * fine) * (.75 + .5 * n) * mix(1., .6, uWet), kerb);
#endif
    sn = mix(sn, sn * vec3(.80, .81, .82), smoothstep(-.07, .0, left) * (1. - few * .5)); // the last snow is thin and grey at its edges
    float k = bare * gSnow, sh = 1.; for (int i = 0; i < ${BLOBS}; i++) { vec4 b = uBlob[i]; if (b.z <= 0.) continue; vec2 e = (vWo.xz - b.xy) / b.zw; float d = dot(e, e); sh *= 1. - .6 * exp(-d * (.55 + d * .8)); }
    gAo = mix(gAo, mix(1., .72, (1. - smoothstep(.0, .05, left)) * (1. - pud)) * mix(.62, 1., mix(hb, peb, grit)) * sh, k);
    gSlope = mix(gSlope, ((as.xy - .5) * 1.7 + (g2.yx - .5) * 1.5) * grit * (1. - pud) + vec2(tuft - .5) * .25 * (1. - grit), k);
    gRough = mix(gRough, mix(mix(.95, mix(.9, .55, uWet), grit), .06, pud), bare);
  }
  diffuseColor.rgb *= mix(asph, mix(sn, soil, bare), gSnow);
  gRough = mix(mix(.72, .17, uWet * (.5 + .5 * n)), gRough, gSnow); gSnow *= 1. - bare;
#ifdef REAL
  vec3 face = cross(dFdx(vWo), dFdy(vWo)); vec2 wx = vec2(dFdx(g.y), 0.), wy = vec2(dFdy(g.y), 0.); gWall = step(.5, kerb) * step(4.64, a) * step(abs(face.y), .4 * length(face));
  if (gWall > .5) { // the side of a bridge: an upright strip of concrete, its lower part stands back in the shade
    float down = clamp((a - 4.65) / .03, 0., 1.), cap = few * (1. - smoothstep(.07, .13, down + (fine - .5) * .06)), low = smoothstep(.40, .44, down);
    vec3 beton = vec3(.30, .295, .28) * (.74 + .5 * textureGrad(uN, vec2(g.y * .043, down * .21), wx * .043, wy * .043).g) * (.86 + .28 * textureGrad(uN, vec2(g.y * .53, down * .037), wx * .53, wy * .53).r) * mix(1., .72, uWet) * mix(1., .34, low);
    diffuseColor.rgb = mix(beton, sn, cap); gSnow = cap; gRough = .88; gSlope = vec2(0.); gAo = mix(1., .8, low);
  }
#endif
  }
#endif
${real?.land ?? ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <normal_fragment_maps>', `
#ifdef REAL
{ float soft = (1. - smoothstep(20., 140., length(vViewPosition))); vec3 b = (vEx * gLandSlope.x + vEz * gLandSlope.y) * gLand;
#ifdef ROAD
  vec3 upright = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  b += (vRx * gSlope.x + vRz * gSlope.y) * (1. - gLand); if (gWall > .5) normal = normalize(upright);
#endif
  normal = normalize(normal - b * soft); }
#else
{ vec3 tx = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz), tz = normalize((viewMatrix * vec4(0., 0., 1., 0.)).xyz); normal = normalize(normal - (tx * gSlope.x + tz * gSlope.y) * (1. - smoothstep(20., 140., length(vViewPosition)))); }
#endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix(vec3(.55, .70, .92) * gAo, vec3(1.), gAo); reflectedLight.indirectSpecular *= gAo * gAo; reflectedLight.directDiffuse *= .7 + .3 * gAo;
#ifdef REAL
for (int i = 0; i < 4; i++) { vec4 b = uPost[i]; if (b.w <= 0.) continue; vec3 e = b.xyz - vWo; float h2 = e.y * e.y, r2 = dot(e, e); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .76, .5) * b.w * h2 * h2 / (r2 * r2) * (.6 + .4 * gAo) * (1. - smoothstep(6., 16., length(e.xz))); }
reflectedLight.directDiffuse += diffuseColor.rgb * gLamp * (.5 + .5 * gAo);
#else
for (int i = 0; i < 4; i++) { vec4 b = uLamp[i]; if (b.w <= 0.) continue; float dz = mod(vG.y - b.z + 160., 320.) - 160.; vec2 e = vec2(vG.x - b.x, dz); float h2 = b.y * b.y, r2 = dot(e, e) + h2; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .76, .5) * b.w * h2 * h2 / (r2 * r2) * (.6 + .4 * gAo) * (1. - smoothstep(6., 16., length(e))); }
#endif`)
      .replace('#include <opaque_fragment>', `
{ // single crystals that catch the light and change as the eye moves
  vec3 vd = normalize(vViewPosition); float w = texture2D(uN, vG * 3.1 + vd.xy * .35).a * texture2D(uN, vG * 4.7 - vd.yx * .5).a;
  outgoingLight += outgoingLight * smoothstep(.88, .98, w) * gSnow * 4.5 * uGlint * (1. - smoothstep(2.5, 22., length(vViewPosition))); }
#include <opaque_fragment>`);
  };
  return { mat, u };
}

/** Lamps a few metres away would burn a white hole into the wet road: for them the film of water is less of a mirror than for the sky. */
const LIGHTS = ShaderChunk.lights_fragment_begin.replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', 'float wetR = material.roughness; material.roughness = max(wetR, .36);\n$&').replace('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )', 'material.roughness = wetR;\n$&');
interface Plant { name: string; n: number; d0: number; d1: number; pow: number; s0: number; s1: number; cast: boolean }
export class Land {
  root = new Group();
  tiles = new Group();
  gm = groundMat();
  sign: Mesh | null = null; private plates: Group | null = null;
  /** there is something to tell on the blue road sign; without distances ahead no sign stands there */
  told = true; tell(v = this.told): void { this.told = v; if (this.plates) this.plates.visible = v && !flat; }
  /** lamp heads in tile coordinates */
  lamps: Vector3[] = [];
  lampGlass: MeshStandardMaterial | null = null;
  sway = { value: 0 };
  private glows: Sprite[] = []; private posts: Object3D[] = [];
  /** the globe of Nordkapp and the railing at the cliff; stands still in the scene, only at the end of the way */
  cape = new Group();
  constructor() { this.root.add(this.tiles); }
  /** What stands beside every road in the north, real or drawn: trees, poles, rails, the sign, a lamp; and the pictures of snow and asphalt close by. Who visits him in a room does not wait for it. */
  private kit: Promise<void> | null = null;
  ready(): Promise<void> { return (this.kit ??= Promise.all([this.unpack(), surfaces().drawn()]).then(() => {}).catch((e) => { this.kit = null; throw e; })); }
  /** The drawn road and the forest beside it. They stand in for a real place that does not come, and make the plateau at the end of the way. */
  private made: Promise<void> | null = null; done = false;
  grow(): Promise<void> { return (this.made ??= this.ready().then(() => this.pave()).then(() => this.plant()).then(() => { this.done = true; this.place(flat, this.grown[0], this.grown[1]); }).catch((e) => { this.made = null; throw e; })); }
  private async pave(): Promise<void> {
    if (this.tiles.children.length) return; await task(); const g = tile(); for (const k of [-1, 0, 1]) { const m = new Mesh(g, this.gm.mat); m.position.z = k * L; m.receiveShadow = true; this.tiles.add(m); } await task();
  }
  private async unpack(): Promise<void> {
    const g = await best('props'), by = new Map<string, Mesh>(); if (this.props) return; g.scene.updateMatrixWorld(true); meshes(g.scene, (m) => { by.set(m.name, m); });
    for (const n of ['snow_pole', 'guard_rail', 'road_sign']) { const m = by.get(n); if (m) { thawCaps(m); await task(); } }
    this.sign = by.get('road_sign_face') ?? null; this.lampO = this.post(); this.power(this.on); this.props = by;
  }
  /** T: metres travelled; the road centre comes to x = cx at z = 0 */
  move(T: number, cx: number): void { const z = mod(T); this.root.position.set(cx - roadX(z), -roadY(z), -z); for (const p of this.parts) p.m.visible = !flat && p.m.count > 0 && Math.abs(p.z - z) < p.far; }
  /** What grows here: thinner towards the north; and the plateau at the end of the way. */
  place(goal: boolean, spruce: number, birch: number): void {
    flat = goal; this.gm.u.uFlat.value = goal ? 1 : 0; this.cape.visible = goal; for (const o of this.posts) o.visible = !goal; this.tell();
    for (const p of this.parts) if (p.tree) p.m.count = Math.round(p.all * (p.tree === 'birch' ? birch : spruce));
    this.grown = [spruce, birch]; this.thin();
  }

  /** pieces of forest along the road; those behind the camera or too far away are not drawn */
  private parts: { m: InstancedMesh; z: number; far: number; all: number; tree: '' | 'spruce' | 'birch' }[] = [];
  private spread(src: Mesh, list: Matrix4[], cast: boolean, sway: boolean, far = 1e4, tree: '' | 'spruce' | 'birch' = ''): void {
    if (sway) this.windy(src.material as MeshStandardMaterial);
    const step = far < 1e3 ? 40 : L, by = new Map<number, Matrix4[]>(), off = new Matrix4();
    for (const x of list) { const k = Math.min(L / step - 1, Math.floor(x.elements[14] / step)); by.set(k, [...(by.get(k) ?? []), x]); }
    for (const [k, part] of by) for (const t of [-1, 0, 1]) {
      const im = new InstancedMesh(src.geometry, src.material as Material, part.length); off.makeTranslation(0, 0, t * L);
      part.forEach((x, i) => im.setMatrixAt(i, new Matrix4().multiplyMatrices(off, x)));
      im.castShadow = cast; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
      this.root.add(im); this.parts.push({ m: im, z: (k + 0.5) * step + t * L, far, all: part.length, tree });
    }
  }
  private windy(mat: MeshStandardMaterial): void {
    if (mat.userData.windy) return;
    mat.userData.windy = true; const w = this.sway;
    mat.alphaToCoverage = mat.alphaTest > 0 || mat.transparent; mat.transparent = false; if (mat.alphaTest === 0) mat.alphaTest = 0.4; mat.side = DoubleSide;
    mat.onBeforeCompile = (s) => {
      thawTree(s); s.uniforms.uSway = w;
      // hanging twigs cover a part of each point instead of being cut out: a haze, not leaves
      s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', 'if (vMapUv.x > .373 && vMapUv.x < .4945) { if (diffuseColor.a < .06) discard; } else {\n#include <alphatest_fragment>\n}');
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uSway;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{ float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .37, k = position.y * position.y * .0011; transformed.x += sin(uSway + ph) * k; transformed.z += cos(uSway * .83 + ph * 1.7) * k * .7; }
#endif`);
    };
  }
  private async plant(): Promise<void> {
    const by = this.props!, r = rng(7);
    const at = (x: number, y: number, z: number, ry: number, s = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ry), new Vector3(s, s, s));
    const q = lite ? 0.5 : 1;
    const P: Plant[] = [
      { name: 'spruce_a', n: 62 * q, d0: 9.5, d1: 46, pow: 1.5, s0: 0.75, s1: 1.45, cast: !lite }, { name: 'spruce_b', n: 58 * q, d0: 9, d1: 46, pow: 1.4, s0: 0.7, s1: 1.4, cast: !lite },
      { name: 'birch', n: 22 * q, d0: 8.4, d1: 30, pow: 1.3, s0: 0.8, s1: 1.2, cast: !lite }, { name: 'spruce_far', n: 760 * q, d0: 34, d1: 155, pow: 0.9, s0: 0.85, s1: 1.7, cast: false }, { name: 'rock_snow', n: 16, d0: 7.6, d1: 30, pow: 1.4, s0: 0.6, s1: 1.7, cast: false },
    ];
    for (const p of P) {
      const src = by.get(p.name); if (!src) continue;
      if (p.name === 'rock_snow') thawRock(src);
      const list: Matrix4[] = [];
      let guard = 0;
      while (list.length < p.n && guard++ < 9000) {
        const z = r() * L, side = r() < 0.5 ? -1 : 1, d = side * (p.d0 + (p.d1 - p.d0) * r() ** p.pow);
        if (side < 0 && Math.abs(z - SPOT) < 17 && -d < 13.5) continue; // the lay-by stays open
        if (fbm((d + 200) / 26, z / 32, 16, L / 32, 2, 77) < 0.4 && p.name !== 'spruce_far' && r() < 0.8) continue; // clearings
        const x = roadX(z) + d;
        list.push(at(x, ground(x, z) - 0.12, z, r() * 6.283, p.s0 + (p.s1 - p.s0) * r()));
      }
      this.spread(src, list, p.cast, p.name !== 'rock_snow', p.name === 'spruce_far' ? 340 : p.name === 'rock_snow' ? 140 : 190, p.name === 'rock_snow' ? '' : p.name === 'birch' ? 'birch' : 'spruce');
    }
    // orange poles that show the plough where the road is, every 40 m on both sides
    const poles: Matrix4[] = [], pole = by.get('snow_pole');
    for (let z = 10; z < L; z += 40) for (const s of [-1, 1]) { const d = s * (s < 0 && Math.abs(z - SPOT) < 19 ? 8.3 : 4.95), x = roadX(z) + d; poles.push(at(x, ground(x, z) - 0.1, z, r() * 6, 1)); }
    if (pole) this.spread(pole, poles, true, false, 190);
    const rail = by.get('guard_rail');
    if (rail) { const b = rail.geometry; b.computeBoundingBox(); const len = Math.max(b.boundingBox!.max.z - b.boundingBox!.min.z, b.boundingBox!.max.x - b.boundingBox!.min.x), alongX = b.boundingBox!.max.x - b.boundingBox!.min.x > 1.5, list: Matrix4[] = []; for (let z = 236; z < 292; z += len) { const x = roadX(z) - 4.75; list.push(at(x, roadY(z), z, Math.atan(slopeX(z)) + (alongX ? Math.PI / 2 : 0))); } this.spread(rail, list, false, false, 200); }
    // the blue sign beyond Yura, facing the drivers who come up behind him
    const post = by.get('road_sign'), face = by.get('road_sign_face');
    if (post && face) {
      const z = SPOT + 9.5, x = roadX(z) - 8.4, g = new Group();
      for (const k of [-1, 0, 1]) { const s = post.clone(), f = face.clone(); s.castShadow = true; f.material = (face.material as Material); const o = new Group(); o.add(s, f); o.position.set(x, ground(x, z) - 0.15, z + k * L); o.rotation.y = Math.PI - 0.2; g.add(o); }
      this.root.add(g); this.plates = g; this.tell();
    }
    this.lamp(); this.tufts(at);
    // the end of the way: the steel globe a few steps behind him and a railing along the cliff
    const globe = by.get('nordkapp_globe');
    if (globe) { const m = globe.clone(); m.castShadow = m.receiveShadow = true; m.position.set(-2.9, PLATEAU - 0.02, 13.5); m.rotation.y = 0.35; this.cape.add(m); m.traverse((o) => { if (o instanceof Mesh) o.material = this.flood(o.material as MeshStandardMaterial); }); }
    const iron = new MeshStandardMaterial({ color: new Color('#59626c'), roughness: 0.6, metalness: 0.5 }), n = 26;
    const a = new InstancedMesh(new BoxGeometry(0.07, 1.15, 0.07), iron, n), b = new InstancedMesh(new BoxGeometry(2.42, 0.05, 0.05), iron, n * 2);
    for (let i = 0; i < n; i++) { const x = (i - n / 2) * 2.4, z = EDGE - 4.2 + 1.2 * Math.sin(x * 0.09 + 1); a.setMatrixAt(i, at(x, PLATEAU + 0.55, z, 0)); for (const k of [0, 1]) b.setMatrixAt(i * 2 + k, at(x + 1.2, PLATEAU + 0.6 + k * 0.48, z + 0.05, -0.1 * Math.cos((x + 1.2) * 0.09 + 1))); }
    a.castShadow = b.castShadow = !lite; this.cape.add(a, b); this.cape.visible = false;
  }
  /** At night floodlights in the snow make the steel of the globe glow; the thin bars would take too little light from a real lamp of the scene. */
  private flood(from: MeshStandardMaterial): MeshStandardMaterial {
    const m = (this.beacon = from.clone()); m.emissive.set('#ffd7a0'); m.emissiveIntensity = 0; m.customProgramCacheKey = () => 'flood';
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtO, vNoO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAtO = position; vNoO = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtO, vNoO;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= smoothstep(1.68, 1.82, vAtO.y) * mix(1.25, .6, clamp(vAtO.y / 6., 0., 1.)) * (.34 + .66 * max(0., dot(normalize(vNoO), normalize(vec3(vAtO.x, -vAtO.y * .5, vAtO.z)))));');
    };
    return m;
  }
  /** the steel of the globe: its glow follows the darkness */
  beacon: MeshStandardMaterial | null = null;
  /** Dry grass along the road. It stands out of thin snow and drowns in deep snow. */
  private tufts(at: (x: number, y: number, z: number, ry: number, s?: number) => Matrix4): void {
    const r = rng(23), cards = lite ? 2 : 3, p: number[] = [], u: number[] = [], nn: number[] = [], ix: number[] = [], S = 0.8;
    for (let k = 0; k < cards; k++) { const a = (k * Math.PI) / cards, c = (Math.cos(a) * S) / 2, s = (Math.sin(a) * S) / 2, b = k * 4; p.push(-c, 0, -s, c, 0, s, c, S, s, -c, S, -s); u.push(0, 0, 1, 0, 1, 1, 0, 1); nn.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const mat = new MeshStandardMaterial({ map: pic('tufts'), alphaTest: 0.36, side: DoubleSide, roughness: 0.95 }); mat.alphaToCoverage = true;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uSway: this.sway, uDepth: lying.depth, uLoad: lying.load, uWet: this.gm.u.uWet, uN: { value: noiseTex() } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell; varying float vUp; varying vec2 vAt; uniform float uSway, uDepth;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((uv.x + aCell) * .25, 1. - uv.y);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
vUp = uv.y; vAt = instanceMatrix[3].xz; { float ph = vAt.x * 1.3 + vAt.y * .9, k = uv.y * uv.y * .05; transformed.x += sin(uSway * 1.9 + ph) * k; transformed.z += cos(uSway * 1.6 + ph * 1.4) * k; transformed.y -= uDepth * .72 / max(.2, length(instanceMatrix[1].xyz)); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; varying vec2 vAt; uniform float uLoad, uWet; uniform sampler2D uN;')
        .replace('#include <map_fragment>', `#include <map_fragment>
{ float v = texture2D(uN, vAt * .37).r; diffuseColor.rgb *= mix(.30, 1.05, smoothstep(.0, .55, vUp)) * mix(vec3(.86, .95, .74), vec3(1.12, 1.0, .88), v) * mix(1., .72, uWet);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .83, .90), .8 * smoothstep(.35, .75, uLoad * .9 + texture2D(uN, vMapUv * vec2(9., 5.) + vAt).g * .5 - .25)); }`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(u), 2)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix);
    const step = 40, by = Array.from({ length: L / step }, () => [] as { m: Matrix4; c: number }[]);
    for (let n = 0, guard = 0; n < (lite ? 700 : 2600) && guard < 30000; guard++) {
      const z = r() * L, side = r() < 0.5 ? -1 : 1, d = side * (4.55 + 24 * r() ** 2.1);
      if (side < 0 && Math.abs(z - SPOT) < 13 && -d < 7.4 + r()) continue; // the lay-by is driven over
      if (vnoise((d + 200) / 2.2, z / 2, 256, L / 2, 61) * 0.6 + vnoise((d + 200) / 7, z / 8, 64, L / 8, 62) * 0.4 < 0.47) continue; // they grow in groups
      const x = roadX(z) + d; by[Math.min(by.length - 1, Math.floor(z / step))].push({ m: at(x, ground(x, z) - 0.05, z, r() * 6.283, 0.55 + 0.75 * r() ** 1.5), c: Math.floor(r() * 4) }); n++;
    }
    by.forEach((list, k) => { for (const t of [-1, 0, 1]) {
      if (!list.length) continue;
      const geo = g.clone(); geo.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(list.map((x) => x.c)), 1));
      const im = new InstancedMesh(geo, mat, list.length), off = new Matrix4().makeTranslation(0, 0, t * L); list.forEach((x, i) => im.setMatrixAt(i, new Matrix4().multiplyMatrices(off, x.m)));
      im.receiveShadow = true; im.computeBoundingSphere(); this.root.add(im); this.parts.push({ m: im, z: (k + 0.5) * step + t * L, far: lite ? 62 : 95, all: list.length, tree: '' });
    } });
  }
  /** One street lamp; its arm points to +X, the road. */
  private post(): Group {
    const steel = new MeshStandardMaterial({ color: new Color('#6b737c'), roughness: 0.55, metalness: 0.6 }), glass = (this.lampGlass = new MeshStandardMaterial({ color: 0xffffff, emissive: new Color('#ffd9a0'), emissiveIntensity: 0 }));
    const rod = (r0: number, r1: number, h: number) => { const g = new BufferGeometry(), n = 10, p: number[] = [], nn: number[] = [], ix: number[] = []; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832; for (const [y, r] of [[0, r0], [h, r1]]) { p.push(Math.cos(a) * r, y, Math.sin(a) * r); nn.push(Math.cos(a), 0, Math.sin(a)); } if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nn), 3)); g.setIndex(ix); return g; };
    const o = new Group(), pole = new Mesh(rod(0.09, 0.06, 7.4), steel), arm = new Mesh(rod(0.045, 0.045, 1.9), steel), head = new Mesh(rod(0.13, 0.16, 0.55), steel), lens = new Mesh(rod(0.12, 0.12, 0.42), glass), g = glow(3.4, '#ffd9ab');
    arm.rotation.z = -1.42; arm.position.y = 7.35; head.rotation.z = -1.5; head.position.set(1.75, 7.64, 0); lens.rotation.z = -1.5; lens.position.set(1.82, 7.57, 0); lens.scale.set(0.6, 1, 0.8);
    g.position.set(1.95, 7.5, 0); o.add(pole, arm, head, lens, g); this.glows.push(g); return o;
  }
  private lamp(): void {
    // the first lamp lights Yura from the front, the others lead the eye along the road
    for (const dz of [-1.5, 38, 78, -44]) {
      const z = SPOT + dz, d = dz === -1.5 ? -8.2 : -6.6, x = roadX(z) + d, y = ground(x, z) - 0.2;
      for (const k of [-1, 0, 1]) {
        const o = this.lampO!.clone(); o.position.set(x, y, z + k * L); o.traverse((q) => { if ((q as Sprite).isSprite) this.glows.push(q as Sprite); }); this.root.add(o); this.posts.push(o);
      }
      this.lamps.push(new Vector3(x + 1.95, y + 7.5, z)); this.gm.u.uLamp.value[this.lamps.length - 1].set(d + 1.95, 7.3, z, 0);
    }
  }
  /** A tree, rock or pole of the forest for somebody else; its material moves in the wind and carries the snow of today. */
  prop(name: string): Mesh | null { const m = this.props?.get(name) ?? null; if (m && /spruce|birch/.test(name)) this.windy(m.material as MeshStandardMaterial); return m; }
  private lampO: Group | null = null;
  /** One more street lamp for somebody else; it burns together with mine. */
  lantern(): Group | null { const o = this.lampO?.clone() ?? null; o?.traverse((x) => { x.visible = true; }); return o; }
  /** One more sign with the distances, seen by those who go along +Z; its posts are its own, they can be as long as the ground there wants them. */
  signpost(): Group | null { const a = this.props?.get('road_sign'), f = this.sign; if (!a || !f) return null; const g = new Group(), o = new Group(), s = a.clone(); s.geometry = a.geometry.clone(); s.castShadow = true; o.add(s, f.clone()); o.rotation.y = Math.PI - 0.2; g.add(o); return g; }
  /** what bends the trees in the wind */
  get breeze(): { value: number } { return this.sway; }
  private props: Map<string, Mesh> | null = null; private woods: { m: InstancedMesh; all: number; tree: 'spruce' | 'birch' }[] = []; private woodG: Group | null = null; private grown = [1, 1];
  /** The trees behind the road of the filling station, which has a ground of its own. */
  wood(): Group {
    if (this.woodG || !this.props) return this.woodG ?? new Group();
    const g = (this.woodG = new Group()), r = rng(31), q = lite ? 0.5 : 1;
    const list: [string, 'spruce' | 'birch', number, number, number, number, number][] = [['spruce_a', 'spruce', 46, 28.6, 48, 0.75, 1.4], ['spruce_b', 'spruce', 46, 28.6, 48, 0.7, 1.35], ['birch', 'birch', 18, 27.8, 40, 0.8, 1.2], ['spruce_far', 'spruce', 330, 38, 82, 0.9, 1.8]];
    for (const [name, tree, n, x0, x1, s0, s1] of list) {
      const src = this.props.get(name); if (!src) continue; this.windy(src.material as MeshStandardMaterial);
      const all = Math.round(n * q), m = new InstancedMesh(src.geometry, src.material as Material, all), e = new Matrix4(), up = new Vector3(0, 1, 0), far = name === 'spruce_far';
      for (let i = 0; i < all; i++) {
        const x = x0 + (x1 - x0) * r() ** 1.3, z = (far ? -70 : -34) + (far ? 210 : 112) * r(), s = s0 + (s1 - s0) * r(), y = -0.25 + Math.min(1.4, Math.max(0, x - 27) * 0.06) * (0.8 + 0.2 * Math.sin(z * 0.13));
        m.setMatrixAt(i, e.compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, r() * 6.283), new Vector3(s, s, s)));
      }
      m.computeBoundingSphere(); g.add(m); this.woods.push({ m, all, tree });
    }
    this.thin(); return g;
  }
  private thin(): void { for (const w of this.woods) w.m.count = Math.round(w.all * this.grown[w.tree === 'birch' ? 1 : 0]); }
  private on = 0;
  /** The lamp that stands closest is a real light with shadows, the others only colour the snow under them. Returns its place in the scene. */
  near(z0: number, out: Vector3): Vector3 | null {
    let best = -1, bd = 1e9, bz = 0;
    this.lamps.forEach((p, i) => { const dz = ((((p.z - z0 + 160) % L) + L) % L) - 160; if (Math.abs(dz) < bd) { bd = Math.abs(dz); best = i; bz = dz; } });
    this.gm.u.uLamp.value.forEach((v, i) => { v.w = i === best || flat ? 0 : 0.62 * this.on; });
    return best < 0 ? null : out.set(this.lamps[best].x + this.root.position.x, this.lamps[best].y + this.root.position.y, bz);
  }
  /** 0..1: how much the lamps are on */
  power(k: number): void { this.on = k; if (this.lampGlass) this.lampGlass.emissiveIntensity = 9 * k; for (const g of this.glows) { g.material.opacity = 0.75 * k; g.visible = k > 0.02; } }
}
export const isMesh = (o: Object3D): o is Mesh => (o as Mesh).isMesh === true;
