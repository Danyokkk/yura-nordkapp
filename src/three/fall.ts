// Things in the air: snow and rain driven by the real wind, breath in the cold, glow of lamps and headlights.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, DoubleSide, Mesh, NormalBlending, Points, ShaderMaterial, Sprite, SpriteMaterial, Vector2, Vector3, type Camera, type Scene } from 'three';
import { lite } from './gl.ts';
import { rng } from './noise.ts';

const BOX = lite ? new Vector3(16, 9, 16) : new Vector3(20, 10, 20), FAR = lite ? 2 : 3.2; // half of the flakes fill a wider space, so that it also snows in front of the forest
const PLACE = /* glsl */ `
uniform vec3 uBox, uDrift, uLampP, uAmb, uLampC; uniform float uTime, uH, uFar, uRoof;
vec3 box(float k) { return k < .5 ? uBox : uBox * vec3(uFar, uFar * .6, uFar); }
vec3 place(vec3 s, float k) { vec3 b = box(k), v = s * b + uDrift * mix(.75, 1.25, k); v.x += sin(uTime * (.6 + k) + k * 40.) * .35; v.z += cos(uTime * (.5 + k * .8) + k * 70.) * .35; return mod(v - cameraPosition, b) - b * .5 + cameraPosition; }
vec3 lit(vec3 p) { vec3 d = p - uLampP; float r2 = dot(d, d), c = -d.y / sqrt(r2 + .001); return uAmb + uLampC * smoothstep(.62, .86, c) / (1. + r2 * .045); }
float gate(vec3 p, float k) { if (uRoof > .5 && (p.x < 1.45 || (uRoof > 1.5 && p.x > 4.9 && p.x < 12.9 && p.z > -2.6 && p.z < 16.2 && p.y < 4.55))) return 0.; vec3 q = abs(p - cameraPosition) / (box(k) * .5); return (1. - smoothstep(.78, 1., max(max(q.x, q.y), q.z))) * smoothstep(.5, 1.7, length(p - cameraPosition)); }`;

