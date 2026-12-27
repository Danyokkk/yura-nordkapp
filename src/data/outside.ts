// Is he inside or outside? At night the preview picture of his stream tells it without any AI: outside a good part of it is black, in a room little is.
// Measured on 24 pictures of 25 December 2026, all taken in the dark: rooms 0 to 31 % black, outside 34 to 75 %, once 26 % right under the lamps of a station.
// A dark website on his computer is black too, but it is full of boxes: 38 long upright edges, a street at night has 11 at most (27 December).
const W = 64, H = 36, BLACK = 20, OUTSIDE = 0.33, BOXES = 20, FINE = [640, 360] as const;

/** How much of the picture is black, 0..1. The corners with his widget, the chat and the logo do not count. rgba: 64 × 36 pixels */
export function black(rgba: ArrayLike<number>): number {
  let n = 0, all = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if ((y < 6 && (x < 11 || x >= 43)) || (y >= 33 && x < 9)) continue;
    const i = (y * W + x) * 4; all++;
    if (rgba[i] * 0.2126 + rgba[i + 1] * 0.7152 + rgba[i + 2] * 0.0722 < BLACK) n++;
  }
  return n / all;
}
/** Upright edges that run dead straight for 30 pixels or more: shelves, door frames, windows of a computer. rgba: w × h pixels */
export function upright(rgba: ArrayLike<number>, w: number, h: number): number {
  const g = (i: number): number => rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114; let n = 0;
  for (let x = 1; x < w; x++) for (let y = 0, run = 0; y <= h; y++) {
    const i = (y * w + x) * 4; if (y < h && Math.abs(g(i) - g(i - 4)) > 10) { run++; continue; }
    if (run >= 30) n++; run = 0;
  }
  return n;
}
/** null: the picture tells nothing, for example because the camera is in his pocket */
export const verdict = (b: number, edges = 0): boolean | null => (b > 0.95 ? null : b >= OUTSIDE && edges < BOXES);

/** Only for the dark hours. null: no picture or a browser that does not show its pixels */
export async function outside(url: string): Promise<boolean | null> {
  try {
    const r = await fetch(url); if (!r.ok || r.redirected) return null; // another address: the channel is off
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas');
    const read = (w: number, h: number): Uint8ClampedArray => { c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const b = black(read(W, H)), yes = verdict(b, b >= OUTSIDE ? upright(read(...FINE), ...FINE) : 0); im.close(); return yes;
  } catch { return null; }
}
