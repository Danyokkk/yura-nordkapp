// The trees that really stand along the road in the north, grown from code: downy birch, the low mountain birch with several stems, pine.
// The same branches make the model for close by and, drawn as a picture, the tree in the distance.
import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, UnsignedByteType, type IUniform, type Vector3 } from 'three';
import { lite } from './gl.ts';
import { rng, noiseTex } from './noise.ts';
import { task } from './prepare.ts';
import { lying } from './thaw.ts';

export type Kind = 'birch' | 'bush' | 'pine';
type V = [number, number, number];
interface Limb { p: V[]; r: number[]; level: number }
interface Form {
  h: number; stems: number; /** stem radius */ rad: number; /** how far up the stem is bare */ bare: number; /** length of the branches at this height of the stem */ crown: (t: number) => number;
  // by level: stem, branch, side branch, twig, fine twig
  seg: number[]; wild: number[]; up: number[]; kids: number[]; ratio: number[]; angle: number[];
}
const FORMS: Record<Kind, Form> = {
  birch: { h: 8.6, stems: 1, rad: 0.085, bare: 0.2, crown: (t) => 1.02 - ((t - 0.42) / 0.66) ** 2, seg: [10, 4, 3, 3, 2], wild: [0.13, 0.3, 0.45, 0.5, 0.6], up: [0.1, 0.05, 0.0, -0.05, -0.1], kids: [3.3, 2.1, 2.0, 1.8], ratio: [0.27, 0.5, 0.5, 0.52], angle: [0.85, 0.75, 0.7, 0.7] },
  bush: { h: 4.7, stems: 5, rad: 0.047, bare: 0.2, crown: (t) => 1.05 - ((t - 0.5) / 0.72) ** 2, seg: [7, 4, 3, 3, 2], wild: [0.3, 0.42, 0.55, 0.6, 0.7], up: [0.09, 0.07, 0.03, 0, -0.04], kids: [1.9, 1.9, 2.0, 1.7], ratio: [0.31, 0.5, 0.5, 0.5], angle: [0.85, 0.8, 0.75, 0.75] },
  pine: { h: 11.6, stems: 1, rad: 0.145, bare: 0.38, crown: (t) => 1.06 - ((t - 0.6) / 0.52) ** 2, seg: [9, 3, 2], wild: [0.07, 0.3, 0.4], up: [0.08, 0.1, 0.16], kids: [3.9, 2.5], ratio: [0.18, 0.46], angle: [1.3, 0.75] },
};
/** the last level that grows */
const LAST: Record<Kind, number> = { birch: 4, bush: 4, pine: 2 };

const unit = (v: V): V => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** two directions square to this one */
const frame = (d: V): [V, V] => { const p = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); return [p, cross(d, p)]; };
/** leaves d at this angle, to the side az */
function side(d: V, ang: number, az: number): V { const [p, q] = frame(d), c = Math.cos(ang), s = Math.sin(ang), x = Math.cos(az) * s, y = Math.sin(az) * s; return [d[0] * c + p[0] * x + q[0] * y, d[1] * c + p[1] * x + q[1] * y, d[2] * c + p[2] * x + q[2] * y]; }

