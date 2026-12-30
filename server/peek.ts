// The preview picture of his stream, read on the server by plain arithmetic: only the mean of every block of 8 × 8 pixels is decoded, which is a picture of 160 × 90.
// Kept are a few numbers per picture, never the picture. No AI.

/** One mean colour for every block: w × h × 3, 0..255 */
export interface Small { w: number; h: number; px: Uint8ClampedArray }
type Table = { max: Int32Array; at: Int32Array; val: Uint8Array };

/** A baseline JPEG, only the first number of every block. Null: some other kind of file. */
export function shrink(b: Uint8Array): Small | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const word = (i: number): number => (b[i] << 8) | b[i + 1], quant: number[] = [], huff = new Map<number, Table>(); let W = 0, H = 0, every = 0, comps: { id: number; h: number; v: number; q: number; dc: number; ac: number; w: number; out: Float32Array }[] = [];
  for (let i = 2; i < b.length;) {
    if (b[i] !== 0xff) return null; const kind = b[i + 1], len = word(i + 2), end = i + 2 + len; let p = i + 4;
    if (kind === 0xdb) while (p < end) { const t = b[p++]; quant[t & 15] = t >> 4 ? word(p) : b[p]; p += t >> 4 ? 128 : 64; }
    else if (kind === 0xc4) while (p < end) {
      const id = b[p++], n = b.subarray(p, p + 16); p += 16; const max = new Int32Array(18).fill(-1), at = new Int32Array(17); let code = 0, k = 0;
      for (let l = 1; l <= 16; l++) { at[l] = k - code; if (n[l - 1]) { code += n[l - 1]; k += n[l - 1]; max[l] = code - 1; } code <<= 1; }
      huff.set(id, { max, at, val: b.subarray(p, p + k) }); p += k;
    } else if (kind === 0xdd) every = word(p);
    else if (kind === 0xc0 || kind === 0xc1) {
      H = word(p + 1); W = word(p + 3); if (!W || !H || W > 4096 || H > 4096) return null;
      for (let c = 0; c < b[p + 5]; c++) { const q = p + 6 + c * 3; comps.push({ id: b[q], h: b[q + 1] >> 4, v: b[q + 1] & 15, q: b[q + 2], dc: 0, ac: 0, w: 0, out: new Float32Array(0) }); }
    } else if (kind > 0xc1 && kind < 0xd0 && kind !== 0xc8 && kind !== 0xcc) return null; // progressive and rarer kinds
    else if (kind === 0xda) {
      if (!comps.length || b[p] !== comps.length) return null; for (let c = 0; c < b[p]; c++) { const x = comps.find((o) => o.id === b[p + 1 + c * 2]); if (!x) return null; x.dc = b[p + 2 + c * 2] >> 4; x.ac = b[p + 2 + c * 2] & 15; }
      return scan(b, end, W, H, comps, quant, huff, every);
    }
    i = end;
  }
  return null;
}
function scan(b: Uint8Array, pos: number, W: number, H: number, comps: { h: number; v: number; q: number; dc: number; ac: number; w: number; out: Float32Array }[], quant: number[], huff: Map<number, Table>, every: number): Small | null {
  const hm = Math.max(...comps.map((c) => c.h)), vm = Math.max(...comps.map((c) => c.v)), mx = Math.ceil(W / (8 * hm)), my = Math.ceil(H / (8 * vm)); for (const c of comps) { c.w = mx * c.h; c.out = new Float32Array(c.w * my * c.v); }
  let bits = 0, n = 0, over = false; const pred = comps.map(() => 0);
  const bit = (): number => { if (!n) { bits = b[pos++] ?? 0; if (bits === 0xff) { if (b[pos] === 0) pos++; else { over = true; pos--; bits = 0; } } n = 8; } n--; return (bits >> n) & 1; };
  const code = (t: Table): number => { let c = 0; for (let l = 1; l <= 16; l++) { c = (c << 1) | bit(); if (c <= t.max[l]) return t.val[t.at[l] + c]; } over = true; return 0; };
  const more = (k: number): number => { let v = 0; for (let i = 0; i < k; i++) v = (v << 1) | bit(); return v; };
  for (let m = 0; m < mx * my && !over; m++) {
    if (every && m && m % every === 0) { n = 0; while (pos < b.length && !(b[pos] === 0xff && b[pos + 1] >= 0xd0 && b[pos + 1] <= 0xd7)) pos++; pos += 2; pred.fill(0); }
    comps.forEach((c, ci) => {
      const dc = huff.get(c.dc), ac = huff.get(16 | c.ac); if (!dc || !ac) { over = true; return; }
      for (let y = 0; y < c.v; y++) for (let x = 0; x < c.h; x++) {
        const s = code(dc) & 15, d = more(s); pred[ci] += s && d < 1 << (s - 1) ? d - (1 << s) + 1 : d; c.out[(((m / mx) | 0) * c.v + y) * c.w + (m % mx) * c.h + x] = (pred[ci] * quant[c.q]) / 8 + 128;
        for (let k = 1; k < 64 && !over; k++) { const rs = code(ac), r = rs >> 4, z = rs & 15; if (!z) { if (r < 15) break; k += 15; } else { k += r; more(z); } } // the finer waves are only passed over
      }
    });
  }
  const w = W >> 3, h = H >> 3, px = new Uint8ClampedArray(w * h * 3), at = (c: (typeof comps)[number], x: number, y: number): number => c.out[((y * c.v) / vm | 0) * c.w + ((x * c.h) / hm | 0)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const Y = at(comps[0], x, y), u = comps.length > 1 ? at(comps[1], x, y) - 128 : 0, v = comps.length > 1 ? at(comps[2], x, y) - 128 : 0;
    px.set([Y + 1.402 * v, Y - 0.344136 * u - 0.714136 * v, Y + 1.772 * u], (y * w + x) * 3);
  }
  return over && pos < b.length - 64 ? null : { w, h, px };
}
