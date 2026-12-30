import { downloadGpx, hasWay, live, on, refreshAll, setFollow } from '../live.ts';
import type { LiveMap } from '../map/map.ts';
import type { Base } from '../map/base.ts';
import { $, h, hover, onEscape, toast } from './dom.ts';
import { icon } from './icons.ts';
import { gpxText } from './say.ts';

let pop: HTMLElement | null = null;
export function closePop(): void { if (pop) document.getElementById(pop.dataset.for!)?.removeAttribute('aria-expanded'); pop?.remove(); pop = null; }
export function openPop(anchor: HTMLElement, el: HTMLElement): void {
  if (pop) { const same = pop.dataset.for === anchor.id; closePop(); if (same) return; }
  el.dataset.for = anchor.id;
  document.body.append(el); fitPop(anchor, el);
  pop = el; anchor.setAttribute('aria-expanded', 'true');
  el.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
}
/** Finds the place beside its button; once more when the card has grown. */
export function fitPop(anchor: HTMLElement, el: HTMLElement): void {
  const a = anchor.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
  // beside the button when they stand in a column, below it when they lie in a row
  const box = anchor.closest('.tools'), side = a.left - w - 10 > 12 && !(box && getComputedStyle(box).flexDirection === 'row');
  const left = side ? a.left - w - 10 : Math.max(12, Math.min(innerWidth - w - 12, a.left)), top = Math.max(12, Math.min(innerHeight - hh - 12, side ? a.top : a.bottom + 10));
  el.style.left = left + 'px'; el.style.top = top + 'px'; el.style.setProperty('--o', left < a.left - 20 ? 'top right' : 'top left');
}
addEventListener('pointerdown', (e) => { const t = e.target as HTMLElement; if (pop && !pop.contains(t) && !t.closest('#' + pop.dataset.for)) closePop(); });
onEscape(1, () => !!pop && (closePop(), true));

const BASES: [Base, string, string][] = [
  ['winter', 'Зимова', 'сніг і світло цієї години'], ['easy', 'Легка', 'проста, світла і найшвидша'], ['sat', 'Супутник', 'знімки землі згори'], ['osm', 'OpenStreetMap', 'усі вулиці та стежки'],
];

export interface ToolActions { whole(): void; toYura(): void; atYura(): boolean; share(): void; chat(): void; replay(): void }
let north: HTMLElement | null = null;
/** The buttons stand there from the start; the map may come a moment later. */
export function initTools(map: () => LiveMap | null, act: ToolActions): void {
  const nav = $('tools');
  /** word: written under the picture, so that nobody has to guess what a button does */
  const tool = (id: string, ic: string, name: string, f: () => void, word = '') => {
    const b = h<HTMLButtonElement>(`<button class="tool${word ? ' named' : ''}" id="${id}" type="button" aria-label="${word ? word + ': ' + name : name}">${icon(ic)}${word ? `<b aria-hidden="true">${word}</b>` : ''}<span class="tip" aria-hidden="true">${name}</span></button>`);
    b.addEventListener('click', f);
    return b;
  };
  const follow = tool('t-follow', 'follow', 'Стежити за ним на карті', () => { const v = !live.st.follow || !act.atYura(); setFollow(v); if (v) act.toYura(); }, 'Юра'); // whoever has zoomed out comes back to him with one tap
  const mark = () => follow.setAttribute('aria-pressed', '' + live.st.follow);
  mark(); on('follow', mark);
  nav.append(follow, tool('t-whole', 'whole', 'Від Києва до Нордкапу', () => { setFollow(false); act.whole(); }, 'Маршрут'));

  const layersBtn = tool('t-layers', 'layers', 'Зимова карта, легка, супутник', () => {
    const view = map(); if (!view) return;
    const el = h(`<div class="pop" role="menu">${BASES.map(([b, n, say]) => `<button type="button" role="menuitemradio" data-b="${b}" aria-checked="${view.base === b}"><i class="sw sw-${b}"></i><span>${n}<small>${say}</small></span>${icon('check', 20)}</button>`).join('')}<hr><button type="button" role="menuitemcheckbox" data-t aria-checked="${view.terrain}">${icon('mountain')}Рельєф у 3D${icon('check', 20)}</button></div>`);
    el.querySelectorAll<HTMLElement>('[data-b]').forEach((b) => b.addEventListener('click', () => {
      view.setBase(b.dataset.b as Base); hilly();
      el.querySelectorAll('[data-b]').forEach((x) => x.setAttribute('aria-checked', '' + (x === b)));
    }));
    const t = el.querySelector<HTMLElement>('[data-t]')!, hilly = (): void => { t.toggleAttribute('data-off', view.base === 'easy' || view.base === 'osm'); }; hilly(); // these two are flat
    t.addEventListener('click', () => { view.setTerrain(!view.terrain); t.setAttribute('aria-checked', '' + view.terrain); });
    openPop(layersBtn, el);
  }, 'Вигляд');
  nav.append(layersBtn);
  if (hover.matches) {
    const g = h('<div class="tool-group"></div>'), compass = north = tool('t-north', 'compass', 'Північ угору', () => { const m = map()?.map; m?.easeTo({ bearing: 0, pitch: m.getPitch() > 5 && Math.abs(m.getBearing()) < 1 ? 0 : m.getPitch(), duration: 500 }); });
    g.append(tool('t-in', 'plus', 'Наблизити', () => map()?.map.zoomIn({ duration: 260 })), tool('t-out', 'minus', 'Віддалити', () => map()?.map.zoomOut({ duration: 260 })), compass);
    nav.append(g);
  }
  // the menu may be open before his way has loaded: its two entries wake up then
  on('track', () => { const [play, save] = ['replay', 'gpx'].map((a) => document.querySelector<HTMLButtonElement>(`.pop [data-a=${a}]`)); if (!play?.disabled || !save || !hasWay()) return; play.disabled = save.disabled = false; save.lastChild!.textContent = gpxText(); });
  const more = tool('t-more', 'more', 'Повтор, картка, запис GPS', () => {
    const el = h(`<div class="pop" role="menu"><button type="button" role="menuitem" data-a="replay" ${hasWay() ? '' : 'disabled'}>${icon('play')}Повтор усієї подорожі</button><button type="button" role="menuitem" data-a="share">${icon('share')}Поділитися карткою</button><button type="button" role="menuitem" data-a="gpx" ${hasWay() ? '' : 'disabled'}>${icon('download')}${gpxText()}</button><button type="button" role="menuitem" data-a="refresh">${icon('refresh')}Оновити дані</button></div>`);
    el.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
      if (!a) return;
      closePop();
      if (a === 'replay') act.replay(); if (a === 'share') act.share();
      if (a === 'gpx') downloadGpx();
      if (a === 'refresh') { refreshAll(); toast('Запитую свіжі дані'); }
    });
    openPop(more, el);
  }, 'Ще');
  const talk = tool('t-chat', 'chat', 'Повідомлення з ефіру', act.chat, 'Чат'); talk.hidden = true; talk.setAttribute('aria-pressed', 'false'); // phones: under the live video there is room for it
  nav.append(more, talk);
}
/** the needle of the compass follows the map */
export function toolsFor(view: LiveMap): void {
  view.map.on('rotate', () => { const i = north?.querySelector<HTMLElement>('.ic'); if (i) i.style.transform = `rotate(${-view.map.getBearing()}deg)`; });
}
