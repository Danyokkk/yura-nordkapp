import { GLOBE, START } from './core/config.ts';
import { bare, lite, saver, small, spare, thrifty, within } from './core/device.ts';
import { LAST, R, dist, project } from './core/route.ts';
import type { At } from './core/track.ts';
import { landAt } from './data/geo.ts';
import { firstNow } from './data/now.ts';
import { fetchTemp } from './data/weather.ts';
import { fmtTemp, km } from './core/format.ts';
import { CIRCLE } from './core/miles.ts';
import { picture } from './core/doing.ts';
import { doing, hasPos, isFresh, live, numbers, on, planned, pos, scene, setFollow, sky, standing, start, trip, verdict } from './live.ts';
import type { Ghost } from './map/ghost.ts';
import type { Tour } from './map/tour.ts';
import type { CpInfo, LiveMap } from './map/map.ts';
import type { Pads } from './three/world.ts';
import { palette } from './map/palette.ts';
import { warmWorker } from './map/worker.ts';
import { $, calm, h, put, toast, wide } from './ui/dom.ts';
import { icon } from './ui/icons.ts';
import { sentence, status } from './ui/say.ts';
import { initSigns, updateBoard, updateSign, updateSnow } from './ui/signs.ts';
import { shareCard } from './ui/share.ts';
import { watchVersion } from './ui/fresh.ts';
import { goOn, initStrip, replaying, startReplay, stopReplay, updateStrip } from './ui/strip.ts';
import { initGoal, stopTour, tourWords, touring } from './ui/goal.ts';
import { initSheet, isOpen, layout, peek, setOpen } from './ui/sheet.ts';
import { buildMore, updateMore } from './ui/more.ts';
import { initTools, toolsFor } from './ui/tools.ts';
import { isPlaying, onChat, onTv, updateTv } from './ui/tv.ts';
import { onSide, sideBox, sideOff } from './ui/side.ts';
import { stream } from './data/twitch.ts';
import type { YuraMarker } from './ui/yura.ts';
import { drawSpace } from './ui/stars.ts';
import { cpCard } from './ui/cp.ts';
import { party } from './ui/party.ts';
import { openWhy, service, signName } from './ui/why.ts';
import { fitNear, isNear, nearAhead, nearDark, nearPads, nearTrip, onNear, onNearInk, setNear } from './ui/near.ts';
import { roadBearing } from './three/cond.ts';

// The page starts in two steps. The words, the board and the signs are here at once. The map comes beside them in a piece of its own.
// An address that leads straight to him (a shared link, a stream overlay) shows the 3D scene first, the map gets ready under it.
const straight = location.hash === '#poruch' || /[?&]obs=poruch\b/.test(location.search), early = straight ? null : import('./stage.ts');
if (straight) void import('./three/gl.ts').then((g) => g.best('yura')).catch(() => {}); else warmWorker();

const root = document.documentElement;
/** the opening flight is on its way: only the words, the planet and the road. Phones and weak computers start without it */
let intro = !lite && !straight;
let view: LiveMap | null = null, yura: YuraMarker | null = null, ghost: Ghost | null = null;
/** this browser cannot draw the map */
let flat = false;

// ---------------------------------------------------------------- light
const lit = () => sky(Date.now(), hasPos() ? pos() : planned());
function light(): void {
  const s = lit(), cloud = (live.weather?.cloud ?? 40) / 100;
  const p = view ? view.light(s.sun.alt, s.sun.az, cloud) : palette(s.sun.alt, cloud);
  const dark = s.sun.alt < -1 || (intro && !hasPos()); // over the dark space the page starts dark, up there it is dark most of the day anyway
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.sky = s.phase;
  root.style.setProperty('--land', p.land);
  ink();
}
/** Words over the map: white over space, night and satellite, dark over snow. */
function ink(): void {
  const far = !flat && (view ? view.map.getZoom() < 5.6 : intro), dark = flat || (isNear() ? nearDark() : root.dataset.theme === 'dark' || far || view?.base === 'sat');
  const v = dark ? 'light' : 'dark';
  if (root.dataset.ink !== v) { root.dataset.ink = v; document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? '#0a1322' : '#e6edf5'; }
  if (root.hasAttribute('data-far') !== far) root.toggleAttribute('data-far', far);
}

