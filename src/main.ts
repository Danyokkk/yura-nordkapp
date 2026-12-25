import { START } from './core/config.ts';
import { LAST, R, project } from './core/route.ts';
import type { At } from './core/track.ts';
import { landAt } from './data/geo.ts';
import { fetchTemp } from './data/weather.ts';
import { fmtTemp } from './core/format.ts';
import { hasPos, live, numbers, on, planned, pos, setFollow, sky, start } from './live.ts';
import { GPUInitializationError, LiveMap, type CpInfo } from './map/map.ts';
import { $, calm, h, put, wide } from './ui/dom.ts';
import { icon } from './ui/icons.ts';
import { sentence, status } from './ui/say.ts';
import { initSigns, updateBoard, updateSign, updateSnow } from './ui/signs.ts';
import { shareCard } from './ui/share.ts';
import { watchVersion } from './ui/fresh.ts';
import { initStrip, replaying, startReplay, stopReplay, updateStrip } from './ui/strip.ts';
import { initSheet, isOpen, layout, peek, setOpen } from './ui/sheet.ts';
import { buildMore, updateMore } from './ui/more.ts';
import { Ghost } from './map/ghost.ts';
import { initTools } from './ui/tools.ts';
import { isPlaying, onTv, updateTv } from './ui/tv.ts';
import { YuraMarker } from './ui/yura.ts';
import { drawSpace } from './ui/stars.ts';
import { cpCard } from './ui/cp.ts';
import { party } from './ui/party.ts';
import { fitNear, isNear, nearAhead, nearDark, nearPads, onNear, onNearInk, setNear } from './ui/near.ts';

const root = document.documentElement;

let intro = true;

// ---------------------------------------------------------------- light
let view: LiveMap | null = null;
const lit = () => sky(Date.now(), hasPos() ? pos() : planned());
function light(): void {
  const s = lit(), cloud = (live.weather?.cloud ?? 40) / 100;
  const p = view?.light(s.sun.alt, s.sun.az, cloud);
  const dark = s.sun.alt < -1 || (intro && !hasPos()); // over the dark space the page starts dark, up there it is dark most of the day anyway
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.sky = s.phase;
  if (p) root.style.setProperty('--land', p.land);
  ink();
}
/** Words over the map: white over space, night and satellite, dark over snow. */
function ink(): void {
  const far = !!view && view.map.getZoom() < 5.6, dark = !view || (isNear() ? nearDark() : root.dataset.theme === 'dark' || far || view.base === 'sat');
  const v = dark ? 'light' : 'dark';
  if (root.dataset.ink !== v) { root.dataset.ink = v; document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? '#0a1322' : '#e6edf5'; }
  if (root.hasAttribute('data-far') !== far) root.toggleAttribute('data-far', far);
}

// ---------------------------------------------------------------- words and numbers
const say = () => { if (!intro && !replaying()) put($('say'), sentence()); const s = status(); put($('status-t'), s.text); $('status').dataset.conn = s.conn; };
function numbersChanged(): void { say(); updateSign(); updateStrip(); updateBoard(); done(); }
/** the way is over: the tab says so, and paper falls once */
function done(): void {
  if (intro || !numbers().finished || replaying()) return;
  document.title = 'Юра доїхав до Нордкапу!'; party();
}

// ---------------------------------------------------------------- map
const params = new URLSearchParams(location.search);
let yura: YuraMarker | null = null;
const s0 = lit();
try {
  const base = localStorage.getItem('yuraBase');
  view = new LiveMap($('map'), s0.sun.alt, 0.4, { center: [22, 47], zoom: innerWidth < 700 ? 1.35 : 2.05, pitch: 0, bearing: 0 });
  if (base === 'sat' || base === 'osm') view.setBase(base);
} catch (e) {
  if (!(e instanceof GPUInitializationError)) throw e;
  // no WebGL 2 here: everything except the map still works
  document.body.classList.add('no-gl');
  const p = h('<p class="flat">Цей браузер не показує 3D-карту: для неї потрібен WebGL 2. Цифри, прогноз та ефір працюють. <a target="_blank" rel="noopener">Де Юра на OpenStreetMap</a></p>');
  const go = () => { const [a, b] = pos(); p.querySelector('a')!.href = `https://www.openstreetmap.org/?mlat=${a.toFixed(4)}&mlon=${b.toFixed(4)}#map=10/${a.toFixed(4)}/${b.toFixed(4)}`; };
  go(); on('fix', go); $('map').append(p, h('<img class="flat-yura" src="/img/yura-hitch.webp" alt="Юра з рюкзаком і картонкою «E4 NORR» ловить машину" width="700" height="900">'));
}
if (import.meta.env.DEV) Object.assign(window, { view, live });
// ?obs is a clean picture for a stream overlay: the map (or ?obs=poruch, the 3D scene) with the board and the sign, nothing to click
const obs = params.get('obs');
if (obs != null) { root.dataset.obs = ''; setFollow(true); }

