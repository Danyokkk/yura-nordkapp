// The 3D map: globe from space, winter style lit by the real sun, terrain, the three route lines, checkpoints, temperatures.
import { GPUInitializationError, Map as MlMap, Marker, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike, type LngLatLike, type MapMouseEvent, type PaddingOptions, type VectorTileSource } from 'maplibre-gl';
import { TILES } from '../core/config.ts';
import { bare, lite } from '../core/device.ts';
import { LAST, R, dist } from '../core/route.ts';
import type { Lines } from '../core/roads.ts';
import type { TrackPt } from '../core/track.ts';
import { fmtDeg } from '../core/format.ts';
import type { TempPoint } from '../data/weather.ts';
import { Earth } from './earth.ts';
import { palette, type Palette } from './palette.ts';
import { Programs } from './programs.ts';
import { ABOVE_EARTH, layers, sky, style, type Base } from './style.ts';
import { workerUrl } from './worker.ts';
import { icon } from '../ui/icons.ts';

setWorkerUrl(workerUrl);

export const LOCALE = {
  'AttributionControl.ToggleAttribution': 'Джерела карти', 'Map.Title': 'Карта подорожі', 'Marker.Title': 'Точка на карті',
  'NavigationControl.ResetBearing': 'Повернути північ нагору', 'NavigationControl.ZoomIn': 'Наблизити', 'NavigationControl.ZoomOut': 'Віддалити', 'Popup.Close': 'Закрити',
};
/** Kyiv to Nordkapp, wide enough for the Hamburg bend. */
export const BOUNDS: LngLatBoundsLike = [[8.2, 49.2], [31.6, 71.6]];

const lineOf = (pts: ArrayLike<number>[]) => ({
  type: 'FeatureCollection' as const,
  features: pts.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: pts.map((p) => [p[1], p[0]]) } }] : [],
});
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** pixels of the map for one pixel of the page: sharp where the chip can do it */
const sharp = (): number => Math.min(devicePixelRatio, bare ? 1 : !lite ? 2.5 : matchMedia('(pointer: coarse)').matches ? 2 : 1.5);
const GROUND = 'yuraGround';
/** hills are drawn higher than they are: from far above the north looks flat */
const HILLS = 1.5;

export interface CpInfo { i: number; state: 'done' | 'next' | 'ahead'; temp: number | null }

export class LiveMap {
  map: MlMap;
  earth: Earth;
  base: Base = 'winter';
  /** hills in 3D: the visitor's choice, otherwise only where the graphics card does it easily */
  terrain = !lite;
  /** the shading of the hills comes last: roads and names are more important */
  private hills = false;
  pal: Palette;
  pads: PaddingOptions = { top: 0, right: 0, bottom: 0, left: 0 };
  /** the style is parsed and layers can be changed */
  loaded: Promise<void>;
  private isLoaded = false;
  private programs: Programs;
  private tiles: string | null;
  private cps = new Map<number, Marker>();
  private pending = new Map<string, unknown>();
  onCheckpoint: (i: number, el: HTMLElement) => void = () => {};

