// His cardboard sign, drawn like the real one: the road number in a green box and letters pulled with a thick blue marker.
type Pt = [number, number];
const arc = (cx: number, cy: number, rx: number, ry: number, a: number, b: number, n = 12): Pt[] => Array.from({ length: n + 1 }, (_, i) => { const t = ((a + ((b - a) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as Pt; });
/** strokes on a 0..1 grid, y down */
const O = [arc(0.5, 0.5, 0.48, 0.5, -80, 285, 24)], GLYPH: Record<string, Pt[][]> = {
  A: [[[0, 1], [0.5, 0], [1, 1]], [[0.2, 0.66], [0.8, 0.64]]], B: [[[0, 1], [0, 0]], [[0, 0], ...arc(0.45, 0.24, 0.42, 0.24, -90, 90), [0, 0.48]], [[0, 0.48], ...arc(0.5, 0.74, 0.46, 0.26, -90, 90), [0, 1]]],
  C: [arc(0.55, 0.5, 0.52, 0.5, -45, -315, 18)], D: [[[0, 1], [0, 0]], [[0, 0], ...arc(0.35, 0.5, 0.62, 0.5, -90, 90, 16), [0, 1]]], E: [[[0.95, 0], [0, 0], [0, 1], [0.95, 1]], [[0, 0.48], [0.75, 0.47]]],
  G: [[...arc(0.55, 0.5, 0.52, 0.5, -45, -340, 18), [1, 0.55], [0.6, 0.55]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.48]]], I: [[[0.5, 0], [0.5, 1]]], K: [[[0, 0], [0, 1]], [[0.95, 0], [0.05, 0.55], [1, 1]]], L: [[[0, 0], [0, 1], [0.9, 1]]],
  M: [[[0, 1], [0.05, 0], [0.5, 0.65], [0.95, 0], [1, 1]]], N: [[[0, 1], [0, 0], [1, 1], [1, 0]]], O, Ø: [...O, [[0.05, 1.05], [0.95, -0.05]]], P: [[[0, 1], [0, 0]], [[0, 0], ...arc(0.48, 0.28, 0.46, 0.28, -90, 90), [0, 0.56]]], R: [[[0, 1], [0, 0]], [[0, 0], ...arc(0.48, 0.26, 0.44, 0.26, -90, 90), [0, 0.52]], [[0.35, 0.52], [1, 1]]],
  S: [[...arc(0.5, 0.25, 0.42, 0.25, -30, -210, 12), [0.7, 0.55], ...arc(0.5, 0.75, 0.44, 0.25, -35, 160, 12)]], T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]], U: [[[0, 0], [0, 0.65], ...arc(0.5, 0.65, 0.5, 0.35, 180, 0, 12), [1, 0]]], V: [[[0, 0], [0.5, 1], [1, 0]]],
  0: O, 1: [[[0.2, 0.2], [0.55, 0], [0.55, 1]]], 2: [[...arc(0.5, 0.28, 0.45, 0.28, 190, 380, 12), [0, 1], [1, 1]]], 3: [[...arc(0.45, 0.25, 0.42, 0.25, -150, 90, 12)], [...arc(0.45, 0.74, 0.48, 0.26, -90, 150, 12)]], 4: [[[0.7, 1], [0.7, 0], [0, 0.68], [1, 0.68]]], 5: [[[0.9, 0], [0.1, 0], [0.08, 0.45], ...arc(0.45, 0.68, 0.48, 0.32, -110, 140, 12)]],
  6: [[[0.8, 0.02], ...arc(0.48, 0.68, 0.46, 0.32, 200, 560, 20)]], 7: [[[0, 0], [1, 0], [0.4, 1]]], 8: [arc(0.5, 0.25, 0.38, 0.25, 0, 360, 18), arc(0.5, 0.75, 0.46, 0.25, 0, 360, 18)], 9: [[...arc(0.5, 0.3, 0.44, 0.3, 20, 380, 20), [0.7, 1]]],
};
/** a hand that never draws twice the same line, but always the same for the same text */
function hand(seed: number): () => number { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; }; }

