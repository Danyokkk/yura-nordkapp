// «Звідки це відомо»: what his phone, the map, the picture of his stream and the chat say, each on its own line, and what follows from them.
// The same blue service signs that stand on the road stand here and on the map.
import { about, kindName, nameOf, sightOf } from '../core/deed.ts';
import { counts, type Scene } from '../core/doing.ts';
import { local, open as opened, told, type Kind, type Spot } from '../core/where.ts';
import { GLOBE } from '../core/config.ts';
import { fmtTime, km, plural, span } from '../core/format.ts';
import { dist } from '../core/route.ts';
import { hasPos, isFresh, live, numbers, on, pos, scene, standing, verdict } from '../live.ts';
import { calm, esc, h } from './dom.ts';
import { icon } from './icons.ts';

const ICON: Record<Kind, string> = { fuel: 'fuel', burger: 'burger', cafe: 'cup', shop: 'basket', hotel: 'bed', station: 'train', stop: 'bus', border: 'border', wc: 'wc', sight: 'sight', flat: 'home' };
/** the white square with a black picture, as on the blue signs of the road */
export const service = (k: Kind, size = 18): string => `<i class="svc-i">${icon(ICON[k], size)}</i>`;
/** the name on a sign; a hotel has none */
export const signName = (s: Spot, max = 22): string => { const n = s.kind === 'hotel' ? null : nameOf(s, max), k = kindName(s.kind); return n ?? k[0].toUpperCase() + k.slice(1); };
/** What the sign over his head shows: the place, or the kinds of places when it may be one of several. short: for where the name has no room. Null: nothing to show. */
export function signOf(s: Scene): { icons: Kind[]; text: string; short: string; sure: boolean } | null {
  if (!s.spot || s.doing === 'car' || s.doing === 'walk') return null;
  const open = s.sure === 'open' && s.among.length > 1, m = sightOf(s); if (m) return { icons: ['sight'], text: signName(m, 20), short: signName(m, 0), sure: true };
  return { icons: open ? [...new Set(s.among.map((x) => x.kind))].slice(0, 3) : [s.spot.kind], text: open ? 'десь тут' : signName(s.spot, 18), short: open ? '' : signName(s.spot, 0), sure: !open };
}

type How = 'yes' | 'some' | 'no';
const row = (ic: string, name: string, how: How, text: string, more = ''): string => `<li data-how="${how}"><span class="why-i">${icon(ic, 20)}</span><div><b>${name}</b><p>${text}</p>${more}</div></li>`;