function limb(out: Limb[], r: () => number, f: Form, p: V, d: V, len: number, rad: number, level: number, last: number): void {
  const n = f.seg[level], pts: V[] = [p], rs = [rad], w = f.wild[level]; let q = d, a = p, az = r() * 6.283;
  for (let i = 0; i < n; i++) {
    const t = (i + 1) / n; q = unit([q[0] + (r() - 0.5) * w, q[1] + (r() - 0.5) * w + f.up[level], q[2] + (r() - 0.5) * w]);
    const b: V = [a[0] + (q[0] * len) / n, a[1] + (q[1] * len) / n, a[2] + (q[2] * len) / n], rb = rad * (1 - 0.86 * t);
    if (level < last && t > (level ? 0.2 : f.bare)) for (let k = f.kids[level]; r() < k; k--) {
      const e = r(), at: V = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e]; az += 2.4 + (r() - 0.5) * 0.9; // branches go round the stem
      const l = len * f.ratio[level] * (level ? 1.05 - 0.5 * t : Math.max(0.16, f.crown(t))) * (0.72 + 0.5 * r());
      limb(out, r, f, at, side(q, f.angle[level] * (0.78 + 0.44 * r()) * (level ? 1 : 1.12 - 0.35 * t), az), l, Math.max(0.0016, rb * (level ? 0.6 : 0.42)), level + 1, last);
    }
    pts.push(b); rs.push(rb); a = b;
  }
  out.push({ p: pts, r: rs, level });
}
function grow(k: Kind, seed: number): Limb[] {
  const f = FORMS[k], r = rng(seed), out: Limb[] = [];
  for (let i = 0; i < f.stems; i++) { const a = (i / f.stems) * 6.283 + r(), l = f.stems > 1 ? 0.16 + 0.42 * r() : 0.03; limb(out, r, f, [Math.cos(a) * 0.12 * +(f.stems > 1), -0.15, Math.sin(a) * 0.12 * +(f.stems > 1)], unit([Math.cos(a) * l, 1, Math.sin(a) * l]), f.h * (f.stems > 1 ? 0.72 + 0.32 * r() : 1), f.rad * (0.8 + 0.4 * r()), 0, LAST[k]); }
  return out;
}

// ---------------------------------------------------------------- pictures
const N = 1024;
/** places in the picture: x, y, width, height. Pine is on the right half, wood in the lower right corner. */
type Cell = [number, number, number, number];
const TREES: Record<Kind, [Cell, Cell]> = { birch: [[0, 0, 256, 512], [256, 0, 256, 512]], pine: [[512, 0, 256, 512], [768, 0, 256, 512]], bush: [[0, 512, 256, 256], [0, 768, 256, 256]] };
const SPRAY: Record<'birch' | 'pine', [Cell, Cell]> = { birch: [[256, 512, 256, 256], [256, 768, 256, 256]], pine: [[512, 512, 256, 256], [512, 768, 256, 256]] };
const BARK: Record<'birch' | 'pine', Cell> = { birch: [784, 512, 64, 512], pine: [880, 512, 64, 512] }, WOOD: Record<'birch' | 'pine', Cell> = { birch: [968, 512, 16, 256], pine: [968, 768, 16, 256] };
/** metres the picture of a whole tree is wide and high */
const SIZE: Record<Kind, [number, number]> = { birch: [4.7, 9.4], pine: [6.5, 13], bush: [5.8, 5.8] };

