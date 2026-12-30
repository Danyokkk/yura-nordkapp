// What stands on the real ground, built in squares around him: trees where the picture shows forest, houses, the smaller roads.
import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Material, type MeshStandardMaterial } from 'three';
import { CLASSES, type Used, type Way } from '../../core/course.ts';
import { smooth } from '../../core/frame.ts';
import type { House } from '../../data/ways.ts';
import { lite } from '../gl.ts';
import { grove, sheet, type Grove, type Kind } from '../grove.ts';
import type { Land } from '../land.ts';
import { rng, vnoise } from '../noise.ts';
import { task } from '../prepare.ts';
import { build, homeMat } from './homes.ts';
import type { Place } from './place.ts';
import { lanes, pave, type Lane } from './streets.ts';

const SIZE = 128, REACH = lite ? 330 : 600, /** metres between two trees */ GAP = lite ? 6 : 4.5;
/** up to here trees are full models, and how many of each kind at most */
const CLOSE = lite ? 46 : 88, MOST = lite ? 90 : 340;
const SPRUCES = ['spruce_a', 'spruce_b'] as const, GROWN: Kind[] = ['birch', 'bush', 'pine'];
interface Block { i: number; j: number; root: Group; /** x, y, z, size, turn, kind: 0 and 1 spruces, then birch, low birch, pine */ trees: Float32Array; n: number; far: [InstancedMesh, number][] }
const empty = (kinds: Record<string, number>): BufferGeometry => { const g = new BufferGeometry(); for (const [k, n] of Object.entries(kinds)) g.setAttribute(k, new BufferAttribute(new Float32Array(3 * n), n)); return g; };
const id = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

