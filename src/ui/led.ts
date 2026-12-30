// A variable-message road board: amber lamps on a black panel. Small text uses its own 5x7 lamp alphabet; the big characters are drawn lamp by lamp too.
import { lite } from '../core/device.ts';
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

/** Big characters: width, first row, then one hex number per row, where the left lamp is the highest bit; x7 repeats a row. Every stroke is three lamps thick on both sides. */
interface Glyph { w: number; top: number; rows: number[] }
const BIG = new Map<string, Glyph>(Object.entries({
  0: '10 0 078 0fc 1fe 1ce 387x7 1ce 1fe 0fc 078',
  1: '10 0 038 078 0f8 1f8 1b8 038x10',
  2: '10 0 0fc 1fe 3ff 387 387 007 00f 01e 03c 078 0f0 1e0 3ffx3',
  3: '10 0 0fc 1fe 3ff 387 007 007 07e 07c 07e 007 007 387 3ff 1fe 0fc',
  4: '10 0 01e 03e 03e 07e 07e 0ee 0ee 1ce 1ce 38e 3ffx3 00e 00e',
  5: '10 0 1ffx3 1c0 1c0 1fc 1fe 1ff 007x3 387 3ff 1fe 0fc',
  6: '10 0 07c 0fe 1fe 1e0 380 3bc 3fe 3ff 3cf 387 387 3cf 1fe 0fc 078',
  7: '10 0 3ffx3 007 00f 00e 01e 01c 03c 038 078 070 070 0f0 0e0',
  8: '10 0 0fc 1fe 3cf 387 387 3cf 1fe 0fc 1fe 3cf 387 387 3cf 1fe 0fc',
  9: '10 0 078 0fc 1fe 3cf 387 387 3cf 3ff 1ff 0f7 007 01e 1fe 1fc 0f8',
  ':': '3 3 7x3 0x3 7x3',
  '-': '7 6 7fx3',
  'Д': '12 0 3fcx3 39cx7 79c 71c fffx3 e07x3',
  'О': '10 0 078 0fc 1fe 1ce 387x7 1ce 1fe 0fc 078',
  'Ї': '7 -3 63 63 0 1cx15',
  'Х': '11 0 707 707 78f 38e 3de 1dc 1fc 0f8 1fc 1dc 3de 38e 78f 707 707',
  'А': '11 0 070x2 0f8x3 1dcx3 38e 3fex3 707x3',
  'В': '10 0 3fc 3fe 3ff 387x3 3fe 3fc 3fe 387x3 3ff 3fe 3fc',
  '!': '3 0 7x10 0x2 7x3',
}).map(([c, g]) => { const [w, top, ...rows] = g.split(' '); return [c, { w: +w, top: +top, rows: rows.flatMap((x) => { const [hex, n = '1'] = x.split('x'); return Array<number>(+n).fill(parseInt(hex, 16)); }) }]; }));
const NONE: Glyph = { w: 4, top: 0, rows: [] }, GAP = 2;
export const bigWidth = (s: string): number => [...s].reduce((w, c) => w + (BIG.get(c) ?? NONE).w + GAP, -GAP);

const HUE = { amber: [255, 176, 32], red: [255, 84, 56], green: [126, 226, 92], white: [236, 240, 244] } as const;
export type Lamp = keyof typeof HUE;
export interface Cell { text: string; x: number; y: number; big?: boolean; color?: Lamp; align?: 'left' | 'right' | 'center' }

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** a lamp and the black of the panel around it */
const PANEL = '#0B0D10';

export class Led {
  private now: Float32Array;
  private want: Uint8Array;
  private hue: Uint8Array;
  private raf = 0;
  private dots: HTMLCanvasElement[] = [];
  private pitch = 0;
  private cells = '';
  private last: Cell[] = [];
  private cv: HTMLCanvasElement; private cols: number; private rows: number; private px: number;

  /** px: a fixed width in pixels for a board that is not on the page */
  constructor(cv: HTMLCanvasElement, cols: number, rows: number, px = 0) {
    this.cv = cv; this.cols = cols; this.rows = rows; this.px = px;
    this.now = new Float32Array(cols * rows).fill(-1); this.want = new Uint8Array(cols * rows); this.hue = new Uint8Array(cols * rows);
    if (px) { this.size(); return; }
    new ResizeObserver(() => this.size()).observe(cv);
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
      const r = pitch / 2; k.fillStyle = PANEL; k.fillRect(0, 0, pitch, pitch); k.fillStyle = `rgb(26,29,33)`; k.beginPath(); k.arc(r, r, r * 0.62, 0, 7); k.fill();
      if (i) { const g = k.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, `rgba(${c.map((x) => Math.min(255, x + 50))},1)`); g.addColorStop(0.62, `rgb(${c})`); g.addColorStop(1, `rgba(${c},.12)`); k.fillStyle = g; k.fillRect(0, 0, pitch, pitch); }
      return s;
    });
    this.now.fill(-1);
    this.draw(true);
  }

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
      const width = c.big ? bigWidth(c.text) : smallWidth(c.text);
      let x = c.align === 'right' ? c.x - width : c.align === 'center' ? Math.round(c.x - width / 2) : c.x;
      const put = (px: number, py: number) => { if (px >= 0 && px < this.cols && py >= 0 && py < this.rows) { const i = py * this.cols + px; this.want[i] = 1; if (this.hue[i] !== hue) { this.hue[i] = hue; if (this.now[i] > 0) this.now[i] = 0.5; } } }; // a lamp that stays lit is drawn again in its new colour
      for (const ch of chars) {
        if (c.big) { const g = BIG.get(ch) ?? NONE; g.rows.forEach((row, y) => { for (let i = 0; i < g.w; i++) if ((row >> (g.w - 1 - i)) & 1) put(x + i, c.y + g.top + y); }); x += g.w + GAP; }
        else { const g = glyph(ch); g.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') put(x + i, c.y + y); }); x += g[0].length + 1; }
      }
    }
    this.draw(calm.matches || lite || !!this.px);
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
        if (v < 1) { k.globalAlpha = 1; k.drawImage(this.dots[0], x, y); }
        if (v > 0) { k.globalAlpha = v; k.drawImage(this.dots[this.hue[i]], x, y); }
      }
      k.globalAlpha = 1;
      if (more) this.raf = requestAnimationFrame(frame);
    };
    frame();
  }
}
