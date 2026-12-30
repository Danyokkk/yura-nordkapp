// The sky above him: colours by the real height of the sun, the moon with its real phase, real stars, clouds, hills and the aurora where the oval is now.
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, PerspectiveCamera, PMREMGenerator, Points, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderTarget, type Material, type Texture, type WebGLCubeRenderTarget, type WebGLRenderer } from 'three';
import { stars } from '../core/stars.ts';
import { untouched } from '../core/device.ts';
import type { Cond } from './cond.ts';
import { lite, onBack } from './gl.ts';
import { noiseTex } from './noise.ts';
import { prepare } from './prepare.ts';

export interface Light {
  zen: Color; hor: Color; glow: Color; sun: Color; amb: Color; ground: Color;
  sunI: number; ambI: number; night: number; exposure: number;
}
type Key = [number, string, string, string, string, string, string, number, number, number];
// sun height, zenith, horizon, glow near the sun, sunlight, light of the sky, light from the snow, sun power, sky power, exposure
const KEYS: Key[] = [
  [-18, '#060a17', '#101a2b', '#101a2b', '#a6bcf2', '#7f8dad', '#2f384a', 0, 0.36, 1.35],
  [-11, '#0b162e', '#243852', '#323f62', '#a6bcf2', '#8a9cc0', '#37435a', 0, 0.56, 1.3],
  [-6, '#1a3361', '#6283b0', '#cf9a8e', '#ffb48a', '#8fabda', '#4f648f', 0, 0.98, 1.2],
  [-2, '#2f5aa0', '#a9b9d6', '#ffae7a', '#ff9a5c', '#a6bfec', '#8d97b6', 0.6, 1.5, 1.12],
  [1, '#4377b8', '#cfd3de', '#ffbe85', '#ff9d55', '#b3cbef', '#b9bccb', 4.4, 1.55, 1.04],
  [6, '#4b86cb', '#d6e1ec', '#ffe2bd', '#ffc88c', '#c0d6f3', '#ced4dd', 6.6, 1.6, 0.98],
  [16, '#3f7fd0', '#cfe1f2', '#fff0d8', '#ffeacb', '#c6dbf6', '#d9dfe6', 7.6, 1.75, 0.92],
];
const lerpC = (a: string, b: string, t: number) => new Color(a).lerp(new Color(b), t);
export function lightOf(c: Cond): Light {
  let i = 1; const s = c.sun.alt;
  while (i < KEYS.length - 1 && KEYS[i][0] < s) i++;
  const a = KEYS[i - 1], b = KEYS[i], t = Math.max(0, Math.min(1, (s - a[0]) / (b[0] - a[0]))), n = (k: 7 | 8 | 9) => a[k] + (b[k] - a[k]) * t;
  const L: Light = {
    zen: lerpC(a[1], b[1], t), hor: lerpC(a[2], b[2], t), glow: lerpC(a[3], b[3], t), sun: lerpC(a[4], b[4], t), amb: lerpC(a[5], b[5], t), ground: lerpC(a[6], b[6], t),
    sunI: n(7), ambI: n(8), exposure: n(9), night: Math.max(0, Math.min(1, (-4 - s) / 7)),
  };
  // clouds take the colour and the shadows away
  const k = Math.max(c.cloud ** 1.6, c.fog), y = L.hor.r * 0.3 + L.hor.g * 0.55 + L.hor.b * 0.15, grey = new Color(y, y * 1.03, y * 1.09);
  L.zen.lerp(grey.clone().multiplyScalar(0.78), k * 0.92); L.hor.lerp(grey, k * 0.8); L.glow.lerp(L.hor, k * 0.94);
  L.ground.lerp(L.amb, 0.45 * (1 - L.night)); L.ambI *= 1 + 0.62 * k * (1 - L.night);
  L.sunI *= 1 - 0.95 * k; L.amb.lerp(new Color('#c3cddc'), k * 0.55 * (1 - L.night));
  return L;
}

