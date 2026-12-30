// The road that is still ahead, shown as a flight: his car follows every bend of it to the globe on the cliff of Nordkapp.
// It is a preview, not a claim: his name carries the kilometres that are left, and the page says where he really is.
import { GLOBE } from '../core/config.ts';
import { dist } from '../core/route.ts';
import { show } from '../core/show.ts';
import { side, win } from '../ui/dom.ts';
import type { YuraMarker } from '../ui/yura.ts';
import { calm, type LiveMap } from './map.ts';

export type Stage = 'off' | 'go' | 'walk' | 'there';
export interface TourHooks {
  /** km left on the road, share of the way that is behind him in the preview, 0..1, and the place */
  go(left: number, share: number, at: [number, number]): void;
  /** the stage or the pause changed */
  turn(stage: Stage, paused: boolean): void;
  /** the free part of the map at the globe, points of the screen: from the panel on the left to the stream or the buttons on the right */
  room(): [number, number];
}
type LL = [number, number];
/** points of the screen in a second, and how many of them the whole flight may have */
const PACE = 400, LONG = 14500, SWING = 24, SIDE = 8;
const wrap = (d: number): number => ((d % 360) + 540) % 360 - 180, soft = (t: number): number => t * t * (3 - 2 * t);
const course = (a: LL, b: LL): number => (Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 180) / Math.PI;

export class Tour {
  stage: Stage = 'off'; paused = false;
  private v: LiveMap; private him: YuraMarker; private hooks: TourHooks;
  private way: LL[] = []; private km: number[] = []; private left = 0;
  private s = 0; private z = 9; private b = 0; private p = 60; private low = 9; private z0 = 10; private end = 15.8; private t = 0; private was = 0; private raf = 0; private sum = 0; private n = 0;
  private from: { c: LL; z: number; b: number; p: number; at: LL } | null = null; private bottom = 0;
  constructor(v: LiveMap, him: YuraMarker, hooks: TourHooks) { this.v = v; this.him = him; this.hooks = hooks; }

  /** road: the bends of the way from him to the finish; left: how many km the page tells for it */
  async start(road: ArrayLike<number>[], at: LL, left: number): Promise<void> {
    if (this.stage !== 'off') this.stop(); const m = this.v.map, small = innerWidth < 700;
    this.way = [at]; for (let i = 1; i < road.length; i++) { const p: LL = [road[i][0], road[i][1]], l = this.way[this.way.length - 1]; if (dist(...l, ...p) > 0.004) this.way.push(p); }
    let km = 0; this.km = this.way.map((p, i) => (i ? (km += dist(...this.way[i - 1], ...p)) : 0)); this.left = left; if (this.way.length < 2) return;
    this.stage = 'go'; this.paused = false; this.s = this.t = this.sum = this.n = 0; this.v.touring = true; this.fit(); this.bottom = 0;
    const per = this.per(9, 68), long = Math.min(LONG, 4200 + km * 12) * (small ? 0.72 : 1); this.low = Math.max(small ? 8.7 : 8.9, Math.min(12.6, 9 + Math.log2(long / Math.max(1, km) / per)));
    const car = show('car'); this.him.lead(at, this.dir(0, 0.2), this.words(0)); this.hooks.turn('go', false); this.hooks.go(left, 0, at);
    if (calm.matches) { this.free = 1; this.arrive(); this.stand(); return; } // no flights for whoever asked for less motion: straight to the globe
    this.v.warm(GLOBE, 10, 14); this.v.warmLand(GLOBE, 11, 16);
    const z = (this.z0 = Math.max(10.2, Math.min(12.5, m.getZoom()))); this.z = z; this.p = 62; this.b = this.dir(0, 200 / this.per(z, at[0]));
    this.free = 0; const q = this.v.pads; this.pad = [q.top ?? 0, q.right ?? 0, q.bottom ?? 0, q.left ?? 0]; this.v.fly(this.ahead(0, z), z, this.p, this.b, 1500); const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    await Promise.all([wait(1560), Promise.race([car, wait(5000)])]); if (this.stage !== 'go' || this.t) return; // he sets off when his car is there
    this.was = performance.now(); this.raf = requestAnimationFrame(this.step);
  }
  pause(v: boolean): void {
    if (this.stage === 'off' || this.paused === v) return; this.paused = v; this.hooks.turn(this.stage, v);
    if (v) cancelAnimationFrame(this.raf);
    else { // the visitor may have moved the map: back to him first
      const m = this.v.map; this.from = null; this.b = m.getBearing(); this.p = m.getPitch(); this.z = m.getZoom(); this.home = performance.now(); this.was = this.home; this.t ||= 0.01; const c = m.getCenter(); this.last = [c.lat, c.lng]; this.cam = [this.z, this.b, this.p]; this.raf = requestAnimationFrame(this.step);
    }
  }
  private home = 0; private free = 0; private drawn = 0; private said = 0; private text = ''; private last: LL = [0, 0]; private cam: [number, number, number] = [0, 0, 0];
  stop(): void { if (this.stage === 'off') return; cancelAnimationFrame(this.raf); this.stage = 'off'; this.paused = false; this.v.touring = false; show(null); this.him.back(); this.hooks.turn('off', false); }

