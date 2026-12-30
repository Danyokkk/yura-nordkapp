import type { ExpressionSpecification, FilterSpecification, LayerSpecification, SkySpecification, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import { TILES } from '../core/config.ts';
import { CIRCLE } from '../core/miles.ts';
import { NAMES_UK } from '../data/names.ts';
import { pictures } from '../data/tiles.ts';
import { SNOW, canPaint } from './ground.ts';
import type { Base } from './base.ts';
import { under, type Palette } from './palette.ts';

type Ex = ExpressionSpecification;

/** Value by zoom: z(1.5, 5, 1, 10, 4) */
const z = (base: number, ...s: (number | string | Ex)[]): Ex => ['interpolate', ['exponential', base], ['zoom'], ...s] as unknown as Ex;
const inClass = (...c: string[]): FilterSpecification => ['match', ['get', 'class'], c, true, false] as FilterSpecification;
const all = (...f: FilterSpecification[]): FilterSpecification => ['all', ...f] as FilterSpecification;
const notTunnel: FilterSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];

/** The fonts of the page, see app.css. Without a glyph address the library draws the letters itself, so no letter files are downloaded; it takes weight and slant from these names. */
const TEXT = 'Fixel Medium', BOLD = 'Fixel Semibold', SLANT = 'Fixel Italic';

/** Ukrainian name, then our own list for the far north, then the local name in Latin letters. */
const LATIN = ['coalesce', ['get', 'name:latin'], ['get', 'name'], ''], uk = Object.entries(NAMES_UK).flat();
/** the same as nameOf() in names.ts */
const NAME: Ex = ['coalesce', ['get', 'name:uk'], ['match', ['coalesce', ['get', 'name:no'], ''], ...uk, ['match', LATIN, ...uk, ['case', ['all', ['has', 'name:no'], ['in', ' - ', LATIN]], ['get', 'name:no'], LATIN]]]] as unknown as Ex;

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
/** From here on up the picture of the Earth covers the land, and a single tile of it weighs half a megabyte: borders and names come from a small file of our own */
const FAR = 5; const OVER = 5.7;
const geo = (): SourceSpecification => ({ type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
const line = (): SourceSpecification => ({ type: 'geojson', data: { type: 'FeatureCollection', features: [] }, lineMetrics: true, tolerance: 0.3, buffer: 32 });
const dem = (maxzoom: number): SourceSpecification => ({
  type: 'raster-dem', tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'], tileSize: 512, encoding: 'terrarium', maxzoom,
  attribution: '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>',
});

/** tiles: address of the vector tiles when our server has already told it; small: hills in less detail */
/** the picture with the street lights, see lights() */
export const LIGHTS = 'lights';
/** Many small warm lights with a soft shine around them, laid over the towns again and again. Every tile with a town gets a copy of it, and the page copies it dot by dot: nobody sees a difference to one twice as fine. */
export function lights(): ImageData {
  const N = 512, size = 256, c = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true })!; c.scale(size / N, size / N); let s = 7; const r = (): number => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const spot = (x: number, y: number, size: number, color: string, a: number): void => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { const X = x + dx, Y = y + dy; if (X < -size || Y < -size || X > N + size || Y > N + size) continue; const g = c.createRadialGradient(X, Y, 0, X, Y, size); g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(0.35, `rgba(${color},${a * 0.36})`); g.addColorStop(1, `rgba(${color},0)`); c.fillStyle = g; c.fillRect(X - size, Y - size, size * 2, size * 2); } };
  for (let i = 0; i < 26; i++) spot(r() * N, r() * N, 60 + 60 * r(), '255,150,60', 0.10);
  for (let i = 0; i < 26; i++) { let x = r() * N, y = r() * N; const a = r() * 6.283, step = 19 + 9 * r(), warm = r() < 0.7; for (let k = 0, n = 4 + r() * 9; k < n; k++) { x += Math.cos(a) * step; y += Math.sin(a) * step; const b = 0.55 + 0.45 * r(); spot(x, y, 13, warm ? '255,158,72' : '255,205,150', 0.46 * b); spot(x, y, 3.6, warm ? '255,206,140' : '255,240,214', b); } } // lamps stand in rows along the streets
  return c.getImageData(0, 0, size, size);
}

