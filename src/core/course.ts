// The road he is on, taken from the lines of the map: where he stands on it, where it leads, and a smooth line through its points.

/** kinds of roads from the biggest to the smallest */
export const CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'track'] as const;
export type Cls = (typeof CLASSES)[number];
export interface Way {
  /** x and z in turn, metres */
  p: Float64Array;
  cls: Cls;
  /** 1: only in the direction of its points, -1: only against it */
  one: -1 | 0 | 1;
  ramp: boolean; paved: boolean; over: '' | 'bridge' | 'tunnel';
  /** half the width of the asphalt, metres */
  half: number;
}
/** half the width of the asphalt, metres; north: the narrower roads of Norway */
export function halfOf(cls: Cls, one: boolean, ramp: boolean, north: boolean): number {
  if (ramp) return 2.7;
  if (cls === 'motorway') return one ? 5.2 : 6;
  if (cls === 'trunk' || cls === 'primary') return one ? 4 : north ? 3.25 : 3.75;
  return { secondary: north ? 3 : 3.3, tertiary: 3, minor: 2.5, service: 1.9, track: 1.4 }[cls];
}

/** metres from the middle of the road to the middle of a lane, as the lines on the asphalt are drawn */
export const laneOf = (half: number): number => (half > 2.95 ? (half - 0.35) / 2 : 0);

export interface Near { way: Way; /** index of the piece and the place on it, 0..1 */ i: number; t: number; x: number; z: number; d: number; /** unit direction of the piece */ ux: number; uz: number }
/** The nearest place on one line. */
export function onto(way: Way, x: number, z: number): Near {
  const p = way.p; let b: Near = { way, i: 0, t: 0, x: p[0], z: p[1], d: Infinity, ux: 0, uz: 1 };
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz; if (!l2) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < b.d) { const l = Math.sqrt(l2); b = { way, i: i / 2, t, x: qx, z: qz, d, ux: dx / l, uz: dz / l }; }
  }
  return b;
}
/** metres that a smaller road has to be nearer to be taken for his */
const LESS: Record<Cls, number> = { motorway: 0, trunk: 0, primary: 1, secondary: 3, tertiary: 5, minor: 8, service: 14, track: 20 };
/** length of a line, metres */
export function long(w: Way): number { let l = 0; for (let i = 0; i + 3 < w.p.length; i += 2) l += Math.hypot(w.p[i + 2] - w.p[i], w.p[i + 3] - w.p[i + 1]); return l; }
/** Shorter tunnels are cut through the hill like a railway under a road; into longer ones nobody follows him. Metres */
const LONG = 160;
/**
 * The road he is on and whether he goes along its points (1) or against them (-1).
 * ux, uz: where he is heading; reach: how far away it may be; drives: in a car a road across his way is not his.
 */
export function roadAt(ways: Way[], x: number, z: number, ux: number, uz: number, reach: number, drives: boolean): { at: Near; to: 1 | -1 } | null {
  let best: { at: Near; to: 1 | -1 } | null = null, score = Infinity;
  for (const w of ways) {
    if (w.over === 'tunnel' && !(drives && long(w) < LONG)) continue; // no phone tells a place from in there
    const at = onto(w, x, z); if (at.d > reach) continue;
    const along = at.ux * ux + at.uz * uz, to = w.one || (along >= 0 ? 1 : -1), with_ = along * to;
    const s = at.d + LESS[w.cls] * (drives ? 1.5 : 1) + (w.ramp ? 3 : 0) + (drives ? 45 * (1 - Math.max(0, with_)) : w.one && with_ < 0 ? 16 : 0);
    if (s < score) { score = s; best = { at, to }; }
  }
  return best;
}