  /** points of the screen for one km */
  private per(zoom: number, lat: number): number { return (512 * 2 ** zoom) / (40075.016686 * Math.cos((lat * Math.PI) / 180)); }
  /** place on the way after so many km */
  private pt(s: number): LL {
    const k = this.km, w = this.way, n = k.length - 1; if (s <= 0) return w[0]; if (s >= k[n]) return w[n];
    let a = 0, b = n; while (b - a > 1) { const c = (a + b) >> 1; if (k[c] <= s) a = c; else b = c; } const u = (s - k[a]) / (k[b] - k[a] || 1);
    return [w[a][0] + (w[b][0] - w[a][0]) * u, w[a][1] + (w[b][1] - w[a][1]) * u];
  }
  /** the same without the small bends: the camera flies calmly */
  private mild(s: number, r: number): LL { let a = 0, b = 0; for (let i = -4; i <= 4; i++) { const p = this.pt(s + (i / 4) * r); a += p[0]; b += p[1]; } return [a / 9, b / 9]; }
  private dir(s: number, r: number): number { return course(this.mild(s - r * 0.35, r * 0.3), this.mild(s + r, r * 0.4)); }
  /** what the camera looks at: a little ahead of him */
  private ahead(s: number, z: number): LL { const per = this.per(z, this.pt(s)[0]), px = Math.min(95, win.w * 0.16); return this.mild(s + px / per, (px * 0.84) / per); }
  private words(s: number): string { const len = this.km[this.km.length - 1], x = this.left * (1 - s / len); return `ще\u00a0${(x < 10 ? Math.max(0.1, x).toFixed(1).replace('.', ',') : Math.round(x).toLocaleString('uk-UA'))}\u00a0км`; }

