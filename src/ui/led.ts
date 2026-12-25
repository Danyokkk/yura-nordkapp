// A variable-message road board: amber lamps on a black panel. Small text uses its own 5x7 lamp alphabet, big digits are taken from Road UA.
const F: Record<string, string> = {};
const def = (chars: string, rows: string) => { const g = rows.split(' '); [...chars].forEach((c, i) => { F[c] = g.slice(i * 7, i * 7 + 7).join(' '); }); };
def('АБВГҐДЕЄ', '01110 10001 10001 11111 10001 10001 10001 11111 10000 10000 11110 10001 10001 11110 11110 10001 10001 11110 10001 10001 11110 11111 10000 10000 10000 10000 10000 10000 00001 11111 10000 10000 10000 10000 10000 00111 01001 01001 01001 01001 11111 10001 11111 10000 10000 11110 10000 10000 11111 01110 10001 10000 11100 10000 10001 01110');
def('ЖЗИІЇЙКЛ', '10101 10101 01110 00100 01110 10101 10101 01110 10001 00001 00110 00001 10001 01110 10001 10001 10011 10101 11001 10001 10001 111 010 010 010 010 010 111 101 000 111 010 010 010 111 01010 00100 10001 10011 10101 11001 10001 10001 10010 10100 11000 10100 10010 10001 00111 01001 01001 01001 01001 01001 10001');
def('МНОПРСТУ', '10001 11011 10101 10101 10001 10001 10001 10001 10001 10001 11111 10001 10001 10001 01110 10001 10001 10001 10001 10001 01110 11111 10001 10001 10001 10001 10001 10001 11110 10001 10001 11110 10000 10000 10000 01110 10001 10000 10000 10000 10001 01110 11111 00100 00100 00100 00100 00100 00100 10001 10001 10001 01111 00001 10001 01110');
def('ФХЦЧШЩЬЮЯ', '00100 01110 10101 10101 10101 01110 00100 10001 10001 01010 00100 01010 10001 10001 10010 10010 10010 10010 10010 11111 00001 10001 10001 10001 01111 00001 00001 00001 10101 10101 10101 10101 10101 10101 11111 10101 10101 10101 10101 10101 11111 00001 10000 10000 10000 11110 10001 10001 11110 10010 10101 10101 11101 10101 10101 10010 01111 10001 10001 01111 00101 01001 10001');
def('0123456789', '01110 10001 10001 10001 10001 10001 01110 010 110 010 010 010 010 111 01110 10001 00001 00010 00100 01000 11111 11111 00010 00100 00010 00001 10001 01110 00010 00110 01010 10010 11111 00010 00010 11111 10000 11110 00001 00001 10001 01110 00110 01000 10000 11110 10001 10001 01110 11111 00001 00010 00100 01000 01000 01000 01110 10001 10001 01110 10001 10001 01110 01110 10001 10001 01111 00001 00010 01100');
def('DFGJLNQRSUVWZ', '11110 10001 10001 10001 10001 10001 11110 11111 10000 10000 11110 10000 10000 10000 01110 10001 10000 10111 10001 10001 01111 00111 00010 00010 00010 00010 10010 01100 10000 10000 10000 10000 10000 10000 11111 10001 11001 10101 10101 10011 10001 10001 01110 10001 10001 10001 10101 10010 01101 11110 10001 10001 11110 10100 10010 10001 01111 10000 10000 01110 00001 00001 11110 10001 10001 10001 10001 10001 10001 01110 10001 10001 10001 10001 10001 01010 00100 10001 10001 10001 10101 10101 10101 01010 11111 00001 00010 00100 01000 10000 11111');
def(' .,:-+%°/!?’', '00 00 00 00 00 00 00 0 0 0 0 0 0 1 00 00 00 00 00 01 10 0 0 1 0 1 0 0 000 000 000 111 000 000 000 000 000 010 111 010 000 000 11001 11001 00010 00100 01000 10011 10011 111 101 111 000 000 000 000 001 001 010 010 010 100 100 1 1 1 1 1 0 1 01110 10001 00001 00110 00100 00000 00100 01 01 10 00 00 00 00');
const SAME: Record<string, string> = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', I: 'І', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У', '−': '-', '–': '-', '\u00a0': ' ', "'": '’' };
const glyph = (c: string): string[] => (F[c] ?? F[SAME[c]] ?? F[SAME[c.normalize('NFD')[0]] ?? c.normalize('NFD')[0]] ?? F[' ']).split(' ');

export const smallWidth = (s: string): number => [...s.toUpperCase()].reduce((w, c) => w + glyph(c)[0].length + 1, -1);

