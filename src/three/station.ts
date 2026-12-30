// Where he sits down: the corner table of a filling station, of a burger place, of a hotel room or of a flat, the bedroom where he sleeps,
// and the door of a restroom where only his things wait. The light of the rooms is baked in Blender; the sky, the weather, the trees, the cars, the clock and the light on him are live.
import {
  BackSide, BufferAttribute, Color, CustomBlending, HalfFloatType, Group, Matrix4, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, type PMREMGenerator, PerspectiveCamera, PlaneGeometry,
  BoxGeometry, CanvasTexture, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture, UniformsLib, UniformsUtils, Vector2, Vector3, WebGLRenderTarget, type IUniform, type Object3D, type WebGLCubeRenderTarget, type WebGLRenderer,
} from 'three';
import type { Cond, Kind } from './cond.ts';
import { DEC, lite, model, onBack, pic } from './gl.ts';
import { noiseTex } from './noise.ts';
import { paintOf } from './paint.ts';
import { mirrorOf, type Light } from './sky.ts';

/** x of the window; +X is the forecourt, he looks along -Z */
export const GLASS = 1.35;
/** the road behind the forecourt: straight, along Z */
export const ROAD = new Vector2(21.2, -0.13);
type Pair = readonly [number, number];
/** the camera: what it turns around, and how far it may go without seeing walls that were never drawn */
export interface View { aim: Vector3; yaw: number; pitch: number; yaws: Pair; pitches: Pair; zooms: Pair }
const TABLE: View = { aim: new Vector3(0, 0.98, 0), yaw: -0.86, pitch: 0.1, yaws: [-1.3, 0.1], pitches: [-0.04, 0.4], zooms: [1.6, 3.3] };
const VIEW: Record<Kind, View> = { station: TABLE, burger: TABLE, hotel: TABLE, flat: TABLE, wc: { aim: new Vector3(-0.12, 1.14, 0.3), yaw: -0.34, pitch: 0.04, yaws: [-0.95, 0.25], pitches: [-0.02, 0.24], zooms: [2, 3.5] },
  bedroom: { aim: new Vector3(0.05, 0.86, 0.55), yaw: -1.47, pitch: 0.07, yaws: [-1.76, -1.06], pitches: [0.02, 0.42], zooms: [1.3, 3.05] } };
/** the glass in the wall: from the sill to the top, and along Z */
const WIN: Record<Kind, [number, number, number, number]> = { station: [0.36, 2.79, -3.2, 2.62], burger: [0.45, 2.79, -3.2, 2.62], hotel: [0.83, 2.28, -3.2, 0.95], flat: [0.83, 2.28, -3.2, 0.95], wc: [9, 9, 9, 9], bedroom: [0.8, 2.28, -2.05, -0.62] };
/** the walls: two corners of the room */
const HALL: [Vector3, Vector3] = [new Vector3(-5.2, 0, -3.2), new Vector3(1.36, 2.9, 3.05)], WALLS: Partial<Record<Kind, [Vector3, Vector3]>> = { bedroom: [new Vector3(-3.36, 0, -2.47), new Vector3(1.36, 2.63, 1.41)] };
/** what one room needs */
interface Place { kind: Kind; parts: Object3D[]; room: Texture; pano: Texture; day: Texture | null; dayP: Promise<void> | null }
/** things with this layer are seen in the window pane at night */
export const MIRRORED = 2;
/** the paper star in the window */
const STAR = 'vec3(1.18, 1.86, .1)';
const SEEN = new Vector3(0, 1.12, -0.12); // where the picture of the whole room was taken

const COFFEE: Record<string, string> = { ua: 'КАВА', pl: 'KAWA', de: 'KAFFEE', dk: 'KAFFE', se: 'KAFFE', no: 'KAFFE', fi: 'KAHVI' };