interface Node { w: Way; i: number }
/** another line that goes on from here: its point, the way along it (1 onwards), how far it bends off, radians, and how little it suits */
interface Turn { w: Way; i: number; to: 1 | -1; bend: number; off: number }
/** A small closed line is a roundabout. 1: traffic goes along its points, -1: against them, 0: it is none. Everybody here drives on the right. */
function circle(w: Way): -1 | 0 | 1 {
  const p = w.p, n = p.length / 2; if (n < 6 || Math.hypot(p[0] - p[n * 2 - 2], p[1] - p[n * 2 - 1]) > 1.5) return 0;
  let l = 0, a = 0; for (let i = 0; i + 3 < p.length; i += 2) { l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); a += (p[i] * p[i + 3] - p[i + 2] * p[i + 1]) / 2; }
  return l > 420 || (4 * Math.PI * Math.abs(a)) / (l * l) < 0.66 ? 0 : w.one || (a < 0 ? 1 : -1);
}
/** Some roundabouts are drawn as several arcs, from one side road to the next. Joined they are one line again: whoever keeps to the left wherever one-way lines part goes round in a circle. */
function joined(list: Way[]): Way[] {
  const key = (x: number, z: number): string => `${x.toFixed(1)},${z.toFixed(1)}`, run = new Map<Way, Float64Array>(), from = new Map<string, Way[]>(), gone = new Set<Way>(), out: Way[] = [];
  for (const w of list) {
    if (!w.one || w.p.length < 4 || circle(w)) continue; const n = w.p.length, p = w.one > 0 ? w.p : w.p.map((_, i) => w.p[n - 2 - i + 2 * (i % 2)]); // its points in the direction of the traffic
    run.set(w, p); const k = key(p[0], p[1]), a = from.get(k); if (a) a.push(w); else from.set(k, [w]);
  }
  for (const [w, first] of run) {
    if (gone.has(w)) continue; const arcs = [w]; let p = first, l = long(w), shut = false;
    while (l < 300) {
      const n = p.length, end = key(p[n - 2], p[n - 1]); if (end === key(first[0], first[1])) { shut = true; break; }
      const ux = p[n - 2] - p[n - 4], uz = p[n - 1] - p[n - 3]; let next: Way | null = null, left = -Infinity;
      for (const q of from.get(end) ?? []) { if (arcs.includes(q) || gone.has(q) || q.over !== w.over) continue; const r = run.get(q)!, vx = r[2] - r[0], vz = r[3] - r[1], a = Math.atan2(vx * uz - vz * ux, vx * ux + vz * uz); if (a < 1.6 && a > left) { left = a; next = q; } }
      if (!next) break; arcs.push(next); p = run.get(next)!; l += long(next);
    }
    if (!shut || arcs.length < 2) continue;
    const c: number[] = []; for (const q of arcs) c.push(...run.get(q)!.subarray(c.length ? 2 : 0)); c[c.length - 2] = c[0]; c[c.length - 1] = c[1];
    let a = 0; for (let i = 0; i + 3 < c.length; i += 2) a += (c[i] * c[i + 3] - c[i + 2] * c[i + 1]) / 2;
    if (c.length < 16 || (-4 * Math.PI * a) / (l * l) < 0.85) continue; // one-way streets around a block of houses are no circle
    const big = arcs.reduce((b, q) => (CLASSES.indexOf(q.cls) < CLASSES.indexOf(b.cls) ? q : b)); for (const q of arcs) gone.add(q);
    out.push({ ...big, p: Float64Array.from(c), one: 1, ramp: false, half: Math.max(...arcs.map((q) => q.half)) });
  }
  return gone.size ? [...list.filter((w) => !gone.has(w)), ...out] : list;
}
/** A point at least every 1.2 metres: other roads join a roundabout anywhere between its corners. */
function dense(p: Float64Array): Float64Array {
  const o = [p[0], p[1]]; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.2)); for (let k = 1; k <= n; k++) o.push(p[i] + (dx * k) / n, p[i + 1] + (dz * k) / n); }
  return Float64Array.from(o);
}
/** Finds lines that meet: every point of every line by its place. */
export class Net {
  private at = new Map<string, Node[]>();
  ways: Way[] = []; rings = new Map<Way, 1 | -1>();
  add(list: Way[]): void {
    for (const w of joined(list)) { const c = circle(w); if (c) { this.rings.set(w, c); w.p = dense(w.p); } this.ways.push(w); for (let i = 0; i < w.p.length / 2; i++) { const k = `${Math.round(w.p[i * 2] / 2)},${Math.round(w.p[i * 2 + 1] / 2)}`, a = this.at.get(k); if (a) a.push({ w, i }); else this.at.set(k, [{ w, i }]); } }
  }
  /** Every line that may be driven on from a place, the most natural first. At the edges of map sheets lines end a metre or two apart. sense: 1 onwards, -1 for the way he came; most: the sharpest bend, radians. */
  from(from: Way, x: number, z: number, ux: number, uz: number, sense: 1 | -1, most = 1.35): Turn[] {
    const cx = Math.round(x / 2), cz = Math.round(z / 2), out: Turn[] = [], round = this.rings.has(from); // the corners of a roundabout lie close together
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const n of this.at.get(`${cx + a},${cz + b}`) ?? []) {
      const gap = Math.hypot(n.w.p[n.i * 2] - x, n.w.p[n.i * 2 + 1] - z); if (n.w === from || gap > (round ? 1.6 : 3)) continue;
      if (round) { const r = from.p, px = n.w.p[n.i * 2], pz = n.w.p[n.i * 2 + 1]; let near = true; for (let k = 0; k < r.length && near; k += 2) near = Math.hypot(r[k] - px, r[k + 1] - pz) > gap - 1e-6; if (!near) continue; }
      for (const to of [1, -1] as const) {
        const must = this.rings.get(n.w) ?? n.w.one; if (must && must !== to * sense) continue;
        const j = n.i + to; if (j < 0 || j >= n.w.p.length / 2) continue;
        const dx = n.w.p[j * 2] - n.w.p[n.i * 2], dz = n.w.p[j * 2 + 1] - n.w.p[n.i * 2 + 1], l = Math.hypot(dx, dz); if (!l) continue;
        const bend = Math.acos(Math.max(-1, Math.min(1, (dx * ux + dz * uz) / l))); if (bend > (this.rings.has(n.w) ? Math.max(most, 2) : most)) continue; // a roundabout begins with a sharp turn to the right
        out.push({ w: n.w, i: n.i, to, bend, off: bend + 0.12 * Math.abs(CLASSES.indexOf(n.w.cls) - CLASSES.indexOf(from.cls)) + (n.w.ramp !== from.ramp ? 0.2 : 0) + 0.15 * gap });
      }
    }
    return out.sort((a, b) => a.off - b.off);
  }
}

