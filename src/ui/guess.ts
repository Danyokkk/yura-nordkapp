// The visitor's own forecast: when will he touch the globe? It stays in this browser and is sent nowhere. Under it, when the simulated futures arrive.
import { DEAD } from '../core/config.ts';
import { fmtDate, fmtDateLong, fmtTime, span } from '../core/format.ts';
import { shareBy } from '../core/miles.ts';
import { finishAt, numbers, simulation } from '../live.ts';
import { h, put, toast } from './dom.ts';
import { icon } from './icons.ts';
import { siteUrl } from './share.ts';

const KEY = 'yuraGuess', H = 36e5, SLOT = 6 * H;
const read = (): number | null => { try { const t = +(localStorage.getItem(KEY) ?? 0); return t > 0 ? t : null; } catch { return null; } };
const write = (t: number | null): void => { try { if (t) localStorage.setItem(KEY, '' + t); else localStorage.removeItem(KEY); } catch { /* private mode: it lives as long as the page */ } };
const when = (t: number): string => `${fmtDateLong(t)} о ${fmtTime(t)}`;

let mine = read(), pick = 0, open = !mine, box: HTMLElement | null = null, drawn = '';
/** the slider goes hour by hour from now to a day after the deadline */
const first = (): number => Math.ceil((Date.now() + H) / H) * H, last = Math.ceil(DEAD / H) * H + 24 * H;

const W = 392, B = 74, PAD = 14;
/** How many of the futures arrive in each quarter of a day; the chosen hour is a line over them. */
function chart(a: number, ends: number[]): string {
  const x = (t: number): number => PAD + ((t - a) / (last - a)) * (W - 2 * PAD), bars: [number, number, number][] = []; let top = 0;
  for (let t = Math.floor((a + 2 * H) / SLOT) * SLOT - 2 * H; t < last; t += SLOT) { const p = shareBy(ends, t + SLOT) - shareBy(ends, t); top = Math.max(top, p); bars.push([Math.max(a, t), Math.min(last, t + SLOT), p]); } // days begin at midnight in Kyiv, two hours before the world's clock
  let s = ''; for (const [l, r, p] of bars) { const y = p > 0 && top ? Math.max(3, (p / top) * (B - 12)) : 0, w = x(r) - x(l) - 2, c = Math.min(3, y, w / 2); if (y && w > 1) s += `<path d="M${(x(l) + 1).toFixed(1)} ${B}v${(c - y).toFixed(1)}q0 ${-c} ${c} ${-c}h${(w - 2 * c).toFixed(1)}q${c} 0 ${c} ${c}V${B}z" class="gs-bar"/>`; }
  s += `<line x1="${PAD}" x2="${W - PAD}" y1="${B + 0.5}" y2="${B + 0.5}" class="ch-g"/><line x1="${x(DEAD)}" x2="${x(DEAD)}" y1="4" y2="${B}" class="ch-dead"/>`;
  for (let t = Math.ceil((a + 2 * H) / (24 * H)) * 24 * H - 2 * H; t < last; t += 24 * H) { const m = (Math.min(last, t + 24 * H) + t) / 2; if (x(m) < W - 8) s += `<text x="${x(m)}" y="${B + 16}" text-anchor="middle" class="ch-t">${fmtDate(m)}</text>`; if (x(t) > PAD + 2) s += `<line x1="${x(t)}" x2="${x(t)}" y1="${B}" y2="${B + 5}" class="ch-g"/>`; }
  return `<svg viewBox="0 0 ${W} ${B + 22}" aria-hidden="true">${s}<line class="gs-pick" y1="0" y2="${B}"/></svg>`;
}

function send(text: string): void {
  if (navigator.share) void navigator.share({ text, url: siteUrl() }).catch(() => {}); else void navigator.clipboard?.writeText(`${text} ${siteUrl()}`).then(() => toast('Текст скопійовано'), () => toast('Браузер не дав скопіювати'));
}
const button = (ic: string, t: string, f: () => void, go = false): HTMLElement => { const b = h(`<button type="button" class="btn${go ? ' go' : ''}">${icon(ic, 18)}${t}</button>`); b.addEventListener('click', f); return b; };