/** Direction in the scene for a compass azimuth and a height; +Z is the road ahead, its right side is -X. */
export function dir(az: number, alt: number, heading: number, out = new Vector3()): Vector3 {
  const a = ((az - heading) * Math.PI) / 180, e = (alt * Math.PI) / 180;
  return out.set(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uSun, uMoon, uZen, uHor, uGlow, uHill, uSnowy;
uniform float uTime, uCloud, uNight, uAur, uOval, uNorth, uHillH, uFog, uSunUp, uSea, uTrees;
uniform sampler2D uN;
float n1(vec2 p) { return texture2D(uN, p).r; }
vec3 aurora(vec3 d) {
  if (uAur < .01 || d.y < .015) return vec3(0.);
  float ca = cos(uNorth), sa = sin(uNorth), dith = texture2D(uN, gl_FragCoord.xy / 256.).a;
  vec3 col = vec3(0.);
  for (int i = 0; i < STEPS; i++) {
    float f = (float(i) + dith) / float(STEPS), h = 1. + f * 1.55;             // height in units of 100 km
    float y = d.y + .012, tt = (sqrt(y * y * 4060. + 127.4 * h) - y * 63.7) ;  // the Earth curves away: 6370 km
    vec2 p = d.xz * tt; p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);  // x east, y north, 100 km
    float wob = n1(vec2(p.x * .021 + uTime * .0011, .31)) - .5, off = p.y - uOval - 1.6 - wob * 5.;
    float of2 = off - 4.5 + wob * 3., band = exp(-off * off * .16) + .45 * exp(-of2 * of2 * .3);
    vec2 q = vec2(p.x * .05 + wob * .7, p.y * .021 + uTime * .0016);
    float fold = n1(q) , rib = pow(max(0., 1. - abs(2. * fract(fold * 2.6 + p.y * .13) - 1.)), 3.2);
    float rays = .55 + .75 * n1(vec2(p.x * .55 + fold * 1.3 + uTime * .004, p.y * .02));
    float edge = smoothstep(0., .07, f) * exp(-f * 2.5);
    vec3 c = mix(vec3(.12, 1., .48), vec3(.36, .28, .95), smoothstep(.18, .75, f)); c = mix(c, vec3(.95, .2, .42), smoothstep(.7, 1., f) * .6);
    col += c * band * (.16 + rib * rays * 1.5) * edge;
  }
  return col * uAur * 3.4 / float(STEPS) * smoothstep(.015, .11, d.y);
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.), s = max(dot(d, uSun), 0.), az = max(dot(normalize(vec3(d.x, .0001, d.z)), normalize(vec3(uSun.x, .0001, uSun.z))), 0.);
  vec3 c = mix(uHor, uZen, 1. - pow(max(0., 1. - up), 3.4));
  c = mix(c, uGlow, pow(az, 3.) * exp(-up * 5.2) * .85);
  c += uGlow * (pow(s, 24.) * .22 + pow(s, 260.) * .5) * uSunUp;
  c += vec3(1., .95, .86) * smoothstep(.99985, .99994, s) * 6. * uSunUp;
  // the moon: a ball lit by the same sun, so the phase is right by itself
  float md = dot(d, uMoon);
  c += vec3(.5, .62, .85) * (pow(max(md, 0.), 900.) * .5 + pow(max(md, 0.), 60.) * .055) * uNight * step(-.02, uMoon.y);
  float R = .0125, a = acos(clamp(md, -1., 1.));
  if (a < R && uMoon.y > -.02) {
    vec3 r = normalize(d - uMoon * md), n = normalize(r * (a / R) - uMoon * sqrt(max(0., 1. - a * a / (R * R))));
    float lit = smoothstep(-.05, .16, dot(n, uSun)), sea = .72 + .38 * n1(n.xy * .22 + .3);
    c = mix(c, vec3(1.7, 1.62, 1.45) * sea * lit + c * (1. - lit), (1. - smoothstep(R * .93, R, a)));
  }
  c += aurora(d);
  // clouds on a flat layer, thin at the edge of the covered part
  vec2 cp = d.xz / (up + .13);
  float cl = n1(cp * .055 + uTime * .0009) * .62 + n1(cp * .17 - uTime * .0013) * .38, cov = smoothstep(1.02 - uCloud * 1.02, 1.32 - uCloud * .92, cl + .12);
  vec3 cc = mix(uHor, uZen, .28) * (.8 + .36 * n1(cp * .11 + .4)); cc += uGlow * pow(az, 4.) * exp(-up * 3.) * .5 * uSunUp;
  c = mix(c, cc, cov * .94 * smoothstep(-.01, .1, d.y));
  // far hills with forest on top, bluer with distance
  float t = atan(d.x, d.z) / 6.2831853, land = 1. - uSea * smoothstep(-.25, .12, d.z), far = (n1(vec2(t * 3., .13)) * .8 + n1(vec2(t * 11., .4)) * .2) * uHillH * land, near = (n1(vec2(t * 5. + .37, .72)) * .7 + n1(vec2(t * 60., .9)) * .06 * uTrees + texture2D(uN, vec2(t * 170., .2)).g * .05 * uTrees) * (uHillH * .4 + .035) * land;
  // the Barents Sea from a cliff 307 m high: the horizon lies half a degree below the eye
  float dip = -d.y - .0097;
  if (uSea > .5 && dip > -.002) {
    vec2 w = d.xz * (.307 / (dip + .0117)); float sw = n1(w * 1.3 + uTime * .0005) * .6 + n1(w.yx * 4.1 - uTime * .0009) * .4, ice = smoothstep(.0, .028, dip);
    vec3 sea = mix(mix(uHor, uZen, .3), mix(uZen, uHor, .25) * vec3(.34, .42, .50), .35 + .5 * ice) * (.74 + .5 * sw) + uGlow * pow(az, 6.) * .12 * uSunUp;
    c = mix(c, mix(sea, uHor, max(uFog, .35 * exp(-dip * 160.))), smoothstep(-.0012, .0012, dip));
  }
  vec3 slope = mix(uSnowy, uHill, uTrees);
  c = mix(c, mix(slope, uHor, .72 + uFog * .28), smoothstep(-.0012, .0012, far - d.y) * step(.001, land));
  c = mix(c, mix(slope, uHor, .4 + uFog * .6), smoothstep(-.0012, .0012, near - d.y) * step(.001, land));
  c *= .992 + .016 * texture2D(uN, gl_FragCoord.xy / 256.).a;
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const SV = /* glsl */ `
attribute vec2 aS; uniform float uPx, uTime, uVis; varying vec3 vC; varying float vA;
void main() {
  vec4 w = modelMatrix * vec4(position * 900., 1.); gl_Position = projectionMatrix * viewMatrix * vec4(w.xyz + cameraPosition, 1.); gl_Position.z = gl_Position.w * .99995;
  float up = normalize(w.xyz).y, q = max(0., 6.4 - aS.x);
  float tw = .8 + .2 * sin(uTime * (3. + fract(aS.x * 91.) * 5.) + aS.x * 400.);          // twinkle, stronger near the horizon
  vA = uVis * min(1., .3 + q * .26) * smoothstep(.0, .16, up) * mix(tw, 1., smoothstep(.1, .8, up));
  gl_PointSize = (1.3 + q * .62) * uPx; vC = aS.y < .35 ? vec3(.78, .87, 1.) : aS.y < 1. ? vec3(1., .97, .9) : vec3(1., .85, .7);
}`;
const SF = /* glsl */ `varying vec3 vC; varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC, vA * (1. - smoothstep(.12, .5, d))); }`;

export class Sky {
  dome: Mesh; stars: Points; mat: ShaderMaterial; smat: ShaderMaterial;
  /** the hills at the edge of the world are real ones: none are drawn on the sky */
  open = false;
  sun = new Vector3(0, 1, 0); moon = new Vector3(0, 1, 0); private still = new Matrix4(); private spin = new Matrix4();
  /** Turns the whole sky, radians: the road bends under him, the sun stays where it is. */
  turn(a: number): void { this.dome.rotation.y = a; this.stars.matrix.multiplyMatrices(this.spin.makeRotationY(a), this.still); this.stars.matrixWorldNeedsUpdate = true; }
  constructor(scene: Scene) {
    this.mat = new ShaderMaterial({
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(mat3(modelMatrix) * position * 900. + cameraPosition, 1.); gl_Position = p.xyww; gl_Position.z = p.w * .99999; }',
      fragmentShader: FRAG, side: BackSide, depthWrite: false, defines: { STEPS: lite ? 14 : 34 },
      uniforms: { uSun: { value: this.sun }, uMoon: { value: this.moon }, uZen: { value: new Color() }, uHor: { value: new Color() }, uGlow: { value: new Color() }, uHill: { value: new Color() }, uSnowy: { value: new Color() }, uSea: { value: 0 }, uTrees: { value: 1 }, uTime: { value: 0 }, uCloud: { value: 0 }, uNight: { value: 0 }, uAur: { value: 0 }, uOval: { value: 4 }, uNorth: { value: 0 }, uHillH: { value: 0.05 }, uFog: { value: 0 }, uSunUp: { value: 1 }, uN: { value: noiseTex() } },
    });
    this.dome = new Mesh(new SphereGeometry(1, 48, 32), this.mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10;
    const list = stars(lite ? 1100 : 2600), p = new Float32Array(list.length * 3), a = new Float32Array(list.length * 2);
    list.forEach((s, i) => { p.set([s.x, s.y, s.z], i * 3); a.set([s.m, s.c], i * 2); });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('aS', new BufferAttribute(a, 2));
    this.smat = new ShaderMaterial({ vertexShader: SV, fragmentShader: SF, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uPx: { value: 1 }, uTime: { value: 0 }, uVis: { value: 0 } } });
    this.stars = new Points(g, this.smat); this.stars.frustumCulled = false; this.stars.renderOrder = -9; this.stars.matrixAutoUpdate = false;
    scene.add(this.dome, this.stars);
  }
  set(c: Cond, L: Light, px: number): void {
    dir(c.sun.az, c.sun.alt, c.heading, this.sun); dir(c.moon.az, c.moon.alt, c.heading, this.moon);
    const u = this.mat.uniforms, clear = 1 - Math.max(c.fog, c.cloud ** 3);
    u.uZen.value.copy(L.zen); u.uHor.value.copy(L.hor); u.uGlow.value.copy(L.glow);
    u.uHill.value.copy(L.ground).multiplyScalar(0.16 + 0.1 * (1 - L.night)); u.uCloud.value = c.cloud; u.uNight.value = L.night; u.uFog.value = Math.max(c.fog, c.fall === 'none' ? 0 : c.power * 0.6);
    u.uSunUp.value = Math.max(0, Math.min(1, (c.sun.alt + 1.2) / 1.6)) * (1 - 0.96 * c.cloud ** 2);
    u.uNorth.value = (c.heading * Math.PI) / 180;
    u.uOval.value = c.oval == null ? 20 : Math.max(-6, c.oval / 100);
    // brighter with Kp, gone in daylight; clouds are drawn over it by the shader
    u.uAur.value = c.oval == null ? 0 : L.night * Math.max(0, Math.min(1, (13 - Math.max(0, c.oval / 100)) / 8)) * (0.45 + 0.13 * c.kp) * (1 - c.fog);
    // hills: low forest in Sweden and Finland, real mountains in Norway
    u.uHillH.value = this.open ? -0.0875 : c.lat > 69.2 ? 0.16 : c.lat > 60 ? 0.06 : 0.03; // -0.0875 takes the near line of hills to the horizon as well
    u.uSea.value = c.goal ? 1 : 0; u.uTrees.value = this.open ? 0 : Math.max(c.spruce, c.birch * 0.35); u.uSnowy.value.copy(L.ground).multiplyScalar(0.5 + 0.12 * (1 - L.night)).lerp(L.hor, this.open ? 1 : 0.12); // bare white mountains in the far north
    this.smat.uniforms.uVis.value = L.night * clear; this.smat.uniforms.uPx.value = px;
    // equatorial frame to the scene: z to the pole, turned by sidereal time and latitude
    const th = (c.sidereal * Math.PI) / 180, fi = (c.lat * Math.PI) / 180, h = (c.heading * Math.PI) / 180;
    const E = [-Math.sin(th), Math.cos(th), 0], N = [-Math.sin(fi) * Math.cos(th), -Math.sin(fi) * Math.sin(th), Math.cos(fi)], U = [Math.cos(fi) * Math.cos(th), Math.cos(fi) * Math.sin(th), Math.sin(fi)];
    const X = E.map((e, i) => -(e * Math.cos(h) - N[i] * Math.sin(h))), Z = E.map((e, i) => e * Math.sin(h) + N[i] * Math.cos(h));
    this.still.set(X[0], X[1], X[2], 0, U[0], U[1], U[2], 0, Z[0], Z[1], Z[2], 0, 0, 0, 0, 1); this.turn(this.dome.rotation.y);
  }
  tick(t: number): void { this.mat.uniforms.uTime.value = t; this.smat.uniforms.uTime.value = t; }
}

