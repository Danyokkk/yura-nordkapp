// The small 3D Yura who stands on the map: lit by the sun of the place where he is, turned the way he goes, driving when he drives.
import { AdditiveBlending, CanvasTexture, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene, ShadowMaterial, type Object3D, type Sprite } from 'three';
import { on } from '../live.ts';
import { onShow } from '../core/show.ts';
import { ahead } from '../ui/ahead.ts';
import type { YuraMarker } from '../ui/yura.ts';
import { calm } from '../ui/dom.ts';
import { cond, roomOf, type Cond } from './cond.ts';
import { glow } from './fall.ts';
import { homely, type Home } from './home.ts';
import { lie, thawCar } from './thaw.ts';
import { best, gl, lite, meshes, onBack } from './gl.ts';
import { SkyLight, dir, lightOf } from './sky.ts';
import { paintPump } from './paint.ts';
import { prepare } from './prepare.ts';
import { cardOf, poseOf, theYura } from './yura3d.ts';

const H = 250, DOWN = 74; // CSS pixels; the feet stand DOWN pixels under the middle
type Shot = 'one' | 'car' | 'table';
/** width of the picture, distance of the camera, how far shadows reach: the car is longer than he is tall, a table needs room too. up: the table stands in front of him, so all of it is lifted off the name of the town */
const SHOT: Record<Shot, { w: number; dist: number; reach: number; up: number }> = { one: { w: 230, dist: 9.2, reach: 1.45, up: 0 }, car: { w: lite ? 330 : 460, dist: 16.8, reach: 3.5, up: 0 }, table: { w: 300, dist: 6.9, reach: 1.42, up: 20 } };
/** What the headlights throw on the road: two cones that grow together, 1 = the bumper. */
function lit(): Mesh {
  const W = 96, L = 128, c = Object.assign(document.createElement('canvas'), { width: W, height: L }).getContext('2d')!, im = c.createImageData(W, L);
  for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) { const u = (x + 0.5) / W * 2 - 1, v = 1 - (y + 0.5) / L, w = 0.09 + 0.42 * v, k = (Math.exp(-(((u - 0.2) / w) ** 2)) + Math.exp(-(((u + 0.2) / w) ** 2))) * Math.min(1, v / 0.05) * (1 - v) ** 1.7 * Math.min(1, (1 - Math.abs(u)) * 5), i = (y * W + x) * 4; im.data[i] = 255; im.data[i + 1] = 240; im.data[i + 2] = 212; im.data[i + 3] = Math.min(255, 205 * k); }
  c.putImageData(im, 0, 0); const t = new CanvasTexture(c.canvas); t.colorSpace = SRGBColorSpace;
  const m = new Mesh(new PlaneGeometry(6.2, 7.4), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false })); m.rotation.set(-Math.PI / 2, 0, Math.PI); m.position.set(0, 0.03, 2.15 + 3.7); m.renderOrder = 1; return m;
}
export class Pin {
  private scene = new Scene();
  private cam = new PerspectiveCamera(20, 1, 0.5, 80); private w = 0;
  private yura = theYura();
  private air = new SkyLight(gl());
  private sun = new DirectionalLight(0xffffff, 2);
  private spot = new Group();
  private shade = new ShadowMaterial({ opacity: 0.4 }); private reach = { value: 1.45 };
  private car: Group | null = null; private lamps = new Group(); private wheels: Object3D[] = []; private pump: Group | null = null; private shot: Shot = 'one';
  /** rug and floor lamp while he lives in a flat */
  private home: Home | null = null;
  private c: Cond | null = null; private on = false; private raf = 0; private was = 0; private turn = 0.3; private dist = 9.2;
  private m: YuraMarker;
  private pitch: () => number; private bearing: () => number; private far: () => boolean;

  /** the model is here and the graphics card has its programs: the first picture does not stop the page */
  ready: Promise<void>;

