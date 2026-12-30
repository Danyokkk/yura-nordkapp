// The real place where he is: measured ground, satellite picture, his road and everything around it, streamed while he moves.
import { Group, Vector3, type Euler } from 'three';
import { Frame, smooth } from '../../core/frame.ts';
import { CLASSES, STEP, below, course, laneOf, mouth, project, roadAt, thin, type Near, type Plan, type Used, type Way } from '../../core/course.ts';
import { tilesFrom, type Get } from '../../data/around.ts';
import { Relief } from '../../data/relief.ts';
import { Atlas, within, type House } from '../../data/ways.ts';
import { lite } from '../gl.ts';
import { BLOBS, type Land } from '../land.ts';
import { vnoise } from '../noise.ts';
import { task } from '../prepare.ts';
import { Blocks } from './blocks.ts';
import { Cover } from './cover.ts';
import { Edge } from './edge.ts';
import { lookOf, realU } from './look.ts';
import { heights, SHEETS } from './reach.ts';
import { Rings } from './rings.ts';
import { Road, WIDE } from './road.ts';
import { lanes } from './streets.ts';

/** cells from this size on carry the forest on their back: single trees do not stand that far away */
const CANOPY = lite ? 24 : 32;
/** up to «tertiary» a second road beside his may be the other carriageway */
const MAJOR = 5;
/** metres per second on motorway, trunk, primary, secondary, tertiary and small roads */
const FLOW = [30, 25, 22, 20, 14, 11];
/** his phone is silent for longer than so many seconds: he drives on along the road for a while, then the same stretch again */
const SILENT = 100, STRETCH = 2500;

