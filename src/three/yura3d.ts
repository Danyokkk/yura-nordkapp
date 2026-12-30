// Yura himself: poses blended by what he is really doing, blinking, looking at you or at a passing car, waving when tapped, asleep in his bed.
import { AnimationMixer, BufferAttribute, CanvasTexture, Color, Group, LatheGeometry, LessDepth, LoopOnce, LoopRepeat, Matrix4, Mesh, MeshStandardMaterial, Quaternion, ShaderMaterial, Skeleton, Sphere, TorusGeometry, Vector2, Vector3, type AnimationAction, type Bone, type BufferGeometry, type Material, type Object3D, type SkinnedMesh, type Texture } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { untouched } from '../core/device.ts';
import { hitches } from '../core/doing.ts';
import type { Cond, Kind } from './cond.ts';
import { calm } from '../ui/dom.ts';
import { lives } from './files.ts';
import { DEC, best, lite, meshes, model, pic } from './gl.ts';

export type Pose = 'idle' | 'walk' | 'hitch' | 'phone' | 'wave' | 'cold' | 'cheer' | 'sit' | 'eat' | 'rest' | 'type' | 'sleep';
/** poses at the table */
export const SEATED: ReadonlySet<Pose> = new Set<Pose>(['eat', 'rest', 'type']);
/** poses that need a room around them */
export const housed = (p: Pose): boolean => p === 'sleep' || SEATED.has(p);
const UP = new Vector3(0, 1, 0), SIDE = new Vector3(1, 0, 0);
/** a turn of the head: to the left and up, in the axes of the body */
const turn = (yaw: number, up: number) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(SIDE, -up));
/** what he does, from the data: drives, walks, stops cars, checks the phone, warms up */
export function poseOf(c: Cond): Pose {
  if (c.goal) return 'idle';
  if (c.doing === 'car') return 'sit';
  if (c.doing === 'walk') return 'walk';
  if (c.doing === 'rest') return c.act === 'sleeping' ? 'sleep' : c.act === 'eating' ? 'eat' : c.act === 'laptop' ? 'type' : 'rest';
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

/** How he lies: on his back, the head sunk into the pillow and turned to the lamp. The same numbers as in Blender (blender/station/lying.py), where the quilt has fallen over him. */
const LIE = { at: new Vector3(-0.27, 0.624, 0.735), neck: 0.5236, nod: -0.1571, turn: 0.4189 };
/** where the lamp beside his bed stands, in the space of the room */
export const BULB = new Vector3(-1.235, 1.19, 1.165);
/** The bed and the quilt: light that was baked in Blender. Over chest and belly the quilt rises with every breath, and its slopes turn towards the lamp and away from it. */
const BED_V = /* glsl */ `varying vec2 vU; varying float vK; uniform float uBreath; uniform mat4 uIn; void main() { vU = uv; vK = 1.; vec3 q = position;
#ifdef QUILT
  vec3 p = (uIn * vec4(position, 1.)).xyz; vec2 d = (p.xz - vec2(.27, .40)) / .25; float w = uBreath * exp(-dot(d, d)) * clamp((p.y - .56) / .16, 0., 1.);
  q.y += w / uIn[1][1]; vK = 1. + w * 17. * dot(d, normalize(vec3(BULB) - p).xz);
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }`.replace('BULB', BULB.toArray().map((x) => x.toFixed(3)).join());
const BED_F = /* glsl */ `varying vec2 vU; varying float vK; uniform sampler2D tBed, tDay; uniform vec3 uSky; uniform float uLamp; ${DEC}
void main() { gl_FragColor = vec4((dim(tBed, vU) * uLamp + dec(tDay, vU, 4.) * uSky) * vK, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`;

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
  private fwd = new Vector3(0, 0, 1); private crown = new Vector3(0, 1, 0);
  // in bed
  /** the bed with the quilt over him, the small table and the lamp; in the space of the room like his table */
  bed: Group | null = null; private night: Promise<void> | null = null; private noon: Promise<void> | null = null; private air = 0; private roll = 0; private rollTo = 0; private rollAt = 40; private neck: Object3D | null = null;
  /** how high the quilt rises, metres: a little more on the map, where he is small */
  heave = 0.018;
  /** head and neck as they are when he stands upright, and the way from the axes of the body to theirs */
  private still: { o: Object3D; q: Quaternion; into: Quaternion }[] = [];
  private lit = { tBed: { value: null as Texture | null }, tDay: { value: null as Texture | null }, uSky: { value: new Color(0) }, uLamp: { value: 1.62 }, uBreath: { value: 0 } };
  // at the table
  /** table, chair and what lies on it; his backpack beside him. In the space of the room, he looks along -Z of it */
  table: Group | null = null; pump: Mesh | null = null; bag: Group | null = null;
  private room = new Group();
  private body: Object3D | null = null; private rig: Object3D | null = null; private skin: SkinnedMesh | null = null; private kit: Promise<void> | null = null; private bare: Mesh[] = []; private food: Object3D | null = null; private drink: Object3D | null = null;
  private outfit: { m: Mesh; all: number; bare: number; open: number } | null = null;
  /** his laptop, the hands that type on it, and what makes room for it */
  private mac: Group | null = null; private desk: Promise<void> | null = null; private keys: Mesh[] = []; private tray: Object3D | null = null;
  /** where hands and backpack are while he stands with his arms down */
  private rest = new Map<string, Matrix4>();
  private chew: { m: Mesh; i: number }[] = []; private hi = 0; private hiAt = 0; private talks = 0; talking = false;
  constructor() { this.ready = best('yura').then(async (g) => { await untouched(); this.setup(g); }); this.ready.catch(() => { one = null; }); } // the next visit to the scene tries again

  private setup(g: GLTF): void {
    const o = (this.body = g.scene);
    this.measure(o); this.room.rotation.y = Math.PI; this.room.visible = false; this.root.add(o, this.room); this.take(o);
    meshes(o, (m, mat) => {
      if (mat.name === 'Skin') { this.skin = m as SkinnedMesh; this.rig = m.parent; }
      const i = m.morphTargetDictionary?.blink; if (i != null) this.blink.push({ m, i });
      const s = m.morphTargetDictionary?.smile; if (s != null) this.smile.push({ m, i: s });
    });
    this.head = o.getObjectByName('head') ?? null;
    if (this.head) { this.base.copy(this.head.quaternion); const q = this.head.getWorldQuaternion(new Quaternion()).invert().multiply(this.root.getWorldQuaternion(new Quaternion())); this.fwd.set(0, 0, 1).applyQuaternion(q); this.crown.set(0, 1, 0).applyQuaternion(q); }
    this.neck = o.getObjectByName('neck_01') ?? null; o.updateMatrixWorld(true); { const own = o.getWorldQuaternion(new Quaternion()); for (const b of [this.neck, this.head]) if (b) this.still.push({ o: b, q: b.quaternion.clone(), into: b.parent!.getWorldQuaternion(new Quaternion()).invert().multiply(own) }); }
    this.mixer = new AnimationMixer(o);
    for (const c of g.animations) this.acts.set(c.name, this.mixer.clipAction(c));
    this.mixer.addEventListener('finished', () => { if (this.once) { this.once = 0; this.go(this.want, 0.4); } });
    this.loaded = true;
    this.go(this.want, 0);
  }
  /** Things from another file: they throw shadows, and what a window pane mirrors is seen in one more layer. */
  private take(o: Object3D): void {
    meshes(o, (m) => { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (this.layer) m.layers.enable(this.layer); if ((m as SkinnedMesh).isSkinnedMesh) (m as SkinnedMesh).boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.3); }); // otherwise three.js moves every point of him by hand to learn how large he is
  }
  private layer = 0;
  mirrored(layer: number): void { this.layer = layer; this.root.traverse((o) => o.layers.enable(layer)); }
  /** Clothes come in files of their own and hang on his bones. */
  private wear(m: SkinnedMesh): void { this.tie(m, this.body!); this.take(m); this.rig!.add(m); }
  private tie(m: SkinnedMesh, to: Object3D): void { m.bind(new Skeleton(m.skeleton.bones.map((b) => to.getObjectByName(b.name) as Bone), m.skeleton.boneInverses), new Matrix4()); }
  /** What hangs on a hand in its own file goes into the same hand here. */
  private hold(o: Object3D): Object3D { const hand = this.body!.getObjectByName(o.parent!.name)!; this.take(o); hand.add(o); return o; }
  /** Jacket, hat, gloves, boots, the hair under the hat and the phone in his hand. Whoever visits him in his flat does not load them. */
  private winter: SkinnedMesh[] = []; private warm: Promise<void> | null = null;
  private coat(): Promise<void> {
    return (this.warm ??= Promise.all([this.ready, best('winter')]).then(([, g]) => {
      const all: SkinnedMesh[] = []; meshes(g.scene, (m) => { if ((m as SkinnedMesh).isSkinnedMesh) all.push(m as SkinnedMesh); });
      for (const m of all) { const mine = m.clone(); this.wear(mine); this.winter.push(mine); if ((m.material as Material).name === 'Outfit') this.sorted(mine); } // those in the file keep their own bones, see driver()
      const p = g.scene.getObjectByName('Phone'); if (p) this.phone = this.hold(p);
      if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.warm = null; throw e; }));
  }
  /** His backpack and the cardboard on which he has written where he wants to go. */
  private load: Promise<void> | null = null;
  private gear(): Promise<void> {
    return (this.load ??= Promise.all([this.ready, best('pack')]).then(([, g]) => {
      const m = g.scene.getObjectByName('Backpack') as SkinnedMesh, card = g.scene.getObjectByName('CardboardSign')!, bag = (this.bag = new Group()); g.scene.updateMatrixWorld(true);
      { // on the floor it stands as it hangs on a man who stands straight, and the cardboard leans on it
        const f = new Mesh(m.geometry, m.material), s = card.clone(true); f.applyMatrix4(m.skeleton.bones[0].matrixWorld.clone().multiply(m.skeleton.boneInverses[0]).multiply(m.bindMatrix)); f.updateMatrix(); f.geometry.computeBoundingBox();
        const b = f.geometry.boundingBox!.clone().applyMatrix4(f.matrix), c = b.getCenter(new Vector3()); f.position.sub(new Vector3(c.x, b.min.y, c.z)); s.position.set(0, 0, 0); s.quaternion.identity(); bag.userData.card = s; bag.add(f, s); bag.visible = false; this.take(bag); this.room.add(bag); // whoever shows it has it prepared first
      }
      this.wear(m); this.pack = m; this.card = this.hold(card);
      if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.load = null; throw e; }));
  }
  /** A man in a winter jacket who sits, all in one dark cloth: for the wheel of a car. Whoever gives him a lift stays anonymous. */
  async driver(cloth: Material): Promise<Object3D> {
    await this.coat(); const o = (await best('winter')).scene, h = this.skin!.clone(), mix = new AnimationMixer(o), drop: Object3D[] = []; this.tie(h, o); o.add(h);
    meshes(o, (m, mat) => { if (!/^(Outfit|Skin|Hair)$/.test(mat.name)) drop.push(m); m.material = cloth; m.frustumCulled = false; }); for (const x of drop) x.removeFromParent();
    mix.clipAction(this.acts.get('sit')!.getClip()).play(); mix.update(1.3); return o;
  }
  /** Before he moves for the first time: remembers where his hands are, and gives him a jaw. */
  private measure(o: Object3D): void {
    o.updateMatrixWorld(true); const inv = o.matrixWorld.clone().invert(), at = (m: Matrix4) => inv.clone().multiply(m);
    for (const n of ['hand_r', 'hand_l']) { const b = o.getObjectByName(n); if (b) this.rest.set(n, at(b.matrixWorld)); }
    meshes(o, (x, mat) => {
      const m = x as SkinnedMesh; if (!m.isSkinnedMesh) return; const own = at(m.skeleton.bones[0].matrixWorld).multiply(m.skeleton.boneInverses[0]).multiply(m.bindMatrix); // from the packed numbers of the file to metres
      if (mat.name === 'Skin' && m.morphTargetDictionary) { // the lower half of the face turns around the ears
        const g = m.geometry, P = g.attributes.position, d = new Float32Array(P.count * 3), v = new Vector3(), w = new Vector3(), back = own.clone().invert(), Y = 1.6285, HY = 1.67, HZ = 0.02, a = 0.05;
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(own); const k = ease(Y + 0.0035, Y - 0.006, v.y) * ease(1.53, 1.585, v.y) * ease(0.025, 0.075, v.z); if (k <= 0) continue;
          w.set(v.x, v.y - a * k * (v.z - HZ), v.z + a * k * (v.y - HY)).applyMatrix4(back).sub(v.applyMatrix4(back)); d.set([w.x, w.y, w.z], i * 3);
        }
        const t = (g.morphAttributes.position ??= []); t.push(new BufferAttribute(d, 3)); g.morphTargetsRelative = true;
        m.morphTargetDictionary.chew = t.length - 1; m.morphTargetInfluences!.push(0); this.chew.push({ m, i: t.length - 1 });
      }
    });
  }
  /** The faces of the hat and then those of the mittens go to the end of the list, so that he can take them off. */
  private sorted(m: SkinnedMesh): void {
    const g = m.geometry, S = g.attributes.skinIndex, W = g.attributes.skinWeight, ix = g.index!, of = m.skeleton.bones.map((b) => (/^(hand|fingers|thumb)_/.test(b.name) ? 2 : /^(head|flap|cord)/.test(b.name) ? 1 : 0)), on = new Uint8Array(S.count), rows: number[][] = [[], [], []];
    for (let i = 0; i < S.count; i++) { const s = [0, 0, 0]; for (let k = 0; k < 4; k++) s[of[S.getComponent(i, k)]] += W.getComponent(i, k); on[i] = s[2] > 0.5 ? 2 : s[1] > 0.5 ? 1 : 0; }
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2); rows[on[a] === on[b] && on[b] === on[c] ? on[a] : 0].push(a, b, c); }
    const list = S.count > 65535 ? new Uint32Array(ix.count) : new Uint16Array(ix.count), open = rows[0].length, bare = open + rows[1].length; list.set(rows[0]); list.set(rows[1], open); list.set(rows[2], bare); g.setIndex(new BufferAttribute(list, 1)); this.outfit = { m, all: ix.count, bare, open };
  }
  /** Table, food and his bare hands come only when he sits down somewhere. */
  sitDown(): Promise<void> { return (this.kit ??= Promise.all([this.ready, best('rest')]).then(([, g]) => this.lay(g)).catch((e) => { this.kit = null; throw e; })); }
  private lay(g: GLTF): void {
    const o = this.body!, k = g.scene, get = (n: string) => k.getObjectByName(n) as Mesh, t = (this.table = new Group());
    k.updateMatrixWorld(true); this.take(k);
    get('Bun').position.add(new Vector3(0.165, 0.7465, -0.735)); // on its napkin
    for (const n of ['Table', 'Chair', 'Tray', 'Small', 'Bun']) t.add(get(n));
    for (const n of ['r', 'l']) { const m = get(n === 'r' ? 'HandR' : 'HandL'), b = o.getObjectByName('hand_' + n), r = this.rest.get('hand_' + n); if (!m || !b || !r) continue; b.add(m); m.applyMatrix4(r.clone().invert()); m.name = n === 'r' ? 'HandR' : 'HandL'; this.bare.push(m); }
    this.food = get('Food'); this.drink = get('Cup'); this.tray = t.getObjectByName('Tray') ?? null; o.add(this.food, this.drink);
    // while he types the cup stands beside the laptop: movements that do not touch it leave it there
    { const q = g.animations.find((c) => c.name === 'rest')?.tracks.find((x) => x.name === 'Cup.quaternion')?.values; if (q) this.drink.quaternion.set(q[0], q[1], q[2], q[3]); this.drink.position.set(-0.27, 0.804, 0.6); }
    this.ware(t.getObjectByName('Small') as Mesh | undefined);
    this.pump = get('Pump'); this.pump.removeFromParent();
    this.palms[0] = (this.bare[0]?.material as MeshStandardMaterial | undefined)?.map ?? null; this.room.add(t);
    for (const c of g.animations) this.acts.set(c.name, this.mixer!.clipAction(c));
    if (this.lamp) this.light(this.lamp);
    if (SEATED.has(this.want)) { this.now = null; this.pose(this.want, true); } else this.dress(this.now ?? 'idle');
  }
  /** At home a mug and a plate stand on the table in place of the paper cup and the napkin. */
  private mug: Object3D | null = null; private plate: Object3D | null = null; private small: { g: BufferGeometry; phone: number } | null = null;
  private ware(small?: Mesh): void {
    const clay = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32 }), glaze = [0.74, 0.69, 0.59], raw = [0.17, 0.115, 0.08], rim = [0.42, 0.29, 0.18], brew = [0.02, 0.008, 0.0035], paint = (g: BufferGeometry, of: (i: number) => number[]) => { const k = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < k.length / 3; i++) k.set(of(i), i * 3); g.setAttribute('color', new BufferAttribute(k, 3)); const m = new Mesh(g, clay); this.take(m); return m; };
    const turn = (rows: [number, number, number[]][]) => paint(new LatheGeometry(rows.map(([x, y]) => new Vector2(x, y)), 36), (i) => rows[i % rows.length][2]);
    const mug = (this.mug = turn([[0, 0, raw], [0.031, 0, raw], [0.0355, 0.003, raw], [0.0388, 0.012, raw], [0.04, 0.024, raw], [0.04, 0.024, glaze], [0.0405, 0.06, glaze], [0.0402, 0.088, glaze], [0.0396, 0.0925, rim], [0.038, 0.094, rim], [0.0366, 0.0925, rim], [0.036, 0.088, glaze], [0.0358, 0.074, glaze], [0.0358, 0.074, brew], [0, 0.074, brew]]));
    mug.add(paint(new TorusGeometry(0.0235, 0.0052, 8, 18, Math.PI).rotateZ(-Math.PI / 2).scale(1, 1.2, 1).translate(0.0385, 0.053, 0), () => glaze)); mug.position.y = 0.062; mug.rotation.set(Math.PI, 2.2, 0); this.drink!.add(mug); // the cup is modelled upside down
    const plate = (this.plate = turn([[0, 0, raw], [0.046, 0, raw], [0.05, 0.0015, raw], [0.05, 0.0015, glaze], [0.083, 0.0125, glaze], [0.0845, 0.0138, rim], [0.0835, 0.015, rim], [0.052, 0.0062, glaze], [0.046, 0.005, glaze], [0, 0.005, glaze]])); plate.position.set(0.165, 0.742, -0.735); this.table!.add(plate);
    if (small?.geometry.index) { const g = small.geometry, P = g.attributes.position, ix = g.index!, a: number[] = [], b: number[] = []; for (let i = 0; i < ix.count; i += 3) (P.getX(ix.getX(i)) < 0 ? a : b).push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); g.setIndex([...a, ...b]); this.small = { g, phone: a.length }; } // his phone and the napkin are one piece
  }
  /** His laptop comes only when he works on it. */
  open(): Promise<void> {
    return (this.desk ??= Promise.all([this.sitDown(), best('laptop')]).then(([, g]) => {
      const k = g.scene, o = this.body!, skin = this.bare[0]?.material, mac = (this.mac = new Group()), get = (n: string) => k.getObjectByName(n) as Mesh;
      k.updateMatrixWorld(true); this.take(k);
      { const s = get('Screen').material as MeshStandardMaterial; s.envMapIntensity = 0.3; s.emissiveIntensity = 1.5; (get('MacBook').material as MeshStandardMaterial).envMapIntensity = 0.55; } mac.add(get('MacBook'), get('Screen')); o.add(mac);
      for (const n of ['r', 'l']) { const m = get(n === 'r' ? 'TypeR' : 'TypeL'), b = o.getObjectByName('hand_' + n), r = this.rest.get('hand_' + n); if (!m || !b || !r) continue; b.add(m); m.applyMatrix4(r.clone().invert()); if (skin) m.material = skin; this.keys.push(m); }
      for (const c of g.animations) this.acts.set(c.name, this.mixer!.clipAction(c));
      if (this.lamp) this.light(this.lamp);
      if (this.want === 'type' && !this.once) { const first = !this.now || !SEATED.has(this.now); this.pose('type', first); } this.dress(this.now ?? 'idle');
    }).catch((e) => { this.desk = null; throw e; }));
  }
  /** The stump of a hand: its faces behind the wrist go to the end of the list. The mitten sleeves of the jacket need them, the cuffs of the hoodie do not. */
  private stumps: { g: BufferGeometry; all: number; bare: number }[] = [];
  private stump(m: Mesh): void {
    const g = m.geometry, ix = g.index, P = g.attributes.position; if (!ix || this.stumps.some((q) => q.g === g)) return; m.updateMatrix(); // the space of the hand bone: the wrist is its origin
    const v = new Vector3(), c = new Vector3(), at: Vector3[] = []; for (let i = 0; i < P.count; i++) { at.push(v.fromBufferAttribute(P, i).applyMatrix4(m.matrix).clone()); c.add(v); } c.normalize();
    const keep: number[] = [], last: number[] = []; for (let i = 0; i < ix.count; i += 3) { const f = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; (Math.min(...f.map((q) => at[q].dot(c))) < -0.024 ? last : keep).push(...f); }
    g.setIndex([...keep, ...last]); this.stumps.push({ g, all: ix.count, bare: keep.length });
  }
  /** What he wears where he lives for a while, in a flat or a hotel room: hoodie, joggers, slippers and bare hands. It hangs on the same bones as his winter things. */
  private indoor: SkinnedMesh[] = []; private palms: [Texture | null, Texture | null] = [null, null]; private wardrobe: Promise<void> | null = null;
  private change(): Promise<void> {
    return (this.wardrobe ??= Promise.all([this.comb(), best('home')]).then(([, g]) => {
      const parts: SkinnedMesh[] = []; meshes(g.scene, (m, mat) => { if ((m as SkinnedMesh).isSkinnedMesh) parts.push(m as SkinnedMesh); else if (mat.name === 'HomeHand') this.palms[1] = (mat as MeshStandardMaterial).map; });
      for (const m of parts) this.wear(m); this.indoor = parts; if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.wardrobe = null; throw e; }));
  }
  /** His own hair, with ears, nape and neck: under a roof the hat comes off. */
  private hair: SkinnedMesh[] = []; private combed: Promise<void> | null = null;
  private comb(): Promise<void> {
    return (this.combed ??= Promise.all([this.ready, best('hair')]).then(([, g]) => {
      const parts: SkinnedMesh[] = []; let hair = null as SkinnedMesh | null; meshes(g.scene, (m) => { if ((m as SkinnedMesh).isSkinnedMesh) parts.push(m as SkinnedMesh); });
      for (const m of parts) {
        const mat = m.material as MeshStandardMaterial; this.wear(m);
        if (mat.name === 'Skin') m.material = this.skin!.material; // ears, nape and neck belong to his head
        if (mat.name === 'HomeHair') { mat.alphaToCoverage = true; mat.onBeforeCompile = (x) => { x.fragmentShader = x.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = .22;'); }; hair = m; } // hair does not shine at its edges like a pane
      }
      if (hair) { // the tips of the strands fade out: drawn a second time, only where the solid hair left something free
        const tips = hair.clone(), mat = (tips.material = (hair.material as MeshStandardMaterial).clone()); mat.onBeforeCompile = (hair.material as Material).onBeforeCompile; mat.alphaToCoverage = false; mat.transparent = true; mat.depthWrite = false; mat.depthFunc = LessDepth; mat.alphaTest = 0.03; mat.forceSinglePass = true;
        tips.castShadow = false; tips.renderOrder = 2; this.rig!.add(tips); parts.push(tips);
      }
      this.hair = parts; if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.combed = null; throw e; }));
  }
  /** the room he is in: a burger place puts its food on the table; at the door of a restroom only his things wait */
  private where: Kind = 'station'; private meal: Promise<void> | null = null; private fast: Object3D | null = null;
  /** He is in this room now. What he needs there has been loaded, see need(). */
  place(k: Kind): void { if (k === this.where) return; this.where = k; if (this.want === 'sleep' || this.now === 'sleep') this.pose(this.want, true); this.dress(this.now ?? 'idle'); }
  private order(): Promise<void> {
    return (this.meal ??= Promise.all([this.sitDown(), best('fast')]).then(([, g]) => {
      const k = g.scene, wrap = k.getObjectByName('Wrap')!, food = this.food!; this.take(k);
      this.fast = k.getObjectByName('Fast')!; this.table!.add(this.fast); this.hot = [...food.children]; food.add(wrap); this.wrap = wrap;
      if (this.lamp) this.light(this.lamp); this.dress(this.now ?? 'idle');
    }).catch((e) => { this.meal = null; throw e; }));
  }
  /** one of the things for this place could not be loaded: he makes do with what there is */
  private makeshift = false;
  /** Loads all he wears and uses there, side by side; nothing of it is shown yet. k: the room, null: outdoors. Without his bed there is nothing to show of a sleeper: that fails. */
  need(k: Kind | null, p: Pose = 'idle'): Promise<void> {
    this.makeshift = false; const soft = (x: Promise<void>): Promise<void> => x.catch((e) => { console.warn(e); }), else_ = (x: Promise<void>, f: () => Promise<void>): Promise<void> => x.catch((e) => { console.warn(e); this.makeshift = true; return f(); });
    const table = (): Promise<void> => (p === 'type' ? this.open().catch(() => this.sitDown()) : this.sitDown()), home = (): Promise<void> => else_(this.change(), () => this.coat()), hat = (): Promise<void> => else_(this.comb(), async () => {});
    const all = !k ? [this.coat(), p === 'sit' ? null : soft(this.gear())] : k === 'bedroom' ? [this.lieDown()] : k === 'wc' ? [this.sitDown(), this.gear()] : lives(k) ? [table(), home()] : [table(), this.coat(), hat(), k === 'burger' ? soft(this.order()) : null];
    return Promise.all(all).then(() => {});
  }
  /** Is all of that here? */
  fit(k: Kind | null): boolean {
    const winter = this.winter.length > 0, home = this.indoor.length > 0 || (this.makeshift && winter);
    return !k ? winter : k === 'bedroom' ? !!this.bed : !!this.table && (k === 'wc' ? !!this.bag : lives(k) ? home : winter && (this.hair.length > 0 || this.makeshift));
  }
  /** his backpack for the floor beside the table, when there is time for it */
  unpack(): Promise<void> { return this.gear(); }
  /** His bed comes only when he sleeps. */
  private lieDown(): Promise<void> {
    return (this.night ??= Promise.all([this.comb(), model('bed'), pic('bed' + (lite ? '-s' : ''))]).then(([, g, t]) => {
      const bed = (this.bed = new Group()), none = new CanvasTexture(Object.assign(document.createElement('canvas'), { width: 1, height: 1 })); this.lit.tBed.value = t; this.lit.tDay.value ??= none; g.scene.updateMatrixWorld(true);
      for (const n of ['Bed', 'Quilt']) {
        const m = g.scene.getObjectByName(n) as Mesh; bed.attach(m); m.updateMatrix(); this.take(m); m.receiveShadow = false;
        m.material = new ShaderMaterial({ vertexShader: BED_V, fragmentShader: BED_F, uniforms: { ...this.lit, uIn: { value: m.matrix } }, defines: n === 'Quilt' ? { QUILT: '' } : {} });
      }
      bed.rotation.y = Math.PI; bed.visible = false; this.root.add(bed); if (this.sunny) this.dawn(this.lit.uLamp.value, this.lit.uSky.value, 1);
    }).catch((e) => { this.night = null; throw e; }));
  }
  /** How bright his lamp burns and what comes through the window; day: 0 night .. 1 day. The picture of the daylight is loaded when there is some. */
  private sunny = false;
  dawn(lamp: number, sky: Color, day: number): void {
    this.lit.uLamp.value = lamp; if (sky !== this.lit.uSky.value) this.lit.uSky.value.copy(sky); this.sunny = day > 0;
    if (this.sunny && this.bed) this.noon ??= pic('bed-day').then((t) => { this.lit.tDay.value = t; }).catch(() => { this.noon = null; });
  }
  get asleep(): boolean { return this.now === 'sleep'; }
  /** Lies down, or gets up again: whatever moved him before stops, there is nothing to blend. */
  private lie(down: boolean): void {
    const o = this.body!; this.mixer!.stopAllAction(); this.once = 0; for (const s of this.still) s.o.quaternion.copy(s.q);
    if (down) { o.position.copy(LIE.at); o.rotation.set(-Math.PI / 2, 0, 0); this.now = 'sleep'; this.dress('sleep'); this.doze(0); } else { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); this.lit.uBreath.value = 0; this.now = null; }
  }
  /** Asleep: his eyes are shut, he breathes in for almost two seconds and out for a little longer; every minute his head finds another place on the pillow. */
  private doze(dt: number): void {
    this.air += dt / 4.7; const k = this.air % 1, b = calm.matches ? 0.5 : ease(0, 0.4, k) * (1 - ease(0.42, 0.93, k)); this.lit.uBreath.value = this.heave * b;
    if ((this.rollAt -= dt) < 0) { this.rollAt = 45 + Math.random() * 50; this.rollTo = (Math.random() - 0.5) * 0.16; } this.roll += (this.rollTo - this.roll) * Math.min(1, dt * 0.9);
    for (const x of this.blink) x.m.morphTargetInfluences![x.i] = 1; for (const l of [this.chew, this.smile]) for (const x of l) x.m.morphTargetInfluences![x.i] = 0; this.jaw = this.joy = this.lookW = this.hi = 0; this.lookQ.identity();
    const to = [new Quaternion().setFromAxisAngle(SIDE, LIE.neck - 0.006 * b), new Quaternion().setFromAxisAngle(UP, LIE.turn + this.roll).multiply(new Quaternion().setFromAxisAngle(SIDE, LIE.nod - 0.01 * b))]; // turns in the axes of his body, the bones live in those of their parents
    this.still.forEach((s, i) => s.o.quaternion.copy(s.into).multiply(to[i]).multiply(s.into.clone().invert()).multiply(s.q));
  }
  /** a hot dog at the filling station, a wrap in the burger place */
  private hot: Object3D[] = []; private wrap: Object3D | null = null;
  /** What he wears and holds in this pose. */
  private dress(p: Pose): void {
    const lies = p === 'sleep', sits = SEATED.has(p) && !!this.table, away = sits && this.where === 'wc', hair = this.hair.length > 0 && (lies || (sits && !away)), cosy = hair && (lies || (lives(this.where) && this.indoor.length > 0)); // in a café he keeps the jacket on, at home he changes
    if (this.body) this.body.visible = !away && (cosy || this.winter.length > 0); // never a head without clothes
    if (this.bed) this.bed.visible = lies; this.room.visible = sits;
    if (this.phone) this.phone.visible = p === 'phone';
    if (this.card) this.card.visible = p === 'hitch';
    if (this.pack) this.pack.visible = p !== 'sit' && !sits && !lies; // in the car it lies in the boot, at the table it stands on the floor
    for (const m of this.winter) m.visible = !cosy && (!hair || m === this.outfit?.m); for (const m of this.hair) m.visible = hair; for (const m of this.indoor) m.visible = cosy && !lies; // of a sleeper one sees the head
    if (this.outfit) this.outfit.m.geometry.setDrawRange(0, hair ? this.outfit.open : sits ? this.outfit.bare : this.outfit.all);
    const palm = this.palms[cosy ? 1 : 0]; if (palm && this.bare[0]) (this.bare[0].material as MeshStandardMaterial).map = palm; if (cosy) for (const m of [...this.bare, ...this.keys]) this.stump(m); for (const s of this.stumps) s.g.setDrawRange(0, cosy ? s.bare : s.all);
    const types = p === 'type' && !!this.mac; for (const m of this.bare) m.visible = sits && !types; for (const m of this.keys) m.visible = types; if (this.mac) this.mac.visible = types;
    const home = this.where === 'flat', meal = this.where === 'burger' && !!this.fast;
    if (this.table) for (const o of this.table.children) o.visible = !away && (o === this.tray ? !types && !home && (this.where !== 'hotel' || p === 'eat') : o === this.plate ? home : o === this.fast ? meal : o.name === 'Bun' || o.name === 'Small' ? !meal : true);
    for (const o of this.hot) o.visible = !meal; if (this.wrap) this.wrap.visible = meal;
    if (this.drink) for (const o of this.drink.children) o.visible = (o === this.mug) === home; this.small?.g.setDrawRange(0, home ? this.small.phone : Infinity);
    if (this.food) this.food.visible = p === 'eat' && sits; if (this.drink) this.drink.visible = sits;
  }
  /** Light of a room for him and his table; null: the light of the sky. */
  private lamp: Texture | null = null;
  light(env: Texture | null): void { this.lamp = env; meshes(this.root, (_, mat) => { if ('envMap' in mat) (mat as MeshStandardMaterial).envMap = env; }); }
  /** somebody waves: he looks up, smiles and nods as soon as his mouth is free */
  hello(): void { if (this.hi <= 0 && !this.asleep) { this.hi = 2.8; this.hiAt = 0; } }
  get seated(): boolean { return !!this.table && this.now != null && SEATED.has(this.now); }
  has(p: Pose): boolean { return this.acts.has(p); }
  /** the pose he keeps until something else happens; at once: he got into a car or out of it, there is nothing to blend */
  pose(p: Pose, once = false): void {
    this.want = p; if (p === 'type' && !this.mac && this.table) this.open().catch(() => {}); p = this.can(p);
    if (once && this.mixer && this.now !== p) { this.halt(); this.go(p, 0); } else if (!this.once && this.now !== p) this.go(p, 0.45);
  }
  /** without the files of the table he stands, without his bed he sits */
  private can(p: Pose): Pose { return p === 'sleep' ? (this.bed && this.where === 'bedroom' ? p : this.acts.has('rest') ? 'rest' : 'idle') : this.acts.has(p) ? p : p === 'type' && this.acts.has('rest') ? 'rest' : 'idle'; }
  /** Whatever he did ends at once; from his bed he gets up first, or he would go on lying wherever he is next. */
  private halt(): void { if (this.asleep) this.lie(false); this.mixer!.stopAllAction(); this.once = 0; this.now = null; }
  /** a gesture, after which the usual pose returns */
  gesture(p: Pose): void { if (this.seated) { this.hello(); return; } if (this.asleep || !this.acts.has(p) || this.once) return; // nobody wakes him
    this.once = 1; this.go(p, 0.25, true); }
  /** a moment inside a gesture, for a photo */
  strike(p: Pose, at: number): void { const a = this.acts.get(p); if (!a || !this.mixer) return; this.halt(); this.once = 1; this.go(p, 0, true); this.mixer.update(Math.min(at, a.getClip().duration * 0.9)); if (this.head) this.base.copy(this.head.quaternion); }
  private go(p: Pose, fade: number, single = false): void {
    p = this.can(p); if (p === 'sleep') { if (!this.asleep) this.lie(true); return; } if (this.asleep) this.lie(false);
    const a = this.acts.get(p), b = this.now ? this.acts.get(this.now) : null;
    if (!a) return;
    a.reset().setLoop(single ? LoopOnce : LoopRepeat, single ? 1 : Infinity); a.clampWhenFinished = single; a.enabled = true; a.setEffectiveWeight(1).play();
    if (b && b !== a) { if (fade) b.crossFadeTo(a, fade, false); else b.stop(); }
    this.now = p;
    this.dress(p);
  }
  pace(speed: number): void { const a = this.acts.get('walk'); if (a) a.timeScale = Math.max(0.6, Math.min(1.8, speed / this.stride)); }

  /** look: what his eyes follow; at once: for a photo, without the time a head needs to turn */
  update(dt: number, look: Vector3 | null, once = false): void {
    if (!this.mixer) return; if (this.asleep) { this.doze(dt); return; }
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
  /** a finger's breadth in front of his lips; measured on the profile of the head, whose joint lies as high as the tip of the nose */
  mouth(out: Vector3): Vector3 | null {
    if (!this.head) return null;
    const q = this.head.getWorldQuaternion(new Quaternion()); this.head.getWorldPosition(out); return out.addScaledVector(this.fwd.clone().applyQuaternion(q), 0.125).addScaledVector(this.crown.clone().applyQuaternion(q), -0.03);
  }
  /** the direction his face points to, in the world */
  gaze(out: Vector3): Vector3 { return this.head ? out.copy(this.fwd).applyQuaternion(this.head.getWorldQuaternion(new Quaternion())) : out.set(0, 0, 1); }
}

let one: Yura3D | null = null;
/** The map and the scene show the same Yura, one at a time. */
export const theYura = (): Yura3D => (one ??= new Yura3D());
