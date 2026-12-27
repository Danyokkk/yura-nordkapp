// The gantry: LED board with the chance and the countdown, blue sign with road distances, snow caps when snow lies there.
import { DEAD, GLOBE, START } from '../core/config.ts';
import { dist } from '../core/route.ts';
import { fmtDateLong, fmtTime, km, span } from '../core/format.ts';
import { boardDeed } from '../core/deed.ts';
import { finishAt, hasPos, isFresh, live, numbers, pos, scene, sky, standing } from '../live.ts';
import { kindOf } from '../data/weather.ts';
import { fmtDeg } from '../core/format.ts';
import { ahead, behind, fromKyiv } from './ahead.ts';
import { $, esc, put } from './dom.ts';
import { Led, bigWidth, smallWidth, type Cell, type Lamp } from './led.ts';

const COLS = 140, ROWS = 34;
let led: Led | null = null, page = 0;
/** Snow on top of a plate: uneven lumps above the edge and a few tongues that hang over the face. */
const cap = (w: number, seed: number): string => {
  const r = (i: number) => { const x = Math.sin(seed * 91.7 + i * 47.3) * 43758.5; return x - Math.floor(x); };
  let top = `M2 17 C2 11 6 9 11 ${8 - r(0) * 2}`, x = 11, i = 1;
  while (x < w - 14) { const d = Math.min(w - 11 - x, 26 + r(i) * 44), y = 3.5 + r(i + 9) * 5.5; top += ` S${(x + d * 0.6).toFixed(1)} ${(y - 2).toFixed(1)} ${(x + d).toFixed(1)} ${y.toFixed(1)}`; x += d; i++; }
  let low = ` S${w - 2} 11 ${w - 2} 17 Q${w - 3} 20 ${w - 7} 18`;
  x = w - 7;
  while (x > 9) { const d = Math.min(x - 5, 13 + r(i) * 30), y = 13.5 + r(i + 5) * 8.5; low += ` Q${(x - d * 0.5).toFixed(1)} ${(y + 3).toFixed(1)} ${(x - d).toFixed(1)} ${(13 + r(i + 7) * 4).toFixed(1)}`; x -= d; i++; }
  return `<svg class="cap" viewBox="0 0 ${w} 26" preserveAspectRatio="none" aria-hidden="true"><path d="${top}${low} Q3 20 2 17Z"/></svg>`;
};

export function initSigns(): void {
  led = new Led($<HTMLCanvasElement>('led'), COLS, ROWS);
  $('board').insertAdjacentHTML('beforeend', cap(398, 3));
  $('sign').insertAdjacentHTML('beforeend', cap(398, 8));
  updateBoard(); updateSign();
}

/** Short lines that take turns on the bottom row; each one is also written elsewhere on the page. */
function lines(now: number): string[] {
  const n = numbers(now), out: string[] = [], s = sky(now), w = live.weather;
  if (now < START && !n.ready) return [`СТАРТ ${fmtDateLong(START)}`];
  if (!n.ready) return ['З КИЄВА НА НОРДКАП']; // where he is comes in a moment
  if (n.finished) {
    const t = finishAt(now); out.push('НОРДКАП ПІДКОРЕНО', `${km(n.done)} КМ АВТОСТОПОМ`);
    if (t) { out.push(`У ДОРОЗІ ${span(t - START)}`.toUpperCase()); if (t < DEAD) out.push(`НА ${span(DEAD - t)} РАНІШЕ`.toUpperCase()); }
    return out.filter((x) => smallWidth(x) <= COLS - 4);
  }
  const is = scene(now), deeds = is.by === 'stream' || is.by === 'map' || (isFresh(now) && live.speed != null) ? boardDeed(is, standing(now), live.speed) : [], deed = deeds.find((x) => smallWidth(x.toUpperCase()) <= COLS - 4);
  if (deed) out.push(deed);
  if (n.cp && !live.planner.waiting) out.push(`${n.cp.name} ЗА ${km(n.cp.km)} КМ`);
  if (w) out.push(`ТАМ ${fmtDeg(w.temp)}, ${kindOf(w.code).text}`);
  if (n.his != null && n.need != null && n.need >= 1) out.push(`ЇДЕ ${km(n.his)}, ТРЕБА ${km(n.need)} КМ/Д`);
  if (s.sun.alt > -0.8 && s.day.set && s.day.set > now) out.push(`СВІТЛА ЩЕ ${span(s.day.set - now)}`);
  else if (s.day.length === 0) out.push('ПОЛЯРНА НІЧ');
  if (s.aurora > 0.35 && s.sun.alt < -8 && live.kp != null) out.push(`МОЖЛИВЕ СЯЙВО, KP ${Math.round(live.kp)}`);
  return out.map((t) => t.toUpperCase()).filter((t) => smallWidth(t) <= COLS - 4);
}