export type How = 'stand' | 'walk' | 'car';
export interface Wish { lat: number; lon: number; /** compass degrees he goes to */ head: number; how: How; /** when his phone told this place, unix ms */ at: number; tiles: string; /** the narrower roads and the yellow lines of Norway */ norway: boolean; /** the road he is going to take from a place on, latitudes and longitudes, when it is known */ ahead?: (lat: number, lon: number) => [number, number][] | null }
/** the parts of every line that belong to these roads */
const taken = (roads: Road[]): Used => { const u: Used = new Map(); for (const r of roads) for (const [w, l] of r.c.used) u.set(w, [...(u.get(w) ?? []), ...l]); return u; };
interface Laid { main: Road; opps: Road[]; s: number }
export class Place {
  /** stands in the scene; he is at its origin and looks along +Z */
  root = new Group(); private inner = new Group();
  f: Frame; relief: Relief; atlas: Atlas; cover: Cover; rings: Rings; blocks: Blocks; edge: Edge; u = realU();
  main: Road | null = null; /** the other carriageways, one for every stretch where the two directions lie apart */ opps: Road[] = [];
  /** his place on the map, metres; his heading, radians from north over east; metres along the main road and to the left of its middle; how fast he really moves on it */
  x = 0; z = 0; y = 0; th = 0; s = 0; d = 0; pace = 0;
  /** hides the picture for a moment while something jumps */
  cut: (f: () => void) => void = (f) => f();
  private mats; private get: Get; private gone = false; private dirty = false; private busy = false; private laid = 0; private seen = 0; private px: [number, number, number] = [0, 0, 0];
  tall: number; private ahead: Wish['ahead']; private land: Land; /** zooms and reach of the heights here */ private hs: [number, number][];
  constructor(w: Wish, land: Land) {
    const shared = land.gm.u; this.ahead = w.ahead; this.land = land; this.hs = heights(w.norway);
    this.f = new Frame(w.lat, w.lon); this.get = tilesFrom(w.tiles, 15e3); this.relief = new Relief(this.f); this.atlas = new Atlas(this.f, this.get, w.norway); this.cover = new Cover(this.f, this.get);
    this.tall = 13 - 8 * smooth(66.5, 70, w.lat); shared.uYellow.value = +w.norway;
    this.mats = { land: lookOf(this.cover, this.u, shared, false, BLOBS), road: lookOf(this.cover, this.u, shared, true, BLOBS) };
    Object.assign(this.mats.road, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -60 });
    this.rings = new Rings(this.mats.land, (x, z, c) => this.shape(x, z, c)); this.root.add(this.inner); this.inner.add(this.rings.root); this.blocks = new Blocks(this, land, this.mats.road, w.lat); this.edge = new Edge(this, land); this.inner.add(this.blocks.root, this.edge.root); this.th = (w.head * Math.PI) / 180;
  }
  /** height of the bare ground */
  bare = (x: number, z: number): number => this.relief.at(x, z, this.hs[0][0]);
  roads(): Road[] { return this.main ? [this.main, ...this.opps] : []; }
  private shape(x: number, z: number, cell: number): number {
    let y = this.relief.at(x, z, cell <= 2 ? this.hs[0][0] : cell <= 6 ? 14 : cell <= 24 ? 12 : 9);
    if (cell >= CANOPY && this.cover.what(x, z, this.px, cell < 40 ? 14 : cell < 130 ? 12 : 10)) y += smooth(90, 200, this.px[1]) * (1 - smooth(60, 150, this.px[2])) * this.tall * (0.62 + 0.55 * vnoise(x / 23, z / 23, 4096, 4096, 3));
    if (cell <= 32) for (const r of this.roads()) {
      const q = r.find(x, z, 15.9); if (!q || r.deck[Math.min(r.c.n - 1, Math.round(q.s / STEP))] === 1) continue;
      // under the surface of the road; every triangle that goes down there is still covered by it
      if (Math.abs(q.d) - q.half < Math.max(0, WIDE - 1.45 * cell)) y = Math.min(y, r.mid(q.s)) - (cell > 4 ? 0.5 : 1);
    }
    return y;
  }
  /** metres from here to the edge of the asphalt of his road; below 0: on it */
  beside(x: number, z: number): number { let e = 99; for (const r of this.roads()) { const q = r.find(x, z, 15.9); if (q) e = Math.min(e, Math.abs(q.d) - q.half); } return e; }
  /** height of what one can stand on */
  ground(x: number, z: number): number {
    let y = NaN; for (const r of this.roads()) { const q = r.find(x, z, 15.9); if (!q || Math.abs(q.d) - q.half >= WIDE) continue; const own = r.owns(q); if (own || Number.isNaN(y)) y = r.high(q.s, q.d, q.half, x, z); if (own) break; }
    return Number.isNaN(y) ? this.bare(x, z) + 0.02 : y;
  }

  // ---------------------------------------------------------- how he moves
  private news: { at: number; x: number; z: number; s: number; how: How } | null = null; private laying = false; private hidden = false;
  /** His phone has told a new place. False: this scene cannot follow him there, another one has to be built. */
  fix(w: Wish): boolean {
    const [x, z] = this.f.at(w.lat, w.lon), n = this.news; if (Math.hypot(x, z) > 30e3) return false;
    if (this.laying || (n && n.at === w.at && n.x === x && n.z === z && n.how === w.how)) return true;
    this.under = w.how === 'car' && !!below(this.atlas.net.ways, x, z); if (this.under && this.main?.c.gate) { this.news = { at: w.at, x, z, s: (this.main.c.n - 16) * STEP, how: w.how }; return true; } // the scene waits at the mouth of the tunnel
    if (Math.hypot(x - this.x, z - this.z) > 3500) return false;
    const word = { at: w.at, x, z, s: this.s, how: w.how };
    if (this.main) { const q = project(this.main.c, x, z, this.s, 3600); if (q.d < (w.how === 'car' ? 60 : 25)) { const at = w.how === 'stand' ? this.main.foot(q.s) : q.s; this.news = { ...word, s: at }; if (w.how === 'stand') this.halt(at); return true; } }
    else if (n && w.how !== 'car' && Math.hypot(x - n.x, z - n.z) < 12) { this.news = word; return true; }
    this.news = word; void this.turn(w, x, z); return true;
  }
  /** the snow makes room for him where he waits */
  private halt(s: number): void { this.main?.halt(s); }
  /** metres to the left of the middle of the road when he stands beside it, walks on its edge or sits in a car */
  side(how: How): number { const m = this.main; if (!m) return 0; const h = m.at(this.s).half, b = this.narrow; return how === 'car' ? -laneOf(h) : -(h + (how === 'walk' ? 0.52 : 1.55) * (1 - b) + 0.16 * b); }
  /** Where he waits the trees leave room, so that he and the sign beyond him are in sight. */
  glade(x: number, z: number): boolean {
    const m = this.main; if (!m || this.news?.how !== 'stand') return false; const a = m.at(this.s), dx = x - a.x, dz = z - a.z, on = dx * a.ux + dz * a.uz, d = dx * a.uz - dz * a.ux; return d < 0 && d > -(a.half + 11) && on > -2 && on < 13;
  }
  /** 0..1: he is on a bridge, between the cars and the rail */
  get narrow(): number { return this.main?.bridge(this.s) ?? 0; }
  private jump(s: number): void { if (this.hidden) return; this.hidden = true; this.cut(() => { this.hidden = false; this.s = s; }); }
  /** Moves him on: with his own speed, a little faster or slower until he is where his phone says he is. */
  go(dt: number, v: number, how: How, now: number): void {
    const n = this.news, main = this.main; let s = this.s;
    if (!main) { if (how !== 'stand') { this.x -= Math.sin(this.th) * v * dt; this.z += Math.cos(this.th) * v * dt; } this.pace = v; this.seat(0, 0); return; } // beside the roads he goes straight on
    const end = (main.c.n - (main.c.gate ? 16 : 4)) * STEP;
    if (how === 'stand') { if (n && Math.abs(n.s - s) > 14) s = n.s; }
    else if (how === 'walk') { s += v * dt; if (n && Math.abs(n.s - s) > 160) this.jump(n.s); }
    else {
      const age = n ? Math.max(0, now - n.at) / 1000 : 1e9; let k = v;
      if (n && age < SILENT) { const e = n.s + v * age - s; if (e > 1800 || e < -450) this.jump(Math.min(end - 40, n.s + v * age)); k += Math.max(-0.45 * v, Math.min(0.5 * v + 3, e * 0.12)); }
      s += k * dt; const from = Math.min(n?.s ?? 4, end - 900); this.blind = age >= SILENT; if ((age >= SILENT && s > from + SILENT * v + STRETCH) || s > end) this.jump(Math.max(4, from));
    }
    s = Math.max(4, Math.min(end, s)); this.pace = dt > 0 && !this.hidden ? (s - this.s) / dt : v; this.seat(s, this.side(how));
    if (!this.laying && main.c.n * STEP - s < 1700) void this.further();
  }
  /** His phone is silent: he drives on by guess. gate: his road goes into a tunnel soon */
  blind = false; /** he is in a long tunnel now */ under = false; get gate(): boolean { const c = this.main?.c; return !!c?.gate && c.n * STEP - this.s < 2500; }
  private lastEnd = 0; private lastTry = 0;
  /** The road ahead grows while he drives: laid anew from where he is, with the same lines on the asphalt. */
  private async further(): Promise<void> {
    const old = this.main!, p = old.at(this.s); if (old.c.gate || (this.lastEnd === old.c.n && performance.now() - this.lastTry < 9e3)) return; this.lastEnd = old.c.n; this.lastTry = performance.now(); this.laying = true;
    try {
      const at = roadAt(this.atlas.net.ways.filter((w) => old.c.used.has(w)), p.x, p.z, p.ux, p.uz, 30, true); if (!at) return;
      const n = await this.plan(at); if (this.gone || n.main.c.n * STEP - n.s < old.c.n * STEP - this.s + 60) { this.toss(n); return; } // nothing new yet
      n.main.base = old.base + project(old.c, at.at.x, at.at.z, this.s, 200).s - n.s; await this.lay(n); if (this.gone) return;
      const s = project(n.main.c, ...this.middle(), n.s, 900).s; if (this.news) this.news.s += s - this.s; this.adopt(n); this.s = s;
    } finally { this.laying = false; }
  }
  /** The road at a place; from inside a long tunnel the one in front of its mouth. */
  private async way(x: number, z: number, ux: number, uz: number, car: boolean): Promise<{ at: Near; to: 1 | -1 } | null> {
    const b = car ? below(this.atlas.net.ways, x, z) : null, m = b ? await mouth(this.atlas.net, b, ux, uz, (p, q) => this.atlas.need(p, q, 700)) : null; this.under = !!m;
    return m ?? roadAt(this.atlas.net.ways, x, z, ux, uz, car ? 80 : 45, car);
  }
  /** the middle of the road beside him */
  private middle(): [number, number] { const p = this.main!.at(this.s); return [p.x, p.z]; }
  /** He has left his road: the one he is on now is laid, or he stands where there is none. */
  private async turn(w: Wish, x: number, z: number): Promise<void> {
    this.laying = true;
    try {
      await this.atlas.need(x, z, SHEETS); if (this.gone) return; const h = (w.head * Math.PI) / 180, hx = -Math.sin(h), hz = Math.cos(h), car = w.how === 'car', at = await this.way(x, z, hx, hz, car); if (this.gone) return;
      if (at && this.main?.c.used.has(at.at.way)) { const q = project(this.main.c, x, z, this.s, 3600), p = this.main.at(q.s); if (q.d < 90 && p.ux * hx + p.uz * hz > -0.3) { this.news!.s = q.s; return; } } // the same road after all
      const n = at ? await this.plan(at) : null; if (n) await this.lay(n); if (this.gone) return;
      await new Promise<void>((r) => this.cut(() => {
        const was = this.roads(); if (n) { this.adopt(n); this.s = this.news!.s = w.how === 'stand' ? n.main.foot(n.s) : n.s; if (w.how === 'stand') this.halt(this.s); } else { this.main = null; this.opps = []; for (const q of was) q.dispose(); this.x = x; this.z = z; this.th = h; this.blocks.streets(this.atlas.net.ways, new Map()); }
        this.blocks.again(); this.rings.touch(); this.seat(this.s, this.side(w.how)); r();
      }));
    } catch { this.news = null; /* the line broke: the next word of his phone tries again */ } finally { this.laying = false; }
  }
  /** how fast people drive on his road, metres per second; 0: nobody drives here. And whether there is a second lane in his direction */
  get flow(): number { const c = this.main?.c; if (!c) return 0; const w = c.ways[c.way[Math.max(0, Math.min(c.n - 1, Math.round(this.s / STEP)))]]; return FLOW[CLASSES.indexOf(w.cls)] ?? 0; }
  get wide(): boolean { const c = this.main?.c; if (!c) return false; const i = Math.max(0, Math.min(c.n - 1, Math.round(this.s / STEP))); return !!c.ways[c.way[i]].one && c.half[i] > 2.95; }
  /** A car on the road z metres ahead of him: its place, turn, tilt. to: -1 for those who come towards him. left: on the left lane of a wide road. False: there is no such road. */
  car(z: number, to: 1 | -1, left: boolean, pos: Vector3, rot: Euler): boolean {
    if (!this.main) return false; let r = this.main, s = this.s + z, p = r.at(s); if (s < 4 || s > (r.c.n - 4) * STEP) return false;
    const one = (q: number): number => r.c.ways[r.c.way[Math.min(r.c.n - 1, Math.round(q / STEP))]].one;
    let own = to > 0; if (!own) for (const o of this.opps) { const q = o.facing(s); if (q >= 0) { r = o; s = q; p = o.at(q); own = true; break; } } if (!own && one(s)) return false; // a one-way street
    const lane = p.half > 2.95 ? laneOf(p.half) : p.half * 0.42, d = !z && to > 0 ? this.d : own ? lane * (left ? 2 * r.second(s) - 1 : -1) : lane, x = p.x + p.uz * d, y = p.z - p.ux * d;
    this.toScene(x, r.high(s, d, p.half, x, y), y, pos); const sign = own ? 1 : -1; rot.set(-Math.atan(r.rise(s)) * sign, Math.atan2(p.ux, p.uz) + this.th + (own ? 0 : Math.PI), Math.atan(r.lean(s)) * sign, 'YXZ'); return true;
  }

  /** What grows and stands here, as soon as its models have come: the graphics card learns it while the ground is still being measured. */
  async things(): Promise<void> { await this.land.ready(); if (this.gone) return; await this.blocks.grow(); this.edge.make(); }
  /** Loads what is needed for the first look: the ground at his feet, his road, the pictures close to him. */
  async start(w: Wish): Promise<void> {
    const h = this.th, car = w.how === 'car', [near, ...rest] = this.hs, far = rest.map(([z, r]) => this.relief.need(z, 0, 0, r)); void Promise.allSettled(far).then(() => { this.dirty = true; });
    const pics = this.cover.need(0, 0); await Promise.all([this.atlas.need(0, 0, SHEETS), this.relief.need(near[0], 0, 0, near[1]), far[0]]); performance.mark('place: data');
    const at = await this.way(0, 0, -Math.sin(h), Math.cos(h), car); if (this.under && this.main === null && at) { this.x = at.at.x; this.z = at.at.z; await Promise.all([...this.hs.slice(0, 2).map(([z, r]) => this.relief.need(z, this.x, this.z, r)), this.cover.need(this.x, this.z)]); }
    if (at) { const n = await this.plan(at); this.adopt(n); this.s = w.how === 'stand' ? n.main.foot(n.s) : n.s; if (w.how === 'stand') this.halt(this.s); }
    this.news = { at: w.at, x: 0, z: 0, s: this.s, how: w.how }; this.seat(this.s, this.side(w.how)); this.seen = this.relief.version;
    if (this.main) await this.lay({ main: this.main, opps: this.opps, s: this.s });
    performance.mark('place: laid'); await pics; performance.mark('place: files'); while (this.cover.draw()) await task(); performance.mark('place: pictures');
    this.laid = this.cover.version; await this.rings.move(this.x, this.z);
    if (this.main) { this.lastEnd = this.main.c.n; this.lastTry = performance.now() - 4e3; } // more of his road is laid when more of the map has come, not while the first picture is drawn
  }
  /** Trees, houses and small roads close to him, before anybody looks. */
  async fill(): Promise<void> { for (let i = 0; i < 6 && this.blocks.missing && !this.gone; i++) await this.blocks.move(this.x, this.z); this.edge.move(); }
  /** the place of another carriageway that is nearest to him: metres along it and metres to it */
  other(r: Road): { s: number; d: number } { return project(r.c, this.x, this.z); }
  /** His road, the carriageway next to it and the places where others join. s: where he is on it. */
  private async plan(at: { at: Near; to: 1 | -1 }): Promise<Laid> {
    const net = this.atlas.net, way = this.ahead?.(...this.f.back(at.at.x, at.at.z))?.map((q) => this.f.at(...q)) ?? null, c = course(net, at, 3600, 1400, way), main = new Road(c, this.bare, this.mats.road), s = c.here * STEP; await task();
    const opps = await this.twins(main, s), roads = [main, ...opps]; await task(); const used = taken(roads); // of a road he drives only in part, a roundabout for instance, the rest comes in from the side too
    for (const w of net.ways) for (const p of used.has(w) ? lanes(w, used.get(w)).map((l) => l.p.flat()) : [w.p]) for (const r of roads) r.join(w, p);
    return { main, opps, s };
  }
  /** The other carriageways along his road, the one beside him first. Where the road becomes one they flow into it. */
  private async twins(main: Road, s: number): Promise<Road[]> {
    const net = this.atlas.net, c = main.c, here = Math.round(s / STEP), big = (w: Way): boolean => !!w.one && !w.ramp && !net.rings.has(w) && CLASSES.indexOf(w.cls) < MAJOR, rest = net.ways.filter((w) => big(w) && !c.used.has(w)), out: Road[] = [], parts: [number, number][] = [];
    if (!rest.length) return out; for (let i = 0; i < c.n; i++) if (big(c.ways[c.way[i]])) { const a = i; while (i + 1 < c.n && big(c.ways[c.way[i + 1]])) i++; if (i - a > 4) parts.push([a, i]); }
    const near = ([a, b]: [number, number]): number => Math.max(a, Math.min(b, here)), line = thin(Array.from({ length: Math.ceil(c.n / 3) }, (_, i) => [c.x[i * 3], c.z[i * 3]]), 0.5) as Plan, back = line.slice().reverse(); // it follows his road the other way round
    for (const q of parts.sort((a, b) => Math.abs(near(a) - here) - Math.abs(near(b) - here))) for (const k of [...(near(q) === here ? [here] : []), (q[0] + q[1]) >> 1, (3 * q[0] + q[1]) >> 2, (q[0] + 3 * q[1]) >> 2]) {
      const p = main.at(k * STEP), o = roadAt(rest, p.x + p.uz * 12, p.z - p.ux * 12, -p.ux, -p.uz, 45, true); if (!o || o.at.ux * o.to * p.ux + o.at.uz * o.to * p.uz > -0.5) continue;
      if (!out.some((r) => r.c.used.has(o.at.way))) { await task(); const r = new Road(course(net, o, k * STEP + 60, (c.n - k) * STEP + 60, back, line, (w) => !w.one && c.used.has(w) && !net.rings.has(w)), this.bare, this.mats.road, main); main.beside(r); r.beside(main); out.push(r); } break;
    }
    return out;
  }
  private async lay(n: Laid): Promise<void> { await n.main.lay(n.s); const p = n.main.at(n.s); for (const o of n.opps) { const q = project(o.c, p.x, p.z); await o.lay(q.s, q.d); } }
  private toss(n: Laid): void { for (const r of [n.main, ...n.opps]) r.dispose(); }
  private adopt(n: Laid): void { const was = this.roads(); this.main = n.main; this.opps = n.opps; for (const r of this.roads()) this.inner.add(r.root); for (const o of n.opps) o.base = -o.lead[0] - n.main.base; for (const r of was) r.dispose(); this.blocks.streets(this.atlas.net.ways, taken(this.roads())); this.edge.again(); }
  /** Puts him on the road: metres along, metres to the left of the middle. The scene turns around him. */
  seat(s: number, d: number): void {
    this.s = s; this.d = d; if (this.main) { const p = this.main.at(s); this.x = p.x + p.uz * d; this.z = p.z - p.ux * d; this.th = Math.atan2(-p.ux, p.uz); this.y = this.main.mid(s); } else this.y = this.bare(this.x, this.z);
    this.root.rotation.y = this.th; this.inner.position.set(-this.x, -this.y, -this.z); this.u.uSeat.value.set(this.x, this.z, this.th); this.blocks.split();
  }
  /** a place of the map in the scene */
  toScene(x: number, y: number, z: number, out = new Vector3()): Vector3 { const c = Math.cos(this.th), s = Math.sin(this.th), dx = x - this.x, dz = z - this.z; return out.set(dx * c + dz * s, y - this.y, -dx * s + dz * c); }
  /** a place of the scene on the map */
  toMap(x: number, z: number): [number, number] { const c = Math.cos(this.th), s = Math.sin(this.th); return [this.x + x * c - z * s, this.z + x * s + z * c]; }
  /** height of the ground under a place of the scene */
  floor(x: number, z: number): number { return this.ground(...this.toMap(x, z)) - this.y; }
  /** The house at a place of the map: its middle, the ground there, how high it is and how far its corners reach, metres. Null: there is none close by. */
  house(lat: number, lon: number): { x: number; z: number; y: number; high: number; r: number } | null {
    const [x, z] = this.f.at(lat, lon); let best: House | null = null, r = 0, d = 50;
    for (const s of this.atlas.sheets.values()) for (const h of s.houses) {
      if (Math.abs(h.x - x) > 150 || Math.abs(h.z - z) > 150) continue; let e = within(x, z, h.ring) ? 0 : 1e9, q = 0;
      h.ring.forEach(([ax, az], i) => { const [bx, bz] = h.ring[(i + 1) % h.ring.length], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); q = Math.max(q, Math.hypot(ax - h.x, az - h.z)); if (e) e = Math.min(e, Math.hypot(ax + dx * t - x, az + dz * t - z)); });
      e -= Math.min(8, q * 0.4); if (q > 3 && e < d) { d = e; best = h; r = q; } // rather the big house than the shed beside it
    }
    return best && { x: best.x, z: best.z, y: this.bare(best.x, best.z), high: best.high, r };
  }
  private walls: { h: House; top: number }[] = []; private wallsAt = [1e9, 0, 0];
  /** How far a camera may go from a place of the scene in a direction before it stands inside a house, metres. */
  free(from: Vector3, to: Vector3, far: number): number {
    const [ax, az] = this.wallsAt, n = this.atlas.sheets.size;
    if (Math.hypot(ax - this.x, az - this.z) > 12 || n !== this.wallsAt[2]) { this.wallsAt = [this.x, this.z, n]; this.walls = [...this.atlas.sheets.values()].flatMap((s) => s.houses.filter((h) => Math.hypot(h.x - this.x, h.z - this.z) < 90).map((h) => ({ h, top: this.bare(h.x, h.z) + h.high + 2.4 }))); }
    if (!this.walls.length) return 1e3;
    for (let t = 1; t < far + 0.8; t += 0.6) { const [x, z] = this.toMap(from.x + to.x * t, from.z + to.z * t), y = from.y + to.y * t + this.y; for (const w of this.walls) if (y < w.top && within(x, z, w.h.ring)) return Math.max(1.2, t - 0.9); }
    return 1e3;
  }
  /** the camera stands here in the scene */
  clear(x: number, z: number): void { const [a, b] = this.toMap(x, z); this.edge.clear(a, b); }
  /** Between two pictures: draws what has arrived and asks for what comes next. */
  tick(): void {
    if (this.gone) return; this.cover.draw();
    if (this.relief.version !== this.seen) { this.seen = this.relief.version; for (const r of this.roads()) r.level(); this.dirty = true; this.edge.again(); }
    if (this.cover.version !== this.laid || this.dirty) { this.laid = this.cover.version; this.dirty = false; this.rings.touch(); }
    void this.rings.move(this.x, this.z); void this.stream(); void this.blocks.move(this.x, this.z); this.edge.move();
  }
  private swept = 0;
  private async stream(): Promise<void> {
    if (this.busy) return; this.busy = true;
    try {
      await Promise.allSettled([this.cover.need(this.x, this.z), this.atlas.need(this.x, this.z, SHEETS), ...this.hs.map(([z, r]) => this.relief.need(z, this.x, this.z, r))]);
      for (const r of this.roads()) { const q = r === this.main ? { s: this.s, d: 0 } : this.other(r); await r.lay(q.s, q.d); }
      if (performance.now() - this.swept > 30e3) { this.swept = performance.now(); this.relief.forget(this.x, this.z, 5000); }
      await new Promise((r) => setTimeout(r, 500));
    } finally { this.busy = false; }
  }
  dispose(): void { this.gone = true; this.root.removeFromParent(); this.cover.dispose(); this.rings.dispose(); this.blocks.dispose(); this.edge.dispose(); for (const r of this.roads()) r.dispose(); for (const m of Object.values(this.mats)) m.dispose(); }
}