/** The road he is going to take: x and z of its points. Where roads meet it tells which one is his. */
export type Plan = [number, number][];
/** how far a place lies from the plan and how far along it, metres; and the direction of the plan there */
function beside(l: Plan, x: number, z: number): { d: number; s: number; ux: number; uz: number } {
  let r = { d: Infinity, s: 0, ux: 0, uz: 0 }, all = 0;
  for (let i = 1; i < l.length; i++) {
    const ax = l[i - 1][0], az = l[i - 1][1], dx = l[i][0] - ax, dz = l[i][1] - az, q = Math.hypot(dx, dz); if (!q) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (q * q))), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < r.d) r = { d, s: all + t * q, ux: dx / q, uz: dz / q }; all += q;
  }
  return r;
}
/** How badly a road that begins at a point of a line follows the plan: metres beside it, and a part of the metres that it does not get on. had: what is known already; on a roundabout the same ways out are asked for at every step. */
function stray(net: Net, l: Plan, w: Way, i: number, to: 1 | -1, sense: 1 | -1, had: Map<Way, Map<number, number>>, deep = true): number {
  if (net.rings.has(w)) { // the best of all ways out of the roundabout
    const p = w.p, n = p.length / 2 - 1; let best = Infinity, out = had.get(w); if (!deep) return 60;
    if (!out) { had.set(w, (out = new Map())); for (let j = 0; j < n; j++) { const k = (j - to + n) % n, dx = p[j * 2] - p[k * 2], dz = p[j * 2 + 1] - p[k * 2 + 1], e = Math.hypot(dx, dz) || 1; for (const q of net.from(w, p[j * 2], p[j * 2 + 1], dx / e, dz / e, sense, 2.3)) out.set(j, Math.min(out.get(j) ?? Infinity, stray(net, l, q.w, q.i, q.to, sense, had, false))); } }
    for (const [j, s] of out) if (j !== i % n) best = Math.min(best, s); return best;
  }
  const own = had.get(w) ?? new Map<number, number>(), id = i * 2 + +(to > 0), old = own.get(id); if (old !== undefined) return old; had.set(w, own);
  const LOOK = 170, begin = beside(l, w.p[i * 2], w.p[i * 2 + 1]).s; let x = w.p[i * 2], z = w.p[i * 2 + 1], ux = 0, uz = 0, len = 0, sum = 0, n = 0, end = begin, open = false;
  for (let hops = 0; len < LOOK && hops < 60; ) {
    const k = i + to; if (k < 0 || k >= w.p.length / 2) { hops += 5; const q = net.from(w, x, z, ux, uz, sense)[0]; if (!q) break; if (net.rings.has(q.w)) { open = true; break; } w = q.w; i = q.i; to = q.to; continue; }
    const nx = w.p[k * 2], nz = w.p[k * 2 + 1], e = Math.hypot(nx - x, nz - z);
    if (e > 0.05) { ux = (nx - x) / e; uz = (nz - z) / e; const far = Math.min(e, LOOK - len); for (let a = Math.min(15, far); ; a = Math.min(far, a + 15)) { const b = beside(l, x + ux * a, z + uz * a); sum += b.d; n++; end = b.s; if (a >= far) break; } len += far; } else hops++;
    x = nx; z = nz; i = k;
  }
  const r = (n ? sum / n : open ? 0 : 50) + 0.35 * Math.max(0, len - (end - begin)) + (open ? 0 : 0.2 * (LOOK - len)); own.set(id, r); return r;
}