/** Draws the block again only when something in it changed. */
export function fillGuess(el: HTMLElement): void {
  box = el; const n = numbers(), sim = simulation(), now = Date.now(), fin = n.finished ? finishAt(now) : null, sec = el.closest('section')!;
  if (n.finished) {
    sec.hidden = !mine || !fin; if (!mine || !fin) return; const d = Math.abs(fin - mine), text = d < 30 * 6e4 ? 'Влучили майже хвилина в хвилину!' : `Юра приїхав на ${span(d)} ${fin < mine ? 'раніше' : 'пізніше'}.`, k = 'end' + text; if (drawn === k) return; drawn = k;
    el.replaceChildren(h(`<p>Ви думали, що Юра торкнеться глобуса ${when(mine)}. <b>${text}</b></p>`)); const r = h('<div class="row"></div>'); r.append(button('share', 'Поділитися', () => send(`Я вгадував, коли Юра дістанеться Нордкапу. ${text}`))); el.append(r); return;
  }
  const a = first(); sec.hidden = !n.ready || !sim || a >= last; if (sec.hidden || !sim) return;
  if (!open && mine) {
    const left = mine - now, k = `mine${mine}|${Math.floor(now / 6e4)}`; if (drawn === k) return; drawn = k;
    el.replaceChildren(h(`<p>Ваш прогноз: <b>${when(mine)}</b>. ${left > 0 ? `До цієї миті ще ${span(left)}.` : 'Ця мить уже минула, а Юра ще в дорозі.'}</p>`)); const r = h('<div class="row"></div>'), t = mine;
    r.append(button('share', 'Поділитися', () => send(`Мій прогноз: Юра торкнеться глобуса Нордкапу ${when(t)}. А ваш?`), true), button('refresh', 'Змінити', () => { open = true; pick = t; drawn = ''; fillGuess(el); el.querySelector('input')?.focus({ preventScroll: true }); })); el.append(r); return;
  }
  const k = `pick${a}|${Math.round(n.rem)}`; if (drawn === k) { said(); return; } if (el.contains(document.activeElement) && drawn.startsWith('pick') && el.querySelector('input')!.matches(':active')) return; // never under a finger
  drawn = k; pick = Math.max(a, Math.min(last, pick || Math.round(sim.f.mid / H) * H)); const had = el.contains(document.activeElement);
  el.replaceChildren(h(`<div class="gs">${chart(a, sim.f.ends)}<input type="range" min="${a}" max="${last}" step="${H}" value="${pick}" aria-label="Коли Юра торкнеться глобуса"></div>`), h('<p class="gs-t"><b></b><span></span></p>'));
  const i = el.querySelector('input')!, r = h('<div class="row"></div>'); i.addEventListener('input', () => { pick = +i.value; said(); }); r.append(button('check', 'Запам’ятати мій прогноз', () => { mine = pick; write(mine); open = false; drawn = ''; fillGuess(el); el.querySelector('button')?.focus({ preventScroll: true }); }, true)); el.append(r); said(); if (had) i.focus({ preventScroll: true });
}
/** the words and the line follow the slider */
function said(): void {
  const i = box?.querySelector('input'), sim = simulation(); if (!i || !sim) return; const p = Math.round(shareBy(sim.f.ends, pick) * 100), x = PAD + ((pick - +i.min) / (+i.max - +i.min)) * (W - 2 * PAD), l = box!.querySelector('.gs-pick')!; l.setAttribute('x1', '' + x); l.setAttribute('x2', '' + x);
  const t = when(pick), s = pick > DEAD ? 'Це вже після дедлайну' : p < 1 ? 'Так швидко не їде жодна симуляція' : p > 99 ? 'Доти приїздять усі симуляції' : `Доти приїздять ${p} зі 100 симуляцій`; put(box!.querySelector('.gs-t b'), t); put(box!.querySelector('.gs-t span'), s); i.setAttribute('aria-valuetext', `${t}. ${s}`);
}