export function updateBoard(now = Date.now()): void {
  if (!led) return;
  const n = numbers(now), cells: Cell[] = [];
  const before = now < START && !n.ready, left = Math.max(0, (before ? START : DEAD) - now);
  const at = n.finished ? finishAt(now) : null;
  put($('led-cap1'), n.finished ? 'Київ – Нордкап' : 'шанс встигнути'); put($('led-cap2'), at ? `${fmtDateLong(at)}, ${fmtTime(at)}` : before ? 'до старту' : 'до дедлайну');
  const c = n.chance, hue: Lamp = c == null ? 'amber' : c < 25 ? 'red' : c < 50 ? 'amber' : 'green';
  const num = c == null ? '--' : '' + Math.round(c);
  const d = Math.floor(left / 864e5), p2 = (x: number) => String(Math.floor(x)).padStart(2, '0');
  const time = `${p2((left % 864e5) / 36e5)}:${p2((left % 36e5) / 6e4)}:${p2((left % 6e4) / 1e3)}`;
  if (n.finished) cells.push({ text: 'ДОЇХАВ!', x: COLS / 2, y: 3, big: true, align: 'center', color: 'green' });
  else {
    const clock = COLS - 3 - bigWidth('00:00:00'), end = 3 + bigWidth(num), days = d ? `${d}Д` : '', free = clock - 3 - smallWidth(days) - end;
    cells.push({ text: num, x: 3, y: 3, big: true, color: hue });
    // the percent sign and the days share the gap before the clock: with two digits of days they stand one above the other
    if (c != null) cells.push({ text: '%', x: end + 2, y: free < 12 ? 2 : 11, color: hue });
    if (d) cells.push({ text: days, x: clock - 3, y: 10, align: 'right' });
    cells.push({ text: time, x: COLS - 3, y: 3, big: true, align: 'right' });
  }
  const l = lines(now);
  if (l.length) { const t = l[Math.floor(now / 5000) % l.length]; cells.push({ text: t, x: COLS / 2, y: 24, align: 'center' }); page++; }
  led.set(cells);
  if (page % 10 === 1) $('led').setAttribute('aria-label', n.finished ? 'Юра доїхав до Нордкапу' : `Шанс встигнути ${c == null ? 'невідомий' : Math.round(c) + ' %'}. ${before ? 'До старту' : 'До дедлайну'} ${span(left)}`);
}

/** the same board as a picture, for the share card */
export function boardPicture(px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  new Led(c, COLS, ROWS, px).set(led?.shown ?? []);
  return c;
}

let signKey = '';
/** The European roads have green plates. Another number gets the word before it: «4 від Нордкапу» would read like a distance. */
const plate = (road: string): string => (/^E/.test(road) ? `<span class="erod">${esc(road)}</span>` : `<span class="erod own">траса\u00a0${esc(road)}</span>`);
export function updateSign(): void {
  const fin = numbers().finished, home = fin && !(hasPos() && dist(...pos(), ...GLOBE) < 3) /* he has left the finish */, rows = fin ? behind() : ahead(), el = $('sign'), road = live.place?.road, kyiv = fromKyiv(), key = JSON.stringify([rows.map((r) => [r.name, Math.round(r.km)]), road, kyiv, fin, home]);
  if (key === signKey) return;
  signKey = key;
  const caps = el.querySelector('.cap');
  const body = rows.length
    ? `<div class="sign-top">${road ? plate(road) : ''}<span>${home ? 'від Нордкапу дорогою, км' : fin ? 'позаду дорогою, км' : kyiv ? 'від Києва дорогою, км' : 'попереду дорогою, км'}</span></div><ul>${rows.map((r) => `<li><span>${esc(r.name)}</span><span>${km(r.km)}</span></li>`).join('')}</ul>`
    : '<div class="sign-top"><span>попереду дорогою, км</span></div><i class="skel"></i><i class="skel" style="width:74%"></i><i class="skel" style="width:54%"></i>';
  el.innerHTML = body;
  if (caps) el.append(caps);
}
export function updateSnow(): void {
  const w = live.weather, falls = !!w && w.temp <= 0.5 && kindOf(w.code).fall === 'snow', lies = falls || (live.load ?? (w && w.temp < 0 && (w.snowDepth ?? 0) > 0.05 ? 1 : 0)) > 0.18; // the same snow as on the branches there
  document.documentElement.toggleAttribute('data-snow', lies);
}
