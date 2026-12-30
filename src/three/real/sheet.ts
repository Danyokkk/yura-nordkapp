// Where water, forest, roads and houses are around him, drawn from a sheet of the map. Nothing here needs the page: a worker does it, see beside.ts.
import type { VectorTile } from '@mapbox/vector-tile';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const WIDTH: Record<string, number> = { motorway: 11, trunk: 9, primary: 8, secondary: 7, tertiary: 6.5, minor: 5.5, service: 4, track: 2.6, path: 0, rail: 3 };
/** Draws water, forest and roads of a map tile into the three colours of a picture of size x size points; metres: how wide the tile is. Red: water (half: lakes and rivers, full: the sea), green: forest, blue: roads and houses. */
export function sheet(c: Pen, t: VectorTile, metres: number, size: number): void {
  const k = size / 4096; c.globalCompositeOperation = 'source-over'; c.fillStyle = '#000'; c.fillRect(0, 0, size, size); c.globalCompositeOperation = 'lighten'; c.lineCap = 'round'; c.lineJoin = 'round';
  const each = (name: string, f: (p: Record<string, string | number | boolean>, path: () => void, type: number) => void): void => {
    const L = t.layers[name]; for (let i = 0; i < (L?.length ?? 0); i++) { const v = L.feature(i), s = (size / (v.extent || 4096)); f(v.properties, () => { c.beginPath(); for (const r of v.loadGeometry()) { r.forEach((p, j) => (j ? c.lineTo(p.x * s, p.y * s) : c.moveTo(p.x * s, p.y * s))); if (v.type === 3) c.closePath(); } }, v.type); }
  };
  const m = 4096 / metres * k; // points of the picture per metre
  each('landcover', (p, path, type) => { if (type !== 3) return; const g = p.class === 'wood' ? 255 : p.subclass === 'scrub' || p.subclass === 'heath' ? 60 : p.class === 'wetland' ? 45 : 0; if (g) { path(); c.fillStyle = `rgb(0,${g},0)`; c.fill('evenodd'); } });
  each('landuse', (p, path, type) => { if (type === 3 && p.class === 'residential') { path(); c.fillStyle = 'rgb(0,34,0)'; c.fill('evenodd'); } }); // gardens
  each('water', (p, path, type) => { if (type !== 3 || p.brunnel === 'tunnel') return; path(); c.fillStyle = p.class === 'ocean' ? '#f00' : 'rgb(140,0,0)'; c.fill('evenodd'); });
  each('waterway', (p, path) => { const w = p.class === 'river' ? 9 : p.class === 'canal' ? 6 : 1.6; if (p.brunnel === 'tunnel' || w * m < 0.5) return; path(); c.strokeStyle = 'rgb(140,0,0)'; c.lineWidth = w * m; c.stroke(); });
  each('transportation', (p, path, type) => {
    if (p.brunnel === 'tunnel') return; if (type === 3) { path(); c.fillStyle = '#00f'; c.fill(); return; }
    const w = WIDTH[('' + p.class).replace('_construction', '')] ?? 0; if (!w) return; path(); c.strokeStyle = p.class === 'track' ? 'rgb(0,0,120)' : '#00f'; c.lineWidth = Math.max(w * m, 0.8); c.stroke();
  });
  each('building', (_, path, type) => { if (type !== 3) return; path(); c.fillStyle = 'rgb(0,0,90)'; c.fill(); });
}
