// The 3D map: globe from space, winter style lit by the real sun, terrain, the three route lines, checkpoints, temperatures.
import { GPUInitializationError, LngLat, Map as MlMap, Marker, setWorkerUrl, type GeoJSONSource, type JumpToOptions, type LngLatBoundsLike, type LngLatLike, type MapMouseEvent, type PaddingOptions } from 'maplibre-gl';
import { GLOBE } from '../core/config.ts';
import { bare, lite, small, thrifty, uncovered, untouched } from '../core/device.ts';
import { CapeLayer, sizeOf, steep, tall } from './cape.ts';
import { LAST, R, dist } from '../core/route.ts';
import type { Lines } from '../core/roads.ts';
import type { TrackPt } from '../core/track.ts';
import { fmtDeg } from '../core/format.ts';
import { pictureAt } from '../data/tiles.ts';
import type { TempPoint } from '../data/weather.ts';
import { Earth } from './earth.ts';
import { keepBase, keptBase, type Base } from './base.ts';
import { EASY, linear, palette, under, type Palette } from './palette.ts';
import { mend } from './mend.ts';
import { Programs } from './programs.ts';
import { canPaint } from './ground.ts';
import { ABOVE_EARTH, ABOVE_HOUSES, BETWEEN, FLAT, LIGHTS, OVER_ALL, layers, lights, sky, style, trip, type Trip } from './style.ts';
import type { TownLayer, TownLight } from './town.ts';
import { workerUrl } from './worker.ts';
import { wide, win } from '../ui/dom.ts';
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
const GROUND = 'yuraGround', SPARE = 'yuraSpare';
/** hills are drawn higher than they are: from far above the north looks flat */
const HILLS = 1.5;
/** ms between two pictures of the map while the 3D scene covers it */
const COVERED = 600;

export interface CpInfo { i: number; state: 'done' | 'next' | 'ahead'; temp: number | null }

/** a place around him; icon: the picture on its sign; his: he may be there */
export interface SpotSign { id: string; at: [number, number]; name: string; icon: string; his: boolean }

/** how the camera stands at the end of a flight; center: longitude first */
interface Aim { center: [number, number]; zoom: number; pitch: number; bearing: number; padding: PaddingOptions }

export class LiveMap {
  map: MlMap;
  earth: Earth;
  base: Base = keptBase();
  /** hills in 3D: the visitor's choice, otherwise only where the graphics card does it easily */
  terrain = !lite;
  /** the shading of the hills comes last: roads and names are more important */
  private hills = false;
  pal: Palette;
  /** gap: how far from him the globe may stand at the finish, less in a narrow window */
  pads: PaddingOptions & { gap?: number } = { top: 0, right: 0, bottom: 0, left: 0 };
  /** the style is parsed and layers can be changed */
  loaded: Promise<void>;
  private isLoaded = false;
  private programs: Programs;
  private tiles: string | null;
  private cps = new Map<number, Marker>();
  private pending = new Map<string, unknown>();
  onCheckpoint: (i: number, el: HTMLElement) => void = () => {};

