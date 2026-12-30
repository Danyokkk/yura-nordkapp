// The right column of a computer: the stream, its chat and the road camera beside him. A small arrow slides it all out to the right, so that the map has the whole screen, and brings it back.
// On a phone the same arrow puts away the small picture of the stream.
import { stream } from '../data/twitch.ts';
import { $, calm, h, wide } from './dom.ts';
import { icon } from './icons.ts';

const KEY = 'yuraSide', root = document.documentElement, ears: ((rest: boolean) => void)[] = [];
let off = false, timer = 0, tab: HTMLButtonElement | null = null;
off = innerWidth < 350; // on the narrowest phones his name and the picture of the stream do not fit side by side
try { const kept = localStorage.getItem(KEY); if (kept) off = kept === 'off'; } catch { /* private mode */ }

/** The visitor has put it away. While he does not stream there is nothing to put away. */
export const sideOff = (): boolean => off && !!stream.since;
/** Tells that it begins to move, and once more that it has come to rest. */
export const onSide = (f: (rest: boolean) => void): void => { ears.push(f); };
/** The visible width of the arrow: it stands outside of the window of the stream. */
export const EAR = 22;
/** The place that it takes from the map, arrow and chat included, as it stands and not as it slides; null when it is put away or he does not stream. */
export function sideBox(): { left: number; top: number; right: number; bottom: number } | null {
  const e = $('tv'), c = document.getElementById('chat'); if (e.hidden || 'off' in e.dataset || sideOff() || !e.offsetWidth) return null; const x = e.offsetLeft, y = e.offsetTop, w = e.offsetWidth, b = y + e.offsetHeight;
  return wide.matches ? { left: x - EAR, top: c && !c.hidden ? y - 240 : y, right: x + w, bottom: b } : { left: x, top: y, right: x + w + EAR, bottom: b }; // the chat grows with its messages, so its full height counts from the start
}

/** What is put away takes neither clicks nor keys: on a computer the whole column, on a phone the small picture. */
function lock(): void {
  const v = sideOff(); for (const e of document.querySelectorAll<HTMLElement>('#tv, .chat, .near-cam, .near-street')) e.inert = v && (e.id === 'tv' ? wide.matches || e.dataset.state !== 'play' : wide.matches);
}
function toggle(): void {
  off = !off; try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch { /* fine */ }
  clearTimeout(timer); if (!off) { for (const f of ears) f(false); void tab!.offsetWidth; } // what comes back is made ready outside the picture first
  root.dataset.slide = ''; syncSide(); if (off) for (const f of ears) f(false); // it slides only now: a wider window of the stream takes its place at once
  timer = window.setTimeout(() => { delete root.dataset.slide; for (const f of ears) f(true); }, calm.matches ? 200 : 340);
}
/** The stream has begun or ended, or the page has got another shape. */
export function syncSide(): void {
  const live = !!stream.since;
  if (live && !tab) { tab = h<HTMLButtonElement>(`<button type="button" class="side-tab" aria-controls="tv">${icon('chevron', 18)}</button>`); tab.addEventListener('click', toggle); $('tv').before(tab); }
  if (!tab) return; tab.hidden = !live; if (live) root.dataset.side = off ? 'off' : 'on'; else delete root.dataset.side;
  tab.setAttribute('aria-expanded', '' + !off); tab.setAttribute('aria-label', `${off ? 'Показати' : 'Сховати'} ефір${wide.matches ? ' і чат' : ''}`); lock(); // on a phone the chat has its own button
}
wide.addEventListener('change', () => { if (!tab) return; syncSide(); for (const f of ears) f(true); });
