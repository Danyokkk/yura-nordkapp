// Roads, houses, water and forest around a place in metres, read from the same open vector tiles the map draws.
import type { VectorTile, VectorTileFeature } from '@mapbox/vector-tile';
import type { Frame } from '../core/frame.ts';
import { CLASSES, Net, halfOf, type Cls, type Way } from '../core/course.ts';
import type { Get } from './around.ts';

/** a house: its corners one after another, metres; how high its walls stand */
export interface House { x: number; z: number; ring: [number, number][]; high: number; /** the same for this house in the scene and on the map: its colour and windows follow from it */ key: number }
export interface Sheet { z: number; x: number; y: number; t: VectorTile; ways: Way[]; houses: House[]; /** places where people live: the streets there have lamps */ homes: [number, number][][] }
/** the finest vector tiles there are */
export const FINE = 14;

type P = { x: number; y: number };
/** The part of a line inside the tile. Neighbour tiles overlap a little; cut exactly at the edge, their lines meet. */
export function cut(l: P[], e: number): P[][] {
  const out: P[][] = []; let cur: P[] = [];
  const inside = (p: P): boolean => p.x >= 0 && p.x <= e && p.y >= 0 && p.y <= e;
  for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], b = l[i + 1]; let t0 = 0, t1 = 1; const dx = b.x - a.x, dy = b.y - a.y;
    for (const [p, q] of [[-dx, a.x], [dx, e - a.x], [-dy, a.y], [dy, e - a.y]]) { if (!p) { if (q < 0) t1 = -1; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); } }
    if (t0 > t1) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    if (!cur.length) cur.push({ x: a.x + dx * t0, y: a.y + dy * t0 });
    if (t1 > t0) cur.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
    if (t1 < 1 || !inside(b)) { if (cur.length > 1) out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
const isCls = (c: string): c is Cls => (CLASSES as readonly string[]).includes(c);

/** The houses of one tile. */
export function homes(t: VectorTile, z: number, x: number, y: number, f: Frame): House[] {
  const n = 2 ** z, out: House[] = [], L = t.layers.building, X = (p: P, e: number) => f.x((x + p.x / e) / n), Z = (p: P, e: number) => f.z((y + p.y / e) / n);
  for (let i = 0; i < (L?.length ?? 0); i++) {
    const v = L.feature(i), p = v.properties; if (v.type !== 3 || p.hide_3d) continue; const e = v.extent || 4096;
    for (const r of v.loadGeometry()) {
      let a = 0, cx = 0, cy = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const k = r[j].x * r[i].y - r[i].x * r[j].y; a += k; cx += (r[j].x + r[i].x) * k; cy += (r[j].y + r[i].y) * k; }
      if (a <= 0) continue; cx /= 3 * a; cy /= 3 * a; // rings that turn the other way are courtyards
      if (cx < 0 || cx >= e || cy < 0 || cy >= e) continue; // it belongs to the tile next to this one
      const ring = r.slice(0, -1).map((q): [number, number] => [X(q, e), Z(q, e)]); if (ring.length < 3) continue;
      out.push({ x: X({ x: cx, y: cy }, e), z: Z({ x: cx, y: cy }, e), ring, high: Math.max(2.6, +(p.render_height ?? 5) - +(p.render_min_height ?? 0)), key: (Math.round((x + cx / e) * 4096) * 7919 + Math.round((y + cy / e) * 4096) * 104729) % 2147483647 });
    }
  }
  return out;
}

/** Everything the scene builds from one tile; north: the narrower roads of Norway. */
export function sheet(t: VectorTile, z: number, x: number, y: number, f: Frame, north: boolean): Sheet {
  const n = 2 ** z, out: Sheet = { z, x, y, t, ways: [], houses: [], homes: [] }, E = 4096;
  const X = (p: P, e: number) => f.x((x + p.x / e) / n), Z = (p: P, e: number) => f.z((y + p.y / e) / n), each = (name: string, g: (v: VectorTileFeature, p: Record<string, string | number | boolean>) => void) => { const L = t.layers[name]; for (let i = 0; i < (L?.length ?? 0); i++) { const v = L.feature(i); g(v, v.properties); } };
  each('transportation', (v, p) => {
    const cls = p.class === 'raceway' ? 'service' : ('' + p.class).replace('_construction', ''); if (v.type !== 2 || !isCls(cls) || /_construction/.test('' + p.class)) return;
    const one = p.oneway === 1 || p.oneway === true ? 1 : p.oneway === -1 ? -1 : 0, ramp = !!p.ramp, e = v.extent || E, small = cls === 'service' || cls === 'track';
    for (const l of v.loadGeometry()) for (const c of cut(l, e)) {
      const q = new Float64Array(c.length * 2); c.forEach((a, i) => { q[i * 2] = X(a, e); q[i * 2 + 1] = Z(a, e); });
      out.ways.push({ p: q, cls, one, ramp, paved: p.surface ? p.surface === 'paved' : !small, over: p.brunnel === 'bridge' ? 'bridge' : p.brunnel === 'tunnel' ? 'tunnel' : '', half: halfOf(cls, !!one, ramp, north) * (p.service === 'driveway' || p.service === 'parking_aisle' ? 0.9 : 1) });
    }
  });
  out.houses = homes(t, z, x, y, f);
  each('landuse', (v, p) => { if (v.type === 3 && /residential|commercial|retail|industrial/.test('' + p.class)) for (const r of v.loadGeometry()) out.homes.push(r.map((q) => [X(q, v.extent || E), Z(q, v.extent || E)])); });
  return out;
}

/** The map sheets around him; every one is asked for once. */
export class Atlas {
  net = new Net(); sheets = new Map<string, Sheet>();
  private f: Frame; private get: Get; private north: boolean; private had = new Map<string, Promise<void>>();
  constructor(f: Frame, get: Get, north: boolean) { this.f = f; this.get = get; this.north = north; }
  /** Sheets that touch the square around a place. Those that fail are asked for again next time. */
  async need(x: number, z: number, r: number): Promise<void> {
    await Promise.all(this.f.tiles(FINE, x, z, r).map((t) => {
      const k = `${t.x}/${t.y}`; let p = this.had.get(k);
      if (!p) { p = this.get(FINE, t.x, t.y).then((a) => { const s = sheet(a.t, FINE, t.x, t.y, this.f, this.north); this.sheets.set(k, s); this.net.add(s.ways); }); this.had.set(k, p); p.catch(() => this.had.delete(k)); }
      return p;
    }));
  }
  /** is this place on a sheet that is here */
  has(x: number, z: number): boolean { const n = 2 ** FINE; return this.sheets.has(`${Math.floor(this.f.mx(x) * n)}/${Math.floor(this.f.my(z) * n)}`); }
  sheetAt(x: number, z: number): Sheet | undefined { const n = 2 ** FINE; return this.sheets.get(`${Math.floor(this.f.mx(x) * n)}/${Math.floor(this.f.my(z) * n)}`); }
}

/** Is a point inside a ring of corners? */
export function within(x: number, z: number, r: [number, number][]): boolean {
  let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c;
}
