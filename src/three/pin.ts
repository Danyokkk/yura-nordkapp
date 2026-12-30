// The small 3D Yura who stands on the map: lit by the sun of the place where he is, turned the way he goes, driving when he drives.
import { AdditiveBlending, CanvasTexture, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, PointLight, SRGBColorSpace, Scene, ShadowMaterial, Vector3, type Material, type Object3D, type Sprite, type SpriteMaterial } from 'three';
import { on } from '../live.ts';
import { onShow } from '../core/show.ts';
import type { YuraMarker } from '../ui/yura.ts';
import { untouched } from '../core/device.ts';
import { calm } from '../ui/dom.ts';
import { around, cond, type Cond } from './cond.ts';
import { glow } from './fall.ts';
import { homely, type Home } from './home.ts';
import { lie, thawCar } from './thaw.ts';
import { best, gl, lite, meshes, onBack } from './gl.ts';
import { SkyLight, dir, lightOf, type Light } from './sky.ts';
import { noiseAhead } from './noise.ts';
import { paintPump } from './paint.ts';
import { prepare, rehearse } from './prepare.ts';
import { BULB, poseOf, theYura } from './yura3d.ts';

/** pixels of a metre, one metre in front of the camera */
const FOCUS = 125 / Math.tan(Math.PI / 18);
type Shot = 'one' | 'car' | 'table' | 'bed';
/** The picture in CSS pixels: its width, and how much of it lies over and under the place where he stands. Seen from straight above, a rug, a bed or a car reaches far down, and all of it must fit.
 * dist: distance of the camera; reach: how far shadows go; up: the table stands in front of him, so all of it is lifted off the name of the town */
const SHOT: Record<Shot, { w: number; top: number; foot: number; dist: number; reach: number; up: number }> = {
  one: { w: 230, top: 194, foot: 62, dist: 9.2, reach: 1.45, up: 0 }, car: { w: lite ? 330 : 460, top: 112, foot: 84, dist: 16.8, reach: 3.5, up: 0 },
  table: { w: 300, top: 192, foot: 80, dist: 6.9, reach: 1.42, up: 20 }, bed: { w: lite ? 314 : 364, top: lite ? 132 : 152, foot: lite ? 94 : 110, dist: lite ? 8.8 : 7.6, reach: 2.1, up: 14 },
};
/** width and height of the picture and how wide its border is, in pixels of the graphics card: light and shadow fade out there and never end in a straight line */
const frame = { value: new Vector3(1, 1, 1) };
function soft<T extends Material>(m: T): T {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (x, r) => { was.call(m, x, r); x.uniforms.uFrame = frame; x.fragmentShader = 'uniform vec3 uFrame;\n' + x.fragmentShader.replace(/}\s*$/, '  vec2 rim = min(gl_FragCoord.xy, uFrame.xy - gl_FragCoord.xy) / uFrame.z; gl_FragColor.a *= smoothstep(0., 1., rim.x) * smoothstep(0., 1., rim.y);\n}'); };
  m.customProgramCacheKey = () => key + ' soft'; return m;
}
/** What the headlights throw on the road: two cones that grow together, 1 = the bumper. */
function lit(): Mesh {
  const W = 96, L = 128, c = Object.assign(document.createElement('canvas'), { width: W, height: L }).getContext('2d')!, im = c.createImageData(W, L);
  for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) { const u = (x + 0.5) / W * 2 - 1, v = 1 - (y + 0.5) / L, w = 0.09 + 0.42 * v, k = (Math.exp(-(((u - 0.2) / w) ** 2)) + Math.exp(-(((u + 0.2) / w) ** 2))) * Math.min(1, v / 0.05) * (1 - v) ** 1.7 * Math.min(1, (1 - Math.abs(u)) * 5), i = (y * W + x) * 4; im.data[i] = 255; im.data[i + 1] = 240; im.data[i + 2] = 212; im.data[i + 3] = Math.min(255, 205 * k); }
  c.putImageData(im, 0, 0); const t = new CanvasTexture(c.canvas); t.colorSpace = SRGBColorSpace;
  const m = new Mesh(new PlaneGeometry(6.2, 7.4), soft(new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }))); m.rotation.set(-Math.PI / 2, 0, Math.PI); m.position.set(0, 0.03, 2.15 + 3.7); m.renderOrder = 1; return m;
}
/** The soft shadow of a piece of furniture: a dark field w × l metres that fades over its last third. */
function under(w: number, l: number, x: number, z: number): Mesh {
  const N = 64, c = Object.assign(document.createElement('canvas'), { width: N, height: N }).getContext('2d')!, im = c.createImageData(N, N), f = (t: number): number => { const k = Math.max(0, Math.min(1, (1 - Math.abs(t)) * 2)); return k * k * (3 - 2 * k); };
  for (let i = 0; i < N * N; i++) im.data[i * 4 + 3] = 255 * f(((i % N) + 0.5) / N * 2 - 1) * f((Math.floor(i / N) + 0.5) / N * 2 - 1);
  c.putImageData(im, 0, 0); const m = new Mesh(new PlaneGeometry(w * 1.36, l * 1.36), soft(new MeshBasicMaterial({ map: new CanvasTexture(c.canvas), transparent: true, depthWrite: false, opacity: 0.62, toneMapped: false }))); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); m.renderOrder = 1; return m;
}
export class Pin {
  private scene = new Scene();
  private cam = new PerspectiveCamera(20, 1, 0.5, 80); private w = 0; private h = 0;
  private yura = theYura();
  private air = new SkyLight(gl(), lite ? 64 : 128);
  private sun = new DirectionalLight(0xffffff, 2);
  private spot = new Group();
  private shade = new ShadowMaterial({ opacity: 0.4 }); private reach = { value: 1.45 };
  private car: Group | null = null; private lamps = new Group(); private wheels: Object3D[] = []; private pump: Group | null = null; private shot: Shot = 'one';
  /** rug and floor lamp while he lives in a flat */
  private home: Home | null = null;
  /** the light of the lamp beside his bed, on him and around it, and the shadows of bed and table */
  private lamp = new Group(); private bulb = new PointLight('#ffedd2', 0, 3.4, 1.8); private halo = glow(1.05, '#ffe0ba');
  private c: Cond | null = null; private on = false; private raf = 0; private was = 0; private turn = 0.3; private dist = 9.2;
  private m: YuraMarker;
  private pitch: () => number; private bearing: () => number; private far: () => boolean; private moving: () => boolean;

