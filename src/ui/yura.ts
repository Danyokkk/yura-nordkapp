// Yura on the map: one marker with his name, speed and temperature. He glides between points instead of jumping.
import { Marker } from 'maplibre-gl';
import { NAME } from '../core/config.ts';
import { dist } from '../core/route.ts';
import { fmtDeg } from '../core/format.ts';
import { picture } from '../core/doing.ts';
import { doing, hasPos, heading, isFresh, live, pos, scene, standing } from '../live.ts';
import type { LiveMap } from '../map/map.ts';
import { calm, h, put } from './dom.ts';

export class YuraMarker {
  el = h(`<div class="yura"><i class="ground"></i><div class="fig"></div><div class="tag"><b>${NAME}</b><span class="v"></span><span class="t"></span></div><button class="yura-hit" type="button" aria-label="Показати Юру поруч"></button></div>`);
  at: [number, number];
  private marker: Marker;
  private view: LiveMap;
  private from: [number, number]; private to: [number, number];
  private t0 = 0; private dur = 0; private raf = 0; private lastFix = 0; private shown = false;
  onMove: () => void = () => {};
  /** out of the visitor's sight: his figure is not drawn then */
  away = false;

  constructor(view: LiveMap) {
    this.view = view;
    this.at = this.from = this.to = pos();
    this.marker = new Marker({ element: this.el, anchor: 'center', opacityWhenCovered: '0', subpixelPositioning: true }).setLngLat([this.at[1], this.at[0]]);
    view.map.on('pitch', () => this.el.style.setProperty('--pitch', Math.min(75, view.map.getPitch()) + 'deg'));
    this.el.style.setProperty('--pitch', view.map.getPitch() + 'deg');
    new IntersectionObserver(([e]) => { this.away = !e.isIntersecting; }, { rootMargin: '120px' }).observe(this.el.querySelector('.yura-hit')!);
    let last = 0; view.map.on('move', () => { const t = performance.now(); if (t - last > 90) { last = t; this.side(); } }); view.map.on('moveend', () => this.side());
  }
  /** Seen from far away his name stands beside the point: on the side with room, without speed and temperature when both sides are narrow, not at all when it would touch a panel. */
  private side(): void {
    if (!('far' in document.documentElement.dataset)) return;
    this.el.removeAttribute('data-short');
    const tag = this.el.querySelector<HTMLElement>('.tag')!, full = tag.offsetWidth, name = (tag.firstElementChild as HTMLElement).offsetWidth, { x, y } = this.view.map.project([this.at[1], this.at[0]]);
    let l = 6, r = innerWidth - 6;
    for (const s of ['.gantry', '#tv', '#tools', '.seg']) {
      const q = document.querySelector(s)?.getBoundingClientRect(); if (!q?.width || y < q.top - 20 || y > q.bottom + 20) continue;
      if (q.left + q.right < x * 2) l = Math.max(l, q.right + 6); else r = Math.min(r, q.left - 6);
    }
    const left = x - 32 - l, right = r - x - 32, w = Math.max(left, right) >= full ? full : name;
    this.el.toggleAttribute('data-short', w !== full); this.el.toggleAttribute('data-right', left < w && right > left); this.el.toggleAttribute('data-tight', Math.max(left, right) < name);
  }

  /** A ready picture instead of the 3D figure: for saved data, a slow network or a device that cannot draw it. */
  picture(): void { if ('model' in this.el.dataset || this.el.querySelector('img.body')) return; this.el.querySelector('.fig')!.prepend(h('<img class="body" alt="" decoding="async">')); this.dress(); }
  private dress(): void {
    const i = this.el.querySelector<HTMLImageElement>('img.body'), s = scene(); if (!i || 'model' in this.el.dataset) return;
    const n = picture(s, standing()), src = `/img/${n}${n === 'car-34' ? '' : '-s'}.webp`; if (i.getAttribute('src') !== src) i.src = src;
  }

  /** true while the user is moving the map with their own hands */
  private busy(): boolean { const m = this.view.map; return this.view.busy || m.dragPan.isActive() || m.isZooming() || m.isRotating(); }

  update(): void {
    if (!hasPos()) return;
    if (!this.shown) { this.shown = true; this.marker.addTo(this.view.map); }
    const p = pos(), now = Date.now();
    this.el.toggleAttribute('data-stale', !isFresh(now));
    this.el.dataset.do = doing(now);
    put(this.el.querySelector('.v'), isFresh(now) && live.speed != null && (doing(now) === 'car' || doing(now) === 'walk') ? `${Math.round(live.speed)}\u00a0км/\u2060год` : '');
    put(this.el.querySelector('.t'), live.weather ? fmtDeg(live.weather.temp) : '');
    this.side(); this.dress();
    if (this.held || (p[0] === this.to[0] && p[1] === this.to[1])) return;
    const far = dist(...this.at, ...p), gap = this.lastFix ? live.seen - this.lastFix : 0;
    this.lastFix = live.seen;
    this.from = [...this.at]; this.to = p;
    if (calm.matches || far > 25 || document.hidden) { this.place(p); if (live.st.follow) this.recenter(); return; }
    // the next point usually comes after the same pause, so he moves all the time instead of stop and go
    this.t0 = performance.now(); this.dur = Math.max(700, Math.min(9000, gap || 1500));
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.step);
  }
  private step = (t: number): void => {
    const k = Math.max(0, Math.min(1, (t - this.t0) / this.dur)); // the first frame can be older than the start
    this.place([this.from[0] + (this.to[0] - this.from[0]) * k, this.from[1] + (this.to[1] - this.from[1]) * k]);
    if (live.st.follow && !this.held && !this.busy()) {
      // move the map only when it is visible: at least a pixel. Saves the battery
      const m = this.view.map, c = m.project([this.at[1], this.at[0]]), o = m.project(m.getCenter()), d = Math.hypot(c.x - o.x, c.y - o.y);
      if (d > 140) this.recenter(); else if (d >= 0.8 && !m.isMoving()) m.jumpTo({ center: [this.at[1], this.at[0]] });
    }
    if (k < 1) this.raf = requestAnimationFrame(this.step);
  };
  private place(p: [number, number]): void { this.at = p; this.marker.setLngLat([p[1], p[0]]); this.onMove(); }
  recenter(ms = 900): void {
    if (this.view.busy) return;
    this.view.map.easeTo({ center: [this.at[1], this.at[0]], duration: calm.matches ? 0 : ms, easing: (t) => 1 - (1 - t) ** 3 });
  }
  /** He goes to a place at once and stays there until his phone tells the next one: the scene and the map show him at the same spot. */
  hold(at: [number, number], ms: number): void {
    cancelAnimationFrame(this.raf); this.from = [...this.at]; this.to = at; this.t0 = performance.now(); this.dur = Math.max(1, ms); this.held = true; if (ms) this.raf = requestAnimationFrame(this.step); else this.place(at);
  }
  /** He follows his phone again. */
  free(): void { if (!this.held) return; this.held = false; this.update(); }
  private held = false;
  /** screen-space direction of travel for the figure, degrees clockwise from "up the screen" */
  facing(): number { return heading() - this.view.map.getBearing(); }
}
