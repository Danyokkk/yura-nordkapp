// Snow that comes and goes with the real weather of the last days: on branches, rocks and the car. The pictures on the models are snowy, here it melts.
import { BufferAttribute, ImageLoader, RepeatWrapping, SRGBColorSpace, Texture, type Material, type Mesh, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three';
import { lite } from './gl.ts';
import { noiseTex } from './noise.ts';

/** load: snow on branches 0..1; depth: snow on the ground in metres */
export const lying = { load: { value: 1 }, depth: { value: 0.3 } };

/** Pictures of what the snow hides. Each is loaded when the weather uncovers it, not before. */
type Pic = 'spruce' | 'birch' | 'grass' | 'tufts';
const pics = new Map<Pic, { t: Texture; p: Promise<void> | null }>();
export function pic(n: Pic): Texture {
  let x = pics.get(n);
  if (!x) { x = { t: Object.assign(new Texture(), { flipY: n === 'tufts', colorSpace: SRGBColorSpace, anisotropy: n === 'grass' && !lite ? 8 : 4 }), p: null }; if (n === 'grass') x.t.wrapS = x.t.wrapT = RepeatWrapping; pics.set(n, x); }
  return x.t;
}
function need(n: Pic): void {
  pic(n); const x = pics.get(n)!;
  x.p ??= new ImageLoader().loadAsync(`/img/scene/${n}${n === 'grass' && lite ? '-lite' : ''}.webp?v=${__BUILD__}`).then((i) => { x.t.image = i; x.t.needsUpdate = true; }).catch(() => { x.p = null; });
}
/** called with every new state of the weather */
export function lie(load: number, depth: number): void { lying.load.value = load; lying.depth.value = depth; }
/** Asks for the pictures of the landscape that this weather uncovers; the figure on the map does without them. Ready when they have arrived. */
export function uncover(): Promise<unknown> {
  need('tufts'); if (lying.load.value < 0.97) { need('spruce'); need('birch'); } if (lying.depth.value < 0.42) need('grass');
  return Promise.all([...pics.values()].map((x) => x.p));
}
const COMMON = `uniform float uLoad, uDepth; uniform sampler2D uN; float lum3(vec3 c) { return dot(c, vec3(.3, .59, .11)); }`;
const add = (s: WebGLProgramParametersWithUniforms) => { Object.assign(s.uniforms, { uLoad: lying.load, uDepth: lying.depth, uN: { value: noiseTex() } }); };

/** Trees: patches of snow stay the longer, the more there was. The atlas from left to right: trunks, birch twigs, spruce branches, whole trees for the distance. */
export function thawTree(s: WebGLProgramParametersWithUniforms): void {
  add(s); s.uniforms.uBare = { value: pic('spruce') }; s.uniforms.uTwig = { value: pic('birch') }; // the same branches without snow, drawn needle by needle
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTree;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTree = vec2(0.);\n#ifdef USE_INSTANCING\nvTree = instanceMatrix[3].xz * .37;\n#endif');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vTree; uniform sampler2D uBare, uTwig; ${COMMON}`).replace('#include <map_fragment>', `
{ vec4 t = texture2D(map, vMapUv);
  if (vMapUv.x > .373) {
    vec2 q = vMapUv + vTree; float m = texture2D(uN, q * vec2(3.1, 2.3)).r * .7 + texture2D(uN, q * vec2(9., 7.)).g * .3, keep = smoothstep(-.1, .1, uLoad * 1.2 - .1 - m), l = lum3(t.rgb);
    if (vMapUv.x < .4945) { // thin twigs stay visible far away: small copies of the picture get more weight
      vec2 e = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * vec2(2048., 1024.); vec4 b = texture2D(uTwig, vec2((vMapUv.x - ${(763 / 2048).toFixed(6)}) / ${(249 / 2048).toFixed(6)}, vMapUv.y));
      b.a = min(1., b.a * (1. + .16 * max(0., log2(max(e.x, e.y))))); t.a = smoothstep(.3, .6, t.a); t = mix(b, t, keep); }
    else if (vMapUv.x < .8399) { vec4 b = texture2D(uBare, vec2((vMapUv.x - ${(1013 / 2048).toFixed(6)}) / ${(707 / 2048).toFixed(6)}, vMapUv.y)); b.a = min(1., b.a * 1.25); t = mix(b, t, keep); }
    else t.rgb = mix(vec3(.016, .027, .016) * (.45 + 1.5 * sqrt(l)) * (.75 + .5 * texture2D(uN, vMapUv * vec2(23., 17.) + vTree).g), t.rgb, keep);
  }
  diffuseColor *= t; }`);
}

function patch(mat: Material, f: (s: WebGLProgramParametersWithUniforms) => void, key: string): void { mat.onBeforeCompile = f; mat.customProgramCacheKey = () => key; }
let look: { of: unknown; px: Uint8ClampedArray } | null = null;
/** Caps and cushions on signs, poles, railings and around rocks are separate shells of snow. Finds them by their colour and notes for each of their points where it goes when they melt. */
function caps(m: Mesh): void {
  const g = m.geometry, P = g.attributes.position, U = g.attributes.uv, ix = g.index!, n = P.count, W = 1024, H = 512, img = (m.material as MeshStandardMaterial).map!.image as CanvasImageSource;
  if (look?.of !== img) { const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = cv.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, W, H); look = { of: img, px: x.getImageData(0, 0, W, H).data }; }
  const up = Uint32Array.from({ length: n }, (_, i) => i), at = new Map<string, number>(), find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) { const k = `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`, j = at.get(k); if (j === undefined) at.set(k, i); else up[find(i)] = find(j); }
  for (let t = 0; t < ix.count; t += 3) { up[find(ix.getX(t))] = find(ix.getX(t + 1)); up[find(ix.getX(t))] = find(ix.getX(t + 2)); }
  const shells = new Map<number, { c: number[]; lo: number[]; hi: number[] }>();
  for (let t = 0; t < ix.count; t += 3) {
    const f = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)], r = find(f[0]), q = shells.get(r) ?? { c: [], lo: [9, 9, 9], hi: [-9, -9, -9] }; shells.set(r, q);
    const u = (U.getX(f[0]) + U.getX(f[1]) + U.getX(f[2])) / 3, v = (U.getY(f[0]) + U.getY(f[1]) + U.getY(f[2])) / 3, k = (Math.floor(v * H) * W + Math.floor(u * W)) * 4;
    q.c.push(Math.min(look.px[k], look.px[k + 1], look.px[k + 2])); for (const i of f) for (let d = 0; d < 3; d++) { const z = P.getComponent(i, d); q.lo[d] = Math.min(q.lo[d], z); q.hi[d] = Math.max(q.hi[d], z); }
  }
  const to = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const q = shells.get(find(i)); if (!q) continue;
    if (q.c[q.c.length - 1] !== -1) { q.c.sort((a, b) => a - b); q.c = [q.c[q.c.length >> 1], -1]; }
    if (q.c[0] < (q.hi[1] - q.lo[1] < 0.1 ? 175 : 190)) continue;
    const heap = q.lo[1] < 0, mid = (d: number) => (heap || q.hi[d] - q.lo[d] > 0.5 ? P.getComponent(i, d) : (q.lo[d] + q.hi[d]) / 2); // a heap sinks into the ground, a cap shrinks into what it lies on
    to.set([mid(0), q.lo[1] - (heap ? 0.35 : 0.02), mid(2), heap ? 2 : 1], i * 4);
  }
  g.setAttribute('aMelt', new BufferAttribute(to, 4));
}
const melt = (s: WebGLProgramParametersWithUniforms) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMelt; uniform float uLoad, uDepth;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aMelt.w > .5) transformed = mix(aMelt.xyz, transformed, aMelt.w > 1.5 ? smoothstep(.02, .24, uDepth) : smoothstep(.04, .42, uLoad));'); };
/** The snow on signs, poles and railings. */
export function thawCaps(m: Mesh): void { caps(m); patch((m.material = (m.material as Material).clone()), (s) => { add(s); melt(s); }, 'thaw-caps'); }
/** Rocks lose their white caps together with the ground around them. */
export function thawRock(m: Mesh): void {
  caps(m);
  patch((m.material = (m.material as Material).clone()), (s) => {
    add(s); melt(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}`).replace('#include <map_fragment>', `#include <map_fragment>
{ float gone = 1. - smoothstep(-.1, .1, uDepth * 4.2 - .1 - texture2D(uN, vMapUv * 7.).r); vec3 st = mix(vec3(.052, .049, .043), vec3(.150, .145, .130), texture2D(uN, vMapUv * 23.).g) * (.7 + .6 * texture2D(uN, vMapUv * 5.).b);
  diffuseColor.rgb = mix(diffuseColor.rgb, st, smoothstep(.09, .24, lum3(diffuseColor.rgb)) * gone); }`);
  }, 'thaw-rock');
}
/** Bonnet, roof and roof box: the white parts turn into wet paint. */
export function thawCar(root: { traverse(f: (o: any) => void): void }): void {
  root.traverse((o: Mesh) => {
    if (!o.isMesh || o.name !== 'Body' || o.userData.thaw) return;
    o.userData.thaw = true; const mat = (o.material = (o.material as MeshStandardMaterial).clone()) as MeshStandardMaterial, k = o.scale.y, y = o.position.y;
    patch(mat, (s) => {
      add(s);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCar; varying vec3 vFlat;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvCar = vec2(position.y * ${k.toFixed(5)} + ${y.toFixed(5)}, normal.y); vFlat = normalMatrix * (vCar.x > 1.2 ? vec3(0., 1., 0.) : vec3(0., .985, .17));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCar; varying vec3 vFlat; float gWetCar = 0.; ${COMMON}`).replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 c = diffuseColor.rgb; float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), m = texture2D(uN, vMapUv * 9.).r * .75 + texture2D(uN, vMapUv * 31.).g * .25;
  float snow = max(smoothstep(.05, .3, lo) * smoothstep(.45, .2, (hi - lo) / max(hi, .001)), smoothstep(.013, .05, lo) * smoothstep(1.15, 1., abs(c.g - c.b) / max(lo, .01)) * step(max(c.g, c.b) * 1.12, c.r));
  float w = snow * smoothstep(.2, .6, vCar.y) * smoothstep(.76, .82, vCar.x) * (1. - smoothstep(-.1, .1, uLoad * 1.2 - .1 - m));
  diffuseColor.rgb = mix(c, vCar.x > 1.6 || (vCar.x > 1.0 && vCar.x < 1.33) ? vec3(.011, .012, .014) : diffuse * vec3(.235, .0085, .011), w); gWetCar = w; }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .3, gWetCar);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, vCar.x > 1.6 ? nonPerturbedNormal : normalize(vFlat), gWetCar * .9)); // the relief of the snow goes too');
    }, `thaw-car${k.toFixed(3)}`);
  });
}