  constructor(container: HTMLElement, alt: number, cloud: number, opt: { center: LngLatLike; zoom: number; pitch: number; bearing: number }, tiles: string | null) {
    this.pal = palette(alt, cloud);
    try { const t = localStorage.getItem(GROUND); if (t) this.terrain = t === '1'; } catch { /* private mode */ }
    this.earth = new Earth(lite, lite || opt.zoom > 8); this.tiles = tiles; // close to the ground the planet is not on the screen yet
    this.map = new MlMap({
      container, style: style(this.pal, this.base, { tiles, small: lite, hills: false }), ...opt, locale: LOCALE,
      attributionControl: false, maplibreLogo: false, maxPitch: 78, minZoom: 1.2, maxZoom: 17.5, renderWorldCopies: false, fadeDuration: 180,
      canvasContextAttributes: { antialias: !lite, powerPreference: 'high-performance' },
      pixelRatio: sharp(), dragRotate: true, pitchWithRotate: true, maxTileCacheZoomLevels: 4, cancelPendingTileRequestsWhileZooming: true,
      reduceMotion: undefined,
    });
    this.programs = new Programs(this.map);
    const inside = this.map as unknown as { _render(t: number): unknown }, draw = inside._render.bind(this.map);
    inside._render = (t) => { if (!this.resting || this.due) { this.due = false; return draw(t); } this.nap ||= window.setTimeout(() => { this.nap = 0; this.due = true; this.map.triggerRepaint(); }, 600); return this.map; };
    this.map.touchZoomRotate.enable();
    this.map.touchPitch.enable();
    this.loaded = new Promise((done) => {
      this.map.once('style.load', () => {
        this.isLoaded = true;
        this.map.addLayer(this.earth, ABOVE_EARTH);
        this.drawStops();
        this.pending.forEach((d, id) => this.src(id)?.setData(d as never));
        this.pending.clear();
        done();
      });
    });
    // the map brings its own layers back after the graphics card was taken away, the planet is mine
    this.map.on('webglcontextrestored', () => {
      this.programs.watch();
      // the 3D ground keeps pictures of its tiles: it rises again when the tiles are complete, not before
      const again = (): void => { try { if (this.map.getTerrain()) this.map.setTerrain(null); if (!this.map.getLayer('earth')) this.map.addLayer(this.earth, ABOVE_EARTH); this.repaint(); void this.still(9000).then(() => this.syncTerrain()); this.map.triggerRepaint(); } catch { this.map.once('idle', again); } };
      again();
    });
    this.pace(sharp());
    this.map.on('movestart', (e) => { if ((e as { originalEvent?: unknown }).originalEvent) this.again = null; }); // the visitor took over
    // terrain only near the ground: from far away it is invisible and costs frames
    this.map.on('zoomend', () => this.syncTerrain());
    this.map.on('zoom', () => container.toggleAttribute('data-far', this.map.getZoom() < 4.7));
    container.toggleAttribute('data-far', opt.zoom < 4.7);
    // street tiles are blocked in some networks: fall back to Esri streets, as the original did
    let osmErr = 0, omtErr = tiles ? 0 : 9;
    this.map.on('error', (e) => {
      const src = (e as unknown as { sourceId?: string }).sourceId;
      if (src === 'omt' && ++omtErr === 3) (this.map.getSource('omt') as VectorTileSource | undefined)?.setUrl(TILES); // the address was too old: ask for the current one
      if (src === 'osm' && ++osmErr === 3 && this.base === 'osm') { this.map.setLayoutProperty('osm', 'visibility', 'none'); this.map.setLayoutProperty('streets', 'visibility', 'visible'); }
    });
  }

  private src(id: string): GeoJSONSource | undefined { return this.map.getSource(id) as GeoJSONSource | undefined; }
  private data(id: string, d: unknown): void { if (this.isLoaded) this.src(id)?.setData(d as never); else this.pending.set(id, d); }