  constructor(m: YuraMarker, view: { pitch: () => number; bearing: () => number; far: () => boolean }) {
    this.m = m; this.pitch = view.pitch; this.bearing = view.bearing; this.far = view.far;
    const floor = new Mesh(new PlaneGeometry(16, 16), this.shade); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(lite ? 512 : 1024); this.sun.shadow.radius = 2.6; this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.03;
    const s = this.sun.shadow.camera; s.left = s.bottom = -3.6; s.right = s.top = 3.6; s.near = 1; s.far = 30;
    // a low sun makes long shadows: they fade out before the picture ends
    this.shade.onBeforeCompile = (x) => {
      x.uniforms.uR = this.reach;
      x.vertexShader = 'varying vec2 vP;\n' + x.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;');
      x.fragmentShader = 'varying vec2 vP; uniform float uR;\n' + x.fragmentShader.replace('opacity * (', 'opacity * smoothstep(uR, uR * .35, length(vP * vec2(1., .8))) * (');
    };
    this.scene.add(floor, this.sun, this.sun.target, this.spot);
    on(['fix', 'weather'], () => this.feed()); onShow(() => this.feed()); setInterval(() => this.feed(), 20e3); onBack(() => this.feed());
    this.ready = this.yura.ready.then(() => this.prepare()); if (import.meta.env.DEV) Object.assign(window, { pin: this });
  }
  private async prepare(): Promise<void> {
    if (cond().doing === 'rest') await this.needTable().catch(() => {});
    while (document.documentElement.hasAttribute('data-near')) await new Promise((r) => setTimeout(r, 400)); // the big scene has him now and keeps him
    this.feed(true); await prepare(this.scene, this.cam);
  }
  private async needCar(): Promise<void> {
    if (this.car) return;
    const g = await best('car'); if (this.car) return;
    const o = g.scene.clone(true); this.car = new Group(); this.car.add(o); this.car.visible = false; this.spot.add(this.car);
    meshes(o, (x, mat) => { x.castShadow = mat.name !== 'Glass'; });
    thawCar(o); if (!lite) this.lamps.add(lit());
    for (const x of [0.62, -0.62]) { const a = glow(1.3, '#fff4e2'); a.position.set(x, 0.7, 2.36); const b = glow(0.7, '#ff2a18'); b.position.set(x * 1.05, 0.8, -2.28); this.lamps.add(a, b); } this.car.add(this.lamps);
    for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) { const w = o.getObjectByName(n); if (w) this.wheels.push(w); }
    this.feed();
  }

  /** table, food and a fuel pump, when he sits down somewhere */
  private async needTable(): Promise<void> {
    if (this.pump) return;
    await (poseOf(cond()) === 'type' ? this.yura.open().catch(() => this.yura.sitDown()) : this.yura.sitDown()); const m = this.yura.pump; if (this.pump || !m) return;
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
    if (this.on) { this.draw(0); const cv = gl().domElement, c = (this.last = document.createElement('canvas')); c.width = cv.width; c.height = cv.height; c.style.cssText = `width:${this.w}px;height:${H}px;left:${cv.style.left};top:${cv.style.top}`; c.getContext('2d')!.drawImage(cv, 0, 0); cv.after(c); }
    this.on = false; cancelAnimationFrame(this.raf);
  }
  private last: HTMLCanvasElement | null = null;
  private size(): void {
    const { w, reach, up } = SHOT[this.shot]; if (w === this.w) return;
    this.w = w; const cv = gl().domElement; gl().setSize(w, H); cv.style.left = -w / 2 + 'px'; cv.style.top = -(H / 2 + DOWN + up) + 'px';
    this.cam.aspect = w / H; this.cam.setViewOffset(w, H, 0, -DOWN, w, H); this.reach.value = reach;
  }

  private feed(first = false): void {
    const c = (this.c = cond()); if (!this.on && !first) return;
    lie(c.load, c.snow);
    const drive = c.doing === 'car'; if (drive) this.needCar().catch(() => {});
    const rest = c.doing === 'rest'; if (rest && !this.pump) this.needTable().then(() => { if (this.pump) this.feed(); }).catch(() => {});
    const inCar = drive && !!this.car, table = rest && !!this.pump, y = this.yura.root, moved = y.parent !== (inCar ? this.car : this.spot);
    if (this.car) this.car.visible = inCar;
    if (this.pump) { this.pump.visible = table && c.fuel; paintPump(this.pump, c.spot); }
    this.shot = inCar ? 'car' : table ? 'table' : 'one';
    if (inCar) { this.car!.add(y); y.position.set(-0.37, 0.28, 0.1); } else { this.spot.add(y); y.position.set(0, 0, 0); }
    y.rotation.set(0, 0, 0); y.visible = true; this.size(); const k = rest ? roomOf(c) : 'station'; if (table) this.yura.place(k).catch(() => {});
    // he is behind the door of a restroom: only his backpack waits on the map
    { const b = this.yura.bag; if (b) { b.visible = table && k === 'wc'; b.position.set(0, 0, 0); b.rotation.y = Math.PI + 0.35; } }
    this.yura.party = c.goal; this.yura.talking = c.act === 'talking'; this.yura.pose(drive && !inCar ? 'walk' : poseOf(c), moved); this.yura.pace(Math.max(1.1, c.speed / 3.6));
    const card = cardOf(c, ahead(3)); if (card) this.yura.sign(...card);
    // light: the real sun when it is up, otherwise a soft lamp so that he is never lost in the dark
    const l = lightOf(c), day = Math.max(0, Math.min(1, (c.sun.alt + 3) / 4));
    this.scene.environment = this.air.make(c, l, dir(c.sun.az, c.sun.alt, c.heading), 0, 0); this.scene.environmentIntensity = Math.max(1, 1.9 / l.ambI);
    this.sun.color.copy(l.sun).lerp(new Color('#ffe3c4'), 1 - day); this.sun.intensity = day > 0.5 ? Math.min(5, Math.max(2, l.sunI)) : 2.6;
    this.shade.opacity = 0.24 + 0.2 * day;
    { const at = table && k === 'flat'; if (at && !this.home) this.spot.add((this.home = homely()).root); if (this.home) { this.home.root.visible = at; this.home.day(day); } }
    const dark = Math.max(0, Math.min(1, (2 - c.sun.alt) / 5)); this.lamps.visible = dark > 0.05; for (const x of this.lamps.children as (Sprite | Mesh)[]) (x.material as MeshBasicMaterial).opacity = dark * (0.3 + 0.7 * dark);
    gl().domElement.style.maskImage = inCar && !lite ? 'linear-gradient(90deg,#0000,#000 14%,#000 86%,#0000),linear-gradient(#000 88%,#0000)' : ''; gl().domElement.style.maskComposite = 'intersect'; // light must not end at the edge of the picture
    this.aim();
  }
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
    let want = moving ? Math.PI - (this.m.facing() * Math.PI) / 180 : this.shot === 'table' ? 0.78 : 0.34; want = this.turn + (((want - this.turn + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    this.turn = dt ? this.turn + (want - this.turn) * Math.min(1, dt * 4) : want; this.spot.rotation.y = this.turn;
    this.dist += (SHOT[this.shot].dist - this.dist) * (dt ? Math.min(1, dt * 5) : 1);
    const e = ((13 + (90 - Math.min(80, this.pitch())) * 0.26) * Math.PI) / 180;
    this.cam.position.set(0, Math.sin(e) * this.dist, Math.cos(e) * this.dist); this.cam.lookAt(0, 0, 0);
    if (inCar && this.lamps.visible) { const to = Math.cos(this.turn); this.lamps.children.forEach((x, i, l) => { const k = i - (l.length - 4); if (k >= 0) x.visible = (k % 2 ? -to : to) > -0.12; }); } // lamps on the far side are behind the car
    if (inCar) for (const w of this.wheels) w.rotation.x += Math.min(26, c.speed / 3.6 / 0.32) * dt;
    this.aim(); this.yura.update(dt, moving ? null : this.cam.position);
    gl().render(this.scene, this.cam);
  }
  private loop = (t: number): void => {
    if (!this.on) return;
    this.raf = requestAnimationFrame(this.loop);
    // while the big scene is being built the machine works for that one
    const d = t - this.was, wait = document.documentElement.dataset.wait === ''; if (d < (calm.matches ? 900 : wait ? 110 : lite ? 31 : 15) || this.far()) return;
    this.was = t; this.draw(Math.min(0.08, d / 1000));
  };
}
