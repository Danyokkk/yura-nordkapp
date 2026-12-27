// What 7TV adds to a Twitch chat: small pictures that Twitch sends only as words, signs beside names, and painted names.
// Everything from outside is checked here before the page uses it.
import type { Part } from './irc.ts';

/** One picture. Its size is the one beside a line of text on Twitch, 32 points high at most. */
export interface Pic { id: string; w: number; h: number; moves: boolean; /** it lies on the picture before it */ over: boolean; /** the largest of its three files that is still light */ most: number }
export type Pics = Map<string, Pic>;
/** words, a picture of Twitch, or one of 7TV with what lies on it */
export type Piece = Part | { pic: Pic; name: string } | { pile: Piece[] };

const ID = /^[\dA-Za-z]{20,30}$/, SHY = 1 << 16 | 1 << 18 | 1 << 24, FLASH = 1 << 17;
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' ? (v as Rec) : {}), arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []), str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** One entry of a 7TV set. Null: broken, or marked there as sexual, offensive or not allowed on Twitch. */
export function pic(v: unknown): [name: string, pic: Pic] | null {
  const e = rec(v), d = rec(e.data), id = str(d.id) || str(e.id), name = str(e.name), kind = Number(d.flags) || 0; if (!ID.test(id) || !name || /\s/.test(name) || name.length > 100 || kind & SHY) return null;
  const files = arr(rec(d.host).files).map(rec), file = (n: string): Rec => files.find((x) => x.name === n) ?? {}, f = file('1x.webp'), w = Number(f.width) || 32, h = Number(f.height) || 32;
  const most = [3, 2].find((n) => (Number(file(n + 'x.avif').size) || Number(file(n + 'x.webp').size) / 2 || 0) < 18e4 / n) ?? 1; // the light format weighs about half of the other
  return [name, { id, w: Math.min(w, 128), h: Math.min(h, 32), moves: d.animated === true && !(kind & FLASH), over: !!((Number(e.flags) || 0) & 1), most }];
}
export const pics = (list: unknown): Pics => new Map(arr(list).flatMap((e) => { const p = pic(e); return p ? [p] : []; }));

/** Puts pictures where the words name them. Only whole words count, as on Twitch. */
export function dress(parts: Part[], find: (word: string) => Pic | undefined): Piece[] {
  const out: Piece[] = []; let text = '';
  const flush = (): void => { if (text) out.push({ text }); text = ''; };
  for (const p of parts) {
    if (!('text' in p)) { flush(); out.push(p); continue; }
    for (const w of p.text.split(/(\s+)/)) {
      const f = w && !/^\s/.test(w) ? find(w) : undefined; if (!f) { text += w; continue; }
      const under = out.at(-1); if (f.over && !text.trim() && under && !('text' in under)) { text = ''; if ('pile' in under) under.pile.push({ pic: f, name: w }); else out[out.length - 1] = { pile: [under, { pic: f, name: w }] }; continue; }
      flush(); out.push({ pic: f, name: w });
    }
  }
  flush(); return out;
}
const width = (p: Piece): number => ('pic' in p ? p.pic.w : 'pile' in p ? width(p.pile[0]) : 'text' in p ? 0 : 32);
/** nothing but a few pictures that fit into one or two rows: they may be big */
export const only = (p: Piece[]): boolean => { const n = p.filter((x) => !('text' in x)).length; return n > 0 && n < 5 && p.reduce((s, x) => s + width(x), 0) <= 224 && p.every((x) => !('text' in x) || !x.text.trim()); };

/** the sign of a person at 7TV */
export interface Sign { id: string; title: string; moves: boolean }
/** what 7TV knows about somebody who writes: own sets of pictures, a sign, a painted name */
export interface Look { sets: Set<string>; sign: string; paint: string }
/** how a painted name looks, in CSS: what fills the letters and what shines around them */
export interface Coat { image: string; glow: string }
export interface Seven { sets: Map<string, Pics>; signs: Map<string, Sign>; paints: Map<string, Coat | null>; people: Map<string, Look> }
export const blank = (): Seven => ({ sets: new Map(), signs: new Map(), paints: new Map(), people: new Map() });

