// The chat of his stream. On a computer it floats over the live screen and the map shows through; on a phone it fills the room under the video.
import { TWITCH } from '../core/config.ts';
import { small, thrifty } from '../core/device.ts';
import type { Say } from '../core/irc.ts';
import { hearChat } from '../data/talk.ts';
import { stream } from '../data/twitch.ts';
import { $, calm, h, wide } from './dom.ts';
import { keepClear } from './goal.ts';
import { icon } from './icons.ts';
import { isNear } from './near.ts';

/** a message waits this long, so that one the moderators remove at once is never shown */
const HOLD = 4000, MAX = 70, KEY = 'yuraChat';
let box: HTMLElement | null = null, list: HTMLElement, more: HTMLElement, open = false, stop: (() => void) | null = null, timer = 0, sleep = 0;
let queue: { at: number; m: Say }[] = [], asked: string | null = null;
try { asked = localStorage.getItem(KEY); } catch { /* private mode */ }

/** On a computer with room and a good line it is there by itself, unless the visitor closed it. */
const alone = (): boolean => wide.matches && innerWidth >= 1180 && innerHeight >= 640 && !small && !thrifty() && asked !== 'closed';

function build(): HTMLElement {
  const b = h(`<section class="chat" id="chat" aria-label="Чат ефіру" hidden><header class="chat-h">${icon('chat', 18)}<b>Чат ефіру</b><a href="https://www.twitch.tv/popout/${TWITCH}/chat?popout=" target="_blank" rel="noopener">Писати</a><button type="button" aria-label="Закрити чат">${icon('close', 18)}</button></header><ol class="chat-l" role="log" aria-live="off" tabindex="0" aria-label="Повідомлення"></ol><button type="button" class="chat-more" hidden>Нові повідомлення</button></section>`);
  list = b.querySelector('.chat-l')!; more = b.querySelector('.chat-more')!;
  b.querySelector('.chat-h button')!.addEventListener('click', () => toggleChat(false));
  more.addEventListener('click', () => { list.scrollTop = list.scrollHeight; });
  list.addEventListener('scroll', () => { if (low()) more.hidden = true; }, { passive: true });
  $('tv').after(b); keepClear(b); return b;
}
/** the reader is at the newest messages */
const low = (): boolean => list.scrollHeight - list.scrollTop - list.clientHeight < 48;

function item(m: Say): HTMLElement {
  const li = document.createElement('li'), b = document.createElement('b'); li.dataset.id = m.id; li.dataset.user = m.user; if (m.host) li.dataset.host = ''; if (m.note) li.dataset.note = '';
  b.textContent = m.name; b.style.setProperty('--c', m.color); li.append(b);
  for (const p of m.parts) {
    if ('text' in p) { li.append(p.text); continue; }
    const i = document.createElement('img'); i.src = `https://static-cdn.jtvnw.net/emoticons/v2/${p.emote}/default/dark/${devicePixelRatio > 1.4 ? 2 : 1}.0`; i.alt = i.title = p.name; i.decoding = 'async'; i.height = 22; li.append(i);
  }
  return li;
}
/** Shows what has waited long enough. All of one moment come together, and the older ones slide up once. */
function flow(): void {
  if (!open || document.hidden) return; const now = Date.now(), due = queue.filter((q) => q.at <= now); if (!due.length) return; queue = queue.filter((q) => q.at > now);
  const stay = low(), from = list.scrollHeight; list.append(...due.slice(-MAX).map((q) => item(q.m)));
  const grown = list.scrollHeight - from; while (list.childElementCount > MAX) list.firstElementChild!.remove();
  if (!stay) { more.hidden = false; return; }
  list.scrollTop = list.scrollHeight;
  if (!calm.matches) for (const li of list.children) (li as HTMLElement).animate([{ transform: `translateY(${Math.min(grown || 28 * due.length, 160)}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
}
function taken(g: { id?: string; user?: string }): void {
  const his = (id?: string, user?: string): boolean => (g.id ? id === g.id : g.user ? user === g.user : true);
  queue = queue.filter((q) => !his(q.m.id, q.m.user)); for (const li of [...(list?.children ?? [])] as HTMLElement[]) if (his(li.dataset.id, li.dataset.user)) li.remove();
}
/** Its place depends on the live screen, the tools and the road camera above it. */
export function placeChat(): void {
  if (!box || box.hidden) return; const tv = $('tv').getBoundingClientRect(), s = box.style;
  if (!wide.matches) { s.bottom = s.maxHeight = ''; s.setProperty('--top', Math.round(tv.bottom + (tv.width > innerWidth - 4 ? 0 : 10)) + 'px'); return; }
  const near = isNear(), over = [...document.querySelectorAll<HTMLElement>(near ? '.near-cam, .near-street' : '.tools')].map((e) => e.getBoundingClientRect()).filter((r) => r.height && (near || r.width > 80)), top = Math.max(20, ...over.map((r) => r.bottom + 12)), room = tv.top - 10 - top;
  s.bottom = Math.round(innerHeight - tv.top + 10) + 'px'; s.maxHeight = Math.max(36, Math.min(470, room)) + 'px'; box.toggleAttribute('data-short', room < 104); box.toggleAttribute('data-full', near || over.length > 0);
}
function listen(on: boolean): void {
  if (on && !stop) stop = hearChat((m) => { queue.push({ at: Date.now() + HOLD, m }); if (queue.length > 400) queue.splice(0, 200); }, taken);
  if (!on && stop) { stop(); stop = null; queue = []; list?.replaceChildren(); } // what is removed from now on it would not hear
}
/** Opens or closes what the visitor asked for, as far as the stream allows it. */
function show(v: boolean): void {
  open = v; if (v) box ??= build(); if (box) box.hidden = !v;
  document.documentElement.toggleAttribute('data-chat', v); for (const b of document.querySelectorAll('.tv-chat, #t-chat')) b.setAttribute('aria-pressed', '' + v);
  clearInterval(timer); listen(v); if (!v) return;
  placeChat(); list.scrollTop = list.scrollHeight; let n = 0; timer = window.setInterval(() => { flow(); if (n++ % 3 === 0) placeChat(); }, 350);
}
export function toggleChat(v = !open): void {
  if (wide.matches) { asked = v ? 'open' : 'closed'; try { localStorage.setItem(KEY, asked); } catch { /* fine */ } }
  show(v && !!stream.since);
}
/** The stream has come or gone, or its box has changed. */
export function chatNow(): void { const v = !!stream.since && (open || alone()); if (v !== open) show(v); else if (open) { for (const b of document.querySelectorAll('.tv-chat, #t-chat')) b.setAttribute('aria-pressed', 'true'); placeChat(); } }
document.addEventListener('visibilitychange', () => { clearTimeout(sleep); if (!open) return; if (document.hidden) sleep = window.setTimeout(() => listen(false), 45e3); else listen(true); });
addEventListener('resize', () => { if (open && !wide.matches !== box!.hasAttribute('data-phone')) box!.toggleAttribute('data-phone', !wide.matches); placeChat(); });
