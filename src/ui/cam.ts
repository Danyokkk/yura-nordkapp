// What his road really looks like right now: open road cameras, the nearest one as a picture in the scene, all of them as signs on the map, and a large window.
// Where no such camera stands, a link opens the photos of the very same place in Google Street View.
import { ago, fmtTime, km as num } from '../core/format.ts';
import { beside, best, cams, picture, shots, type RoadCam, type Shots, type View } from '../data/cams.ts';
import { norwegian } from '../data/norway.ts';
import { live, numbers } from '../live.ts';
import { thrifty } from '../core/device.ts';
import { calm, h, put, wide } from './dom.ts';
import { icon } from './icons.ts';

let list: RoadCam[] = [], at = 0;
/** The cameras along his whole road, in the order he passes them. The road changes seldom: looked up again every five minutes. */
export async function along(): Promise<RoadCam[]> {
  const p = live.planner; if (!p.road || !p.route || !p.doneRoad || (list.length && Date.now() - at < 3e5)) return list;
  const all = await cams(), { route, doneRoad } = live.planner; if (all.length && route && doneRoad) { list = beside(all, [...doneRoad, ...route.slice(1)]); at = Date.now(); }
  return list;
}
/** kilometres from him to a camera, below 0: he has passed it */
export const away = (c: RoadCam): number => numbers().rem - c.fin;
const near = (d: number): boolean => Math.abs(d) < 0.7, dist = (d: number): string => `${num(Math.max(1, Math.abs(d)))} км`;
export const where = (d: number): string => (near(d) ? 'Дорога поруч з Юрою' : `Дорога за ${dist(d)} ${d > 0 ? 'попереду' : 'позаду'}`);
/** What a sign on the map is called. */
export const camName = (c: RoadCam): string => `Дорожня камера. ${where(away(c))}`;