// ---------------------------------------------------------------- words and numbers
const say = () => {
  if (touring()) { const [a, b] = tourWords(); put($('say'), a); put($('status-t'), b); $('status').dataset.conn = 'wait'; return; }
  if (!intro && !replaying()) put($('say'), sentence()); const s = status(); put($('status-t'), s.text); $('status').dataset.conn = s.conn;
};
function numbersChanged(): void { say(); updateSign(); updateStrip(); updateBoard(); tabTitle(); crossed(); done(); }
/** the tab tells how far it still is, for those who keep the page open */
function tabTitle(): void { const n = numbers(), t = `Юра: ще ${km(n.rem)} км до Нордкапу${isFresh() ? ', наживо' : ''}`; if (n.ready && !n.finished && !live.planner.waiting && document.title !== t) document.title = t; }
/** he comes into another country or over the Arctic Circle while somebody watches */
const told = new Set<string>(); let wasNorth: boolean | null = null, wasIn: string | null = null;
function crossed(): void {
  if (!hasPos() || live.conn === 'hidden') return; const north = pos()[0] >= CIRCLE, land = live.land, once = (key: string, words: string): void => { if (intro || obs != null || replaying() || told.has(key)) return; told.add(key); toast(words); };
  if (wasNorth === false && north) once('circle', 'Юра перетнув Полярне коло!'); wasNorth = north;
  if (land) { if (wasIn && wasIn !== land.id) once(land.id, `Юра вже ${land.where}!`); wasIn = land.id; }
}
/** the way is over: the tab says so, and paper falls once */
function done(): void {
  const n = numbers(); if (!n.finished) { onWay ||= n.ready && !intro; return; } if (!over && view) { over = true; view.setPads(pads(), false); } if (intro || replaying()) return;
  document.title = 'Юра доїхав до Нордкапу!'; party();
  if (onWay) { onWay = false; if (live.st.follow && !isNear() && !touring()) setTimeout(() => view?.fly(pos(), START_ZOOM(), PITCH(), BEAR(), calm.matches ? 0 : 3200), 700); } // it happened before the visitor's eyes: down to him and the globe
}
let onWay = false, over = false;

// ---------------------------------------------------------------- map
const params = new URLSearchParams(location.search);
// ?obs is a clean picture for a stream overlay: the map (or ?obs=poruch, the 3D scene) with the board and the sign, nothing to click
const obs = params.get('obs');
if (obs != null) { root.dataset.obs = ''; setFollow(true); }

