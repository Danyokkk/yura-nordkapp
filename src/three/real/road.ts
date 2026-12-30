// A real road as a surface: its line from the map, its height and slope from the measured ground, its shoulders, snow banks and the places where other roads join.
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from 'three';
import { smooth } from '../../core/frame.ts';
import { STEP, along, project, type Course, type Way } from '../../core/course.ts';
import { lite } from '../gl.ts';
import { fbm } from '../noise.ts';
import { task } from '../prepare.ts';
import { lying } from '../thaw.ts';

/** height of the bare ground, metres */
export type Bare = (x: number, z: number) => number;
/** columns of the surface, metres from the edge of the asphalt outwards */
const OUT = lite ? [0, 0.35, 1.05, 1.6, 2.1, 2.7, 3.8, 5.6, 7.4] : [0, 0.3, 0.7, 1.05, 1.35, 1.65, 1.95, 2.3, 2.75, 3.4, 4.4, 5.7, 7.4], IN = lite ? [0, 0.55] : [0, 0.3, 0.6, 0.85];
/** up to here the ground beside the road belongs to its surface */
export const WIDE = 7.4;
/** points of the line in one piece of the surface, and how far it is built, metres */
const PIECE = 48, AHEAD = lite ? 620 : 1300, BEHIND = lite ? 200 : 420, SKIP = lite ? 2 : 1;
const CELL = 16, key = (x: number, z: number): number => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768;

/** The other carriageway shows the same tracks where it has become one with his road. Its metres count from far away, so his footprints are not on it too; the pictures on the road repeat every 960 m. */
const ASIDE = 3840;
/** metres before the end of the other carriageway where his road takes over its whole width again */
const OVER = 4;
/** the columns follow the snow bank around the lay-by */
const wider = (o: number, bay: number): number => (bay ? o + bay * smooth(0.3, 1.05, o) * (1 - smooth(2.3, WIDE, o)) : o);