function word(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, pen: number, color: string, r: () => number, passes = 3): void {
  const wide = (c: string) => (c === 'I' || c === '1' ? 0.45 : c === 'M' ? 1.2 : 1), gap = 0.36, total = [...text].reduce((a, c) => a + wide(c), 0) + gap * (text.length - 1), k = w / total; let at = x;
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = color;
  for (const c of text) {
    const cw = k * wide(c), dy = r() * h * 0.025, tilt = r() * 0.035;
    for (const line of GLYPH[c] ?? []) for (let p = 0; p < passes; p++) {
      g.globalAlpha = p ? 0.5 : 0.86; g.lineWidth = pen * (p ? 0.72 : 1); g.beginPath();
      line.forEach(([px, py], i) => { const X = at + px * cw + (py - 0.5) * tilt * h + r() * pen * 0.1 + (p ? r() * pen * 0.16 : 0), Y = y + dy + py * h + r() * pen * 0.1; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); });
      g.stroke();
    }
    at += cw + k * gap;
  }
  g.globalAlpha = 1;
}

/** road: 'E4' or null, text: capital letters. base: the clean cardboard of the model, if it has one */
export function drawSign(road: string | null, text: string, base: CanvasImageSource | null): HTMLCanvasElement {
  const W = 1024, H = 652, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, r = hand(text.length * 7919 + (road?.length ?? 0) * 104729 + 17);
  g.fillStyle = '#b58a5c'; g.fillRect(0, 0, W, H);
  if (base) g.drawImage(base, 0, 0, W, H);
  else {
    for (let x = 0; x < W; x += 9) { g.fillStyle = `rgba(80,50,22,${0.035 + 0.03 * (r() + 1)})`; g.fillRect(x, 0, 4, H); }      // the waves inside the cardboard show through
    for (let i = 0; i < 700; i++) { g.fillStyle = r() > 0 ? 'rgba(74,46,20,.05)' : 'rgba(240,206,158,.06)'; g.fillRect((r() + 1) * 512, (r() + 1) * 326, 20 + 120 * Math.abs(r()), 1.5); }
  }
  const two = !!road, pw = two ? Math.min(330, 130 + road.length * 78) : 0, x0 = 56, big = text.length <= 5, y0 = 120, h = 400;
  g.globalCompositeOperation = 'multiply';
  if (two) {
    g.globalCompositeOperation = 'source-over';
    if (big) patch(x0, y0 - 14, pw, h + 28); else patch(W / 2 - pw / 2, 50, pw, 210);
    g.globalCompositeOperation = 'multiply';
    if (big) word(g, road, x0 + 48, y0 + 92, pw - 96, h - 184, 34, '#2b4a9c', r); else word(g, road, W / 2 - pw / 2 + 60, 92, pw - 120, 126, 26, '#2b4a9c', r);
    g.globalCompositeOperation = 'multiply';
  }
  if (big) word(g, text, x0 + pw + (two ? 60 : 30), y0, W - x0 * 2 - pw - (two ? 60 : 60), h, 42, '#3a63c4', r);
  else word(g, text, 70, two ? 330 : 190, W - 140, two ? 230 : 280, Math.max(22, 44 - text.length * 1.7), '#3a63c4', r);
  g.globalCompositeOperation = 'source-over';
  return c;
  function patch(x: number, y: number, w: number, hh: number): void {      // coloured in by hand: many strokes, an uneven edge
    g.strokeStyle = '#a9bb4a'; g.lineCap = 'round';
    for (let p = 0; p < 2; p++) for (let i = 0; i <= hh / 15; i++) { g.globalAlpha = 0.62 - p * 0.3; g.lineWidth = 22; g.beginPath(); g.moveTo(x + r() * 9, y + i * 15 + r() * 4); g.lineTo(x + w / 2, y + i * 15 + r() * 6); g.lineTo(x + w + r() * 9, y + i * 15 + r() * 4); g.stroke(); }
    g.globalAlpha = 1;
  }
}
