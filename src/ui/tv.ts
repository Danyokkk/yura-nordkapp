// The small live screen. On a computer the muted Twitch player starts by itself while he is live, after the map is done; on a phone the preview opens it.
// Twitch rules: at least 400x300, visible, nothing on top of it, so all our controls sit in the bar above.
import { TWITCH } from '../core/config.ts';
import { small, thrifty } from '../core/device.ts';
import { km } from '../core/format.ts';
import { channelUrl, stream, thumb } from '../data/twitch.ts';
import { $, h, put, wide } from './dom.ts';
import { icon, twitchMark } from './icons.ts';

const KEY = 'yuraTv';
let state: 'off' | 'thumb' | 'play' = 'off', built = '', closed = false;
try { closed = sessionStorage.getItem(KEY) === 'closed'; } catch { /* private mode */ }
const save = (v: boolean) => { closed = v; try { sessionStorage.setItem(KEY, v ? 'closed' : 'open'); } catch { /* fine */ } };
/** the map is done: the player may start */
let may = false;
const alone = (): boolean => may && wide.matches && !closed && !small && !thrifty();

const src = (muted: boolean) => `https://player.twitch.tv/?channel=${TWITCH}&parent=${encodeURIComponent(location.hostname)}&muted=${muted}&autoplay=true`;
export const isPlaying = (): boolean => state === 'play';
let chat: () => void = () => {};
/** what the chat button in the bar does */
export const onChat = (f: () => void): void => { chat = f; };
let onChange: () => void = () => {};
export const onTv = (f: () => void): void => { onChange = f; };

export function openTv(muted = false): void { save(false); state = 'play'; render(muted); }
export function closeTv(): void { save(true); state = stream.since ? 'thumb' : 'off'; render(); }

export function updateTv(): void {
  if (!stream.since) { if (state === 'play' && stream.since === 0) state = 'off'; }
  else if (state === 'off') state = alone() ? 'play' : 'thumb';
  render(true);
}
export function letPlay(): void { may = true; if (state === 'thumb' && alone()) state = 'play'; updateTv(); }

function render(muted = true): void {
  const box = $('tv');
  box.toggleAttribute('data-off', state === 'off');
  box.dataset.state = state;
  if (stream.since === null) { box.hidden = true; return; }
  box.hidden = false;
  if (built !== state) {
    built = state;
    box.replaceChildren();
    if (state === 'off') {
      box.append(h(`<div class="tv-bar">${twitchMark()}<span class="grow">Ефір зараз вимкнено</span><a href="${channelUrl}" target="_blank" rel="noopener" aria-label="Відкрити канал на Twitch">${icon('out', 18)}</a></div>`));
    } else {
      box.append(h(`<div class="tv-bar"><span class="live">Ефір</span><span class="views">${icon('eye')}<span class="v"></span></span><span class="grow"></span><button type="button" class="tv-chat" aria-pressed="false" aria-label="Чат ефіру">${icon('chat', 18)}</button><a href="${channelUrl}" target="_blank" rel="noopener" aria-label="Відкрити на Twitch">${icon('out', 18)}</a>${state === 'play' ? `<button type="button" class="tv-stop" aria-label="Зупинити відео">${icon('close', 18)}</button>` : ''}</div>`));
      box.querySelector('.tv-stop')?.addEventListener('click', closeTv); box.querySelector('.tv-chat')!.addEventListener('click', () => chat());
      if (state === 'play') {
        const f = document.createElement('iframe');
        f.allow = 'autoplay; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.title = 'Прямий ефір Юри на Twitch'; f.src = src(muted);
        const w = h('<div class="tv-wait"></div>'); // the last frame of the stream while the player loads
        w.style.backgroundImage = `url("${thumb()}")`;
        f.addEventListener('load', () => setTimeout(() => { w.style.backgroundImage = 'none'; }, 1500), { once: true });
        w.append(f); box.append(w);
      } else {
        const b = h<HTMLButtonElement>(`<button type="button" class="tv-screen" aria-label="Дивитися ефір"><span class="tv-play"><span>${icon('play', 20)}Дивитися ефір</span></span></button>`);
        b.addEventListener('click', () => openTv(false));
        box.append(b);
      }
    }
    onChange();
  }
  put(box.querySelector('.v'), stream.viewers == null ? '' : km(stream.viewers));
  box.querySelector<HTMLElement>('.views')?.toggleAttribute('hidden', stream.viewers == null);
  const s = box.querySelector<HTMLElement>('.tv-screen');
  if (s) { const u = `url("${thumb()}")`; if (s.style.backgroundImage !== u) s.style.backgroundImage = u; }
}