type Pen = CanvasRenderingContext2D;
/** Branches, the far ones first and darker; m: pixels of a metre. Thin ones are a haze, not lines. */
function strokes(g: Pen, all: Limb[], m: number, x0: number, y0: number, pine: boolean): void {
  const list = all.filter((l) => l.level > 0).sort((a, b) => a.p[1][2] - b.p[1][2]).concat(all.filter((l) => l.level === 0)), n = list.length; g.lineCap = 'round'; g.lineJoin = 'round';
  for (let i = 0; i < n; ) {
    const lv = list[i].level, from = i; g.beginPath(); let w = 0;
    // forty twigs at a time: within one stroke they do not add up, between two they do
    for (; i < n && list[i].level === lv && i - from < (lv > 2 ? 40 : 1); i++) { const l = list[i]; if (lv) { l.p.forEach((p, k) => (k ? g.lineTo(x0 + p[0] * m, y0 - p[1] * m) : g.moveTo(x0 + p[0] * m, y0 - p[1] * m))); } w = l.r[0] * 1.3 * m; }
    const deep = from / n, c = pine ? [92 + 40 * deep, 66 + 22 * deep, 50 + 12 * deep] : lv > 1 ? [66 + 34 * deep, 48 + 24 * deep, 46 + 20 * deep] : [96 + 50 * deep, 84 + 46 * deep, 78 + 44 * deep];
    if (lv) { g.globalAlpha = Math.min(1, Math.max(0.2, w / 0.8)); g.strokeStyle = `rgb(${c.map(Math.round).join()})`; g.lineWidth = Math.max(0.8, w); g.stroke(); continue; }
    g.globalAlpha = 1; const l = list[from]; for (let k = 1; k < l.p.length; k++) { // the stem gets thinner
      const [a, b] = [l.p[k - 1], l.p[k]], t = k / l.p.length; g.strokeStyle = pine ? `rgb(${Math.round(100 + 56 * t)},${Math.round(82 + 22 * t)},${Math.round(69 + 5 * t)})` : `rgb(${Math.round(208 - 66 * t)},${Math.round(204 - 70 * t)},${Math.round(197 - 70 * t)})`;
      g.lineWidth = Math.max(1, (l.r[k - 1] + l.r[k]) * m); g.beginPath(); g.moveTo(x0 + a[0] * m, y0 - a[1] * m); g.lineTo(x0 + b[0] * m, y0 - b[1] * m); g.stroke();
    }
  }
  g.globalAlpha = 1;
}
/** Tufts of needles at the ends of the branches, the lower and farther ones first and darker. */
function needles(g: Pen, all: Limb[], r: () => number, m: number, x0: number, y0: number, reach: number, many: number): void {
  const at: [V, V][] = []; for (const l of all) if (l.level > 0) for (let k = l.level === 1 ? l.p.length - 1 : 1; k < l.p.length; k++) at.push([l.p[k], unit([l.p[k][0] - l.p[k - 1][0], l.p[k][1] - l.p[k - 1][1], l.p[k][2] - l.p[k - 1][2]])]);
  at.sort((a, b) => a[0][2] + a[0][1] * 0.25 - (b[0][2] + b[0][1] * 0.25)); g.lineCap = 'butt';
  at.forEach(([p, d], i) => {
    const deep = i / at.length, x = x0 + p[0] * m, y = y0 - p[1] * m;
    for (let pass = 0; pass < 3; pass++) { // shadow, body, light on the upper needles
      g.lineWidth = Math.max(0.75, 0.0055 * m);
      for (let k = 0; k < many; k++) {
        if (k % 7 === 0) { if (k) g.stroke(); const b = (0.5 + 0.5 * deep) * [0.5, 0.85, 1.2][pass] * (0.72 + 0.56 * r()); g.strokeStyle = `rgb(${Math.round(62 * b)},${Math.round(80 * b)},${Math.round(56 * b)})`; g.beginPath(); } // a few needles at a time, each lot in its own light
        const a = r() * 6.283, l = reach * (0.6 + 0.5 * r()) * m * (pass === 2 ? 0.8 : 1), nx = Math.cos(a) + d[0] * 0.8, ny = Math.sin(a) + d[1] * 0.8 + (pass === 2 ? 0.9 : 0.25), q = Math.hypot(nx, ny) || 1; g.moveTo(x, y); g.lineTo(x + (nx / q) * l, y - (ny / q) * l); }
      g.stroke();
    }
  });
}
function bark(g: Pen, [x, y, w, h]: Cell, pine: boolean, r: () => number): void {
  for (let k = 0; k < h; k += 2) { const t = 1 - k / h, n = r() * 16 - 8; g.fillStyle = pine ? `rgb(${Math.round(92 + 66 * Math.min(1, t * 1.6) + n)},${Math.round(77 + 27 * Math.min(1, t * 1.6) + n)},${Math.round(66 + 8 * t + n)})` : `rgb(${Math.round(222 - 56 * t * t + n)},${Math.round(218 - 60 * t * t + n)},${Math.round(210 - 62 * t * t + n)})`; g.fillRect(x, y + k, w, 2); }
  for (let i = 0; i < (pine ? 420 : 190); i++) { // plates of the pine, dark lines of the birch
    const t = r(), px = x + r() * w, py = y + h * (1 - t); g.fillStyle = pine ? `rgba(40,30,26,${0.16 + 0.3 * (1 - t)})` : `rgba(38,34,32,${0.35 + 0.5 * r()})`;
    if (pine) g.fillRect(px, py, 1 + 2 * r(), 3 + 9 * r()); else g.fillRect(px, py, 4 + 16 * r() ** 2, 0.8 + 1.4 * r());
  }
  if (!pine) for (let i = 0; i < 60; i++) { const t = r() ** 2 * 0.2; g.fillStyle = `rgba(46,42,40,${0.5 * (1 - t * 5)})`; g.fillRect(x + r() * w, y + h * (1 - t), 3 + 9 * r(), 4 + 12 * r()); } // old bark at the foot
}
/** a side branch lying flat, for the cards of the model close by; returns how wide and high the picture is, for a branch one metre long */
function spray(g: Pen, k: 'birch' | 'pine', [x, y, w, h]: Cell, seed: number): [number, number] {
  const f = FORMS[k], r = rng(seed), all: Limb[] = []; limb(all, r, { ...f, seg: k === 'pine' ? [4, 5, 3] : [0, 0, 7, 5, 3], wild: f.wild.map((a) => a * 0.6), up: f.up.map(() => 0), kids: k === 'pine' ? [0, 2.4] : [0, 0, 3.1, 2.5], ratio: [0, 0.42, 0.46, 0.4] }, [0, 0, 0], [0, 1, 0], 1, 0.008, k === 'pine' ? 1 : 2, LAST[k]);
  for (const l of all) for (const p of l.p) p[2] *= 0.2; const wide = k === 'pine' ? 1.25 : 1.15, high = k === 'pine' ? 1.3 : 1.24, m = Math.min((w - 6) / wide, (h - 6) / high);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); strokes(g, all.map((l) => ({ ...l, level: Math.max(1, l.level) })), m, x + w / 2, y + h - 3, k === 'pine'); if (k === 'pine') needles(g, all, r, m, x + w / 2, y + h - 3, 0.15, 64); g.restore();
  return [w / m, h / m];
}
/** Transparent points take the colour of what is drawn in their place: small copies of the picture keep it at the edges. */
function fill(px: Uint8ClampedArray, [x, y, w, h]: Cell): void {
  const s = [0, 0, 0]; let n = 0; for (let j = y; j < y + h; j += 2) for (let i = x; i < x + w; i += 2) { const o = (j * N + i) * 4, a = px[o + 3]; if (a > 40) { s[0] += px[o] * a; s[1] += px[o + 1] * a; s[2] += px[o + 2] * a; n += a; } }
  if (n) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = (j * N + i) * 4, a = px[o + 3]; if (a < 40) { const k = a / 40; for (let c = 0; c < 3; c++) px[o + c] = px[o + c] * k + (s[c] / n) * (1 - k); } }
}