const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n#include <fog_fragment>\n';
const WORLD = /* glsl */ `varying vec3 vW; varying vec3 vN; varying vec2 vU; varying vec4 vC;
#include <fog_pars_vertex>
#ifdef HAS_UV
attribute vec2 aDummy;
#endif
void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vU = uv; vN = VN; vC = VC; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`.replace(/#ifdef HAS_UV[\s\S]*?#endif\n/, '');
const vert = (normal: boolean, color: boolean) => WORLD.replace('VN;', normal ? 'normalize(mat3(modelMatrix) * normal);' : 'vec3(0., 1., 0.);').replace('VC;', color ? 'color;' : 'vec4(0.);').replace('varying vec3 vW;', `${color ? 'attribute vec4 color; ' : ''}varying vec3 vW;`);

/** The ground outside: wet asphalt under the roof, driven snow around it, the bank the plough left, the road. All of it follows the real weather. */
const GROUND = /* glsl */ `varying vec3 vW, vN; uniform sampler2D tYard, uN; uniform vec3 uSky, uHor, uZen; uniform float uOut, uFuel, uSnow, uWet, uDay;
#include <fog_pars_fragment>
float tile(float a, vec2 q) { return texture2D(tYard, vec2((a + clamp(q.x, .004, .996)) / 6., q.y)).r; }
float track(float d) { return (1. - smoothstep(.09, .36, abs(abs(d) - .76))); }
/** the lamps under the roof as the wet ground shows them */
float lamps(vec2 p, float b) { vec2 a = vec2(abs(fract((p.x - 5.9) * .5 + .5) - .5) * 2., abs(fract((p.y + 1.2) / 2.7 + .5) - .5) * 2.7); return (1. - smoothstep(.3 - b, .3 + b, a.x)) * (1. - smoothstep(.3 - b, .3 + b * 2., a.y)) / (1. + b * 2.4); }
void main() {
  vec2 p = vW.xz, q = vec2((p.x - 1.41) / 28., 1. - (p.y + 16.) / 56.);
  float in_ = (1. - smoothstep(.9, 1., q.x)) * smoothstep(0., .06, q.y) * (1. - smoothstep(.94, 1., q.y));
  float lamp = pow(tile(0., q), 2.2) * 1.5 * in_ * uOut, sky = mix(1., tile(1., q), in_ * uFuel);
  float big = texture2D(uN, p * .031).r, mid = texture2D(uN, p * .17).r, fine = texture2D(uN, p * .9).g, grit = texture2D(uN, p * 3.7).g;
  float roof = uFuel * smoothstep(4.5, 5.3, p.x + mid * .5 - .25) * (1. - smoothstep(12.5, 13.3, p.x + mid * .6 - .3)) * smoothstep(-3., -2., p.y) * (1. - smoothstep(15.6, 16.6, p.y));
  float pave = step(p.x, 2.952), road = smoothstep(18., 18.6, p.x + mid * .5) * (1. - smoothstep(23.9, 24.5, p.x - mid * .4)), heap = smoothstep(.05, .24, vW.y + .13) * (1. - pave), wood = smoothstep(24.8, 25.8, p.x);
  float wob = (big - .5) * 1.3, drive = road > .3 ? track(p.x - 19.45 - wob * .2) + track(p.x - 22.95 - wob * .2) : track(p.x - 8.95 - wob * .4) + track(p.x - 13.9 - wob) + .8 * track(p.x - 4.4 - wob);
  float deep = clamp(uSnow * 1.7 - .2, 0., 1.), s = deep * (.62 + .6 * mid) * (1. - .82 * min(1., drive)) * (1. - .55 * road);
  s = mix(s, deep * smoothstep(.62, .9, mid) * .4, pave); s *= 1. - .95 * roof; s = max(s, max(heap, wood) * smoothstep(.1, .3, uSnow));
  vec3 asph = mix(vec3(.066, .067, .070), vec3(.026, .027, .030), uWet) * (.62 + .7 * grit) * (.8 + .4 * mid);
  asph = mix(asph, vec3(.085, .083, .079) * (.7 + .6 * grit), pave * (1. - .5 * uWet)); asph = mix(asph, vec3(.036, .040, .022) * (.4 + 1.2 * fine), wood);
  float line = (1. - smoothstep(.05, .075, abs(p.x - 21.2))) * step(fract(p.y / 12.), .25) + (1. - smoothstep(.045, .07, min(abs(p.x - 17.75), abs(p.x - 24.65)))); asph = mix(asph, vec3(.55), .8 * line * step(17.5, p.x));
  vec3 slush = vec3(.29, .285, .28) * (.55 + .8 * fine), white = vec3(.80, .83, .87) * (.84 + .2 * fine); white = mix(white, vec3(.42, .41, .40), heap * (1. - wood) * smoothstep(.45, .75, mid) * .55);
  vec3 al = s < .5 ? mix(asph, slush, s * 2.) : mix(slush, white, s * 2. - 1.);
  vec3 c = al * (lamp + sky * uSky);
  // water on the ground: a mirror that gets better the flatter one looks
  float wet = uWet * (1. - smoothstep(.12, .5, s)) * smoothstep(.30, .52, mid * .6 + big * .3 + .24 * roof + .1);
  vec3 v = vW - cameraPosition; float d = length(v); v /= d; vec2 j = (vec2(texture2D(uN, p * .55).r, texture2D(uN, p.yx * .55 + .3).r) - .5) * .03 + (vec2(fine, texture2D(uN, p.yx * .9 + .2).g) - .5) * .012;
  vec3 r = reflect(v, normalize(vec3(j.x, 1., j.y))); r.y = max(r.y, .02); float f = .02 + .98 * pow(1. - min(1., r.y), 5.); float far = 4.68 / r.y; vec2 h = p + r.xz * far; float blur = mix(.62, .15, smoothstep(.55, .72, mid * .6 + big * .45)) + d * .012, e = blur * 1.6 + far * .05;
  float under = uFuel * smoothstep(4.9 - e, 4.9 + e, h.x) * (1. - smoothstep(12.9 - e, 12.9 + e, h.x)) * smoothstep(-2.6 - e, -2.6 + e, h.y) * (1. - smoothstep(16.2 - e, 16.2 + e, h.y)); vec3 up = mix(mix(uHor, uZen, smoothstep(0., .5, r.y)) * (.25 + .75 * sky), vec3(.20, .21, .22) * uOut + vec3(.93, .97, 1.) * 9. * uOut * lamps(h, blur), under);
  c = mix(c, up, f * wet * (.85 - .45 * pave));
  gl_FragColor = vec4(c, 1.);${END}}`;

/** The pane: the night outside turns it into a mirror of the room; frost in the corners when it is cold. */
const PANE = /* glsl */ `varying vec3 vW; uniform sampler2D tMir, tPano, uN; uniform mat4 uMirM; uniform float uLamp, uFrost, uReal; uniform vec3 uSky, uA, uB; uniform vec4 uWin;
${DEC}
void main() {
  vec3 v = normalize(vW - cameraPosition); float k = 1. - abs(v.x), f = .085 + .915 * k * k * k * k * k;
  vec3 r = vec3(-v.x, v.yz), c;
  if (uReal > .5) { vec4 m = uMirM * vec4(vW, 1.); c = texture2D(tMir, m.xy / m.w).rgb; }
  else { // the room as a box around the place where its picture was taken
    vec3 a = (uA - vW) / r, b = (uB - vW) / r, t = max(a, b); vec3 d = normalize(vW + r * min(t.x, min(t.y, t.z)) - vec3(${SEEN.x}, ${SEEN.y}, ${SEEN.z}));
    c = dec(tPano, vec2(.5 - atan(d.x, d.z) / 6.2831853, .5 - asin(clamp(d.y, -1., 1.)) / 3.1415927), 16.) * uLamp;
  }
  // frost grows from the frames
  float z = vW.z < -2.05 ? -2.62 : vW.z < -.62 ? -1.335 : vW.z < 1. ? .175 : 9., e = z > 8. ? 0. : smoothstep(.34, .86, abs(vW.z - z) / .75 * .62 + (1. - smoothstep(uWin.x, uWin.x + .74, vW.y)) * .62 + (texture2D(uN, vW.zy * 1.3).r - .5) * .5);
  float ice = e * uFrost * (.35 + .65 * texture2D(uN, vW.zy * 5.).b) * step(vW.y, 2.33); vec3 white = vec3(.20, .22, .25) * uLamp + uSky * .5;
  float a_ = f + ice * .55 * (1. - f); gl_FragColor = vec4(c, 1.);${'\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'}
  vec3 mir = gl_FragColor.rgb * f; gl_FragColor = vec4(white, 1.);${'\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'}
  gl_FragColor = vec4(mir + gl_FragColor.rgb * ice * .55 * (1. - f), a_);
}`;

export class Station {
  root = new Group();
  /** pumps, roof and price tower: only where the map or the stream shows a filling station */
  private yard: Object3D | null = null;
  /** everything behind the window; a restroom has none */
  private out: Object3D[] = []; wood: Object3D | null = null;
  /** the room that is shown now */
  kind: Kind = 'station';
  get view(): View { return VIEW[this.kind]; }
  private places = new Map<Kind, Promise<Place>>(); private here: Place | null = null; private M: Record<string, ShaderMaterial> = {}; private decor: Object3D[] = []; private fuel = true;
  /** light of the whole room for him and the things on his table */
  env: Texture | null = null;
  ready: Promise<void>;
  private r: WebGLRenderer; private gen: PMREMGenerator; private rt: WebGLCubeRenderTarget | null = null; private key = '';
  private u: Record<string, IUniform> = {
    tRoom: { value: null }, tDay: { value: null }, tYard: { value: null }, tPano: { value: null }, tMir: { value: null }, uN: { value: noiseTex() }, uMirM: { value: new Matrix4() },
    uLamp: { value: 1.6 }, uOut: { value: 1.6 }, uSky: { value: new Color() }, uHor: { value: new Color() }, uZen: { value: new Color() }, uFuel: { value: 1 }, uSnow: { value: 0.6 }, uWet: { value: 1 }, uDay: { value: 0 }, uFrost: { value: 0 }, uReal: { value: 0 }, uClip: { value: 0 }, uStar: { value: 1 }, uWin: { value: WIN.station }, uElse: { value: 0 }, uDim: { value: 0 }, uA: { value: HALL[0] }, uB: { value: HALL[1] },
    uPaint: { value: new Color('#d3131f') }, uStrip: { value: new Color('#f04a18') },
  };
  private sphere = new Scene(); private hands: Object3D[] = []; private off = 0; private sign: Mesh | null = null; private word = '';
  private mir: WebGLRenderTarget | null = lite ? null : new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 2 }); private mcam = new PerspectiveCamera();
  private wantDay = false; private shell: Mesh | null = null;

  constructor(r: WebGLRenderer, kind: Kind) {
    this.r = r; this.kind = kind; this.gen = mirrorOf(r); this.root.visible = false;
    const off = onBack(() => { this.gen = mirrorOf(r); this.rt = null; this.env = null; this.key = ''; });
    this.ready = this.build().catch((e) => { off(); throw e; });
  }
  private mat(vertexShader: string, fragmentShader: string, fog: boolean, more: Partial<ShaderMaterial> = {}): ShaderMaterial {
    const m = new ShaderMaterial({ vertexShader, fragmentShader, fog, uniforms: { ...(fog ? UniformsUtils.clone(UniformsLib.fog) : {}), ...this.u }, ...more }); return m;
  }
  private async build(): Promise<void> {
    const u = this.u, first = (this.next = this.kind); u.tDay.value = this.none;
    const plain = vert(false, false).replace('#include <fog_pars_vertex>\n', '').replace('#include <fog_vertex>\n', ''), M: Record<string, ShaderMaterial> = {
      Room: this.mat(plain, `varying vec3 vW; varying vec2 vU; uniform sampler2D tRoom, tDay, uN; uniform vec3 uSky; uniform float uLamp, uClip, uDim;\n${DEC}
void main() { if (uClip > .5 && vW.x > ${(GLASS - 0.015).toFixed(3)}) discard; vec3 c = (uDim > .5 ? dim(tRoom, vU) : dec(tRoom, vU, 4.)) * uLamp + dec(tDay, vU, 4.) * uSky; gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`, false),
      Glow: this.mat(vert(false, true), `varying vec3 vW; varying vec4 vC; uniform vec3 uStrip; uniform float uLamp, uOut, uFuel, uClip, uStar, uElse;\n#include <fog_pars_fragment>
void main() { bool out_ = vW.x > 1.5; if ((out_ && (uFuel < .5 || uClip > .5)) || (uStar < .5 && (uElse > .5 ? vW.x > 1.1 && vW.y > 1.5 : distance(vW, ${STAR}) < .23))) discard; vec3 c = vC.a > .5 ? uStrip * 2.6 : vC.rgb * vC.rgb * 64.; gl_FragColor = vec4(c * (out_ ? uOut : uLamp) * .625, 1.);${END}}`, true),
      Yard: this.mat(vert(false, true), `varying vec4 vC; varying vec2 vU; uniform sampler2D tYard; uniform vec3 uSky, uPaint; uniform float uOut;\n#include <fog_pars_fragment>
void main() { vec2 q = clamp(vU, .002, .998); float l = min(1.2, pow(texture2D(tYard, vec2((1. + q.x) / 3., q.y)).r, 2.2) * 1.5), s = texture2D(tYard, vec2((2. + q.x) / 3., q.y)).r; vec3 a = vC.a > .5 ? uPaint : vC.rgb; gl_FragColor = vec4(a * (l * uOut + s * uSky), 1.);${END}}`, true),
      Ground: this.mat(vert(true, false), GROUND, true),
      Panes: this.mat(plain, PANE, false, { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
    };
    this.M = M; const [g, place] = await Promise.all([model('station'), this.place(first)]);
    for (const n of ['Yard', 'Ground']) { const m = this.dress(g.scene.getObjectByName(n) as Mesh, n); this.out.push(m); if (n === 'Yard') this.yard = m; }
    // behind the baked room stands its panorama on plain walls: it closes the corners that the first view does not show
    const shell = new BoxGeometry(6.57, 2.91, 6.26); shell.setIndex([...shell.index!.array].slice(6)); // open towards the window
    const back = new Mesh(shell, this.mat(plain, `varying vec3 vW; uniform sampler2D tPano; uniform vec3 uSky; uniform float uLamp;\n${DEC}
void main() { vec3 d = normalize(vW - vec3(${SEEN.x}, ${SEEN.y}, ${SEEN.z})); gl_FragColor = vec4(dec(tPano, vec2(.5 - atan(d.x, d.z) / 6.2831853, .5 - asin(clamp(d.y, -1., 1.)) / 3.1415927), 16.) * uLamp + uSky * .02, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`, false, { side: BackSide }));
    this.shell = back; back.layers.enable(MIRRORED); this.root.add(back);
    // the picture of the whole room as a lamp around him, by day with the real sky in the windows
    this.sphere.add(new Mesh(new SphereGeometry(10, 64, 32), new ShaderMaterial({ side: BackSide, depthWrite: false, toneMapped: false, uniforms: this.u, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 vD; uniform sampler2D tPano; uniform vec3 uSky, uHor; uniform vec4 uWin; uniform float uLamp, uOut, uFuel; ${DEC}
void main() { vec3 d = normalize(vD), c = dec(tPano, vec2(.5 - atan(d.x, d.z) / 6.2831853, .5 - asin(clamp(d.y, -1., 1.)) / 3.1415927), 16.); float t = ${GLASS.toFixed(2)} / max(d.x, .001); vec2 w = vec2(${SEEN.y} + d.y * t, ${SEEN.z} + d.z * t);
  float win = step(.02, d.x) * step(uWin.x, w.x) * step(w.x, uWin.y) * step(uWin.z, w.y) * step(w.y, uWin.w), e = d.y / max(d.x, .001), free = uFuel > .5 ? step(.67, e) + step(e, .25) : 1.;
  c = mix(c * uLamp, c * uOut * uFuel + uSky * (d.y > 0. ? min(1., free) : .55), win) + uSky * .035 * (1. - win); gl_FragColor = vec4(c, 1.); }` })));
    // clock: the hands show the time where he is
    const ink = new MeshBasicMaterial({ color: '#0b0c0e' }), red = new MeshBasicMaterial({ color: '#b0120c' });
    for (const [w, a, b, m] of [[0.017, -0.035, 0.115, ink], [0.0115, -0.04, 0.172, ink], [0.004, -0.055, 0.178, red]] as const) { const o = new Group(), h = new Mesh(new BoxGeometry(w, b - a, 0.003), m); h.position.y = (a + b) / 2; o.add(h); o.position.set(0.24, 2.2, 3.003 - this.hands.length * 0.004); this.root.add(o); this.hands.push(o); this.decor.push(o); }
    { const o = new Mesh(new BoxGeometry(0.022, 0.022, 0.006), ink); o.position.set(0.24, 2.2, 2.99); o.rotation.z = Math.PI / 4; this.root.add(o); this.decor.push(o); }
    // a lit word over the coffee machines, in the language of the country
    this.sign = new Mesh(new PlaneGeometry(1.24, 0.31), new MeshBasicMaterial({ transparent: true, color: new Color(1.5, 1.42, 1.3) })); this.sign.position.set(-1.5, 2.52, 2.93); this.sign.rotation.y = Math.PI; this.sign.layers.enable(MIRRORED); this.sign.visible = false; this.root.add(this.sign);
    this.show(place); if (this.wantDay) await this.needDay();
  }
  /** one part of a room gets its material and its place in the scene */
  private dress(m: Mesh, n: string): Mesh {
    m.material = this.M[n]; m.removeFromParent(); if (!m.geometry.getAttribute('uv')) m.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count * 2), 2)); this.root.add(m);
    if (n === 'Room' || n === 'Glow') m.layers.enable(MIRRORED); if (n === 'Panes') m.renderOrder = 7; return m;
  }
  /** loads a room once; it stays hidden until it is shown */
  place(k: Kind): Promise<Place> {
    const s = k === 'station', p = this.places.get(k); if (p) return p;
    // the picture all around, which also gives him his light, may come later: until then the light is even
    const view = (): Promise<Texture> => pic(s ? 'pano' : k + '-pano', false), yard = (): Promise<void> => pic('yard', false).then((t) => { this.u.tYard.value = t; }), late = (f: () => Promise<unknown>): void => { setTimeout(() => { f().catch(() => {}); }, 15e3); };
    const q = Promise.all([model(k), pic((s ? 'room' : k) + (lite ? '-s' : '')), view().catch(() => null), s ? yard().catch(() => late(yard)) : null]).then(([g, room, pano]): Place => {
      const parts = ['Room', 'Glow', 'Panes'].map((n) => { const m = this.dress(g.scene.getObjectByName(n) as Mesh, n); m.visible = false; return m; });
      const p: Place = { kind: k, parts, room, pano: pano ?? this.even(k), day: null, dayP: null }; if (!pano) late(async () => { p.pano = await view(); if (this.here === p) this.u.tPano.value = p.pano; }); return p;
    }).catch((e) => { this.places.delete(k); throw e; }); this.places.set(k, q); return q;
  }
  private show(p: Place): void {
    const u = this.u, was = this.here; if (was) for (const o of was.parts) o.visible = false; for (const o of p.parts) o.visible = true; this.here = p; this.kind = p.kind;
    u.tRoom.value = p.room; u.tPano.value = p.pano; u.tDay.value = p.day ?? this.none; u.uWin.value = WIN[p.kind]; u.uElse.value = p.kind === 'station' ? 0 : 1; u.uDim.value = p.kind === 'bedroom' ? 1 : 0; this.key = '';
    const [a, b] = WALLS[p.kind] ?? HALL, [c, d] = HALL; u.uA.value = a; u.uB.value = b; this.shell!.position.addVectors(a, b).multiplyScalar(0.5); this.shell!.scale.set((b.x - a.x) / (d.x - c.x), (b.y - a.y) / (d.y - c.y), (b.z - a.z) / (d.z - c.z));
    for (const o of [...this.out, this.wood]) if (o) o.visible = p.kind !== 'wc'; if (this.yard) this.yard.visible = this.fuel && p.kind === 'station'; for (const o of this.decor) o.visible = p.kind === 'station'; if (this.sign) this.sign.visible = !!this.word && p.kind === 'station';
  }
  /** moves into another room; the old one stays in sight until the new one is here */
  async use(k: Kind): Promise<void> { await this.ready; const p = await this.place(k); if (this.next === k && this.here !== p) { this.show(p); if (this.wantDay) void this.needDay(); } }
  /** the room that was asked for last */
  next: Kind = 'station';
  private none: Texture = this.dark();
  /** one black point: before the picture of the daylight has come there is none */
  private dark(): Texture { const c = document.createElement('canvas'); c.width = c.height = 1; const t = new CanvasTexture(c); t.flipY = false; return t; }
  /** the light of a room that has no picture yet, from the ceiling down to the floor */
  private even(k: Kind): Texture {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, n = k === 'bedroom' ? 0.6 : 1; c.width = 1; c.height = 4;
    [52, 38, 33, 36].forEach((v, y) => { g.fillStyle = `rgb(${[1, 0.94, 0.86].map((x) => Math.round(v * n * x)).join()})`; g.fillRect(0, y, 1, 1); }); const t = new CanvasTexture(c); t.flipY = false; return t;
  }
  private async needDay(): Promise<void> {
    const p = this.here; if (!p || p.kind === 'wc') return;
    await (p.dayP ??= pic(p.kind === 'station' ? (lite ? 'day-s' : 'day') : p.kind + '-day').then((t) => { p.day = t; if (this.here === p) this.u.tDay.value = t; }).catch(() => { p.dayP = null; }));
  }
  private write(word: string): void {
    const s = this.sign; if (!s || word === this.word) return; this.word = word; s.visible = !!word && this.kind === 'station'; if (!word) return;
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 512; c.height = 128; g.font = '700 92px "Road UA", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '10px';
    g.shadowColor = 'rgba(255,190,120,.55)'; g.shadowBlur = 16; g.fillStyle = '#fff3e2'; g.fillText(word, 261, 68);
    const m = s.material as MeshBasicMaterial, t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; m.map?.dispose(); m.map = t; m.needsUpdate = true;
  }

  /** how light it is outside, 0 night .. 1 day */
  day = 0;
  /** how bright the lamps of the room are now, and the sky in its window */
  get glow(): [number, Color] { return [this.u.uLamp.value as number, this.u.uSky.value as Color]; }
  /** the eye stays inside the walls */
  hold(p: Vector3): void { const w = WALLS[this.kind]; if (w) { p.x = Math.max(w[0].x + 0.12, p.x); p.z = Math.max(w[0].z + 0.12, Math.min(w[1].z - 0.12, p.z)); } }
  /** snow, wet: what lies outside, as the road of the other scene has it */
  set(c: Cond, L: Light, snow: number, wet: number): void {
    const u = this.u, day = (this.day = Math.max(0, Math.min(1, (c.sun.alt + 7) / 9)));
    this.wantDay = c.sun.alt > -7; if (this.wantDay && this.u.tRoom.value) void this.needDay().then(() => { this.key = ''; });
    // by day the eye gets used to the light outside: the lamps look weaker
    u.uLamp.value = 1.62 - (this.kind === 'bedroom' ? 0.24 : 0.72) * day; const fuel = (this.fuel = c.fuel && this.kind === 'station'); u.uOut.value = (1.75 - 0.95 * day) * (fuel ? 1 : 0.13); u.uDay.value = day; u.uFuel.value = fuel ? 1 : 0; if (this.yard) this.yard.visible = fuel;
    u.uSky.value.copy(L.amb).multiplyScalar((L.ambI / Math.PI) * (1 + 0.75 * day)); u.uHor.value.copy(L.hor); u.uZen.value.copy(L.zen); u.uSnow.value = snow; u.uWet.value = wet; u.uFrost.value = Math.max(0, Math.min(1, (-2 - c.temp) / 12));
    const [coat, strip] = paintOf(c.spot); u.uPaint.value.set(coat); u.uStrip.value.set(strip);
    this.off = c.clock - Date.now(); this.write(COFFEE[c.land] ?? '');
  }
  /** the light on him; made again when the sky has changed */
  light(): Texture | null {
    const u = this.u; if (!u.tPano.value) return null;
    const s = u.uSky.value as Color, key = [this.kind, (u.uLamp.value as number).toFixed(2), (u.uOut.value as number).toFixed(2), u.uFuel.value, s.r.toFixed(2), s.g.toFixed(2), s.b.toFixed(2)].join();
    if (key !== this.key || !this.rt) { this.key = key; this.rt?.dispose(); this.rt = this.gen.fromScene(this.sphere, 0, 0.1, 50); this.env = this.rt.texture; }
    return this.env;
  }
  /** the share card has its headline where the star hangs */
  star(on: boolean): void { this.u.uStar.value = on ? 1 : 0; }
  tick(now = Date.now()): void {
    const t = (now + this.off) / 1000, s = Math.floor(t) + Math.min(1, (t % 1) * 9) - 1, [h, m, x] = this.hands; if (!h) return; // the second hand jumps
    // the viewer looks along +Z: his right is -X
    h.rotation.z = ((t / 43200) % 1) * 2 * Math.PI; m.rotation.z = ((t / 3600) % 1) * 2 * Math.PI; x.rotation.z = ((s / 60) % 1) * 2 * Math.PI;
  }
  /** Draws the room as the window shows it. Only on machines that have the power; phones use the ready picture. */
  reflect(scene: Scene, cam: PerspectiveCamera, w: number, h: number, on: boolean): void {
    const u = this.u, rt = this.mir; u.uReal.value = on && rt ? 1 : 0; if (!on || !rt) return;
    const W = Math.max(4, Math.round(w * 0.42)), H = Math.max(4, Math.round(h * 0.42)); if (rt.width !== W || rt.height !== H) rt.setSize(W, H);
    const m = this.mcam, f = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion); m.position.set(2 * GLASS - cam.position.x, cam.position.y, cam.position.z); m.up.set(0, 1, 0); m.lookAt(m.position.x - f.x, m.position.y + f.y, m.position.z + f.z); m.updateMatrixWorld();
    m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrix.elements[8] *= -1; m.projectionMatrixInverse.copy(m.projectionMatrix).invert(); m.layers.set(MIRRORED);
    (u.uMirM.value as Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const r = this.r, was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; u.uClip.value = 1; u.tMir.value = null;
    r.setRenderTarget(rt); r.clear(); r.render(scene, m); r.setRenderTarget(was); u.uClip.value = 0; r.shadowMap.autoUpdate = auto; u.tMir.value = rt.texture;
  }
}