// ---------------------------------------------------------------- in the scene
/** latitude, longitude, direction of his road */
type Spot = () => [number, number, number];
const card = h<HTMLButtonElement>('<button type="button" class="near-cam" hidden><img alt="" width="384" height="216"><span><b></b><small></small><i></i></span></button>');
const street = h<HTMLAnchorElement>(`<a class="near-street" target="_blank" rel="noopener" aria-label="Це місце в Google Street View, нова вкладка" hidden>${icon('camera', 20)}<span>Це місце в Google Street View</span><i>Фото</i></a>`);
let now: { cam: RoadCam; view: View } | null = null, asked = 0, last = '', busy = false, spot: Spot | null = null;
card.addEventListener('click', () => { if (now) openCam(now.cam); });
const aim = (): void => { if (!spot) return; const [a, b, c] = spot(); street.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${a.toFixed(6)},${b.toFixed(6)}&heading=${Math.round((c + 360) % 360)}&pitch=0&fov=80`; };
for (const e of ['pointerdown', 'focus', 'click']) street.addEventListener(e, aim);
/** Puts both into the scene: the picture shows itself when a camera is near, the link when there is none. */
export function camCard(box: Element, where: Spot): void { spot = where; box.append(card, street); void refresh(); }
function show(v: boolean): void { card.hidden = !v; street.hidden = v; if (!v) { now = null; aim(); } }
export async function refresh(): Promise<void> {
  if (busy || !spot) return; busy = true;
  try {
    const b = best(await along(), numbers().rem); if (!b) { show(false); return; }
    if (last !== b.cam.id || Date.now() - asked > 9e4) {
      last = b.cam.id; asked = Date.now(); const v = (await shots(last)).views[0]; if (!v) { show(false); return; }
      if (now?.view.id !== v.id || now.view.at !== v.at) { const i = new Image(); i.src = picture(v, !(wide.matches && devicePixelRatio > 1.3 && !thrifty())); await i.decode(); card.querySelector('img')!.src = i.src; } // the small picture is sharp enough unless the screen is very fine
      now = { cam: b.cam, view: v };
    }
    if (!now) { show(false); return; } const d = away(now.cam), t = where(d); put(card.querySelector('b'), t); put(card.querySelector('small'), norwegian(now.cam.id) ? 'Справжнє фото дорожньої камери' : `Справжнє фото, ${ago(Date.now() - now.view.at)}`); put(card.querySelector('i'), near(d) ? 'Поруч' : dist(d));
    card.setAttribute('aria-label', `${t}: справжнє фото з дорожньої камери. Відкрити`); show(true);
  } catch (e) { console.warn(e); show(!!now); } finally { busy = false; }
}

// ---------------------------------------------------------------- the large window
const NAMES: Record<View['way'], string> = { 1: 'Уперед', [-1]: 'Назад', 2: 'Убік', 0: 'Асфальт' };
const link = (to: string, name: string): string => `<a href="${to}" target="_blank" rel="noopener">${name}</a>`;
const FINLAND = `Фото: ${link('https://www.digitraffic.fi/en/', 'Fintraffic / digitraffic.fi')}, ліцензія ${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}. Камера знімає сама раз на кілька хвилин.`;
const NORWAY = `Фото: ${link('https://www.vegvesen.no/trafikk/', 'Statens vegvesen')}, ліцензія ${link('https://data.norge.no/nlod/en/2.0', 'NLOD')}. Камера знімає сама щохвилини.`;
let dlg: HTMLDialogElement | null = null;
/** One camera with all its pictures; the buttons lead along his road from camera to camera. */
export function openCam(first: RoadCam): void {
  if (dlg) return; let cam = first, all: Shots | null = null, one: View | null = null, turn = 0;
  const d = dlg = h<HTMLDialogElement>(`<dialog class="card-dlg cam-dlg" aria-label="Дорожня камера"><div class="cam-pic" data-wait><img alt="" width="1280" height="720"></div><div class="cam-row"><p class="cam-t"><b></b><span role="status"></span></p><div class="cam-views" role="group" aria-label="Куди дивиться камера"></div></div><div class="card-acts"><button type="button" class="plate" data-a="-1">Попередня камера</button><button type="button" class="plate" data-a="1">Наступна камера</button></div><p class="cam-src"></p><button type="button" class="card-x" aria-label="Закрити">${icon('close', 22)}</button></dialog>`);
  const img = d.querySelector<HTMLImageElement>('.cam-pic img')!, pic = img.parentElement!, row = d.querySelector<HTMLElement>('.cam-views')!, word = d.querySelector('.cam-t span')!;
  const step = (n: number): RoadCam | undefined => { const i = list.findIndex((c) => c.id === cam.id); return i < 0 ? undefined : list[i + n]; };
  /** The button that was pressed may be gone or switched off by now, at the last camera for instance: the keys go on working. */
  const keep = (): void => { const a = document.activeElement as HTMLButtonElement | null; if (d.open && (!a || !d.contains(a) || a.disabled)) d.querySelector<HTMLElement>('[data-a]:enabled')?.focus({ preventScroll: true }); };
  const tell = (): void => { put(d.querySelector('.cam-t b'), where(away(cam))); if (one) put(word, `${all?.place ? all.place + '. ' : ''}${norwegian(one.id) ? 'Час знімка написано на фото, за норвезьким годинником' : `Знято о ${fmtTime(one.at)}, ${ago(Date.now() - one.at)}`}`); d.querySelectorAll<HTMLButtonElement>('[data-a]').forEach((b) => { b.disabled = !step(+b.dataset.a!); }); keep(); };
  /** The window takes the shape of the picture: 16 by 9 in Finland, mostly 4 by 3 in Norway, where name and time are written along the upper edge. */
  const shape = (r: number): void => { if (r > 1 && r < 2.4) d.style.setProperty('--ar', r.toFixed(3)); };
  /** Who took the picture. */
  const credit = (): void => { const n = norwegian(cam.id), s = d.querySelector<HTMLElement>('.cam-src')!; if (s.dataset.of !== '' + n) { s.dataset.of = '' + n; s.innerHTML = n ? NORWAY : FINLAND; d.toggleAttribute('data-no', n); } };
  /** The small picture is there at once, the large one replaces it. */
  const look = async (v: View): Promise<void> => {
    const my = ++turn; one = v; tell(); row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', '' + (b.dataset.v === v.id))); img.alt = `${where(away(cam))}, фото з дорожньої камери`;
    for (const small of norwegian(v.id) ? [false] : [true, false]) {
      const i = new Image(); i.src = picture(v, small); try { await i.decode(); } catch { if (!small && my === turn) put(word, 'Фото не завантажилось, спробуйте ще раз'); continue; }
      if (my !== turn) return; shape(i.naturalWidth / i.naturalHeight); img.src = i.src; delete pic.dataset.wait; pic.toggleAttribute('data-soft', small);
    }
  };
  const load = async (quiet = false): Promise<void> => {
    const my = quiet ? turn : ++turn, id = cam.id; if (!quiet) { pic.dataset.wait = ''; one = null; all = null; put(word, 'Завантажую фото…'); row.replaceChildren(); credit(); shape(norwegian(id) ? 4 / 3 : 16 / 9); tell(); }
    let s: Shots | null; try { s = await shots(id); } catch { s = null; } if (my !== turn || !d.open) return;
    if (!s?.views.length) { if (!quiet) put(word, 'Камера зараз не відповідає'); return; }
    const old = one as View | null, l = s.views, v = l.find((q) => q.id === old?.id) ?? l[0]; all = s;
    if (!quiet) row.replaceChildren(...(l.length > 1 ? l : []).map((q) => { const b = h<HTMLButtonElement>(`<button type="button" data-v="${q.id}" aria-pressed="false"><img alt="" width="384" height="216"><span>${NAMES[q.way]}</span></button>`); b.querySelector('img')!.src = picture(q, true); return b; }));
    if (!old || v.at !== old.at) void look(v); else tell();
  };
  const go = (n: number): void => { const c = step(n); if (c) { cam = c; void load(); } };
  d.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, v = t.closest<HTMLElement>('[data-v]')?.dataset.v, a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (t === d || t.closest('.card-x')) d.close(); else if (v) { const q = all?.views.find((x) => x.id === v); if (q) void look(q); } else if (a) go(+a);
  });
  d.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); });
  const again = setInterval(() => { if (!document.hidden) void load(true); }, 6e4); // a new picture comes by itself
  d.addEventListener('close', () => { clearInterval(again); turn++; dlg = null; if (calm.matches) d.remove(); else setTimeout(() => d.remove(), 220); });
  document.body.append(d); d.showModal(); void load();
}
if (import.meta.env.DEV) Object.assign(window, { cams: { along, best, refresh, list: () => list, open: (i: number) => openCam(list[i]) } });
