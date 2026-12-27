// The small window of the stream: its newest picture, so that the map stays the main thing. A click opens the Twitch player.
// Twitch rules: a playing video has at least 400x300, is visible and has nothing on top of it. So all our controls sit in the bar above, and what is put away does not play.
import { TWITCH } from '../core/config.ts';
import { km } from '../core/format.ts';
import { channelUrl, stream, thumb } from '../data/twitch.ts';
import { $, h, put, wide } from './dom.ts';
import { icon, twitchMark } from './icons.ts';
import { onSide, sideOff, syncSide } from './side.ts';

let state: 'off' | 'thumb' | 'play' = 'off', built = '';

const src = (muted: boolean) => `https://player.twitch.tv/?channel=${TWITCH}&parent=${encodeURIComponent(location.hostname)}&muted=${muted}&autoplay=true`;
export const isPlaying = (): boolean => state === 'play';
let chat: () => void = () => {};
/** what the chat button in the bar does */
export const onChat = (f: () => void): void => { chat = f; };
let onChange: () => void = () => {};
export const onTv = (f: () => void): void => { onChange = f; };

export function openTv(): void { state = 'play'; render(); }
export function closeTv(): void { state = stream.since ? 'thumb' : 'off'; render(); }

export function updateTv(): void {
  if (!stream.since) { if (stream.since === 0) state = 'off'; }
  else if (state === 'off') state = 'thumb';
  render();
}
onSide((rest) => { if (stream.since === null) return; if (rest && sideOff() && state === 'play' && wide.matches) closeTv(); else if (!rest) render(); });

function render(): void {
  const box = $('tv'), keys = box.contains(document.activeElement) && !!document.activeElement?.matches(':focus-visible');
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
        f.allow = 'autoplay; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.title = 'Прямий ефір Юри на Twitch'; f.src = src(false);
        const w = h('<div class="tv-wait"></div>'); // the last frame of the stream while the player loads
        w.style.backgroundImage = `url("${thumb()}")`;
        f.addEventListener('load', () => setTimeout(() => { w.style.backgroundImage = 'none'; }, 1500), { once: true });
        w.append(f); box.append(w);
      } else {
        const b = h<HTMLButtonElement>(`<button type="button" class="tv-screen" aria-label="Дивитися ефір"><span class="tv-play"><span>${icon('play', 18)}</span></span></button>`);
        b.addEventListener('click', openTv);
        box.append(b);
      }
    }
    if (keys) box.querySelector<HTMLElement>('.tv-stop, .tv-screen')?.focus({ preventScroll: true }); // the button that was pressed is gone, the keys go on from its successor
    onChange();
  }
  syncSide();
  put(box.querySelector('.v'), stream.viewers == null ? '' : km(stream.viewers));
  box.querySelector<HTMLElement>('.views')?.toggleAttribute('hidden', stream.viewers == null);
  const s = box.querySelector<HTMLElement>('.tv-screen');
  if (s && !sideOff()) { const u = `url("${thumb()}")`; if (s.style.backgroundImage !== u) s.style.backgroundImage = u; }
}
