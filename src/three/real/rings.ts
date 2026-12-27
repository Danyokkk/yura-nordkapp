// The shape of the ground around him: squares inside each other, every one twice as coarse as the one before, with the measured heights.
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three';
import { lite } from '../gl.ts';
import { task } from '../prepare.ts';

/** cells along the side of a square (a multiple of four), size of the finest cell, number of squares */
const N = lite ? 48 : 64, CELL = lite ? 3 : 2, RINGS = lite ? 8 : 9;
/** height of the ground for a square with cells of this size, metres */
export type Shape = (x: number, z: number, cell: number) => number;

interface Ring { m: Mesh; cell: number; cx: number; cz: number; stale: boolean; /** the hole for the finer square, in cells */ hx: number; hz: number }
export class Rings {
  root = new Group(); private rings: Ring[] = []; private shape: Shape; private busy = false; private at = { x: 0, z: 0 }; private hs = new Float32Array((N + 3) ** 2);
  constructor(mat: Material, shape: Shape) {
    this.shape = shape;
    for (let k = 0; k < RINGS; k++) {
      const g = new BufferGeometry(), n = (N + 1) ** 2, m = new Mesh(g, mat);
      g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
      g.setIndex(new BufferAttribute(new Uint16Array(N * N * 6), 1)); g.setDrawRange(0, 0); g.boundingSphere = new Sphere(new Vector3(), 1e6);
      m.receiveShadow = true; m.visible = false; this.root.add(m); this.rings.push({ m, cell: CELL * 2 ** k, cx: NaN, cz: NaN, stale: true, hx: NaN, hz: NaN });
    }
  }
  /** how far the ground reaches, metres */
  get far(): number { return (N / 2) * CELL * 2 ** (RINGS - 1); }
  /** the heights have changed */
  touch(): void { for (const r of this.rings) r.stale = true; }
  private fill(r: Ring): void {
    const { cell, cx, cz } = r, g = r.m.geometry, P = g.attributes.position.array as Float32Array, Q = g.attributes.normal.array as Float32Array, U = g.attributes.uv.array as Float32Array, w = N + 3, h = this.hs, x0 = cx - (N / 2) * cell, z0 = cz - (N / 2) * cell, last = this.rings[this.rings.length - 1] === r;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) h[j * w + i] = this.shape(x0 + (i - 1) * cell, z0 + (j - 1) * cell, cell);
    // along its edge it takes the heights of the coarser square, so that no gap opens between them
    if (!last) for (let q = 0; q <= N; q += 2) for (const [i, j] of [[q, 0], [q, N], [0, q], [N, q]]) h[(j + 1) * w + i + 1] = this.shape(x0 + i * cell, z0 + j * cell, cell * 2);
    if (!last) for (let q = 1; q < N; q += 2) { for (const j of [0, N]) h[(j + 1) * w + q + 1] = (h[(j + 1) * w + q] + h[(j + 1) * w + q + 2]) / 2; for (const i of [0, N]) h[(q + 1) * w + i + 1] = (h[q * w + i + 1] + h[(q + 2) * w + i + 1]) / 2; }
    for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) {
      const o = (j + 1) * w + i + 1, sx = (h[o + 1] - h[o - 1]) / (2 * cell), sz = (h[o + w] - h[o - w]) / (2 * cell), l = 1 / Math.hypot(sx, 1, sz);
      P[k * 3] = (i - N / 2) * cell; P[k * 3 + 1] = h[o]; P[k * 3 + 2] = (j - N / 2) * cell; Q[k * 3] = -sx * l; Q[k * 3 + 1] = l; Q[k * 3 + 2] = -sz * l; U[k * 2] = x0 + i * cell; U[k * 2 + 1] = z0 + j * cell;
    }
    r.m.position.set(cx, 0, cz); for (const n of ['position', 'normal', 'uv']) g.attributes[n].needsUpdate = true; r.stale = false; r.m.visible = true;
  }
  /** the triangles; a hole where the finer square lies */
  private weave(r: Ring, inner: Ring | undefined): void {
    const q = N / 4, hx = inner ? Math.round((inner.cx - r.cx) / r.cell) + N / 2 - q : -9e3, hz = inner ? Math.round((inner.cz - r.cz) / r.cell) + N / 2 - q : -9e3; if (hx === r.hx && hz === r.hz) return;
    r.hx = hx; r.hz = hz; const g = r.m.geometry, I = g.index!.array as Uint16Array, w = N + 1; let n = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      if (i >= hx && i < hx + 2 * q && j >= hz && j < hz + 2 * q) continue;
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if ((i + j) & 1) { I[n++] = a; I[n++] = c; I[n++] = b; I[n++] = b; I[n++] = c; I[n++] = d; } else { I[n++] = a; I[n++] = c; I[n++] = d; I[n++] = a; I[n++] = d; I[n++] = b; }
    }
    g.setDrawRange(0, n); g.index!.needsUpdate = true;
  }
  /** Follows him. In one go when he is there for the first time, later in portions between two pictures. */
  async move(x: number, z: number): Promise<void> {
    this.at = { x, z }; if (this.busy) return; this.busy = true;
    try {
      for (let guard = 0; guard < 4; guard++) {
        // from outside to inside: a square never leaves the hole of the next one
        const todo = this.rings.filter((r) => r.stale || Number.isNaN(r.cx) || Math.max(Math.abs(this.at.x - r.cx), Math.abs(this.at.z - r.cz)) > r.cell * (N / 10));
        if (!todo.length) break;
        let t = performance.now(); const ready: Ring[] = [];
        for (const r of todo.reverse()) { const s = 2 * r.cell; r.cx = Math.round(this.at.x / s) * s; r.cz = Math.round(this.at.z / s) * s; this.fill(r); ready.push(r); if (performance.now() - t > 6) { this.seam(); await task(); t = performance.now(); } }
        this.seam();
      }
    } finally { this.busy = false; }
  }
  private seam(): void { this.rings.forEach((r, k) => this.weave(r, this.rings[k - 1])); }
  dispose(): void { for (const r of this.rings) r.m.geometry.dispose(); }
}
