// Yura on the map: one marker with his name, speed and temperature. He glides between points instead of jumping.
import { Marker } from 'maplibre-gl';
import { NAME } from '../core/config.ts';
import { dist } from '../core/route.ts';
import { looks } from '../core/roads.ts';
import { fmtDeg } from '../core/format.ts';
import { picture } from '../core/doing.ts';
import { between } from '../data/api.ts';
import { doing, hasPos, heading, isFresh, live, pos, scene, standing } from '../live.ts';
import type { LiveMap } from '../map/map.ts';
import { shown } from '../core/show.ts';
import { calm, h, pictureOf, put, wide, win } from './dom.ts';
import { openWhy, service, signOf } from './why.ts';

/** the panels and buttons on the map that what is written beside him must not touch */
const panels = (): DOMRect[] => ['.gantry', '#tv', '.side-tab', '#tools', '.seg', ...(wide.matches ? ['.chat'] : [])].flatMap((s) => { const q = document.querySelector(s)?.getBoundingClientRect(); return q?.width ? [q] : []; });

export class YuraMarker {
  el = h(`<div class="yura"><i class="ground"></i><div class="fig"></div><button class="svc" type="button" hidden></button><div class="tag"><b>${NAME}</b><span class="v"></span><span class="t"></span></div><button class="yura-hit" type="button" aria-label="Показати Юру поруч"></button></div>`);
  at: [number, number];
  private marker: Marker;
  private view: LiveMap;
  private from: [number, number]; private to: [number, number];
  /** the bends of the road between the two and how far each of them is, in km */
  private way: [number, number, number][] = []; private course: number | null = null; private looks: number[] | null = null;
  private t0 = 0; private dur = 0; private raf = 0; private lastFix = 0; private shown = false;
  onMove: () => void = () => {};
  /** out of the visitor's sight: his figure is not drawn then */
  away = false;

  constructor(view: LiveMap) {
    this.view = view; if (import.meta.env.MODE === 'bench') Object.assign(window, { __y: this }); // only in the build for measuring
    this.at = this.from = this.to = pos();
    this.el.querySelector('.svc')!.addEventListener('click', (e) => { e.stopPropagation(); openWhy(); });
    this.marker = new Marker({ element: this.el, anchor: 'center', opacityWhenCovered: '0', subpixelPositioning: true }).setLngLat([this.at[1], this.at[0]]);
    view.map.on('pitch', () => this.el.style.setProperty('--pitch', Math.min(75, view.map.getPitch()) + 'deg'));
    this.el.style.setProperty('--pitch', view.map.getPitch() + 'deg');
    new IntersectionObserver(([e]) => { this.away = !e.isIntersecting; }, { rootMargin: '120px' }).observe(this.el.querySelector('.yura-hit')!);
    let last = 0; view.map.on('move', () => { const t = performance.now(); if (t - last > 90) { last = t; this.side(true); } }); view.atRest(() => this.side());
  }
  /** Seen from far away his name stands beside the point: on the side with room, without speed and temperature when both sides are narrow, not at all when it would touch a panel. */
  private side(moving = false): void {
    if (!('far' in document.documentElement.dataset)) { this.around = null; if (!moving) this.clear(); return; } this.clearAt = '';
    if (!moving || !this.around) { // while the map moves the panels and the sign stay as they are: to measure them the browser would arrange the page anew in every picture
      this.el.removeAttribute('data-short'); this.el.removeAttribute('data-tight'); const tag = this.el.querySelector<HTMLElement>('.tag')!;
      this.around = { full: tag.offsetWidth, name: (tag.firstElementChild as HTMLElement).offsetWidth, walls: panels() };
    }
    const { full, name, walls } = this.around, { x, y } = this.view.map.project([this.at[1], this.at[0]]);
    let l = 6, r = win.w - 6;
    for (const q of walls) if (y >= q.top - 20 && y <= q.bottom + 20) { if (q.left + q.right < x * 2) l = Math.max(l, q.right + 6); else r = Math.min(r, q.left - 6); }
    const left = x - 32 - l, right = r - x - 32, w = Math.max(left, right) >= full ? full : name;
    this.el.toggleAttribute('data-short', w !== full); this.el.toggleAttribute('data-right', left < w && right > left); this.el.toggleAttribute('data-tight', Math.max(left, right) < name);
  }
  private around: { full: number; name: number; walls: DOMRect[] } | null = null;
  /** Close by, what stands over his head keeps clear of the buttons: a long name gives way to what kind of place it is, and that to its picture alone. The words of the page name the place anyway. */
  private clear(): void {
    const d = document.documentElement.dataset, b = this.el.querySelector<HTMLElement>('.svc')!, tag = this.el.querySelector('.tag')!, s = b.hidden ? null : signOf(scene()), w = b.querySelector('span');
    if (this.led) { this.clearAt = ''; this.el.removeAttribute('data-short'); return; } // the replay moves on in every picture, and its sign is not shown
    const { x, y } = this.view.map.project([this.at[1], this.at[0]]), k = [b.dataset.k, this.el.dataset.do, this.el.dataset.bed, tag.textContent!.length, win.w, win.h, Math.round(x / 8), Math.round(y / 8), d.side, d.tv, 'chat' in d].join(); if (k === this.clearAt) return; this.clearAt = k;
    const all = panels(), free = (e: Element): boolean => { const r = e.getBoundingClientRect(); return !all.some((q) => r.left < q.right + 4 && r.right > q.left - 4 && r.top < q.bottom + 2 && r.bottom > q.top - 2); };
    this.el.removeAttribute('data-short'); if (!free(tag)) this.el.setAttribute('data-short', '');
    if (!s || !w) return;
    for (const t of [s.text, s.short, '']) { w.textContent = t; b.dataset.form = t ? '' : 'bare'; if (free(b)) return; } b.dataset.form = 'no';
  }
  private clearAt = '';