/** The long tunnel that runs under a place, when no other road is nearer. */
export function below(ways: Way[], x: number, z: number): Near | null {
  let b: Near | null = null, o = Infinity; for (const w of ways) { const n = onto(w, x, z); if (w.over === 'tunnel') { if (n.d < 40 && n.d < (b?.d ?? 1e9)) b = n; } else if (CLASSES.indexOf(w.cls) < 5) o = Math.min(o, n.d); }
  return b && b.d < o + 6 ? b : null;
}
/** Out of a tunnel, back the way he came: the road twenty-five metres in front of its mouth. need: loads the map there. Null: he is in a short one, or its end is not on the map. */
export async function mouth(net: Net, b: Near, ux: number, uz: number, need: (x: number, z: number) => Promise<unknown>): Promise<{ at: Near; to: 1 | -1 } | null> {
  let w = b.way, to = (w.one || (b.ux * ux + b.uz * uz >= 0 ? 1 : -1)) as 1 | -1, len = long(w);
  for (let guard = 0; guard < 60; guard++) {
    const k = to > 0 ? 0 : w.p.length / 2 - 1, x = w.p[k * 2], z = w.p[k * 2 + 1], dx = x - w.p[(k + to) * 2], dz = z - w.p[(k + to) * 2 + 1], l = Math.hypot(dx, dz) || 1; await need(x, z);
    const q = net.from(w, x, z, dx / l, dz / l, -1)[0]; if (!q) return null;
    if (q.w.over !== 'tunnel') {
      if (len < LONG) return null; let px = x, pz = z, left = 25; for (let i = q.i + q.to; i >= 0 && i < q.w.p.length / 2 && left > 0; i += q.to) { const ex = q.w.p[i * 2] - px, ez = q.w.p[i * 2 + 1] - pz, e = Math.hypot(ex, ez), t = e ? Math.min(1, left / e) : 0; px += ex * t; pz += ez * t; left -= e; }
      return { at: onto(q.w, px, pz), to: -q.to as 1 | -1 };
    }
    w = q.w; to = -q.to as 1 | -1; len += long(w);
  }
  return null;
}

