import { REROUTE_KM, REROUTE_MS, ROAD_BEND, ROAD_JUMP, ROAD_STEP, ROAD_WINDOW } from './config.ts';
import { LAST, R, cpIdx, dist, lineTo, nextIdx, type State } from './route.ts';

/** [lat, lon, km]: km from the start when decoded, km to the finish once it belongs to a route. 1: a bend that is kept only for the shape of the line, kilometres are not counted along it; fifth, only far behind him: km of the way since the point before, see pack.ts */
export type RoadPt = [number, number, number, ...number[]];

/** Google polyline (precision 5), thinned to `step` km; with `bend` also closer, wherever the line would leave the road by more than so many km. Km are summed over all vertices before thinning. */
export function decode(str: string, step = ROAD_STEP, bend = 0): RoadPt[] {
  const out: RoadPt[] = []; let skip: RoadPt[] = [], l: RoadPt | null = null; // l: the last one that is kept for its distance
  /** does a skipped vertex lie beside the straight line from a to b? */
  const off = (a: RoadPt, b: RoadPt): boolean => { const k = Math.cos((a[0] * Math.PI) / 180) * 111.32, x = (b[1] - a[1]) * k, y = (b[0] - a[0]) * 111.32, l = Math.hypot(x, y) || 1; return skip.some((p) => Math.abs((p[1] - a[1]) * k * y - (p[0] - a[0]) * 111.32 * x) / l > bend); };
  let i = 0, lat = 0, lon = 0, km = 0, prev: [number, number] | null = null;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b: number, sh = 0, r = 0;
      do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32);
      const d = r & 1 ? ~(r >> 1) : r >> 1;
      if (k) lon += d; else lat += d;
    }
    const p: [number, number] = [lat / 1e5, lon / 1e5];
    if (prev) km += dist(prev[0], prev[1], p[0], p[1]);
    prev = p;
    const q: RoadPt = [p[0], p[1], km];
    if (bend && skip.length && off(out[out.length - 1], q)) { const [a, o, k] = skip[skip.length - 1]; out.push([a, o, k, 1]); skip = []; }
    if (!l || i >= str.length || dist(l[0], l[1], p[0], p[1]) >= step) { out.push((l = q)); skip = []; } else if (bend) skip.push(q);
  }
  return out;
}

export interface Near { i: number; t: number; d: number }
/** Nearest segment of a polyline among the first n vertices: end index (-1 if none), share 0..1, distance in km */
export function nearest(pts: ArrayLike<ArrayLike<number>>, lat: number, lon: number, n = pts.length): Near {
  const k = Math.cos((lat * Math.PI) / 180), px = lon * k;
  // thousands of bends for every question, so nothing is asked twice and nothing is made on the way
  const end = Math.min(n, pts.length); let at = -1, share = 0, least = Infinity, ax = end > 1 ? pts[0][1] * k : 0, ay = end > 1 ? pts[0][0] : 0;
  for (let i = 1; i < end; i++) {
    const p = pts[i], bx = p[1] * k, by = p[0], dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
    let t = q > 0 ? ((px - ax) * dx + (lat - ay) * dy) / q : 0; if (t < 0) t = 0; else if (t > 1) t = 1;
    const ex = ax + dx * t - px, ey = ay + dy * t - lat, d = ex * ex + ey * ey;
    if (d < least) { least = d; at = i; share = t; }
    ax = bx; ay = by;
  }
  return { i: at, t: share, d: Math.sqrt(least) * 111.2 };
}

/** The way from a to b along a road: all its bends between them. Null when they do not lie on it or the way along it is a detour: then he goes straight. */
export function along(road: ArrayLike<ArrayLike<number>>, a: readonly number[], b: readonly number[]): [number, number][] | null {
  const s = nearest(road, a[0], a[1]), e = nearest(road, b[0], b[1]); if (s.i < 1 || e.i < 1 || s.d > 0.06 || e.d > 0.06) return null;
  const out: [number, number][] = [[a[0], a[1]]], put = (i: number): void => { out.push([road[i][0], road[i][1]]); };
  if (e.i > s.i) for (let i = s.i; i < e.i; i++) put(i); else for (let i = s.i - 1; i >= e.i; i--) put(i); out.push([b[0], b[1]]);
  let len = 0; for (let i = 1; i < out.length; i++) len += dist(...out[i - 1], ...out[i]);
  return len < dist(a[0], a[1], b[0], b[1]) * 1.5 + 0.1 ? out : null;
}
/** Direction from one place to the next, degrees from north. */
export const toward = (a: ArrayLike<number>, b: ArrayLike<number>): number => ((Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 180) / Math.PI + 360) % 360;
/**
 * Where he looks on each part of a way ([lat, lon, km from its start]): along the road. The first and the last part come from beside the road or go there, when they are short they take it from their neighbour.
 * Null when the way does not tell: it is only a few metres long, or it runs against the direction in which he drives (head). Then the scene had driven him a little ahead of his phone and he is put back; he did not turn around.
 */
