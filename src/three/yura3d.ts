// Yura himself: poses blended by what he is really doing, blinking, looking at you or at a passing car, waving when tapped.
import { AnimationMixer, BufferAttribute, CanvasTexture, Group, LatheGeometry, LoopOnce, LoopRepeat, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SRGBColorSpace, TorusGeometry, Vector2, Vector3, type AnimationAction, type Bone, type BufferGeometry, type Object3D, type SkinnedMesh, type Texture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Ahead } from '../ui/ahead.ts';
import { hitches } from '../core/doing.ts';
import type { Cond, Kind } from './cond.ts';
import { best, lite, meshes, model, plateUv } from './gl.ts';
import { drawSign } from './marker.ts';

export type Pose = 'idle' | 'walk' | 'hitch' | 'phone' | 'wave' | 'cold' | 'cheer' | 'sit' | 'eat' | 'rest' | 'type';
/** poses at the table */
export const SEATED: ReadonlySet<Pose> = new Set<Pose>(['eat', 'rest', 'type']);
const UP = new Vector3(0, 1, 0), SIDE = new Vector3(1, 0, 0);
/** a turn of the head: to the left and up, in the axes of the body */
const turn = (yaw: number, up: number) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(SIDE, -up));
/** what he does, from the data: drives, walks, stops cars, checks the phone, warms up */
export function poseOf(c: Cond): Pose {
  if (c.goal) return 'idle';
  if (c.doing === 'car') return 'sit';
  if (c.doing === 'walk') return 'walk';
  if (c.doing === 'rest') return c.act === 'eating' ? 'eat' : c.act === 'laptop' ? 'type' : 'rest';
  return hitches(c, c.still) ? 'hitch' : c.temp <= -10 ? 'cold' : Math.floor(c.t / 24e4) % 2 ? 'phone' : 'idle';
}

const ease = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** seconds of a clip during which his head follows the food and must not turn to the visitor */
const BUSY: Partial<Record<Pose, [number, number][]>> = { eat: [[0, 9.2], [10.8, 24]], rest: [[0, 11.6], [15.2, 18]], type: [[0, 18.2], [21, 24]] };
/** how far the mouth is open: two bites and the chewing after them; 1 is a normal chew */
const jaw = (p: Pose, t: number): number => {
  if (p !== 'eat') return 0;
  const bite = (a: number) => ease(a, a + 0.5, t) * (1 - ease(a + 0.75, a + 1.1, t)), chews = ease(2.2, 2.8, t) * (1 - ease(6.2, 7, t)) + ease(8.7, 9.3, t) * (1 - ease(12.4, 13.3, t));
  return 2.4 * (bite(0.95) + bite(7.45)) + chews * (0.5 - 0.5 * Math.cos(2 * Math.PI * 1.5 * t)) * (0.75 + 0.25 * Math.sin(t * 1.7));
};

const CARD: Record<string, string> = { Гамбург: 'HAMBURG', Коллінг: 'KOLDING', Копенгаген: 'KØBENHAVN', Стокгольм: 'STOCKHOLM', Рованіємі: 'ROVANIEMI', Нордкап: 'NORDKAPP' };
/** the words on his cardboard: in Sweden the real one says «E4 NORR», north; elsewhere the next checkpoint */
export function cardOf(c: Cond, rows: Ahead[]): [string | null, string] | null {
  const cp = rows.find((x) => x.cp), se = c.lat > 58.2 && c.lat < 66.2 && c.lon > 13 && c.lon < 24.1, road = /^E\s?\d+$/.test(c.road ?? '') ? c.road!.replace(/\s/g, '') : null;
  return cp ? [road ?? (se ? 'E4' : null), se ? 'NORR' : CARD[cp.name] ?? 'NORDKAPP'] : null;
}