  private step = (now: number): void => {
    this.raf = requestAnimationFrame(this.step); // before the map asks for its own frame: both draw in the same one
    const d = Math.max(0, now - this.was), dt = Math.min(0.06, d / 1000); this.was = now; this.t += dt; if (this.t > 1 && d < 500) { this.sum += d; if (++this.n >= 60) { if (this.sum / this.n > 38) this.v.slower(); this.sum = this.n = 0; } }
    const m = this.v.map; this.free += (1 - this.free) * (1 - Math.exp(-dt / 0.5));
    if (this.stage === 'go') {
      const len = this.km[this.km.length - 1], rem = len - this.s, want = Math.max(this.low, this.z0 - Math.log2(1 + this.s / 3), this.end - 0.3 - Math.log2(1 + rem / 0.35)); this.z += (want - this.z) * (1 - Math.exp(-dt / 0.55));
      const at0 = this.pt(this.s), per = this.per(this.z, at0[0]), v = PACE * soft(Math.min(1, this.t / 1.8)) * Math.min(1, Math.max(0.1, Math.sqrt((rem * per) / 480))); this.s = Math.min(len, this.s + (v * dt) / per);
      const turn = wrap(this.dir(this.s, 260 / per) - this.b); this.b += Math.max(-26 * dt, Math.min(26 * dt, turn * (1 - Math.exp(-dt / 1.1)))); this.p += ((want > 12 ? 66 : 61) - this.p) * (1 - Math.exp(-dt / 0.9));
      const at = this.pt(this.s); this.look(this.ahead(this.s, this.z), this.z, this.b, this.p, now); if (now - this.said > 200) { this.said = now; this.text = this.words(this.s); } this.him.lead(at, this.dir(this.s, 14 / per), this.text); m.redraw(); this.hooks.go(this.left * (1 - this.s / len), this.s / len, at);
      if (len - this.s < 0.004) this.arrive();
      return;
    }
    // on foot from the end of the road to the globe, then he stands there and the camera swings slowly over the sea
    const k = this.stage === 'walk' ? Math.min(1, this.t / 3.2) : 1, e = soft(k), f = this.from, spot = this.spot(); if (this.stage === 'walk' && f) {
      this.b = f.b + wrap(SIDE - f.b) * e; this.z = f.z + (this.end - f.z) * e; this.p = f.p + (71 - f.p) * e; this.bottom = 150 * e; const c: LL = [f.c[0] + (GLOBE[0] - f.c[0]) * e, f.c[1] + (GLOBE[1] - f.c[1]) * e], at: LL = [f.at[0] + (spot[0] - f.at[0]) * k, f.at[1] + (spot[1] - f.at[1]) * k];
      this.look(c, this.z, this.b, this.p, now); this.him.lead(at, course(f.at, spot), ''); m.redraw(); if (k >= 1) this.stand();
      return;
    }
    if (now - this.drawn < 15 && !this.home) return; this.drawn = now; // a slow swing needs no more than sixty pictures a second
    if (now - this.seen > 700) this.fit(); this.z += (this.end - this.z) * 0.08;
    this.b = SIDE + SWING * (1 - soft(Math.min(1, Math.max(0, (this.t - 69) / 23)))) * Math.sin((this.t * 2 * Math.PI) / 46); this.look(GLOBE, this.z, this.b, 71, now); m.redraw(); if (this.t > 92.5) cancelAnimationFrame(this.raf); // and comes to rest
  };
  /** after a pause the camera glides back to where the flight is */
  private look(c: LL, zoom: number, bearing: number, pitch: number, now: number): void {
    const k = this.home ? soft(Math.min(1, (now - this.home) / 900)) : 1, p = this.v.pads; if (k >= 1) this.home = 0; else { const [z, b, t] = this.cam; zoom = z + (zoom - z) * k; bearing = b + wrap(bearing - b) * k; pitch = t + (pitch - t) * k; } const q: LL = k < 1 ? [this.last[0] + (c[0] - this.last[0]) * k, this.last[1] + (c[1] - this.last[1]) * k] : c;
    // the free part of the map changes softly: the sheet sinks, the stream opens, the headline gets a line more
    const goal = [p.top ?? 0, p.right ?? 0, p.bottom ?? 0, p.left ?? 0], g = calm.matches || !this.pad ? 1 : 1 - Math.exp(-Math.min(120, now - this.padAt) / 240); this.padAt = now; this.pad = goal.map((v, i) => { const o = this.pad?.[i] ?? v; return o + (v - o) * g; });
    let [top, right, bottom, left] = this.pad; const up = win.w < 900 && left < 200, rise = this.bottom / 150; if (up) { left *= 1 - this.free; right += 46 * this.free; } // a phone held upright: the stream stands above his plate, the buttons beside it on the right
    top += rise * (up ? Math.max(0, Math.min(150, win.h - bottom - 152 - top)) : side.matches ? win.h - 274 : win.w < 900 ? 120 : Math.max(150, 790 - win.h)); // at the globe lower: its plate stays clear of the switch, his feet clear of the buttons
    const want = Math.max(0, win.w + left - right - 2 * this.side) * rise; this.over = this.stage === 'there' && !calm.matches ? this.over + (want - this.over) * 0.08 : want;
    this.v.film({ center: [q[1], q[0]], zoom, bearing, pitch, padding: { top, right: right + this.over, bottom, left } });
  }
  /** At the globe he stands to the right of it. The picture is as large as the free part of the map allows, and the globe moves to the left until his plate is clear. */
  private side = 0; private over = 0; private seen = 0; private pad: number[] | null = null; private padAt = 0;
  private fit(): void { const [l, r] = this.hooks.room(), k = Math.max(0.6, Math.min(innerWidth < 700 ? 0.81 : 1, side.matches ? (win.h - 118) / (win.w < 700 ? 276 : 302) : 1, (r - l - 75) / 232)); this.seen = performance.now(); this.end = 15.8 + Math.log2(k); this.side = r - 139 * k - 65; }
  /** beside the globe, on the flat side of the cliff: west of it the ground falls to the sea */
  private spot(): LL { const k = 1 / 111320; return [GLOBE[0] - 26 * k, GLOBE[1] + (56 * k) / Math.cos((GLOBE[0] * Math.PI) / 180)]; }
  private arrive(): void {
    const m = this.v.map, c = m.getCenter(); this.fit(); this.stage = 'walk'; this.t = 0; this.from = { c: [c.lat, c.lng], z: m.getZoom(), b: m.getBearing(), p: m.getPitch(), at: this.way[this.way.length - 1] }; show('walk'); this.hooks.go(0, 1, GLOBE); this.hooks.turn('walk', false);
  }
  private stand(): void {
    this.stage = 'there'; this.t = 0; this.z = this.end; show('goal'); this.him.lead(this.spot(), null, ''); this.hooks.turn('there', this.paused);
    if (calm.matches) { cancelAnimationFrame(this.raf); this.bottom = 150; this.look(GLOBE, this.end, SIDE, 71, performance.now()); }
  }
}
