// «Поруч»: the place where Yura is, rebuilt from live data. Real ground, road, houses, light, weather, stars and aurora. Until the place has come, a drawn road stands in for it.
import {
  Color, DirectionalLight, FogExp2, Group, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene, SpotLight, Sphere, Ray, Raycaster, BoxGeometry,
  Vector2, Vector3, AnimationMixer, CanvasTexture, SRGBColorSpace, type AnimationAction, type Sprite, type WebGLRenderer,
} from 'three';
import { bare, thrifty } from '../core/device.ts';
import { closely } from '../data/api.ts';
import { tilesAddress } from '../data/geo.ts';
import type { Ahead } from '../ui/ahead.ts';
import { inNorway, roomOf, type Cond, type Kind } from './cond.ts';
import { Breath, Fall, beam, glow } from './fall.ts';
import { Film } from './film.ts';
import { best, gl, lite, meshes, plateUv } from './gl.ts';
import { L as TILE, Land, SPOT, ground, roadX, roadY, slopeX, slopeY } from './land.ts';
import { noiseAhead } from './noise.ts';
import { prepare, type As } from './prepare.ts';
import { smooth } from '../core/frame.ts';
import { homeU } from './real/homes.ts';
import { Place, type How } from './real/place.ts';
import { Sky, SkyLight, dir, lightOf, type Light } from './sky.ts';
import { lie, thawCar, uncover } from './thaw.ts';
import { MIRRORED, ROAD, Station } from './station.ts';
import { Sound } from './sound.ts';
import { BULB, housed, poseOf, theYura } from './yura3d.ts';

