// What the preview picture of his stream shows, by plain measurements: brightness, colour, a few straight edges. No AI, and the picture stays in the browser.
// It only advises. Every limit was tried on 400 pictures of his trip whose place is known: when it says inside or outside it is right 19 times out of 20,
// and it stays silent for the rest. A dark picture, for one, says nothing: a hotel room without light looks like the street at night.
const W = 64, H = 36, FW = 220, FH = 124;
type Pixels = ArrayLike<number>;

/** inside: null when the picture does not tell; desk: he sits at his computer and shares its screen; pause: only the card for a broken line is shown */
export interface Shot { inside: boolean | null; desk: boolean; pause: boolean }

const light = (p: Pixels, i: number): number => p[i] * 0.2126 + p[i + 1] * 0.7152 + p[i + 2] * 0.0722;
/** Shares and means of a picture of 64 × 36 pixels. The corners with his widget, the chat and the logo do not count. blue: how much of the upper half is sky */
export function measure(p: Pixels): { black: number; mean: number; warm: number; blue: number } {
  let n = 0, black = 0, mean = 0, warm = 0, blue = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, l = light(p, i); if (y < H / 2 && p[i + 2] > p[i] + 8 && l > 70) blue++;
    if ((y < 6 && (x < 11 || x >= 43)) || (y >= 33 && x < 9)) continue;
    n++; mean += l; warm += p[i] - p[i + 2]; if (l < 20) black++;
  }
  return { black: black / n, mean: mean / n, warm: warm / n, blue: blue / (W * H / 2) };
}

/** While he shares the screen of his computer, his camera sits small in the upper left corner and the plate with the town hangs under it. 0..2; 0.75 is sure */
export function desk(p: Pixels): number {
  const g = (x: number, y: number): number => light(p, (y * FW + x) * 4), X = Math.round(FW * 0.285), Y = Math.round(FH * 0.285);
  const edge = (from: number, to: number, a: number, b: number, diff: (k: number, t: number) => number): number => { // the straightest line between two places, and how much of it is there
    let best = 0, share = 0;
    for (let k = from; k < to; k++) { const d: number[] = []; for (let t = a; t < b; t++) d.push(diff(k, t)); const m = [...d].sort((u, v) => u - v)[d.length >> 1]; if (m >= best) { best = m; share = d.filter((v) => v > 14).length / d.length; } }
    return share;
  };
  const side = edge(X - 3, X + 3, 2, Y - 2, (x, y) => Math.abs(g(x + 1, y) - g(x, y))), foot = edge(Y - 3, Y + 3, 2, X - 2, (y, x) => Math.abs(g(x, y + 1) - g(x, y)));
  const plate = (top: number): number => { // pale paper above a red strip
    let pale = 0, red = 0;
    for (let y = 0; y < 17; y++) for (let x = 1; x < 31; x++) { const i = ((top + y) * FW + x) * 4, [r, gr, b] = [p[i], p[i + 1], p[i + 2]]; if ((r + gr + b) / 3 > 135 && Math.max(r, gr, b) - Math.min(r, gr, b) < 60) pale++; if (y > 8 && r > 110 && r > gr * 1.8 && r > b * 1.6) red++; }
    return Math.min(1, pale / 255) * Math.min(1, red / 60);
  };
  return Math.min(side, foot) + 1.5 * (plate(36) - plate(0));
}

// «Впав інтернет, скоро вернусь!» stands at the same place every time. The picture behind it is an old one, so it says nothing about now.
export const LETTERS = [1233, 1331, 1359, 1364, 1368, 1383, 1388, 1392, 1395, 1399, 1409, 1414, 1418, 1430, 1477, 1483, 1489, 1508, 1512, 1516, 1531, 1536, 1548, 1564, 1571, 1660, 1678, 1782];
export const GAPS = [1231, 1329, 1353, 1360, 1366, 1381, 1389, 1397, 1404, 1411, 1417, 1429, 1436, 1476, 1488, 1506, 1511, 1525, 1529, 1537, 1551, 1561, 1569, 1632, 1663, 1680, 1780, 1784];
/** The letters are white: by how much they are brighter than the gaps between them. On the card by 46 at least, also in a blurred picture, elsewhere by 20 at most. */
export function standby(p: Pixels): boolean {
  const mean = (at: number[]): number => at.reduce((s, k) => s + light(p, ((100 + Math.floor(k / 122)) * FW + 50 + (k % 122)) * 4), 0) / at.length;
  return mean(LETTERS) - mean(GAPS) > 32;
}

/** small: 64 × 36, fine: 220 × 124 pixels; sun: its height above the horizon where he is, degrees */
export function tell(small: Pixels, fine: Pixels, sun: number): Shot {
  if (standby(fine)) return { inside: null, desk: false, pause: true };
  if (desk(fine) >= 0.75) return { inside: true, desk: true, pause: false };
  const m = measure(small);
  const room = sun < -4 ? (m.mean >= 90 && m.black <= 0.15) || (m.mean >= 60 && m.black <= 0.2 && m.warm >= 25) /* a flat with warm lamps */ : m.mean >= 60 && m.black <= 0.05 && m.blue <= 0.1 && m.warm >= 25, sky = sun >= -4 && m.blue >= 0.15 && m.mean >= 90 && m.warm <= 25;
  return { inside: room ? true : sky ? false : null, desk: false, pause: false };
}
/** The preview picture, read. at: when it was taken, unix ms. null: no picture, or a browser that does not show its pixels */
export async function look(url: string, sun: number): Promise<(Shot & { at: number }) | null> {
  try {
    const r = await fetch(url); if (!r.ok || r.redirected) return null; // another address: the channel is off
    const till = Date.parse(r.headers.get('expires') ?? ''), at = till ? Math.min(Date.now(), till - 5 * 60e3) : Date.now() - 2 * 60e3; // Twitch makes a new one every five minutes, and each is valid for five
    const im = await createImageBitmap(await r.blob()), c = document.createElement('canvas');
    const read = (w: number, h: number): Uint8ClampedArray => { c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const s = tell(read(W, H), read(FW, FH), sun); im.close(); return { ...s, at };
  } catch { return null; }
}