  /** the model is here and the graphics card has its programs: the first picture does not stop the page */
  ready: Promise<void>;

  /** moving: the map is on its way */
  constructor(m: YuraMarker, view: { pitch: () => number; bearing: () => number; far: () => boolean; moving: () => boolean }) {
    this.m = m; this.pitch = view.pitch; this.bearing = view.bearing; this.far = view.far; this.moving = view.moving;
    const floor = new Mesh(new PlaneGeometry(16, 16), this.shade); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(lite ? 512 : 1024); this.sun.shadow.radius = 2.6; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.03;
    const s = this.sun.shadow.camera; s.left = s.bottom = -3.6; s.right = s.top = 3.6; s.near = 1; s.far = 30;
    // a low sun makes long shadows: they fade out before the picture ends
    this.shade.onBeforeCompile = (x) => {
      x.uniforms.uR = this.reach;
      x.vertexShader = 'varying vec2 vP;\n' + x.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;');
      x.fragmentShader = 'varying vec2 vP; uniform float uR;\n' + x.fragmentShader.replace('opacity * (', 'opacity * (1. - smoothstep(uR * .35, uR, length(vP * vec2(1., .8)))) * (');
    };
    soft(this.shade); soft(this.halo.material);
    this.scene.add(floor, this.sun, this.sun.target, this.spot); for (const o of [this.bulb, this.halo]) o.position.set(-BULB.x, BULB.y, -BULB.z); this.lamp.add(this.bulb, this.halo, under(1.72, 2.2, 0, -0.12), under(0.42, 0.5, 1.2, -1.15)); this.lamp.visible = false;
    on(['fix', 'weather'], () => this.feed()); onShow(() => { this.feed(); return this.coming; }); setInterval(() => this.feed(), 20e3); onBack(() => this.feed());
    this.ready = this.prepare(); if (import.meta.env.DEV) Object.assign(window, { pin: this });
  }
  private async prepare(): Promise<void> {
    await Promise.all([this.fetch(cond()), this.air.ready(), cond().doing === 'car' ? noiseAhead() : null]); // the snow on his car is painted while the files are on their way
    while (document.documentElement.hasAttribute('data-near')) await new Promise((r) => setTimeout(r, 400)); // the big scene has him now and keeps him
    // one thing after another, so that the page can answer in between
    await untouched(); const c = cond(); this.shine(c); await untouched(); if (around(c) === 'flat') { this.rooms(); await untouched(); }
    this.drives = c.doing === 'car'; this.feed(true); await untouched(); await prepare(this.scene, this.cam); await rehearse(() => { this.cast = 0; this.draw(0); });
  }
  /** What he wears and uses there, all at the same time. */
  private async fetch(c: Cond): Promise<void> { await Promise.all([this.yura.need(around(c), poseOf(c)), c.doing === 'car' ? this.needCar().catch((e) => { console.warn(e); }) : null]); }
  /** the car may be shown: it is here and the graphics card knows it, or it could not be loaded and he stands there without it */
  private drives = false; private asked = 0;
  private fits(c: Cond): boolean { return this.yura.fit(around(c)) && (c.doing !== 'car' || this.drives); }
  /** He is somewhere else now, and his things for that place are still on their way: until they have come and the graphics card knows them he stays as he was. */
  private coming: Promise<void> | null = null;
  private follow(c: Cond): Promise<void> {
    return this.coming ??= (async () => {
      try { await this.fetch(c); if (this.on) await this.learn(c); this.drives ||= c.doing === 'car'; } catch (e) { console.warn(e); return; } finally { this.coming = null; } // the next look at the data tries again
      const now = cond(); if (this.fits(now)) this.feed(); else if (around(now) !== around(c) || now.doing !== c.doing) await this.follow(now); // meanwhile he does something else again
    })();
  }
  /** The graphics card learns what he needs there, in the light he will have there: with the lamp of the flat or the one beside his bed all programs are others than under the sky. */
  private learn(c: Cond): Promise<void> {
    const k = around(c), flat = k === 'flat', bed = k === 'bedroom', y = this.yura.root; if (flat) this.rooms(); if (bed && !this.lamp.parent) y.add(this.lamp); const h = this.home?.root;
    const as = (f: () => void): void => { const was = [h?.visible, this.lamp.visible]; if (h) h.visible = flat; this.lamp.visible = bed; try { f(); } finally { if (h) h.visible = !!was[0]; this.lamp.visible = !!was[1]; } };
    return prepare(this.scene, this.cam, { gap: 16, as: Object.assign(as, { key: `pin ${flat} ${bed}` }), skip: (o) => (o === h && !flat) || (o === this.lamp && !bed) || (o === this.car && c.doing !== 'car') || (o === this.pump && !c.fuel) });
  }
  private async needCar(): Promise<void> {
    if (this.car) return; this.asked = performance.now();
    const g = await best('car'); if (this.car) return;
    const o = g.scene.clone(true); this.car = new Group(); this.car.add(o); this.car.visible = false; this.spot.add(this.car);
    meshes(o, (x, mat) => { x.castShadow = mat.name !== 'Glass'; });
    thawCar(o); if (!lite) this.lamps.add(lit());
    for (const x of [0.62, -0.62]) { const a = glow(1.3, '#fff4e2'); a.position.set(x, 0.7, 2.36); const b = glow(0.7, '#ff2a18'); b.position.set(x * 1.05, 0.8, -2.28); soft(a.material); soft(b.material); this.lamps.add(a, b); } this.car.add(this.lamps);
    for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) { const w = o.getObjectByName(n); if (w) this.wheels.push(w); }
  }

  /** the fuel pump beside his table */
  private fuel(): void {
    const m = this.yura.pump; if (this.pump || !m) return;
    this.pump = new Group(); this.pump.add(m); m.castShadow = true; m.frustumCulled = false; this.pump.position.set(0.3, 0, -1.05); this.pump.rotation.y = 0.1; this.pump.scale.setScalar(0.72); this.pump.visible = false; this.spot.add(this.pump);
  }

  enter(): void {
    if (this.on) return;
    this.on = true;
    const r = gl(), cv = r.domElement;
    cv.removeAttribute('style'); r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMappingExposure = 1; r.setClearColor(0, 0); this.w = 0;
    this.feed(); this.draw(0); this.last?.remove(); this.last = null; this.m.el.querySelector('.fig')!.append(cv); this.m.el.dataset.model = '';
    this.was = performance.now(); this.raf = requestAnimationFrame(this.loop);
  }
  /** The big scene takes the canvas. His last picture stays here while the map is still in sight. */
  leave(): void {
    if (this.on) { this.draw(0); const cv = gl().domElement, c = (this.last = document.createElement('canvas')); c.width = cv.width; c.height = cv.height; c.style.cssText = `width:${this.w}px;height:${this.h}px;left:${cv.style.left};top:${cv.style.top}`; c.getContext('2d')!.drawImage(cv, 0, 0); cv.after(c); }
    this.on = false; cancelAnimationFrame(this.raf); clearTimeout(this.nap); this.lamp.removeFromParent(); // in the big scene his lamp is another one
  }
  private last: HTMLCanvasElement | null = null;
  private size(): void {
    const { w, top, foot, reach, up } = SHOT[this.shot], h = top + foot; if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; const r = gl(), cv = r.domElement, k = r.getPixelRatio(); r.setSize(w, h); cv.style.left = -w / 2 + 'px'; cv.style.top = -(top + up) + 'px'; frame.value.set(w * k, h * k, 22 * k);
    this.cam.fov = (Math.atan(h / 2 / FOCUS) * 360) / Math.PI; this.cam.aspect = w / h; this.cam.setViewOffset(w, h, 0, h / 2 - top, w, h); this.reach.value = reach;
  }

  private feed(first = false): void {
    if (!this.on && !first) return;
    let c = cond(); if (!this.fits(c)) { void this.follow(c); if (!this.c) return; c = this.c; } this.c = c; this.cast = 0;
    lie(c.load, c.snow);
    const drive = c.doing === 'car'; if (drive && !this.car && performance.now() - this.asked > 15e3) void this.follow(c); // it could not be loaded: once more
    const k = around(c), table = !!k, inCar = drive && !!this.car, y = this.yura.root, moved = y.parent !== (inCar ? this.car : this.spot);
    if (this.car) this.car.visible = inCar;
    if (table && c.fuel) this.fuel(); if (this.pump) { this.pump.visible = table && c.fuel; paintPump(this.pump, c.spot); }
    if (inCar) { this.car!.add(y); y.position.set(-0.37, 0.28, 0.1); } else { this.spot.add(y); y.position.set(0, 0, 0); }
    y.rotation.set(0, 0, 0); y.visible = true; if (k) this.yura.place(k);
    // he is behind the door of a restroom: only his backpack waits on the map
    { const b = this.yura.bag; if (b) { b.visible = table && k === 'wc'; b.position.set(0, 0, 0); b.rotation.y = Math.PI + 0.35; } }
    this.yura.party = c.goal; this.yura.talking = c.act === 'talking'; this.yura.pose(drive && !inCar ? 'idle' : poseOf(c), moved); this.yura.pace(Math.max(1.1, c.speed / 3.6));
    const bed = table && this.yura.asleep; this.shot = inCar ? 'car' : bed ? 'bed' : table ? 'table' : 'one'; this.size(); if (bed) { y.position.set(-0.05, 0, 0.59); this.yura.heave = 0.024; }
    // light: the real sun when it is up, otherwise a soft lamp so that he is never lost in the dark
    const l = this.shine(c), day = Math.max(0, Math.min(1, (c.sun.alt + 3) / 4));
    this.sun.color.copy(l.sun).lerp(new Color('#ffe3c4'), 1 - day); this.sun.intensity = day > 0.5 ? Math.min(5, Math.max(2, l.sunI)) : 2.6;
    this.shade.opacity = 0.24 + 0.2 * day;
    if (bed) { this.yura.root.add(this.lamp); this.yura.dawn(2 - 0.6 * day, l.amb.clone().multiplyScalar((l.ambI / Math.PI) * 1.6 * day), day); this.bulb.intensity = 2 - 1.1 * day; (this.halo.material as SpriteMaterial).opacity = 0.42 * (1 - day); } this.lamp.visible = bed;
    { const at = table && k === 'flat'; if (at) this.rooms(); if (this.home) { this.home.root.visible = at; this.home.day(day); } }
    const dark = Math.max(0, Math.min(1, (2 - c.sun.alt) / 5)); this.lamps.visible = dark > 0.05; for (const x of this.lamps.children as (Sprite | Mesh)[]) (x.material as MeshBasicMaterial).opacity = dark * (0.3 + 0.7 * dark);
    this.aim();
  }
  /** the sky as a soft lamp around him */
  private shine(c: Cond): Light { const l = lightOf(c); this.scene.environment = this.air.make(c, l, dir(c.sun.az, c.sun.alt, c.heading), 0, 0); this.scene.environmentIntensity = Math.max(1, 1.9 / l.ambI); return l; }
  /** the rug and the lamp of the flat */
  private rooms(): void { if (this.home) return; const r = (this.home = homely()).root; r.visible = false; this.spot.add(r); soft(this.home.halo.material); }
  /** the sun turns with the map */
  private aim(): void {
    const c = this.c; if (!c) return;
    const low = c.sun.alt < -1, az = ((low ? 215 : c.sun.az - this.bearing()) * Math.PI) / 180, alt = (Math.max(24, low ? 52 : c.sun.alt) * Math.PI) / 180;
    this.sun.position.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).multiplyScalar(12);
  }
  private draw(dt: number): void {
    const c = this.c; if (!c) return;
    const inCar = this.shot === 'car', moving = c.doing === 'car' || c.doing === 'walk';
    // standing he looks at you; moving he looks where he goes; at the table one sees him from the side
    let want = moving ? Math.PI - (this.m.facing() * Math.PI) / 180 : this.shot === 'table' ? 0.78 : this.shot === 'bed' ? -1.12 : 0.34; want = this.turn + (((want - this.turn + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.turn = dt ? this.turn + (want - this.turn) * Math.min(1, dt * 4) : want; this.spot.rotation.y = this.turn;
    this.dist += (SHOT[this.shot].dist - this.dist) * (dt ? Math.min(1, dt * 5) : 1);
    const e = ((13 + (90 - Math.min(80, this.pitch())) * 0.26) * Math.PI) / 180;
    this.cam.position.set(0, Math.sin(e) * this.dist, Math.cos(e) * this.dist); this.cam.lookAt(0, 0, 0);
    if (inCar && this.lamps.visible) { const to = Math.cos(this.turn); this.lamps.children.forEach((x, i, l) => { const k = i - (l.length - 4); if (k >= 0) x.visible = (k % 2 ? -to : to) > -0.12; }); } // lamps on the far side are behind the car
    if (inCar) for (const w of this.wheels) w.rotation.x += Math.min(26, c.speed / 3.6 / 0.32) * dt;
    this.aim(); this.yura.update(dt, moving ? null : this.cam.position);
    // half of all drawing goes into his shadow: it follows him a picture or two later, nobody sees that
    const r = gl(), sh = r.shadowMap; sh.autoUpdate = false; if (this.cast-- <= 0) { sh.needsUpdate = true; this.cast = lite ? 2 : 1; } r.render(this.scene, this.cam); sh.autoUpdate = true;
  }
  /** pictures until the shadow is drawn again */
  private cast = 0;
  /** Asks for the next picture. Phones draw him in every second one: while nobody moves the map, the one between is not asked for at all. With each the browser counts through its own small animations too, and that was a third of all work at rest. */
  private ask(ms = 0): void { if (ms) this.nap = window.setTimeout(() => this.ask(), ms); else this.raf = requestAnimationFrame(this.loop); }
  private nap = 0;
  /** tilt and turn of the map in his last picture */
  private seen = [0, 0];
  private loop = (t: number): void => {
    if (!this.on) return;
    // while the big scene is being built the machine works for that one
    const d = t - this.was, wait = document.documentElement.dataset.wait === ''; if (this.far()) return this.ask(120); if (d < (lite ? 31 : 15)) return this.ask();
    // under a moving map the graphics card belongs to the map: he goes along as he is and breathes on a little slower, unless the map tilts or turns
    const p = this.pitch(), b = this.bearing(), turned = Math.abs(p - this.seen[0]) + Math.abs(b - this.seen[1]) > 0.4, gap = calm.matches ? (turned ? 60 : 900) : wait ? 110 : this.moving() ? (turned ? (lite ? 48 : 15) : lite ? 100 : 31) : 0;
    if (d < gap) return this.ask(); this.ask(lite && !this.moving() ? 20 : 0); this.seen = [p, b]; this.was = t; this.draw(Math.min(0.12, d / 1000));
  };
}