/** the way is done: from here on the map shows him close up, beside the globe */
const there = () => numbers().finished && hasPos() && dist(...pos(), ...GLOBE) < 1;
const START_ZOOM = () => (there() ? (side.matches ? 13.8 : innerWidth < 700 ? 15.3 : 15.7) : innerWidth < 700 ? 9.6 : 10.4), PITCH = () => (there() ? 70 : innerWidth < 700 ? 52 : 58), BEAR = () => (there() ? 8 : 0);
/** a phone held sideways */
const side = matchMedia('(max-width: 899px) and (orientation: landscape) and (max-height: 480px)');
/** On a phone he stands in the middle of the free part of the map. On a short one lower, and if there is no room below either, a step aside: the small picture of the stream must cover neither him nor his name. */
function onPhone(way: boolean): Pads {
  const tv = sideBox() ?? (sideOff() ? { right: 28, bottom: 66 } : { right: 158, bottom: 142 }); // put away it leaves only its arrow at the edge
  const bottom = Math.min(peek(), innerHeight * 0.5), floor = innerHeight - bottom, top = isPlaying() ? 354 : Math.max(160, Math.min(200, tv.bottom));
  if (touring()) return { top: 2 * Math.min(Math.max((160 + floor) / 2, 342), floor - 100) - floor, right: 0, bottom, left: 0 }; // the buttons of the flight stand below the car
  if (isPlaying() && !way) { const y = Math.max((top + floor) / 2, Math.min(floor - 14, 400 + (doing() === 'car' ? 110 : doing() === 'rest' ? 178 : 158))); return { top: Math.round(2 * y - floor), right: 0, bottom, left: 0 }; } // his head stays in sight under the stream and the buttons
  if (way) return { top, right: 0, bottom, left: 0 };
  const rest = doing() === 'rest', want = tv.bottom + (rest ? 196 : 188) + (yura?.el.querySelector<HTMLElement>('.svc')?.offsetWidth ? 40 : 0), y = Math.max((top + floor) / 2, Math.min(want, floor - 14));
  const over = yura?.el.querySelector<HTMLElement>('.svc')?.offsetWidth || 0, half = Math.max(yura?.el.querySelector<HTMLElement>('.tag')?.offsetWidth || 145, over) / 2, x = innerWidth / 2 + (rest ? 34 : 0), least = tv.right + 6 + half - x, most = $('tools').getBoundingClientRect().left - 6 - half - x;
  return { top: Math.round(2 * y - floor), right: 0, bottom, left: want > y + 4 ? Math.round(2 * Math.max(0, Math.min(least, most))) : 0 };
}
/** the part of the map that nothing covers; way: for the whole route, without the room that he needs himself */
const pads = (way = false): Pads & { gap?: number } => {
  const p = free(way); if (way || !there()) return p; // at the finish the globe beside him needs room too
  if (side.matches) return { ...p, top: p.top + 60, right: p.right + 44 };
  if (!wide.matches) return { ...p, top: Math.min(p.top + 250, innerHeight - p.bottom - 28), right: p.right + 90 }; // never lower than the sheet
  // both between the panel and the stream; in a narrow window they stand closer together
  const end = sideBox()?.left ?? innerWidth, x = Math.max(p.left + 78, (p.left + end) / 2 - 79);
  return { top: Math.max(210, 2 * Math.min(420, innerHeight - 130) - innerHeight + 120), right: Math.round(innerWidth + p.left - 2 * x), bottom: 120, left: p.left, gap: Math.max(100, end - x - 90) }; // in a low window lower, so that the plate over the globe stays clear of the switch
};
const free = (way: boolean): Pads => {
  if (side.matches) return { top: 130, right: isPlaying() ? 0 : 60, bottom: 0, left: 420 };
  if (!wide.matches) return onPhone(way);
  const tv = sideBox(), left = (innerWidth < 1181 ? 366 : 410) + (isOpen() ? 40 : 0);
  // a narrow window: there is more room above the stream than beside it
  if (tv && tv.left - left < 236 && tv.top > 380) return { top: Math.max(70, 628 - tv.top), right: 30, bottom: innerHeight - tv.top, left };
  // Yura stands left of the stream when it would hide him, and in a low window low enough for the sign over his head
  return { top: Math.max(60, 748 - innerHeight), right: tv && tv.top < innerHeight / 2 + 60 ? Math.max(90, Math.min(innerWidth - left - 200, innerWidth - 2 * (tv.left - 135) + left)) : 90, bottom: 120, left };
};
/** the whole route goes beside the stream, not under it: Kyiv would be hidden */
const whole = (ms?: number) => { stopTour(); return view?.whole(ms, () => {
  const p = pads(true), tv = sideBox();
  return wide.matches && tv && p.bottom <= 120 ? { ...p, right: Math.max(90, Math.min(innerWidth - p.left - 260, innerWidth - tv.left + 6)) } : p;
}); };
const toYura = (ms = 1500) => { stopTour(); if (view && hasPos()) view.fly(pos(), Math.max(9, view.map.getZoom() < 6 ? START_ZOOM() : view.map.getZoom()), PITCH(), view.map.getBearing(), ms); };

function checkpoints(): void {
  const n = numbers(), next = n.cp?.i ?? -1;
  if (!n.ready && (intro || live.conn === 'wait')) return; // which one is next is not known yet
  view?.setCheckpoints(R.flatMap((r, i): CpInfo[] => {
    if (!r.cp) return [];
    const w = i === next ? live.cpWeather : i === LAST ? (there() && live.weather) || live.finWeather : null; // beside him it is as cold as for him
    return [{ i, state: (next < 0 && n.ready) || (next > 0 && i < next) ? 'done' : i === next ? 'next' : 'ahead', temp: w && Date.now() - w.at < 30 * 60e3 ? w.temp : null }];
  }));
}
/** Temperatures only for the way that is left, and never older than three hours. */
function temperatures(): void {
  if (!view) return;
  if (numbers().finished || !live.temps.length || Date.now() - live.tempsAt > 3 * 36e5) { view.setTemps([]); return; }
  const done = live.st.done;
  view.setTemps(live.temps.filter((p) => { const q = project(p[0], p[1]); return q.km > done || p[0] > pos()[0] + 0.3; }));
}