const LANE = 1.8, UP = new Vector3(0, 1, 0);
type Mode = 'stand' | 'walk' | 'car' | 'rest';
interface Car { root: Group; wheels: Object3D[]; z: number; v: number; dir: 1 | -1; /** overtakes on the left lane */ left: boolean; on: boolean; glows: Sprite[]; tails: Sprite[]; beams: MeshStandardMaterial[]; look: boolean }
export interface Pads { left: number; right: number; top: number; bottom: number }
/** How the map looks at him: compass degrees, degrees from straight down, metres from its camera to him; sat: it shows the satellite picture without snow. */
export interface Sight { bearing: number; pitch: number; dist: number; sat: boolean }
/** the lens of the map, degrees; how high the camera stays above the trees on the way, radians; how large he stands on the map, points for a metre (see SHOT in pin.ts) */
const MAPLENS = 36.87, OVER = 0.55, MARK = { car: 42.2, one: 77 };
const rad = (d: number): number => (d * Math.PI) / 180, cubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
/** the same angle, less than half a turn away from another one */
const beside = (a: number, b: number): number => b + ((((a - b + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

/** what this machine managed today, so the next opening is smooth from the start */
function paceWas(): number { try { const [n, t] = (localStorage.getItem('yuraPace') ?? '').split(' ').map(Number); return t > Date.now() - 864e5 && n > 0 && n < 4 ? n : 0; } catch { return 0; } }
/** where his head lies when he sleeps, in the space of the room */
const PILLOW = new Vector3(0.25, 0.74, 0.93);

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
  /** the real place around him; null until it has come, in places nobody has measured and at the end of the way */
  private real: Place | null = null; private coming: Promise<void> | null = null; private tryAt = 0; private rows: Ahead[] = [];
  /** sun and wind as on the map; the scene turns away from it with the road */
  private sun0 = new Vector3(0, 1, 0); private wind0 = new Vector3();
  /** 0..1: how dark it is; how thick the air is; half the width of the square that has shadows, metres */
  private dark = 0; private haze = 0.0024; private shade = 13;
  /** the way is done: the plateau, the globe, no traffic */
  private goal = false; private flapAt = 2;
  private T = SPOT; private v = 0; private mode: Mode = 'stand'; private t = 0; private wind = new Vector3();
  /** On the way between the map and him: where its camera stands (yaw, pitch, distance), where the way ends, and the line along the road it keeps to while trees are near. */
  private trip: { map: number[]; end: number[]; axis: number; t: number; ms: number; up: boolean; done: () => void } | null = null;
  /** 1: he is as large as on the map, 0: as large as he is; the map showed the satellite picture; how much of the house between him and the camera has to be avoided */
  private big = 0; private sat = false; private tight = 1e3;
  // camera: angles around him, the values follow the wanted ones
  private yaw = 0; private pitch = 0; private zoom = 0; private toYaw = 0; private toPitch = 0; private toZoom = 0; private touched = false; private target = new Vector3(0, 1.1, 0);
  private W = 1; private H = 1; private px = 1; private slow = paceWas(); private pads: Pads = { left: 0, right: 0, top: 0, bottom: 0 };

  /** the heavy parts one after another, the page breathes in between */
  static async make(): Promise<World> { await noiseAhead(); return new World(); }
  constructor() {
    if (import.meta.env.MODE === 'bench') Object.assign(window, { __w: this }); // only in the build for measuring
    const s = this.scene;
    s.fog = new FogExp2(0xffffff, 0.004);
    s.add(this.sun, this.sun.target, this.lamp, this.lamp.target, ...this.heads, ...this.heads.map((x) => x.target), this.fill, this.fill.target, this.land.root, this.land.cape, this.cone);
    const cam = this.sun.shadow.camera; cam.left = -13; cam.right = 13; cam.top = 13; cam.bottom = -13; cam.near = 1; cam.far = 80;
    this.sun.shadow.mapSize.setScalar(lite ? 1024 : 2048); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 3;
    this.lamp.shadow.mapSize.setScalar(lite ? 512 : 1024); this.lamp.shadow.bias = -0.0006; this.lamp.shadow.normalBias = 0.03; this.lamp.shadow.camera.near = 1; this.lamp.shadow.radius = 4;
    this.yura.mirrored(MIRRORED);
    for (const l of [this.sun, this.lamp, ...this.heads, this.fill]) l.layers.enable(MIRRORED);
    this.view(true);
  }
  /** the room has come and the scene moves into it; the page around it follows */
  changed: () => void = () => {};
  /** Loads what the first picture shows: his room, or the road with everything on it. Never a road without him. */
  async build(c: Cond): Promise<void> {
    const at = c.doing === 'rest' ? this.settle(c) : this.outer();
    await Promise.all([at, c.doing === 'car' ? this.roll() : null, this.loadPenguin().then(() => { if (c.doing !== 'rest') return this.know(this.pen!.root); }).catch((e) => { console.warn(e); }), this.air.ready()]);
  }
  /** The light and the air of this moment, before anything has come. What the graphics card has to learn depends on them: asked for without them, it would learn everything twice. */
  async dawn(c: Cond, rows: Ahead[]): Promise<void> {
    await this.air.ready(); this.rows = rows; this.mode = c.doing === 'car' ? 'car' : c.doing === 'walk' ? 'walk' : 'stand'; this.weather(c, lightOf(c), null, !c.goal); if (c.doing === 'rest') return;
    void this.know(this.scene, (o) => o === this.land.root || o === this.land.cape || o === this.hero?.root).catch((e) => { console.warn(e); }); if (this.film && this.level(this.slow).film) void this.film.prepare().catch((e) => { console.warn(e); });
  }
  /** The card learns something for outdoors as soon as it is here, whatever else is still on its way. */
  private know(o: Object3D, skip?: (o: Object3D) => boolean): Promise<void> { return prepare(o, this.cam, { scene: this.scene, as: this.into(...this.out), skip, gap: this.mine ? 12 : 0 }); }
  /** Everything outdoors: what stands beside the roads and his winter things. Whoever visits him in a room gets it later. */
  private wild: Promise<void> | null = null; private open = false;
  private outer(): Promise<void> {
    const have = (what: string) => (): void => { performance.mark('near: ' + what); };
    return (this.wild ??= Promise.all([this.land.ready().then(() => { this.signFace(this.rows); have('land')(); }), this.yura.need(null).then(() => this.know(this.yura.root)).then(() => { this.bag = this.yura.bag; have('figure')(); }), Promise.race([uncover(), new Promise((r) => setTimeout(r, 5000))])]).then(() => { this.open = true; }).catch((e) => { this.wild = null; throw e; }));
  }
  /** Something to stand on outdoors: the real place, or the drawn road when that one does not come in time. */
  private based(c: Cond): boolean { return this.open && this.lit && (!!this.real || this.land.done) && (c.doing !== 'car' || !!this.hero); }
  /** the card knows the sky, the lamps and the snow over the road */
  private lit = false;
  private leaving: Promise<void> | null = null;
  private away(c: Cond): Promise<void> { return (this.leaving ??= this.base(c).finally(() => { this.leaving = null; }).then(() => this.changed())); }
  private async base(c: Cond): Promise<void> {
    await Promise.all([this.outer(), c.doing === 'car' ? this.roll() : null]); const p = this.locate(c, true); if (p) await Promise.race([p, new Promise((r) => setTimeout(r, 6000))]);
    if (!this.real) { await this.land.grow(); await this.know(this.land.root); if (c.goal) await this.know(this.land.cape); }
    try { await this.know(this.scene, (o) => o === this.inn?.root || o === this.land.cape || (!!this.real && o === this.land.root) || (o === this.hero?.root && c.doing !== 'car')); } finally { this.lit = true; } // the sky, the snow and the penguin in the light of the road
  }
  /** He is somewhere else than in the last picture: his room, or the road when he has gone out, comes before one looks at him again. Null: all of it is here. */
  come(c: Cond): Promise<void> | null {
    if (c.doing !== 'rest') return this.based(c) ? null : this.away(c);
    if (!this.seated) return this.settle(c).then(() => this.changed()); const k = roomOf(c); return this.inn!.kind === k ? null : this.rehouse(k, c);
  }
  /** His room. Without it he waits at the road, but whoever is at home is never shown in front of it. */
  private settle(c: Cond): Promise<void> { return this.sit(c).catch((e) => { if (c.room === 'flat' || c.room === 'hotel') throw e; console.warn(e); return this.outer(); }); }
  /** Loads the room, the table and his bare hands. */
  private sit(c: Cond): Promise<void> {
    return (this.seat ??= (async () => {
      const k = roomOf(c), s = new Station(this.r, k); await Promise.all([s.ready, this.yura.need(k, poseOf(c))]); this.scene.add(s.root);
      if (this.c) await this.teach(s); // the room gets ready while the road is still in sight
      this.inn = s; this.seated = true;
    })().catch((e) => { this.seat = null; throw e; }));
  }
  /** The graphics card learns the room, his things and the penguin before one sees them. */
  private async teach(s: Station): Promise<void> { for (const o of [s.root, this.yura.root, this.pen?.root]) if (o) await prepare(o, this.cam, { scene: this.scene, as: this.into(true, false), gap: 16 }); this.bag = this.yura.bag; }
  /** His backpack may come later than he does: the card learns it before one sees it. */
  private bag: Object3D | null = null; private packing = false;
  private async packed(): Promise<void> {
    const b = this.yura.bag; if (!b || b === this.bag || this.packing) return; this.packing = true;
    try { await prepare(b, this.cam, { scene: this.scene, as: this.into(true, false), gap: 16 }); this.bag = b; } finally { this.packing = false; } this.changed();
  }
  /** What programs depend on: where the picture goes and which light throws the shadow. */
  private into(lamp = this.lamp.castShadow, sun = this.sun.castShadow, film = this.level(this.slow).film): As {
    return Object.assign((f: () => void): void => {
      const r = this.r, was = r.getRenderTarget(), L = this.lamp, S = this.sun, l = L.castShadow, d = S.castShadow; r.setRenderTarget(this.film && film ? this.film.target : null); L.castShadow = lamp; S.castShadow = sun;
      try { f(); } finally { L.castShadow = l; S.castShadow = d; r.setRenderTarget(was); }
    }, { key: [lamp, sun, !!this.film && film].join() });
  }
  /** Everything for the first picture. In the room nothing of the road is in sight: it follows in `spare`. */
  private async programs(): Promise<void> {
    const rest = this.mode === 'rest'; await prepare(this.scene, this.cam, { as: this.into(), skip: (o) => (rest ? !o.visible : (o === this.land.cape && !this.goal) || o === this.inn?.root || (o === this.land.root && !o.visible)) });
    if (!this.mine) await prepare(this.yura.root, this.cam, { scene: this.scene, as: this.into() });
    if (this.film && this.level(this.slow).film) await this.film.prepare(); this.bag = this.yura.bag; this.lit ||= !rest;
  }
  /** While he sits, the rest comes behind his back: his backpack beside the table, the forest outside the window, the road. He may leave any minute, and the visitor may want to see the house from outside. */
  private road = false; private out: [boolean, boolean] = [true, false];
  private spare(): void {
    if (this.road || this.mode !== 'rest') return; this.road = true;
    setTimeout(() => { if (!this.mine) { this.road = false; return; } void (async () => { // the view may be closed again: next time
      await this.yura.unpack(); await this.packed();
      const c = this.c!, view = c.room !== 'flat'; if (thrifty() || (lite && !view)) { this.road = false; return; } // on a phone nothing of it is in sight: it waits until he leaves
      await this.outer(); const s = this.inn!; if (!s.wood) { const wood = this.land.wood(); await prepare(wood, this.cam, { scene: this.scene, as: this.into(true, false), gap: 40 }); this.cut(() => { s.wood = wood; wood.visible = s.kind !== 'wc'; s.root.add(wood); this.changed(); }); }
      await this.roll(); if (!this.real && view) await this.locate(c, true); await prepare(this.scene, this.cam, { as: this.into(...this.out), skip: (o) => o === this.land.cape || o === s.root || (!!this.real && o === this.land.root), gap: 60 });
    })().catch((e) => { console.warn(e); this.road = false; }); }, 2500);
  }
  /** The first state of the scene, before anybody sees it. When he sits in a house that is on the map, it begins in front of that house. */
  async warm(c: Cond, rows: Ahead[]): Promise<void> { const e = this.r.toneMappingExposure; this.set(c, rows); this.begin(true); if (this.outdoors) this.set(c, rows); this.r.toneMappingExposure = e; if (this.mode !== 'rest' && !this.real) await this.land.grow(); await this.programs(); }

  // ------------------------------------------------------------ the house he sits in
  /** One looks at it from outside. */
  private outdoors = false; private wasOut = false; private house: ReturnType<Place['house']> = null;
  /** Is it on the map, so that one can go out and look at it? */
  get door(): boolean { return this.seated && !!this.real && !!this.house && this.c?.doing === 'rest'; }
  get outside(): boolean { return this.outdoors; }
  /** Where the next look begins: in front of the house, or at his table. */
  begin(out: boolean): void { this.outdoors = out && this.door; }
  /** Through the door, while the last picture fades. */
  go(out: boolean): Promise<void> {
    if (out === this.outdoors || (out && !this.door)) return Promise.resolve();
    if (this.trip && !this.trip.up) this.stay(); // whoever goes in while the camera still comes down has arrived: nothing takes him back later
    return new Promise((done) => this.cut(() => { this.outdoors = out && this.door; this.changed(); done(); }));
  }
  /** where his house is on the screen, points from the top left corner; false: it is not in sight */
  tag: (x: number, y: number, on: boolean) => void = () => {};

  // ------------------------------------------------------------ models
  /** The cars. Whoever stands or walks does not wait for them: they come by a little later. */
  private wheels: Promise<void> | null = null;
  private roll(): Promise<void> { return (this.wheels ??= this.loadCars().then(() => { performance.mark('near: cars'); }).catch((e) => { this.wheels = null; throw e; })); }
  private async loadCars(): Promise<void> {
    const g = await best('car'), paints = ['#ffffff', '#8fa3b8', '#3c4650', '#a33a30'];
    const make = (paint: string): Car => {
      const root = new Group(), o = g.scene.clone(true), wheels: Object3D[] = [], beams: MeshStandardMaterial[] = [];
      meshes(o, (m, mat) => { m.castShadow = true; m.receiveShadow = false; if (mat.name === 'Paint') { const k = (mat as MeshStandardMaterial).clone(); k.color.set(paint); m.material = k; } if (mat.name === 'Headlight') { const k = (mat as MeshStandardMaterial).clone(); beams.push(k); m.material = k; } if (mat.name === 'Glass') { m.castShadow = false; const k = (mat as MeshStandardMaterial).clone(); k.opacity = 0.55; m.material = k; } });
      thawCar(o);
      for (const n of ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']) { const w = o.getObjectByName(n); if (w) wheels.push(w); }
      const glows: Sprite[] = [], tails: Sprite[] = [];
      for (const x of [0.62, -0.62]) { const a = glow(1.5, '#fff4e2'); a.position.set(x, 0.7, 2.36); const b = glow(0.8, '#ff2a18'); b.position.set(x * 1.05, 0.8, -2.28); glows.push(a); tails.push(b); }
      root.add(o, ...glows, ...tails); root.visible = false;
      return { root, wheels, z: 0, v: 20, dir: 1, left: false, on: false, glows, tails, beams, look: false };
    };
    const hero = make('#ffffff'), rest = Array.from({ length: lite ? 2 : 3 }, (_, i) => make(paints[1 + i])); await this.driver(hero.root); await this.know(hero.root); // nobody sees a car before the card knows it
    this.hero = hero; this.cars.push(...rest); for (const k of [hero, ...rest]) this.scene.add(k.root); this.layout();
  }
  /** Whoever gives him a lift stays anonymous: a dark figure without a face at the wheel. */
  private driver(h: Group): Promise<void> {
    const dark = new MeshStandardMaterial({ color: '#1d2127', roughness: 1 });
    // under the bonnet: without it knees show through the gaps between the panels
    const bay = new Mesh(new BoxGeometry(1.4, 0.4, 1.3), new MeshStandardMaterial({ color: '#090b0e', roughness: 1 })); bay.position.set(0, 0.55, 1.42); h.add(bay);
    return this.yura.driver(dark).then((o) => { o.position.set(0.37, 0.28, 0.1); h.add(o); this.wheelman = o; o.visible = this.mode !== 'rest'; }).catch((e) => { console.warn(e); });
  }
  private async loadPenguin(): Promise<void> {
    const g = await best('penguin'); if (this.pen) return; const root = g.scene, mixer = new AnimationMixer(root), acts = new Map(g.animations.map((a) => [a.name, mixer.clipAction(a)]));
    meshes(root, (m) => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.layers.enable(MIRRORED); });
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
  /** the room in the picture; null: outdoors */
  get around(): Kind | null { return this.mode === 'rest' ? this.inn!.kind : null; }

  // ------------------------------------------------------------ the real place
  private get how(): How { return this.mode === 'rest' ? 'stand' : this.mode; }
  /** Something else comes into sight at once: a new place, another part of the road. The page may lay the last picture over it and let it fade. */
  still: (f: () => void) => void = (f) => f();
  private jobs: (() => void)[] = [];
  /** after the picture that is being drawn now */
  private cut = (f: () => void): void => { if (this.mine) this.jobs.push(f); else f(); };
  /** Goes to the place where he is. Until it has come he stays where he was, or stands on the drawn road. Null: nothing has to be loaded. */
  locate(c: Cond, anyway = false): Promise<void> | null {
    if (c.goal && (!this.real || this.summit)) { if (this.real) this.drop(); return null; }
    if (c.doing === 'rest' && !this.real && !anyway) return this.coming; // in the room nothing of it is in sight
    const wish = (tiles: string) => ({ lat: c.lat, lon: c.lon, head: c.heading, how: (c.doing === 'car' ? 'car' : c.doing === 'walk' ? 'walk' : 'stand') as How, at: c.at, tiles, norway: inNorway(c), ahead: closely });
    if (this.real?.fix(wish('')) || this.coming || performance.now() < this.tryAt) return this.coming;
    this.coming = (async () => {
      const w = wish(c.tiles ?? (await tilesAddress())), p = new Place(w, this.land); p.cut = this.cut;
      try {
        const taught = this.know(p.root), all = Promise.all([taught, p.things().then(() => this.know(p.root)).then(() => { performance.mark('place: things'); }), p.start(w).then(() => { performance.mark('place: road'); return p.fill(); }).then(() => { performance.mark('place: trees'); })]);
        await Promise.race([all, new Promise((_, no) => setTimeout(() => no(Error('the place takes too long')), 60e3))]); await this.know(p.root); performance.mark('place: ready');
      } catch (e) { p.dispose(); throw e; }
      if (this.goal) { p.dispose(); return; }
      await new Promise<void>((r) => this.cut(() => { this.move(p); r(); }));
    })().catch((e) => { console.warn(e); this.tryAt = performance.now() + 2e4; }).finally(() => { this.coming = null; });
    return this.coming;
  }
  /** The place has served its time. */
  private drop(): void { this.real?.dispose(); this.real = null; for (const k of this.cars) { k.on = false; k.root.visible = false; } }
  /** The way is done: he stays in the real place until the plateau with the globe can be drawn without a pause. */
  private summit = false; private climbing = false;
  private climb(): void {
    if (this.climbing) return; this.climbing = true;
    void this.land.grow().then(() => prepare(this.scene, this.cam, { as: this.into(), skip: (o) => o === this.real?.root || o === this.inn?.root, gap: 12 })).catch((e) => { console.warn(e); }).finally(() => this.cut(() => { this.summit = true; this.changed(); }));
  }
  /** He is somewhere else now. */
  private move(p: Place): void { this.drop(); this.real = p; this.scene.add(p.root); if (this.c) { this.set(this.c, this.rows); this.changed(); } }
  /** where he is on the map in this picture: latitude, longitude */
  at(): [number, number] | null { const p = this.real, q = this.outdoors && this.house ? this.house : p; return p && q ? p.f.back(q.x, q.z) : null; }
  /** nobody knows exactly where the car is now: his phone is silent, or he is in a tunnel */
  get guess(): '' | 'silent' | 'tunnel' { const p = this.real; return !p || !this.there || this.mode !== 'car' ? '' : p.under ? 'tunnel' : p.blind ? 'silent' : ''; }
  /** is the real place in sight */
  get there(): boolean { return !!this.real && this.mode !== 'rest'; }
  /** The real road bends under him: sun, sky and wind keep their directions on the map while the scene turns. */
  private bend(): void {
    const a = this.there ? this.real!.th : 0; this.sky.turn(a); this.scene.environmentRotation.y = a;
    this.wind.copy(this.wind0).applyAxisAngle(UP, a); this.land.gm.u.uWind.value.set(this.wind0.x, this.wind0.z).normalize(); // the ground counts in directions of the map
    this.sun.position.copy(this.sun0).applyAxisAngle(UP, a).multiplyScalar(2.8 * this.shade);
  }
  /** One step on the real road. Returns the head of the street lamp next to him. */
  private roam(p: Place, dt: number): Vector3 | null {
    p.go(dt, this.v, this.how, Date.now()); p.tick(); this.bend(); this.fall.blow(this.wind, this.v);
    if (this.pen && this.mode === 'walk' && !this.outdoors) this.pen.root.position.x = -0.5 * (1 - p.narrow); // on a bridge the penguin keeps right behind him
    const h = p.edge.heads, post = p.u.uPost.value, near = h.map((q) => p.toScene(q.x, q.y, q.z)).sort((a, b) => a.lengthSq() - b.lengthSq()), one = near[0]?.length() < 40 ? near.shift()! : null;
    post.forEach((v, i) => { const q = near[i]; if (q) v.set(q.x, q.y, q.z, 0.62 * this.dark); else v.w = 0; });
    return one ? this.lamp.position.copy(one) : null;
  }

  // ------------------------------------------------------------ live state
  /** Light, air, wind and ground of this moment. real: the real place is in sight. Returns how much the street lamps burn, 0..1. */
  private weather(c: Cond, l: Light, real: Place | null, north = !!real): number {
    this.L = l; const seen = north ? { ...c, heading: 0 } : c; // in a real place the sky is made for somebody who looks north and turns with the road, see bend()
    // wind blows from windDir: turn it into scene axes
    dir(c.windDir + 180, 0, seen.heading, this.wind0).multiplyScalar(Math.min(14, c.wind)); this.wind.copy(this.wind0);
    this.sky.open = !!real; this.sky.set(seen, l, this.px);
    const fog = this.scene.fog as FogExp2, thick = Math.max(c.vis < 6000 ? 1.98 / c.vis : 0, c.fall === 'none' ? 0 : 0.0008 + c.power * 0.0065);
    fog.color.copy(l.hor).lerp(l.zen, 0.12 + 0.16 * c.cloud).multiplyScalar(1 - 0.12 * c.cloud); this.scene.background = null;
    this.haze = fog.density = real ? 1.98 / Math.min(c.vis, c.fall === 'none' ? 3e4 : 500 + 3500 * (1 - c.power) ** 2) : 0.0024 + thick; // the drawn road hides its end in haze, a real place shows how far one sees today
    const dark = (this.dark = Math.max(0, Math.min(1, (0.5 - c.sun.alt) / 4.5))), moon = c.moon.alt > 0 ? c.moon.lit * Math.min(1, c.moon.alt / 14) * (1 - 0.9 * c.cloud) : 0;
    const aurora = c.oval == null ? 0 : l.night * Math.max(0, Math.min(1, (6 - Math.max(0, c.oval / 100)) / 6)) * (0.12 + 0.06 * c.kp) * (1 - c.cloud) * (1 - c.fog);
    this.scene.environment = this.air.make(seen, l, this.sky.sun, aurora, this.mode === 'car' ? 0 : dark); this.scene.environmentIntensity = 1 + moon * 0.5 * l.night;
    // one shadow at a time: the sun by day, the moon or the road lamp by night
    const byMoon = c.sun.alt < -5;
    this.sun.color.copy(byMoon ? new Color('#a9c2ff') : l.sun); this.sun.intensity = byMoon ? moon * 1.5 * l.night : l.sunI;
    this.sun.position.copy(byMoon ? this.sky.moon : this.sky.sun); this.sun.position.y = Math.max(0.16, this.sun.position.y); this.sun0.copy(this.sun.position.normalize()); this.sun.position.multiplyScalar(2.8 * this.shade);
    this.sun.castShadow = dark < 0.55 && this.sun.intensity > 0.05;
    const lamp = dark, L = this.lamp; L.color.set('#ffe2c4'); L.distance = 40; L.angle = 0.86; L.penumbra = 1; L.decay = 1.8;
    L.intensity = 46 * lamp; L.castShadow = dark >= 0.55; this.out = [L.castShadow, this.sun.castShadow];
    this.land.power(dark);
    const air = 0.05 + 0.16 * Math.max(c.fog, c.power, 0.12);
    ((this.cone.material as unknown) as { uniforms: Record<string, { value: number }> }).uniforms.uA.value = c.goal ? 0 : lamp * air;
    this.fill.intensity = 0.42 * dark + 0.3 * (1 - dark);
    lie(c.load, c.snow); if (this.open) void uncover();
    const u = this.land.gm.u, cold = c.temp < -3 ? 0.18 : 0;
    u.uSnow.value = Math.max(0.12, Math.min(1, 0.16 + Math.min(0.4, c.snow * 1.3) + cold + (c.fall === 'snow' ? 0.4 * c.power : 0) - (c.temp > 1 ? 0.12 : 0)));
    u.uWet.value = c.temp > -1 || c.fall === 'rain' ? 1 : 0.55; u.uGlint.value = c.cloud > 0.8 && c.sun.alt > 0 ? 0.25 : 1;
    u.uDrift.value = c.temp < -0.5 ? Math.max(0, Math.min(1, (c.wind - 5) / 7)) * Math.min(1, 0.25 + c.snow * 2) : 0; this.bend();
    if (real) {
      const late = new Date(c.clock).getUTCHours(); real.edge.set(this.how, dark > 0.05); homeU.uDark.value = dark; homeU.uAwake.value = late >= 23 || late < 6 ? 0.35 : late >= 22 ? 0.7 : 1; // at night most people sleep
      real.u.uTown.value = 0.34 * dark; homeU.uTown.value = dark; const h = c.doing === 'rest' ? this.house : null; if (h) { real.u.uHome.value.set(h.x, h.z, h.r, 0.5 * dark); homeU.uHost.value.w = dark; } else { real.u.uHome.value.w = 0; homeU.uHost.value.w = 0; }
      real.u.uIce.value = c.temp > 2 && c.snow < 0.05 ? 0 : 1;
    }
    return lamp;
  }
  set(c: Cond, rows: Ahead[]): void {
    if (this.c && !this.based(c) && !(c.doing === 'rest' && this.seated)) { this.away(c).catch((e) => { console.warn(e); }); c = this.c; } // he goes out: until his place and his winter things are here he stays as he was
    if (c.goal && this.real && !this.summit) { this.climb(); c = { ...c, goal: false }; }
    this.rows = rows; void this.locate(c);
    if (c.room === 'flat') this.house = null; if (c.doing !== 'rest' || !this.real || c.room === 'flat') this.outdoors = false; else this.house = this.real.house(...(c.door ?? [c.lat, c.lon] as [number, number])); // where he lives has no house one could walk up to
    const first = !this.c, was = this.mode, moved = this.goal !== c.goal || this.wasOut !== this.outdoors; this.goal = c.goal; this.wasOut = this.outdoors; this.land.place(c.goal, c.spruce, c.birch);
    this.c = c; const l = lightOf(c);
    const rest = c.doing === 'rest'; if (rest && !this.seated) this.sit(c).then(() => this.changed()).catch((e) => { console.warn(e); }); // until the room is here he stands at the road
    this.mode = c.doing === 'car' ? 'car' : c.doing === 'walk' ? 'walk' : rest && this.seated && !this.outdoors ? 'rest' : 'stand';
    if (this.mode === 'rest' && this.trip) { this.over.push(this.trip.done); this.trip = null; } // a flight over the road ends at his door
    this.v = this.mode === 'car' ? Math.max(4, c.speed / 3.6) : this.mode === 'walk' ? Math.max(0.9, Math.min(1.9, c.speed / 3.6 || 1.35)) : 0;
    if (this.mode === 'stand' && (first || was !== 'stand' || moved)) this.T = SPOT;
    const real = this.there ? this.real : null; this.land.root.visible = !real && this.mode !== 'rest'; const lamp = this.weather(c, l, real), u = this.land.gm.u;
    this.fall.set(c.fall, c.power, this.wind, this.v, l.amb.clone().multiplyScalar(0.34 + 0.78 * (1 - l.night)), lamp > 0.05 ? this.lamp.position : null, new Color('#ffe0bd').multiplyScalar(1.4 * lamp));
    if (this.inn) this.inside(c, l, u.uSnow.value, u.uWet.value);
    this.r.toneMappingExposure = l.exposure;
    // what he does. While his next room is still on its way he goes on as the one in the picture has it: he does not get up from a bed that is in sight. On the map he belongs to the map
    if (this.mine) {
      const k = this.mode === 'rest' ? this.inn!.kind : null, p = poseOf(c), y = this.yura; y.party = c.goal; y.talking = c.act === 'talking';
      y.pose(k === 'bedroom' ? 'sleep' : k && p === 'sleep' ? 'rest' : !k && housed(p) ? 'idle' : p, first || was !== this.mode || moved || this.fresh); this.fresh = false; y.pace(this.v);
    }
    this.penguin(this.mode === 'walk' ? 'waddle' : 'idle');
    this.signFace(rows);
    if (first || was !== this.mode || moved) { this.layout(); this.lens(); if (!this.touched || was !== this.mode || moved) this.view(first || was === 'rest' || this.mode === 'rest'); }
    else if (this.mode === 'rest') this.layout();
  }
  /** He has moved to another place: its room and what stands on the table come first, then room and man change in the same picture. */
  private moving: Promise<void> | null = null;
  private rehouse(k: Kind, c: Cond): Promise<void> {
    const s = this.inn!; if (s.next === k && this.moving) return this.moving; s.next = k;
    const p = (this.moving = Promise.all([s.ready.then(() => s.place(k)), this.yura.need(k, poseOf(c))]).then(() => this.teach(s)).then(() => s.use(k)).then(() => {
      if (s.next !== k) return; if (this.c && this.L && this.mode === 'rest') { const u = this.land.gm.u; this.inside(this.c, this.L, u.uSnow.value, u.uWet.value); this.layout(); this.lens(); this.view(true); } this.changed();
    }).catch((e) => { if (s.next === k) s.next = s.kind; throw e; }).finally(() => { if (this.moving === p) this.moving = null; })); return p;
  }
  /** Light of the room: the lamp over his table, the cold light of the forecourt from the window side. */
  private inside(c: Cond, l: Light, snow: number, wet: number): void {
    const s = this.inn!, on = this.mode === 'rest', day = Math.max(0, Math.min(1, (c.sun.alt + 7) / 9)), k = roomOf(c);
    if (on && s.next !== k) this.rehouse(k, c).catch((e) => { console.warn(e); }); if (on && this.mine) this.yura.place(s.kind);
    const wc = s.kind === 'wc', bed = s.kind === 'bedroom', home = s.kind === 'hotel' || s.kind === 'flat' || bed;
    s.root.visible = on; if (this.real) this.real.root.visible = !on; if (on) { this.land.cape.visible = false; this.cone.visible = false; } else this.cone.visible = true;
    const glow = on ? (s.set(c, l, snow, wet), s.light()) : null; if (on && bed && this.mine) { this.yura.dawn(...s.glow, day); this.yura.heave = 0.013; } this.yura.light(this.mine ? glow : null); if (!on) { this.fall.roof(0); for (const h of this.heads) { h.color.set('#fff4e6'); h.distance = 110; } return; }
    if (this.pen) meshes(this.pen.root, (_, mat) => { if ('envMap' in mat) (mat as MeshStandardMaterial).envMap = s.env; });
    this.sun.intensity = 0; this.sun.castShadow = false; this.fill.intensity = 0.1 + 0.12 * day;
    const L = this.lamp, [a, b] = this.heads; L.color.set(wc ? '#f1f6ff' : home ? '#ffcb8e' : '#ffd9ae'); L.intensity = wc ? 9 : 9.5 - 3.5 * day; L.castShadow = true; L.distance = 6; L.angle = 0.95; L.decay = 1.6; L.position.set(wc ? 0.05 : 0.28, 2.5, wc ? -0.7 : -0.62); L.target.position.set(0, wc ? 0.4 : 0.72, wc ? 0.3 : -0.28);
    if (bed) { L.color.set('#ffedd2'); L.intensity = 4.6 - 2 * day; L.angle = 0.55; L.position.copy(BULB); L.target.position.set(0.24, 0.66, 0.92); this.fill.intensity = 0.03 + 0.1 * day; } // the lamp beside his bed
    a.color.set('#eaf2ff'); a.position.set(9.1, 4.4, 4.6); a.target.position.set(8.95, 0, 5.2); a.distance = 11; a.angle = 1.25; a.decay = 1.7; a.intensity = c.fuel ? 46 - 26 * day : 0;
    b.color.copy(new Color(c.fuel ? '#dce9ff' : '#ffd8a8').lerp(l.amb, day)); b.position.set(4.6, 3.3, 1.1); b.target.position.set(0, 1, -0.2); b.distance = 14; b.angle = 0.7; b.decay = 1.7; b.intensity = wc ? 0 : (c.fuel ? 17 : bed ? 0 : 5) * (1 - day) + 62 * day; if (bed) { b.position.set(4.2, 3, -1.9); b.target.position.set(0.2, 0.6, 0.7); }
    this.fall.roof(c.fuel ? 2 : 1); this.fall.set(wc ? 'none' : c.fall, wc ? 0 : c.power, this.wind, 0, l.amb.clone().multiplyScalar(0.34 + 0.78 * (1 - l.night)), new Vector3(8.9, 8.4, 6.8), new Color('#e6f0ff').multiplyScalar(c.fuel ? 1.5 - day : 0.15));
  }
  /** The blue road sign carries the real distances. */
  private signKey = '';
  private signFace(rows: Ahead[]): void {
    const f = this.land.sign, key = rows.map((r) => r.name + Math.round(r.km)).join(); this.land.tell(rows.length > 0);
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
    const y = this.mine ? this.yura.root : null, p = this.pen?.root, h = this.hero; if (y) y.visible = !this.outdoors; if (p) p.visible = !this.outdoors;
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
    const wc = this.inn?.kind === 'wc', bed = this.inn?.kind === 'bedroom';
    if (y) { this.scene.add(y); y.position.set(0, 0, 0); y.rotation.set(0, Math.PI, 0); const b = this.yura.bag; if (b) { b.visible = b === this.bag; if (!b.visible) void this.packed(); b.position.set(wc ? -0.74 : -0.7, 0, wc ? 0.36 : 0.5); b.rotation.y = wc ? 0.12 : 0.55; const s = b.userData.card as Object3D | undefined; if (s) { s.rotation.set(Math.PI / 2 - 0.3, -2.95 - 0.55, 0, 'YXZ'); s.position.set(-0.16, 0.18, -0.36); } } }
    if (p) { this.scene.add(p); p.position.set(wc ? 0.78 : bed ? 1.06 : 0.12, 0, wc ? 0.18 : bed ? -0.72 : 0.82); p.rotation.y = wc ? 2.75 : bed ? -0.75 : -2.72; } // it watches over his sleep
    if (h) { h.root.visible = !!this.c?.fuel; h.root.position.set(8.95, ROAD.y, 5.2); h.root.rotation.set(0, 0, 0); for (const g of [...h.glows, ...h.tails]) g.material.opacity = 0; for (const m of h.beams) m.emissiveIntensity = 0.15; }
  }
  /** The map and this scene share one Yura: he is here only while the scene is shown. */
  private mine = false; private fresh = false;
  enter(): void { this.mine = this.fresh = true; this.r.setClearColor(0, 0); this.layout(); this.spare(); if (this.mode !== 'rest' && !this.hero) setTimeout(() => { void this.roll().catch((e) => { console.warn(e); }); }, 1500); }
  leave(): void { this.outdoors = false; this.yura.root.visible = true; this.tag(0, 0, false); this.trip?.done(); this.trip = null; this.big = 0; this.giant = 1; this.hero?.root.scale.setScalar(1); this.yura.root.scale.setScalar(1); this.mine = false; this.yura.light(null); for (const f of this.jobs.splice(0)) f(); }
  /** distance of the road centre from him, along X */
  private get off(): number { return this.mode === 'car' ? LANE : this.mode === 'walk' ? 4.12 : 5.15; }
  /** the point the camera turns around */
  private aim = new Vector3(0, 1.02, 0);
  /** how far above it the camera looks */
  private lift = 0.34;
  /** how much higher than the middle of the road he stands; the camera follows it, so that he keeps his place in the picture */
  private foot = NaN;
  /** the lens next to him, degrees */
  private get fov(): number { return this.mode === 'rest' && this.inn?.kind === 'bedroom' ? (this.H > this.W ? 58 : 46) : this.H > this.W ? 50 : this.mode === 'rest' ? 38 : 30; }
  view(now = false): void {
    const tall = this.H > this.W; if (this.mode === 'rest') { this.room(tall, now); return; } if (this.outdoors) { this.facade(now); return; }
    [this.toYaw, this.toPitch, this.toZoom] = this.mode === 'car' ? [Math.PI + (tall ? 0.52 : 0.6), 0.12, 6] : this.mode === 'walk' ? [Math.PI - 0.85, 0.02, tall ? 5.4 : 6.0] : this.goal ? [tall ? 0.12 : 0.13, -0.02, tall ? 7.1 : 8.2] : [tall ? 0.3 : 0.24, -0.03, tall ? 5.2 : 6.1];
    // far enough for everything that matters to fit between the panel and the stream
    const free = Math.max(0.24, (this.W - this.pads.left - this.pads.right) / this.W), side = Math.tan((this.fov * Math.PI) / 360) * (this.W / this.H) * free, half = this.mode === 'car' ? (tall ? 1.9 : 2.25) : this.mode === 'walk' ? 0.95 : tall ? 0.95 : 1.15;
    const high = Math.max(0.3, (this.H - this.pads.top - this.pads.bottom) / this.H), low = (this.mode === 'car' ? 1.9 : 2.3) / (2 * Math.tan((this.fov * Math.PI) / 360) * high);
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
  /** The house he sits in, seen over the road he came on. */
  private facade(now: boolean): void {
    const h = this.house!, q = this.real!.toScene(h.x, h.y, h.z), t = Math.tan((this.fov * Math.PI) / 360), free = Math.max(0.24, (this.W - this.pads.left - this.pads.right) / this.W), side = t * (this.W / this.H) * free, high = t * Math.max(0.1, (this.H - this.pads.top - this.pads.bottom) / this.H);
    this.toYaw = Math.hypot(q.x, q.z) > 4 ? Math.atan2(-q.x, q.z) : 0.4; this.toPitch = 0.5; this.toZoom = Math.max(34, Math.min(130, Math.max((h.r * 1.2) / side + h.r, (h.high * 0.44 + h.r * 0.42) / high))); this.lift = 0; this.touched = false;
    if (now) { this.yaw = this.toYaw; this.pitch = this.toPitch; this.zoom = this.toZoom; }
  }
  /** The view of the table: he between the window and the counter. */
  private room(tall: boolean, now: boolean): void {
    const V = this.inn!.view, zooms = V.zooms, wc = this.inn!.kind === 'wc'; this.aim.copy(V.aim); this.lift = 0; this.toYaw = V.yaw; this.toPitch = V.pitch;
    const t = Math.tan((this.fov * Math.PI) / 360), free = Math.max(0.24, (this.W - this.pads.left - this.pads.right) / this.W), high = Math.max(0.3, (this.H - this.pads.top - this.pads.bottom) / this.H);
    this.toZoom = Math.max(zooms[0], Math.min(zooms[1], Math.max(tall ? 2.3 : 2.5, 1.5 / (2 * t * high), (tall ? 0.52 : 0.62) / (t * (this.W / this.H) * free) + 0.35)));
    if (this.inn!.kind === 'bedroom') { // from the window to the lamp, his face in the middle
      const w = t * (this.W / this.H) * free; this.toZoom = Math.max(zooms[0], Math.min(zooms[1], tall ? Math.max(0.74 / w, 2.2) : Math.max(1.42 / w, 1.9 / (2 * t * high), 2.55))); if (tall) { const k = Math.max(0, Math.min(1, (0.42 - w) / 0.16)); this.aim.z = 0.7 + 0.35 * k; this.toYaw = -1.44 + 0.16 * k; this.toPitch = 0.1; }
    } else if (wc) { // the whole door, his things and the penguin
      this.toZoom = Math.max(zooms[0], Math.min(zooms[1], Math.max(2.2 / (2 * t * high), 1 / (t * (this.W / this.H) * free)))); const mid = (this.pads.top + this.H - this.pads.bottom) / 2 / this.H - 0.5; this.aim.x = tall ? 0.03 : V.aim.x; this.aim.y = Math.max(0.7, Math.min(1.7, 1.04 + mid * 2 * t * this.toZoom));
    } else if (tall) { // on a phone: his hat just below the stream and the note, the table top above the buttons
      const end = this.H - this.pads.bottom, line = 0.735 * this.pads.top + 0.265 * end + 14; this.toZoom = Math.max(1.9, Math.min(zooms[1], (this.H * 0.8) / (2 * t * Math.max(60, end - 4 - line))));
      this.aim.x = 0.07; this.aim.z = -0.08; this.aim.y = Math.max(0.9, Math.min(1.3, 1.37 - (((this.pads.top + end) / 2 - line) * 2 * t * this.toZoom) / this.H));
    }
    this.home = this.toYaw; this.touched = false; if (now) { this.yaw = this.toYaw; this.pitch = this.toPitch; this.zoom = this.toZoom; }
  }
  /** the direction the camera rests in, indoors */
  private home = 0;
  private lens(): void { if (this.mode === 'rest') { this.cam.near = 0.1; this.cam.far = 1400; } this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  /** 0 next to him, 1 where the map takes over */
  private get up(): number { return this.there ? smooth(24, 240, this.zoom) : 0; }
  /** Comes down to him from where the map looks at him; without a map from above the road. Resolves next to him. */
  arrive(s: Sight | null, ms = 2600): Promise<void> {
    this.view(true); if (!this.there) return Promise.resolve();
    const end = [this.toYaw, this.toPitch, this.toZoom], map = s ? this.seen(s, end[0]) : [end[0] - 0.35, OVER, 170]; this.sat = !!s?.sat; this.big = 1; [this.yaw, this.pitch, this.zoom] = map; return this.travel(map, end, ms, false);
  }
  /** Goes up to where the map will look at him from. Resolves when it is there and its last picture is drawn. */
  depart(s: Sight, ms = 1300): Promise<void> { this.sat = s.sat; return this.travel(this.seen(s, this.yaw), [this.yaw, this.pitch, this.zoom], ms, true); }
  /** Stays next to him after all. */
  stay(): void { const q = this.trip; this.trip = null; if (q?.up) this.view(); q?.done(); }
  /** the direction one looks in now, compass degrees, and how far away the camera is, metres */
  look(): [number, number] { return [(((this.yaw + (this.real?.th ?? 0)) * 180) / Math.PI + 720) % 360, this.zoom]; }
  /** the direction in which one will look along his road from above, compass degrees */
  ahead(): number { this.view(); return (((this.axis(this.toYaw) + (this.real?.th ?? 0)) * 180) / Math.PI + 720) % 360; }
  private seen(s: Sight, by: number): number[] { return [beside(rad(s.bearing) - this.real!.th, by), rad(90 - s.pitch), s.dist]; }
  private axis(yaw: number): number { if (this.outdoors) return yaw; const a = Math.round(yaw / Math.PI) * Math.PI; return a + 0.2 * (yaw - a); }
  private travel(map: number[], end: number[], ms: number, up: boolean): Promise<void> { this.trip?.done(); return new Promise((done) => { this.trip = { map, end, axis: this.axis(end[0]), t: 0, ms, up, done }; }); }
  /** One step on the way. High above the ground it follows the road, the last metres turn to the view he is shown in. */
  private step(ms: number): void {
    const q = this.trip!; q.t = Math.min(1, q.t + Math.min(120, ms) / q.ms); const e = q.up ? 1 - cubic(q.t) : cubic(q.t), [y0, p0, z0] = q.map, [y1, p1, z1] = q.end;
    this.zoom = Math.exp(Math.log(z0) * (1 - e) + Math.log(z1) * e); const a = q.axis;
    this.yaw = y0 + (a - y0) * smooth(0, 0.62, e) + (y1 - a) * smooth(0.5, 1, e); this.pitch = p0 + (p1 - p0) * smooth(0.4, 1, e);
    if (q.t < 1) return; if (!q.up) { this.trip = null; [this.yaw, this.pitch, this.zoom] = q.end; }
    this.over.push(q.done);
  }
  /** to be told when the picture is drawn */
  private over: (() => void)[] = [];
  /** the wheel or two fingers have gone up so far that the map shows more */
  above: () => void = () => {};
  orbit(dx: number, dy: number): void {
    if (this.trip) { if (this.trip.up) return; this.stay(); }
    if (this.mode === 'rest') { this.touched = true; const V = this.inn!.view; this.toYaw = Math.max(V.yaws[0], Math.min(V.yaws[1], this.toYaw - dx * 0.0034)); this.toPitch = Math.max(V.pitches[0], Math.min(V.pitches[1], this.toPitch + dy * 0.003)); return; }
    this.touched = true; this.toYaw -= dx * 0.0052; this.toPitch = Math.max(-0.12, Math.min(1.15 + 0.3 * this.up, this.toPitch + dy * 0.0042));
  }
  dolly(k: number): void {
    if (this.trip) { if (this.trip.up) return; this.stay(); }
    this.touched = true; if (this.mode === 'rest') {
      const Z = this.inn!.view.zooms; this.toZoom = Math.max(Z[0], Math.min(Z[1], this.toZoom * k)); this.push = this.toZoom < Z[1] ? 0 : Math.max(0, this.push + Math.log(k)); if (this.push > 0.5 && this.door) { this.push = 0; void this.go(true); } return; // whoever steps back further than the room is deep stands outside
    }
    if (this.outdoors && k < 1 && this.toZoom < 24) { void this.go(false); return; }
    this.toZoom = Math.max(this.mode === 'car' ? 4.6 : 1.5, Math.min(this.there ? 700 : 18, this.toZoom * k)); if (this.there && k > 1 && this.toZoom > 640) this.above();
  }
  private push = 0;
  /** has the visitor taken the camera */
  get held(): boolean { return this.touched; }
  /** true while a photo is taken: he looks into the camera */
  private posing = false;
  /** A still of this moment for the share card. */
  photo(w: number, h: number, pads: Pads): HTMLCanvasElement {
    const { W, H, pads: was, touched, toYaw, toPitch, toZoom } = this, c = document.createElement('canvas');
    this.touched = false; this.resize(w, h, pads, 1); this.posing = true; this.breath.still(); this.inn?.star(false); if (this.goal) this.yura.strike('cheer', 1.1); else if (this.mode === 'rest') { const p = poseOf(this.c!); this.yura.strike(p, p === 'eat' ? 4.6 : p === 'type' ? 19.8 : 12.6); }
    for (let i = 0; i < 4; i++) this.render(33);
    this.posing = false; this.inn?.star(true);
    c.width = w; c.height = h; c.getContext('2d')!.drawImage(this.r.domElement, 0, 0, w, h);
    this.touched = touched; this.toYaw = toYaw; this.toPitch = toPitch; this.toZoom = toZoom; this.resize(W, H, was);
    return c;
  }
  resize(w: number, h: number, pads: Pads, px = 0): void {
    this.W = w; this.H = h; this.pads = pads;
    this.px = px || this.level(this.slow).px;
    this.r.setPixelRatio(this.px); this.r.setSize(w, h, false); this.film?.size(w * this.px, h * this.px); this.cam.aspect = w / h; this.cam.fov = this.fov;
    this.free(pads);
  }
  /** Another part of the screen is free now: he, or his house, stays in the middle of it. */
  free(pads: Pads): void {
    this.pads = pads; this.cam.setViewOffset(this.W, this.H, -(pads.left - pads.right) / 2, (pads.bottom - pads.top) / 2, this.W, this.H);
    if (!this.touched) this.view(!this.trip);
  }
  /** what was tapped: 'yura', 'penguin' or nothing */
  tap(x: number, y: number): string {
    if (this.outdoors) return '';
    const rc = new Raycaster(); rc.setFromCamera(new Vector2((x / this.W) * 2 - 1, 1 - (y / this.H) * 2), this.cam); const ray: Ray = rc.ray, at = new Vector3();
    this.pen?.root.getWorldPosition(at); if (this.pen && ray.intersectsSphere(new Sphere(at.add(new Vector3(0, 0.3, 0)), 0.36))) { this.flap(); return 'penguin'; }
    this.yura.root.getWorldPosition(at); if (ray.intersectsSphere(new Sphere(this.yura.asleep ? at.set(0.25, 0.7, 0.6) : at.add(new Vector3(0, 1.05, 0)), 0.85))) { this.wave(); return 'yura'; }
    return '';
  }
  /** he sleeps in the room one looks into */
  get asleep(): boolean { return this.mode === 'rest' && this.yura.asleep; }
  wave(): void { if (this.asleep) this.flap(); /* nobody wakes him, the penguin answers */ else if (this.mode !== 'car') this.yura.gesture('wave'); }
  private flap(): void { const p = this.pen!, a = p.acts.get('flap'); if (!a || p.now === 'flap') return; const back = p.now; this.penguin('flap'); setTimeout(() => this.penguin(back), a.getClip().duration * 1000); }

  // ------------------------------------------------------------ every frame
  private traffic(dt: number): void {
    if (this.goal) { for (const k of this.cars) { k.on = false; k.root.visible = false; } this.nextCar = 4; if ((this.flapAt -= dt) < 0) { this.flapAt = 5 + Math.random() * 7; if (this.pen) this.flap(); } }
    this.nextCar -= dt; const real = this.there ? this.real : null, own = real ? real.pace : this.v, flow = real ? real.flow : 23;
    if (this.nextCar < 0) {
      const car = this.cars.find((x) => !x.on), night = this.c && this.c.sun.alt < -6, pass = this.mode === 'car' && !!real?.wide && Math.random() < 0.4; // on two lanes somebody overtakes
      if (car && flow) {
        car.on = true; car.left = pass; car.dir = pass ? 1 : this.mode === 'car' ? -1 : Math.random() < 0.55 ? 1 : -1; car.root.visible = !real;
        car.v = real ? (pass ? own + 3 + Math.random() * 5 : flow * (0.86 + 0.26 * Math.random())) : 19 + Math.random() * 8; car.z = real ? (pass ? -140 : car.dir > 0 ? -420 : 720) : car.dir > 0 ? -170 : 230;
      }
      this.nextCar = (night ? 9 : 6) + Math.random() * 13;
    }
    let near: Car | null = this.mode === 'car' ? this.hero : null;
    for (const k of this.cars) {
      if (!k.on) continue;
      k.z += (k.dir * k.v - own) * dt;
      if (k.z > (real ? 760 : 250) || k.z < (real ? -450 : -180)) { k.on = false; k.root.visible = false; continue; }
      this.put(k, k.z, k.dir > 0 ? -LANE : LANE, dt, k.v); if (this.mode === 'rest' || !k.root.visible) continue;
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
      if (this.land.beacon) this.land.beacon.emissiveIntensity = 0.62 * dark;
      this.heads.forEach((h, i) => { h.position.set(i ? -6.6 : -0.6, 0.35, i ? 9.6 : 8.6); h.target.position.set(-3, i ? 1.6 : 3.4, 13.5); h.color.set('#ffdcae'); h.intensity = (i ? 46 : 92) * dark; h.angle = i ? 0.42 : 0.36; h.decay = 1.51; });
    } else for (const h of this.heads) h.intensity = 0;
    if (!this.goal && this.mode !== 'rest') for (const h of this.heads) h.color.set('#fff4e6');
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
    if (this.there) {
      const p = this.real!, on = p.car(z, k.dir, k.left, k.root.position, k.root.rotation); if (!on && k === this.hero) { k.root.position.set(0, p.floor(0, 0), 0); k.root.rotation.set(0, 0, 0); }
      k.root.visible = on || k === this.hero; for (const o of k.wheels) o.rotation.x += (v / 0.32) * dt; return;
    }
    const w = this.T + z, x0 = this.off - roadX(this.T);
    if (this.mode === 'rest') { k.root.position.set(ROAD.x + lane, ROAD.y, z); k.root.rotation.set(0, k.dir < 0 ? Math.PI : 0, 0); } else k.root.position.set(x0 + roadX(w) + lane, roadY(w) - roadY(this.T), z);
    if (this.mode !== 'rest') k.root.rotation.set(-Math.atan(slopeY(w)) * k.dir, Math.atan(slopeX(w)) + (k.dir < 0 ? Math.PI : 0), 0);
    for (const o of k.wheels) o.rotation.x += (v / 0.32) * dt;
  }

  /** pause: how long this picture was held back on purpose, that is no sign of a slow machine */
  render(dtMs: number, pause = 0): void {
    const c = this.c; if (!c || !this.L) return;
    // the browser's frame time can be older than the moment the scene started: never step back, the camera would be thrown around
    dtMs = Math.max(0, dtMs); const dt = Math.min(0.06, dtMs / 1000); this.t += dt; if (this.mode === 'rest') { this.indoors(dt, c); this.pacer(dtMs - pause); for (const f of this.over.splice(0)) f(); return; }
    const real = this.real; if (!real) { this.T += this.v * dt; this.land.move(this.T, this.off); } this.land.sway.value += dt * (0.7 + this.wind.length() * 0.17);
    const z0 = ((this.T % TILE) + TILE) % TILE, lp = real ? this.roam(real, dt) : this.land.near(z0, this.lamp.position), floor = (x: number, z: number): number => (real ? real.floor(x, z) : ground(roadX(z0) - this.off + x, z0 + z) - roadY(z0));
    if (lp) { this.lamp.target.position.set(lp.x + 0.9, lp.y - 7.5, lp.z + (this.mode === 'car' ? 0 : 1.2)); this.cone.position.copy(lp); }
    this.lamp.intensity = lp ? 46 * this.dark : 0; this.cone.visible = !!lp;
    this.traffic(dt);
    const y = this.yura.root;
    if (this.mode === 'car' && this.hero) {
      this.put(this.hero, 0, -LANE, dt, real ? real.pace : this.v); const r = this.hero.root, s = Math.min(1, this.v / 20);
      r.position.y += Math.sin(this.t * 7.3) * 0.006 * s + Math.sin(this.t * 2.1) * 0.008 * s; r.rotation.z = Math.sin(this.t * 1.3) * 0.006 * s;
    } else {
      y.position.y = floor(0, 0); this.foot = Number.isNaN(this.foot) || Math.abs(y.position.y - this.foot) > 0.6 ? y.position.y : this.foot + (y.position.y - this.foot) * Math.min(1, dt * 5); if (this.pen) { const q = this.pen.root.position; q.y = floor(q.x, q.z); }
    }
    // who he looks at: a car that comes close, otherwise you
    const car = this.cars.find((k) => k.on && Math.abs(k.z) < 26 && k.z * k.dir < 8), eye = new Vector3();
    this.yura.update(dt, this.mode === 'car' ? null : car && !this.posing ? eye.copy(car.root.position).add(new Vector3(0, 1, 0)) : this.cam.position, this.posing);
    this.pen?.mixer.update(dt);
    const m = this.mode === 'car' || this.outdoors || this.posing ? null : this.yura.loaded ? this.yura.mouth(new Vector3()) : null;
    this.breath.tick(dt, m, this.yura.gaze(new Vector3()).add(new Vector3(0, -0.28, 0)), this.wind, c.temp, this.L.amb.clone().multiplyScalar(0.55 + 0.45 * (1 - this.L.night)).add(new Color('#ffd9ae').multiplyScalar(this.lamp.intensity / 300)), this.cam);

    // camera; far away it is the camera of the map
    const e = 1 - Math.exp(-dt * 6);
    if (this.trip) this.step(dtMs);
    else {
      if (!this.touched) this.toYaw += Math.cos(this.t * 0.11) * dt * (this.mode === 'stand' && this.H > this.W ? 0.004 : 0.011); // on a phone a wider sway would take the sign out of the picture
      this.yaw += (this.toYaw - this.yaw) * e; this.pitch += (this.toPitch - this.pitch) * e; this.zoom = Math.exp(Math.log(this.zoom) + (Math.log(this.toZoom) - Math.log(this.zoom)) * e);
    }
    const up = this.up, low = 1 - up, h = real && this.outdoors ? this.house : null; if (h) { real!.toScene(h.x, h.y, h.z, this.target); homeU.uHost.value.x = this.target.x; homeU.uHost.value.y = this.target.z; homeU.uHost.value.z = h.r + 1.5; this.target.y += h.high * 0.5 * low; } else { this.target.copy(this.aim).multiplyScalar(low); if (this.mode !== 'car' && !Number.isNaN(this.foot)) this.target.y += this.foot * low; } if (real) this.size(dt);
    const pitch = real ? Math.max(this.pitch, OVER * smooth(10, 34, this.zoom) * (1 - 0.06 * up)) : this.pitch, cp = Math.cos(pitch), p = this.cam.position.set(Math.sin(this.yaw) * cp, Math.sin(pitch), -Math.cos(this.yaw) * cp);
    let far = this.zoom; if (real && far < 60 && !h) { const free = real.free(this.target, p, far); this.tight = free < this.tight ? free : this.tight + (free - this.tight) * e; far = Math.min(far, this.tight); }
    p.multiplyScalar(far).add(this.target); p.y += (0.12 + Math.sin(this.t * 0.7) * 0.006) * low;
    const gy = floor(p.x, p.z); if (p.y < gy + 0.35) p.y = gy + 0.35;
    if (real) real.clear(p.x, p.z);
    if (real) this.wide(p.y, this.fov + (MAPLENS - this.fov) * up);
    this.cam.lookAt(this.target.x, this.target.y + this.lift * low, this.target.z);
    if (h) { const q = real!.toScene(h.x, h.y + h.high + 2.5, h.z); this.cam.updateMatrixWorld(); q.project(this.cam); this.tag(((q.x + 1) / 2) * this.W, ((1 - q.y) / 2) * this.H, q.z < 1 && this.zoom < 420); } else this.tag(0, 0, false);
    this.fill.position.copy(p).add(new Vector3(0, 1.2, 0)); this.fill.target.position.copy(this.target);
    this.sun.target.position.set(0, 0, 0); this.sky.tick(this.t); this.fall.tick(dt, this.t, this.W * this.px, this.H * this.px, this.cam.fov);
    this.touch(real ? real.s + (real.main?.base ?? 0) : z0);
    if (this.film && this.level(this.slow).film) {
      const far = this.mode === 'car' ? 0.35 : 1, near = Math.min(1, 6 / this.zoom), n = this.L.night;
      this.film.render(this.scene, this.cam, { focus: p.distanceTo(this.target) + 10.5, blur: 3.8 * far * near * (1 - 0.3 * n), sky: 1 - 0.95 * n, glow: 0.35 + 0.45 * n, ao: 1, t: this.t });
    } else this.plain(this.cam);
    if (this.sound.on) {
      let best: Car | null = null; for (const k of this.cars) if (k.on && (!best || Math.abs(k.z) < Math.abs(best.z))) best = k;
      const right = new Vector3(1, 0, 0).applyQuaternion(this.cam.quaternion);
      this.sound.tick(dt, { wind: this.wind.length(), gust: 0.5 + 0.5 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.23 + 1), driving: this.mode === 'car', walking: this.mode === 'walk', speed: this.v, car: best ? { d: best.root.position.length(), side: Math.max(-1, Math.min(1, best.root.position.dot(right) / 12)) } : null });
    }
    this.pacer(dtMs - pause); this.jump(); for (const f of this.over.splice(0)) f();
  }
  /** Without the film: the edges of trees leave holes in the picture through which the bright page behind it would shine, so they are closed. */
  private plain(cam: PerspectiveCamera): void {
    this.r.render(this.scene, cam); const g = this.r.getContext();
    g.colorMask(false, false, false, true); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); g.colorMask(true, true, true, true); g.clearColor(0, 0, 0, 0); // as three.js believes them to be
  }
  /** On the way from the map he shrinks from the figure that stands on it to a man beside a road. */
  private size(dt: number): void {
    this.big += ((this.trip ? 1 : 0) - this.big) * Math.min(1, dt * 4); const car = this.mode === 'car', k = this.outdoors ? 1 : 1 + (Math.max(1, (this.zoom * (car ? MARK.car : MARK.one)) / (1.5 * this.H)) - 1) * this.big;
    this.real!.u.uWinter.value = this.sat ? 1 - this.big * smooth(50, 330, this.zoom) : 1; if (this.giant === k) return; this.giant = k;
    this.hero?.root.scale.setScalar(car ? k : 1); if (this.mine) this.yura.root.scale.setScalar(car ? 1 : k);
  }
  private giant = 1;
  /** what had to wait for the end of a picture */
  private jump(): void { if (this.jobs.length) { const l = this.jobs.splice(0); this.still(() => { for (const f of l) f(); }); } }
  /** From above one sees far: the lens, the air and the shadows go along. */
  private wide(y: number, fov: number): void {
    const cam = this.cam, near = Math.max(0.1, this.zoom * 0.03), S = this.sun.shadow.camera, half = Math.max(13, Math.min(lite ? 60 : 150, this.zoom * 0.75));
    if (cam.far !== 4e4 || Math.abs(near / cam.near - 1) > 0.08 || Math.abs(fov - cam.fov) > 0.01) { cam.near = near; cam.far = 4e4; cam.fov = fov; cam.updateProjectionMatrix(); }
    (this.scene.fog as FogExp2).density = this.haze / (1 + Math.max(0, y - 6) / 60);
    if (Math.abs(half / this.shade - 1) > 0.12 || (half === 13 && this.shade !== 13)) { this.shade = half; S.left = S.bottom = -half; S.right = S.top = half; S.far = 6.2 * half; S.updateProjectionMatrix(); this.sun.shadow.normalBias = 0.035 * Math.min(6, half / 13); }
  }
  /** One moment at the table: he eats, outside it snows and cars go by. */
  private indoors(dt: number, c: Cond): void {
    this.tag(0, 0, false); const s = this.inn!, L = this.L!, cam = this.cam, fine = !!this.film && this.level(this.slow).film; s.tick(); this.land.sway.value += dt * (0.7 + this.wind.length() * 0.17); this.traffic(dt);
    this.yura.update(dt, cam.position, this.posing); this.pen?.mixer.update(dt); this.breath.tick(dt, null, this.wind, this.wind, c.temp, L.amb, cam);
    const e = 1 - Math.exp(-dt * 6); if (!this.touched) this.toYaw = this.home + Math.sin(this.t * 0.11) * 0.035;
    this.yaw += (this.toYaw - this.yaw) * e; this.pitch += (this.toPitch - this.pitch) * e; this.zoom += (this.toZoom - this.zoom) * e;
    const cp = Math.cos(this.pitch), p = cam.position.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp).multiplyScalar(this.zoom).add(this.target.copy(this.aim)); p.y += Math.sin(this.t * 0.7) * 0.003; s.hold(p);
    cam.lookAt(this.target); cam.updateMatrixWorld(); this.fill.position.copy(p).add(new Vector3(0, 1.2, 0)); this.fill.target.position.copy(this.target); this.sky.tick(this.t); this.fall.tick(dt, this.t, this.W * this.px, this.H * this.px, this.cam.fov);
    s.reflect(this.scene, cam, this.W * this.px, this.H * this.px, fine);
    if (fine) this.film!.render(this.scene, cam, { focus: s.kind === 'bedroom' ? p.distanceTo(PILLOW) : this.zoom + 0.9, blur: 3.2 * Math.min(1, 2.5 / this.zoom), sky: 1 - 0.8 * L.night, glow: 0.3 + 0.2 * L.night, ao: 0.45, t: this.t }); else this.plain(cam);
    this.jump(); if (!this.sound.on) return; let best: Car | null = null; for (const k of this.cars) if (k.on && (!best || Math.abs(k.z) < Math.abs(best.z))) best = k;
    const right = new Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    this.sound.tick(dt, { wind: this.wind.length(), gust: 0.5 + 0.5 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.23 + 1), driving: false, walking: false, inside: true, speed: 0, car: best ? { d: best.root.position.length() * 0.6, side: Math.max(-1, Math.min(1, best.root.position.dot(right) / 12)) } : null });
  }
  /** soft shadows where feet and wheels meet the ground, and the trail behind him */
  private touch(z0: number): void {
    const u = this.land.gm.u, b = u.uBlob.value, car = this.mode === 'car', q = this.pen?.root.position; let i = 0;
    if (!car && !this.outdoors) { b[i++].set(0, 0.02, 0.36, 0.34).multiplyScalar(this.giant); if (q) b[i++].set(q.x, q.z, 0.27, 0.27); }
    for (const k of [this.hero, ...this.cars]) if (k?.root.visible && i < b.length) { const g = k === this.hero ? this.giant : 1; b[i++].set(k.root.position.x, k.root.position.z, 1.02 * g, 2.35 * g); }
    while (i < b.length) b[i++].z = 0;
    u.uT.value = (this.t * Math.min(2.2, 0.4 + this.wind.length() * 0.14)) % 1e4; const d = this.real ? this.real.d : -this.off; u.uTrail.value.set(this.mode === 'walk' ? z0 : -1, d); u.uStand.value.set(d, this.real?.main && this.mode === 'stand' && !this.outdoors ? z0 : 1e6);
  }
  /** Less work step by step when the machine cannot keep up: fewer pixels first, then without the film camera. */
  private level(n: number): { px: number; film: boolean } {
    const d = Math.min(devicePixelRatio, lite ? 1.6 : 2);
    return bare ? { px: 0.5, film: false } : lite ? { px: Math.max(0.75, d * 0.75 ** n), film: false } : { px: [d, Math.max(1, d * 0.7), Math.min(d, 1.25), 0.8][n], film: n < 2 };
  }
  private took: number[] = []; private calmT = 0; private long = 0;
  /** Judges by the middle one of the last pictures: a pause while something loads does not count. */
  private pacer(d: number): void {
    if (d > 500 && ++this.long < 4) { this.calmT = 0; this.took.length = 0; return; } // the page slept; several such pauses in a row: this machine is really that slow
    if (d <= 500) this.long = 0; const l = this.took; l.push(d); if (l.length > 90) l.shift(); this.calmT += d;
    if (this.slow > 2 || this.trip || this.easing || this.calmT < 1500 || (this.long < 4 && (l.length < 12 || l.length % 6))) return;
    const mid = [...l].sort((a, b) => a - b)[l.length >> 1], bad = mid > 55; // a slideshow: do not wait, take two steps at once
    if (!bad && (mid <= 24 || this.calmT < 4000 || l.length < 60)) return;
    const was = this.level(this.slow); let n = this.slow;
    do n++; while (n < 3 && (bad ? this.level(n).film : JSON.stringify(this.level(n)) === JSON.stringify(was)));
    void this.ease(n, was.film && !this.level(n).film);
  }
  /** Goes on with less work. Without the film camera everything is drawn by other programs: they are made while the scene goes on. */
  private easing = false;
  private async ease(n: number, other: boolean): Promise<void> {
    if (this.easing) return; this.easing = true;
    try { if (other) await prepare(this.scene, this.cam, { as: this.into(this.lamp.castShadow, this.sun.castShadow, false), skip: (o) => !o.visible, gap: 20 }); } catch (e) { console.warn(e); }
    this.slow = n; this.calmT = 0; this.took.length = 0; this.long = 0; this.resize(this.W, this.H, this.pads); this.easing = false;
    try { localStorage.setItem('yuraPace', `${this.slow} ${Date.now()}`); } catch { /* private mode */ }
  }
}