// ---------------------------------------------------------------- models
class Build {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; ix: number[] = [];
  private put(p: V, n: V, c: Cell, s: number, t: number): number { this.pos.push(...p); this.nor.push(...n); this.uv.push((c[0] + c[2] * s) / N, (c[1] + c[3] * (1 - t)) / N); return this.pos.length / 3 - 1; }
  /** round wood; up: from which to which height of the cell its picture goes */
  tube(l: Limb, sides: number, c: Cell, every = 1): void {
    const at = l.p.map((_, i) => i).filter((i) => i % every === 0 || i === l.p.length - 1); let was: number[] = [];
    at.forEach((i, k) => {
      const p = l.p[i], d = unit([l.p[Math.min(l.p.length - 1, i + 1)][0] - l.p[Math.max(0, i - 1)][0], l.p[Math.min(l.p.length - 1, i + 1)][1] - l.p[Math.max(0, i - 1)][1], l.p[Math.min(l.p.length - 1, i + 1)][2] - l.p[Math.max(0, i - 1)][2]]), [a, b] = frame(d), now: number[] = [];
      for (let s = 0; s <= sides; s++) { const w = (s / sides) * 6.283, n: V = [a[0] * Math.cos(w) + b[0] * Math.sin(w), a[1] * Math.cos(w) + b[1] * Math.sin(w), a[2] * Math.cos(w) + b[2] * Math.sin(w)], r = l.r[i]; now.push(this.put([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, c, 0.2 + (0.6 * s) / sides, 0.02 + (0.96 * i) / (l.p.length - 1))); }
      if (k) for (let s = 0; s < sides; s++) this.ix.push(was[s], now[s], was[s + 1], was[s + 1], now[s], now[s + 1]); was = now;
    });
  }
  /** a picture that grows out of p along d */
  card(p: V, d: V, az: number, w: number, h: number, c: Cell, mid: number, flip: boolean): void {
    const [a, b] = frame(d), s: V = [a[0] * Math.cos(az) + b[0] * Math.sin(az), a[1] * Math.cos(az) + b[1] * Math.sin(az), a[2] * Math.cos(az) + b[2] * Math.sin(az)], v: number[] = [];
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { const q: V = [p[0] + s[0] * w * x + d[0] * h * y, p[1] + s[1] * w * x + d[1] * h * y, p[2] + s[2] * w * x + d[2] * h * y]; v.push(this.put(q, unit([q[0], (q[1] - mid) * 0.6 + 1.1, q[2]]), c, flip ? 0.5 - x : 0.5 + x, y)); } // lit like one round crown
    this.ix.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  }
  done(): BufferGeometry { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2)); g.setIndex(this.ix); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
function model(k: Kind, all: Limb[], size: [number, number][]): BufferGeometry {
  const b = new Build(), r = rng(5), of = k === 'pine' ? 'pine' : 'birch', mid = FORMS[k].h * 0.6;
  for (const l of all) {
    if (l.level === 0) { b.tube(l, k === 'bush' ? 4 : 6, BARK[of], k === 'bush' ? 2 : 1); if (k !== 'pine') tip(l, 0.9); }
    else if (l.level === 1) { b.tube(l, 3, WOOD[of], k === 'bush' ? 4 : 2); tip(l, k === 'pine' ? 0.62 : 0.7); }
    else if (l.level === 2 && (!lite || r() < 0.55)) { const a = l.p[0], e = l.p[l.p.length - 1], len = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]), d = unit([e[0] - a[0], e[1] - a[1], e[2] - a[2]]), v = r() < 0.5 ? 0 : 1, s = len * (k === 'pine' ? 1.25 : 1.15) * (lite ? 1.3 : 1), az = r() * 6.283; for (let n = 0; n < (k === 'pine' && !lite ? 2 : 1); n++) b.card(a, d, az + n * 1.57, size[v][0] * s, size[v][1] * s, SPRAY[of][v], mid, r() < 0.5); }
  }
  /** the end of a branch has twigs too */
  function tip(l: Limb, s: number): void { const n = l.p.length, a = l.p[n - 2], e = l.p[n - 1], d = unit([e[0] - a[0], e[1] - a[1], e[2] - a[2]]), len = Math.min(1.1, Math.hypot(e[0] - l.p[0][0], e[1] - l.p[0][1], e[2] - l.p[0][2]) * s), v = r() < 0.5 ? 0 : 1; for (let i = 0; i < (k === 'pine' ? 2 : 1); i++) b.card(a, d, r() * 6.283, size[v][0] * len, size[v][1] * len, SPRAY[of][v], mid, r() < 0.5); }
  return b.done();
}
/** two pictures that cross, one metre wide and high; which tree they show comes with each of them */
function sheets(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ix: number[] = [];
  for (const [a, b] of [[1, 0], [0, 1]]) { const o = pos.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x * a, y, x * b); nor.push(...unit([x * a * 1.3, 0.55 + 0.6 * y, x * b * 1.3])); uv.push(x + 0.5, 1 - y); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(ix); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- material
/** cut: for the pictures in the distance: x, z and radius of the circle in which full models stand */
function material(map: DataTexture, sway: IUniform<number>, cut?: IUniform<Vector3>): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map, roughness: 0.92, side: DoubleSide, alphaTest: 0.4 }); mat.alphaToCoverage = true; mat.userData.windy = true;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSway: sway, uLoad: lying.load, uN: { value: noiseTex() }, ...(cut ? { uCut: cut } : {}) });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uSway; varying vec2 vTree; ${cut ? 'attribute vec4 aCell; uniform vec3 uCut;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${cut ? 'vMapUv = aCell.xy + uv * aCell.zw;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vTree = vec2(0.);
#ifdef USE_INSTANCING
{ vTree = instanceMatrix[3].xz * .37; float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .37, y = position.y${cut ? ' * 7.' : ''}, k = y * y * .0014${cut ? ' / max(.5, length(instanceMatrix[0].xyz))' : ''}; transformed.x += sin(uSway + ph) * k; transformed.z += cos(uSway * .83 + ph * 1.7) * k * .7; }
#endif`)
      .replace('#include <project_vertex>', `${cut ? '#ifdef USE_INSTANCING\nif (distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xz, uCut.xy) < uCut.z) transformed *= 0.; // a full model stands here\n#endif\n' : ''}#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTree; uniform float uLoad; uniform sampler2D uN;')
      .replace('#include <map_fragment>', `
{ vec4 t = texture2D(map, vMapUv); vec2 q = vMapUv + vTree; float l = dot(t.rgb, vec3(.3, .59, .11));
  if (vMapUv.x > .76 && vMapUv.y > .5) { t.a = 1.; t.rgb = mix(t.rgb, vec3(.80, .84, .90), smoothstep(.55, .95, uLoad * (.3 + .9 * texture2D(uN, q * vec2(5., 2.)).r)) * (vMapUv.x > .85 ? .34 : .5)); } // snow the wind has pressed against the stem
  else {
    vec2 e = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * ${N}.; t.a = min(1., t.a * (1.15 + .22 * max(0., log2(max(e.x, e.y)))) * (1. + .35 * uLoad)); // thin twigs stay visible far away
    if (vMapUv.x < .5) t.rgb = mix(t.rgb, vec3(.50, .53, .58), clamp(uLoad * (.15 + .95 * texture2D(uN, q * vec2(2.3, 1.9)).r), 0., .8)); // frost and snow on the twigs of the birch
    else { float m = texture2D(uN, q * vec2(9., 7.)).r * .6 + texture2D(uN, q * vec2(31., 23.)).g * .4; t.rgb = mix(t.rgb, vec3(.62, .66, .72), smoothstep(-.12, .12, uLoad * 1.05 - .12 - m) * (.12 + .84 * smoothstep(.016, .085, l))); } // the pine carries it in lumps, on the needles that look up
  }
  diffuseColor *= t; }`)
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .07) discard;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection; // a crown is lit the same from both sides of the picture');
  };
  mat.customProgramCacheKey = () => (cut ? 'grove-far' : 'grove'); return mat;
}

export interface Grove { near: Record<Kind, BufferGeometry>; mat: MeshStandardMaterial; sheets: BufferGeometry; far: (cut: IUniform<Vector3>) => MeshStandardMaterial }
let made: Promise<Grove> | null = null;
/** Grown once, in portions, so that nothing on the page waits for it. */
export const grove = (sway: IUniform<number>): Promise<Grove> => (made ??= plant(sway));
/** the place of a tree in the picture, for each one in the distance: u, v, width, height; and its width and height in metres */
export function sheet(k: Kind, second: boolean): { cell: Cell; w: number; h: number } { const c = TREES[k][+second]; return { cell: [c[0] / N, c[1] / N, c[2] / N, c[3] / N], w: SIZE[k][0], h: SIZE[k][1] }; }
async function plant(sway: IUniform<number>): Promise<Grove> {
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true })!, near = {} as Record<Kind, BufferGeometry>, r = rng(3);
  bark(g, BARK.birch, false, r); bark(g, BARK.pine, true, r); g.fillStyle = '#6b5a53'; g.fillRect(960, 512, 32, 256); g.fillStyle = '#8a5a40'; g.fillRect(960, 768, 32, 256);
  const size = { birch: SPRAY.birch.map((c, i) => spray(g, 'birch', c, 21 + i)), pine: SPRAY.pine.map((c, i) => spray(g, 'pine', c, 31 + i)) }; await task();
  for (const k of ['birch', 'bush', 'pine'] as const) for (const v of [0, 1] as const) {
    const all = grow(k, { birch: 4, bush: 9, pine: 12 }[k] + v * 40), [x, y, w, h] = TREES[k][v], m = Math.min(w / SIZE[k][0], h / SIZE[k][1]);
    g.save(); g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip(); strokes(g, all, m, x + w / 2, y + h, k === 'pine'); if (k === 'pine') needles(g, all, rng(77 + v), m, x + w / 2, y + h, 0.22, 20); g.restore();
    if (!v) near[k] = model(k, all, size[k === 'pine' ? 'pine' : 'birch']); await task();
  }
  const px = g.getImageData(0, 0, N, N).data; for (const c of [...Object.values(TREES).flat(), ...Object.values(SPRAY).flat()] as Cell[]) fill(px, c);
  const map = new DataTexture(px, N, N, RGBAFormat, UnsignedByteType); map.colorSpace = SRGBColorSpace; map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  return { near, mat: material(map, sway), sheets: sheets(), far: (cut) => material(map, sway, cut) };
}