export function looks(way: ArrayLike<ArrayLike<number>>, head: number | null): number[] | null {
  const n = way.length - 1, long = (a: number, b: number): boolean => way[b][2] - way[a][2] >= 0.03; let i = n - 1; while (i > 0 && !long(i, n)) i--;
  if (n < 2 || !long(i, n) || (head != null && Math.abs(((toward(way[i], way[n]) - head + 540) % 360) - 180) > 120)) return null;
  const out = Array.from({ length: n }, (_, j) => toward(way[j], way[j + 1])), a = long(0, 1), z = long(n - 1, n);
  if (n === 2 && !a && !z) return out.fill(toward(way[0], way[2])); if (!a) out[0] = out[1]; if (!z) out[n - 1] = out[n - 2]; return out;
}
/** Turns an OSRM geometry into [lat, lon, km to the end]. */
export function fromPolyline(geometry: string): RoadPt[] {
  const g = decode(geometry, ROAD_STEP, ROAD_BEND), T = g[g.length - 1][2];
  g.forEach((p) => (p[2] = T - p[2]));
  return g;
}

type LL = [number, number];
/** n is set when the whole route is requested: the number of the next city, so the answer can be cached */
export type RouteFetcher = (pts: LL[], n: number | null) => Promise<RoadPt[]>;
export interface Lines { done: ArrayLike<number>[]; next: ArrayLike<number>[]; plan: ArrayLike<number>[] }

/**
 * One request gives the whole route: Kyiv, passed cities, Yura, cities ahead, Nordkapp. At Yura it splits into
 * what is done (doneRoad) and what is ahead (route). While he follows the plan, vertices move from one to the other.
 * When he leaves it, only the piece to the nearest city is requested again. Logic and thresholds as on the original site.
 */
export class RoadPlanner {
  route: RoadPt[] | null = null; // route[0] is the vertex behind Yura, also the last one of doneRoad
  doneRoad: RoadPt[] | null = null;
  road = false;
  roadRem: number | null = null; // km to the finish by road; null until roads are loaded
  cpFin: (number | undefined)[] = []; // km by road from R[i] to the finish
  private routing = false;
  private lastReq = 0;
  private lastOk = false;
  private slack = 0; // km by which the router pulled Yura to the road: standing aside is not leaving it
  private again: ReturnType<typeof setTimeout> | 0 = 0;
  private fetchRoute: RouteFetcher;
  private onChange: () => void;

  constructor(fetchRoute: RouteFetcher, onChange: () => void) {
    this.fetchRoute = fetchRoute;
    this.onChange = onChange;
  }

  /** the first answer about the roads is on its way: distances by the scheme would be replaced in a moment */
  get waiting(): boolean { return !this.over && !this.road && this.routing && Date.now() - this.lastReq < 8000; }
  private over = false;
  /** he has arrived: all of it is behind him */
  private adoptDone(g: RoadPt[]): void { this.doneRoad = g; this.route = g.slice(-1); this.road = true; }

  private adoptWhole(g: RoadPt[], n: number, pos: LL): void {
    const s = nearest(g, pos[0], pos[1]), i = Math.max(1, s.i);
    this.doneRoad = g.slice(0, i);
    this.route = g.slice(i - 1);
    this.slack = s.d;
    for (let k = n; k < R.length; k++) {
      const r = this.route, c = nearest(r, ...R[k].via);
      this.cpFin[k] = r[c.i - 1][2] - c.t * (r[c.i - 1][2] - r[c.i][2]);
    }
  }

  /** Uses a route saved in the browser, so the lines appear at once. False when it does not fit any more. */
  restore(pts: RoadPt[], n: number, st: State): boolean {
    if (this.road || st.lat == null || n !== nextIdx(st.done) || pts.length < 3) return false;
    if (n >= R.length) { this.adoptDone(pts); return true; }
    const pos: LL = [st.lat, st.lon!];
    if (nearest(pts, pos[0], pos[1]).d > REROUTE_KM) return false;
    this.adoptWhole(pts, n, pos);
    this.road = true;
    return true;
  }

  /** The server has the road of all of us ready. Until it has come, or has failed to, nobody else is asked. */
  async expect(road: Promise<{ pts: RoadPt[]; n: number } | null>, st: State): Promise<void> {
    if (this.road || this.routing) return; this.routing = true; this.lastReq = Date.now();
    this.ready = await road.catch(() => null); this.routing = false; this.lastReq = 0; this.plan(st, st.lat == null);
  }
  private ready: { pts: RoadPt[]; n: number } | null = null;

