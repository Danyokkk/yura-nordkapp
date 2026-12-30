// The chat of his stream. On a computer it is small and quiet, floats over the window of the stream and is put away together with it; on a phone it fills the room under the video.
import { TWITCH } from '../core/config.ts';
import { bare, small, thrifty } from '../core/device.ts';
import { dress, only, type Piece } from '../core/emotes.ts';
import type { Say } from '../core/irc.ts';
import { found, hearSeven, paintOf, signOf } from '../data/seven.ts';
import { hearChat } from '../data/talk.ts';
import { stream } from '../data/twitch.ts';
import { $, calm, h, wide } from './dom.ts';
import { keepClear } from './goal.ts';
import { icon } from './icons.ts';
import { isNear } from './near.ts';
import { onSide, sideOff } from './side.ts';

/** a message waits this long, so that one the moderators remove at once is never shown */
const HOLD = 4000, MAX = 70, KEY = 'yuraChat';
let box: HTMLElement | null = null, list: HTMLElement, more: HTMLElement, open = false, stop: (() => void) | null = null, timer = 0, sleep = 0;
let queue: { at: number; m: Say; li: HTMLElement }[] = [], asked: string | null = null; const says = new WeakMap<Element, Say>();
try { asked = localStorage.getItem(KEY); } catch { /* private mode */ }

/** On a computer with room and a good line it is there by itself, unless the visitor closed it. */
const alone = (): boolean => wide.matches && innerWidth >= 1180 && innerHeight >= 640 && !small && !thrifty() && asked !== 'closed';

function build(): HTMLElement {
  const b = h(`<section class="chat" id="chat" aria-label="Чат ефіру" hidden><header class="chat-h">${icon('chat', 18)}<b>Чат ефіру</b><a href="https://www.twitch.tv/popout/${TWITCH}/chat?popout=" target="_blank" rel="noopener">Писати</a><button type="button" aria-label="Закрити чат">${icon('close', 18)}</button></header><ol class="chat-l" role="log" aria-live="off" tabindex="0" aria-label="Повідомлення"></ol><button type="button" class="chat-more" hidden>Нові повідомлення</button></section>`);
  list = b.querySelector('.chat-l')!; more = b.querySelector('.chat-more')!;
  b.querySelector('.chat-h button')!.addEventListener('click', () => toggleChat(false));
  more.addEventListener('click', down); let size = ''; const now = (): string => list.clientWidth + ' ' + list.clientHeight;
  list.addEventListener('scroll', () => { if (list.scrollTop === own || size !== now()) return; end = low(); if (end) more.hidden = true; }, { passive: true });
  new ResizeObserver(() => { size = now(); if (end) down(); }).observe(list); // a turned phone, a moved live screen: whoever was at the newest messages stays there
  $('tv').after(b); keepClear(b); return b;
}
/** Is the reader at the newest messages? While they slide up the list seems longer than it is, so it is remembered; `own` is where the page itself has put the list. */
let end = true, own = -1;
const low = (): boolean => list.scrollHeight - list.scrollTop - list.clientHeight < 48;
const down = (): void => { list.scrollTop = list.scrollHeight; own = list.scrollTop; end = true; more.hidden = true; };