export class Fall {
  snow: Points; rain: Mesh;
  private u = { uBox: { value: BOX }, uDrift: { value: new Vector3() }, uLampP: { value: new Vector3(0, -99, 0) }, uAmb: { value: new Color() }, uLampC: { value: new Color(0, 0, 0) }, uTime: { value: 0 }, uH: { value: 800 }, uFar: { value: 1 }, uRoof: { value: 0 }, uA: { value: 1 }, uV: { value: new Vector3() }, uPix: { value: new Vector2(1, 1) } };
  private vel = new Vector3();
  constructor(scene: Scene) {
    const r = rng(3), n = lite ? 12000 : 56000, m = lite ? 3400 : 8000, p = new Float32Array(n * 3), k = new Float32Array(n), rp = new Float32Array(m * 12), rk = new Float32Array(m * 12), ri = new Uint16Array(m * 6);
    for (let i = 0; i < n; i++) { p.set([r(), r(), r()], i * 3); k[i] = r(); }
    for (let i = 0; i < m; i++) { const s = [r(), r(), r()], q = r(); rp.set([...s, ...s, ...s, ...s], i * 12); rk.set([q, 0, -1, q, 0, 1, q, 1, -1, q, 1, 1], i * 12); ri.set([0, 1, 2, 2, 1, 3].map((x) => x + i * 4), i * 6); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('k', new BufferAttribute(k, 1));
    const flake = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute float k; varying vec4 vC; ${PLACE} uniform float uA; void main() { vec3 p = place(position, k); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; float h = fract(k * 57.31), s = mix(.011, .034, h * h); gl_PointSize = clamp(s * uH / -v.z, 1.3, 26.); vC = vec4(lit(p), gate(p, k) * uA * min(1., 1.7 * s * uH / -v.z)); }`,
      fragmentShader: `varying vec4 vC; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vC.rgb, vC.a * (1. - smoothstep(.16, .5, d))); #include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`.replace('); #include', ');\n#include'),
    });
    this.u.uFar.value = FAR; this.snow = new Points(g, flake); this.snow.frustumCulled = false; this.snow.renderOrder = 5;
    const h = new BufferGeometry(); h.setAttribute('position', new BufferAttribute(rp, 3)); h.setAttribute('k', new BufferAttribute(rk, 3)); h.setIndex(new BufferAttribute(ri, 1));
    // a drop is a thin strip that faces the camera, k: its chance, head or tail, left or right edge. A line would be one pixel wide, which nobody sees on the screen of a phone
    const drop = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec3 k; varying vec4 vC; varying float vS; ${PLACE} uniform float uA; uniform vec3 uV; uniform vec2 uPix; void main() { vec3 p = place(position, k.x * .49); float g = gate(p, 0.); mat4 m = projectionMatrix * viewMatrix; vec4 a = m * vec4(p, 1.), b = m * vec4(p - uV * .026, 1.);
if (g < .01 || a.w < .3 || b.w < .3) { gl_Position = vec4(2., 2., 2., 1.); return; } vec2 d = normalize((b.xy / b.w - a.xy / a.w) * uPix + vec2(0., 1e-4)); gl_Position = mix(a, b, k.y); float w = .0055 * uH / gl_Position.w, wide = clamp(w, 1.6, 7.); gl_Position.xy += vec2(-d.y, d.x) * k.z * wide / uPix * gl_Position.w; vS = k.z; vC = vec4(lit(p), g * uA * (.85 - .7 * k.y) * clamp(w / wide, .3, 1.)); }`,
      fragmentShader: `varying vec4 vC; varying float vS; void main() { gl_FragColor = vec4(vC.rgb, vC.a * (1. - vS * vS));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`,
    });
    this.rain = new Mesh(h, drop); this.rain.frustumCulled = false; this.rain.renderOrder = 5;
    scene.add(this.snow, this.rain);
  }
  /** wind: metres per second in scene axes; own: his own speed along the road */
  set(kind: string, power: number, wind: Vector3, own: number, amb: Color, lampP: Vector3 | null, lampC: Color): void {
    const s = kind === 'snow' || kind === 'sleet', w = kind === 'rain' || kind === 'sleet';
    this.snow.visible = s; this.rain.visible = w;
    this.snow.geometry.setDrawRange(0, Math.round((this.snow.geometry.attributes.position.count) * (0.25 + 0.75 * power)));
    this.rain.geometry.setDrawRange(0, 6 * Math.round((this.rain.geometry.attributes.position.count / 4) * (0.25 + 0.75 * power)));
    this.down = w && !s ? -8.5 : -1.15 - 0.5 * power; this.blow(wind, own); this.u.uAmb.value.copy(amb); this.u.uLampC.value.copy(lampC); this.big = s ? 0.85 + 0.55 * power : 1; this.u.uA.value = w && !s ? 0.55 : 0.95;
    if (lampP) this.u.uLampP.value.copy(lampP); else this.u.uLampP.value.set(0, -99, 0);
  }
  private down = -1.2; private big = 1;
  /** The road bends: the same wind comes from another side. */
  blow(wind: Vector3, own: number): void { this.vel.set(wind.x * 0.55, this.down, wind.z * 0.55 - Math.min(14, own)); this.u.uV.value.copy(this.vel); }
  /** 0: open air; 1: the camera is in a room, it snows behind its window; 2: and not under the roof over the pumps */
  roof(k: 0 | 1 | 2): void { this.u.uRoof.value = k; }
  /** w, h: the picture in pixels, fov: how wide the camera sees. Asked at every picture: the weather is known before the scene has a size. */
  tick(dt: number, t: number, w: number, h: number, fov: number): void { if (!this.snow.visible && !this.rain.visible) return; this.u.uTime.value = t; this.u.uPix.value.set(w, h); this.u.uH.value = (h * 0.5 / Math.tan((fov * Math.PI) / 360)) * this.big; this.u.uDrift.value.addScaledVector(this.vel, dt); const d = this.u.uDrift.value; if (d.length() > 6000) d.set(0, 0, 0); }
}

function radial(stops: [number, string][], size = 128): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, q = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) q.addColorStop(o, col);
  g.fillStyle = q; g.fillRect(0, 0, size, size); return new CanvasTexture(c);
}
let glowT: CanvasTexture | null = null, puffT: CanvasTexture | null = null;
export const glowTex = () => (glowT ??= radial([[0, 'rgba(255,255,255,1)'], [0.09, 'rgba(255,250,238,.72)'], [0.28, 'rgba(255,238,205,.2)'], [0.6, 'rgba(255,226,180,.05)'], [1, 'rgba(255,220,170,0)']]));
/** breath is not a ball: a few soft wisps, different every time by turning the picture */
const puffTex = () => (puffT ??= (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = rng(11);
  for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = 30 * r() ** 0.7, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d * 0.8, s = 7 + 20 * r(), q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(255,255,255,${0.05 + 0.07 * r()})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
  return new CanvasTexture(c);
})());
export function glow(size: number, color = '#ffffff'): Sprite {
  const m = new SpriteMaterial({ map: glowTex(), color, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  // the glow hangs in the air and in the lens: the road and the bumper beside the lamp must not cut it, things that stand well in front still hide it
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;\n{ float z = min(mvPosition.z + min(6., -mvPosition.z * .5), -.2); gl_Position.z = (projectionMatrix[2][2] * z + projectionMatrix[3][2]) / -z * gl_Position.w; }'); };
  m.customProgramCacheKey = () => 'glow';
  const s = new Sprite(m); s.scale.setScalar(size); s.renderOrder = 6; return s;
}

/** The visible beam under the lamp, stronger in fog and snow. */
export function beam(): Mesh {
  const g = new ConeGeometry(3.9, 7.6, 40, 1, true); g.translate(0, -3.8, 0);
  return new Mesh(g, new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uC: { value: new Color('#ffd7a0') }, uA: { value: 0 } },
    vertexShader: 'varying float vY; varying vec3 vN, vV; void main() { vY = -position.y / 7.6; vec4 v = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
    fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform vec3 uC; uniform float uA; void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(uC, uA * f * pow(clamp(1. - vY, 0., 1.), 1.5) * smoothstep(0., .03, vY)); }',
  }));
}

/** Breath: a few soft puffs that leave the mouth when it is cold enough to see them. They stay thin, his face is seen through them. */
export class Breath {
  private list: { s: Sprite; v: Vector3; age: number }[] = [];
  private next = 1.5;
  constructor(scene: Scene) { for (let i = 0; i < 8; i++) { const s = new Sprite(new SpriteMaterial({ map: puffTex(), transparent: true, depthWrite: false, opacity: 0, blending: NormalBlending })); s.renderOrder = 4; s.visible = false; scene.add(s); this.list.push({ s, v: new Vector3(), age: 9 }); } }
  /** nothing in the air: on a photo his face is clear */
  still(): void { for (const p of this.list) { p.age = 9; p.s.visible = false; } this.next = 1.5; }
  tick(dt: number, mouth: Vector3 | null, out: Vector3, wind: Vector3, temp: number, tint: Color, _cam: Camera): void {
    const k = Math.max(0, Math.min(1, (7 - temp) / 13));
    this.next -= dt;
    if (mouth && k > 0 && this.next < 0.6) { // breathe out for about 0.6 s
      const p = this.list.find((x) => x.age > 2.2);
      if (p && Math.random() < dt * 11) { p.age = 0; p.s.position.copy(mouth); p.v.copy(out).multiplyScalar(0.6 + Math.random() * 0.4); p.s.material.rotation = Math.random() * 6.283; }
      if (this.next < 0) this.next = 3.1 + Math.random() * 0.9;
    }
    for (const p of this.list) {
      p.age += dt; p.s.visible = p.age < 2.2; if (!p.s.visible) continue;
      p.v.multiplyScalar(Math.exp(-dt * 2.4)); p.s.position.addScaledVector(p.v, dt).addScaledVector(wind, dt * 0.16 * Math.min(1, p.age)); p.s.position.y += dt * 0.09;
      p.s.scale.setScalar(0.07 + 0.46 * (1 - Math.exp(-p.age * 1.4))); p.s.material.rotation += dt * 0.25;
      const m = p.s.material as SpriteMaterial; m.opacity = k * 0.2 * Math.min(1, p.age * 7) * Math.max(0, 1 - p.age / 2.2) ** 1.7; m.color.copy(tint);
    }
  }
}