  /** draft: only draw what is known, no request */
  plan(st: State, draft = false): void {
    if (this.ready && st.lat != null) { const r = this.ready; this.ready = null; this.restore(r.pts, r.n, st); } // it waited for his place
    const n = nextIdx(st.done), pos: LL = st.lat != null ? [st.lat, st.lon!] : R[0].via;
    this.over = n >= R.length;
    if (this.over) {
      this.roadRem = null; this.onChange(); if (this.road || this.routing || draft || Date.now() - this.lastReq < REROUTE_MS) return;
      // the page was opened after the finish: the whole way is asked for once, for the line on the map
      this.routing = true; this.lastReq = Date.now();
      this.fetchRoute(R.map((r) => r.via), n).then((g) => this.adoptDone(g), () => {}).finally(() => { this.routing = false; this.onChange(); }); return;
    }
    const rest = R.slice(n).map((r) => r.via);
    let on = false;
    if (this.road && this.route && this.doneRoad) {
      const route = this.route, s = nearest(route, pos[0], pos[1], ROAD_WINDOW);
      on = s.d <= REROUTE_KM + this.slack;
      if (on) {
        for (let i = 1; i < s.i; i++) this.doneRoad.push(route[i]);
        this.route = route.slice(s.i - 1);
        if (s.d <= REROUTE_KM) this.slack = 0;
        this.roadRem = this.route[0][2] - s.t * (this.route[0][2] - this.route[1][2]);
      }
    } else {
      this.route = [pos, ...rest].map((p) => [p[0], p[1], 0]);
      this.roadRem = null;
    }
    this.onChange();
    if (on || this.routing || draft) return;

    const last = this.road ? this.doneRoad![this.doneRoad!.length - 1] : null;
    const whole = !last || dist(last[0], last[1], pos[0], pos[1]) > ROAD_JUMP;
    // a normal rebuild at most once per REROUTE_MS; after a jump 5 s, but only if the previous request worked
    if (Date.now() - this.lastReq < (this.road && whole && this.lastOk ? 5e3 : REROUTE_MS)) {
      if (this.road && whole && this.lastOk && !this.again) {
        this.again = setTimeout(() => { this.again = 0; this.plan(st); }, 5100);
      }
      return;
    }
    this.routing = true;
    this.lastReq = Date.now();
    const tail = whole ? null : this.route!.slice(Math.max(0, nearest(this.route!, ...R[n].via).i));
    const pts: LL[] = whole
      ? [...R.slice(0, n).map((r) => r.via), ...(st.lat != null ? [pos] : []), ...rest]
      : [pos, R[n].via];
    this.fetchRoute(pts, whole ? n : null).then((g) => {
      if (whole) {
        // The first GPS point often lands while the router is still thinking: split the answer where he is now,
        // and if he is not on that road at all, ask again from the right place at once.
        const cur: LL = st.lat != null ? [st.lat, st.lon!] : pos, moved = dist(pos[0], pos[1], cur[0], cur[1]) > ROAD_JUMP;
        if (moved && nearest(g, cur[0], cur[1]).d > REROUTE_KM) { this.lastReq = 0; return; }
        this.adoptWhole(g, moved ? nextIdx(st.done) : n, moved ? cur : pos);
      } else {
        g.forEach((p) => (p[2] += tail![0][2]));
        this.doneRoad!.push(g[0]);
        this.route = g.concat(tail!);
        this.slack = dist(pos[0], pos[1], g[0][0], g[0][1]);
      }
      this.road = true;
      this.lastOk = true;
    }, () => { this.lastOk = false; }).finally(() => { this.routing = false; this.plan(st); });
  }

  /** The three lines of the map: done, to the next checkpoint, and the rest. */
  lines(st: State): Lines {
    const n = nextIdx(st.done), pos: LL = st.lat != null ? [st.lat, st.lon!] : R[0].via;
    const fin = n >= R.length, route = this.route ?? [];
    const plan = fin ? [] : [pos, ...route.slice(1)];
    const c = fin ? -1 : cpIdx(st.done);
    let j = c - n + 1;
    if (this.road && !fin && c >= 0) {
      j = 1;
      while (j < route.length - 1 && route[j][2] > this.cpFin[c]!) j++;
    }
    const next = c < 0 ? [] : [pos, ...route.slice(1, j + 1)];
    let done: ArrayLike<number>[];
    if (this.doneRoad) done = fin ? [...this.doneRoad, ...route.slice(1)] : [...this.doneRoad, pos]; // after the finish the line ends there, wherever he is
    else {
      done = lineTo(st.done);
      if (st.lat != null && !fin) done[done.length - 1] = pos;
    }
    return { done, next, plan };
  }
}
export const FINISH = R[LAST];
