// Replay on the planet: the recorded way draws itself while days and nights sweep over the globe at the real recorded times.
import { Marker, type ExpressionSpecification } from 'maplibre-gl';
import { nearest, type Near, type RoadPt } from '../core/roads.ts';
import { dist } from '../core/route.ts';
import type { At, TrackPt } from '../core/track.ts';
import { calm, h, side, win } from '../ui/dom.ts';
import type { LiveMap } from './map.ts';

const GAP = 3; // km without a recorded point: draw the road there instead of a straight line
const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Recorded points with the silent stretches filled in from the road he took. first[k] is the vertex of point k. */
export function fillGaps(trk: TrackPt[], road: RoadPt[] | null): { pts: [number, number][]; first: number[] } {
  const pts: [number, number][] = [[trk[0][0], trk[0][1]]], first = [0]; let end = -1, there: Near | null = null; // a silent stretch often begins where the last one ended
  for (let k = 1; k < trk.length; k++) {
    const a = trk[k - 1], b = trk[k], d = dist(a[0], a[1], b[0], b[1]);
    if (road && d > GAP) {
      const s = end === k - 1 && there ? there : nearest(road, a[0], a[1]), e = nearest(road, b[0], b[1]); end = k; there = e;
      if (s.d < 2 && e.d < 2 && e.i > s.i) {
        let len = 0;
        for (let i = s.i + 1; i < e.i; i++) len += dist(road[i - 1][0], road[i - 1][1], road[i][0], road[i][1]);
        if (len < d * 1.8 + 3) for (let i = s.i; i < e.i; i++) pts.push([road[i][0], road[i][1]]);
      }
    }
    pts.push([b[0], b[1]]); first.push(pts.length - 1);
  }
  return { pts, first };
}

export class Ghost {
  private v: LiveMap;
  private m = new Marker({ element: h('<div class="ghost"><i></i></div>'), opacityWhenCovered: '0', subpixelPositioning: true });
  private cam: [number, number] | null = null;
  private trk: TrackPt[] = [];
  private pts: [number, number][] = [];
  private first: number[] = [];
  /** length along the line on the flat map: that is what line-progress measures */
  private flat: number[] = [];
  private cum: number[] = [];
  constructor(v: LiveMap) { this.v = v; }

  start(trk: TrackPt[], road: RoadPt[] | null, cum: number[]): void {
    this.trk = trk; this.cum = cum; this.cam = null;
    ({ pts: this.pts, first: this.first } = fillGaps(trk, road));
    this.flat = [0];
    for (let i = 1; i < this.pts.length; i++) {
      const [a, b] = [this.pts[i - 1], this.pts[i]];
      this.flat.push(this.flat[i - 1] + Math.hypot(((b[1] - a[1]) * Math.PI) / 180, my(b[0]) - my(a[0])));
    }
    this.v.setGhost(this.pts);
    this.show(true);
    this.m.setLngLat([trk[0][1], trk[0][0]]).addTo(this.v.map);
  }
  /** place on the filled line for a place on the recorded one */
  private along(a: At, f: number): { lat: number; lon: number; p: number } {
    const i = a.i, span = this.cum[i] - this.cum[i - 1], t = span ? Math.max(0, Math.min(1, (f * this.cum[this.cum.length - 1] - this.cum[i - 1]) / span)) : 1;
    const x0 = this.first[i - 1], x1 = this.first[i], want = this.flat[x0] + (this.flat[x1] - this.flat[x0]) * t;
    let j = x0 + 1;
    while (j < x1 && this.flat[j] < want) j++;
    const q = this.flat[j] - this.flat[j - 1], k = q ? (want - this.flat[j - 1]) / q : 1, u = this.pts[j - 1], w = this.pts[j];
    return { lat: u[0] + (w[0] - u[0]) * k, lon: u[1] + (w[1] - u[1]) * k, p: want / (this.flat[this.flat.length - 1] || 1) };
  }
  /** go: the map goes along with him. Tells whether it is still on its way */
  frame(a: At, f: number, go: boolean): boolean {
    const map = this.v.map, g = this.along(a, f);
    this.m.setLngLat([g.lon, g.lat]);
    map.setPaintProperty('ghost', 'line-gradient', ['step', ['line-progress'], '#FFD34D', Math.max(1e-6, Math.min(1, g.p)), 'rgba(255,211,77,0)'] as unknown as ExpressionSpecification);
    this.v.earth.time = this.trk[a.i][2] * 1e3;
    if (!this.cam) {
      this.cam = [g.lon, g.lat];
      this.v.fly([g.lat, g.lon], side.matches ? 2.75 : win.w < 700 ? 3.75 + Math.min(0, Math.log2(win.h / 664)) : 4.55 + Math.min(0, Math.log2(win.h / 1000)), calm.matches ? 0 : 34, 0, 1300); // it goes on when the panel makes room on the way
      return true;
    }
    if (go && !map.isMoving()) {
      this.cam = [this.cam[0] + (g.lon - this.cam[0]) * 0.07, this.cam[1] + (g.lat - this.cam[1]) * 0.07];
      this.v.film({ center: this.cam });
    } else if (!go) this.cam = [map.getCenter().lng, map.getCenter().lat];
    map.triggerRepaint();
    return !map.dragPan.isActive() && !map.scrollZoom.isActive() && (map.isMoving() || Math.abs(g.lon - this.cam[0]) + Math.abs(g.lat - this.cam[1]) > 0.02);
  }
  private show(on: boolean): void { void this.v.loaded.then(() => this.v.map.setLayoutProperty('ghost', 'visibility', on ? 'visible' : 'none')); }
  stop(): void {
    this.m.remove(); this.v.earth.time = null; this.cam = null;
    this.show(false);
    this.v.setGhost([]);
    this.v.map.triggerRepaint();
  }
}