export interface Look { tiles: string | null; small: boolean; /** a weak device, see Extra.small: the zoom from which a layer is there is set here once and for all */ weak: boolean; hills: boolean; /** see Extra.spare */ spare: boolean }
/** what is shown beside the plain map. hills: the relief, it comes after the roads and the names; ask: pictures of the land are on their way; real: they are shown, under snow; homes: the houses stand there, the boxes go; ice: the lakes are frozen */
export interface Extra { hills: boolean; ask?: boolean; real?: boolean; homes?: boolean; ice?: boolean; /** weak device: pictures of the land only close to it */ small?: boolean; /** the flight along the road ahead is on */ tour?: boolean; /** a phone: the fine lines are left out, colours and roads stay. A third of the drawing, and hardly anybody sees the difference */ spare?: boolean }
const sources = (o: Look): Record<string, SourceSpecification> => ({
  omt: { type: 'vector', ...(o.tiles ? { tiles: [o.tiles] } : { url: TILES }), minzoom: FAR, maxzoom: 14 } as SourceSpecification,
  far: { type: 'geojson', data: `/data/far.json?v=${__BUILD__}`, tolerance: 0.4 },
  dem: dem(o.small ? 11 : 12),
  relief: dem(o.small ? 9 : 12),
  sat: {
    type: 'raster', tiles: pictures(), tileSize: 256, maxzoom: 17,
    attribution: 'Знімки: Esri, Maxar, Earthstar Geographics',
  },
  ...(canPaint ? { snow: { type: 'raster', tiles: [SNOW], tileSize: o.small ? 384 : 256, minzoom: 8, maxzoom: 17, attribution: 'Знімки: Esri, Maxar, Earthstar Geographics' } as SourceSpecification } : {}),
  osm: {
    type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19,
    attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
  },
  streets: {
    type: 'raster', tiles: [ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 18, attribution: 'Карта: Esri',
  },
  // everything he draws on the map lies in one source, and the layers of a source lie together: at every change of the source the graphics card needs new masks of all tiles
  trip: { type: 'geojson', data: trip([]), tolerance: 0.3, buffer: 32 },
  ghost: line(), stops: geo(), temps: geo(),
});

/** the kinds of lines in the source of the trip */
export type Trip = 'arctic' | 'plan' | 'done' | 'next' | 'gps';
type Trace = { type: 'Feature'; properties: { k: Trip }; geometry: { type: 'LineString'; coordinates: [number, number][] } };
/** The lines of the trip, all together. The Arctic Circle is always there. */
export const trip = (l: [Trip, [number, number][]][]): { type: 'FeatureCollection'; features: Trace[] } => ({
  type: 'FeatureCollection', features: [['arctic', Array.from({ length: 121 }, (_, i) => [i * 3 - 180, CIRCLE])] as [Trip, [number, number][]], ...l].filter(([, c]) => c.length > 1).map(([k, c]) => ({ type: 'Feature', properties: { k }, geometry: { type: 'LineString', coordinates: c } })),
});

/** The planet is a ball as long as one sees that it is one. From here on the map is flat: the graphics card then needs half the commands, and the bend would be a few pixels. */
export const FLAT = 7.6, ROUND = 6.4;
/** The layer of the custom globe goes right before this one. */
export const ABOVE_EARTH = 'border4';
/** The houses go right before this one. */
export const ABOVE_HOUSES = 'plan-case';
/** What stands between the layers that are painted onto the ground, each with the layer above it, and the first layer over all painted ones. */
export const BETWEEN = [['earth', ABOVE_EARTH], ['lamps', 'rail'], ['building', 'arctic-case'], ['houses', ABOVE_HOUSES]] as const, OVER_ALL = 'l-road';

export function layers(p: Palette, base: Base, { hills, ask = false, real = false, homes = false, ice = false, small = false, tour = false, spare = false }: Extra): LayerSpecification[] {
  // drawn: our own lines on plain ground, winter or light; rich: with everything that is only there for the eye
  const winter = base === 'winter', easy = base === 'easy', osm = base === 'osm', sat = base === 'sat', drawn = winter || easy, rich = winter && !spare, snowy = winter && real, from = small ? 11 : 8.4, full = from + (tour && !small ? 0.3 : 1.2); // on the flight along the road the pictures are there from its height on
  /** close to the ground a road looks like a road: wet asphalt or driven snow, in the light of the hour */
  const way = (plain: string, seen: string): string | Ex => (snowy ? (['interpolate', ['linear'], ['zoom'], from + 1.2, plain, 13.4, under(seen, p)] as unknown as Ex) : plain);
  /** the drawn land takes the colours of the pictures where these take over: a picture that is still on its way leaves no hole */
  const land = (plain: string, seen: string): string | Ex => (snowy ? (['interpolate', ['linear'], ['zoom'], from + 0.1, plain, full, seen] as unknown as Ex) : plain);
  /** without its dark edge a white road on snow would not be seen */
  const plainRoad = (c: string): string => (rich || easy || p.dark ? c : p.roadCase);
  const vis = (on: boolean) => ({ visibility: on ? 'visible' : 'none' } as const);
  const label = sat ? '#FFFFFF' : p.label, label2 = sat ? '#E7EEF7' : p.label2, halo = sat ? 'rgba(6,14,26,.78)' : osm ? '#FFFFFF' : p.halo;
  const road = (id: string, cls: string[], min: number, w: Ex, color: string | Ex, cap: 'butt' | 'round' = 'round', opacity: number | Ex = 1, on = drawn): LayerSpecification => ({
    id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: min, filter: all(inClass(...cls), notTunnel),
    layout: { 'line-cap': cap, 'line-join': 'round', ...vis(on) }, paint: { 'line-color': color, 'line-width': w, 'line-opacity': opacity },
  });
  const fill = (id: string, layer: string, cls: string[] | null, color: string | Ex, opacity: number | Ex, min = 0, on = drawn): LayerSpecification => ({
    id, type: 'fill', source: 'omt', 'source-layer': layer, minzoom: min, ...(cls ? { filter: inClass(...cls) } : {}),
    layout: vis(on), paint: { 'fill-color': color, 'fill-opacity': opacity, 'fill-antialias': layer === 'water' },
  }) as LayerSpecification;
  const text = (id: string, layer: string, min: number, max: number, filter: FilterSpecification | null, font: string, size: Ex | number, color: string, extra: object = {}, paint: object = {}, field: Ex = NAME): LayerSpecification => ({
    id, type: 'symbol', source: 'omt', 'source-layer': layer, minzoom: min, maxzoom: max, ...(filter ? { filter } : {}),
    layout: { 'text-field': field, 'text-font': [font], 'text-size': size, 'text-max-width': 8, 'text-padding': 4, ...vis(!osm), ...extra },
    paint: { 'text-color': color, 'text-halo-color': halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4, ...paint },
  }) as LayerSpecification;
  /** names that are seen from space too: close up from the tiles, from far away out of our own file */
  const far = (id: string, layer: string, min: number, max: number, kind: string, filter: FilterSpecification | null, font: string, size: Ex, extra: object, paint: object): LayerSpecification[] => {
    const { 'source-layer': _of, ...own } = text(id + '-far', layer, min, OVER, ['==', ['get', 'k'], kind] as FilterSpecification, font, size, '#fff', { ...extra, 'symbol-sort-key': ['get', 'r'] }, paint, ['get', 'n'] as unknown as Ex) as LayerSpecification & { 'source-layer'?: string };
    return [{ ...own, source: 'far' } as LayerSpecification, text(id, layer, FAR, max, filter, font, size, '#fff', extra, paint)];
  };
  const mine = (id: string, k: Trip[], color: string | Ex, width: Ex, opacity: number | Ex, more: object = {}, min = 0): LayerSpecification => ({
    id, type: 'line', source: 'trip', minzoom: min, filter: ['match', ['get', 'k'], k, true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, 'line-opacity': opacity, ...more },
  }) as LayerSpecification;
  /** the Arctic Circle, the line he crosses behind Rovaniemi */
  const polar = sat ? '#E3EEFF' : osm ? '#1F5FD0' : p.dark ? '#A9CBFF' : '#1F5FD0', polarNear = (c: string): string | Ex => (snowy ? ['interpolate', ['linear'], ['zoom'], from + 0.1, polar, full, c] as unknown as Ex : polar), mot = ['motorway', 'trunk'], cs = (a: Ex) => a;

  return [
    { id: 'bg', type: 'background', paint: { 'background-color': drawn ? land(p.land, '#D3DCE6') : sat ? '#0A1626' : '#AAD3DF' } },
    fill('wood', 'landcover', ['wood'], land(p.wood, '#7D8993'), z(1, 5, 0.5, 9, 0.9), 4, winter),
    fill('ice', 'landcover', ['ice'], p.ice, 0.9, 0, winter),
    fill('town', 'landuse', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail'], land(p.town, '#CBD4DE'), z(1, 6, p.townOpacity * 1.6, 12, p.townOpacity, 15, p.townOpacity * 0.6), 5),
    ...(canPaint ? [
      { id: 'snow', type: 'raster', source: 'snow', minzoom: from, layout: vis(winter && (ask || real)), paint: { 'raster-fade-duration': 260, 'raster-opacity': snowy ? z(1, from + 0.1, 0, full, 1) : 0 } },
      { id: 'veil', type: 'background', minzoom: from, layout: vis(winter && (ask || real)), paint: { 'background-color': p.veil, 'background-opacity': snowy ? z(1, from + 0.1, 0, full, p.veilA) : 0 } },
    ] as LayerSpecification[] : []),
    { id: 'sat', type: 'raster', source: 'sat', layout: vis(sat), paint: { 'raster-fade-duration': 200, 'raster-brightness-max': p.dark ? 0.62 : 1, 'raster-saturation': p.dark ? -0.35 : -0.05, 'raster-contrast': p.dark ? 0.05 : 0 } },
    { id: 'streets', type: 'raster', source: 'streets', layout: vis(false), paint: { 'raster-fade-duration': 200 } },
    { id: 'osm', type: 'raster', source: 'osm', layout: vis(osm), paint: { 'raster-fade-duration': 200 } },
    {
      id: 'relief', type: 'hillshade', source: 'relief', minzoom: 5, layout: vis((winter || sat) && hills),
      paint: {
        'hillshade-method': 'igor', 'hillshade-shadow-color': p.hillShadow, 'hillshade-highlight-color': p.hillLight, 'hillshade-accent-color': p.hillShadow,
        'hillshade-exaggeration': hills ? z(1, 5, 0, 6.5, (sat ? 0.25 : p.hill), 13, (sat ? 0.2 : p.hill)) : 0,
        'hillshade-illumination-direction': 200, 'hillshade-illumination-anchor': 'map',
      },
    } as LayerSpecification,
    // the street lights of a town as one sees them from a plane; close to the ground every lamp stands at its place
    ...(canPaint ? [{ ...fill('gleam', 'landuse', ['residential', 'suburb', 'neighbourhood', 'commercial', 'industrial', 'retail'], '', 1, from), layout: vis(snowy && p.dark), paint: { 'fill-pattern': LIGHTS, 'fill-opacity': z(1, from + 0.4, 0, from + 1.8, 1, homes ? 13.4 : 14.6, 1, homes ? 14.1 : 16, 0) } }] as LayerSpecification[] : []),
    { ...fill('water', 'water', null, p.water, 1), paint: { 'fill-color': p.water, 'fill-antialias': true } } as LayerSpecification,
    // frozen lakes lie over the open water: with a colour of its own for every shape the water would need another drawing program, and the map would stop for it
    { ...fill('lake', 'water', null, under('#CFDAE7', p), z(1, from + 0.1, 0, full, 1), from), filter: ['match', ['get', 'class'], ['ocean', 'dock', 'swimming_pool'], false, true], layout: vis(ice && snowy) } as LayerSpecification,
    { id: 'shore', type: 'line', source: 'omt', 'source-layer': 'water', minzoom: 5, layout: vis(rich), paint: { 'line-color': p.shore, 'line-width': z(1, 5, 0.4, 12, 1.2), 'line-opacity': 0.7 } },
    { id: 'stream', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 8, layout: vis(rich), paint: { 'line-color': p.stream, 'line-width': z(1.4, 8, 0.6, 14, 3) } },
    {
      id: 'border4', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5, filter: all(['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1]),
      layout: vis(rich || sat), paint: { 'line-color': sat ? '#FFFFFF' : p.border, 'line-opacity': 0.32, 'line-width': 0.8, 'line-dasharray': [3, 3] },
    },
    { id: 'border2-far', type: 'line', source: 'far', maxzoom: OVER, filter: ['==', ['get', 'k'], 'b'], layout: { 'line-join': 'round', ...vis(!osm) }, paint: { 'line-color': '#FFFFFF', 'line-opacity': z(1, 2, 0.35, FAR, 0.6, OVER, 0), 'line-width': z(1, 2, 0.5, 6, 1.2) } },
    {
      id: 'border2-halo', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: FAR, filter: all(['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1]),
      layout: { 'line-join': 'round', ...vis(rich) }, paint: { 'line-color': p.borderHalo, 'line-opacity': z(1, 4, 0, 6, 0.8), 'line-width': z(1, 4, 2, 10, 6) },
    },
    {
      id: 'border2', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: FAR, filter: all(['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1]),
      layout: { 'line-join': 'round', ...vis(!osm) },
      paint: { 'line-color': ['interpolate', ['linear'], ['zoom'], 5, '#FFFFFF', 6.4, sat ? '#FFFFFF' : p.border] as unknown as Ex, 'line-opacity': z(1, 2, 0.35, 5, 0.6, 7, 0.95), 'line-width': z(1, 2, 0.5, 6, 1.2, 12, 2.4) },
    },
    {
      id: 'lamps', type: 'circle', source: 'omt', 'source-layer': 'place', minzoom: 5.6, maxzoom: 14.5, filter: inClass('city', 'town', 'village'), layout: vis(winter),
      paint: {
        'circle-color': '#FFB45A', 'circle-blur': 1, 'circle-pitch-alignment': 'map',
        'circle-opacity': z(1, 5.6, 0, 6.6, p.dark ? 0.5 : 0, snowy ? from : 12, p.dark ? (snowy ? 0.4 : 0.34) : 0, snowy ? from + 2 : 14.5, 0),
        'circle-radius': z(1.75, 6, ['match', ['get', 'class'], 'city', 15, 'town', 6, 1.5] as unknown as Ex, 13, ['match', ['get', 'class'], 'city', 330, 'town', 190, 60] as unknown as Ex),
      },
    } as LayerSpecification,
    road('rail', ['rail'], 9, z(1.4, 9, 0.6, 14, 1.6), p.rail, 'butt', 0.8, rich),
    road('path', ['path', 'track'], 13, z(1.4, 13, 0.8, 17, 3), p.road, 'round', 0.6, rich),
    road('minor-case', ['minor', 'service'], 12.5, z(1.5, 12.5, 0.8, 18, 18), way(p.roadCase, '#E9EEF4'), 'butt', 0.8, rich),
    road('minor', ['minor', 'service'], 11.5, z(1.5, 11.5, 0.4, 14, 1.8, 18, 15), way(plainRoad(p.road), '#B4BECB')),
    road('mid-case', ['secondary', 'tertiary'], 9, cs(z(1.5, 9, 1.4, 14, 6, 18, 26)), way(p.roadCase, '#EDF1F6'), 'butt', 1, rich),
    road('mid', ['secondary', 'tertiary'], 8, z(1.5, 8, 0.5, 14, 4.2, 18, 22), way(plainRoad(p.road), '#8C96A3')),
    road('primary-case', ['primary'], 7.5, z(1.5, 7.5, 1.6, 14, 8.5, 18, 32), way(p.roadCase, '#F1F4F8'), 'butt', 1, rich),
    road('primary', ['primary'], 6, z(1.5, 6, 0.5, 14, 6, 18, 27), way(plainRoad(p.road), '#6C7582')),
    road('big-case', mot, 6, z(1.5, 6, 1.6, 14, 10, 18, 36), way(p.roadCase, '#F4F6FA'), 'butt', 1, rich),
    road('big', mot, 4.8, z(1.5, 4.8, 0.4, 8, 1.6, 14, 7.5, 18, 30), way(plainRoad(p.roadBig), '#59616D')),
    {
      id: 'building', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13.5, layout: vis(winter && !homes),
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': p.building, 'fill-extrusion-roof-color': p.buildingTop, 'fill-extrusion-opacity': 0.92, 'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': z(1, 13.5, 0, 14.6, ['coalesce', ['get', 'render_height'], 6] as unknown as Ex), 'fill-extrusion-base': z(1, 13.5, 0, 14.6, ['coalesce', ['get', 'render_min_height'], 0] as unknown as Ex),
      },
    } as LayerSpecification,

    // over the pictures of the land the Arctic Circle is a light dash on a blue line: it must be seen on dark forest and on snow
    mine('arctic-case', ['arctic'], '#1F5FD0', z(1, 6, 3, 9, 5, 14, 7.5), snowy || sat ? z(1, from + 0.1, 0, full, 0.72) : 0, {}, 6),
    { ...mine('arctic', ['arctic'], polarNear('#F4F8FF'), z(1, 3, 1.3, 6, 2, 9, 2.8, 14, 4), z(1, 3, 0, 4.2, 0.95), { 'line-dasharray': [4, 2.4] }, 3), layout: { 'line-cap': 'butt' } } as LayerSpecification,

    // the trip itself
    mine('plan-case', ['plan'], 'rgba(20,10,4,.55)', z(1.3, 2, 3.6, 8, 6, 14, 9), z(1, 4, 0.9, 7, p.dark ? 0.7 : 0.18)),
    mine('plan', ['plan'], ['interpolate', ['linear'], ['zoom'], 5, '#FFC59E', 6.4, p.plan] as unknown as Ex, z(1.3, 2, 2, 8, 3.6, 14, 6), 1, { 'line-dasharray': [0.1, 1.9] }),
    mine('way-case', ['done', 'next'], p.doneCase, z(1.3, 2, 3.4, 8, 7, 14, 12, 15.2, 10, 17, 7), p.dark ? 0.85 : 1),
    mine('done', ['done'], p.done, z(1.3, 2, 2, 8, 4.4, 14, 8, 15.2, 6.4, 17, 4), 1),
    mine('next', ['next'], p.next, z(1.3, 2, 2, 8, 4.4, 14, 8, 15.2, 6.4, 17, 4), 1),
    mine('gps', ['gps'], p.gps, z(1.3, 9, 1, 14, 2.4), z(1, 9.5, 0, 11, 0.9), {}, 9.5),

    // labels
    { ...text('l-road', 'transportation_name', 8, 24, ['all', ['has', 'ref'], ['<=', ['get', 'ref_length'], 7], inClass('motorway', 'trunk', 'primary', 'secondary')] as FilterSpecification, BOLD, 10.5, sat ? '#fff' : p.label2, { 'symbol-placement': 'line', 'text-rotation-alignment': 'viewport', 'symbol-spacing': 420, 'text-padding': 24, 'text-pitch-alignment': 'viewport' }, {}, ['slice', ['get', 'ref'], 0, 6] as unknown as Ex) },
    { ...text('l-street', 'transportation_name', 14, 24, inClass('primary', 'secondary', 'tertiary', 'minor'), TEXT, 11.5, label2, { 'symbol-placement': 'line' }) },
    {
      id: 'l-arctic', type: 'symbol', source: 'trip', minzoom: 4.2, filter: ['==', ['get', 'k'], 'arctic'],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 640, 'text-field': 'Полярне коло', 'text-font': [SLANT], 'text-size': z(1, 4, 11.5, 10, 15), 'text-offset': [0, -0.9], 'text-letter-spacing': 0.03, 'text-padding': 6, 'text-rotation-alignment': 'viewport', 'text-pitch-alignment': 'viewport' },
      paint: { 'text-color': polarNear('#FFFFFF'), 'text-halo-color': snowy ? ['interpolate', ['linear'], ['zoom'], from + 0.1, halo, full, '#1B4FA8'] as unknown as Ex : halo, 'text-halo-width': 1.6, 'text-halo-blur': 0.3 },
    } as LayerSpecification,
    ...far('l-water', 'water_name', 3, 24, 'w', null, SLANT, z(1, 3, 11, 9, 14), { 'text-letter-spacing': 0.04, 'text-max-width': 6 }, {
      'text-color': ['interpolate', ['linear'], ['zoom'], 5, '#BFD8F5', 6.4, sat ? '#CFE3FF' : p.waterLabel], 'text-halo-color': ['interpolate', ['linear'], ['zoom'], 5, 'rgba(6,18,40,.5)', 6.4, halo], 'text-halo-width': 1.1,
    }),
    text('l-peak', 'mountain_peak', 11, 24, ['all', ['has', 'name'], ['<=', ['get', 'rank'], 2]], TEXT, 11, label2, vis(winter || sat), {}, ['case', ['has', 'ele'], ['concat', NAME, '\n', ['to-string', ['get', 'ele']], ' м'], NAME] as unknown as Ex),
    text('l-village', 'place', 10, 24, inClass('village', 'suburb', 'hamlet'), TEXT, z(1, 10, 11, 15, 15), label2, { 'symbol-sort-key': ['get', 'rank'] }),
    text('l-town', 'place', 7.5, 24, inClass('town'), TEXT, z(1, 7.5, 11.5, 14, 19), label, { 'symbol-sort-key': ['get', 'rank'] }),
    text('l-city', 'place', 5, 15, inClass('city'), BOLD, z(1, 5, 11.5, 12, 22), label, { 'symbol-sort-key': ['get', 'rank'] }),
    ...far('l-country', 'place', 2, 8, 'c', all(inClass('country'), ['<=', ['get', 'rank'], 4]), BOLD, z(1, 2, 10, 6, 17), { 'text-letter-spacing': 0.02, 'symbol-sort-key': ['get', 'rank'] },
      { 'text-color': ['interpolate', ['linear'], ['zoom'], 5, '#FFFFFF', 6.4, label], 'text-halo-color': ['interpolate', ['linear'], ['zoom'], 5, 'rgba(6,14,26,.55)', 6.4, halo], 'text-halo-width': 1.5, 'text-opacity': z(1, 2, 0.75, 4, 0.92) }),

    // small cities of the route, only when there is room for them
    { id: 'stops', type: 'circle', source: 'stops', minzoom: 7, paint: { 'circle-radius': 4.5, 'circle-color': '#FFFFFF', 'circle-stroke-width': 2.5, 'circle-stroke-color': p.done, 'circle-pitch-alignment': 'map' } },
    {
      id: 'temps', type: 'symbol', source: 'temps', minzoom: 3.2,
      layout: { 'text-field': ['get', 't'], 'text-font': [BOLD], 'text-size': z(1, 4, 11.5, 9, 14), 'text-padding': 14 },
      paint: {
        'text-color': ['interpolate', ['linear'], ['get', 'v'], -25, '#8FB8FF', -10, '#BBD6FF', 0, '#E6F1FF', 5, '#FFE3C2', 15, '#FFC48A'] as unknown as Ex,
        'text-halo-color': 'rgba(8,20,40,.86)', 'text-halo-width': 1.6,
      },
    },
    // replay: the part of the track that has already been replayed
    { id: 'ghost', type: 'line', source: 'ghost', layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' }, paint: { 'line-width': z(1.3, 2, 2.6, 8, 5.5, 14, 9), 'line-gradient': ['step', ['line-progress'], '#FFD34D', 0.000001, 'rgba(255,211,77,0)'] as unknown as Ex } },
  ];
}

export const sky = (p: Palette): SkySpecification => ({
  'sky-color': p.sky, 'horizon-color': p.horizon, 'fog-color': p.fog, 'fog-ground-blend': 0.72, 'horizon-fog-blend': 0.7, 'sky-horizon-blend': 0.85,
  'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.55, 3, 0.35, 5, 0.12, 6.5, 0],
});

export const style = (p: Palette, base: Base, o: Look): StyleSpecification => ({
  version: 8,
  projection: { type: ['interpolate', ['linear'], ['zoom'], ROUND, 'vertical-perspective', FLAT, 'mercator'] as unknown as 'globe' },
  transition: { duration: 900, delay: 0 },
  light: { anchor: 'map', position: [1.5, 200, 40], intensity: 0.35 },
  sky: sky(p),
  sources: sources(o),
  layers: layers(p, base, { hills: o.hills, small: o.weak, spare: o.spare }),
});