const START_ZOOM = () => (innerWidth < 700 ? 9.6 : 10.4), PITCH = () => (innerWidth < 700 ? 52 : 58);
/** a phone held sideways */
const side = matchMedia('(max-width: 899px) and (orientation: landscape) and (max-height: 480px)');
/** the part of the map that nothing covers */
const pads = () => {
  const tv = $('tv').getBoundingClientRect();
  if (side.matches) return { top: 130, right: isPlaying() ? 0 : 60, bottom: 0, left: 420 };
  if (!wide.matches) return { top: isPlaying() ? 354 : Math.max(70, Math.min(200, tv.bottom)), right: 0, bottom: Math.min(peek(), innerHeight * 0.5), left: 0 };
  const left = (innerWidth < 1181 ? 366 : 410) + (isOpen() ? 40 : 0);
  // a narrow window: there is more room above the stream than beside it
  if (tv.height > 200 && tv.left - left < 236 && tv.top > 380) return { top: 70, right: 30, bottom: innerHeight - tv.top, left };
  // Yura stands left of the stream when it would hide him
  const hides = tv.height > 200 && tv.top < innerHeight / 2 + 60;
  return { top: 60, right: hides ? Math.max(90, Math.min(innerWidth - left - 200, innerWidth - 2 * (tv.left - 135) + left)) : 90, bottom: 120, left };
};
/** the whole route goes beside the stream, not under it: Kyiv would be hidden */
const whole = (ms?: number) => view?.whole(ms, () => {
  const p = pads(), tv = $('tv').getBoundingClientRect();
  return wide.matches && tv.height > 200 && p.bottom <= 120 ? { ...p, right: Math.max(90, Math.min(innerWidth - p.left - 260, innerWidth - tv.left + 6)) } : p;
});
const toYura = (ms = 1500) => { if (view && hasPos()) view.fly(pos(), Math.max(9, view.map.getZoom() < 6 ? START_ZOOM() : view.map.getZoom()), PITCH(), view.map.getBearing(), ms); };

function checkpoints(): void {
  const n = numbers(), next = n.cp?.i ?? -1;
  if (intro && !n.ready) return; // which one is next is not known yet
  view?.setCheckpoints(R.flatMap((r, i): CpInfo[] => {
    if (!r.cp) return [];
    const w = i === next ? live.cpWeather : i === LAST ? live.finWeather : null;
    return [{ i, state: (next < 0 && n.ready) || (next > 0 && i < next) ? 'done' : i === next ? 'next' : 'ahead', temp: w && Date.now() - w.at < 30 * 60e3 ? w.temp : null }];
  }));
}
/** Temperatures only for the way that is left, and never older than three hours. */
function temperatures(): void {
  if (!view) return;
  if (!live.temps.length || Date.now() - live.tempsAt > 3 * 36e5) { view.setTemps([]); return; }
  const done = live.st.done;
  view.setTemps(live.temps.filter((p) => { const q = project(p[0], p[1]); return q.km > done || p[0] > pos()[0] + 0.3; }));
}

