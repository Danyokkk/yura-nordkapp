// The 3D map: globe from space, winter style lit by the real sun, terrain, the three route lines, checkpoints, temperatures.
import { GPUInitializationError, Map as MlMap, Marker, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike, type LngLatLike, type MapMouseEvent, type PaddingOptions } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LAST, R, dist } from '../core/route.ts';
import type { Lines } from '../core/roads.ts';
import type { TrackPt } from '../core/track.ts';
import { fmtDeg } from '../core/format.ts';
import type { TempPoint } from '../data/weather.ts';
import { Earth } from './earth.ts';
import { palette, type Palette } from './palette.ts';
import { ABOVE_EARTH, layers, sky, style, type Base } from './style.ts';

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
export const mobileGpu = () => matchMedia('(pointer: coarse)').matches || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;

export interface CpInfo { i: number; state: 'done' | 'next' | 'ahead'; temp: number | null }

export class LiveMap {
  map: MlMap;
  earth: Earth;
  base: Base = 'winter';
  terrain = true;
  pal: Palette;
  pads: PaddingOptions = { top: 0, right: 0, bottom: 0, left: 0 };
  /** the style is parsed and layers can be changed */
  loaded: Promise<void>;
  private isLoaded = false;
  private cps = new Map<number, Marker>();
  private pending = new Map<string, unknown>();
  onCheckpoint: (i: number, el: HTMLElement) => void = () => {};

  constructor(container: HTMLElement, alt: number, cloud: number, opt: { center: LngLatLike; zoom: number; pitch: number; bearing: number }) {
    this.pal = palette(alt, cloud);
    const small = mobileGpu();
    this.earth = new Earth(small);
    this.map = new MlMap({
      container, style: style(this.pal, this.base), ...opt, locale: LOCALE,
      attributionControl: false, maplibreLogo: false, maxPitch: 78, minZoom: 1.2, maxZoom: 17.5, renderWorldCopies: false, fadeDuration: 180,
      canvasContextAttributes: { antialias: !small, powerPreference: 'high-performance' },
      pixelRatio: Math.min(devicePixelRatio, small ? 2 : 2.5), dragRotate: true, pitchWithRotate: true, maxTileCacheZoomLevels: 4, cancelPendingTileRequestsWhileZooming: true,
      reduceMotion: undefined,
    });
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
      const again = (): void => { try { if (!this.map.getLayer('earth')) this.map.addLayer(this.earth, ABOVE_EARTH); this.repaint(); this.syncTerrain(); this.map.triggerRepaint(); } catch { this.map.once('idle', again); } };
      again();
    });
    this.pace(Math.min(devicePixelRatio, small ? 2 : 2.5));
    this.map.on('movestart', (e) => { if ((e as { originalEvent?: unknown }).originalEvent) this.again = null; }); // the visitor took over
    // terrain only near the ground: from far away it is invisible and costs frames
    this.map.on('zoomend', () => this.syncTerrain());
    this.map.on('zoom', () => container.toggleAttribute('data-far', this.map.getZoom() < 4.7));
    container.toggleAttribute('data-far', opt.zoom < 4.7);
    // street tiles are blocked in some networks: fall back to Esri streets, as the original did
    let osmErr = 0;
    this.map.on('error', (e) => {
      const src = (e as unknown as { sourceId?: string }).sourceId;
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
    for (const l of layers(this.pal, this.base)) {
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

  /** A slow graphics card gets fewer pixels, so flights and fingers stay smooth. */
  private pace(full: number): void {
    let n = 0, sum = 0, was = 0, k = 1;
    this.map.on('render', () => {
      const t = performance.now(), d = t - was; was = t;
      if (k < 0.5 || d > 500 || !this.map.isMoving()) return;
      sum += d; if (++n < 50) return;
      const avg = sum / n; n = sum = 0;
      if (avg > 38) { k *= 0.72; const px = Math.max(0.85, full * k); if (px < this.map.getPixelRatio()) this.map.setPixelRatio(px); }
    });
  }
  syncTerrain(): void {
    if (!this.isLoaded || !this.map.getSource('dem')) return; // while the graphics card is away the map has no sources
    const want = this.terrain && this.base !== 'osm' && this.map.getZoom() > 7.2, has = !!this.map.getTerrain();
    if (want !== has) this.map.setTerrain(want ? { source: 'dem', exaggeration: 1.5 } : null);
  }
  setTerrain(on: boolean): void { this.terrain = on; this.syncTerrain(); }

  /** the part of the screen that nothing covers */
  setPads(p: PaddingOptions, animate = true): void {
    const o = this.pads;
    if (o.top === p.top && o.right === p.right && o.bottom === p.bottom && o.left === p.left) return;
    this.pads = p;
    if (!this.opening) this.usePads(animate);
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
  /** Asks for the tiles around the landing point in advance, while the globe is still on screen. */
  warm(at: [number, number], from: number, to: number): void {
    const t = (this.map.getSource('omt') as unknown as { tiles?: string[] } | undefined)?.tiles?.[0];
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