const tint = (v: unknown): string => { const c = Number(v) | 0; return `rgb(${(c >>> 24) & 255} ${(c >>> 16) & 255} ${(c >>> 8) & 255} / ${+((c & 255) / 255).toFixed(2)})`; };
const px = (v: unknown, least: number): string => Math.max(least, Math.min(4, Number(v) || 0)) + 'px';
/** A painted name; null when it is none that can be drawn. */
export function paint(v: unknown): Coat | null {
  const image = fill(rec(v)), glow = arr(rec(v).shadows).slice(0, 3).map(rec).map((s) => `drop-shadow(${px(s.x_offset, -4)} ${px(s.y_offset, -4)} ${px(s.radius, 0)} ${tint(s.color)})`).join(' ');
  return image ? { image, glow } : null;
}
function fill(p: Rec): string {
  const again = p.repeat === true ? 'repeating-' : '', stops = arr(p.stops).map((s) => `${tint(rec(s).color)} ${+(100 * (Number(rec(s).at) || 0)).toFixed(2)}%`).join(', ');
  // of a moving picture the first one, which is light; a little of the person's own colour lies on it, or dark spots would swallow letters
  if (p.function === 'URL') return /^https:\/\/cdn\.7tv\.app\/[\w./-]+$/.test(str(p.image_url)) ? `linear-gradient(color-mix(in srgb, currentColor 30%, transparent) 0 0), url("${str(p.image_url).replace(/(\/\dx)\.webp$/, '$1_static.webp')}")` : '';
  if (!stops.includes(',')) return '';
  return p.function === 'LINEAR_GRADIENT' ? `${again}linear-gradient(${Number(p.angle) || 0}deg, ${stops})` : p.function === 'RADIAL_GRADIENT' ? `${again}radial-gradient(${p.shape === 'ellipse' ? 'ellipse' : 'circle'}, ${stops})` : '';
}

/** Takes in one piece of news from 7TV. Returns the Twitch numbers of the people who look different now. */
export function learn(s: Seven, type: string, body: unknown): string[] {
  const b = rec(body), o = rec(b.object), d = rec(o.data), who = (test: (l: Look) => boolean): string[] => [...s.people].filter(([, l]) => test(l)).map(([id]) => id);
  if (type === 'cosmetic.create') {
    const id = str(d.id) || str(o.id); if (!ID.test(id)) return [];
    if (o.kind === 'BADGE') { s.signs.set(id, { id, title: str(d.tooltip) || str(d.name), moves: arr(rec(d.host).files).some((f) => Number(rec(f).frame_count) > 1) }); return who((l) => l.sign === id); }
    if (o.kind === 'PAINT') { s.paints.set(id, paint(d)); return who((l) => l.paint === id); }
    return [];
  }
  if (type === 'emote_set.create' || type === 'emote_set.update') {
    const id = str(b.id) || str(o.id); if (!ID.test(id)) return []; const set = s.sets.get(id) ?? new Map<string, Pic>(); s.sets.set(id, set);
    for (const x of [...arr(b.pulled), ...arr(b.updated)]) set.delete(str(rec(rec(x).old_value).name));
    for (const e of [...arr(o.emotes), ...[...arr(b.pushed), ...arr(b.updated)].map((x) => rec(x).value)]) { const p = pic(e); if (p) set.set(...p); }
    return who((l) => l.sets.has(id));
  }
  if (type !== 'entitlement.create' && type !== 'entitlement.delete') return [];
  const ref = str(o.ref_id), on = type === 'entitlement.create', ids = arr(rec(o.user).connections).map(rec).filter((c) => c.platform === 'TWITCH' && /^\d+$/.test(str(c.id))).map((c) => str(c.id)); if (!ID.test(ref)) return [];
  return ids.filter((id) => {
    const l = s.people.get(id) ?? { sets: new Set<string>(), sign: '', paint: '' }; s.people.set(id, l);
    if (o.kind === 'EMOTE_SET') { if (l.sets.has(ref) === on) return false; if (on) l.sets.add(ref); else l.sets.delete(ref); return true; }
    const k = o.kind === 'BADGE' ? 'sign' : o.kind === 'PAINT' ? 'paint' : null; if (!k || (on ? l[k] === ref : l[k] !== ref)) return false; l[k] = on ? ref : ''; return true;
  });
}