/** No WebGL 2 here: everything except the map still works. */
function withoutMap(): void {
  flat = true; document.body.classList.add('no-gl');
  const p = h('<p class="flat">Цей браузер не показує 3D-карту: для неї потрібен WebGL 2. Цифри, прогноз та ефір працюють. <a target="_blank" rel="noopener">Де Юра на OpenStreetMap</a></p>');
  const him = h('<img class="flat-yura" alt="">') as HTMLImageElement, SAYS = { 'car-34': 'Юра їде в машині', 'yura-flat': 'Юра сидить за ноутбуком у квартирі', 'yura-rest': 'Юра сидить за столиком з кавою', 'yura-hitch': 'Юра з рюкзаком і картонкою «E4 NORR» ловить машину', 'yura-stand': 'Юра з рюкзаком' };
  const go = () => {
    const [a, b] = pos(), n = picture(scene(), standing()); p.querySelector('a')!.href = `https://www.openstreetmap.org/?mlat=${a.toFixed(4)}&mlon=${b.toFixed(4)}#map=10/${a.toFixed(4)}/${b.toFixed(4)}`;
    if (him.alt !== SAYS[n]) { him.src = `/img/${n}.webp`; him.alt = SAYS[n]; }
  };
  go(); on(['fix', 'place', 'tick'], go); $('map').append(p, him);
}
/** His figure in 3D. Its files and its first picture are heavy, so it comes when the map is done; until then, and on devices that cannot draw it, there is a ready picture. */
let figure: Promise<void> | null = null;
function bringFigure(): Promise<void> {
  const mark = yura, v = view;
  if (!mark || !v || bare || saver) return Promise.resolve();
  if (isNear()) return new Promise((r) => onNear((o) => { if (!o) r(bringFigure()); })); // he is in the big scene: the small one is made when he comes back
  const spot = { pitch: () => v.map.getPitch(), bearing: () => v.map.getBearing(), far: () => root.hasAttribute('data-far') || root.hasAttribute('data-intro') || document.hidden || mark.away };
  return figure ??= import('./three/pin.ts').then(async ({ Pin }) => {
    const pin = new Pin(mark, spot); onNear((o) => (o ? pin.leave() : pin.enter()));
    await pin.ready; if (!isNear()) pin.enter();
  }).catch((e) => { console.warn(e); mark.picture(); });
}