/** Points of a line that matter: the others lie closer than tol to the straight piece between their neighbours. The line may come back to where it began. */
export function thin(p: number[][], tol: number): number[][] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), stack: [number, number][] = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop()!, dx = p[b][0] - p[a][0], dz = p[b][1] - p[a][1], l2 = dx * dx + dz * dz; let m = 0, k = -1;
    for (let i = a + 1; i < b; i++) { const ex = p[i][0] - p[a][0], ez = p[i][1] - p[a][1], t = l2 ? Math.max(0, Math.min(1, (ex * dx + ez * dz) / l2)) : 0, d = Math.hypot(ex - dx * t, ez - dz * t); if (d > m) { m = d; k = i; } }
    if (m > tol) { keep[k] = 1; stack.push([a, k], [k, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** The points a smooth line needs. The map draws a road with straight pieces and is a metre off at most, so the line must not leave them further than that. */
function guides(line: number[][]): number[][] {
  const go = (a: number[], b: number[]): [number, number, number] => { const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [x / l, z / l, l]; };
  // where one road turns into another there is a sharp corner: it becomes a short bend
  let l = line.flatMap((p, k) => {
    const a = line[k - 1], b = line[k + 1]; if (!a || !b) return [p]; const [ux, uz, la] = go(a, p), [vx, vz, lb] = go(p, b); if (ux * vx + uz * vz > 0.88) return [p];
    const e = Math.min(9, 0.45 * la, 0.45 * lb), rest = p.slice(2); return [[p[0] - ux * e, p[1] - uz * e, ...rest], [p[0] + ((vx - ux) * e) / 4, p[1] + ((vz - uz) * e) / 4, ...rest], [p[0] + vx * e, p[1] + vz * e, ...b.slice(2)]];
  });
  // a long straight piece bends only near its ends; a point that is added there changes the slope for the piece on the other side, so it takes a few rounds
  for (let round = 0; round < 6; round++) { const n = l.length; l = near(l, go); if (l.length === n) break; }
  return l;
}
function near(l: number[][], go: (a: number[], b: number[]) => [number, number, number]): number[][] {
  const d = l.map((p, k) => (k ? go(l[k - 1], p) : [0, 0, 0])), out = l.slice(0, 1);
  /** how far from a point the bend may reach into piece k, metres; 0: as far as it likes */
  const reach = (at: number, k: number): number => { const u = d[at], v = d[at + 1]; if (!at || !v) return 0; const x = u[0] * v[2] + v[0] * u[2], z = u[1] * v[2] + v[1] * u[2], s = Math.abs(x * d[k][1] - z * d[k][0]) / (Math.hypot(x, z) || 1); return s * d[k][2] > 5.4 ? 5.4 / s : 0; };
  for (let k = 1; k < l.length; k++) {
    const [ux, uz, n] = d[k], p = reach(k - 1, k), q = reach(k, k), a = l[k - 1], put = (s: number): void => { out.push([a[0] + ux * s, a[1] + uz * s, ...l[k].slice(2)]); };
    if (p && q && p + q > 0.85 * n) put((n * p) / (p + q)); else { if (p && p < 0.75 * n) put(p); if (q && q < 0.75 * n) put(n - q); } out.push(l[k]);
  }
  return out;
}

/** A smooth curve through points, with a point every `step` metres. Whatever else a point carries is taken from the end of its piece. */
export function curve(line: number[][], step: number): number[][] {
  const out: number[][] = [], pts = guides(line); let carry = 0;
  for (let k = 0; k + 1 < pts.length; k++) {
    const b = pts[k], c = pts[k + 1], a = pts[k - 1] ?? [2 * b[0] - c[0], 2 * b[1] - c[1]], d = pts[k + 2] ?? [2 * c[0] - b[0], 2 * c[1] - b[1]], l = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (!l) continue;
    // the slope at a point looks at both neighbours, the nearer one counts more
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1;
    const m = (q: 0 | 1): [number, number] => { const u = (b[q] - a[q]) / la, v = (c[q] - b[q]) / l, w = (d[q] - c[q]) / ld; return [((u * l + v * la) / (l + la)) * l, ((v * ld + w * l) / (l + ld)) * l]; };
    const [mx0, mx1] = m(0), [mz0, mz1] = m(1); let s = carry;
    for (; s < l; s += step) {
      const t = s / l, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
      out.push([h0 * b[0] + h1 * mx0 + h2 * c[0] + h3 * mx1, h0 * b[1] + h1 * mz0 + h2 * c[1] + h3 * mz1, ...c.slice(2)]);
    }
    carry = s - l;
  }
  return out;
}

export type Used = Map<Way, [number, number][]>;
/** Corners of the map become bends that a car can drive: where the line turns sharper than a circle of twelve metres its points move closer together. */
function soften(l: number[][]): void {
  for (let it = 0; it < 60; it++) {
    const soft = new Set<number>(); for (let i = 1; i + 1 < l.length; i++) { const ax = l[i][0] - l[i - 1][0], az = l[i][1] - l[i - 1][1], bx = l[i + 1][0] - l[i][0], bz = l[i + 1][1] - l[i][1], k = Math.hypot(ax, az) * Math.hypot(bx, bz); if (k && (ax * bx + az * bz) / k < 0.986) for (let j = Math.max(1, i - 3); j <= Math.min(l.length - 2, i + 3); j++) soft.add(j); }
    if (!soft.size) return; const to = [...soft].map((i) => [i, (l[i - 1][0] + 2 * l[i][0] + l[i + 1][0]) / 4, (l[i - 1][1] + 2 * l[i][1] + l[i + 1][1]) / 4]); for (const [i, x, z] of to) { l[i][0] = x; l[i][1] = z; }
  }
}
/** distance between two points of the smooth line, metres */
export const STEP = 2;
export interface Course {
  n: number;
  x: Float64Array; z: Float64Array;
  /** half the width of the asphalt at every point */
  half: Float32Array;
  /** number of the line it was taken from */
  way: Uint16Array; ways: Way[];
  /** the parts of every line that belong to it, from point to point */
  used: Used;
  /** the point nearest to where it was asked for */
  here: number;
  /** it ends because the road goes into a tunnel there */
  gate: boolean;
  /** metres at its beginning and at its end that lie on the road it has flowed into */
  tail: [number, number];
}
/** So far a carriageway goes on along the road it has flowed into, metres. */
const TAIL = 30;
/** Metres of tunnel that begin at a point of a line, at least as far as it takes to call it long. */
function bore(net: Net, w: Way, i: number, to: 1 | -1, sense: 1 | -1): number {
  let len = 0;
  for (let guard = 0; guard < 40 && len < LONG; guard++) {
    let k = i, ux = 0, uz = 0;
    for (; k + to >= 0 && k + to < w.p.length / 2; k += to) { const dx = w.p[(k + to) * 2] - w.p[k * 2], dz = w.p[(k + to) * 2 + 1] - w.p[k * 2 + 1], l = Math.hypot(dx, dz); if (l > 0.05) { ux = dx / l; uz = dz / l; len += l; } }
    const n = net.from(w, w.p[k * 2], w.p[k * 2 + 1], ux, uz, sense)[0]; if (n?.w.over !== 'tunnel') return len; w = n.w; to = n.to; i = n.i;
  }
  return len;
}
/** The road before and behind a place, as a smooth line with a point every two metres. plan: where he is going, when that is known; past: the same for the way back from the place. into: it ends a little way after it has reached one of these lines. */
export function course(net: Net, start: { at: Near; to: 1 | -1 }, ahead: number, behind: number, plan: Plan | null = null, past: Plan | null = null, into: ((w: Way) => boolean) | null = null): Course {
  const used: Used = new Map(), mark = (w: Way, i: number): void => { const u = used.get(w); if (!u) { used.set(w, [[i, i]]); return; } const r = u.find((q) => i >= q[0] - 1 && i <= q[1] + 1); if (r) { r[0] = Math.min(r[0], i); r[1] = Math.max(r[1], i); } else u.push([i, i]); };
  let gate = false; const tail: [number, number] = [0, 0], seen = new Set<Way>([start.at.way]), ways: Way[] = [], walk = (sense: 1 | -1, want: number): number[][] => {
    // sense -1 walks back the way he came: along lines that lead here
    let w = start.at.way, to = (start.to * sense) as 1 | -1, i = to > 0 ? start.at.i + 1 : start.at.i, x = start.at.x, z = start.at.z, ux = start.at.ux * to, uz = start.at.uz * to, len = 0, stay = true, lap = 0, stop = Infinity;
    const out: number[][] = [], id = (q: Way) => { const k = ways.indexOf(q); return k >= 0 ? k : ways.push(q) - 1; }, known = sense > 0 ? plan : past, b = known && beside(known, x, z), mine = b && b.d < 40 && b.ux * ux + b.uz * uz > 0.2 ? known : null;
    let line = mine, had = new Map<Way, Map<number, number>>();
    for (let guard = 0; len < Math.min(want, stop) && guard < 6000; guard++) {
      const n = w.p.length / 2, ring = net.rings.has(w); if (ring && (i < 0 || i >= n)) i = i < 0 ? n - 2 : 1; const can = i >= 0 && i < n && lap < 450;
      if (!stay) { // other roads may begin here
        const all = net.from(w, x, z, ux, uz, sense, line ? 2.3 : 1.35).filter((q) => !seen.has(q.w)), near = !!all.length && !!line && beside(line, x, z).d < (ring ? 90 : 45); let go: Turn | null = null;
        if (near) { let best = can ? stray(net, line!, w, i - to, to, sense, had) : Infinity; if (best > 4) for (const q of all) { const s = stray(net, line!, q.w, q.i, q.to, sense, had) + 3 * q.bend; if (s < best - 2) { best = s; go = q; } } }
        else if (!can || (ring && !line)) go = all.find((q) => q.bend < 1.35 || net.rings.has(q.w)) ?? null;
        if (!go && !can) break;
        if (go) {
          if (go.w.over === 'tunnel' && w.over !== 'tunnel' && bore(net, go.w, go.i, go.to, sense) >= LONG) { if (sense > 0) gate = true; break; }
          if (stop === Infinity && into?.(go.w)) stop = len + TAIL; const round = net.rings.has(go.w); if (ring && !round) { line = mine; had = new Map(); }
          if (round && !(line && beside(line, x, z).d < (into ? 45 : 15))) { // nobody knows where he leaves a roundabout: straight on, as most do
            const p = go.w.p; let cx = 0, cz = 0; for (let k = 0; k + 3 < p.length; k += 2) { cx += p[k]; cz += p[k + 1]; } const m = p.length / 2 - 1, o = out[Math.max(0, out.length - 1 - out.slice().reverse().findIndex((q) => Math.hypot(q[0] - x, q[1] - z) > 40))] ?? [start.at.x, start.at.z]; cx /= m; cz /= m;
            const dx = cx - o[0], dz = cz - o[1], l = Math.hypot(dx, dz) || 1; line = [[o[0], o[1]], [cx, cz], [cx + (dx / l) * 400, cz + (dz / l) * 400]]; had = new Map();
          }
          w = go.w; to = go.to; i = go.i + to; seen.add(w); mark(w, go.i); stay = true; lap = 0; continue;
        }
      }
      const nx = w.p[i * 2], nz = w.p[i * 2 + 1], l = Math.hypot(nx - x, nz - z); stay = false; if (into && mine && !ring && beside(mine, nx, nz).d > 70) break; // it has left his road
      if (l > 0.05) { ux = (nx - x) / l; uz = (nz - z) / l; len += l; if (ring) lap += l; x = nx; z = nz; out.push([x, z, id(w)]); }
      mark(w, i); i += to;
    }
    if (stop < Infinity) { const over = Math.max(0, len - stop), e = out[out.length - 1]; if (e) { e[0] -= ux * over; e[1] -= uz * over; } tail[sense > 0 ? 1 : 0] = Math.max(0, len - over - stop + TAIL); }
    return out;
  };
  const fore = walk(1, ahead), back = walk(-1, behind).reverse(), first = Math.max(0, ways.indexOf(start.at.way)), raw = [...back, [start.at.x, start.at.z, ways.length ? first : ways.push(start.at.way) - 1], ...fore];
  // a point close to a neighbour bends the curve
  let pts = raw.filter((p, k) => !k || Math.hypot(p[0] - raw[k - 1][0], p[1] - raw[k - 1][1]) > 0.3); pts = thin(pts, 0.22);
  const line = curve(pts, STEP); soften(line); const X = line.map((q) => q[0]), Z = line.map((q) => q[1]), W: number[] = [];
  // a straight stretch has lost the points where one line of the map ends and the next begins: every place looks up which one it lies on
  let j = 0; const off = (k: number, x: number, z: number): number => { const a = raw[k], b = raw[k + 1]; if (!b) return Infinity; const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
  for (const [x, z] of line) { let best = off(j, x, z), to = j; for (let k = j + 1; k < j + 6; k++) { const d = off(k, x, z); if (d <= best) { best = d; to = k; } } j = to; W.push((j < back.length ? raw[j] : (raw[j + 1] ?? raw[j]))[2]); }
  if (X.length < 2) { X.push(start.at.x, start.at.x + start.at.ux * start.to * STEP); Z.push(start.at.z, start.at.z + start.at.uz * start.to * STEP); W.push(0, 0); }
  const n = X.length, half = new Float32Array(n); let here = 0, bd = Infinity;
  for (let k = 0; k < n; k++) { // the width changes over sixty metres, not at once
    let s = 0, c = 0; for (let j = Math.max(0, k - 15); j <= Math.min(n - 1, k + 15); j += 3) { s += ways[W[j]].half; c++; } half[k] = s / c;
    const d = Math.hypot(X[k] - start.at.x, Z[k] - start.at.z); if (d < bd) { bd = d; here = k; }
  }
  return { n, x: Float64Array.from(X), z: Float64Array.from(Z), half, way: Uint16Array.from(W), ways, used, here, gate, tail };
}

/** Place and direction at s metres from its beginning. */
export function along(c: Course, s: number): { x: number; z: number; ux: number; uz: number; half: number } {
  const f = Math.max(0, Math.min(c.n - 1.001, s / STEP)), i = Math.floor(f), t = f - i, a = Math.max(0, i - 1), b = Math.min(c.n - 1, i + 2), at = (v: ArrayLike<number>) => v[i] + (v[i + 1] - v[i]) * t;
  // the direction changes evenly between the points
  const d = (v: Float64Array) => (v[i + 1] - v[a]) / (i + 1 - a) * (1 - t) + (v[b] - v[i]) / (b - i) * t, dx = d(c.x), dz = d(c.z), l = Math.hypot(dx, dz) || 1;
  return { x: at(c.x), z: at(c.z), ux: dx / l, uz: dz / l, half: at(c.half) };
}
/** Metres from its beginning to the place nearest to a point; near: look only that far around `from`. */
export function project(c: Course, x: number, z: number, from = -1, near = 400): { s: number; d: number } {
  const lo = from < 0 ? 0 : Math.max(0, Math.floor((from - near) / STEP)), hi = from < 0 ? c.n - 2 : Math.min(c.n - 2, Math.ceil((from + near) / STEP)); let best = Infinity, s = 0;
  for (let i = lo; i <= hi; i++) {
    const dx = c.x[i + 1] - c.x[i], dz = c.z[i + 1] - c.z[i], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - c.x[i]) * dx + (z - c.z[i]) * dz) / l2)), d = Math.hypot(x - c.x[i] - dx * t, z - c.z[i] - dz * t);
    if (d < best) { best = d; s = (i + t) * STEP; }
  }
  return { s, d: best };
}