const HUE = { amber: [255, 176, 32], red: [255, 84, 56], green: [126, 226, 92], white: [236, 240, 244] } as const;
export type Lamp = keyof typeof HUE;
export interface Cell { text: string; x: number; y: number; big?: boolean; color?: Lamp; align?: 'left' | 'right' | 'center' }

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Led {
  private now: Float32Array;
  private want: Uint8Array;
  private hue: Uint8Array;
  private raf = 0;
  private dots: HTMLCanvasElement[] = [];
  private pitch = 0;
  private big: { font: string; cache: Map<string, { w: number; on: Uint8Array }> } = { font: '', cache: new Map() };
  private cells = '';
  private last: Cell[] = [];
  private cv: HTMLCanvasElement; private cols: number; private rows: number; private bigH: number; private px: number;

  /** px: a fixed width in pixels for a board that is not on the page */
  constructor(cv: HTMLCanvasElement, cols: number, rows: number, bigH = 14, px = 0) {
    this.cv = cv; this.cols = cols; this.rows = rows; this.bigH = bigH; this.px = px;
    this.now = new Float32Array(cols * rows).fill(-1); this.want = new Uint8Array(cols * rows); this.hue = new Uint8Array(cols * rows);
    if (px) { this.size(); return; }
    new ResizeObserver(() => this.size()).observe(cv);
    void document.fonts.load('700 20px "Road UA"').then(() => { this.big.cache.clear(); this.cells = ''; this.set(this.last); }, () => {});
  }

  private size(): void {
    const w = this.px || this.cv.clientWidth * Math.min(3, devicePixelRatio || 1);
    if (!w) return;
    const pitch = Math.max(2, Math.round(w / this.cols)); // whole pixels, or the lamps shimmer
    if (pitch === this.pitch) return;
    this.pitch = pitch;
    this.cv.width = pitch * this.cols; this.cv.height = pitch * this.rows;
    this.dots = [[26, 29, 33], ...Object.values(HUE)].map((c, i) => {
      const s = document.createElement('canvas'), k = s.getContext('2d')!;
      s.width = s.height = pitch;
      const r = pitch / 2;
      if (i) { const g = k.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, `rgba(${c.map((x) => Math.min(255, x + 50))},1)`); g.addColorStop(0.62, `rgb(${c})`); g.addColorStop(1, `rgba(${c},.12)`); k.fillStyle = g; k.fillRect(0, 0, pitch, pitch); }
      else { k.fillStyle = `rgb(${c})`; k.beginPath(); k.arc(r, r, r * 0.62, 0, 7); k.fill(); }
      return s;
    });
    this.now.fill(-1);
    this.draw(true);
  }

  /** A big character: Road UA drawn very small and cut to on/off lamps, as full-matrix boards do. */
  private bigGlyph(c: string): { w: number; on: Uint8Array } {
    let g = this.big.cache.get(c);
    if (g) return g;
    const h = this.bigH, s = document.createElement('canvas'), k = s.getContext('2d', { willReadFrequently: true })!, up = 4;
    s.width = 40 * up; s.height = (h + 4) * up;
    k.font = `700 ${(h * up) / 0.7}px "Road UA", sans-serif`; k.fillStyle = '#fff'; k.textBaseline = 'alphabetic';
    const m = k.measureText('0'), cap = m.actualBoundingBoxAscent, fit = (h * up) / (cap || 1);
    k.font = `700 ${((h * up) / 0.7) * fit}px "Road UA", sans-serif`;
    k.fillText(c, up, h * up);
    const w = Math.max(1, Math.round(k.measureText(c).width / up)), d = k.getImageData(0, 0, s.width, s.height).data, on = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0;
      for (let j = 0; j < up; j++) for (let i = 0; i < up; i++) a += d[((y * up + j) * s.width + x * up + i + up / 2) * 4 + 3];
      on[y * w + x] = a / (up * up) > 118 ? 1 : 0;
    }
    g = { w, on };
    this.big.cache.set(c, g);
    return g;
  }
  bigWidth(s: string): number { return [...s].reduce((w, c) => w + this.bigGlyph(c).w, 0); }

  get shown(): Cell[] { return this.last; }
  set(cells: Cell[]): void {
    this.last = cells;
    const key = JSON.stringify(cells);
    if (key === this.cells) return;
    this.cells = key;
    this.want.fill(0);
    const names = Object.keys(HUE);
    for (const c of cells) {
      const hue = names.indexOf(c.color ?? 'amber') + 1, chars = [...(c.big ? c.text : c.text.toUpperCase())];
      const width = c.big ? this.bigWidth(c.text) : smallWidth(c.text);
      let x = c.align === 'right' ? c.x - width : c.align === 'center' ? Math.round(c.x - width / 2) : c.x;
      const put = (px: number, py: number) => { if (px >= 0 && px < this.cols && py >= 0 && py < this.rows) { const i = py * this.cols + px; this.want[i] = 1; if (this.hue[i] !== hue) { this.hue[i] = hue; if (this.now[i] > 0) this.now[i] = 0.5; } } }; // a lamp that stays lit is drawn again in its new colour
      for (const ch of chars) {
        if (c.big) { const g = this.bigGlyph(ch); for (let i = 0; i < g.on.length; i++) if (g.on[i]) put(x + (i % g.w), c.y + ((i / g.w) | 0)); x += g.w; }
        else { const g = glyph(ch); g.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') put(x + i, c.y + y); }); x += g[0].length + 1; }
      }
    }
    this.draw(calm.matches || !!this.px);
  }

  /** Lamps light up and go out over a few frames; nothing is drawn when nothing changes. */
  private draw(at_once = false): void {
    cancelAnimationFrame(this.raf);
    if (!this.pitch) { this.size(); return; }
    const k = this.cv.getContext('2d')!, p = this.pitch;
    const frame = () => {
      let more = false;
      for (let i = 0; i < this.want.length; i++) {
        const w = this.want[i], n = this.now[i];
        if (n === w) continue;
        const v = at_once || n < 0 ? w : w > n ? Math.min(1, n + 0.34) : Math.max(0, n - 0.2);
        this.now[i] = v;
        if (v !== w) more = true;
        const x = (i % this.cols) * p, y = ((i / this.cols) | 0) * p;
        k.globalAlpha = 1; k.fillStyle = '#0B0D10'; k.fillRect(x, y, p, p);
        k.drawImage(this.dots[0], x, y);
        if (v > 0) { k.globalAlpha = v; k.drawImage(this.dots[this.hue[i]], x, y); }
      }
      k.globalAlpha = 1;
      if (more) this.raf = requestAnimationFrame(frame);
    };
    frame();
  }
}
