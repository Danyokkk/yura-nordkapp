// Yura himself: poses blended by what he is really doing, blinking, looking at you or at a passing car, waving when tapped.
import { AnimationMixer, CanvasTexture, Group, LoopOnce, LoopRepeat, Matrix4, Quaternion, SRGBColorSpace, Vector3, type AnimationAction, type Bone, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Ahead } from '../ui/ahead.ts';
import type { Cond } from './cond.ts';
import { best, meshes, plateUv } from './gl.ts';
import { drawSign } from './marker.ts';

export type Pose = 'idle' | 'walk' | 'hitch' | 'phone' | 'wave' | 'cold' | 'cheer' | 'sit';
const UP = new Vector3(0, 1, 0), SIDE = new Vector3(1, 0, 0);
/** a turn of the head: to the left and up, in the axes of the body */
const turn = (yaw: number, up: number) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromAxisAngle(SIDE, -up));
/** what he does, from the data: drives, walks, stops cars, checks the phone, warms up */
export function poseOf(c: Cond): Pose {
  if (c.goal) return 'idle';
  if (c.doing === 'car') return 'sit';
  if (c.doing === 'walk') return 'walk';
  return c.still < 45 * 6e4 ? 'hitch' : c.temp <= -10 ? 'cold' : Math.floor(c.t / 24e4) % 2 ? 'phone' : 'idle';
}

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
  private lookQ = new Quaternion(); private lookW = 0; private base = new Quaternion();
  /** where the face points, in the axes of the head bone */
  private fwd = new Vector3(0, 0, 1);
  private face: CanvasTexture | null = null; private cardText = ''; private clean: CanvasImageSource | null = null;
  constructor() { this.ready = best('yura').then((g) => this.setup(g)); this.ready.catch(() => { one = null; }); } // the next visit to the scene tries again

  private setup(g: GLTF): void {
    const o = g.scene;
    this.root.add(o);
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
  has(p: Pose): boolean { return this.acts.has(p); }
  /** the pose he keeps until something else happens; at once: he got into a car or out of it, there is nothing to blend */
  pose(p: Pose, once = false): void {
    this.want = p;
    if (once && this.mixer && this.now !== p) { this.mixer.stopAllAction(); this.once = 0; this.now = null; this.go(p, 0); } else if (!this.once && this.now !== p) this.go(p, 0.45);
  }
  /** a gesture, after which the usual pose returns */
  gesture(p: Pose): void { if (!this.acts.has(p) || this.once) return; this.once = 1; this.go(p, 0.25, true); }
  /** a moment inside a gesture, for a photo */
  strike(p: Pose, at: number): void { const a = this.acts.get(p); if (!a || !this.mixer) return; this.mixer.stopAllAction(); this.once = 1; this.now = null; this.go(p, 0, true); this.mixer.update(Math.min(at, a.getClip().duration * 0.9)); if (this.head) this.base.copy(this.head.quaternion); }
  private go(p: Pose, fade: number, single = false): void {
    const a = this.acts.get(p) ?? this.acts.get('idle'), b = this.now ? this.acts.get(this.now) : null;
    if (!a) return;
    a.reset().setLoop(single ? LoopOnce : LoopRepeat, single ? 1 : Infinity); a.clampWhenFinished = single; a.enabled = true; a.setEffectiveWeight(1).play();
    if (b && b !== a) { if (fade) b.crossFadeTo(a, fade, false); else b.stop(); }
    this.now = p;
    if (this.phone) this.phone.visible = p === 'phone';
    if (this.card) this.card.visible = p === 'hitch';
    if (this.pack) this.pack.visible = p !== 'sit';        // in the car it lies in the boot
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
    const glad = this.now === 'cheer' ? 1 : this.now === 'wave' ? 0.85 : this.party ? 0.6 : once ? 0.4 : 0; this.joy += (glad - this.joy) * (once ? 1 : Math.min(1, dt * 4));
    for (const x of this.smile) x.m.morphTargetInfluences![x.i] = this.joy;
    if (this.blinkAt < -0.15) this.blinkAt = 1.8 + Math.random() * 3.6;
    // turn the head on top of the clip, never further than a neck can
    const h = this.head;
    if (!h) return;
    const w = look && this.now !== 'phone' ? 0.62 : 0; this.lookW += (w - this.lookW) * (once ? 1 : Math.min(1, dt * 3.2));
    if (this.lookW < 0.01) return;
    this.root.updateWorldMatrix(true, true);
    const p = new Vector3().setFromMatrixPosition(h.matrixWorld), local = this.root.worldToLocal((look ?? p.clone().add(new Vector3(0, 0, 1).applyQuaternion(this.root.quaternion))).clone()).sub(this.root.worldToLocal(p.clone()));
    const yaw = Math.max(-0.95, Math.min(0.95, Math.atan2(local.x, local.z))), pitch = Math.max(-0.35, Math.min(0.4, Math.atan2(local.y, Math.hypot(local.x, local.z))));
    let goal = turn(yaw * this.lookW, pitch * this.lookW);
    if (once) { // straight into the camera, whatever the clip does with his head at this moment
      const f = this.gaze(new Vector3()).applyQuaternion(this.root.getWorldQuaternion(new Quaternion()).invert());
      goal = turn(yaw * 0.92, pitch * 0.92).multiply(turn(Math.atan2(f.x, f.z), Math.atan2(f.y, Math.hypot(f.x, f.z))).invert());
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
