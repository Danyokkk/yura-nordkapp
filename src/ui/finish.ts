// What lies ahead of him: the end of the road as its camera sees it now, whether one may drive there, and what he passes before he touches the globe.
import { saver } from '../core/device.ts';
import { fmtDateLong, fmtRange, fmtTemp, fmtTime, fmtTimeIn, km } from '../core/format.ts';
import type { MileId } from '../core/miles.ts';
import { CP_COUNT, LAST } from '../core/route.ts';
import { picture, type View } from '../data/cams.ts';
import { askCapeWeather, askLastRoad, CAPE_CAM, nextConvoy, norShots, type CapeWeather, type LastRoad } from '../data/norway.ts';
import { kindOf } from '../data/weather.ts';
import { live, numbers, simulation, way } from '../live.ts';
import { h, put } from './dom.ts';
import { GLOBE_SIGN } from './goal.ts';
import { icon } from './icons.ts';

let road: LastRoad | null = null, air: CapeWeather | null = null, view: View | null = null, asked = 0, busy = false;
const blocks = new Set<HTMLElement>();
/** The newest facts from the end of the road: asked for only while somebody looks, every five minutes at most, after a mistake again in a minute. */
async function ask(): Promise<void> {
  if (busy || Date.now() - asked < 3e5) return; busy = true;
  const [r, a, s] = await Promise.allSettled([askLastRoad(), askCapeWeather(), norShots(CAPE_CAM)]); busy = false; asked = Date.now() - ([r, a, s].some((x) => x.status === 'rejected') ? 24e4 : 0);
  if (r.status === 'fulfilled') road = r.value; if (a.status === 'fulfilled') air = a.value; if (s.status === 'fulfilled') view = s.value.views[0] ?? null;
  for (const b of blocks) if (b.isConnected) fill(b); else blocks.delete(b);
}

/** May one drive the last 13 km, from the turn to Skarsvåg to the globe? */
function roadWords(now: number): string {
  if (!road) return ''; const later = road.from && road.from > now ? ` З\u00a0${fmtDateLong(road.from).replace(' ', '\u00a0')} цією дорогою пускатимуть лише колоною за снігоочисником.` : '';
  if (road.state === 'closed') return 'Останні 13 км до глобуса зараз закриті. Треба чекати, поки дорогу відкриють.';
  if (road.state === 'convoy') { const t = nextConvoy(now); return `Останні 13 км зараз їдуть лише колоною за снігоочисником. Наступна за розкладом рушає від повороту на Скарсвог о ${fmtTimeIn(t, 'Europe/Oslo')}, у Києві це ${fmtTime(t)}.`; }
  return `Останні 13 км до глобуса зараз відкриті.${later}`;
}
function airWords(now: number): string {
  const w = live.finWeather && now - live.finWeather.at < 2 * 36e5 ? live.finWeather : null, t = air?.temp ?? w?.temp, wind = air?.wind ?? w?.wind; if (t == null) return '';
  return `На Нордкапі ${[fmtTemp(t), w && kindOf(w.code).text, wind != null && `вітер ${Math.round(wind)}\u00a0км/\u2060год`].filter(Boolean).join(', ')}.`;
}
function fill(el: HTMLElement): void {
  const now = Date.now(), pic = el.querySelector<HTMLElement>('.cape-pic')!, img = pic.querySelector('img')!, src = view ? picture(view) : '';
  if (!src) pic.hidden = asked > 0; else if (saver) { pic.hidden = false; pic.dataset.none = ''; } else if (img.dataset.src !== src) { img.dataset.src = src; img.src = src; }
  const p = el.querySelectorAll('p'), a = roadWords(now), b = airWords(now); put(p[0], a); put(p[1], b); p[0].hidden = !a; p[1].hidden = !b;
}
/** The end of the road: its photo, whether it is open, the weather there. Stands among the numbers and in the card of Nordkapp. */
export function capeBlock(): HTMLElement {
  const el = h(`<div class="cape-now"><button type="button" class="cape-pic" data-wait><img alt="" width="800" height="600" loading="lazy"><span><b>Нордкап зараз</b><small>Справжнє фото дороги, 1,6 км до глобуса</small></span></button><p></p><p class="soft"></p></div>`), pic = el.querySelector<HTMLElement>('.cape-pic')!, img = pic.querySelector('img')!;
  img.addEventListener('load', () => { delete pic.dataset.wait; pic.hidden = false; }); img.addEventListener('error', () => { pic.hidden = true; });
  pic.addEventListener('click', () => void import('./cam.ts').then(async (m) => m.openCam((await m.along()).find((c) => c.id === CAPE_CAM) ?? { id: CAPE_CAM, lat: 71.15675, lon: 25.7792, fin: 1.6 })));
  blocks.add(el); fill(el); void ask(); return el;
}

/** name, a few words about it, sign */
const ABOUT: Record<MileId, [string, string, string]> = {
  fi: ['Фінляндія', 'шоста країна подорожі', icon('border', 17)], no: ['Норвегія', 'сьома країна, остання', icon('border', 17)],
  circle: ['Полярне коло', 'справжнє, за 2 км від лінії в селі Санти', icon('arctic', 17)], dark: ['Полярна ніч', 'далі сонце не сходить, удень лише сутінки', icon('moon', 17)],
  sea: ['Перший фіорд', 'вода Північного Льодовитого океану', icon('wave', 17)], tunnel: ['Нордкапський тунель', 'майже 7 км, до 212 м під рівнем моря', icon('tunnel', 17)],
  turn: ['Поворот на Скарсвог', 'далі тільки Нордкап', icon('flake', 17)], end: ['Глобус Нордкапу', 'фініш, скеля на 307 м над океаном', GLOBE_SIGN],
};
let cape: HTMLElement | null = null;
/** Everything he passes from here to the globe: how far it is and when the simulation sees him there. */
export function fillAhead(box: HTMLElement, list: HTMLElement): void {
  if (!cape) box.append(cape = capeBlock()); else { fill(cape); void ask(); }
  const n = numbers(), sim = simulation(), rows = way().map((m) => ({ ...ABOUT_ROW(m.id), km: m.km, k: sim?.marks.findIndex((x) => x.id === m.id) ?? -1 }));
  if (n.cp && n.cp.i !== LAST && rows.length) rows.push({ name: n.cp.name, note: `чекпоінт ${n.cp.num} з ${CP_COUNT}`, sign: `${n.cp.num}`, km: n.cp.km, k: sim?.marks.findIndex((x) => x.i === n.cp!.i) ?? -1 });
  const html = rows.sort((a, b) => a.km - b.km).map((r) => { const e = r.k >= 0 ? sim!.f.marks[r.k] : null; return `<li><i>${r.sign}</i><div><b>${r.name}</b><small>${r.note}</small></div><span><b>${r.km < 10 ? Math.max(0.1, r.km).toFixed(1).replace('.', ',') : km(r.km)} км</b>${e ? `<small>${fmtRange(e.early, e.late)}</small>` : ''}</span></li>`; }).join('');
  if (list.dataset.k !== html) { list.dataset.k = html; list.innerHTML = html; } list.hidden = !html;
}
const ABOUT_ROW = (id: MileId): { name: string; note: string; sign: string } => { const [name, note, sign] = ABOUT[id]; return { name, note, sign }; };
export { fillGuess } from './guess.ts';