/** Connects the map with the live data and the visitor's hand. */
function wire(v: LiveMap, mark: YuraMarker, Flight: typeof Tour): void {
  v.setPads(pads(), false);
  mark.picture(); // until the figure is here
  mark.el.querySelector('.yura-hit')!.addEventListener('click', (e) => { e.stopPropagation(); tab(true); });
  v.map.on('zoom', ink);
  const space = () => { if (v.map.getZoom() < 5.2) { const c = v.map.getCenter(); drawSpace(c.lng, c.lat, v.map.getBearing()); } };
  v.map.on('move', space); addEventListener('resize', space); space();
  v.onCheckpoint = cpCard;
  v.map.on('dragstart', () => { if (live.st.follow) setFollow(false); });
  // whoever comes as close to him as the map can lands beside him
  let z0 = 99; v.map.on('zoom', (e) => {
    const z = v.map.getZoom(), closer = z > z0; z0 = z; if (!closer || z < 17 || !(e as { originalEvent?: unknown }).originalEvent || isNear() || replaying() || v.busy || flat) return;
    const a = v.map.project([mark.at[1], mark.at[0]]), b = v.map.project(v.map.getCenter()); if (Math.hypot(a.x - b.x, a.y - b.y) < Math.min(innerWidth, innerHeight) * 0.3) void tab(true);
  });
  const lines = () => { v.setLines(live.planner.lines(live.st)); }, way = () => v.setGps(trip()), his = () => { mark.update(); v.stepAside(pos()); const d = doing() + mark.el.querySelector<HTMLElement>('.svc')!.hidden; if (d !== did) { did = d; if (!wide.matches) v.setPads(pads()); } }; let did = '';
  on('road', lines); on('track', way);
  on(['fix', 'tick'], his); v.map.on('moveend', () => v.stepAside(pos()));
  let had = ''; const around = (): void => {
    const w = obs == null ? verdict() : null, is = scene(), list = !w || is.doing === 'car' || is.doing === 'walk' ? [] : w.near.filter((s) => s.at && s.m < 340), his = new Set(is.sure === 'no' ? [] : is.among), k = list.map((s) => `${s.at}${his.has(s)}`).join() + (list.length ? mark.at : ''); if (k === had) return; had = k;
    v.setSpots(list.sort((a, b) => +his.has(b) - +his.has(a)).map((s) => ({ id: s.kind + s.at, at: s.at!, name: signName(s), icon: service(s.kind, 17), his: his.has(s) })), mark.at, openWhy);
  }; on(['place', 'tick'], around);
  on('weather', () => { mark.update(); checkpoints(); });
  on('road', checkpoints); on('checkpoint', checkpoints);
  on(['temps', 'fix'], temperatures);
  lines(); way(); his(); checkpoints(); temperatures(); // what is known already
  toolsFor(v);
  const room = (): [number, number] => { const l = v.pads.left ?? 0; return [l < 200 ? 0 : l, wide.matches ? (((v.pads.bottom ?? 0) <= 120 && sideBox()?.left) || innerWidth) : $('tools').getBoundingClientRect().left || innerWidth]; };
  let kept = false; initGoal(v, (go, turn) => { const tour = new Flight(v, mark, { go, turn, room }); if (import.meta.env.DEV) Object.assign(window, { tour }); return tour; }, {
    before() { if (replaying()) stopReplay(); if (isNear()) void tab(false); if (!wide.matches) setOpen(false); }, asked() { kept = live.st.follow; setFollow(false); },
    changed: say, strip: goOn, pads: () => v.pads, after() { if (kept) setFollow(true); say(); toYura(calm.matches ? 0 : 2200); },
  });

  // temperature of any place under the cursor or finger
  const tip = h('<div class="hover-t" hidden></div>');
  document.body.append(tip);
  let ctl: AbortController | null = null;
  v.onHover(async (lat, lon, x, y) => {
    if (v.map.getZoom() < 3 || replaying()) return;
    ctl?.abort(); ctl = new AbortController();
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    try { const t = await fetchTemp(lat, lon, ctl.signal); tip.textContent = t == null ? 'температура недоступна' : fmtTemp(t); tip.hidden = false; }
    catch (e) { if ((e as Error).name !== 'AbortError') { tip.textContent = 'температура недоступна'; tip.hidden = false; } }
  }, () => { ctl?.abort(); tip.hidden = true; });
}