  setLines(l: Lines): void { this.data('done', lineOf(l.done)); this.data('next', lineOf(l.next)); this.data('plan', lineOf(l.plan)); }
  /** The recorded track, without the points rebuilt from roads. */
  setGps(trk: TrackPt[]): void {
    const parts: [number, number][][] = [[]];
    let a: TrackPt | null = null;
    for (const p of trk) {
      const cur = parts[parts.length - 1];
      if (p[3]) { if (cur.length) parts.push([]); a = null; continue; }
      if (a && cur.length && dist(a[0], a[1], p[0], p[1]) > 1.5) parts.push([]); // the phone was silent here: no invented straight lines
      parts[parts.length - 1].push([p[1], p[0]]); a = p;
    }
    this.data('gps', { type: 'FeatureCollection', features: parts.filter((c) => c.length > 1).map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } })) });
  }
  setGhost(pts: ArrayLike<number>[]): void { this.data('ghost', lineOf(pts)); }
  setTemps(pts: TempPoint[]): void {
    this.data('temps', { type: 'FeatureCollection', features: pts.map((p) => ({ type: 'Feature', properties: { t: fmtDeg(p[2]), v: p[2] }, geometry: { type: 'Point', coordinates: [p[1], p[0]] } })) });
  }
  private drawStops(): void {
    this.src('stops')?.setData({ type: 'FeatureCollection', features: R.filter((r, i) => !r.cp && i).map((r) => ({ type: 'Feature', properties: { name: r.name }, geometry: { type: 'Point', coordinates: [r.lon, r.lat] } })) });
  }

  setCheckpoints(list: CpInfo[]): void {
    for (const c of list) {
      let m = this.cps.get(c.i);
      if (!m) {
        const el = document.createElement('button'), r = R[c.i];
        el.type = 'button'; el.className = 'cp';
        el.innerHTML = `<span class="cp-n"></span><span class="cp-name">${r.name}</span><span class="cp-t"></span>`;
        el.addEventListener('click', (e) => { e.stopPropagation(); this.onCheckpoint(c.i, el); });
        m = new Marker({ element: el, anchor: 'bottom', offset: [0, -7], opacityWhenCovered: '0' }).setLngLat([r.lon, r.lat]).addTo(this.map);
        this.cps.set(c.i, m);
      }
      const el = m.getElement(), r = R[c.i];
      el.dataset.state = c.state;
      if (c.i === LAST) el.dataset.finish = '';
      el.querySelector('.cp-n')!.innerHTML = c.state === 'done' ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.4 5 9.1 9.9 3.4"/></svg>' : '' + r.cp;
      el.querySelector('.cp-t')!.textContent = c.temp == null ? '' : fmtDeg(c.temp);
      el.setAttribute('aria-label', `Чекпоінт ${r.cp}, ${r.name}${c.state === 'done' ? ', пройдено' : c.state === 'next' ? ', наступний' : ''}${c.temp == null ? '' : ', ' + fmtDeg(c.temp)}`);
    }
  }

  /** Signs of the road cameras along his way, only those in sight and only where there is room: closer to the ground all of them appear. */
  setCams<T extends { id: string; lat: number; lon: number }>(list: T[], open: (c: T) => void, name: (c: T) => string): void {
    if (!this.pin) this.map.on('moveend', () => this.pin!());
    this.pin = () => {
      const b = this.map.getZoom() >= 7.2 ? this.map.getBounds() : null, keep = new Set<string>(), full: [number, number, number, number][] = []; // places on the screen that are taken: half width, half height
      if (b) for (const [i, m] of this.cps) { const p = this.map.project([R[i].lon, R[i].lat]), e = m.getElement(); full.push([p.x, p.y - 7 - e.offsetHeight / 2, e.offsetWidth / 2 + 17, e.offsetHeight / 2 + 17]); }
      for (const c of b ? list : []) {
        if (!b!.contains([c.lon, c.lat])) continue; const p = this.map.project([c.lon, c.lat]); if (full.some(([x, y, w, h]) => Math.abs(p.x - x) < w && Math.abs(p.y - y) < h)) continue;
        full.push([p.x, p.y, 32, 32]); keep.add(c.id); let m = this.pins.get(c.id);
        if (!m) {
          const el = document.createElement('button'); el.type = 'button'; el.className = 'cam-pin'; el.innerHTML = icon('camera', 18); el.addEventListener('click', (e) => { e.stopPropagation(); open(c); });
          this.pins.set(c.id, m = new Marker({ element: el, opacityWhenCovered: '0' }).setLngLat([c.lon, c.lat]).addTo(this.map));
        }
        m.getElement().setAttribute('aria-label', name(c));
      }
      for (const [id, m] of this.pins) if (!keep.has(id)) { m.remove(); this.pins.delete(id); }
    };
    this.pin();
  }
  private pins = new Map<string, Marker>(); private pin: (() => void) | null = null;

  /** A plate he stands on moves under his feet, so that both can be seen. */
  stepAside(at: [number, number]): void {
    const far = this.map.getZoom() < 4.7, p = this.map.project([at[1], at[0]]);
    for (const [i, m] of this.cps) {
      const q = this.map.project([R[i].lon, R[i].lat]), under = !far && Math.abs(q.x - p.x) < 95 && q.y - p.y > -60 && q.y - p.y < 70, el = m.getElement();
      if (under === el.hasAttribute('data-under')) continue;
      el.toggleAttribute('data-under', under); m.setOffset(under ? [0, 56] : [0, -7]);
    }
  }

  /** New light: only the properties that changed are touched, and they blend over a second. */
  light(alt: number, az: number, cloud: number): Palette {
    const p = palette(alt, cloud);
    const sunUp = alt > -2, dir = sunUp ? az : 200, high = Math.max(8, Math.min(60, alt + 12));
    this.pal = p;
    const apply = () => {
      this.repaint();
      this.map.setSky(sky(p));
      this.map.setLight({ anchor: 'map', position: [1.5, dir, 90 - high], intensity: p.dark ? 0.22 : 0.4, color: p.dark ? '#BCD0F0' : '#FFFFFF' });
      if (this.map.getLayer('relief')) this.map.setPaintProperty('relief', 'hillshade-illumination-direction', dir);
    };
    if (this.isLoaded) apply(); else void this.loaded.then(apply);
    return p;
  }
  private shown = new Map<string, string>();
  private repaint(): void {
    for (const l of layers(this.pal, this.base, this.hills)) {
      if (l.id === 'ghost' || !this.map.getLayer(l.id)) continue;
      for (const [group, set] of [['paint', 'setPaintProperty'], ['layout', 'setLayoutProperty']] as const) {
        for (const [k, v] of Object.entries((l as unknown as Record<string, object>)[group] ?? {})) {
          if (group === 'layout' && k !== 'visibility') continue;
          const key = l.id + k, s = JSON.stringify(v);
          if (this.shown.get(key) === s) continue;
          const first = !this.shown.has(key);
          this.shown.set(key, s);
          if (first && JSON.stringify(group === 'paint' ? this.map.getPaintProperty(l.id, k as never) : this.map.getLayoutProperty(l.id, k as never)) === s) continue;
          (this.map[set] as (a: string, b: string, c: unknown) => void)(l.id, k, v);
        }
      }
    }
  }
  setBase(b: Base): void {
    this.base = b;
    void this.loaded.then(() => { this.earth.on = b === 'winter'; this.repaint(); this.map.triggerRepaint(); });
  }

  /** Under the 3D scene nobody sees the map: it goes on loading, but draws only now and then and leaves the time to the scene. */
  rest(v: boolean): void { if (v === this.resting) return; this.resting = v; clearTimeout(this.nap); this.nap = 0; this.map.triggerRepaint(); }
  private resting = false; private due = false; private nap = 0;
  /** The relief appears when everything else is drawn. */
  showHills(): void { if (this.hills || bare) return; this.hills = true; void this.loaded.then(() => this.repaint()); }
  /** Resolves when every tile in sight is drawn, at the latest after ms. */
  still(ms: number): Promise<void> { return new Promise((r) => { const t = setTimeout(r, ms), look = (): void => { if (this.programs.pending) this.map.once('idle', look); else { clearTimeout(t); r(); } }; void this.loaded.then(() => this.map.once('idle', look)); }); }

  /** A slow graphics card gets fewer pixels and, when that is not enough, flat ground, so flights and fingers stay smooth. */
  private pace(full: number): void {
    let n = 0, sum = 0, was = 0, k = 1;
    this.map.on('render', () => {
      const t = performance.now(), d = t - was; was = t;
      if (k < 0.5 || d > 500 || !this.map.isMoving()) return;
      sum += d; if (++n < 50) return;
      const avg = sum / n; n = sum = 0;
      if (avg > 38) { k *= 0.72; const px = Math.max(0.85, full * k); if (px < this.map.getPixelRatio()) this.map.setPixelRatio(px); if (k < 0.6 && this.map.getTerrain()) { this.terrain = false; this.map.once('moveend', () => this.syncTerrain()); } }
    });
  }
  syncTerrain(): void {
    if (!this.isLoaded || !this.map.getSource('dem')) return; // while the graphics card is away the map has no sources
    if (this.opening || this.diving) return; // turning the ground on takes the graphics card a moment, never during the opening flight
    const wanted = (): boolean => this.terrain && !this.opening && this.base !== 'osm' && this.map.getZoom() > 7.2, want = wanted();
    if (want === !!this.map.getTerrain() || (want && this.raising)) return;
    if (!want) { this.map.setTerrain(null); return; }
    this.raising = true;
    void this.programs.prepare(true, false).then(() => { this.raising = false; if (wanted() && !this.map.getTerrain() && this.map.getSource('dem')) this.map.setTerrain({ source: 'dem', exaggeration: HILLS }); });
  }
  private raising = false;
  /** Everything is on the screen: now what the map needs close to the ground, so that coming closer does not stop. */
  readyBelow(): Promise<void> { return this.programs.prepare(this.terrain && this.base !== 'osm', true); }
  setTerrain(on: boolean): void { this.terrain = on; try { localStorage.setItem(GROUND, on ? '1' : '0'); } catch { /* fine */ } this.syncTerrain(); }

  /** the part of the screen that nothing covers */
  setPads(p: PaddingOptions, animate = true): void {
    const o = this.pads;
    if (o.top === p.top && o.right === p.right && o.bottom === p.bottom && o.left === p.left) return;
    this.pads = p;
    if (!this.opening && !this.diving) this.usePads(animate);
  }
  private usePads(animate: boolean): void {
    if (this.again && this.landAt > performance.now()) this.again(); // a flight goes on to its goal, only with the new free space
    else if (animate && !calm.matches) this.map.easeTo({ padding: this.pads, duration: 420, easing: (t) => 1 - (1 - t) ** 3 }); else this.map.setPadding(this.pads);
  }
  /** true during the opening flight: the free space changes a lot then, it is used after landing */
  get busy(): boolean { return this.opening; }
  set busy(v: boolean) {
    const was = this.opening; this.opening = v; if (!was || v) return;
    const o = this.map.getPadding(), p = this.pads;
    if (Math.abs((o.top ?? 0) - (p.top ?? 0)) + Math.abs((o.right ?? 0) - (p.right ?? 0)) + Math.abs((o.bottom ?? 0) - (p.bottom ?? 0)) + Math.abs((o.left ?? 0) - (p.left ?? 0)) > 1) this.usePads(true);
  }
  private opening = false;
  private landAt = 0; private again: (() => void) | null = null;
  /** A flight that can be started once more from where it is, when the free space changes on the way. */
  private flight(go: (ms: number) => void, ms: number): void {
    if (!ms || calm.matches) { this.again = null; go(0); return; }
    this.landAt = performance.now() + ms; this.again = () => go(Math.max(500, this.landAt - performance.now()));
    go(ms);
  }

  /** the whole way from Kyiv to the cape; p: what covers the map, when it differs from the usual */
  whole(ms = 1600, free: () => PaddingOptions = () => this.pads): void {
    this.flight((t) => this.fit(t, free()), ms);
  }
  private fit(ms: number, p: PaddingOptions): void {
    const was = this.map.getPadding(); this.map.setPadding(p);
    const c = this.map.cameraForBounds(BOUNDS, { padding: { top: 70, right: 24, bottom: 24, left: 24 }, bearing: 0 }); this.map.setPadding(was);
    if (!c) return;
    const o = { center: c.center, zoom: Math.min(c.zoom ?? 3.5, 5), pitch: 0, bearing: 0, padding: p };
    if (!ms) this.map.jumpTo(o); else this.map.flyTo({ ...o, duration: ms, essential: false });
  }
  fly(at: [number, number], zoom: number, pitch: number, bearing: number, ms: number): void {
    this.flight((t) => { const o = { center: [at[1], at[0]] as [number, number], zoom, pitch, bearing, padding: this.pads }; if (!t) this.map.jumpTo(o); else this.map.flyTo({ ...o, duration: t, curve: 1.42 }); }, ms);
  }
  /** Goes to a place seen close from above, as the scene will show it. The free part of the screen is given: it belongs to the scene already. Resolves there. */
  dive(at: [number, number], o: { zoom: number; pitch: number; bearing: number; pads: PaddingOptions }, ms: number): Promise<void> {
    const m = this.map; this.again = null; this.diving = true; m.stop();
    const to = { center: [at[1], at[0]] as [number, number], zoom: o.zoom, pitch: o.pitch, bearing: o.bearing, padding: o.pads };
    if (!ms) { m.jumpTo(to); this.flatten(1); return Promise.resolve(); }
    const from = this.height, t0 = performance.now(), step = (): void => { if (this.diving) this.flatten(from + (1 - from) * Math.min(1, (performance.now() - t0) / ms)); }; m.on('move', step);
    return new Promise((done) => { const end = (): void => { clearTimeout(t); m.off('move', step); m.off('moveend', end); done(); }, t = setTimeout(end, ms + 700); m.on('moveend', end); if (Math.abs(m.getZoom() - o.zoom) > 1.5) m.flyTo({ ...to, duration: ms, curve: 1.3, essential: true }); else m.easeTo({ ...to, duration: ms, essential: true, easing: (k) => 1 - (1 - k) ** 3 }); });
  }
  /** The scene is over, the map has its own height and free space again. */
  rise(): void { this.diving = false; this.flatten(HILLS); }
  /** it stands where the scene needs it: nothing else may move it now */
  get held(): boolean { return this.diving; }
  private diving = false;
  /** how much the hills are raised now; the scene shows them as they are */
  private get height(): number { return (this.map.terrain as { exaggeration?: number } | null)?.exaggeration ?? HILLS; }
  private flatten(k: number): void { const t = this.map.terrain as { exaggeration?: number } | null; if (t && t.exaggeration !== k) { t.exaggeration = k; this.map.triggerRepaint(); } }
  /** metres from the camera to the place it looks at, and the zoom that gives such a distance */
  get reach(): number { return this.span(0) / 2 ** this.map.getZoom(); }
  zoomAt(dist: number): number { return Math.log2(this.span(0) / dist); }
  private span(z: number): number { const m = this.map; return ((m.getContainer().clientHeight / 2 / Math.tan((m.getVerticalFieldOfView() * Math.PI) / 360)) * (40075016.686 * Math.cos((m.getCenter().lat * Math.PI) / 180))) / (512 * 2 ** z); }
  /** Asks for the tiles around the landing point in advance, while the globe is still on screen. */
  warm(at: [number, number], from: number, to: number): void {
    const t = this.tiles ?? (this.map.getSource('omt') as unknown as { tiles?: string[] } | undefined)?.tiles?.[0];
    if (!t) return;
    const s = Math.sin((at[0] * Math.PI) / 180), fx = at[1] / 360 + 0.5, fy = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    for (let z = from; z <= to; z++) {
      const n = 2 ** z, x = fx * n - 0.5, y = fy * n - 0.5;
      for (const dx of [0, 1]) for (const dy of [0, 1]) {
        const u = t.replace('{z}', '' + z).replace('{x}', '' + (Math.floor(x) + dx)).replace('{y}', '' + (Math.floor(y) + dy));
        fetch(u, { priority: 'low' } as RequestInit).catch(() => {});
      }
    }
  }
  onHover(show: (lat: number, lon: number, x: number, y: number) => void, hide: () => void): void {
    let t = 0;
    const plan = (e: MapMouseEvent) => {
      hide(); clearTimeout(t);
      if (e.originalEvent.target !== this.map.getCanvas()) return; // over a plate or his figure
      t = window.setTimeout(() => { if (!this.map.isMoving()) show(e.lngLat.lat, e.lngLat.lng, e.point.x, e.point.y); }, 300);
    };
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) this.map.on('mousemove', plan);
    this.map.on('click', plan);
    const off = () => { clearTimeout(t); hide(); };
    this.map.on('mouseout', off); this.map.on('movestart', off);
  }
}
export { GPUInitializationError, Marker };
