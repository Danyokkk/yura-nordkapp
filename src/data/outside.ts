// Is he inside or outside? At night the preview picture of his stream tells it without any AI: outside a good part of it is black, in a room little is.
// Measured on 24 pictures of 25 December 2026, all taken in the dark: rooms 0 to 31 % black, outside 34 to 75 %, once 26 % right under the lamps of a station.
const W = 64, H = 36, BLACK = 20, OUTSIDE = 0.33;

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
/** null: the picture tells nothing, for example because the camera is in his pocket */
export const verdict = (b: number): boolean | null => (b > 0.95 ? null : b >= OUTSIDE);

/** Only for the dark hours. null: no picture or a browser that does not show its pixels */
export async function outside(url: string): Promise<boolean | null> {
  try {
    const r = await fetch(url); if (!r.ok || r.redirected) return null; // another address: the channel is off
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, W, H); im.close();
    return verdict(black(g.getImageData(0, 0, W, H).data));
  } catch { return null; }
}