// ---------------------------------------------------------------- page
$('seg').innerHTML = `<i></i><button type="button" role="tab" aria-selected="true" data-v="map">${icon('map', 20)}Карта</button><button type="button" role="tab" aria-selected="false" data-v="near">${icon('person', 20)}Поруч</button>`;
const seg = () => { const b = $('seg').querySelector<HTMLElement>('[aria-selected=true]')!, i = $('seg').querySelector('i')!; i.style.width = b.offsetWidth + 'px'; i.style.transform = `translateX(${b.offsetLeft}px)`; };
seg(); void document.fonts.ready.then(seg);
// next to Yura the free place is between the panel and the live screen
let glide = 0, right = 0, gliding = false; const aside = (): number => { const q = sideBox(); return q ? innerWidth - q.left : 40; };
nearPads((out) => {
  const p = pads(true); if (wide.matches && p.bottom > 120) return p; if (!gliding) right = aside();
  const bottom = wide.matches ? 40 : p.bottom + (side.matches ? 0 : 62); // on a phone the two buttons lie above the sheet
  // his hat is about a quarter down the free part of the screen: on a short phone he steps down until the note does not cover it
  const note = wide.matches || side.matches ? 0 : document.querySelector('.near-note')?.getBoundingClientRect().bottom ?? 0, end = innerHeight - bottom;
  // in front of the house he sits in: the sign over it hangs below the stream, the house below the sign
  const sign = out && note ? Math.min(end - 90, Math.max(note, sideBox()?.bottom ?? 0) + 8 + (document.querySelector<HTMLElement>('.near-house')?.offsetHeight || 49)) : 0;
  return { left: p.left, right: wide.matches ? right : 0, top: note ? Math.max(0, sign || (note + 8 - 0.265 * end) / 0.735) : 0, bottom };
});
/** The column slides and the scene moves over with it. */
function glideNear(): void {
  cancelAnimationFrame(glide); if (!isNear() || !wide.matches || calm.matches || bare) { gliding = false; fitNear(); return; }
  const from = right, to = aside(), t0 = performance.now(), step = (): void => { const t = Math.min(1, (performance.now() - t0) / 320); gliding = t < 1; right = to + (from - to) * (1 - t) ** 3; fitNear(); if (gliding) glide = requestAnimationFrame(step); }; gliding = true; step();
}
onNearInk(ink);
/** The map and the scene are one flight: how close the map comes before the scene takes over, and how it stood before that. */
const DOWN = { zoom: 16.4, pitch: 60 }; let before: { zoom: number; pitch: number; bearing: number } | null = null, covered = false;
nearTrip({
  down(at, bearing, free) {
    const v = view, him = yura; if (!v || !him || calm.matches || bare || intro || obs != null || !hasPos()) return null;
    const m = v.map, z = m.getZoom(); before ??= { zoom: Math.min(z, 14), pitch: m.getPitch(), bearing: m.getBearing() }; him.hold(at, 900);
    return v.dive(at, { zoom: Math.max(DOWN.zoom, Math.min(17, z)), pitch: DOWN.pitch, bearing: bearing ?? roadBearing(), pads: free }, z > 15 ? 700 : z > 12 ? 1500 : 2100);
  },
  async meet(at, free) {
    const v = view!, m = v.map, p = m.project([at[1], at[0]]), c = m.project(m.getCenter()); yura!.hold(at, 0);
    await v.dive(at, { zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), pads: free }, Math.hypot(p.x - c.x, p.y - c.y) > 3 ? 320 : 0);
    return { bearing: m.getBearing(), pitch: m.getPitch(), dist: v.reach, sat: v.base === 'sat' };
  },
  under(at, bearing, dist, free) {
    const v = view; if (!v || !yura || obs != null) return null; yura.hold(at, 0);
    void v.dive(at, { zoom: Math.min(DOWN.zoom, v.zoomAt(dist)), pitch: DOWN.pitch, bearing, pads: free }, 0); return { bearing, pitch: DOWN.pitch, dist: v.reach, sat: v.base === 'sat' };
  },
  rest(v) { covered = v; view?.rest(v); },
  up(hand) {
    const v = view, to = before ?? { zoom: START_ZOOM(), pitch: PITCH(), bearing: 0 }; before = null; if (!v || !yura) return; let at = yura.at; v.rise(); yura.free();
    const far = dist(...at, ...yura.at) > 25; if (far) at = yura.at; // meanwhile his phone told of a place far away: the map goes there with him
    if (hand && !far) v.map.easeTo({ padding: v.pads, duration: 500 }); else v.fly(at, to.zoom, to.pitch, to.bearing, 1600);
  },
}, () => void tab(false));
if (obs == null) nearAhead($('seg').querySelector<HTMLElement>('[data-v=near]')!);
function tab(near: boolean): Promise<void> {
  if (near && replaying()) stopReplay(); if (near) stopTour();
  $('seg').querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-selected', '' + ((b.dataset.v === 'near') === near)));
  seg(); const shown = setNear(near); ink();
  history.replaceState(null, '', near ? '#poruch' : location.pathname + location.search); return shown;
}
$('seg').addEventListener('click', (e) => { const v = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.v; if (v) tab(v === 'near'); });
$('seg').addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { tab(!isNear()); $('seg').querySelector<HTMLElement>('[aria-selected=true]')!.focus(); } });
initSigns();
$('status').addEventListener('click', () => { if (hasPos()) openWhy(); });
initTools(() => view, { whole: () => whole(), toYura: () => toYura(), share: () => void shareCard(), chat: () => toggleChat() });
/** While the replay runs the headline tells which day and country it is. */
let storyAt = 0;
function story(a: At): void {
  const now = performance.now();
  if (now - storyAt < 160) return;
  storyAt = now;
  const t = live.trk[Math.min(a.i, live.trk.length - 1)][2] * 1e3, land = landAt(a.lat, a.lon);
  put($('say'), `День ${Math.max(1, Math.floor((t - START) / 864e5) + 1)} з 14${land ? `, ${land.name}` : ''}`);
}
initStrip({
  start(trk, cum) { stopTour(); root.dataset.replaying = ''; ghost?.start(trk, live.planner.doneRoad, cum); },
  frame(at, f, playing) { ghost?.frame(at, f, playing); story(at); },
  stop() { delete root.dataset.replaying; ghost?.stop(); say(); toYura(1800); },
});
initSheet((v) => { if (v) { buildMore(() => { setOpen(false); startReplay(); }); updateMore(true); } view?.setPads(pads()); fitNear(); }, () => { root.style.setProperty('--sheet-peek', peek() + 'px'); view?.setPads(pads(), false); fitNear(); });
on(['fix', 'road', 'place', 'track'], numbersChanged);
on('weather', () => { light(); updateSnow(); updateBoard(); });
let placed = false; on('fix', () => { if (!placed && hasPos()) { placed = true; light(); } });
// the chat comes after everything else, or when somebody asks for it
let talks: typeof import('./ui/chat.ts') | null = null, talking = false; const chatNow = (): void => { $('t-chat').hidden = !stream.since; talks?.chatNow(); };
const bringChat = async (): Promise<void> => { if (talking || obs != null) return; talking = true; talks = await import('./ui/chat.ts'); chatNow(); };
const toggleChat = (): void => { if (talks) talks.toggleChat(); else void bringChat().then(() => { if (!root.hasAttribute('data-chat')) talks?.toggleChat(true); }); };
onChat(toggleChat);
on('stream', () => { if (!intro && obs == null) { updateTv(); chatNow(); } });
onTv(() => { root.dataset.tv = isPlaying() ? 'play' : ''; view?.setPads(pads()); talks?.chatNow(); glideNear(); });
onSide((rest) => { view?.setPads(pads()); if (rest) { yura?.update(); return; } glideNear(); if (wide.matches && !sideOff()) void bringChat(); });
on('tick', () => { updateBoard(); updateSign(); say(); updateMore(); });
on(['fix', 'road', 'track', 'weather', 'stream'], () => updateMore());
setInterval(light, 60e3);
addEventListener('resize', () => { seg(); layout(); updateStrip(); view?.setPads(pads(), false); });
light();
if (intro) drawSpace(22, 47, 0); // the stars are out before the planet
/** What can wait until the map is drawn: the recorded way, the temperatures on the map, borders, sun activity. */
let calmed!: () => void;
start(Promise.race([new Promise<void>((r) => { calmed = r; }), new Promise<void>((r) => setTimeout(r, 6000))]));

