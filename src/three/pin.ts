// The small 3D Yura who stands on the map: lit by the sun of the place where he is, turned the way he goes, driving when he drives.
import { Color, DirectionalLight, Group, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, type Object3D } from 'three';
import { on } from '../live.ts';
import { ahead } from '../ui/ahead.ts';
import type { YuraMarker } from '../ui/yura.ts';
import { calm } from '../ui/dom.ts';
import { cond, type Cond } from './cond.ts';
import { lie, thawCar } from './thaw.ts';
import { best, gl, lite, meshes, onBack } from './gl.ts';
import { SkyLight, dir, lightOf } from './sky.ts';
import { paintPump } from './paint.ts';
import { prepare } from './prepare.ts';
import { cardOf, poseOf, theYura } from './yura3d.ts';

const H = 250, DOWN = 74; // CSS pixels; the feet stand DOWN pixels under the middle
type Shot = 'one' | 'car' | 'table';
/** width of the picture, distance of the camera, how far shadows reach: the car is longer than he is tall, a table needs room too. up: the table stands in front of him, so all of it is lifted off the name of the town */
const SHOT: Record<Shot, { w: number; dist: number; reach: number; up: number }> = { one: { w: 230, dist: 9.2, reach: 1.45, up: 0 }, car: { w: 330, dist: 16.8, reach: 3.5, up: 0 }, table: { w: 300, dist: 6.9, reach: 1.42, up: 20 } };
export class Pin {
  private scene = new Scene();
  private cam = new PerspectiveCamera(20, 1, 0.5, 80); private w = 0;
  private yura = theYura();
  private air = new SkyLight(gl());
  private sun = new DirectionalLight(0xffffff, 2);
  private spot = new Group();
  private shade = new ShadowMaterial({ opacity: 0.4 }); private reach = { value: 1.45 };
  private car: Group | null = null; private wheels: Object3D[] = []; private pump: Group | null = null; private shot: Shot = 'one';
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
    on(['fix', 'weather'], () => this.feed()); setInterval(() => this.feed(), 20e3); onBack(() => this.feed());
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
    thawCar(o);
    for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) { const w = o.getObjectByName(n); if (w) this.wheels.push(w); }
    this.feed();
  }

  /** table, food and a fuel pump, when he sits down somewhere */
  private async needTable(): Promise<void> {
    if (this.pump) return;
    await this.yura.sitDown(); const m = this.yura.pump; if (this.pump || !m) return;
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
    y.rotation.set(0, 0, 0); y.visible = true; this.size(); if (this.yura.bag) this.yura.bag.visible = false;
    this.yura.party = c.goal; this.yura.talking = c.act === 'talking'; this.yura.pose(drive && !inCar ? 'walk' : poseOf(c), moved); this.yura.pace(Math.max(1.1, c.speed / 3.6));
    const card = cardOf(c, ahead(3)); if (card) this.yura.sign(...card);
    // light: the real sun when it is up, otherwise a soft lamp so that he is never lost in the dark
    const l = lightOf(c), day = Math.max(0, Math.min(1, (c.sun.alt + 3) / 4));
    this.scene.environment = this.air.make(c, l, dir(c.sun.az, c.sun.alt, c.heading), 0, 0); this.scene.environmentIntensity = Math.max(1, 1.9 / l.ambI);
    this.sun.color.copy(l.sun).lerp(new Color('#ffe3c4'), 1 - day); this.sun.intensity = day > 0.5 ? Math.min(5, Math.max(2, l.sunI)) : 2.6;
    this.shade.opacity = 0.24 + 0.2 * day;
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