export interface Spot { /** metres along, metres to the left of its centre */ s: number; d: number; half: number }
export class Road {
  c: Course; root = new Group();
  /** height of the middle and slope to the side, at every point */
  y: Float32Array; tilt: Float32Array;
  /** how far its surface may reach to the left and to the right before the other carriageway begins; and how much of a snow bank stands there */
  room: [Float32Array, Float32Array]; bank: [Float32Array, Float32Array]; /** 1 where another road comes in on that side */ mouth: [Float32Array, Float32Array];
  /** 1: a bridge, 2: a short tunnel, it lies in a cutting */
  deck: Uint8Array;
  /** added to the metres along, so that the lines on the asphalt do not jump when the road is laid anew */
  base = 0;
  /** his road, when this is the other carriageway beside it; the metres along his road at every point, and how far to the left of it that point lies */
  twin: Road | null; lead = new Float32Array(0); private off = new Float32Array(0);
  /** metres between the middle of this road and of the other carriageway */
  private apart: Float32Array;
  /** metres along to the place where he stands: the snow bank makes room for him there; far away when he does not stand */
  private stop = -1e6; private stale = new Set<number>();
  private cells = new Map<number, number[]>(); private bare: Bare; private mat: Material; private parts = new Map<number, Mesh>();
  constructor(c: Course, bare: Bare, mat: Material, twin: Road | null = null) {
    this.c = c; this.bare = bare; this.mat = mat; this.twin = twin; const n = c.n; if (twin) this.flow(twin);
    this.y = new Float32Array(n); this.tilt = new Float32Array(n); this.deck = new Uint8Array(n);
    this.room = [new Float32Array(n).fill(99), new Float32Array(n).fill(99)]; this.bank = [new Float32Array(n).fill(1), new Float32Array(n).fill(1)]; this.mouth = [new Float32Array(n), new Float32Array(n)]; this.apart = new Float32Array(n).fill(99);
    for (let i = 0; i < n; i++) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = key(c.x[i] + a * CELL, c.z[i] + b * CELL), l = this.cells.get(k); if (l) l.push(i); else this.cells.set(k, [i]); }
    this.level();
  }
  /** The other carriageway flows into his road: over the last metres its line becomes the line of that road. From end to end it knows the metres along it. */
  private flow(t: Road): void {
    const c = this.c, n = c.n, lead = (this.lead = new Float32Array(n).fill(NaN)), off = (this.off = new Float32Array(n).fill(99)), [a, b] = c.tail;
    for (let i = 0; i < n; i++) {
      const q = t.find(c.x[i], c.z[i], 15.9); if (!q) continue; lead[i] = q.s; off[i] = q.d;
      const e = Math.min(a ? i * STEP - a : 1e9, b ? (n - 1 - i) * STEP - b : 1e9), w = 1 - smooth(-8, 10, e); if (w <= 0) continue; // e: metres to the place where the two become one, below 0 behind it
      const p = t.at(q.s); c.x[i] += (p.x - c.x[i]) * w; c.z[i] += (p.z - c.z[i]) * w; c.half[i] += (p.half - c.half[i]) * w; off[i] *= 1 - w;
    }
    for (const i of [0, n - 1]) if (Number.isNaN(lead[i])) lead[i] = project(t.c, c.x[i], c.z[i]).s;
    for (let i = 1, k = 0; i < n; i++) if (!Number.isNaN(lead[i])) { for (let j = k + 1; j < i; j++) lead[j] = lead[k] + ((lead[i] - lead[k]) * (j - k)) / (i - k); k = i; }
    // around islands the nearest place of his road jumps back and forth: here it goes steadily backwards, so that a car can follow it
    const pool: [number, number][] = []; for (let i = 0; i < n; i++) { let v = -lead[i] - 0.4 * STEP * i, m = 1; while (pool.length && pool[pool.length - 1][0] > v) { const [a, k] = pool.pop()!; v = (v * m + a * k) / (m + k); m += k; } pool.push([v, m]); }
    let at = 0; const even = new Float32Array(n); for (const [v, m] of pool) for (let k = 0; k < m; k++, at++) even[at] = -v - 0.4 * STEP * at;
    for (let i = 0; i < n; i++) { const r = Math.min(6, i, n - 1 - i); let s = 0; for (let k = -r; k <= r; k++) s += even[i + k]; lead[i] = s / (2 * r + 1); }
  }
  /** The place on the other carriageway beside a place of his road, metres along it; below 0: it does not reach there. */
  facing(s: number): number { const l = this.lead, n = l.length; if (s > l[0] || s < l[n - 1]) return -1; let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l[m] > s) a = m; else b = m; } return (a + (l[a] - s) / (l[a] - l[b] || 1)) * STEP; }
  /** 0..1: how much of a second lane in his direction there is; it begins and ends over fifty metres */
  second(s: number): number { const c = this.c; let n = 0; for (let k = -5; k <= 5; k++) { const i = Math.max(0, Math.min(c.n - 1, Math.round(s / STEP + k * 2.5))); if (c.ways[c.way[i]].one && c.half[i] > 2.95) n++; } return smooth(0, 11, n); }
  /** metres that the pictures on the road and its snow banks go by */
  private run(s: number): number { return this.twin ? this.mix(this.lead, s) + this.twin.base : s + this.base; }
  /** direction to the left of the road at a point */
  private left(i: number): [number, number] { const c = this.c, a = Math.max(0, i - 1), b = Math.min(c.n - 1, i + 1), dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; }
  /** Clears the snow for somebody who stands here and waits for a lift. */
  halt(s: number): void { if (Math.abs(s - this.stop) < 0.5) return; for (const q of [this.stop, s]) for (let k = Math.floor((q - 20) / STEP / PIECE); k <= Math.floor((q + 20) / STEP / PIECE); k++) this.stale.add(k); this.stop = s; }
  /** metres by which the snow bank steps back there, on the right side only */
  bay(s: number, d: number): number { const e = Math.abs(s - this.stop); return d > 0 || e > 19 ? 0 : 3.2 * (1 - smooth(9, 19, e)); }
  /** takes the height from the measured ground; bridges go straight from one end to the other */
  level(): void {
    const c = this.c, n = c.n, y = new Float32Array(n), t = new Float32Array(n), was = this.y.slice();
    for (let i = 0; i < n; i++) {
      const [lx, lz] = this.left(i), h = c.half[i] - 0.4, a = this.bare(c.x[i] + lx * h, c.z[i] + lz * h), b = this.bare(c.x[i] - lx * h, c.z[i] - lz * h), m = this.bare(c.x[i], c.z[i]);
      y[i] = (a + b + m) / 3; t[i] = Math.max(-0.07, Math.min(0.07, (a - b) / (2 * h))); const over = c.ways[c.way[i]].over; this.deck[i] = over === 'bridge' ? 1 : over ? 2 : 0;
    }
    for (let i = 0; i < n; i++) if (this.deck[i]) {
      let j = i; while (j < n && this.deck[j]) j++;
      const a = Math.max(0, i - 4), b = Math.min(n - 1, j + 3), ya = i ? y[a] : y[b], yb = j < n ? y[b] : ya; for (let k = a; k <= b; k++) { y[k] = ya + ((yb - ya) * (k - a)) / Math.max(1, b - a); t[k] *= 0.2; } i = j;
    }
    if (c.gate) { // the road runs level into the hill, the measured ground climbs over the mouth of the tunnel
      const k = Math.max(0, n - 1 - 26), k0 = Math.max(0, k - 50), up = k > k0 ? Math.max(-0.06, Math.min(0.06, (y[k] - y[k0]) / (k - k0) / STEP)) : 0; for (let i = k + 1; i < n; i++) { y[i] = Math.min(y[i], y[k] + up * (i - k) * STEP); t[i] *= 0.3; }
    }
    // small bumps of the measurement go, hills and bends stay
    const R = 9; for (let i = 0; i < n; i++) { let s = 0, q = 0, w = 0; for (let k = -R; k <= R; k++) { const j = Math.max(0, Math.min(n - 1, i + k)), g = 1 - Math.abs(k) / (R + 1); s += y[j] * g; q += t[j] * g; w += g; } this.y[i] = s / w; this.tilt[i] = q / w;
      if (this.twin && this.off[i] < 99) { const o = this.twin, m = this.lead[i], d = this.off[i], near = 1 - smooth(3.5, 10, Math.abs(d) - c.half[i] - c.half[i]), l = o.lean(m); this.y[i] += (o.mid(m) + l * d - this.y[i]) * near; this.tilt[i] += (-l - this.tilt[i]) * near; } // close to each other both lie in one plane
      if (Math.abs(this.y[i] - was[i]) > 0.03) this.stale.add(Math.floor(i / PIECE)); }
  }
  /** Where a point lies beside this road; null when it is further away than `far` from its centre. */
  find(x: number, z: number, far: number): Spot | null {
    const l = this.cells.get(key(x, z)); if (!l) return null; const c = this.c; let best = 1e9, i = -1;
    for (const k of l) { const d = (c.x[k] - x) ** 2 + (c.z[k] - z) ** 2; if (d < best) { best = d; i = k; } }
    if (best > (far + STEP) ** 2) return null;
    let s = i * STEP, d = Math.sqrt(best), sd = Infinity;
    for (let k = Math.max(0, i - 1); k <= i && k + 1 < c.n; k++) { const dx = c.x[k + 1] - c.x[k], dz = c.z[k + 1] - c.z[k], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - c.x[k]) * dx + (z - c.z[k]) * dz) / l2)), ex = x - c.x[k] - dx * t, ez = z - c.z[k] - dz * t, q = Math.sqrt(ex * ex + ez * ez); if (q < sd) { sd = q; s = (k + t) * STEP; d = q * (ex * dz - ez * dx >= 0 ? 1 : -1); } }
    if (Math.abs(d) > far || (s <= 0 || s >= (c.n - 1.01) * STEP) && sd > 0.5 && Math.abs(d) < far) { if (Math.abs(d) > far) return null; const e = s <= 0 ? 0 : c.n - 1; if (Math.hypot(x - c.x[e], z - c.z[e]) > Math.abs(d) + 0.01) return null; }
    return { s, d, half: c.half[Math.min(c.n - 1, Math.round(s / STEP))] };
  }
  /** Nobody waits for a car on a bridge: the nearest place where the snow can make room for him, up to sixty metres on. */
  foot(s: number): number {
    const free = (q: number): boolean => { for (let i = Math.round((q - 10) / STEP); i <= (q + 10) / STEP; i++) if (this.deck[i]) return false; return q > 12 && q < (this.c.n - 8) * STEP; };
    for (let k = 0; k <= 60; k += STEP) for (const q of [s + k, s - k]) if (free(q)) return q; return s;
  }
  /** 0..1: he is on a bridge, with a rail at his elbow; comes and goes over a few steps */
  bridge(s: number): number { let k = 0; const f = Math.max(0, Math.min(this.c.n - 1.001, s / STEP)), i = f | 0, on = (j: number): number => +(this.deck[Math.max(0, Math.min(this.c.n - 1, j))] === 1); for (let j = -2; j <= 2; j++) k += on(i + j) + (on(i + j + 1) - on(i + j)) * (f - i); return Math.min(1, k / 3); }
  private mix(v: Float32Array, s: number): number { const f = Math.max(0, Math.min(this.c.n - 1.001, s / STEP)), i = f | 0; return v[i] + (v[i + 1] - v[i]) * (f - i); }
  /** its surface reaches that far; beyond, the other carriageway begins */
  owns(q: Spot): boolean { return Math.abs(q.d) <= this.mix(this.room[q.d > 0 ? 0 : 1], q.s) + 0.03; }
  /** height of the middle of the road */
  mid(s: number): number { return this.mix(this.y, s); }
  /** how much its left side lies higher, metres per metre */
  lean(s: number): number { return this.mix(this.tilt, s); }
  /** rise per metre along the road */
  rise(s: number): number { return (this.mid(s + 4) - this.mid(s - 4)) / 8; }
  /** Height of its surface d metres to the left of the centre; x, z: the same place on the map. */
  high(s: number, d: number, half: number, x: number, z: number): number {
    const a = Math.abs(d), bay = this.bay(s, d), side = d > 0 ? 0 : 1, plane = this.mid(s) + this.mix(this.tilt, s) * d - this.under(s); let e = a - half; if (e <= 0) return plane + 0.05 * (1 - (a / half) ** 2);
    const room = this.mix(this.room[side], s) - half, deck = this.deck[Math.round(Math.max(0, Math.min(this.c.n - 1, s / STEP)))], n = fbm(((this.twin ? -d : d) + 200) / 9, this.run(s) / 10, 512, 512, 3, 5);
    if (deck === 1) return plane - (e > 1.055 ? 1.1 : 0.02);
    e = Math.max(0, e - bay); const t = smooth(Math.min(0.9, room * 0.3), Math.min(3.2, room), e) * smooth(0.2, 1.6, room), ground = this.bare(x, z) + 0.03;
    return plane * (1 - t) + ground * t + Math.exp(-(((e - 1.9) / 0.62) ** 2)) * (0.34 + 0.5 * n) * Math.min(1, 0.12 + lying.depth.value * 3.4) * this.mix(this.bank[side], s) * smooth(3.2, 4.8, room);
  }
  /** Where his road has taken over again, the end of the other carriageway lies hidden under it. */
  private under(s: number): number { if (!this.twin) return 0; const [a, b] = this.c.tail; return 0.02 * (1 - smooth(OVER, OVER + 6, Math.min(a ? s : 99, b ? (this.c.n - 1) * STEP - s : 99))); }
  /** Another carriageway on its left: each of the two ends where the asphalt of the other is as near as its own. Where they flow together that is in the middle of the road. */
  beside(o: Road): void {
    const c = this.c, last = (o.c.n - 1) * STEP, [ta, tb] = o.c.tail;
    for (let i = 0; i < c.n; i++) {
      const [lx, lz] = this.left(i), h = c.half[i]; let r = h + WIDE, q = o.find(c.x[i] + lx * r, c.z[i] + lz * r, 15.9); if (!q || q.d - q.half >= WIDE || (ta && q.s < OVER) || (tb && q.s > last - OVER)) continue;
      const k = Math.min(o.c.n - 1, Math.round(q.s / STEP)), a = Math.max(0, k - 1), b = Math.min(o.c.n - 1, k + 1); if ((o.c.x[b] - o.c.x[a]) * lz - (o.c.z[b] - o.c.z[a]) * lx < 0) continue; // it goes the same way: that is another road
      for (let n = 0; n < 4 && q; n++) { r = Math.max(0, Math.min(h + WIDE, r - (r - h - q.d + q.half) / 2)); if (n < 3) q = o.find(c.x[i] + lx * r, c.z[i] + lz * r, 15.9); }
      if (!q) continue; this.room[0][i] = Math.min(this.room[0][i], r + 0.06); this.apart[i] = Math.max(0, 2 * r - h + q.half);
    }
  }
  /** Where another road comes in there is no snow bank. */
  join(w: Pick<Way, 'over' | 'half'>, p: ArrayLike<number>): void {
    if (w.over === 'tunnel') return;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz); if (l < 0.1) continue;
      for (let s = 0; s <= l; s += 2) { const q = this.find(p[i] + (dx * s) / l, p[i + 1] + (dz * s) / l, 13); if (!q || Math.abs(q.d) < q.half - 1 || Math.abs(q.d) > q.half + 5) continue; const e = q.d > 0 ? 0 : 1, b = this.bank[e], o = this.mouth[e], r = w.half * 1.95 + 0.8; for (let k = Math.floor((q.s - r - 5) / STEP); k <= Math.ceil((q.s + r + 5) / STEP); k++) if (k >= 0 && k < this.c.n) { const m = Math.abs(k * STEP - q.s); b[k] = Math.min(b[k], smooth(r, r + 5, m)); o[k] = Math.max(o[k], 1 - smooth(r - 3, r + 1, m)); } }
    }
  }

  private piece(k: number): Mesh | null {
    const c = this.c, i0 = k * PIECE, i1 = Math.min(c.n - 1, i0 + PIECE); if (i0 < 0 || i1 - i0 < 2) return null;
    const rows: number[] = []; for (let i = i0; i < i1; i += SKIP) rows.push(i); rows.push(i1);
    const f = this.twin ? -1 : 1, cols = (IN.length + OUT.length) * 2 - 1, n = rows.length * cols, P = new Float32Array(n * 3), Q = new Float32Array(n * 3), U = new Float32Array(n * 2), A = new Float32Array(n * 3), R = new Float32Array(n * 4), x0 = c.x[i0], z0 = c.z[i0], ix: number[] = [], w = IN.length + OUT.length - 1, d = new Float32Array(cols), Y = new Float32Array(cols);
    rows.forEach((i, r) => {
      const [lx, lz] = this.left(i), h = c.half[i], s = i * STEP, cx = c.x[i], cz = c.z[i];
      for (let q = 0; q < cols; q++) { const m = Math.abs(q - w), side = q > w ? 1 : -1, o = m < IN.length ? IN[m] * h : h + wider(OUT[m - IN.length], this.bay(s, -1) * +(side < 0)), lim = this.room[side > 0 ? 0 : 1][i]; d[q] = side * Math.min(o, lim, this.deck[i] === 1 ? h + 1.08 : 99); Y[q] = this.high(s, d[q], h, cx + lx * d[q], cz + lz * d[q]) - (m === w && lim > h + WIDE ? 0.3 : 0); }
      const wall = (q: number): boolean => this.deck[i] === 1 && Math.abs(d[q]) > h + 1.055, up = this.rise(s), m = this.run(s) + (this.twin ? ASIDE : 0), seam = smooth(h + 0.6, h - 0.3, this.room[0][i]) * smooth(0.3, 1.5, this.apart[i]), blank = +(this.apart[i] > 0.12 && this.room[0][i] < h + 0.5); // no line in the middle while the two grow together
      for (let q = 0; q < cols; q++) {
        const v = r * cols + q, a = q && wall(q - 1) === wall(q) ? q - 1 : q, b = q < cols - 1 && wall(q + 1) === wall(q) ? q + 1 : q, dd = d[b] - d[a], sd = Math.abs(dd) > 0.02 ? (Y[b] - Y[a]) / dd : 0, l = 1 / Math.hypot(sd, 1, up), x = cx + lx * d[q], z = cz + lz * d[q];
        P[v * 3] = x - x0; P[v * 3 + 1] = Y[q]; P[v * 3 + 2] = z - z0;
        // slope to the left and along the road, turned into the axes of the map; along is (-lz, lx)
        Q[v * 3] = (-sd * lx + up * lz) * l; Q[v * 3 + 1] = l; Q[v * 3 + 2] = (-sd * lz - up * lx) * l;
        U[v * 2] = d[q] * f; U[v * 2 + 1] = m; A[v * 3] = x; A[v * 3 + 1] = z; A[v * 3 + 2] = blank; R[v * 4] = -lz * f; R[v * 4 + 1] = lx * f; R[v * 4 + 2] = h;
        R[v * 4 + 3] = this.deck[i] === 1 && Math.abs(d[q]) > h + 0.2 ? -1 : Math.max(this.mouth[d[q] > 0 ? 0 : 1][i] * smooth(0.5, 0.98, Math.abs(d[q]) / h), seam * smooth(1.7, 0.3, this.room[0][i] - d[q])); // packed snow where two carriageways grow together
        if (r && q) ix.push(v - cols - 1, v - 1, v - cols, v - cols, v - 1, v);
      }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(Q, 3)); g.setAttribute('uv', new BufferAttribute(U, 2)); g.setAttribute('aP', new BufferAttribute(A, 3)); g.setAttribute('aRoad', new BufferAttribute(R, 4)); g.setIndex(ix); g.computeBoundingSphere();
    const m = new Mesh(g, this.mat); m.position.set(x0, 0, z0); m.receiveShadow = true; m.renderOrder = -1; return m;
  }
  /** Builds the surface around a place and takes down what is far behind. far: metres from him to that place; the other carriageway comes towards him. */
  async lay(s: number, far = 0): Promise<void> {
    const [fore, back] = this.twin ? [BEHIND, AHEAD] : [AHEAD, BEHIND], a = Math.max(0, Math.floor((s - back + far) / STEP / PIECE)), b = Math.floor(Math.min(this.c.n - 2, (s + fore - far) / STEP) / PIECE); let t = performance.now();
    const here = Math.floor(s / STEP / PIECE), todo: number[] = []; for (let k = a; k <= b; k++) if (!this.parts.has(k) || this.stale.has(k)) todo.push(k);
    for (const k of todo.sort((p, q) => Math.abs(p - here) - Math.abs(q - here))) { this.stale.delete(k); const m = this.piece(k), was = this.parts.get(k); if (was) this.drop(k); if (m) { this.parts.set(k, m); this.root.add(m); } if (performance.now() - t > 6) { await task(); t = performance.now(); } }
    for (const k of [...this.parts.keys()]) if (k < a - 1 || k > b + 1) this.drop(k);
  }
  private drop(k: number): void { const m = this.parts.get(k); if (m) { m.geometry.dispose(); this.root.remove(m); this.parts.delete(k); } }
  dispose(): void { for (const k of [...this.parts.keys()]) this.drop(k); this.root.removeFromParent(); }
  /** place and direction s metres from its beginning */
  at(s: number): ReturnType<typeof along> { return along(this.c, s); }
}