/** what of the builder of three.js is needed to have its programs made ahead */
interface Inner { _renderer: WebGLRenderer; _cubeSize: number; _setSize(n: number): void; _getSourceTarget(depth: boolean): unknown; _allocateTarget(): WebGLCubeRenderTarget; _applyPMREM(t: WebGLCubeRenderTarget): void; _cubeMapGenerator: { _boxMesh: Mesh; render(t: unknown, lod: number, m: Material): void } }
/** Edge of the pictures that give the scene its reflections, a power of two. They are all soft colours: a small one looks the same where the chip is slow. The sky and the room take the same, because a program is made for one size only. */
const SIZE = lite ? 128 : 256;
export const mirrorOf = (r: WebGLRenderer, size = SIZE): PMREMGenerator => { const g = new PMREMGenerator(r), i = g as unknown as Inner; i._setSize = () => { i._cubeSize = size; }; return g; };
/** The whole sky, the forest edge and the snow as one soft lamp: cloth, paint and wet asphalt pick up the colours around them. */
export class SkyLight {
  private s = new Scene(); private gen: PMREMGenerator; private rt: WebGLCubeRenderTarget | null = null; private key = '';
  private u = { uZen: { value: new Color() }, uHor: { value: new Color() }, uGlow: { value: new Color() }, uSun: { value: new Vector3(0, 1, 0) }, uSnow: { value: new Color() }, uWood: { value: new Color() }, uUp: { value: 0 }, uAur: { value: 0 }, uTrees: { value: 1 }, uNorth: { value: new Vector3() } };
  constructor(r: WebGLRenderer, size = SIZE) {
    this.gen = mirrorOf(r, size); onBack(() => { this.gen = mirrorOf(r, size); this.rt = null; this.key = ''; });
    this.s.add(new Mesh(new SphereGeometry(10, 48, 32), new ShaderMaterial({ side: BackSide, depthWrite: false, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 vDir; uniform vec3 uZen, uHor, uGlow, uSun, uSnow, uWood, uNorth; uniform float uUp, uAur, uTrees;
void main() { vec3 d = normalize(vDir); float up = max(d.y, 0.), az = max(dot(normalize(vec3(d.x, .0001, d.z)), normalize(vec3(uSun.x, .0001, uSun.z))), 0.);
  vec3 c = mix(uHor, uZen, 1. - pow(max(0., 1. - up), 3.4)); c = mix(c, uGlow, pow(az, 3.) * exp(-up * 4.) * .85 * uUp); c += uGlow * pow(max(dot(d, uSun), 0.), 7.) * .5 * uUp;
  c += vec3(.062, .185, .125) * uAur * smoothstep(-.2, .9, dot(d, uNorth)) * smoothstep(0., .25, d.y);
  c = mix(c, uWood, .72 * uTrees * (1. - smoothstep(.03, .17, d.y))); c = mix(c, uSnow, (1. - smoothstep(-.05, .02, d.y))); gl_FragColor = vec4(c, 1.); }` })));
  }
  /** The graphics card builds the three programs for it beside the page. Asked for at once, the page would stand still until they are done. */
  ready(): Promise<void> { return (this.made ??= this.teach().catch((e) => { console.warn(e); })); }
  private made: Promise<void> | null = null;
  private async teach(): Promise<void> {
    await untouched(); const g = this.gen as unknown as Inner, maker = g._cubeMapGenerator, all = new Scene(), mats = new Set<Material>(), r = g._renderer;
    g._setSize(0); g._getSourceTarget(true); const t = g._allocateTarget(); maker.render = (_t, _lod, m) => { mats.add(m); }; try { g._applyPMREM(t); } finally { delete (maker as Partial<typeof maker>).render; t.dispose(); }
    const own = this.s.children[0] as Mesh; all.add(new Mesh(own.geometry, own.material)); for (const m of mats) all.add(new Mesh(maker._boxMesh.geometry, m));
    const rt = new WebGLRenderTarget(1, 1); await prepare(all, new PerspectiveCamera(), { as(f) { const was = r.getRenderTarget(); r.setRenderTarget(rt); try { f(); } finally { r.setRenderTarget(was); } } }); rt.dispose();
  }
  /** aur: how bright the aurora is, 0..1; add: light that lamps leave in the air */
  make(c: Cond, L: Light, sun: Vector3, aur: number, add: number): Texture {
    const key = [c.sun.alt.toFixed(1), Math.round(c.sun.az - c.heading), c.cloud.toFixed(2), c.fog.toFixed(2), aur.toFixed(1), add.toFixed(1), c.snow.toFixed(1), c.load.toFixed(1), c.spruce.toFixed(1), c.birch.toFixed(1)].join();
    if (key === this.key && this.rt) return this.rt.texture;
    this.key = key; const u = this.u, lum = (x: Color) => x.r * 0.21 + x.g * 0.72 + x.b * 0.07, mid = L.hor.clone().lerp(L.zen, 0.5), k = (L.ambI * lum(L.amb)) / (Math.PI * Math.max(0.004, lum(mid)));
    u.uZen.value.copy(L.zen).lerp(L.amb.clone().multiplyScalar(lum(L.zen) / lum(L.amb)), 0.45).multiplyScalar(k); u.uHor.value.copy(L.hor).multiplyScalar(k); u.uGlow.value.copy(L.glow).multiplyScalar(k * 1.5); u.uSun.value.copy(sun);
    u.uUp.value = Math.max(0, Math.min(1, (c.sun.alt + 7) / 7)) * (1 - 0.9 * c.cloud ** 1.6);
    u.uSnow.value.copy(L.amb).multiplyScalar(L.ambI).add(L.sun.clone().multiplyScalar(L.sunI * Math.max(0, Math.sin((c.sun.alt * Math.PI) / 180)))).multiplyScalar(((0.36 + 0.44 * Math.min(1, c.snow / 0.2)) / Math.PI)).add(new Color('#ffcf9a').multiplyScalar(0.05 * add));
    u.uWood.value.copy(u.uSnow.value).multiply(new Color('#2a3830').lerp(new Color('#5d6f78'), c.load)).multiplyScalar(0.55); u.uAur.value = aur; u.uTrees.value = Math.max(c.spruce, c.birch * 0.35); dir(0, 35, c.heading, u.uNorth.value);
    this.rt?.dispose(); this.rt = this.gen.fromScene(this.s, 0, 0.1, 50); return this.rt.texture;
  }
}
