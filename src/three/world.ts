// «Поруч»: the road where Yura is, rebuilt from live data. Real light, weather, stars and aurora; the forest is drawn from imagination.
import {
  Color, DirectionalLight, FogExp2, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene, SpotLight, Sphere, Ray, Raycaster, BoxGeometry,
  Vector2, Vector3, AnimationMixer, CanvasTexture, SRGBColorSpace, type AnimationAction, type Sprite, type WebGLRenderer,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { bare } from '../core/device.ts';
import type { Ahead } from '../ui/ahead.ts';
import type { Cond } from './cond.ts';
import { Breath, Fall, beam, glow } from './fall.ts';
import { Film } from './film.ts';
import { best, gl, lite, meshes, model, plateUv } from './gl.ts';
import { L as TILE, Land, SPOT, ground, roadX, roadY, slopeX, slopeY, tile } from './land.ts';
import { noiseTex } from './noise.ts';
import { prepare, task } from './prepare.ts';
import { Sky, SkyLight, dir, lightOf, type Light } from './sky.ts';
import { lie, thawCar, uncover } from './thaw.ts';
import { AIM, HOME, MIRRORED, REACH, ROAD, Station } from './station.ts';
import { Sound } from './sound.ts';
import { SEATED, cardOf, poseOf, theYura } from './yura3d.ts';

const LANE = 1.8;
type Mode = 'stand' | 'walk' | 'car' | 'rest';
interface Car { root: Group; wheels: Object3D[]; z: number; v: number; dir: 1 | -1; on: boolean; glows: Sprite[]; tails: Sprite[]; beams: MeshStandardMaterial[]; look: boolean }
export interface Pads { left: number; right: number; top: number; bottom: number }

/** what this machine managed today, so the next opening is smooth from the start */
function paceWas(): number { try { const [n, t] = (localStorage.getItem('yuraPace') ?? '').split(' ').map(Number); return t > Date.now() - 864e5 && n > 0 && n < 4 ? n : 0; } catch { return 0; } }

export class World {
  scene = new Scene();
  cam = new PerspectiveCamera(38, 1, 0.1, 1400);
  yura = theYura();
  sound = new Sound();
  private r: WebGLRenderer = gl();
  private sky = new Sky(this.scene);
  private land = new Land();
  private fall = new Fall(this.scene);
  private breath = new Breath(this.scene);
  private air = new SkyLight(this.r);
  /** phones draw straight to the screen */
  private film = lite ? null : new Film(this.r);
  private sun = new DirectionalLight(0xffffff, 1);
  private lamp = new SpotLight('#ffe2c4', 0, 40, 0.86, 1, 1.8);
  /** the two headlights of the nearest car: a wet road shows two streaks */
  private heads = Array.from({ length: 2 }, () => new SpotLight('#fff4e6', 0, 110, 1.4, 1, 1.25));
  private fill = new DirectionalLight('#cfe0ff', 0);
  private cone = beam();
  private hero: Car | null = null; private wheelman: Object3D | null = null; private cars: Car[] = []; private nextCar = 2.5;
  private pen: { root: Object3D; mixer: AnimationMixer; acts: Map<string, AnimationAction>; now: string } | null = null;
  private c: Cond | null = null; private L: Light | null = null;
  /** the filling station where he sits down; loaded the first time he does */
  private inn: Station | null = null; private seat: Promise<void> | null = null; private seated = false;
  /** the way is done: the plateau, the globe, no traffic */
  private goal = false; private flapAt = 2;
  private T = SPOT; private v = 0; private mode: Mode = 'stand'; private t = 0; private wind = new Vector3();
  // camera: angles around him, the values follow the wanted ones
  private yaw = 0; private pitch = 0; private zoom = 0; private toYaw = 0; private toPitch = 0; private toZoom = 0; private touched = false; private target = new Vector3(0, 1.1, 0);
  private W = 1; private H = 1; private px = 1; private slow = paceWas(); private pads: Pads = { left: 0, right: 0, top: 0, bottom: 0 };
  ready: Promise<unknown>;

  /** the heavy parts one after another, the page breathes in between */
  static async make(): Promise<World> { for (const f of [noiseTex, tile]) { f(); await task(); } return new World(); }
  constructor() {
    const s = this.scene;
    s.fog = new FogExp2(0xffffff, 0.004);
    s.add(this.sun, this.sun.target, this.lamp, this.lamp.target, ...this.heads, ...this.heads.map((x) => x.target), this.fill, this.fill.target, this.land.root, this.land.cape, this.cone);
    const cam = this.sun.shadow.camera; cam.left = -13; cam.right = 13; cam.top = 13; cam.bottom = -13; cam.near = 1; cam.far = 80;
    this.sun.shadow.mapSize.setScalar(lite ? 1024 : 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 3;
    this.lamp.shadow.mapSize.setScalar(lite ? 512 : 1024); this.lamp.shadow.bias = -0.0006; this.lamp.shadow.normalBias = 0.03; this.lamp.shadow.camera.near = 1; this.lamp.shadow.radius = 4;
    this.ready = Promise.all([this.land.ready, this.yura.ready, this.loadCars(), this.loadPenguin().catch(() => {})]); // never a road without him
    for (const l of [this.sun, this.lamp, ...this.heads, this.fill]) l.layers.enable(MIRRORED);
    this.view(true);
  }
  /** the ground of the road is drawn; the room can do without it */
  get paved(): Promise<void> { return this.land.paved; }
  /** the room has come and the scene moves into it; the page around it follows */
  changed: () => void = () => {};
  /** Loads the room, the table and his bare hands. */
  sit(): Promise<void> {
    return (this.seat ??= (async () => {
      const s = new Station(this.r); await Promise.all([s.ready, this.yura.sitDown(), this.land.ready, this.ready]);
      s.root.add(this.land.wood()); this.scene.add(s.root); this.yura.root.traverse((o) => o.layers.enable(MIRRORED)); this.pen?.root.traverse((o) => o.layers.enable(MIRRORED));
      // the room gets ready while the road is still in sight
      if (this.c) for (const o of [s.root, this.yura.root, this.pen?.root, this.hero?.root]) if (o) await prepare(o, this.cam, { scene: this.scene, as: this.into(true, false), gap: 16 });
      this.inn = s; this.seated = true;
    })().catch((e) => { this.seat = null; throw e; }));
  }
  /** What programs depend on: where the picture goes and which light throws the shadow. */
  private into(lamp = this.lamp.castShadow, sun = this.sun.castShadow): (f: () => void) => void {
    return (f) => {
      const r = this.r, was = r.getRenderTarget(), L = this.lamp, S = this.sun, l = L.castShadow, d = S.castShadow; r.setRenderTarget(this.film && this.level(this.slow).film ? this.film.target : null); L.castShadow = lamp; S.castShadow = sun;
      try { f(); } finally { L.castShadow = l; S.castShadow = d; r.setRenderTarget(was); }
    };
  }
  /** Everything for the first picture. In the room nothing of the road is in sight: it follows in `spare`. */
  private async programs(): Promise<void> {
    const rest = this.mode === 'rest'; await prepare(this.scene, this.cam, { as: this.into(), skip: (o) => (rest ? !o.visible : o === this.land.cape && !this.goal) });
    if (!this.mine) await prepare(this.yura.root, this.cam, { scene: this.scene, as: this.into() });
    if (this.film && this.level(this.slow).film) await this.film.prepare();
  }
  /** While he sits, the road gets ready behind his back: he may leave any minute. */
  private road = false; private out: [boolean, boolean] = [true, false];
  private spare(): void {
    if (this.road || this.mode !== 'rest') return;
    this.road = true; setTimeout(() => { prepare(this.scene, this.cam, { as: this.into(...this.out), skip: (o) => o === this.land.cape, gap: 60 }).catch(() => {}); }, 5000);
  }
  /** The first state of the scene, before anybody sees it. */
  async warm(c: Cond, rows: Ahead[]): Promise<void> { const e = this.r.toneMappingExposure; this.set(c, rows); this.r.toneMappingExposure = e; await this.programs(); }

  // ------------------------------------------------------------ models
  private async loadCars(): Promise<void> {
    const g = await best('car'), paints = ['#ffffff', '#8fa3b8', '#3c4650', '#a33a30'];
    const make = (paint: string): Car => {
      const root = new Group(), o = g.scene.clone(true), wheels: Object3D[] = [], beams: MeshStandardMaterial[] = [];
      meshes(o, (m, mat) => { m.castShadow = true; m.receiveShadow = false; if (mat.name === 'Paint') { const k = (mat as MeshStandardMaterial).clone(); k.color.set(paint); m.material = k; } if (mat.name === 'Headlight') { const k = (mat as MeshStandardMaterial).clone(); beams.push(k); m.material = k; } if (mat.name === 'Glass') { m.castShadow = false; const k = (mat as MeshStandardMaterial).clone(); k.opacity = 0.55; m.material = k; } });
      thawCar(o);
      for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) { const w = o.getObjectByName(n); if (w) wheels.push(w); }
      const glows: Sprite[] = [], tails: Sprite[] = [];
      for (const x of [0.62, -0.62]) { const a = glow(1.5, '#fff4e2'); a.position.set(x, 0.7, 2.36); const b = glow(0.8, '#ff2a18'); b.position.set(x * 1.05, 0.8, -2.28); glows.push(a); tails.push(b); }
      root.add(o, ...glows, ...tails); root.visible = false; this.scene.add(root);
      return { root, wheels, z: 0, v: 20, dir: 1, on: false, glows, tails, beams, look: false };
    };
    this.hero = make('#ffffff');
    this.driver();
    for (let i = 0; i < (lite ? 2 : 3); i++) this.cars.push(make(paints[1 + i]));
    this.layout();
  }
  /** Whoever gives him a lift stays anonymous: a dark figure without a face at the wheel. */
  private driver(): void {
    const dark = new MeshStandardMaterial({ color: '#1d2127', roughness: 1 }), h = this.hero!.root;
    // under the bonnet: without it knees show through the gaps between the panels
    const bay = new Mesh(new BoxGeometry(1.4, 0.4, 1.3), new MeshStandardMaterial({ color: '#090b0e', roughness: 1 })); bay.position.set(0, 0.55, 1.42); h.add(bay);
    void best('yura').then((g) => {
      const o = clone(g.scene), mix = new AnimationMixer(o), sit = g.animations.find((a) => a.name === 'sit'); if (!sit) return;
      const drop: Object3D[] = []; meshes(o, (m, mat) => { if (!/^(Outfit|Skin|Hair)$/.test(mat.name)) { drop.push(m); return; } m.material = dark; m.frustumCulled = false; m.castShadow = false; }); for (const x of drop) x.removeFromParent();
      mix.clipAction(sit).play(); mix.update(1.3); o.position.set(0.37, 0.28, 0.1); h.add(o); this.wheelman = o; o.visible = this.mode !== 'rest';
    }).catch(() => {});
  }
  private async loadPenguin(): Promise<void> {
    const g = await model('penguin'), root = g.scene, mixer = new AnimationMixer(root), acts = new Map(g.animations.map((a) => [a.name, mixer.clipAction(a)]));
    meshes(root, (m) => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; });
    this.pen = { root, mixer, acts, now: '' }; this.scene.add(root); this.penguin('idle'); this.layout();
  }
  private penguin(n: string): void {
    const p = this.pen; if (!p) return;
    const w = p.acts.get('waddle'); if (w) w.timeScale = Math.max(0.8, Math.min(1.9, this.v / 0.59)); // his feet hold the ground at 0.59 m/s
    if (p.now === n) return;
    const a = p.acts.get(n), b = p.acts.get(p.now); if (!a) return;
    a.reset().play(); if (b) b.crossFadeTo(a, 0.3, false); p.now = n;
  }

  get driving(): boolean { return this.mode === 'car'; }
  get indoor(): boolean { return this.mode === 'rest'; }

  // ------------------------------------------------------------ live state
  set(c: Cond, rows: Ahead[]): void {
    const first = !this.c, was = this.mode, moved = this.goal !== c.goal; this.goal = c.goal; this.land.place(c.goal, c.spruce, c.birch);
    this.c = c; const l = (this.L = lightOf(c));
    const rest = c.doing === 'rest'; if (rest && !this.seated) this.sit().then(() => this.changed()).catch(() => {}); // until the room is here he stands at the road
    this.mode = c.doing === 'car' ? 'car' : c.doing === 'walk' ? 'walk' : rest && this.seated ? 'rest' : 'stand';
    this.v = this.mode === 'car' ? Math.max(4, c.speed / 3.6) : this.mode === 'walk' ? Math.max(0.9, Math.min(1.9, c.speed / 3.6 || 1.35)) : 0;
    if (this.mode === 'stand' && (first || was !== 'stand' || moved)) this.T = SPOT;
    // wind blows from windDir: turn it into scene axes
    dir(c.windDir + 180, 0, c.heading, this.wind).multiplyScalar(Math.min(14, c.wind));
    this.sky.set(c, l, this.px);
    const fog = this.scene.fog as FogExp2, thick = Math.max(c.vis < 6000 ? 1.98 / c.vis : 0, c.fall === 'none' ? 0 : 0.0008 + c.power * 0.0065);
    fog.color.copy(l.hor).lerp(l.zen, 0.12 + 0.16 * c.cloud).multiplyScalar(1 - 0.12 * c.cloud); fog.density = 0.0024 + thick; this.scene.background = null;
    const dark = Math.max(0, Math.min(1, (0.5 - c.sun.alt) / 4.5)), moon = c.moon.alt > 0 ? c.moon.lit * Math.min(1, c.moon.alt / 14) * (1 - 0.9 * c.cloud) : 0;
    const aurora = c.oval == null ? 0 : l.night * Math.max(0, Math.min(1, (6 - Math.max(0, c.oval / 100)) / 6)) * (0.12 + 0.06 * c.kp) * (1 - c.cloud) * (1 - c.fog);
    this.scene.environment = this.air.make(c, l, this.sky.sun, aurora, this.mode === 'car' ? 0 : dark); this.scene.environmentIntensity = 1 + moon * 0.5 * l.night;
    // one shadow at a time: the sun by day, the moon or the road lamp by night
    const byMoon = c.sun.alt < -5;
    this.sun.color.copy(byMoon ? new Color('#a9c2ff') : l.sun); this.sun.intensity = byMoon ? moon * 1.5 * l.night : l.sunI;
    this.sun.position.copy(byMoon ? this.sky.moon : this.sky.sun); this.sun.position.y = Math.max(0.16, this.sun.position.y); this.sun.position.normalize().multiplyScalar(36);
    this.sun.castShadow = dark < 0.55 && this.sun.intensity > 0.05;
    const lamp = dark, L = this.lamp; L.color.set('#ffe2c4'); L.distance = 40; L.angle = 0.86; L.penumbra = 1; L.decay = 1.8;
    L.intensity = 46 * lamp; L.castShadow = dark >= 0.55; this.out = [L.castShadow, this.sun.castShadow];
    this.land.power(dark);
    const air = 0.05 + 0.16 * Math.max(c.fog, c.power, 0.12);
    ((this.cone.material as unknown) as { uniforms: Record<string, { value: number }> }).uniforms.uA.value = c.goal ? 0 : lamp * air;
    this.fill.intensity = 0.42 * dark + 0.3 * (1 - dark);
    lie(c.load, c.snow); void uncover();
    const u = this.land.gm.u, cold = c.temp < -3 ? 0.18 : 0;
    u.uSnow.value = Math.max(0.12, Math.min(1, 0.16 + Math.min(0.4, c.snow * 1.3) + cold + (c.fall === 'snow' ? 0.4 * c.power : 0) - (c.temp > 1 ? 0.12 : 0)));
    u.uWet.value = c.temp > -1 || c.fall === 'rain' ? 1 : 0.55; u.uGlint.value = c.cloud > 0.8 && c.sun.alt > 0 ? 0.25 : 1;
    u.uDrift.value = c.temp < -0.5 ? Math.max(0, Math.min(1, (c.wind - 5) / 7)) * Math.min(1, 0.25 + c.snow * 2) : 0; u.uWind.value.set(this.wind.x, this.wind.z).normalize();
    this.fall.set(c.fall, c.power, this.wind, this.v, l.amb.clone().multiplyScalar(0.34 + 0.78 * (1 - l.night)), lamp > 0.05 ? this.lamp.position : null, new Color('#ffe0bd').multiplyScalar(1.4 * lamp), this.H * this.px * 0.5 / Math.tan((this.cam.fov * Math.PI) / 360));
    if (this.inn) this.inside(c, l, u.uSnow.value, u.uWet.value);
    this.r.toneMappingExposure = l.exposure;
    // what he does
    this.yura.party = c.goal; this.yura.talking = c.act === 'talking'; const pose = poseOf(c); this.yura.pose(this.mode !== 'rest' && SEATED.has(pose) ? 'idle' : pose, first || was !== this.mode || moved || this.fresh); this.fresh = false; this.yura.pace(this.v);
    this.penguin(this.mode === 'walk' ? 'waddle' : 'idle');
    const card = cardOf(c, rows); if (card) this.yura.sign(...card);
    this.signFace(rows);
    if (first || was !== this.mode || moved) { this.layout(); this.lens(); if (!this.touched || was !== this.mode || moved) this.view(first || was === 'rest' || this.mode === 'rest'); }
    else if (this.mode === 'rest') this.layout();
  }
  /** Light of the room: the lamp over his table, the cold light of the forecourt from the window side. */
  private inside(c: Cond, l: Light, snow: number, wet: number): void {
    const s = this.inn!, on = this.mode === 'rest', day = Math.max(0, Math.min(1, (c.sun.alt + 7) / 9));
    s.root.visible = on; this.land.root.visible = !on; if (on) { this.land.cape.visible = false; this.cone.visible = false; } else this.cone.visible = true;
    const glow = on ? (s.set(c, l, snow, wet), s.light()) : null; this.yura.light(this.mine ? glow : null); if (!on) { this.fall.roof(0); for (const h of this.heads) { h.color.set('#fff4e6'); h.distance = 110; } return; }
    if (this.pen) meshes(this.pen.root, (_, mat) => { if ('envMap' in mat) (mat as MeshStandardMaterial).envMap = s.env; });
    this.sun.intensity = 0; this.sun.castShadow = false; this.fill.intensity = 0.1 + 0.12 * day;
    const L = this.lamp, [a, b] = this.heads; L.color.set('#ffd9ae'); L.intensity = 9.5 - 3.5 * day; L.castShadow = true; L.distance = 6; L.angle = 0.95; L.decay = 1.6; L.position.set(0.28, 2.5, -0.62); L.target.position.set(0, 0.72, -0.28);
    a.color.set('#eaf2ff'); a.position.set(9.1, 4.4, 4.6); a.target.position.set(8.95, 0, 5.2); a.distance = 11; a.angle = 1.25; a.decay = 1.7; a.intensity = c.fuel ? 46 - 26 * day : 0;
    b.color.copy(new Color(c.fuel ? '#dce9ff' : '#ffd8a8').lerp(l.amb, day)); b.position.set(4.6, 3.3, 1.1); b.target.position.set(0, 1, -0.2); b.distance = 14; b.angle = 0.7; b.decay = 1.7; b.intensity = (c.fuel ? 17 : 5) * (1 - day) + 62 * day;
    this.fall.roof(c.fuel ? 2 : 1); this.fall.set(c.fall, c.power, this.wind, 0, l.amb.clone().multiplyScalar(0.34 + 0.78 * (1 - l.night)), new Vector3(8.9, 8.4, 6.8), new Color('#e6f0ff').multiplyScalar(c.fuel ? 1.5 - day : 0.15), this.H * this.px * 0.5 / Math.tan((this.cam.fov * Math.PI) / 360));
  }
  /** The blue road sign carries the real distances. */
  private signKey = '';
  private signFace(rows: Ahead[]): void {
    const f = this.land.sign, key = rows.map((r) => r.name + Math.round(r.km)).join();
    if (!f || !rows.length || key === this.signKey) return;
    this.signKey = key;
    const mat = f.material as MeshStandardMaterial; plateUv(f); f.geometry.computeBoundingBox();
    const b = f.geometry.boundingBox!, asp = Math.max(0.4, (b.max.x - b.min.x) / (b.max.y - b.min.y)), h = 640, w = Math.round(h * asp), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d')!; g.fillStyle = '#0a4fa3'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = h * 0.018; g.beginPath(); g.roundRect(h * 0.03, h * 0.03, w - h * 0.06, h - h * 0.06, h * 0.05); g.stroke();
    const list = rows.slice(0, 3), step = (h * 0.84) / list.length; let size = Math.min(step * 0.72, h * 0.2); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    const fits = () => list.every((r) => g.measureText(r.name).width + g.measureText(' ' + Math.round(r.km)).width < w - h * 0.2);
    do { g.font = `700 ${size}px "Road UA", sans-serif`; size -= 4; } while (!fits() && size > 20);
    list.forEach((r, i) => { const y = h * 0.08 + step * (i + 0.5); g.textAlign = 'left'; g.fillText(r.name, h * 0.1, y); g.textAlign = 'right'; g.fillText('' + Math.round(r.km), w - h * 0.1, y); });
    const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; mat.map?.dispose(); mat.map = t; mat.color.set('#fff'); mat.roughness = 0.6; mat.metalness = 0; mat.needsUpdate = true;
  }

  // ------------------------------------------------------------ places and camera
  /** Puts Yura, the penguin and the car where the mode needs them. He is always at the origin, the road moves. */
  private layout(): void {
    const y = this.mine ? this.yura.root : null, p = this.pen?.root, h = this.hero;
    if (h) { h.root.visible = this.mode === 'car'; h.on = this.mode === 'car'; if (this.wheelman) this.wheelman.visible = this.mode !== 'rest'; }
    if (this.mode === 'rest') { this.table(y, p, h); return; }
    if (this.mode === 'car') {
      if (h) { if (y) { h.root.add(y); y.position.set(-0.37, 0.28, 0.1); y.rotation.set(0, 0, 0); } if (p) { h.root.add(p); p.position.set(-0.3, 0.52, -0.95); p.rotation.set(0, 0, 0); } }
    } else {
      if (y) { this.scene.add(y); y.position.set(0, 0, 0); y.rotation.set(0, this.mode === 'walk' ? 0 : Math.PI - 0.5, 0); }
      if (p) { this.scene.add(p); if (this.mode === 'walk') { p.position.set(-0.5, 0, -1.55); p.rotation.y = 0.05; } else { p.position.set(0.82, 0, -0.42); p.rotation.y = Math.PI - 0.5; } }
    }
  }
  /** He sits by the window; his backpack and the penguin beside him, a car at the pump. */
  private table(y: Object3D | null, p: Object3D | undefined, h: Car | null): void {
    if (y) { this.scene.add(y); y.position.set(0, 0, 0); y.rotation.set(0, Math.PI, 0); const b = this.yura.bag; if (b) { b.visible = true; b.position.set(-0.7, 0, 0.5); b.rotation.y = 0.55; const s = b.userData.card as Object3D | undefined; if (s) { s.rotation.set(Math.PI / 2 - 0.3, -2.95 - 0.55, 0, 'YXZ'); s.position.set(-0.16, 0.18, -0.36); } } }
    if (p) { this.scene.add(p); p.position.set(0.12, 0, 0.82); p.rotation.y = -2.72; }
    if (h) { h.root.visible = !!this.c?.fuel; h.root.position.set(8.95, ROAD.y, 5.2); h.root.rotation.set(0, 0, 0); for (const g of [...h.glows, ...h.tails]) g.material.opacity = 0; for (const m of h.beams) m.emissiveIntensity = 0.15; }
  }
  /** The map and this scene share one Yura: he is here only while the scene is shown. */
  private mine = false; private fresh = false;
  enter(): void { this.mine = this.fresh = true; this.r.setClearColor(0, 0); this.layout(); this.spare(); }
  leave(): void { this.mine = false; this.yura.light(null); }
  /** distance of the road centre from him, along X */
  private get off(): number { return this.mode === 'car' ? LANE : this.mode === 'walk' ? 4.12 : 5.15; }
  /** the point the camera turns around */
  private aim = new Vector3(0, 1.02, 0);
  /** how far above it the camera looks */
  private lift = 0.34;
  view(now = false): void {
    const tall = this.H > this.W; if (this.mode === 'rest') { this.room(tall, now); return; }
    [this.toYaw, this.toPitch, this.toZoom] = this.mode === 'car' ? [Math.PI + (tall ? 0.52 : 0.6), 0.12, 6] : this.mode === 'walk' ? [Math.PI - 0.85, 0.02, tall ? 5.4 : 6.0] : this.goal ? [tall ? 0.12 : 0.13, -0.02, tall ? 7.1 : 8.2] : [tall ? 0.3 : 0.24, -0.03, tall ? 5.2 : 6.1];
    // far enough for everything that matters to fit between the panel and the stream
    const free = Math.max(0.24, (this.W - this.pads.left - this.pads.right) / this.W), side = Math.tan((this.cam.fov * Math.PI) / 360) * (this.W / this.H) * free, half = this.mode === 'car' ? (tall ? 1.9 : 2.25) : this.mode === 'walk' ? 0.95 : tall ? 0.95 : 1.15;
    const high = Math.max(0.3, (this.H - this.pads.top - this.pads.bottom) / this.H), low = (this.mode === 'car' ? 1.9 : 2.3) / (2 * Math.tan((this.cam.fov * Math.PI) / 360) * high);
    this.lift = this.mode === 'car' ? 0.1 : this.goal ? (tall ? 0.72 : 0.78) : high < 0.6 && !tall ? 0 : 0.34; // the globe behind him is six metres high
    this.toZoom = Math.min(this.mode === 'car' ? 14 : 10, Math.max(this.toZoom, low, half / side + (this.mode === 'car' ? 0.9 : 0.3)));
    this.aim.set(0, 1.02, 0);
    if (this.mode === 'car') { // the car is long: its middle goes to the middle and the camera steps back until all of it fits
      this.aim.y = 0.95; const want = (2 * side * 0.92) || 1;
      for (let i = 0; i < 16; i++) {
        this.toYaw = Math.PI + Math.min(tall ? 0.52 : 0.6, Math.asin(3.7 / Math.max(4.8, this.toZoom))); // the further away, the more from the front: lamp posts stay behind the camera
        const s = Math.sin(this.toYaw), c = -Math.cos(this.toYaw), z = this.toZoom; let lo = 9, hi = -9;
        for (const x of [-0.98, 0.98]) for (const q of [-2.34, 2.46]) { const dx = x - this.aim.x, dz = q - this.aim.z, r = (dx * c - dz * s) / (z - dx * s - dz * c); lo = Math.min(lo, r); hi = Math.max(hi, r); }
        const mid = ((lo + hi) / 2) * z * 0.8; this.aim.x += c * mid; this.aim.z -= s * mid;
        this.toZoom = Math.max(tall ? 5.2 : 7.6, low, Math.min(14, z * (1 + 0.7 * ((hi - lo) / want - 1))));
      }
    }
    this.touched = false; if (now) { this.yaw = this.toYaw; this.pitch = this.toPitch; this.zoom = this.toZoom; }
  }
  /** The view of the table: he between the window and the counter. */
  private room(tall: boolean, now: boolean): void {
    this.aim.copy(AIM); this.lift = 0; this.toYaw = HOME.yaw; this.toPitch = HOME.pitch;
    const t = Math.tan((this.cam.fov * Math.PI) / 360), free = Math.max(0.24, (this.W - this.pads.left - this.pads.right) / this.W), high = Math.max(0.3, (this.H - this.pads.top - this.pads.bottom) / this.H);
    this.toZoom = Math.max(REACH.zoom[0], Math.min(REACH.zoom[1], Math.max(tall ? 2.3 : 2.5, 1.5 / (2 * t * high), (tall ? 0.52 : 0.62) / (t * (this.W / this.H) * free) + 0.35)));
    if (tall) { // on a phone: his hat just below the stream and the note, the table top above the buttons
      const end = this.H - this.pads.bottom, line = 0.735 * this.pads.top + 0.265 * end + 14; this.toZoom = Math.max(1.9, Math.min(REACH.zoom[1], (this.H * 0.8) / (2 * t * Math.max(60, end - 4 - line))));
      this.aim.x = 0.07; this.aim.z = -0.08; this.aim.y = Math.max(0.9, Math.min(1.3, 1.37 - (((this.pads.top + end) / 2 - line) * 2 * t * this.toZoom) / this.H));
    }
    this.touched = false; if (now) { this.yaw = this.toYaw; this.pitch = this.toPitch; this.zoom = this.toZoom; }
  }
  private lens(): void { const tall = this.H > this.W; this.cam.fov = tall ? 50 : this.mode === 'rest' ? 38 : 30; this.cam.updateProjectionMatrix(); }
  orbit(dx: number, dy: number): void {
    if (this.mode === 'rest') { this.touched = true; this.toYaw = Math.max(REACH.yaw[0], Math.min(REACH.yaw[1], this.toYaw - dx * 0.0034)); this.toPitch = Math.max(REACH.pitch[0], Math.min(REACH.pitch[1], this.toPitch + dy * 0.003)); return; }
    this.touched = true; this.toYaw -= dx * 0.0052; this.toPitch = Math.max(-0.12, Math.min(1.15, this.toPitch + dy * 0.0042));
  }
  dolly(k: number): void { this.touched = true; if (this.mode === 'rest') { this.toZoom = Math.max(REACH.zoom[0], Math.min(REACH.zoom[1], this.toZoom * k)); return; } this.toZoom = Math.max(this.mode === 'car' ? 4.6 : 1.5, Math.min(18, this.toZoom * k)); }
  /** true while a photo is taken: he looks into the camera */
  private posing = false;
  /** A still of this moment for the share card. */
  photo(w: number, h: number, pads: Pads): HTMLCanvasElement {
    const { W, H, pads: was, touched, toYaw, toPitch, toZoom } = this, c = document.createElement('canvas');
    this.touched = false; this.resize(w, h, pads, 1); this.posing = true; this.inn?.star(false); if (this.goal) this.yura.strike('cheer', 1.1); else if (this.mode === 'rest') this.yura.strike(this.c?.act === 'eating' ? 'eat' : 'rest', this.c?.act === 'eating' ? 4.6 : 12.6);
    for (let i = 0; i < 4; i++) this.render(33);
    this.posing = false; this.inn?.star(true);
    c.width = w; c.height = h; c.getContext('2d')!.drawImage(this.r.domElement, 0, 0, w, h);
    this.touched = touched; this.toYaw = toYaw; this.toPitch = toPitch; this.toZoom = toZoom; this.resize(W, H, was);
    return c;
  }
  resize(w: number, h: number, pads: Pads, px = 0): void {
    this.W = w; this.H = h; this.pads = pads; const tall = h > w;
    this.px = px || this.level(this.slow).px;
    this.r.setPixelRatio(this.px); this.r.setSize(w, h, false); this.film?.size(w * this.px, h * this.px); this.cam.aspect = w / h; this.cam.fov = tall ? 50 : this.mode === 'rest' ? 38 : 30;
    // keep him in the middle of the part of the screen that the panel leaves free
    this.cam.setViewOffset(w, h, -(pads.left - pads.right) / 2, (pads.bottom - pads.top) / 2, w, h);
    if (!this.touched) this.view(true);
  }
  /** what was tapped: 'yura', 'penguin' or nothing */
  tap(x: number, y: number): string {
    const rc = new Raycaster(); rc.setFromCamera(new Vector2((x / this.W) * 2 - 1, 1 - (y / this.H) * 2), this.cam); const ray: Ray = rc.ray, at = new Vector3();
    this.pen?.root.getWorldPosition(at); if (this.pen && ray.intersectsSphere(new Sphere(at.add(new Vector3(0, 0.3, 0)), 0.36))) { this.flap(); return 'penguin'; }
    this.yura.root.getWorldPosition(at); if (ray.intersectsSphere(new Sphere(at.add(new Vector3(0, 1.05, 0)), 0.85))) { this.wave(); return 'yura'; }
    return '';
  }
  wave(): void { if (this.mode !== 'car') this.yura.gesture('wave'); }
  private flap(): void { const p = this.pen!, a = p.acts.get('flap'); if (!a) return; const back = p.now; this.penguin('flap'); setTimeout(() => this.penguin(back), a.getClip().duration * 1000); }

  // ------------------------------------------------------------ every frame
  private traffic(dt: number): void {
    if (this.goal) { for (const k of this.cars) { k.on = false; k.root.visible = false; } this.nextCar = 4; if ((this.flapAt -= dt) < 0) { this.flapAt = 5 + Math.random() * 7; if (this.pen) this.flap(); } }
    this.nextCar -= dt;
    if (this.nextCar < 0) {
      const car = this.cars.find((x) => !x.on), night = this.c && this.c.sun.alt < -6;
      if (car) { car.on = true; car.dir = this.mode === 'car' ? -1 : Math.random() < 0.55 ? 1 : -1; car.v = 19 + Math.random() * 8; car.z = car.dir > 0 ? -170 : 230; car.root.visible = true; }
      this.nextCar = (night ? 9 : 6) + Math.random() * 13;
    }
    let near: Car | null = this.mode === 'car' ? this.hero : null;
    for (const k of this.cars) {
      if (!k.on) continue;
      k.z += (k.dir * k.v - this.v) * dt;
      if (k.z > 250 || k.z < -180) { k.on = false; k.root.visible = false; continue; }
      this.put(k, k.z, k.dir > 0 ? -LANE : LANE, dt, k.v); if (this.mode === 'rest') continue;
      if (this.mode !== 'car' && k.z * k.dir < 6 && (!near || Math.abs(k.z) < Math.abs(near.z))) near = k;
    }
    // one real pair of headlights in the scene: the car that is closest
    const dark = this.c ? Math.max(0, Math.min(1, (2 - this.c.sun.alt) / 5)) : 0;
    if (this.mode === 'rest') { /* the lights belong to the station, see inside() */ } else if (near) {
      const f = new Vector3(0, 0, 1).applyQuaternion(near.root.quaternion);
      const side = new Vector3(1, 0, 0).applyQuaternion(near.root.quaternion);
      this.heads.forEach((h, i) => { // decay below 1.5 makes it a low beam, see lowBeam()
        h.position.copy(near!.root.position).addScaledVector(f, 2.1).addScaledVector(side, 0.62 - 1.24 * i).add(new Vector3(0, 0.75, 0)); h.target.position.copy(h.position).addScaledVector(f, 20);
        h.intensity = 69 * dark; h.angle = 1.4; h.decay = 1.25;
      });
    } else if (this.goal) { // a floodlight at the foot of the globe
      this.heads.forEach((h, i) => { h.position.set(-0.6, 0.35, 8.6); h.target.position.set(-3.1, 4.2, 13.5); h.intensity = i ? 0 : 112 * dark; h.angle = 0.34; h.decay = 1.51; });
    } else for (const h of this.heads) h.intensity = 0;
    const fogK = this.c ? 1 + 1.6 * Math.max(this.c.fog, this.c.power * 0.6) : 1;
    for (const k of this.mode === 'rest' ? this.cars : [this.hero, ...this.cars]) if (k?.root.visible) {
      const f = new Vector3(0, 0, 1).applyQuaternion(k.root.quaternion), to = new Vector3().copy(this.cam.position).sub(k.root.position).normalize(), a = f.dot(to), d = this.cam.position.distanceTo(k.root.position), far = Math.min(3.2, 0.8 + d / 45), low = this.film ? 0.14 : 0.35, eye = low + (1 - low) * Math.max(0, Math.min(1, (d - 7) / 16)); // close up the haze would hide the car itself
      for (const m of k.beams) m.emissiveIntensity = 1 + (1 + 7 * dark) * Math.max(0, a) ** 5; // whoever looks into the lamps is dazzled
      for (const g of k.glows) { g.material.opacity = Math.max(0.12, Math.max(0, a) ** 3) * (0.25 + 0.75 * dark) * eye; g.scale.setScalar((0.7 + 1.9 * Math.max(0, a) ** 6) * far * (0.6 + 0.4 * dark) * fogK * 0.8 * (0.4 + 0.6 * eye)); }
      for (const g of k.tails) { g.material.opacity = Math.max(0, -a) ** 2 * (0.2 + 0.7 * dark); g.scale.setScalar(0.55 * far * fogK); }
    }
  }
  /** stands a car on the road at z metres from Yura */
  private put(k: Car, z: number, lane: number, dt: number, v: number): void {
    const w = this.T + z, x0 = this.off - roadX(this.T);
    if (this.mode === 'rest') { k.root.position.set(ROAD.x + lane, ROAD.y, z); k.root.rotation.set(0, k.dir < 0 ? Math.PI : 0, 0); } else k.root.position.set(x0 + roadX(w) + lane, roadY(w) - roadY(this.T), z);
    if (this.mode !== 'rest') k.root.rotation.set(-Math.atan(slopeY(w)) * k.dir, Math.atan(slopeX(w)) + (k.dir < 0 ? Math.PI : 0), 0);
    for (const o of k.wheels) o.rotation.x += (v / 0.32) * dt;
  }

  /** pause: how long this picture was held back on purpose, that is no sign of a slow machine */
  render(dtMs: number, pause = 0): void {
    const c = this.c; if (!c || !this.L) return;
    // the browser's frame time can be older than the moment the scene started: never step back, the camera would be thrown around
    dtMs = Math.max(0, dtMs); const dt = Math.min(0.06, dtMs / 1000); this.t += dt; if (this.mode === 'rest') { this.indoors(dt, c); this.pacer(dtMs - pause); return; } this.T += this.v * dt;
    this.land.move(this.T, this.off); this.land.sway.value += dt * (0.7 + this.wind.length() * 0.17);
    const z0 = ((this.T % TILE) + TILE) % TILE, lp = this.land.near(z0, this.lamp.position);
    if (lp) { this.lamp.target.position.set(lp.x + 0.9, lp.y - 7.5, lp.z + (this.mode === 'car' ? 0 : 1.2)); this.cone.position.copy(lp); }
    this.traffic(dt);
    const y = this.yura.root;
    if (this.mode === 'car' && this.hero) {
      this.put(this.hero, 0, -LANE, dt, this.v); const r = this.hero.root, s = Math.min(1, this.v / 20);
      r.position.y += Math.sin(this.t * 7.3) * 0.006 * s + Math.sin(this.t * 2.1) * 0.008 * s; r.rotation.z = Math.sin(this.t * 1.3) * 0.006 * s;
    } else {
      y.position.y = ground(roadX(z0) - this.off, z0) - roadY(z0);
      if (this.pen) { const q = this.pen.root.position; q.y = ground(roadX(z0) - this.off + q.x, z0 + q.z) - roadY(z0); }
    }
    // who he looks at: a car that comes close, otherwise you
    const car = this.cars.find((k) => k.on && Math.abs(k.z) < 26 && k.z * k.dir < 8), eye = new Vector3();
    this.yura.update(dt, this.mode === 'car' ? null : car && !this.posing ? eye.copy(car.root.position).add(new Vector3(0, 1, 0)) : this.cam.position, this.posing);
    this.pen?.mixer.update(dt);
    const m = this.mode === 'car' ? null : this.yura.loaded ? this.yura.mouth(new Vector3()) : null;
    this.breath.tick(dt, m, this.yura.gaze(new Vector3()).add(new Vector3(0, -0.12, 0)), this.wind, c.temp, this.L.amb.clone().multiplyScalar(0.55 + 0.45 * (1 - this.L.night)).add(new Color('#ffd9ae').multiplyScalar(this.lamp.intensity / 300)), this.cam);

    // camera
    const e = 1 - Math.exp(-dt * 6);
    if (!this.touched) this.toYaw += Math.cos(this.t * 0.11) * dt * 0.011;
    this.yaw += (this.toYaw - this.yaw) * e; this.pitch += (this.toPitch - this.pitch) * e; this.zoom += (this.toZoom - this.zoom) * e;
    this.target.copy(this.aim);
    const cp = Math.cos(this.pitch), p = this.cam.position.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).multiplyScalar(this.zoom).add(this.target);
    p.y += 0.12 + Math.sin(this.t * 0.7) * 0.006;
    const gy = ground(roadX(z0) - this.off + p.x, z0 + p.z) - roadY(z0); if (p.y < gy + 0.35) p.y = gy + 0.35;
    this.cam.lookAt(this.target.x, this.target.y + this.lift, this.target.z);
    this.fill.position.copy(p).add(new Vector3(0, 1.2, 0)); this.fill.target.position.copy(this.target);
    this.sun.target.position.set(0, 0, 0); this.sky.tick(this.t); this.fall.tick(dt, this.t);
    this.touch(z0);
    if (this.film && this.level(this.slow).film) {
      const far = this.mode === 'car' ? 0.35 : 1, near = Math.min(1, 6 / this.zoom), n = this.L.night;
      this.film.render(this.scene, this.cam, { focus: p.distanceTo(this.target) + 10.5, blur: 3.8 * far * near * (1 - 0.3 * n), sky: 1 - 0.95 * n, glow: 0.35 + 0.45 * n, ao: 1, t: this.t });
    } else this.r.render(this.scene, this.cam);
    if (this.sound.on) {
      let best: Car | null = null; for (const k of this.cars) if (k.on && (!best || Math.abs(k.z) < Math.abs(best.z))) best = k;
      const right = new Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion);
      this.sound.tick(dt, { wind: this.wind.length(), gust: 0.5 + 0.5 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.23 + 1), driving: this.mode === 'car', walking: this.mode === 'walk', speed: this.v, car: best ? { d: best.root.position.length(), side: Math.max(-1, Math.min(1, best.root.position.dot(right) / 12)) } : null });
    }
    this.pacer(dtMs - pause);
  }
  /** One moment at the table: he eats, outside it snows and cars go by. */
  private indoors(dt: number, c: Cond): void {
    const s = this.inn!, L = this.L!, cam = this.cam, fine = !!this.film && this.level(this.slow).film; s.tick(); this.land.sway.value += dt * (0.7 + this.wind.length() * 0.17); this.traffic(dt);
    this.yura.update(dt, cam.position, this.posing); this.pen?.mixer.update(dt); this.breath.tick(dt, null, this.wind, this.wind, c.temp, L.amb, cam);
    const e = 1 - Math.exp(-dt * 6); if (!this.touched) this.toYaw = HOME.yaw + Math.sin(this.t * 0.11) * 0.035;
    this.yaw += (this.toYaw - this.yaw) * e; this.pitch += (this.toPitch - this.pitch) * e; this.zoom += (this.toZoom - this.zoom) * e;
    const cp = Math.cos(this.pitch), p = cam.position.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).multiplyScalar(this.zoom).add(this.target.copy(this.aim)); p.y += Math.sin(this.t * 0.7) * 0.003;
    cam.lookAt(this.target); cam.updateMatrixWorld(); this.fill.position.copy(p).add(new Vector3(0, 1.2, 0)); this.fill.target.position.copy(this.target); this.sky.tick(this.t); this.fall.tick(dt, this.t);
    s.reflect(this.scene, cam, this.W * this.px, this.H * this.px, fine);
    if (fine) this.film!.render(this.scene, cam, { focus: this.zoom + 0.9, blur: 3.2 * Math.min(1, 2.5 / this.zoom), sky: 1 - 0.8 * L.night, glow: 0.3 + 0.2 * L.night, ao: 0.45, t: this.t }); else this.r.render(this.scene, cam);
    if (!this.sound.on) return; let best: Car | null = null; for (const k of this.cars) if (k.on && (!best || Math.abs(k.z) < Math.abs(best.z))) best = k;
    const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    this.sound.tick(dt, { wind: this.wind.length(), gust: 0.5 + 0.5 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.23 + 1), driving: false, walking: false, inside: true, speed: 0, car: best ? { d: best.root.position.length() * 0.6, side: Math.max(-1, Math.min(1, best.root.position.dot(right) / 12)) } : null });
  }
  /** soft shadows where feet and wheels meet the ground, and the trail behind him */
  private touch(z0: number): void {
    const u = this.land.gm.u, b = u.uBlob.value, car = this.mode === 'car', q = this.pen?.root.position; let i = 0;
    if (!car) { b[i++].set(0, 0.02, 0.36, 0.34); if (q) b[i++].set(q.x, q.z, 0.27, 0.27); }
    for (const k of [this.hero, ...this.cars]) if (k?.root.visible && i < b.length) b[i++].set(k.root.position.x, k.root.position.z, 1.02, 2.35);
    while (i < b.length) b[i++].z = 0;
    u.uT.value = (this.t * Math.min(2.2, 0.4 + this.wind.length() * 0.14)) % 1e4; u.uTrail.value.set(this.mode === 'walk' ? z0 : -1, -this.off);
  }
  /** Less work step by step when the machine cannot keep up: fewer pixels first, then without the film camera. */
  private level(n: number): { px: number; film: boolean } {
    const d = Math.min(devicePixelRatio, lite ? 1.6 : 2);
    return bare ? { px: 0.5, film: false } : lite ? { px: Math.max(0.75, d * 0.75 ** n), film: false } : { px: [d, Math.max(1, d * 0.7), Math.min(d, 1.25), 0.8][n], film: n < 2 };
  }
  private ms = 16; private calmT = 0; private long = 0;
  private pacer(d: number): void {
    // one or two long pauses: the page slept or something was loading; more of them in a row: this machine is really that slow
    if (d > 500) { this.calmT = 0; if (++this.long < 4) return; this.ms = 100; this.calmT = 5000; }
    this.long = 0; this.ms += (d - this.ms) * 0.06; this.calmT += d;
    const bad = this.ms > 55; // a slideshow: do not wait, take two steps at once
    if (this.slow > 2 || !(bad ? this.calmT > 1500 : this.calmT > 4000 && this.ms > 24)) return;
    const was = this.level(this.slow);
    do this.slow++; while (this.slow < 3 && (bad ? this.level(this.slow).film : JSON.stringify(this.level(this.slow)) === JSON.stringify(was)));
    this.calmT = 0; this.ms = 16; this.resize(this.W, this.H, this.pads);
    try { localStorage.setItem('yuraPace', `${this.slow} ${Date.now()}`); } catch { /* private mode */ }
  }
}