// ---------------------------------------------------------------- the map opens
async function open(): Promise<void> {
  const byAddress = () => addEventListener('hashchange', () => void tab(location.hash === '#poruch'));
  if (straight) {
    await within(firstNow(), 1500); byAddress();
    // whoever goes to the map meanwhile does not wait for the scene
    await Promise.race([tab(true), new Promise<void>((r) => $('seg').addEventListener('click', () => r(), { once: true }))]);
    if (obs != null && $('world').dataset.ready === '') { calmed(); return; } // the overlay never shows the map
    for (let i = 0; i < 25 && isNear(); i++) await new Promise((r) => setTimeout(r, 200)); // the camera lands first, then the map loads under the scene
    if (isNear()) await spare(2500);
  }
  // the first question to the server is on its way since the first line of the page: it knows where he is, so the map can open right there
  const [{ GPUInitializationError, LiveMap, Ghost, Tour, YuraMarker }] = await Promise.all([early ?? import('./stage.ts'), within(firstNow(), lite ? 1500 : 400)]);
  const here = (lite || straight) && hasPos() && live.st.follow, s = lit();
  try {
    view = new LiveMap($('map'), s.sun.alt, 0.4, here ? { center: [pos()[1], pos()[0]], zoom: START_ZOOM() - 0.45, pitch: PITCH() - 8, bearing: BEAR() } : { center: [22, 47], zoom: innerWidth < 700 ? 1.35 : 2.05, pitch: 0, bearing: 0 }, live.now?.tiles ?? null);
    const base = localStorage.getItem('yuraBase'); if (base === 'sat' || base === 'osm') view.setBase(base);
  } catch (e) {
    if (!view && !(e instanceof GPUInitializationError)) throw e;
    if (!view) { withoutMap(); delete root.dataset.intro; intro = false; light(); numbersChanged(); layout(); calmed(); if (obs == null) updateTv(); return; }
  }
  const v = view, quick = calm.matches || params.has('quick'); v.rest(covered);
  yura = new YuraMarker(v); ghost = new Ghost(v);
  if (import.meta.env.DEV) Object.assign(window, { view, live });
  wire(v, yura, Tour); light();
  await (lite || straight ? arrive(v, here, quick) : fly(v, quick));
  if (!straight) { if (location.hash === '#poruch') void tab(true); byAddress(); }
}
/** The road cameras along his way are signs on the map. They come last of all. */
async function bringCams(v: LiveMap): Promise<void> {
  if (saver) return; const { along, camName, openCam } = await import('./ui/cam.ts'), set = async (): Promise<void> => v.setCams(await along(), openCam, camName);
  await set(); let had = 0; on('road', () => { if (Date.now() - had > 6e4) { had = Date.now(); void set(); } });
}
/** Phones and weak computers: the map is already where he is, it only settles; the heavy things follow one after another. */
async function arrive(v: LiveMap, here: boolean, quick: boolean): Promise<void> {
  if (!here) {
    v.whole(0);
    for (let i = 0; i < 80 && !hasPos(); i++) await new Promise((r) => setTimeout(r, 100));
    if (hasPos() && live.st.follow) toYura(quick ? 0 : 2400);
  }
  await v.still(7000); calmed(); v.showCape();
  if (here && !quick && live.st.follow && !v.touched && !touring() && !isNear() && !v.held) v.fly(pos(), START_ZOOM(), PITCH(), BEAR(), 1500);
  if (!thrifty()) { v.showHills(); await v.still(5000); }
  await spare(); await bringFigure(); if (!saver) { await spare(); await v.showReal(); }
  await spare(3000); await v.readyBelow();
  if (!small && wide.matches) { await spare(2500); if (!sideOff()) void bringChat(); }
  await spare(2500); void bringCams(v).catch((e) => { console.warn(e); });
}
/** A computer that can do it: from space down to where he is. */
async function fly(v: LiveMap, quick: boolean): Promise<void> {
  let back = false;
  try { back = Date.now() - +(localStorage.getItem('yuraSeen') ?? 0) < 6 * 36e5; localStorage.setItem('yuraSeen', '' + Date.now()); } catch { /* private mode */ }
  v.busy = true;
  let cut = false;
  const skip = () => { cut = true; };
  for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, skip, { once: true, passive: true });
  const wait = (ms: number) => new Promise<void>((r) => { const t0 = performance.now(), f = () => (cut || performance.now() - t0 >= ms ? r() : setTimeout(f, 40)); f(); });
  if (hasPos() && !quick) v.warm(pos(), 7, 10); // the tiles of the landing place come while the planet is on the screen
  void import('./three/pin.ts'); if (!saver) void Promise.race([v.earth.ready, wait(1500)]).then(() => fetch(`/models/yura.glb?v=${__BUILD__}`, { priority: 'low' } as RequestInit)).catch(() => {}); // his figure too, but the planet goes first
  await Promise.race([Promise.all([v.loaded, v.earth.ready]), wait(2600)]); v.showCape();
  if (!quick && !back) {
    v.map.easeTo({ center: [21, 57], zoom: v.map.getZoom() + 0.4, duration: 1700, easing: (t) => t * (2 - t) });
    await wait(1250);
  }
  // wait for his position a little, the server usually has told it by now
  for (let i = 0; i < 40 && !hasPos() && !cut; i++) await wait(100);
  const ms = quick || cut ? 0 : back ? 2400 : 3600;
  v.busy = false; v.earth.hold = hasPos() && ms ? 1.3 : 0;
  if (hasPos() && live.st.follow) v.fly(pos(), START_ZOOM(), PITCH(), BEAR(), ms); else whole(ms ? 1800 : 0);
  v.busy = ms > 0;
  await wait(Math.max(0, ms - 2200));
  delete root.dataset.intro;
  intro = false; light(); numbersChanged(); checkpoints(); layout(); if (obs == null) updateTv();
  await wait(Math.min(ms, 2200));
  v.earth.hold = 0; v.showHills(); yura?.update();
  const him = bringFigure();
  await v.still(3500); calmed();
  v.busy = false; v.syncTerrain(); void v.showReal();
  void him.then(() => spare(3000)).then(() => v.readyBelow()).then(() => spare(2500)).then(() => bringCams(v)).catch((e) => { console.warn(e); });
  await spare(2500); if (!sideOff()) void bringChat();
}
void open().catch((e) => { console.error(e); delete root.dataset.intro; intro = false; light(); numbersChanged(); layout(); calmed(); if (obs == null) updateTv(); });
watchVersion();