export class Blocks {
  root = new Group(); private p: Place; private land: Land; private road: Material; private had = new Map<number, Block>(); private lanes = new Map<number, Lane[]>(); private wood: Material; private busy = false; private gone = false;
  private near: (InstancedMesh | null)[] = []; private farMat: Material | null = null; private farGeo: BufferGeometry | null = null; private cut = { value: new Vector3(1e9, 0, 0) }; private at = new Vector3(1e9, 0, 0); private tmp = new Vector3(); private grown: Grove | null = null; private leafMat: Material | null = null;
  /** which trees grow at this latitude: the share of spruces and of pines, how many of the birches are the low ones, and how much of the forest is left */
  private mix: { spruce: number; pine: number; low: number; any: number };
  constructor(p: Place, land: Land, road: Material, lat: number) { this.p = p; this.land = land; this.road = road; this.wood = homeMat(p.cover, p.u); this.mix = { spruce: 0.55 * (1 - smooth(66.2, 68.6, lat)), pine: (0.24 + 0.3 * smooth(65.9, 67.6, lat)) * (1 - smooth(69.2, 70.25, lat)), low: smooth(67.3, 69.5, lat), any: 1 - smooth(70.5, 70.88, lat) }; void this.sow();
    this.sample(new Mesh(empty({ position: 3, normal: 3, uv: 2, color: 3, aWall: 4, aDoor: 1 }), this.wood), !lite); this.sample(new Mesh(empty({ position: 3, normal: 3, uv: 2, aP: 4, aRoad: 4 }), road), false); }
  /** Nothing to see: from these the graphics card learns every kind of thing that may come up on his way, so the first house or tree does not stop the picture. */
  private sample(m: Mesh, shadow: boolean): void { m.visible = false; m.receiveShadow = true; m.castShadow = shadow; this.samples.push(m); this.root.add(m); }
  private samples: Mesh[] = [];
  /** the trees that are grown from code; the squares wait for them */
  private sown: Promise<Grove> | null = null;
  private sow(): Promise<Grove> { return (this.sown ??= grove(this.land.breeze)); }
  /** Full models close to him, pictures of trees beyond. Both are made once. */
  private wooded: Promise<boolean> | null = null;
  grow(): Promise<boolean> { return (this.wooded ??= this.woods().catch((e) => { console.warn(e); this.wooded = null; return false; })); }
  private async woods(): Promise<boolean> {
    const [g] = await Promise.all([this.sow(), this.land.ready()]), f = this.land.prop('spruce_far'); if (this.gone || !f) return false;
    const near = (i: number, geo: BufferGeometry, mat: Material) => { const im = (this.near[i] = new InstancedMesh(geo, mat, MOST)); im.count = 0; im.frustumCulled = false; im.castShadow = !lite; im.receiveShadow = true; this.root.add(im); };
    SPRUCES.forEach((k, i) => { const m = this.land.prop(k); if (m) near(i, m.geometry, m.material as Material); }); GROWN.forEach((k, i) => near(i + 2, g.near[k], g.mat)); this.grown = g; this.leafMat = g.far(this.cut);
    const src = f.material as MeshStandardMaterial, mat = src.clone(); mat.onBeforeCompile = (s, r) => {
      src.onBeforeCompile(s, r); s.uniforms.uCut = this.cut;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uCut;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(vec3(objectNormal.x * .4, .9, objectNormal.z * .4)); // a round crown, not two flat pictures')
        .replace('#include <project_vertex>', '#ifdef USE_INSTANCING\nif (distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xz, uCut.xy) < uCut.z) transformed *= 0.; // a full model stands here\n#endif\n#include <project_vertex>');
    }; mat.customProgramCacheKey = () => 'far-trees'; this.farMat = mat; this.farGeo = f.geometry;
    const own = g.sheets.clone(); own.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(4), 4)); this.sample(new InstancedMesh(own, this.leafMat, 1), false); this.sample(new InstancedMesh(this.farGeo, mat, 1), false); return true;
  }
  /** Sorts the lines of all other roads into the squares they lie in. */
  streets(ways: Way[], used: Used): void {
    this.lanes.clear(); for (const w of ways) { if (lite && CLASSES.indexOf(w.cls) > 6) continue; for (const l of lanes(w, used.get(w))) { const k = id(Math.floor(l.x / SIZE), Math.floor(l.z / SIZE)), a = this.lanes.get(k); if (a) a.push(l); else this.lanes.set(k, [l]); } }
  }
  /** everything has to be built again, for instance because he has turned into another road */
  again(): void { for (const [k, b] of this.had) { this.drop(b); this.had.delete(k); } }
  private drop(b: Block): void { this.root.remove(b.root); b.root.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) { (o as InstancedMesh).dispose(); if ((o as Mesh).geometry.attributes.aCell) (o as Mesh).geometry.dispose(); } else if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose(); }); }

  private plant(b: Block): void {
    const p = this.p, r = rng(id(b.i, b.j)), n = Math.floor(SIZE / GAP), out: number[] = [], m: [number, number, number] = [0, 0, 0], c: [number, number, number] = [0, 0, 0], order = Array.from({ length: n * n }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const o of order) {
      const x = (b.i + ((o % n) + 0.12 + 0.76 * r()) / n) * SIZE, z = (b.j + (Math.floor(o / n) + 0.12 + 0.76 * r()) / n) * SIZE, luck = r(), a = r(), t = r(), kind = r();
      if (!p.cover.what(x, z, m, 14) || m[0] > 50 || m[2] > 60) continue;
      const wood = m[1] / 255; let k = wood > 0.5 ? 0.62 : m[1] > 25 ? 0.035 : 0;
      if (p.cover.colour(x, z, c)) { const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255, dark = 1 - smooth(0.20, 0.40, l), green = c[1] >= c[2] && c[1] >= c[0] * 0.92; k = wood > 0.5 ? 0.16 + 0.8 * dark : dark > 0.6 && green ? 0.5 * dark : m[1] > 25 ? 0.05 : 0; }
      if (luck > k * this.mix.any) continue; const e = p.beside(x, z); if (e < 6.2 || (e < 11 && p.glade(x, z))) continue;
      // each kind has places it likes; birches come first where the forest was cut: along roads and shores
      const s = this.mix.spruce * (0.4 + 1.2 * vnoise(x / 70, z / 70, 4096, 4096, 21)) * (e < 16 ? 0.6 : 1), f = s + this.mix.pine * (0.3 + 1.4 * vnoise(x / 90, z / 90, 4096, 4096, 23)) * (e < 16 ? 0.7 : 1), low = t * 7.3 % 1 < this.mix.low;
      const sort = kind < s ? (kind < s * 0.55 ? 0 : 1) : kind < f ? 4 : low ? 3 : 2, tall = sort > 1 && sort < 4 ? 0.62 + 0.5 * a : (0.62 + 0.95 * a ** 1.4) * (wood > 0.5 ? 1 : 0.8), here = p.tall / 13;
      out.push(x - (b.i + 0.5) * SIZE, p.bare(x, z) - 0.12, z - (b.j + 0.5) * SIZE, tall * (sort === 3 ? 0.72 + 0.28 * here : 0.45 + 0.55 * here) * (sort < 2 ? 1.12 : 1.05), t * 6.283, sort);
    }
    b.trees = new Float32Array(out); b.n = out.length / 6;
  }
  private far(b: Block): void {
    if (!this.farGeo || !this.grown) return; const t = b.trees;
    for (const own of [false, true]) { // spruces have a picture of their own, the grown trees share one
      let n = 0; for (let i = 0; i < b.n; i++) if (t[i * 6 + 5] > 1 === own) n++; if (!n) continue;
      const geo = own ? this.grown.sheets.clone() : this.farGeo, im = new InstancedMesh(geo, own ? this.leafMat! : this.farMat!, n), M = im.instanceMatrix.array as Float32Array, cell = new Float32Array(own ? n * 4 : 0); let q = 0;
      for (let i = 0; i < b.n; i++) {
        const o = i * 6, sort = t[o + 5]; if (sort > 1 !== own) continue; let w = t[o + 3], h = w;
        if (own) { const p = sheet(GROWN[sort - 2], t[o + 4] % 1 < 0.5); cell.set(p.cell, q * 4); w *= p.w; h *= p.h; } else if (sort === 1) h *= 0.67;
        const c = Math.cos(t[o + 4]) * w, d = Math.sin(t[o + 4]) * w, k = q++ * 16; M[k] = c; M[k + 2] = -d; M[k + 5] = h; M[k + 8] = d; M[k + 10] = c; M[k + 12] = t[o]; M[k + 13] = t[o + 1]; M[k + 14] = t[o + 2]; M[k + 15] = 1;
      }
      if (own) geo.setAttribute('aCell', new InstancedBufferAttribute(cell, 4)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.receiveShadow = false; b.far.push([im, n]); b.root.add(im);
    }
  }
  private async make(i: number, j: number): Promise<Block> {
    const b: Block = { i, j, root: new Group(), trees: new Float32Array(0), n: 0, far: [] }, x0 = (i + 0.5) * SIZE, z0 = (j + 0.5) * SIZE, p = this.p; b.root.position.set(x0, 0, z0);
    const list = this.lanes.get(id(i, j)); if (list) { const all = [...list]; for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) if (a || c) all.push(...(this.lanes.get(id(i + a, j + c)) ?? [])); const g = pave(list, { height: (x, z) => p.ground(x, z), gap: (x, z) => p.beside(x, z) }, x0, z0, all); if (g) { const m = new Mesh(g, this.road); m.receiveShadow = true; m.renderOrder = -1; b.root.add(m); } await task(); }
    const homes: House[] = []; for (const s of p.atlas.sheets.values()) { const e = p.f.box(s.z, s.x, s.y); if (e.w < x0 - SIZE / 2 || e.e > x0 + SIZE / 2 || e.n < z0 - SIZE / 2 || e.s > z0 + SIZE / 2) continue; for (const h of s.houses) if (Math.floor(h.x / SIZE) === i && Math.floor(h.z / SIZE) === j && p.beside(h.x, h.z) > 2) homes.push(h); }
    if (homes.length) { const g = build(homes, p.bare, x0, z0); if (g) { const m = new Mesh(g, this.wood); m.castShadow = !lite; m.receiveShadow = true; b.root.add(m); } await task(); }
    if (await this.grow()) { this.plant(b); await task(); this.far(b); }
    return b;
  }
  /** Follows him: new squares ahead, the nearest first; old ones go. */
  async move(x: number, z: number): Promise<void> {
    if (this.at.distanceToSquared(this.tmp.set(x, 0, z)) > (lite ? 100 : 49)) { this.at.set(x, 0, z); this.pick(); }
    if (this.busy) return; this.busy = true;
    try {
      const want: [number, number, number][] = [], a = Math.floor((x - REACH) / SIZE), b = Math.floor((x + REACH) / SIZE), c = Math.floor((z - REACH) / SIZE), d = Math.floor((z + REACH) / SIZE);
      for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const q = Math.hypot((i + 0.5) * SIZE - x, (j + 0.5) * SIZE - z); if (q < REACH + 40 && !this.had.has(id(i, j)) && this.ready(i, j)) want.push([q, i, j]); }
      for (const [k, v] of this.had) if (Math.hypot((v.i + 0.5) * SIZE - x, (v.j + 0.5) * SIZE - z) > REACH + 190) { this.drop(v); this.had.delete(k); }
      want.sort((p, q) => p[0] - q[0]); let n = 0;
      for (const [q, i, j] of want.slice(0, 6)) { const b = await this.make(i, j); if (this.gone) return; this.had.set(id(i, j), b); this.root.add(b.root); if (q < CLOSE + SIZE) n++; await task(); }
      if (n) this.pick(); this.thin(x, z);
    } finally { this.busy = false; }
  }
  /** the map sheet and the picture of this square are here */
  private ready(i: number, j: number): boolean { const p = this.p, m: [number, number, number] = [0, 0, 0]; for (const a of [0.02, 0.98]) for (const b of [0.02, 0.98]) if (!p.atlas.has((i + a) * SIZE, (j + b) * SIZE) || !p.cover.what((i + a) * SIZE, (j + b) * SIZE, m, 14)) return false; return true; }
  /** how many squares around him are still missing */
  get missing(): number { let n = 0; const { x, z } = this.p; for (let i = Math.floor((x - 200) / SIZE); i <= Math.floor((x + 200) / SIZE); i++) for (let j = Math.floor((z - 200) / SIZE); j <= Math.floor((z + 200) / SIZE); j++) if (!this.had.has(id(i, j))) n++; return n; }
  /** fewer trees in the distance, where one hides the other */
  private thin(x: number, z: number): void { for (const b of this.had.values()) { const q = Math.hypot((b.i + 0.5) * SIZE - x, (b.j + 0.5) * SIZE - z); for (const [im, n] of b.far) im.count = Math.round(n * (q < 230 ? 1 : q < 400 ? 0.68 : 0.42)); } }
  /** Gives the trees close to him their full shape. */
  private pick(): void {
    if (!this.farMat) return; const n = [0, 0, 0, 0, 0], m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), s = new Vector3(), { x, z } = this.at, all: [number, Block, number][] = [];
    for (const b of this.had.values()) { const x0 = (b.i + 0.5) * SIZE, z0 = (b.j + 0.5) * SIZE; if (Math.hypot(x0 - x, z0 - z) > CLOSE + SIZE) continue; for (let i = 0; i < b.n; i++) { const o = i * 6, d = Math.hypot(b.trees[o] + x0 - x, b.trees[o + 2] + z0 - z); if (d < CLOSE) all.push([d, b, o]); } }
    all.sort((a, b) => a[0] - b[0]); let edge = CLOSE;
    for (const [d, b, o] of all) { const t = b.trees, k = t[o + 5]; if (!this.near[k]) continue; if (n[k] >= MOST) { edge = d; break; } this.near[k]!.setMatrixAt(n[k]++, m.compose(v.set(t[o] + (b.i + 0.5) * SIZE - x, t[o + 1], t[o + 2] + (b.j + 0.5) * SIZE - z), q.setFromAxisAngle(up, t[o + 4]), s.setScalar(t[o + 3]))); }
    this.near.forEach((im, k) => { if (!im) return; im.position.set(x, 0, z); im.count = n[k]; im.instanceMatrix.needsUpdate = true; }); this.edge = edge; this.split();
  }
  private edge = 0;
  /** tells the pictures of trees where full models stand; called whenever the scene has moved under him */
  split(): void { this.p.toScene(this.at.x, 0, this.at.z, this.tmp); this.cut.value.set(this.tmp.x, this.tmp.z, this.farMat ? this.edge : 0); }
  dispose(): void { this.gone = true; this.again(); for (const m of this.samples) { if (m.geometry !== this.farGeo) m.geometry.dispose(); if ((m as InstancedMesh).isInstancedMesh) (m as InstancedMesh).dispose(); } for (const m of this.near) m?.dispose(); this.farMat?.dispose(); this.leafMat?.dispose(); this.wood.dispose(); }
}
