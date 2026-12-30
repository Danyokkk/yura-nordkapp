// How far around him the real place knows the ground, the map and the satellite pictures, and which files its first look needs.
// Nothing here needs three.js: the downloads begin at the tap, before the code of the scene has come.
import { lite } from '../../core/device.ts';
import { Frame } from '../../core/frame.ts';
import { DEM, pictureAt } from '../../data/tiles.ts';

/** Zooms of the height tiles near, around and up to the horizon, and how far each reaches, metres. On phones the finest cell of the ground is three metres wide: heights every four metres are enough. The finest ones are there for Norway only. */
export const heights = (norway: boolean): [number, number][] => (lite ? [[13, 240], [11, 1700], [9, 9000]] : [...(norway ? [[15, 330]] : []), [14, 700], [12, 2400], [9, 16500]] as [number, number][]);
/** how far around him the map sheets are asked for, metres */
export const SHEETS = lite ? 450 : 750;
/** Four squares around him, each four times as wide as the one before: zoom of the satellite pictures and of the map sheets in every one of them. */
export const LEVELS = 4, ZOOM = [17, 15, 13, 11], SHEET = [14, 14, 12, 10];
/** so many picture tiles fit across one square; its points along a side */
export const ACROSS = lite ? 2 : 4, PX = 256 * ACROSS;
/** the middle of a square moves in steps of so many points */
export const STEPS = 32;

/** What the first look at a place needs, the most important first: the pictures from his feet outwards. tiles: address of the vector tiles. */
export function first(lat: number, lon: number, tiles: string, norway: boolean): { url: string; soon: boolean }[] {
  const f = new Frame(lat, lon), out: { url: string; soon: boolean }[] = [], put = (u: string, soon: boolean, t: { z: number; x: number; y: number }[]): void => { for (const q of t) out.push({ url: u.replace('{z}/{x}/{y}', `${q.z}/${q.x}/${q.y}`), soon }); };
  put(tiles, true, f.tiles(14, 0, 0, SHEETS)); for (const [z, r] of heights(norway).slice(0, 2)) put(DEM, true, f.tiles(z, 0, 0, r));
  for (const z of ZOOM.slice(0, 2)) {
    const n = 2 ** z * 256, cx = Math.round((f.mx(0) * n) / STEPS) * STEPS, cy = Math.round((f.my(0) * n) / STEPS) * STEPS, h = PX / 2, all: { url: string; soon: boolean; far: number }[] = [];
    for (let y = Math.floor((cy - h) / 256); y <= Math.floor((cy + h - 1) / 256); y++) for (let x = Math.floor((cx - h) / 256); x <= Math.floor((cx + h - 1) / 256); x++) all.push({ url: pictureAt(z, x, y), soon: false, far: Math.hypot(x * 256 + 128 - cx, y * 256 + 128 - cy) });
    out.push(...all.sort((a, b) => a.far - b.far));
  }
  return out;
}