/** Twitch's list of signs beside names: the title and the number of the picture, or one for each version. */
type Badge = [title: string, pic: string | Record<string, string>];
let signs = new Map<string, Badge>(), known: Promise<void> | null = null;
const bring = (): Promise<void> => (known ??= fetch('/data/badges.json?v=' + __BUILD__).then((r) => r.json()).then((d: Record<string, Badge>) => { signs = new Map(Object.entries(d)); again(null); }).catch(() => { known = null; }));
/** pictures stand still for whoever asked for calm, saves data or has no graphics chip */
const still = (): boolean => bare || calm.matches || thrifty();
/** A small picture; from 7TV in the lighter of two formats if the browser knows it. When none comes, its word stands there again. */
let light = true, sure = false;
function picture(src: string, name: string, w: number, h: number, gone: (i: HTMLImageElement) => void = (i) => i.replaceWith(name)): HTMLImageElement {
  const i = document.createElement('img'), avif = light && src.startsWith('https://cdn.7tv.app/'); i.decoding = 'async'; if (w) i.width = w; i.height = h; i.alt = i.title = name;
  i.onload = () => { sure ||= avif; }; i.onerror = () => { if (!i.src.endsWith('.avif')) { gone(i); return; } light = sure; i.src = src; }; i.src = avif ? src.replace(/webp$/, 'avif') : src; return i;
}
function draw(p: Piece, tall: number): Node {
  if ('text' in p) return document.createTextNode(p.text);
  if ('pile' in p) { const s = document.createElement('span'); s.className = 'pile'; s.append(...p.pile.map((x) => draw(x, tall))); return s; }
  const n = tall * devicePixelRatio > 72 ? 3 : tall * devicePixelRatio > 36 ? 2 : 1;
  const i = 'pic' in p ? picture(`https://cdn.7tv.app/emote/${p.pic.id}/${Math.min(n, p.pic.most)}x${p.pic.moves && still() ? '_static' : ''}.webp`, p.name, Math.round((p.pic.w * tall) / 32), Math.round((p.pic.h * tall) / 32)) : picture(`https://static-cdn.jtvnw.net/emoticons/v2/${p.emote}/${still() ? 'static' : 'default'}/dark/${Math.min(n, 2)}.0`, p.name, 0, tall); // the third size of a moving one weighs three times as much
  i.className = 'em'; i.style.height = i.height + 'px'; return i;
}
/** the small signs before the name: from Twitch, then from 7TV */
function badges(m: Say): HTMLElement | null {
  const box = document.createElement('span'), n = devicePixelRatio > 1.2 ? 2 : 1, add = (src: string, title: string): void => box.append(picture(src, title, 17, 17, (i) => i.remove())); box.className = 'chat-b';
  for (const s of m.signs) { const [set, v] = s.split('/'), [title = '', pic] = signs.get(set) ?? [], id = typeof pic === 'object' ? pic[Object.prototype.hasOwnProperty.call(pic, v) ? v : 0] : pic; if (id) add(`https://static-cdn.jtvnw.net/badges/v1/${id}/${n}`, title); }
  const own = m.note ? undefined : signOf(m.user); if (own) add(`https://cdn.7tv.app/badge/${own.id}/${n}x${own.moves && still() ? '_static' : ''}.webp`, own.title);
  return box.firstChild ? box : null;
}
function item(m: Say): HTMLElement {
  const li = document.createElement('li'), b = document.createElement('b'), own = badges(m), parts = dress(m.parts, (w) => found(m.user, w)), big = only(parts), coat = m.host || m.note ? null : paintOf(m.user); says.set(li, m); li.dataset.id = m.id; li.dataset.user = m.user; if (m.host) li.dataset.host = ''; if (m.note) li.dataset.note = ''; if (big) li.dataset.big = '';
  b.textContent = m.name; b.style.setProperty('--c', m.color); if (coat) { b.dataset.paint = ''; b.style.backgroundImage = coat.image; b.style.filter = coat.glow; }
  if (own) li.append(own); li.append(b, ...parts.map((p) => draw(p, wide.matches ? (big ? 28 : 20) : big ? 40 : 26))); return li;
}
/** 7TV has told more about some people, or a list has come: they are drawn again. */
function again(who: string[] | null): void {
  const his = (m?: Say): m is Say => !!m && (!who || who.includes(m.user)), stay = list && (end || low()); for (const q of queue) if (his(q.m)) q.li = item(q.m);
  for (const li of [...(list?.children ?? [])]) { const m = says.get(li); if (his(m)) li.replaceWith(item(m)); } if (stay) down();
}
/** Shows what has waited long enough. All of one moment come together, and the older ones slide up once. */
function flow(): void {
  if (!open || document.hidden) return; const now = Date.now(), due = queue.filter((q) => q.at <= now); if (!due.length) return; queue = queue.filter((q) => q.at > now);
  const stay = end || low(), from = list.scrollHeight; list.append(...due.slice(-MAX).map((q) => q.li));
  const grown = list.scrollHeight - from; while (list.childElementCount > MAX) list.firstElementChild!.remove();
  if (!stay) { more.hidden = false; return; }
  down();
  if (!calm.matches) for (const li of list.children) (li as HTMLElement).animate([{ transform: `translateY(${Math.min(grown || 28 * due.length, 160)}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}
function taken(g: { id?: string; user?: string }): void {
  const his = (id?: string, user?: string): boolean => (g.id ? id === g.id : g.user ? user === g.user : true);
  queue = queue.filter((q) => !his(q.m.id, q.m.user)); for (const li of [...(list?.children ?? [])] as HTMLElement[]) if (his(li.dataset.id, li.dataset.user)) li.remove();
}
/** Its place depends on the window of the stream, the tools and the road camera above it. */
export function placeChat(): void {
  if (!box || box.hidden) return; const tv = $('tv'), up = tv.offsetTop, s = box.style;
  if (!wide.matches) { s.bottom = s.maxHeight = ''; s.setProperty('--top', (sideOff() ? $('seg').offsetTop + $('seg').offsetHeight + 10 : up + tv.offsetHeight + (tv.offsetWidth > innerWidth - 4 ? 0 : 10)) + 'px'); return; }
  const end = box.offsetLeft + box.offsetWidth, over = [...document.querySelectorAll<HTMLElement>(isNear() ? '.near-cam, .near-street' : '.tools')].filter((e) => e.offsetHeight && e.offsetLeft < end), top = Math.max(20, ...over.map((e) => e.offsetTop + e.offsetHeight + 12)), room = up - 8 - top; // beside the large window it stands left of the tools
  s.bottom = innerHeight - up + 8 + 'px'; s.maxHeight = Math.max(30, Math.min(232, room)) + 'px'; box.toggleAttribute('data-short', room < 92); box.toggleAttribute('data-none', room < 30);
}
function listen(on: boolean): void {
  if (on && !stop) { // a message is drawn at once and shown later: its pictures have come by then
    const ends = [hearChat((m) => { queue.push({ at: Date.now() + HOLD, m, li: item(m) }); if (queue.length > 400) queue.splice(0, 200); }, taken), hearSeven(again)]; stop = () => ends.forEach((f) => f()); void bring();
  }
  if (!on && stop) { stop(); stop = null; queue = []; list?.replaceChildren(); } // what is removed from now on it would not hear
}
/** the column of a computer is put away, the chat with it; kept: it was open then and comes back */
const away = (): boolean => wide.matches && sideOff(); let kept = false;
onSide((rest) => { if (away() && open) kept = true; if (away() ? rest : !rest) chatNow(); else placeChat(); });
wide.addEventListener('change', () => again(null)); // its pictures are larger on a phone
/** Opens or closes what the visitor asked for, as far as the stream allows it. */
function show(v: boolean): void {
  open = v; if (v) box ??= build(); if (box) box.hidden = !v;
  document.documentElement.toggleAttribute('data-chat', v); for (const b of document.querySelectorAll('.tv-chat, #t-chat')) b.setAttribute('aria-pressed', '' + v);
  clearInterval(timer); listen(v); if (!v) return;
  placeChat(); down(); let n = 0; timer = window.setInterval(() => { flow(); if (n++ % 3 === 0) placeChat(); }, 350);
}
export function toggleChat(v = !open): void {
  if (wide.matches) { asked = v ? 'open' : 'closed'; try { localStorage.setItem(KEY, asked); } catch { /* fine */ } }
  kept = false; show(v && !!stream.since);
}
/** The stream has come or gone, or its box has changed. */
export function chatNow(): void { const v = !!stream.since && !away() && (open || kept || alone()); if (!away()) kept = false; if (v !== open) show(v); else if (open) { for (const b of document.querySelectorAll('.tv-chat, #t-chat')) b.setAttribute('aria-pressed', 'true'); placeChat(); } }
document.addEventListener('visibilitychange', () => { clearTimeout(sleep); if (!open) return; if (document.hidden) sleep = window.setTimeout(() => listen(false), 45e3); else listen(true); });
addEventListener('resize', () => { if (open && !wide.matches !== box!.hasAttribute('data-phone')) box!.toggleAttribute('data-phone', !wide.matches); placeChat(); });