  constructor(container: HTMLElement, alt: number, cloud: number, opt: { center: LngLatLike; zoom: number; pitch: number; bearing: number }, tiles: string | null) {
    this.pal = this.colours(alt, cloud); this.last = [alt, 200, cloud];
    try { const t = localStorage.getItem(GROUND); if (t) this.terrain = t === '1'; } catch { /* private mode */ }
    this.earth = new Earth(lite, lite || opt.zoom > 8); this.earth.on = this.drawn; this.tiles = tiles; // close to the ground the planet is not on the screen yet
    try { this.weary = lite && Date.now() - +(localStorage.getItem(SPARE) ?? 0) < 3 * 864e5; } catch { /* private mode */ } this.spare = small || this.weary;
    this.map = new MlMap({
      container, style: style(this.pal, this.base, { tiles, small: lite, weak: small, hills: false, spare: this.spare }), ...opt, locale: LOCALE,
      attributionControl: false, maplibreLogo: false, maxPitch: 78, minZoom: 1.2, maxZoom: 17.5, renderWorldCopies: false, fadeDuration: 180,
      canvasContextAttributes: { antialias: !lite, powerPreference: 'high-performance' },
      pixelRatio: sharp(), dragRotate: true, pitchWithRotate: true, maxTileCacheZoomLevels: 4, cancelPendingTileRequestsWhileZooming: true,
      reduceMotion: undefined, validateStyle: false, // the style is my own and checked by its types: reading it a second time costs a weak phone a tenth of a second
    });
    this.programs = new Programs(this.map); mend(this.map, () => this.every >= COVERED); if (import.meta.env.MODE === 'bench') Object.assign(window, { __m: this }); // only in the build for measuring
    const inside = this.map as unknown as { _render(t: number): unknown }, draw = inside._render.bind(this.map);
    inside._render = (t) => { if (!this.every || this.due || (this.every < COVERED && this.map.isMoving())) { this.due = false; return draw(t); } this.nap ||= window.setTimeout(() => { this.nap = 0; this.due = true; this.map.triggerRepaint(); }, this.every); return this.map; };
    this.map.touchZoomRotate.enable();
    this.map.touchPitch.enable();
    const behind = (): void => { container.toggleAttribute('data-drawn', this.isLoaded); }; // from now on what is seen beside the map is space
    this.loaded = new Promise((done) => {
      this.map.once('style.load', () => {
        this.isLoaded = true; this.map.once('render', behind);
        this.map.addLayer(this.earth, ABOVE_EARTH);
        this.drawStops();
        this.flush();
        done();
      });
    });
    // The graphics card was taken away, on a phone that happens to pages in the background. Until it is back the map has no style, and the library makes an empty one for whoever asks for something then:
    // with that the map would stay empty for good. So everything waits until the style is here again, as it does at the start.
    let back = (): void => {};
    this.map.on('webglcontextlost', () => {
      this.drop(); // the pictures of the 3D ground die too; the library would hand them to its next painter, and a part of the land would stay empty
      if (this.isLoaded) { this.isLoaded = false; behind(); this.loaded = new Promise((r) => { back = r; }); }
    });
    this.map.on('webglcontextrestored', () => {
      this.programs.watch();
      // the map brings its own layers back, the planet, the houses and the globe are mine; the 3D ground rises again when the tiles are complete, not before
      const again = (): void => {
        if (!this.map.getLayer(ABOVE_EARTH)) { this.map.once('style.load', again); return; }
        this.isLoaded = true; if (this.map.getTerrain()) this.map.setTerrain(null); if (!this.map.getLayer('earth')) this.map.addLayer(this.earth, ABOVE_EARTH); if (this.town && !this.map.getLayer('houses')) this.map.addLayer(this.town, ABOVE_HOUSES); if (this.cape && !this.map.getLayer('cape')) this.map.addLayer(this.cape); this.gather(false);
        this.flush(); back(); this.map.once('render', behind); this.repaint(); void this.still(9000).then(() => this.syncTerrain()); this.map.triggerRepaint();
      };
      again();
    });
    this.pace(sharp());
    this.map.on('movestart', (e) => { if ((e as { originalEvent?: unknown }).originalEvent) { this.again = null; this.touched = true; } }); // the visitor took over
    // terrain only near the ground: from far away it is invisible and costs frames. It rises when the fingers have left, but goes in the very moment the map begins to bend into the globe:
    // for hills on a globe the graphics card would need a dozen programs of their own, and the map would stand still until they are made
    this.map.on('zoomend', () => this.syncTerrain());
    this.map.on('moveend', (e) => { if (!(e as { film?: boolean }).film) this.rested(); });
    this.map.on('zoom', () => { const z = this.map.getZoom(); container.toggleAttribute('data-far', z < 4.7); if (z <= FLAT && this.isLoaded && this.map.getTerrain()) this.level(); });
    this.map.on('moveend', () => { const v = this.map.getCenter().lat > 61.5 && this.map.getZoom() > 8.6; const high = this.map.getCenter().lat > 68.6; if (v !== this.ice || high !== this.high) { this.ice = v; this.high = high; if (this.real || this.hills) this.repaint(); } });
    container.toggleAttribute('data-far', opt.zoom < 4.7);
    // street tiles are blocked in some networks: fall back to Esri streets, as the original did
    let osmErr = 0;
    this.map.on('error', (e) => {
      const src = (e as unknown as { sourceId?: string }).sourceId;
      if (src === 'osm' && ++osmErr === 3 && this.base === 'osm') { this.map.setLayoutProperty('osm', 'visibility', 'none'); this.map.setLayoutProperty('streets', 'visibility', 'visible'); }
    });
  }

  private src(id: string): GeoJSONSource | undefined { return this.map.getSource(id) as GeoJSONSource | undefined; }
  private flush(): void { this.pending.forEach((d, id) => this.src(id)?.setData(d as never)); this.pending.clear(); }
  private data(id: string, d: unknown): void { if (this.isLoaded) this.src(id)?.setData(d as never); else this.pending.set(id, d); }