function phone(now: number, s: Scene): string {
  const still = standing(now), v = live.speed ?? live.raw?.gpsKmh ?? null;
  if (isFresh(now)) return row('phone', 'Телефон', 'yes', s.doing === 'car' ? `Точки надходять, Юра їде${v ? ` ${Math.round(v)}\u00a0км/\u2060год` : ''}.` : `Точки надходять.${still > 18e4 && still < 864e5 ? ` На цьому місці вже ${span(still)}.` : ''}`);
  const kmh = live.raw?.gpsKmh ?? live.now?.kmh ?? 0, far = kmh > 6;
  return row('phone', 'Телефон', 'some', `Остання точка о\u00a0${fmtTime(live.seen)}${far ? `, тоді він їхав ${Math.round(kmh)}\u00a0км/\u2060год і міг проїхати трохи далі` : ''}. Відтоді GPS мовчить ${span(now - live.seen)}.`);
}
/** He has arrived and stands at the globe: metres to it. */
const atGlobe = (now: number, s: Scene): number | null => { const d = numbers(now).finished && hasPos() && s.doing !== 'car' ? dist(...pos(), ...GLOBE) : 9; return d < 1 ? Math.max(10, Math.round(d * 100) * 10) : null; };
function map(now: number, s: Scene): string {
  if (s.spot?.kind === 'flat') return s.spot.known ? row('home', 'Автор сторінки', 'yes', 'Повідомив, що Юра винайняв квартиру.') : row('map', 'Карта', 'some', `Остання точка біля житлового будинку, і Юра тут уже ${span(standing(now))}.`);
  const v = verdict(now), end = atGlobe(now, s); if (end && !v?.near.length) return row('map', 'Карта', 'yes', `До глобуса ${end}\u00a0м. Це фініш подорожі.`);
  if (!v) return row('map', 'Карта', 'no', s.doing === 'car' ? 'Поки Юра їде, місця навколо не рахуються.' : 'Поруч немає місць, де зазвичай зупиняються.');
  const t = live.land ? local(now, live.land.tz) : null, globe = end != null && !s.spot /* he stands at the globe, not in one of them */, his = new Set(globe || v.sure === 'no' ? [] : v.mark ? [...v.among, v.mark] : v.among), l = [...new Set(v.mark ? [v.mark, ...v.near] : v.near)].slice(0, 5).sort((a, b) => a.m - b.m);
  if (!l.length) return row('map', 'Карта', 'no', 'Поруч немає місць, де зазвичай зупиняються.');
  const say = (x: Spot): string => (x.staff === false ? 'лише колонки' : t && opened(x.hours, t) === false ? 'зараз зачинено' : '');
  return row('map', 'Карта', globe || v.sure === 'yes' ? 'yes' : v.sure === 'no' ? 'no' : 'some', end ? `До глобуса ${end}\u00a0м, це фініш подорожі. Навколо:` : 'Навколо останньої точки:', `<ul class="why-spots">${l.map((x) => `<li${his.has(x) ? ' data-on' : ''}>${service(x.kind, 16)}<span>${esc(signName(x, 30))}${say(x) ? `<small>${say(x)}</small>` : ''}</span><em>${x.m}\u00a0м</em></li>`).join('')}</ul>`);
}
function picture(now: number, s: Scene): string {
  const p = live.shot, name = 'Кадр ефіру';
  const z = s.act === 'sleeping' ? live.now?.sleep : null; if (z) return row('camera', name, s.seems ? 'some' : 'yes', `О\u00a0${fmtTime(z.at)} видно ту саму кімнату: уже ${span(z.at - z.since)} у ній майже нічого не рухається. Юра${s.seems ? ', схоже,' : ''} спить.`);
  if (!live.stream.since) return row('camera', name, 'no', live.stream.since === 0 ? 'Ефір зараз вимкнено.' : 'Ще не відомо, чи йде ефір.');
  if (s.doing === 'car' && s.by === 'phone') return row('camera', name, 'no', 'Телефон і так каже, що Юра в машині.');
  if (!p || !counts(p, now, standing(now))) return row('camera', name, 'no', 'Свіжого кадру з цього місця ще немає.');
  const at = `О\u00a0${fmtTime(p.at)} `;
  if (p.pause) return row('camera', name, 'no', `${at}на екрані була заставка: зв’язок пропав.`);
  if (p.desk) return row('camera', name, 'yes', `${at}Юра показував екран свого ноутбука, тож він сидить у теплі.`);
  return p.inside == null ? row('camera', name, 'no', `${at}з кадру нічого певного не видно.`) : row('camera', name, 'yes', `${at}${p.inside ? 'видно світле приміщення.' : 'видно денне світло, Юра надворі.'}`);
}
function chat(s: Scene): string {
  const h = live.now?.heard; if (!h?.lines || s.doing === 'car') return '';
  const n = s.spot ? told(s.spot, h) : { name: 0, kind: 0 }, k = n.name || n.kind, what = s.spot && n.name ? esc(signName(s.spot, 30)) : s.spot ? kindName(s.spot.kind) : '';
  return row('chat', 'Чат', k >= 3 ? 'yes' : k ? 'some' : 'no', k ? `${k} ${plural(k, 'людина згадала', 'людини згадали', 'людей згадали')}: ${what}. Прочитано ${km(h.lines)} ${plural(h.lines, 'повідомлення', 'повідомлення', 'повідомлень')}.` : `Прочитано ${km(h.lines)} ${plural(h.lines, 'повідомлення', 'повідомлення', 'повідомлень')}, місця ніхто не назвав.`);
}
const SURE = { yes: 'Місце відоме', likely: 'Скоріш за все, це воно', open: 'Підходить кілька місць', no: 'Місце невідоме' } as const;

/** All of it as page text. Our own words only, names from the map go through esc(). */
export function whyHtml(now = Date.now()): string {
  if (live.conn === 'hidden') return '<p class="why-say">Юра приховав локацію</p><p class="soft">Поки вона прихована, сторінка не вгадує, де він, і нічого про місце не показує.</p>';
  const s = scene(now), end = s.doing !== 'rest' && atGlobe(now, s) != null, note = s.doing === 'car' || (s.doing === 'walk' && !end) || (s.late && !s.spot && !end) ? '' : s.late ? 'Остання відома точка' : end ? SURE.yes : SURE[s.sure];
  return `<p class="why-say">${end ? (s.late ? 'Востаннє Юру бачили біля глобуса Нордкапу' : 'Юра біля глобуса Нордкапу') : esc(about(s))}</p>${note ? `<p class="why-sure" data-sure="${s.late ? 'open' : end ? 'yes' : s.sure}"><i></i><i></i><i></i>${note}</p>` : ''}<ul class="why-l">${phone(now, s)}${map(now, s)}${picture(now, s)}${chat(s)}</ul><p class="soft">Телефон і карта головні. Ефір і чат лише підказують, а вирішують тоді, коли в них немає сумнівів.</p>`;
}
/** Writes it into an element, only when something has changed. */
export function fillWhy(el: HTMLElement): void { const t = whyHtml(); if (el.dataset.k !== t) { el.dataset.k = t; el.innerHTML = t; } }

let dlg: HTMLDialogElement | null = null;
export function openWhy(): void {
  if (dlg) return;
  const d = (dlg = h<HTMLDialogElement>(`<dialog class="card-dlg why-dlg" aria-labelledby="why-t"><h2 id="why-t">Звідки це відомо</h2><div class="why"></div><button type="button" class="card-x" aria-label="Закрити">${icon('close', 22)}</button></dialog>`)), box = d.querySelector<HTMLElement>('.why')!;
  fillWhy(box);
  d.addEventListener('click', (e) => { const t = e.target as HTMLElement; if (t === d || t.closest('.card-x')) d.close(); });
  d.addEventListener('close', () => { dlg = null; if (calm.matches) d.remove(); else setTimeout(() => d.remove(), 220); });
  document.body.append(d); d.showModal(); d.querySelector<HTMLElement>('.card-x')!.focus({ preventScroll: true });
}
on(['tick', 'place'], () => { const b = dlg?.querySelector<HTMLElement>('.why'); if (b) fillWhy(b); });