if (view) {
  const v = view;
  v.setPads(pads(), false);
  yura = new YuraMarker(v);
  const mark = yura, spot = { pitch: () => v.map.getPitch(), bearing: () => v.map.getBearing(), far: () => root.hasAttribute('data-far') || root.hasAttribute('data-intro') || document.hidden };
  // his 3D figure comes after the map, so the map is never kept waiting
  const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saver) mark.picture(); // two megabytes less, «Поруч» still loads him when asked
  else {
    setTimeout(() => void import('./three/pin.ts').then(({ Pin }) => { const pin = new Pin(mark, spot); onNear((o) => (o ? pin.leave() : pin.enter())); if (!isNear()) pin.enter(); }).catch((e) => { console.warn(e); mark.picture(); }), params.has('quick') ? 0 : 1500);
    setTimeout(() => mark.picture(), 9000); // a slow network: the picture keeps his place
  }
  yura.el.querySelector('.yura-hit')!.addEventListener('click', (e) => { e.stopPropagation(); tab(true); });
  v.map.on('zoom', ink);
  const space = () => { if (v.map.getZoom() < 5.2) { const c = v.map.getCenter(); drawSpace(c.lng, c.lat, v.map.getBearing()); } };
  v.map.on('move', space); addEventListener('resize', space); space();
  v.onCheckpoint = cpCard;
  v.map.on('dragstart', () => { if (live.st.follow) setFollow(false); });
  on('road', () => { v.setLines(live.planner.lines(live.st)); });
  on('track', () => v.setGps(live.trk));
  const his = () => { yura!.update(); v.stepAside(pos()); };
  on(['fix', 'tick'], his); v.map.on('moveend', () => v.stepAside(pos()));
  on('weather', () => { yura!.update(); checkpoints(); });
  on('road', checkpoints); on('checkpoint', checkpoints);
  on(['temps', 'fix'], temperatures);
  checkpoints();
  initTools(v, { whole: () => whole(), toYura: () => toYura(), share: () => void shareCard() });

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
nearPads(() => {
  const p = pads(), tv = $('tv').getBoundingClientRect(); if (wide.matches && p.bottom > 120) return p;
  const bottom = wide.matches ? 40 : p.bottom + (side.matches ? 0 : 62); // on a phone the two buttons lie above the sheet
  // his hat is about a quarter down the free part of the screen: on a short phone he steps down until the note does not cover it
  const note = wide.matches || side.matches ? 0 : document.querySelector('.near-note')?.getBoundingClientRect().bottom ?? 0;
  return { left: p.left, right: wide.matches ? (tv.height > 200 ? innerWidth - tv.left : 40) : 0, top: note ? Math.max(0, (note + 8 - 0.265 * (innerHeight - bottom)) / 0.735) : 0, bottom };
});
onNearInk(ink);
if (obs == null) nearAhead($('seg').querySelector<HTMLElement>('[data-v=near]')!);
function tab(near: boolean): void {
  if (near && replaying()) stopReplay();
  $('seg').querySelectorAll<HTMLElement>('button').forEach((b) => b.setAttribute('aria-selected', '' + ((b.dataset.v === 'near') === near)));
  seg(); void setNear(near); ink();
  history.replaceState(null, '', near ? '#poruch' : location.pathname + location.search);
}
$('seg').addEventListener('click', (e) => { const v = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.v; if (v) tab(v === 'near'); });
$('seg').addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { tab(!isNear()); $('seg').querySelector<HTMLElement>('[aria-selected=true]')!.focus(); } });
initSigns();
const ghost = view && new Ghost(view);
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
  start(trk, cum) { root.dataset.replaying = ''; ghost?.start(trk, live.planner.doneRoad, cum); },
  frame(at, f, playing) { ghost?.frame(at, f, playing); story(at); },
  stop() { delete root.dataset.replaying; ghost?.stop(); say(); toYura(1800); },
});
initSheet((v) => { if (v) { buildMore(() => { setOpen(false); startReplay(); }); updateMore(true); } view?.setPads(pads()); fitNear(); }, () => { root.style.setProperty('--sheet-peek', peek() + 'px'); view?.setPads(pads(), false); fitNear(); });
on(['fix', 'road', 'place', 'track'], numbersChanged);
on('weather', () => { light(); updateSnow(); updateBoard(); });
let placed = false; on('fix', () => { if (!placed && hasPos()) { placed = true; light(); } });
on('stream', () => { if (!intro && obs == null) updateTv(); });
onTv(() => { root.dataset.tv = isPlaying() ? 'play' : ''; view?.setPads(pads()); });
on('tick', () => { updateBoard(); say(); updateMore(); });
on(['fix', 'road', 'track', 'weather', 'stream'], () => updateMore());
setInterval(light, 60e3);
addEventListener('resize', () => { seg(); layout(); updateStrip(); view?.setPads(pads(), false); });
light();
start();

// ---------------------------------------------------------------- opening flight
async function open(): Promise<void> {
  if (!view) { delete root.dataset.intro; intro = false; numbersChanged(); layout(); updateTv(); return; }
  const v = view, quick = calm.matches || params.has('quick');
  let back = false;
  try { back = Date.now() - +(localStorage.getItem('yuraSeen') ?? 0) < 6 * 36e5; localStorage.setItem('yuraSeen', '' + Date.now()); } catch { /* private mode */ }
  root.dataset.intro = '';
  v.busy = true;
  let cut = false;
  const skip = () => { cut = true; };
  for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, skip, { once: true, passive: true });
  const wait = (ms: number) => new Promise<void>((r) => { const t0 = performance.now(), f = () => (cut || performance.now() - t0 >= ms ? r() : setTimeout(f, 40)); f(); });
  await Promise.race([Promise.all([v.loaded, v.earth.ready]), wait(6000)]);
  if (!quick && !back) {
    v.map.easeTo({ center: [21, 57], zoom: v.map.getZoom() + 0.45, duration: 2600, easing: (t) => t * (2 - t) });
    await wait(2300);
  }
  // wait for his position a little, the snapshot in the browser usually has it at once
  for (let i = 0; i < 40 && !hasPos() && !cut; i++) await wait(100);
  const ms = quick || cut ? 0 : back ? 2600 : 4200;
  v.busy = false;
  if (hasPos() && ms) { v.warm(pos(), 5, 10); v.earth.hold = 1.3; }
  if (hasPos() && live.st.follow) v.fly(pos(), START_ZOOM(), PITCH(), 0, ms); else whole(ms ? 1800 : 0);
  v.busy = ms > 0;
  await wait(Math.max(0, ms - 1500));
  delete root.dataset.intro;
  intro = false; light(); numbersChanged(); checkpoints(); layout();
  await wait(1500);
  v.busy = false; v.earth.hold = 0; v.syncTerrain(); yura?.update();
  if (location.hash === '#poruch' || obs === 'poruch') tab(true);
  addEventListener('hashchange', () => tab(location.hash === '#poruch'));
  if (obs == null) updateTv(); // the player starts only when it is visible, otherwise Twitch refuses to autoplay
}
void open();
watchVersion();