export class Yura3D {
  root = new Group();
  ready: Promise<void>;
  loaded = false;
  head: Object3D | null = null;
  phone: Object3D | null = null; card: Object3D | null = null; private pack: Object3D | null = null;
  /** the way is done: he cheers again and again */
  party = false; private partyAt = 0.7;
  /** walking speed the clip was made for, m/s */
  stride = 1.095;
  private mixer: AnimationMixer | null = null;
  private acts = new Map<string, AnimationAction>();
  private now: Pose | null = null; private want: Pose = 'idle'; private once = 0;
  private blink: { m: Mesh; i: number }[] = []; private blinkAt = 2;
  /** he smiles when he waves or cheers, a little on photos, and quietly at the end of the way */
  private smile: { m: Mesh; i: number }[] = []; private joy = 0;
  private jaw = 0; private jawTo = 0;
  private lookQ = new Quaternion(); private lookW = 0; private base = new Quaternion();
  /** where the face points, in the axes of the head bone */
  private fwd = new Vector3(0, 0, 1);
  private face: CanvasTexture | null = null; private cardText = ''; private clean: CanvasImageSource | null = null;
  // at the table
  /** table, chair and what lies on it; his backpack beside him. In the space of the room, he looks along -Z of it */
  table: Group | null = null; pump: Mesh | null = null; bag: Group | null = null;
  private body: Object3D | null = null; private kit: Promise<void> | null = null; private bare: Mesh[] = []; private food: Object3D | null = null; private drink: Object3D | null = null;
  private outfit: { m: Mesh; all: number; bare: number } | null = null;
  /** his laptop, the hands that type on it, and what makes room for it */
  private mac: Group | null = null; private desk: Promise<void> | null = null; private keys: Mesh[] = []; private tray: Object3D | null = null;
  /** where hands and backpack are while he stands with his arms down */
  private rest = new Map<string, Matrix4>();
  private chew: { m: Mesh; i: number }[] = []; private hi = 0; private hiAt = 0; private talks = 0; talking = false;
  constructor() { this.ready = best('yura').then((g) => this.setup(g)); this.ready.catch(() => { one = null; }); } // the next visit to the scene tries again

