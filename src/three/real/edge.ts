// What stands along his real road: orange poles for the snow plough, guard rails where the ground falls away, lamps where people live, and the sign with the distances.
import { Group, InstancedMesh, Matrix4, Quaternion, Vector3, type Material, type Mesh } from 'three';
import { STEP } from '../../core/course.ts';
import { smooth } from '../../core/frame.ts';
import { within } from '../../data/ways.ts';
import { lite } from '../gl.ts';
import type { Land } from '../land.ts';
import type { How, Place } from './place.ts';
import { WIDE, type Road } from './road.ts';

/** metres between two poles, between two lamps, and how far they are set up */
const POLE = 50, LAMP = 42, VIEW = lite ? 180 : 300, POSTS = lite ? 6 : 10;
const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), ONE = new Vector3(1, 1, 1);

export class Edge {
  root = new Group();
  /** heads of the lamps on the map, the nearest first */
  heads: Vector3[] = [];
  private p: Place; private land: Land; private poles: InstancedMesh | null = null; private rails: InstancedMesh | null = null; private posts: Group[] = []; private sign: Group | null = null;
  private at = NaN; private stands = false; private how: How = 'stand'; private dark = false; private signAt = NaN; private long = 4; private across = false;
  private m = new Matrix4(); private q = new Quaternion(); private t = new Quaternion(); private v = new Vector3(); private thin = new Float64Array(64).fill(1);
  constructor(p: Place, land: Land) { this.p = p; this.land = land; }
  make(): boolean {
    if (this.poles) return true; const a = this.land.prop('snow_pole'), b = this.land.prop('guard_rail'); if (!a || !b) return false;
    const many = (m: Mesh, n: number): InstancedMesh => { const im = new InstancedMesh(m.geometry, m.material as Material, n); im.count = 0; im.frustumCulled = false; im.receiveShadow = true; this.root.add(im); return im; };
    this.poles = many(a, 64); this.poles.castShadow = true; this.rails = many(b, lite ? 90 : 260); b.geometry.computeBoundingBox(); const c = b.geometry.boundingBox!; this.across = c.max.x - c.min.x > 1.5; this.long = Math.max(c.max.x - c.min.x, c.max.z - c.min.z);
    for (let i = 0; i < POSTS; i++) { const l = this.land.lantern(); if (l) { l.visible = false; this.posts.push(l); this.root.add(l); } } this.sign = this.land.signpost(); if (this.sign) this.root.add(this.sign); return true;
  }
  /** what he does and whether the lamps burn */
  set(how: How, dark: boolean): void { if (how === this.how && dark === this.dark) return; if (how !== this.how) this.signAt = NaN; this.how = how; this.dark = dark; this.at = NaN; }
  /** What stands right before the lens would cover him: it gets thinner the nearer the camera comes, until it is gone. x, z: the camera on the map. */
  clear(x: number, z: number): void {
    const m = this.poles; if (!m) return; const a = m.instanceMatrix.array, near = (px: number, pz: number): number => Math.max(1e-3, smooth(1.7, 3, Math.hypot(px - x, pz - z))); let moved = false;
    for (let i = 0, o = 0; i < m.count; i++, o += 16) { const k = near(a[o + 12], a[o + 14]), f = k / this.thin[i]; if (f === 1) continue; for (const j of [0, 2, 8, 10]) a[o + j] *= f; this.thin[i] = k; moved = true; }
    if (moved) m.instanceMatrix.needsUpdate = true; for (const o of this.sign ? [...this.posts, this.sign] : this.posts) if (o.visible) o.scale.x = o.scale.z = near(o.position.x, o.position.z);
  }
  /** the road has changed under these things */
  again(): void { this.at = NaN; }
  /** Place and turn of something s metres along a road and d metres to the left of its middle; its +X points to the left, +Z along the road. */
  private spot(r: Road, s: number, d: number, down: number): Matrix4 {
    const a = r.at(s), x = a.x + a.uz * d, z = a.z - a.ux * d; return this.m.compose(this.v.set(x, r.high(s, d, a.half, x, z) - down, z), this.q.setFromAxisAngle(Y, Math.atan2(a.ux, a.uz)), ONE);
  }
  /** A piece of guard rail from one end to the other, so that the next one begins where it ends, in bends too. */
  private rail(r: Road, s: number, d: number): Matrix4 {
    const end = (q: number): Vector3 => { const a = r.at(q), e = Math.sign(d) * (a.half + Math.abs(d)), x = a.x + a.uz * e, z = a.z - a.ux * e; return new Vector3(x, r.high(q, Math.sign(d) * (a.half + 0.6), a.half, x, z) - 0.05, z); };
    const a = end(s - this.long / 2), b = end(s + this.long / 2), l = Math.max(0.5, a.distanceTo(b)); this.q.setFromAxisAngle(Y, Math.atan2(b.x - a.x, b.z - a.z)).multiply(this.t.setFromAxisAngle(X, -Math.asin((b.y - a.y) / l)));
    this.m.compose(this.v.addVectors(a, b).multiplyScalar(0.5), this.q, new Vector3(1, 1, l / this.long)); return this.across ? this.m.multiply(QUARTER) : this.m;
  }
  /** Sets everything up again when he has moved on a little. */
  move(): void {
    if (!this.make()) return; const { main, s } = this.p, poles = this.poles!, rails = this.rails!; if (this.sign) this.sign.visible = this.stands && this.land.told;
    const S = main ? s + main.base : 0; if (Math.abs(S - this.at) < (this.how === 'car' ? 14 : 4)) return; this.at = S; this.heads.length = 0;
    let n = 0, k = 0, l = 0;
    if (main) for (const r of this.p.roads()) {
      const c = r.c, { s: o, d: off } = r === main ? { s, d: 0 } : this.p.other(r); if (off > VIEW) continue; const before = (q: number, side: number): boolean => r === main && side > 0 && this.how === 'stand' && q > s - 1 && q < s + 10, free = (i: number, side: 0 | 1, wide: number): boolean => i > 1 && i < c.n - 2 && !r.deck[i] && r.room[side][i] > c.half[i] + wide;
      for (let a = Math.ceil((o - VIEW + r.base) / POLE); a * POLE - r.base < o + VIEW; a++) { const q = a * POLE - r.base, i = Math.round(q / STEP); for (const side of [0, 1] as const) if (n < 64 && free(i, side, 2.4) && r.bank[side][i] > 0.6 && !before(q, side)) poles.setMatrixAt(n++, this.spot(r, q, (side ? -1 : 1) * (c.half[i] + 1.35 + (side ? r.bay(q, -1) : 0)), 0.12)); }
      // guard rails: on bridges, and where the ground nine metres beside the asphalt lies much lower than the road, over at least twenty metres
      for (const side of [0, 1] as const) {
        const sign = side ? -1 : 1, falls: boolean[] = [], a0 = Math.ceil((o - VIEW * 0.8 + r.base) / this.long), a1 = Math.floor((o + VIEW + r.base) / this.long);
        for (let a = a0; a <= a1; a++) { const q = a * this.long - r.base, i = Math.round(q / STEP); if (r.deck[i] === 1) { falls.push(r.room[side][i] > c.half[i] + 0.9); continue; } if (!free(i, side, WIDE) || r.bay(q, -1) * side > 0.1) { falls.push(false); continue; } const g = r.at(q), e = c.half[i] + 9; falls.push(r.mid(q) - this.p.bare(g.x + g.uz * sign * e, g.z - g.ux * sign * e) > 2.3); }
        falls.forEach((f, j) => { if (!f || k >= rails.instanceMatrix.count) return; let run = 1; for (let u = j - 1; falls[u]; u--) run++; for (let u = j + 1; falls[u]; u++) run++; const q = (a0 + j) * this.long - r.base, deck = r.deck[Math.round(q / STEP)] === 1; if (run >= (deck ? 2 : 5)) rails.setMatrixAt(k++, this.rail(r, q, sign * (deck ? 0.72 : 1.05))); });
      }
    }
    this.thin.fill(1); poles.count = n; rails.count = k; poles.instanceMatrix.needsUpdate = rails.instanceMatrix.needsUpdate = true;
    // lamps: where people live, and one for him wherever he waits in the dark
    const put = (q: number, d: number): void => { const o = this.posts[l]; if (!o || !main) return; this.spot(main, q, d, 0.2).decompose(o.position, o.quaternion, o.scale); o.visible = true; l++; this.heads.push(new Vector3(1.95, 7.5, 0).applyQuaternion(o.quaternion).add(o.position)); };
    if (this.dark && main) {
      const h = main.at(s).half; if (this.how !== 'car') put(this.how === 'stand' ? s - 1.5 : Math.round((S + 6) / LAMP) * LAMP - main.base, -(h + (this.how === 'stand' ? 4.6 : 3.2)));
      const list: number[] = []; for (let a = Math.ceil((S - VIEW * 0.6) / LAMP); a * LAMP < S + VIEW; a++) { const q = a * LAMP - main.base, g = main.at(q); if (q > 4 && q < (main.c.n - 4) * STEP && (this.how === 'car' || Math.abs(q - s) > 24) && this.lived(g.x, g.z)) list.push(q); }
      for (const q of list.sort((a, b) => Math.abs(a - s) - Math.abs(b - s))) if (l < POSTS) put(q, -(main.at(q).half + 3.2));
    } else if (this.dark && this.posts[0]) { const o = this.posts[l++], [x, z] = this.p.toMap(-2.6, -1.8); o.position.set(x, this.p.ground(x, z) - 0.2, z); o.rotation.set(0, -this.p.th, 0); o.visible = true; this.heads.push(new Vector3(1.95, 7.5, 0).applyQuaternion(o.quaternion).add(o.position)); }
    for (; l < this.posts.length; l++) this.posts[l].visible = false;
    // the blue sign: beyond him when he waits; otherwise one comes along from time to time
    if (this.sign) {
      const step = this.how === 'car' ? 1700 : 260; if (this.how === 'stand') this.signAt = S + 9.5; else if (!(this.signAt > S - 70)) this.signAt = Number.isNaN(this.signAt) ? S + step * 0.3 : S + step;
      const q = main ? this.signAt - main.base : -1; this.stands = !!main && q > 4 && q < (main.c.n - 4) * STEP && !main.deck[Math.round(q / STEP)]; this.sign.visible = this.stands && this.land.told;
      if (main && this.stands) {
        this.spot(main, q, -(main.at(q).half + (this.how === 'stand' ? this.aside(main, q) : 3.4)), 0.15).decompose(this.sign.position, this.sign.quaternion, this.sign.scale);
        this.stand(main.mid(q));
      }
    }
  }
  /** all that lies below the board of the sign: which point, its height and that of the snow there when it has melted */
  private feet: [number, number, number][] | null = null;
  /** On a slope the board of the sign stays where one can read it from the road, and each post reaches down to its own ground. */
  private stand(road: number): void {
    const o = this.sign!, m = o.getObjectByName('road_sign') as Mesh | undefined; if (!m) return; const p = m.geometry.getAttribute('position'), t = m.geometry.getAttribute('aMelt');
    this.feet ??= Array.from({ length: p.count }, (_, i): [number, number, number] => [i, p.getY(i), t ? t.getY(i) : 0]).filter((f) => f[1] < 1);
    const under = [0.74, -0.74].map((x) => { const v = this.v.set(x, 0, -0.1).applyEuler(o.children[0].rotation).applyQuaternion(o.quaternion).add(o.position); return this.p.ground(v.x, v.z) - 0.15; }); o.position.y = Math.max((under[0] + under[1]) / 2, road - 0.55);
    for (const [i, y, low] of this.feet) { const d = under[p.getX(i) > 0 ? 0 : 1] - o.position.y; p.setY(i, y + d); if (t) t.setY(i, low + d); }
    p.needsUpdate = true; if (t) t.needsUpdate = true; m.geometry.computeBoundingSphere();
  }
  /** How far beside the road the sign stands beyond him: seen from the camera it is next to him and not behind his head or his board, unless a house or water is in the way or the ground falls away too far. */
  private aside(r: Road, s: number): number {
    const a = r.at(s), far = 7.2, at = (e: number): [number, number, number] => { const d = -(a.half + e); return [a.x + a.uz * d, a.z - a.ux * d, d]; };
    const wet: [number, number, number] = [0, 0, 0], open = (e: number): boolean => { const [x, z] = at(e); return !this.p.atlas.sheetAt(x, z)?.homes.some((h) => within(x, z, h)) && this.p.beside(x, z) > 2.4 && !(this.p.cover.what(x, z, wet) && wet[0] > 50); }, even = (e: number): boolean => { const [x, z, d] = at(e), up = r.high(s, d, a.half, x, z) - r.mid(s); return up > -2.6 && up < 1.2; };
    return [far, far - 0.7, far - 1.4].find((e) => open(e - 1.7) && open(e) && open(e + 1.7) && even(e)) ?? 4.8;
  }
  /** streets have lamps where people live */
  private lived(x: number, z: number): boolean { return !!this.p.atlas.sheetAt(x, z)?.homes.some((h) => within(x, z, h)); }
  dispose(): void { this.poles?.dispose(); this.rails?.dispose(); this.root.removeFromParent(); }
}
const QUARTER = new Matrix4().makeRotationY(Math.PI / 2);