  /** A ready picture instead of the 3D figure: for saved data, a slow network or a device that cannot draw it. */
  picture(): void { if ('model' in this.el.dataset || this.el.querySelector('img.body')) return; this.el.querySelector('.fig')!.prepend(h('<img class="body" alt="" decoding="async">')); this.dress(); }
  private dress(): void {
    const i = this.el.querySelector<HTMLImageElement>('img.body'), s = scene(); if (!i || 'model' in this.el.dataset) return;
    const f = shown(), src = pictureOf(f === 'car' ? 'car-34' : f ? 'yura-stand' : picture(s, standing())); if (i.getAttribute('src') !== src) i.src = src;
  }

  /** true while the user is moving the map with their own hands */
  private busy(): boolean { const m = this.view.map; return this.view.busy || m.dragPan.isActive() || m.isZooming() || m.isRotating(); }

  update(): void {
    if (!hasPos() || this.led) return;
    if (!this.shown) { this.shown = true; this.marker.addTo(this.view.map); }
    const p = pos(), now = Date.now();
    this.el.toggleAttribute('data-stale', !isFresh(now));
    this.el.dataset.do = doing(now);
    put(this.el.querySelector('.v'), isFresh(now) && live.speed != null && (doing(now) === 'car' || doing(now) === 'walk') ? `${Math.round(live.speed)}\u00a0км/\u2060год` : '');
    put(this.el.querySelector('.t'), live.weather ? fmtDeg(live.weather.temp) : '');
    this.el.toggleAttribute('data-bed', picture(scene(), standing()) === 'yura-sleep');
    this.place_(); this.side(); this.dress();
    if (this.held || (p[0] === this.to[0] && p[1] === this.to[1])) return;
    const far = dist(...this.at, ...p), gap = this.lastFix ? live.seen - this.lastFix : 0;
    this.lastFix = live.seen;
    this.from = [...this.at]; this.to = p; this.course = null;
    if (calm.matches || far > 25 || document.hidden) { this.place(p); if (live.st.follow) this.recenter(); return; }
    // the next point usually comes after the same pause, so he moves all the time instead of stop and go
    this.t0 = performance.now(); this.dur = Math.max(700, Math.min(9000, gap || 1500)); this.along(doing(now) === 'car');
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.step);
  }
  /** the blue sign over his name: the place on the map where he is */
  private place_(): void {
    const b = this.el.querySelector<HTMLButtonElement>('.svc')!, s = signOf(scene()), k = s ? s.icons.join() + s.text : ''; if (b.dataset.k === k) return; b.dataset.k = k; b.hidden = !s; if (!s) return;
    b.innerHTML = `${s.icons.map((i) => service(i)).join('')}<span></span>`; b.querySelector('span')!.textContent = s.text; b.toggleAttribute('data-open', !s.sure); b.setAttribute('aria-label', `${s.sure ? s.text : 'Одне з місць поруч'}. Звідки це відомо`);
  }
  /** Drivers stay on the road: from one place to the next he follows every bend of it. */
  private along(road: boolean): void {
    let km = 0; const l = (road && between(this.from, this.to)) || [this.from, this.to]; this.way = l.map((p, i) => [p[0], p[1], i ? (km += dist(...l[i - 1], ...p)) : 0]);
    this.looks = looks(this.way, (live.raw?.gpsKmh ?? 0) > 8 ? heading() : null); // when he creeps along, the phone does not know the direction well
  }
  private step = (t: number): void => {
    const k = Math.max(0, Math.min(1, (t - this.t0) / this.dur)), w = this.way, km = w[w.length - 1][2] * k; // the first frame can be older than the start
    let i = 1; while (i < w.length - 1 && w[i][2] < km) i++; const a = w[i - 1], b = w[i], u = b[2] > a[2] ? Math.min(1, (km - a[2]) / (b[2] - a[2])) : 1;
    if (this.looks) this.course = this.looks[i - 1];
    this.place([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    if (live.st.follow && !this.held && !this.busy()) {
      // move the map only when it is visible: at least a pixel. Saves the battery
      const m = this.view.map, c = m.project([this.at[1], this.at[0]]), o = m.project(m.getCenter()), d = Math.hypot(c.x - o.x, c.y - o.y);
      if (d > 140) this.recenter(); else if (d >= 0.8 && !m.isMoving()) this.view.film({ center: [this.at[1], this.at[0]] }, true);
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
    cancelAnimationFrame(this.raf); this.from = [...this.at]; this.to = at; this.t0 = performance.now(); this.dur = Math.max(1, ms); this.held = true; this.course = null; this.along(false); if (ms) this.raf = requestAnimationFrame(this.step); else this.place(at);
  }
  /** The preview of the road ahead leads him; what his phone tells waits. words: beside his name */
  lead(at: [number, number], course: number | null, words: string): void {
    if (!this.led) { this.led = true; cancelAnimationFrame(this.raf); this.marker.setOpacity('1', '1'); this.el.dataset.led = ''; this.el.removeAttribute('data-stale'); }
    const d = shown() === 'goal' ? 'stand' : shown() ?? 'car'; if (this.el.dataset.do !== d) { this.el.dataset.do = d; this.dress(); }
    this.course = course; put(this.el.querySelector('.v'), words); this.place(at);
  }
  /** Back to where he is. */
  back(): void { if (!this.led) return; this.led = this.held = false; this.marker.setOpacity('1', '0'); delete this.el.dataset.led; this.course = null; this.at = this.from = this.to = pos(); this.place(this.at); this.update(); }
  private led = false;
  /** He follows his phone again. */
  free(): void { if (!this.held) return; this.held = false; this.update(); }
  private held = false;
  /** screen-space direction of travel for the figure, degrees clockwise from "up the screen" */
  facing(): number { return (this.course ?? heading()) - this.view.map.getBearing(); }
}