  private setup(g: GLTF): void {
    const o = (this.body = g.scene);
    this.measure(o); this.root.add(o);
    meshes(o, (m) => {
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
      const i = m.morphTargetDictionary?.blink; if (i != null) this.blink.push({ m, i });
      const s = m.morphTargetDictionary?.smile; if (s != null) this.smile.push({ m, i: s });
    });
    this.head = o.getObjectByName('head') ?? null; this.phone = o.getObjectByName('Phone') ?? null; this.card = o.getObjectByName('CardboardSign') ?? null; this.pack = o.getObjectByName('Backpack') ?? null;
    if (this.head) { this.base.copy(this.head.quaternion); this.fwd.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(new Quaternion())).applyQuaternion(this.head.getWorldQuaternion(new Quaternion()).invert()); }
    this.mixer = new AnimationMixer(o);
    for (const c of g.animations) this.acts.set(c.name, this.mixer.clipAction(c));
    this.mixer.addEventListener('finished', () => { if (this.once) { this.once = 0; this.go(this.want, 0.4); } });
    this.loaded = true;
    this.go(this.want, 0);
    if (this.cardText) this.paint();
  }
  /** Before he moves for the first time: remembers where his hands and his backpack are, and gives him a jaw. */
  private measure(o: Object3D): void {
    o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(), at = (m: Matrix4) => inv.clone().multiply(m);
    for (const n of ['hand_r', 'hand_l']) { const b = o.getObjectByName(n); if (b) this.rest.set(n, at(b.matrixWorld)); }
    meshes(o, (x, mat) => {
      const m = x as SkinnedMesh; if (!m.isSkinnedMesh) return; const own = at(m.skeleton.bones[0].matrixWorld).multiply(m.skeleton.boneInverses[0]).multiply(m.bindMatrix); // from the packed numbers of the file to metres
      if (m.name === 'Backpack') this.rest.set('pack', own);
      if (mat.name === 'Skin' && m.morphTargetDictionary) { // the lower half of the face turns around the ears
        const g = m.geometry, P = g.attributes.position, d = new Float32Array(P.count * 3), v = new Vector3(), w = new Vector3(), back = own.clone().invert(), Y = 1.6285, HY = 1.67, HZ = 0.02, a = 0.05;
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(own); const k = ease(Y + 0.0035, Y - 0.006, v.y) * ease(1.53, 1.585, v.y) * ease(0.025, 0.075, v.z); if (k <= 0) continue;
          w.set(v.x, v.y - a * k * (v.z - HZ), v.z + a * k * (v.y - HY)).applyMatrix4(back).sub(v.applyMatrix4(back)); d.set([w.x, w.y, w.z], i * 3);
        }
        const t = (g.morphAttributes.position ??= []); t.push(new BufferAttribute(d, 3)); g.morphTargetsRelative = true;
        m.morphTargetDictionary.chew = t.length - 1; m.morphTargetInfluences!.push(0); this.chew.push({ m, i: t.length - 1 });
      }
      if (mat.name === 'Outfit') { // the faces of the mittens go to the end of the list, so that they can be left out
        const g = m.geometry, S = g.attributes.skinIndex, W = g.attributes.skinWeight, ix = g.index!, hand = m.skeleton.bones.map((b) => /^(hand|fingers|thumb)_/.test(b.name)), on = new Uint8Array(S.count), keep: number[] = [], last: number[] = [];
        for (let i = 0; i < S.count; i++) { let s = 0; for (let k = 0; k < 4; k++) if (hand[S.getComponent(i, k)]) s += W.getComponent(i, k); on[i] = s > 0.5 ? 1 : 0; }
        for (let i = 0; i < ix.count; i += 3) { const f = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; (f.every((q) => on[q]) ? last : keep).push(...f); }
        const list = S.count > 65535 ? new Uint32Array(ix.count) : new Uint16Array(ix.count); list.set(keep); list.set(last, keep.length); g.setIndex(new BufferAttribute(list, 1)); this.outfit = { m, all: ix.count, bare: keep.length };
      }
    });
  }
  /** Table, food and his bare hands come only when he sits down somewhere. */
  sitDown(): Promise<void> { return (this.kit ??= Promise.all([this.ready, model(lite ? 'rest-lite' : 'rest')]).then(([, g]) => this.lay(g)).catch((e) => { this.kit = null; throw e; })); }
  private lay(g: GLTF): void {
    const o = this.body!, k = g.scene, get = (n: string) => k.getObjectByName(n) as Mesh, t = (this.table = new Group()), bag = (this.bag = new Group());
    k.updateMatrixWorld(true); meshes(k, (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; });
    get('Bun').position.add(new Vector3(0.165, 0.7465, -0.735)); // on its napkin
    for (const n of ['Table', 'Chair', 'Tray', 'Small', 'Bun']) t.add(get(n));
    for (const n of ['r', 'l']) { const m = get(n === 'r' ? 'HandR' : 'HandL'), b = o.getObjectByName('hand_' + n), r = this.rest.get('hand_' + n); if (!m || !b || !r) continue; b.add(m); m.applyMatrix4(r.clone().invert()); m.name = n === 'r' ? 'HandR' : 'HandL'; this.bare.push(m); }
    this.food = get('Food'); this.drink = get('Cup'); this.tray = t.getObjectByName('Tray') ?? null; o.add(this.food, this.drink);
    // while he types the cup stands beside the laptop: movements that do not touch it leave it there
    { const q = g.animations.find((c) => c.name === 'rest')?.tracks.find((x) => x.name === 'Cup.quaternion')?.values; if (q) this.drink.quaternion.set(q[0], q[1], q[2], q[3]); this.drink.position.set(-0.27, 0.804, 0.6); }
    this.ware(t.getObjectByName('Small') as Mesh | undefined);
    this.pump = get('Pump'); this.pump.removeFromParent();
    // the backpack stands on the floor with the cardboard leaning on it
    const pack = this.pack as Mesh | null, own = this.rest.get('pack');
    if (pack && own) { const m = new Mesh(pack.geometry, pack.material); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.applyMatrix4(own); bag.add(m); m.updateMatrix(); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!.clone().applyMatrix4(m.matrix), c = b.getCenter(new Vector3()); m.position.sub(new Vector3(c.x, b.min.y, c.z)); bag.userData.size = b.getSize(new Vector3()); }
    if (this.card) { const s = this.card.clone(true); s.visible = true; s.position.set(0, 0, 0); s.quaternion.identity(); bag.userData.card = s; bag.add(s); }
    t.add(bag); t.rotation.y = Math.PI; t.visible = false; this.root.add(t);
    for (const c of g.animations) this.acts.set(c.name, this.mixer!.clipAction(c));
    if (this.lamp) this.light(this.lamp);
    if (SEATED.has(this.want)) { this.now = null; this.pose(this.want, true); } else this.dress(this.now ?? 'idle');
  }
  /** At home a mug and a plate stand on the table in place of the paper cup and the napkin. */
  private mug: Object3D | null = null; private plate: Object3D | null = null; private small: { g: BufferGeometry; phone: number } | null = null;
  private ware(small?: Mesh): void {
    const clay = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }), glaze = [0.74, 0.69, 0.59], raw = [0.17, 0.115, 0.08], rim = [0.42, 0.29, 0.18], brew = [0.02, 0.008, 0.0035], paint = (g: BufferGeometry, of: (i: number) => number[]) => { const k = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < k.length / 3; i++) k.set(of(i), i * 3); g.setAttribute('color', new BufferAttribute(k, 3)); const m = new Mesh(g, clay); m.castShadow = m.receiveShadow = true; return m; };
    const turn = (rows: [number, number, number[]][]) => paint(new LatheGeometry(rows.map(([x, y]) => new Vector2(x, y)), 36), (i) => rows[i % rows.length][2]);
    const mug = (this.mug = turn([[0, 0, raw], [0.031, 0, raw], [0.0355, 0.003, raw], [0.0388, 0.012, raw], [0.04, 0.024, raw], [0.04, 0.024, glaze], [0.0405, 0.06, glaze], [0.0402, 0.088, glaze], [0.0396, 0.0925, rim], [0.038, 0.094, rim], [0.0366, 0.0925, rim], [0.036, 0.088, glaze], [0.0358, 0.074, glaze], [0.0358, 0.074, brew], [0, 0.074, brew]]));
    mug.add(paint(new TorusGeometry(0.0235, 0.0052, 8, 18, Math.PI).rotateZ(-Math.PI / 2).scale(1, 1.2, 1).translate(0.0385, 0.053, 0), () => glaze)); mug.position.y = 0.062; mug.rotation.set(Math.PI, 2.2, 0); this.drink!.add(mug); // the cup is modelled upside down
    const plate = (this.plate = turn([[0, 0, raw], [0.046, 0, raw], [0.05, 0.0015, raw], [0.05, 0.0015, glaze], [0.083, 0.0125, glaze], [0.0845, 0.0138, rim], [0.0835, 0.015, rim], [0.052, 0.0062, glaze], [0.046, 0.005, glaze], [0, 0.005, glaze]])); plate.position.set(0.165, 0.742, -0.735); this.table!.add(plate);
    if (small?.geometry.index) { const g = small.geometry, P = g.attributes.position, ix = g.index!, a: number[] = [], b: number[] = []; for (let i = 0; i < ix.count; i += 3) (P.getX(ix.getX(i)) < 0 ? a : b).push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); g.setIndex([...a, ...b]); this.small = { g, phone: a.length }; } // his phone and the napkin are one piece
  }
  /** His laptop comes only when he works on it. */
  open(): Promise<void> {
    return (this.desk ??= Promise.all([this.sitDown(), model(lite ? 'laptop-lite' : 'laptop')]).then(([, g]) => {
      const k = g.scene, o = this.body!, skin = this.bare[0]?.material, mac = (this.mac = new Group()), get = (n: string) => k.getObjectByName(n) as Mesh;
      k.updateMatrixWorld(true); meshes(k, (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.layers.mask = this.table!.layers.mask; });
      { const s = get('Screen').material as MeshStandardMaterial; s.envMapIntensity = 0.3; s.emissiveIntensity = 1.5; (get('MacBook').material as MeshStandardMaterial).envMapIntensity = 0.55; } mac.add(get('MacBook'), get('Screen')); o.add(mac);
      for (const n of ['r', 'l']) { const m = get(n === 'r' ? 'TypeR' : 'TypeL'), b = o.getObjectByName('hand_' + n), r = this.rest.get('hand_' + n); if (!m || !b || !r) continue; b.add(m); m.applyMatrix4(r.clone().invert()); if (skin) m.material = skin; this.keys.push(m); }
      for (const c of g.animations) this.acts.set(c.name, this.mixer!.clipAction(c));
      if (this.lamp) this.light(this.lamp);
      if (this.want === 'type' && !this.once) { const first = !this.now || !SEATED.has(this.now); this.pose('type', first); } this.dress(this.now ?? 'idle');
    }).catch((e) => { this.desk = null; throw e; }));
  }
  /** the room he is in: a burger place puts its food on the table; at the door of a restroom only his things wait */
  private where: Kind = 'station'; private meal: Promise<void> | null = null; private fast: Object3D | null = null;
  place(k: Kind): Promise<void> {
    if (k !== this.where) { this.where = k; this.dress(this.now ?? 'idle'); }
    return k !== 'burger' ? Promise.resolve() : (this.meal ??= Promise.all([this.sitDown(), model(lite ? 'fast-lite' : 'fast')]).then(([, g]) => {
      const k = g.scene, wrap = k.getObjectByName('Wrap')!, food = this.food!; meshes(k, (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.layers.mask = this.table!.layers.mask; });
      this.fast = k.getObjectByName('Fast')!; this.table!.add(this.fast); this.hot = [...food.children]; food.add(wrap); this.wrap = wrap;
      if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.meal = null; throw e; }));
  }
  /** a hot dog at the filling station, a wrap in the burger place */
  private hot: Object3D[] = []; private wrap: Object3D | null = null;
  /** What he wears and holds in this pose. */
  private dress(p: Pose): void {
    const sits = SEATED.has(p) && !!this.table;
    if (this.phone) this.phone.visible = p === 'phone';
    if (this.card) this.card.visible = p === 'hitch';
    if (this.pack) this.pack.visible = p !== 'sit' && !sits; // in the car it lies in the boot, at the table it stands on the floor
    if (this.outfit) this.outfit.m.geometry.setDrawRange(0, sits ? this.outfit.bare : this.outfit.all);
    const types = p === 'type' && !!this.mac; for (const m of this.bare) m.visible = sits && !types; for (const m of this.keys) m.visible = types; if (this.mac) this.mac.visible = types;
    const away = sits && this.where === 'wc', home = this.where === 'flat', meal = this.where === 'burger' && !!this.fast; if (this.body) this.body.visible = !away;
    if (this.table) for (const o of this.table.children) if (o !== this.bag) o.visible = !away && (o === this.tray ? !types && !home && (this.where !== 'hotel' || p === 'eat') : o === this.plate ? home : o === this.fast ? meal : o.name === 'Bun' || o.name === 'Small' ? !meal : true);
    for (const o of this.hot) o.visible = !meal; if (this.wrap) this.wrap.visible = meal;
    if (this.drink) for (const o of this.drink.children) o.visible = (o === this.mug) === home; this.small?.g.setDrawRange(0, home ? this.small.phone : Infinity);
    if (this.table) this.table.visible = sits; if (this.food) this.food.visible = p === 'eat' && sits; if (this.drink) this.drink.visible = sits;
  }
  /** Light of a room for him and his table; null: the light of the sky. */
  private lamp: Texture | null = null;
  light(env: Texture | null): void { this.lamp = env; meshes(this.root, (_, mat) => { if ('envMap' in mat) (mat as MeshStandardMaterial).envMap = env; }); }
  /** somebody waves: he looks up, smiles and nods as soon as his mouth is free */
  hello(): void { if (this.hi <= 0) { this.hi = 2.8; this.hiAt = 0; } }
  get seated(): boolean { return !!this.table && this.now != null && SEATED.has(this.now); }
  has(p: Pose): boolean { return this.acts.has(p); }
  /** the pose he keeps until something else happens; at once: he got into a car or out of it, there is nothing to blend */
  pose(p: Pose, once = false): void {
    this.want = p; if (p === 'type' && !this.mac && this.table) this.open().catch(() => {}); p = this.can(p);
    if (once && this.mixer && this.now !== p) { this.mixer.stopAllAction(); this.once = 0; this.now = null; this.go(p, 0); } else if (!this.once && this.now !== p) this.go(p, 0.45);
  }
  /** without the files of the table he stands */
  private can(p: Pose): Pose { return this.acts.has(p) ? p : p === 'type' && this.acts.has('rest') ? 'rest' : 'idle'; }
  /** a gesture, after which the usual pose returns */
  gesture(p: Pose): void { if (this.seated) { this.hello(); return; } if (!this.acts.has(p) || this.once) return; this.once = 1; this.go(p, 0.25, true); }
  /** a moment inside a gesture, for a photo */
  strike(p: Pose, at: number): void { const a = this.acts.get(p); if (!a || !this.mixer) return; this.mixer.stopAllAction(); this.once = 1; this.now = null; this.go(p, 0, true); this.mixer.update(Math.min(at, a.getClip().duration * 0.9)); if (this.head) this.base.copy(this.head.quaternion); }
  private go(p: Pose, fade: number, single = false): void {
    p = this.can(p); const a = this.acts.get(p), b = this.now ? this.acts.get(this.now) : null;
    if (!a) return;
    a.reset().setLoop(single ? LoopOnce : LoopRepeat, single ? 1 : Infinity); a.clampWhenFinished = single; a.enabled = true; a.setEffectiveWeight(1).play();
    if (b && b !== a) { if (fade) b.crossFadeTo(a, fade, false); else b.stop(); }
    this.now = p;
    this.dress(p);
  }
  pace(speed: number): void { const a = this.acts.get('walk'); if (a) a.timeScale = Math.max(0.6, Math.min(1.8, speed / this.stride)); }

  /** what is written on his cardboard: the road he waits at and where he wants to go */
  sign(road: string | null, text: string): void { const k = (road ?? '') + '|' + text; if (k !== this.cardText) { this.cardText = k; if (this.loaded) this.paint(); } }
  private paint(): void {
    if (!this.card) return;
    const [road, text] = this.cardText.split('|');
    meshes(this.card, (m) => {
      const mat = m.material as MeshStandardMaterial; if (mat.name !== 'SignFace') return;
      plateUv(m); this.clean ??= (mat.map?.image as CanvasImageSource | undefined) ?? null;
      this.face?.dispose(); const t = (this.face = new CanvasTexture(drawSign(road || null, text, this.clean))); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
      mat.map = t; mat.color.set('#ffffff'); mat.roughness = 0.95; mat.needsUpdate = true;
    });
  }

  /** look: what his eyes follow; at once: for a photo, without the time a head needs to turn */
  update(dt: number, look: Vector3 | null, once = false): void {
    if (!this.mixer) return;
    if (this.party && !this.once && (this.partyAt -= dt) < 0) { this.gesture(Math.random() < 0.7 ? 'cheer' : 'wave'); this.partyAt = 3 + Math.random() * 4; }
    // the mixer writes a bone only when its value changes, so undo our own head turn before it runs
    if (this.head) this.head.quaternion.copy(this.base);
    this.mixer.update(dt);
    if (this.head) this.base.copy(this.head.quaternion);
    this.blinkAt -= dt;
    const b = this.blinkAt < 0 ? Math.max(0, 1 - Math.abs(this.blinkAt + 0.07) / 0.07) : 0;
    for (const x of this.blink) x.m.morphTargetInfluences![x.i] = b;
    // at the table: chewing, and a look at the visitor when the food leaves him time for it
    const sits = this.seated, at = sits ? this.acts.get(this.now!)!.time : 0, busy = sits && BUSY[this.now!]!.some(([a, b]) => at >= a && at < b), eats = sits ? jaw(this.now!, at) : 0;
    const hails = this.hi > 0 && sits && this.now === 'type' || this.hi > 0 && sits && !(this.now === 'eat' ? (at > 0.4 && at < 2.6) || (at > 7 && at < 9) || (at > 13.2 && at < 17) : at > 6.2 && at < 10.4); if (hails) { this.hi -= dt; this.hiAt += dt; } else if (!sits) this.hi = 0;
    if (sits && this.talking && !eats) { this.talks += dt; const s = this.talks; this.jawTo = Math.max(0, Math.sin(s * 11) * 0.5 + Math.sin(s * 17.3) * 0.5) * (Math.sin(s * 0.9) + Math.sin(s * 0.37 + 1) > -0.2 ? 0.8 : 0); } else this.jawTo = eats;
    this.jaw += (this.jawTo - this.jaw) * Math.min(1, dt * 18); for (const x of this.chew) x.m.morphTargetInfluences![x.i] = this.jaw;
    const glad = this.now === 'cheer' ? 1 : this.now === 'wave' ? 0.85 : hails ? 0.9 : this.party ? 0.6 : once ? 0.4 : 0; this.joy += (glad - this.joy) * (once ? 1 : Math.min(1, dt * 4));
    for (const x of this.smile) x.m.morphTargetInfluences![x.i] = this.joy;
    if (this.blinkAt < -0.15) this.blinkAt = 1.8 + Math.random() * 3.6;
    // turn the head on top of the clip, never further than a neck can
    const h = this.head;
    if (!h) return;
    const w = !look || this.now === 'phone' ? 0 : sits ? (hails ? 0.86 : busy ? 0 : 0.6) : 0.62; this.lookW += (w - this.lookW) * (once ? 1 : Math.min(1, dt * 3.2));
    if (this.lookW < 0.01) return;
    this.root.updateWorldMatrix(true, true);
    const p = new Vector3().setFromMatrixPosition(h.matrixWorld), local = this.root.worldToLocal((look ?? p.clone().add(new Vector3(0, 0, 1).applyQuaternion(this.root.quaternion))).clone()).sub(this.root.worldToLocal(p.clone()));
    const yaw = Math.max(-0.95, Math.min(0.95, Math.atan2(local.x, local.z))), pitch = Math.max(-0.35, Math.min(0.4, Math.atan2(local.y, Math.hypot(local.x, local.z))));
    let goal = turn(yaw * this.lookW, pitch * this.lookW);
    if (once || hails) { // straight into the camera, whatever the clip does with his head at this moment; for a greeting two nods
      const nod = hails ? 0.17 * Math.sin(Math.min(1, Math.max(0, (this.hiAt - 0.75) / 1.15)) * Math.PI * 2) ** 2 : 0;
      const f = this.gaze(new Vector3()).applyQuaternion(this.root.getWorldQuaternion(new Quaternion()).invert());
      goal = turn(yaw * 0.92, pitch * 0.92 - nod).multiply(turn(Math.atan2(f.x, f.z), Math.atan2(f.y, Math.hypot(f.x, f.z))).invert());
    }
    this.lookQ.slerp(goal, once ? 1 : Math.min(1, dt * 5));
    // the turn is given in the axes of the body, the bone lives in the axes of its parent
    const rp = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(h.parent!.matrixWorld)), rr = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(this.root.matrixWorld)), inv = rp.clone().invert().multiply(rr);
    (h as Bone).quaternion.premultiply(inv.clone().multiply(this.lookQ).multiply(inv.clone().invert()));
  }
  mouth(out: Vector3): Vector3 | null {
    if (!this.head) return null;
    this.head.getWorldPosition(out); return out.addScaledVector(this.gaze(new Vector3()), 0.13).add(new Vector3(0, 0.045, 0));
  }
  /** the direction his face points to, in the world */
  gaze(out: Vector3): Vector3 { return this.head ? out.copy(this.fwd).applyQuaternion(this.head.getWorldQuaternion(new Quaternion())) : out.set(0, 0, 1); }
}

let one: Yura3D | null = null;
/** The map and the scene show the same Yura, one at a time. */
export const theYura = (): Yura3D => (one ??= new Yura3D());