  /** All his lines go to the map together, once for all changes of this moment, and in a step of their own: with a new place the page has enough to do already. */
  private traces: Partial<Record<Trip, [number, number][][]>> = {}; private drawing = false;
  private trace(t: Partial<Record<Trip, [number, number][][]>>): void {
    Object.assign(this.traces, t); if (this.drawing) return; this.drawing = true;
    void untouched().then(() => { this.drawing = false; this.data('trip', trip((['plan', 'done', 'next', 'gps'] as const).flatMap((k) => (this.traces[k] ?? []).map((c): [Trip, [number, number][]] => [k, c])))); });
  }
  setLines(l: Lines): void { const at = (p: ArrayLike<number>[]): [number, number][][] => [p.map((q): [number, number] => [q[1], q[0]])]; this.trace({ done: at(l.done), next: at(l.next), plan: at(l.plan) }); }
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
    this.trace({ gps: parts });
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
        m = new Marker({ element: el, anchor: 'bottom', offset: [0, -7], opacityWhenCovered: '0', subpixelPositioning: c.i === LAST }).setLngLat(c.i === LAST ? [GLOBE[1], GLOBE[0]] : [r.lon, r.lat]).addTo(this.map);
        this.cps.set(c.i, m); if (c.i === LAST) this.crown();
      }
      const el = m.getElement(), r = R[c.i];
      el.dataset.state = c.state;
      if (c.i === LAST) el.dataset.finish = '';
      el.querySelector('.cp-n')!.innerHTML = c.state === 'done' ? '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.4 5 9.1 9.9 3.4"/></svg>' : c.i === LAST ? '<svg class="cp-g" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.7"/><ellipse cx="6" cy="6" rx="2.1" ry="4.7"/><path d="M1.3 6h9.4"/></svg>' : '' + r.cp;
      el.querySelector('.cp-t')!.textContent = c.temp == null ? '' : fmtDeg(c.temp);
      el.setAttribute('aria-label', `Чекпоінт ${r.cp}, ${r.name}${c.state === 'done' ? ', пройдено' : c.state === 'next' ? ', наступний' : ''}${c.temp == null ? '' : ', ' + fmtDeg(c.temp)}`);
    }
  }

  /** Signs of the road cameras along his way, only those in sight and only where there is room: closer to the ground all of them appear. */
  setCams<T extends { id: string; lat: number; lon: number }>(list: T[], open: (c: T) => void, name: (c: T) => string): void {
    if (!this.pin) this.atRest(() => this.pin!());
    this.pin = () => {
      if (this.tour) return; const b = this.map.getZoom() >= 7.2 ? this.map.getBounds() : null, keep = new Set<string>(), full: [number, number, number, number][] = []; // places on the screen that are taken: half width, half height
      if (b) for (const [i, m] of this.cps) { const p = this.map.project([R[i].lon, R[i].lat]), e = m.getElement(); full.push([p.x, p.y - 7 - e.offsetHeight / 2, e.offsetWidth / 2 + 17, e.offsetHeight / 2 + 17]); }
      if (b && this.him) { const p = this.map.project([this.him[1], this.him[0]]); const [l, r] = this.girth; full.push([p.x + (r - l) / 2, p.y - 50, (l + r) / 2 + 15, 118]); }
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
  /** How far he and his things reach to the left and right of the place where he stands, in pixels: no small sign appears half under his rug or his bed. */
  room(l: number, r: number): void { if (l === this.girth[0] && r === this.girth[1]) return; this.girth = [l, r]; this.pin?.(); this.sign?.(); }
  private girth: [number, number] = [50, 50];
  /** the flight along the road moves the map in every frame: what waits for the end of a movement waits for its end */
  get touring(): boolean { return this.tour; }
  set touring(v: boolean) { this.tour = v; this.again = null; if (this.real) this.repaint(); if (!v) { this.pin?.(); this.sign?.(); this.usePads(true); } }
  private tour = false;
  private pins = new Map<string, Marker>(); private pin: (() => void) | null = null;

  /** Blue service signs of the places around him, close to the ground and where there is room. The ones he may be in come first and always carry their name. */
  setSpots(list: SpotSign[], him: [number, number], tap: () => void): void {
    if (!this.sign) this.atRest(() => this.sign!());
    this.sign = () => {
      if (this.tour) return; const zoom = this.map.getZoom(), keep = new Set<string>(), full: [number, number, number, number][] = [];
      if (zoom >= 13.4 && list.length) {
        const h = this.map.project([him[1], him[0]]), W = innerWidth, H = innerHeight; full.push([h.x, h.y - 92, 96, 128]); const [l, r] = this.girth; full.push([h.x + (r - l) / 2, h.y - 30, (l + r) / 2, 90]); // his figure, his name, the sign over it; his things
        for (const s of list) {
          const p = this.map.project([s.at[1], s.at[0]]), named = s.his || zoom >= 15.2, w = named ? 26 + s.name.length * 4.6 : 20; if (p.x < 0 || p.y < 0 || p.x > W || p.y > H || full.some(([x, y, a, b]) => Math.abs(p.x - x) < a + w && Math.abs(p.y - 24 - y) < b + 20)) continue;
          full.push([p.x, p.y - 24, w, 20]); keep.add(s.id); let m = this.spots.get(s.id);
          if (!m) {
            const el = document.createElement('button'); el.type = 'button'; el.className = 'spot-pin'; el.innerHTML = s.icon + '<span></span>'; el.querySelector('span')!.textContent = s.name; el.setAttribute('aria-label', `${s.name}. Звідки відомо, де Юра`); el.addEventListener('click', (e) => { e.stopPropagation(); tap(); });
            this.spots.set(s.id, m = new Marker({ element: el, anchor: 'bottom', offset: [0, -9], opacityWhenCovered: '0' }).setLngLat([s.at[1], s.at[0]]).addTo(this.map));
          }
          const el = m.getElement(); el.toggleAttribute('data-his', s.his); el.toggleAttribute('data-named', named);
        }
      }
      for (const [id, m] of this.spots) if (!keep.has(id)) { m.remove(); this.spots.delete(id); }
    };
    this.sign();
  }
  private spots = new Map<string, Marker>(); private sign: (() => void) | null = null;

  /** A plate he stands on moves under his feet, so that both can be seen. */
  stepAside(at: [number, number]): void {
    if (this.tour) { this.him = null; return; } const far = this.map.getZoom() < 4.7, p = this.map.project([at[1], at[0]]); this.him = at; this.crown();
    for (const [i, m] of this.cps) {
      if (i === LAST && this.cape) continue;
      const q = this.map.project([R[i].lon, R[i].lat]), under = !far && Math.abs(q.x - p.x) < 95 && q.y - p.y > -60 && q.y - p.y < 70, el = m.getElement();
      if (under === el.hasAttribute('data-under')) continue;
      el.toggleAttribute('data-under', under); m.setOffset(under ? [0, 56] : [0, -7]);
    }
    // close to the finish his own plate would cover that of Nordkapp: it goes above
    const a = this.cape ? this.cps.get(LAST)?.getElement().getBoundingClientRect() : null, b = a?.width ? document.querySelector('.tag')?.getBoundingClientRect() : null; if (!a || !b) return; const low = a.bottom + this.lift, lift = b.width && a.right > b.left - 4 && a.left < b.right + 4 && low > b.top - 4 && low - a.height < b.bottom + 4 ? Math.round(low - b.top + 6) : 0; if (lift !== this.lift) { this.lift = lift; this.crown(); }
  }

  private him: [number, number] | null = null; private cape: CapeLayer | null = null; private above = 7; private beside = 0; private lift = 0; private plate: [string, number] = ['', 0];
  /** The steel globe of Nordkapp stands at the end of the road. */
  showCape(): void {
    if (this.cape || bare) return; const c = (this.cape = new CapeLayer(lite)); c.spot = () => this.finish();
    void this.loaded.then(() => { this.shine(); if (!this.map.getLayer('cape')) this.map.addLayer(c); this.map.on('move', () => this.crown()); this.crown(); });
  }
  /** Where the globe stands on the screen. When he is there it steps aside: both are drawn larger than they are and would stand in each other. */
  private finish(): { x: number; y: number } | null {
    const m = this.map, zoom = m.getZoom(), p = m.project([GLOBE[1], GLOBE[0]]); if (zoom < 5.5) { const q = m.unproject(p); if (Math.abs(q.lat - GLOBE[0]) > 2) return null; } // behind the planet
    const h = this.him && zoom > 4.7 ? m.project([this.him[1], this.him[0]]) : null; if (!h) return p; const wide = 58 + tall(zoom) * 0.42, need = Math.min(wide, this.pads.gap ?? wide), dx = p.x - h.x, dy = Math.abs(p.y - h.y); if (Math.abs(dx) >= need || dy > 130) return p;
    const k = Math.min(1, (130 - dy) / 50); return { x: p.x + ((dx < -wide * 0.4 ? -need : need) - dx) * k, y: p.y };
  }
  /** its plate hangs over the top of the globe */
  private crown(): void {
    const m = this.cps.get(LAST), c = this.cape; if (!m || !c) return; const p = this.map.project([GLOBE[1], GLOBE[0]]), q = this.finish(), up = Math.round(tall(this.map.getZoom()) * Math.cos(steep(this.map.getPitch())) * 1.02 + 12) + this.lift; let x = q ? Math.round(q.x - p.x) : 0;
    if (!wide.matches) { const e = m.getElement(), t = e.textContent!; if (t !== this.plate[0] || !this.plate[1]) this.plate = [t, e.offsetWidth]; x -= Math.round(Math.max(0, Math.min(44, p.x + x + this.plate[1] / 2 - win.w + 66))); } // on a phone the buttons stand on the right
    if (up === this.above && x === this.beside) return; this.above = up; this.beside = x; m.setOffset([x, -up]);
  }

  /** New light: only the properties that changed are touched, and they blend over a second. */
  light(alt: number, az: number, cloud: number, soft = false): Palette {
    const p = this.colours(alt, cloud); this.last = [alt, az, cloud];
    const sunUp = alt > -2, dir = sunUp ? az : 200, high = Math.max(8, Math.min(60, alt + 12));
    this.pal = p;
    this.sun = { alt, az: dir, high };
    const apply = () => {
      this.repaint(soft); this.shine();
      this.map.setSky(sky(p));
      this.map.setLight({ anchor: 'map', position: [1.5, dir, 90 - high], intensity: p.dark ? 0.22 : 0.4, color: p.dark ? '#BCD0F0' : '#FFFFFF' });
      if (this.map.getLayer('relief')) this.map.setPaintProperty('relief', 'hillshade-illumination-direction', dir);
    };
    if (this.isLoaded) apply(); else void this.loaded.then(apply);
    return p;
  }
  private shown = new Map<string, string>();
  /** soft: the change is a big one, over the hills it is shown in steps too */
  private repaint(soft = false): void {
    let some = false;
    for (const l of layers(this.pal, this.base, { hills: this.hills && !(this.tour && this.real) && (!this.spare || (this.high && !this.weary)), ask: this.ask, real: this.real, // on the flight the pictures of the land are enough: the shaded hills would double what it loads
      homes: this.homes, ice: this.ice, small, tour: this.tour, spare: this.spare })) {
      if (l.id === 'ghost' || !this.map.getLayer(l.id)) continue;
      for (const [group, set] of [['paint', 'setPaintProperty'], ['layout', 'setLayoutProperty']] as const) {
        for (const [k, v] of Object.entries((l as unknown as Record<string, object>)[group] ?? {})) {
          if (group === 'layout' && k !== 'visibility') continue;
          const key = l.id + k, s = JSON.stringify(v);
          if (this.shown.get(key) === s) continue;
          const first = !this.shown.has(key);
          this.shown.set(key, s);
          if (first && JSON.stringify(group === 'paint' ? this.map.getPaintProperty(l.id, k as never) : this.map.getLayoutProperty(l.id, k as never)) === s) continue;
          (this.map[set] as (a: string, b: string, c: unknown, o: object) => void)(l.id, k, v, { validate: false }); some = true;
        }
      }
    }
    // over the hills the library keeps the ground as a picture and takes it anew only when a change of colour begins: once more when it has ended
    if (!some || !this.map.terrain) return; clearTimeout(this.fresh); const end = performance.now() + 1100, again = (): void => { this.drop(); this.map.triggerRepaint(); const left = end - performance.now(); if (left > 0) this.fresh = window.setTimeout(again, soft && !lite ? Math.min(left + 20, 130) : left + 20); }; this.fresh = window.setTimeout(again, soft && !lite ? 130 : 1120);
  }
  private fresh = 0;
  /** the 3D ground takes its pictures anew */
  private drop(): void { (this.map.terrain as unknown as { tileManager?: { releaseAllRTT?(): void } } | null)?.tileManager?.releaseAllRTT?.(); }
  setBase(b: Base): void {
    if (b === this.base) return; this.base = b; keepBase(b); this.earth.on = this.drawn; this.light(...this.last, true); this.onBase();
    void this.loaded.then(() => { if (this.town) { this.town.on = this.deep; this.shine(); this.town.look(); } else if (this.asked) void this.showReal(); this.syncTerrain(); this.map.triggerRepaint(); });
  }
  /** the visitor has chosen another map: words and panels follow its light */
  onBase: () => void = () => {};
  /** our own map: winter or light. From far away the picture of the planet belongs to it */
  private get drawn(): boolean { return this.base === 'winter' || this.base === 'easy'; }
  /** the maps with hills, houses and trees */
  private get deep(): boolean { return this.base === 'winter' || this.base === 'sat'; }
  private colours(alt: number, cloud: number): Palette { return this.base === 'easy' ? EASY : palette(alt, cloud); }
  private last: [alt: number, az: number, cloud: number];

  /** Under the 3D scene nobody sees the map: it goes on loading, but draws only now and then and leaves the time to the scene. */
  rest(v: boolean): void { this.slow(v ? COVERED : 0); if (!v) setTimeout(() => this.programs.again(), 2500); }
  private slow(ms: number): void { if (ms === this.every) return; this.every = ms; clearTimeout(this.nap); this.nap = 0; this.map.triggerRepaint(); }
  /** ms between two pictures; 0: as many as the map wants */
  private every = 0; private due = false; private nap = 0;
  /** The relief appears when everything else is drawn. */
  showHills(): void { if (this.hills || bare) return; this.hills = true; void this.loaded.then(() => this.repaint()); }
  /** Last of all the land itself: pictures of it under snow, and every house, lamp and tree when one comes close. */
  async showReal(): Promise<void> {
    this.asked = true; if (bare || this.ask || !canPaint || !this.deep) return; this.ask = true; // the light map and the streets do without, until another one is chosen
    await this.loaded; if (!this.map.hasImage(LIGHTS)) this.map.addImage(LIGHTS, lights());
    this.repaint(); void this.still(7000).then(() => { this.real = true; this.repaint(true); }); // the pictures come first, then the drawn land turns into them
    const { TownLayer } = await import('./town.ts'), t = (this.town = new TownLayer(lite, () => this.tiles ?? (this.map.getSource('omt') as unknown as { tiles?: string[] } | undefined)?.tiles?.[0] ?? null));
    t.on = this.deep; t.onReady = (v) => { this.homes = v; this.repaint(); }; this.shine(); await this.loaded; if (!this.map.getLayer('houses')) this.map.addLayer(t, this.together ? OVER_ALL : ABOVE_HOUSES);
  }
  private asked = false; private ask = false; private real = false; private homes = false; private ice = false; private town: TownLayer | null = null; private sun = { alt: 0, az: 200, high: 30 };
  /** Light for the houses: snow on a roof looks like the snow around it at this hour. */
  private shine(): void {
    const t = this.town, g = this.cape; if (!t && !g) return; const p = this.pal, { alt, az, high } = this.sun, sat = this.base === 'sat', e = linear(sat ? (p.dark ? '#7C8796' : '#E4E8EE') : under('#E3EAF4', p)).map((v) => v / 0.82), day = Math.max(0, Math.min(1, (alt + 1) / 6)), low = Math.max(0, Math.min(1, (9 - alt) / 9)) * day, r = Math.PI / 180, up = Math.sin(high * r);
    const part = 0.26 + 0.2 * day, warm = [1 + 0.35 * low, 1, 1 - 0.38 * low], hour = (new Date().getUTCHours() + Math.round(this.map.getCenter().lng / 15) + 24) % 24;
    const light: TownLight = { sky: e.map((v) => v * (1 - part)) as [number, number, number], key: e.map((v, i) => (v * part * warm[i]) / Math.max(0.3, up)) as [number, number, number], dir: [Math.sin(az * r) * Math.cos(high * r), up, Math.cos(az * r) * Math.cos(high * r)], fog: linear(p.fog), dark: Math.max(0, Math.min(1, (1 - alt) / 5)), awake: hour >= 23 || hour < 6 ? 0.35 : hour >= 22 ? 0.7 : 1, snow: sat ? 0 : 0.4 }; if (t) t.light = light; if (g) g.light = light;
    this.map.triggerRepaint();
  }
  /** Resolves when every tile in sight is drawn, at the latest after ms. */
  still(ms: number): Promise<void> { return new Promise((r) => { const t = setTimeout(r, ms), look = (): void => { if (this.programs.pending) this.map.once('idle', look); else { clearTimeout(t); r(); } }; void this.loaded.then(() => { this.map.once('idle', look); this.map.triggerRepaint(); }); }); } // a map that has long been still says so only after one more picture

  /** the fine lines are left out, see Extra.spare */
  private spare = false;
  /** this device did not keep up; it remembers that for some days */
  private weary = false;
  /** in the mountains of the far north a phone gets the shading of the hills too, on the flat way there nobody misses it */
  private high = false;
  /** A device that does not keep up gets an easier map, so that flights and fingers stay smooth: first the fine lines go, then pixels, then the 3D ground. */
  private pace(full: number): void {
    let n = 0, sum = 0, was = 0, k = 1;
    this.slower = () => { if (this.town) this.town.share *= 0.5; k *= 0.72; const px = Math.max(0.85, full * k); if (px < this.map.getPixelRatio()) this.map.setPixelRatio(px); if (k < 0.6 && this.map.getTerrain()) { this.terrain = false; if (this.tour) this.syncTerrain(); else this.map.once('moveend', () => this.syncTerrain()); } };
    this.map.on('render', () => {
      const t = performance.now(), d = t - was; was = t;
      if (k < 0.5 || d > 500 || !this.map.isMoving()) return;
      sum += d; if (++n < 50) return;
      const avg = sum / n; n = sum = 0;
      if (avg > 26 && lite && !this.weary) { this.weary = this.spare = true; try { localStorage.setItem(SPARE, '' + Date.now()); } catch { /* private mode */ } this.map.once('moveend', () => this.repaint()); } else if (avg > 38) this.slower();
    });
  }
  slower: () => void = () => {};
  syncTerrain(): void {
    if (!this.isLoaded || !this.map.getSource('dem')) return; // while the graphics card is away the map has no sources
    if (this.opening || this.diving) return; // turning the ground on takes the graphics card a moment, never during the opening flight
    const wanted = (): boolean => this.terrain && !this.opening && this.deep && this.map.getZoom() > FLAT, want = wanted();
    if (want === !!this.map.getTerrain() || (want && this.raising)) { this.gather(want && !this.raising); return; }
    if (!want) { this.level(); return; }
    // their programs are made after those the map draws with now, so it has to be on the screen completely once before that
    if (!this.complete) { this.first ??= this.still(4000).then(() => { this.complete = true; this.syncTerrain(); }); return; }
    this.raising = true;
    void this.programs.prepare(true, 'now').then(untouched).then(() => { this.raising = false; if (wanted() && !this.map.getTerrain() && this.map.getSource('dem')) { this.map.setTerrain({ source: 'dem', exaggeration: HILLS }); this.gather(true); this.unfade(); } });
  }
  private raising = false; private complete = false; private first: Promise<void> | null = null;
  private level(): void { this.map.setTerrain(null); this.gather(false); }
  /** Over the 3D ground everything that is painted onto the land lies together. The library keeps a large picture of every piece of land for each group of painted layers
   *  and draws the hills once for each: with the planet, the street lights and the houses in between these were four groups, and half a gigabyte. */
  private gather(on: boolean): void { if (on === this.together || !this.isLoaded) return; this.together = on; for (const [id, above] of BETWEEN) if (this.map.getLayer(id)) this.map.moveLayer(id, on ? OVER_ALL : above); }
  private together = false;
  /** Over the 3D ground the library fades nothing: pictures that were on their way out when it rose would stay invisible, though they are needed again. */
  private unfade(): void {
    const all = (this.map.style as unknown as { tileManagers?: Record<string, { _inViewTiles?: { getAllTiles?(): { resetFadeLogic?(): void }[] } }> } | undefined)?.tileManagers;
    for (const id of ['snow', 'sat']) for (const t of all?.[id]?._inViewTiles?.getAllTiles?.() ?? []) t.resetFadeLogic?.();
  }
  /** Everything is on the screen: now what the map needs close to the ground and what the planet needs, so that no way stops. */
  async readyBelow(line = true): Promise<void> {
    await this.programs.prepare(this.terrain && this.deep, 'flat'); await uncovered(); await this.programs.prepare(false, 'round'); await uncovered();
    const d = this.drawn && this.isLoaded ? this.programs.round() : null; if (d) this.earth.ahead(d, line);
  }
  setTerrain(on: boolean): void { this.terrain = on; try { localStorage.setItem(GROUND, on ? '1' : '0'); } catch { /* fine */ } this.syncTerrain(); }

  /** the part of the screen that nothing covers. animate null: a flight begins right after this and takes it along */
  setPads(p: PaddingOptions & { gap?: number }, animate: boolean | null = true): void {
    const o = this.pads;
    if (o.top === p.top && o.right === p.right && o.bottom === p.bottom && o.left === p.left) return;
    this.pads = p;
    if (animate !== null && !this.opening && !this.diving && !this.tour) this.usePads(animate);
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
  /** the visitor has moved the map */
  touched = false; private opening = false;
  private landAt = 0; private again: (() => void) | null = null;
  /** A flight that can be started once more from where it is, when the free space changes on the way. */
  private flight(to: () => Aim | null, ms: number): void {
    const go = (t: number): void => { const o = (this.aim = to()); if (!o) return; if (t) this.map.flyTo({ ...o, duration: t }); else this.map.jumpTo(o); };
    if (!ms || calm.matches) { this.again = null; go(0); return; }
    this.landAt = performance.now() + ms; this.again = () => go(Math.max(500, this.landAt - performance.now()));
    go(ms);
  }
  private aim: Aim | null = null;
  /** Where the flight ends that is on its way right now: a sight on the way there is nobody's choice. */
  get goal(): Aim | null { return this.again && this.landAt > performance.now() && this.map.isMoving() ? this.aim : null; }

  /** the whole way from Kyiv to the cape; p: what covers the map, when it differs from the usual */
  whole(ms = 1600, free: () => PaddingOptions = () => this.pads): void {
    this.flight(() => this.fit(free()), ms);
  }
  private fit(p: PaddingOptions): Aim | null {
    const was = this.map.getPadding(); this.map.setPadding(p);
    const c = this.map.cameraForBounds(BOUNDS, { padding: { top: 70, right: 24, bottom: 24, left: 24 }, bearing: 0 }); this.map.setPadding(was);
    if (!c?.center) return null;
    const { lng, lat } = LngLat.convert(c.center); return { center: [lng, lat], zoom: Math.min(c.zoom ?? 3.5, 5), pitch: 0, bearing: 0, padding: p };
  }
  /** Calls f whenever the map has come to rest. */
  atRest(f: () => void): void { this.rests.push(f); }
  private rests: (() => void)[] = []; private looked = 0; private late = 0;
  private rested(): void { clearTimeout(this.late); this.looked = performance.now(); for (const f of this.rests) f(); }
  /** The next picture of the flight or the replay: the camera moves on a little, and nobody looks at the page anew before it stands. long: it can go on for hours, as behind his car; then they look once a second. */
  film(o: JumpToOptions, long = false): void {
    this.map.jumpTo(o, { film: true }); clearTimeout(this.late);
    if (long && performance.now() - this.looked > 1000) this.rested(); else this.late = window.setTimeout(() => this.rested(), 300);
  }
  fly(at: [number, number], zoom: number, pitch: number, bearing: number, ms: number): void {
    this.flight(() => ({ center: [at[1], at[0]], zoom, pitch, bearing, padding: this.pads }), ms);
  }
  /** Back to a sight the visitor had, wherever that was. */
  back(at: [number, number], s: { zoom: number; pitch: number; bearing: number; pads: PaddingOptions }, ms: number): void {
    this.flight(() => ({ center: [at[1], at[0]], zoom: s.zoom, pitch: s.pitch, bearing: s.bearing, padding: s.pads }), ms);
  }
  /** Goes to a place seen close from above, as the scene will show it. The free part of the screen is given: it belongs to the scene already. Resolves there. */
  dive(at: [number, number], o: { zoom: number; pitch: number; bearing: number; pads: PaddingOptions }, ms: number): Promise<void> {
    const m = this.map, there = (): void => { if (lite && !this.every) this.slow(130); }; this.again = null; this.diving = true; m.stop(); // landed: on a phone the map only fills in its tiles now and leaves the processor to the scene
    const to = { center: [at[1], at[0]] as [number, number], zoom: o.zoom, pitch: o.pitch, bearing: o.bearing, padding: o.pads };
    if (!ms) { m.jumpTo(to); this.flatten(1); there(); return Promise.resolve(); }
    const from = this.height, t0 = performance.now(), step = (): void => { if (this.diving) this.flatten(from + (1 - from) * Math.min(1, (performance.now() - t0) / ms)); }; m.on('move', step);
    return new Promise((done) => { const end = (): void => { clearTimeout(t); m.off('move', step); m.off('moveend', end); there(); done(); }, t = setTimeout(end, ms + 700); m.on('moveend', end); if (Math.abs(m.getZoom() - o.zoom) > 1.5) m.flyTo({ ...to, duration: ms, curve: 1.3, essential: true }); else m.easeTo({ ...to, duration: ms, essential: true, easing: (k) => 1 - (1 - k) ** 3 }); });
  }
  /** The scene is over, the map has its own height and free space again. */
  rise(): void { this.diving = false; if (this.every < COVERED) this.slow(0); this.flatten(HILLS); }
  /** it stands where the scene needs it: nothing else may move it now */
  get held(): boolean { return this.diving; }
  private diving = false;
  /** how much the hills are raised now; the scene shows them as they are */
  private get height(): number { return (this.map.terrain as { exaggeration?: number } | null)?.exaggeration ?? HILLS; }
  private flatten(k: number): void { const t = this.map.terrain as { exaggeration?: number } | null; if (t && t.exaggeration !== k) { t.exaggeration = k; this.map.triggerRepaint(); } }
  /** metres from the camera to the place it looks at, and the zoom that gives such a distance */
  get reach(): number { return this.span(0) / 2 ** this.map.getZoom(); }
  zoomAt(dist: number): number { return Math.log2(this.span(0) / dist); }
  private span(z: number): number { const m = this.map; return ((sizeOf(m).H / 2 / Math.tan((m.getVerticalFieldOfView() * Math.PI) / 360)) * (40075016.686 * Math.cos((m.getCenter().lat * Math.PI) / 180))) / (512 * 2 ** z); }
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
  /** The pictures of the land around the finish come while the flight is on its way there. */
  warmLand(at: [number, number], from: number, to: number): void {
    if (!this.real || !this.deep || thrifty()) return; const s = Math.sin((at[0] * Math.PI) / 180), fx = at[1] / 360 + 0.5, fy = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    for (let z = from; z <= to; z++) { const n = 2 ** z, x = Math.floor(fx * n - 0.5), y = Math.floor(fy * n - 0.5); for (const dx of [0, 1]) for (const dy of [0, 1]) fetch(pictureAt(z, x + dx, y + dy), { priority: 'low' } as RequestInit).catch(() => {}); }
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
