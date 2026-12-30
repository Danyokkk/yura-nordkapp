// The «Поруч» view: loads the 3D world only when it is needed, feeds it with live data, handles fingers and mouse.
import { bare, lite } from '../core/device.ts';
import { kindName, nameOf } from '../core/deed.ts';
import { doing, on, pos, scene, setFollow } from '../live.ts';
import { ahead } from './ahead.ts';
import { $, calm, h, put, wide } from './dom.ts';
import { icon } from './icons.ts';
import { around, cond, inNorway, roadBearing, type Cond, type Kind } from '../three/cond.ts';
import { ahead as ask, bared, figureFiles, picUrl, sceneFiles } from '../three/files.ts';
import { first as places } from '../three/real/reach.ts';
import { ask as early } from '../data/asked.ts';
import { tilesAddress } from '../data/geo.ts';
import type { Pads, Sight, World } from '../three/world.ts';

let world: World | null = null, making: Promise<World> | null = null, canvas: HTMLCanvasElement | null = null;
/** open: the scene is asked for or shown; leaving: it is on its way up to the map; turn: grows with every change of mind */
let open = false, leaving = false, turn = 0, raf = 0, was = 0;
let feed: () => void = () => {}, turned: (open: boolean) => void = () => {}, place: () => Promise<void> | null = () => null;
/** the figure on the map gives the canvas away and takes it back */
export const onNear = (f: (open: boolean) => void): void => { turned = f; };
export const isNear = (): boolean => open && !leaving;
/** What the map does on the way to him and back. */
export interface Trip {
  /** It comes down to where he is, seen along his road when that is known, and resolves there. Null: no flight now. */
  down(at: [number, number], bearing: number | null, free: Pads, inside: boolean): Promise<void> | null;
  /** It moves the last metres to the place of the scene; how it will see him there. */
  meet(at: [number, number], free: Pads): { sight: Sight; there: Promise<void> };
  /** It gets under the scene that is going up: over the same place, from the same side, not lower than so many metres. */
  under(at: [number, number], bearing: number, dist: number, free: Pads): Sight | null;
  /** The scene lies over it, so nobody sees it now; false: it will be seen in a moment. */
  rest(v: boolean): void;
  /** It is in sight again. hand: the visitor went up with his own hands, so it stays there. */
  up(hand: boolean): void;
}
let trip: Trip | null = null, byHand = false, leave: () => void = () => {};
export const nearTrip = (t: Trip, away: () => void): void => { trip = t; leave = away; };
/** is the scene dark enough for white text */
let dark = true, inked: () => void = () => {};
export const nearDark = (): boolean => dark;
export const onNearInk = (f: () => void): void => { inked = f; };
/** the free part of the screen; out: in front of the house he sits in */
let pads: (out: boolean) => Pads = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
export const nearPads = (f: typeof pads): void => { pads = f; };
const box = $('world');
/** words and buttons of this view: they lie above the veil, the scene below it */
const ui = h('<div class="near-ui" hidden></div>'); document.querySelector('.scrim')!.after(ui);

/** what is real in this picture and what is drawn */
const INDOORS = { station: 'Погода, світло й годинник справжні, кімната і їжа домальовані.', burger: 'Погода й світло справжні, заклад і їжа домальовані.', hotel: 'Погода й світло справжні, кімната домальована.', flat: 'Погода й світло справжні, квартира домальована.', wc: 'Юра відійшов, його речі чекають під дверима. Кімната домальована.', bedroom: 'Юра спить. Погода й світло справжні, спальня домальована.' };
/** somebody has wished him a good night: until then the note answers, unix ms */
let hush = 0;
const note = (c: Cond, room: Kind | null): void => {
  const { goal } = c, p = ui.querySelector('.near-note span'); ui.toggleAttribute('data-away', room === 'wc'); if (!p) return; const real = !goal && !room && !!world?.there; ui.toggleAttribute('data-real', real);
  const guess = real ? world!.guess : ''; put(p, guess === 'tunnel' ? 'Юра в тунелі, там GPS не працює. Тут видно дорогу перед в’їздом.' : guess ? 'Телефон Юри мовчить, тож де машина зараз, показано приблизно. Дорога, рельєф і будинки справжні.' : real ? `${wide.matches ? 'Дорога, рельєф, будинки' : 'Місце' /* a phone has little room above him */} й погода справжні, дерева та фасади домальовані.` : goal ? 'Погода й світло справжні, плато, глобус і море змодельовані.' : room ? (c.fuel && room === 'station' ? 'Погода, світло й годинник справжні, заправка і їжа домальовані.' : room === 'bedroom' && Date.now() < hush ? 'Тсс, Юра спить. Пінгвін передасть, коли він прокинеться.' : INDOORS[room]) : 'Погода, світло й відстані справжні, дорога й ліс домальовані.');
};
/** the sign over the house he sits in, no surer than the rest of the page */
const houseSign = (): [string, string] => {
  const s = scene(); if (!s.spot) return [s.late ? 'Остання точка' : 'Юра тут', '']; const n = s.spot.kind === 'hotel' ? null : nameOf(s.spot, 26), what = kindName(s.spot.kind);
  return [n ?? what[0].toUpperCase() + what.slice(1), s.late ? 'Тут Юру бачили востаннє' : s.sure === 'open' ? 'Юра тут або зовсім поруч' : s.by === 'stream' && s.sure === 'yes' ? 'Юра всередині' : 'Юра, схоже, всередині'];
};
/** The picture that has just been drawn, to lay it over whatever comes next. */
function copy(cv: HTMLCanvasElement): HTMLCanvasElement { const c = h<HTMLCanvasElement>('<canvas class="near-last"></canvas>'), k = Math.min(1, 1600 / cv.width); c.width = cv.width * k; c.height = cv.height * k; c.getContext('2d')!.drawImage(cv, 0, 0, c.width, c.height); return c; }
/** Something else comes into sight: the last picture lies over it and fades. */
function fade(f: () => void): void {
  if (!open || document.hidden || !canvas) { f(); return; }
  const c = copy(canvas); box.append(c); f();
  requestAnimationFrame(() => requestAnimationFrame(() => { c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' }).finished.finally(() => c.remove()); }));
}
/** On a phone the stream and the note lie over the top of the scene: the sign of the house goes beside or below them. */
let keep: { w: number; h: number; right: number; stream: number; note: number } | null = null;
function beside(t: HTMLElement, x: number, y: number): [number, number] {
  if (wide.matches) return [x, y];
  if (!keep) { const s = $('tv').getBoundingClientRect(), n = ui.querySelector('.near-note')?.getBoundingClientRect(); keep = { w: t.offsetWidth, h: t.offsetHeight, right: s.right + 6, stream: s.bottom + 6, note: (n?.bottom ?? 0) + 6 }; }
  const { w, h, right, stream, note } = keep; y = Math.max(y, note + h);
  if (y - h < stream && x - w / 2 < right) { if (right + w <= innerWidth - 8) x = right + w / 2; else y = stream + h; }
  return [x, y];
}
/** How long the scene waits for the real place when all the rest is here, ms. For a room it is only the way in from the street. */
const wait = (): number => (cond().doing === 'rest' ? 900 : lite ? 3500 : 6000);
/** Loads three.js and the models once. */
function make(): Promise<World> {
  return (making ??= (async () => {
    { // all of it at once, beside the code that draws it: the models, then the ground, the map and the pictures of the place
      const c = cond(); void ask([...figureFiles(c), ...sceneFiles(c)], 'auto');
      if (!within(c)) { for (const n of bared(c.load, c.snow)) early(picUrl(n), 'low'); void Promise.resolve(c.tiles ?? tilesAddress()).then((t) => { for (const q of places(c.lat, c.lon, t, inNorway(c))) early(q.url, q.soon ? 'high' : 'low'); }).catch(() => {}); }
    }
    const [{ World }, { gl, onBack }, { lie }] = await Promise.all([import('../three/world.ts'), import('../three/gl.ts'), import('../three/thaw.ts')]);
    performance.mark('near: code'); const w = await World.make(); canvas = gl().domElement; { const c = cond(); lie(c.load, c.snow); await w.dawn(c, ahead(3)); } performance.mark('near: world');
    feed = () => {
      const c = cond(), side = ui.hasAttribute('data-outside'); w.set(c, ahead(3)); ui.toggleAttribute('data-car', w.driving); ui.toggleAttribute('data-house', w.door); ui.toggleAttribute('data-outside', w.outside); note(c, w.around);
      { const b = ui.querySelector('#near-wave'), v = w.asleep; if (b && b.hasAttribute('data-night') !== v) { b.toggleAttribute('data-night', v); b.innerHTML = v ? `${icon('moon', 20)}<span>На добраніч</span>` : WAVE; } } // whoever sleeps is not waved at
      if (side !== w.outside && open && !leaving) w.free((used = pads(w.outside))); keep = null;
      const g = ui.querySelector('#near-door span'), t = ui.querySelector('.near-house'); if (g) put(g, w.outside ? 'Зайти до Юри' : 'Вийти надвір'); if (t) { const [a, b] = houseSign(); put(t.querySelector('b')!, a); put(t.querySelector('span')!, b); }
      const d = w.indoor || c.sun.alt < -1.5; if (d !== dark) { dark = d; inked(); }
    };
    w.still = fade; w.tag = (x, y, v) => {
      const t = ui.querySelector<HTMLElement>('.near-house'); if (!t) return; if (t.hidden === v) { t.hidden = !v; keep = null; } if (!v) return; [x, y] = beside(t, x, y); t.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    };
    place = () => { const c = cond(); return within(c) ? null : w.locate(c, true); }; w.above = () => { byHand = true; leave(); };
    const first = place(); // his real place loads together with the models
    on(['fix', 'weather', 'road', 'place'], () => { if (open) feed(); }); on(['fix', 'road'], () => { if (open) photos(); }); setInterval(() => { if (open) { feed(); if (!document.hidden) photos(); } }, 20e3); onBack(() => { if (open) feed(); }); w.changed = () => { if (open) feed(); };
    const c = cond(); await w.build(c); if (around(cond()) !== around(c)) await w.build(cond()); // he went out meanwhile, or came in
    performance.mark('near: models');
    await Promise.race([first, new Promise((r) => setTimeout(r, wait()))]); // on a slow line he waits at a drawn road until the real one has come
    performance.mark('near: place'); await w.warm(cond(), ahead(3)); performance.mark('near: ready');
    return (world = w);
  })().catch((e) => { making = null; throw e; }));
}

/** One sees the room and nothing of the place around it: where he lives, and wherever he sits when the computer is weak. */
const within = (c: Cond): boolean => c.doing === 'rest' && (lite || c.room === 'flat');
const WAVE = `${icon('person', 20)}<span>Помахати<i> Юрі</i></span>`;
/** The note and the buttons. */
let photos: () => void = () => {};
function panel(): void {
  if (ui.firstChild) return;
  if (!document.documentElement.hasAttribute('data-obs')) void import('./cam.ts').then((c) => { photos = () => void c.refresh(); c.camCard(ui, () => [...(world?.at() ?? pos()), roadBearing()]); }).catch((e) => { console.warn(e); });
  ui.append(h(`<p class="near-note"><span>Погода, світло й відстані справжні, дорога й ліс домальовані.</span><button type="button" class="near-src" aria-expanded="false">Джерела</button><small class="near-from">Знімки: Esri, Maxar, Earthstar Geographics. Дані: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">Mapterhorn</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a></small></p>`), h(`<div class="near-acts"><button type="button" class="plate" id="near-wave">${WAVE}</button><button type="button" class="plate" id="near-door">${icon('door', 20)}<span></span></button><button type="button" class="plate" id="near-sound" aria-pressed="false">${icon('sound', 20)}<span>Звук дороги</span></button></div>`), h('<button type="button" class="near-house" hidden><b></b><span></span></button>'));
  for (const b of [$('near-door'), ui.querySelector('.near-house')!]) b.addEventListener('click', () => { if (world) void world.go(!world.outside); });
  const src = ui.querySelector<HTMLElement>('.near-src')!; src.addEventListener('click', () => { const v = ui.toggleAttribute('data-src'); src.setAttribute('aria-expanded', '' + v); });
  $('near-wave').addEventListener('click', () => { world!.wave(); if (world!.asleep) { hush = Date.now() + 7e3; feed(); setTimeout(() => { if (open) feed(); }, 7100); } });
  $('near-sound').addEventListener('click', () => { const v = world!.sound.toggle(), b = $('near-sound'); b.setAttribute('aria-pressed', '' + v); b.innerHTML = `${icon(v ? 'sound' : 'mute', 20)}<span>${v ? 'Вимкнути звук' : 'Звук дороги'}</span>`; });
}
/** One finger or the mouse turns, two fingers or the wheel come closer or go up. */
let held = false;
function controls(cv: HTMLCanvasElement): void {
  if (held) return; held = true;
  const pts = new Map<number, [number, number]>(); let moved = 0, gap = 0;
  cv.addEventListener('pointerdown', (e) => { if (!open) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; gap = 0; });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 1) world!.orbit(dx, dy);
    else { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) world!.dolly(gap / d); gap = d; }
  });
  const up = (e: PointerEvent) => { const p = pts.get(e.pointerId); pts.delete(e.pointerId); gap = 0; if (p && moved < 8 && e.type === 'pointerup') world!.tap(e.clientX, e.clientY); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { if (!open) return; e.preventDefault(); world!.dolly(Math.exp(e.deltaY * 0.0011)); }, { passive: false });
}
/** what a picture costs where the processor draws everything, ms: such a computer gets as long a rest after it, or the buttons would not answer */
let drew = 0, cost = 0;
const frame = (t: number): void => {
  if (!open) return;
  raf = requestAnimationFrame(frame); if (drew) { cost += (performance.now() - drew - cost) * 0.4; drew = 0; }
  const d = t - was, pause = bare ? Math.max(240, Math.min(2500, cost * 2)) : calm.matches ? 90 : 0; if (d < pause || d < 0) return; // reduced motion, or the processor draws everything: a slow slideshow instead of a film
  was = t; if (bare) drew = performance.now(); world?.render(d, pause);
};
/** the free part of the screen, as the scene has it now */
let used: Pads = { left: 0, right: 0, top: 0, bottom: 0 };
export const fitNear = (): void => { if (open && !leaving) { keep = null; world?.resize(innerWidth, innerHeight, (used = pads(!!world.outside))); } };

/** Opens or closes the view. With a map in sight it is one flight: the map comes down to him, turns into the real place, and the camera lands beside him. */
export async function setNear(v: boolean): Promise<void> {
  const doc = document.documentElement; if (v === isNear()) return;
  const my = ++turn, hand = byHand; byHand = false;
  if (!v) { await close(my, hand); return; }
  if (leaving) { leaving = false; doc.toggleAttribute('data-near', true); ui.hidden = false; world!.stay(); trip?.rest(true); void world!.go(false); return; } // it was on its way up
  open = true; box.hidden = false; doc.toggleAttribute('data-near', true); doc.dataset.wait = ''; cancelAnimationFrame(raf); setFollow(true); // the map stays in sight until the scene is ready
  panel(); ui.hidden = false; ui.dataset.wait = '';
  const again = world, fly = !calm.matches && !bare; again?.begin(fly);
  const over = trip?.down((doing() === 'rest' && scene().spot?.at) || again?.at() || pos(), again?.there && doing() !== 'rest' ? again.ahead() : null, pads(again ? again.outside : doing() === 'rest' && !!scene().spot?.at), within(cond())) ?? null; doc.toggleAttribute('data-dive', !!over); box.querySelector('.near-load')?.remove();
  const load = h(`<div class="near-load" role="status"><span>${doing() === 'rest' ? 'Готую місце, де зараз Юра…' : 'Збираю дорогу довкола Юри…'}</span><i></i></div>`), next = again?.come(cond()) ?? null; if (!again || next) box.append(load);
  try { if (again) await Promise.all([next, Promise.race([place(), new Promise((r) => setTimeout(r, wait()))])]); else await make(); } catch (e) { // whoever has gone somewhere else meanwhile is never shown where he was
    console.warn(e); if (my !== turn) return;
    load.toggleAttribute('data-no', true); doc.dataset.wait = 'no';
    load.querySelector('span')!.textContent = /webgl/i.test('' + e) ? 'Цей пристрій не показує 3D. Карта працює.' : /graphics/.test('' + e) ? 'Пристрій на мить вимкнув графіку. Відкрийте «Поруч» ще раз.' : 'Сцена не завантажилась. Перевірте інтернет і відкрийте «Поруч» ще раз.';
    return;
  }
  await over; if (my !== turn || !world || !canvas) return;
  const w = world; if (again) feed(); w.begin(fly); const real = doing() !== 'rest' ? w.there : w.outside, way = over && real ? trip!.meet(w.at()!, (used = pads(w.outside))) : null, sight = way?.sight ?? null;
  w.sound.rest(false); turned(true); canvas.removeAttribute('style'); canvas.style.visibility = 'hidden'; box.prepend(canvas); controls(canvas); w.enter(); feed(); fitNear();
  const landed = w.there && fly ? w.arrive(sight, sight ? 2600 : 2200) : null;
  // the first picture is drawn before anybody sees it, while the map moves the last metres; then the map turns into it
  w.render(0); await way?.there; if (my !== turn) return; canvas.style.visibility = ''; box.dataset.ready = ''; load.remove(); if (!calm.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: over ? 450 : 600, easing: 'ease' });
  was = performance.now(); raf = requestAnimationFrame(frame); delete doc.dataset.wait; delete doc.dataset.dive;
  setTimeout(() => { if (my === turn && open && !leaving) trip?.rest(true); }, 700); // it covers the map from now on
  if (landed) { await Promise.race([landed, new Promise((r) => setTimeout(r, 1500))]); if (my !== turn) return; } delete ui.dataset.wait;
  await landed; if (my === turn && w.outside && !w.held) void w.go(false); // he sits inside: the camera follows him in
}
/** Back to the map: the camera goes up to where the map looks from, then the last picture fades away over it. */
async function close(my: number, hand: boolean): Promise<void> {
  const doc = document.documentElement, w = world, shown = 'ready' in box.dataset && doc.dataset.wait === undefined;
  ui.hidden = true; w?.sound.rest(true); trip?.rest(false);
  if (w && shown && !calm.matches && !bare) {
    leaving = true; if (w.indoor && w.door) { await Promise.race([w.go(true), new Promise((r) => setTimeout(r, 400))]); if (my !== turn) return; } // out of the house first
    const [b, d] = w.look(), at = w.there ? w.at() : null, s = at ? trip?.under(at, b, d, used) : null;
    if (s) { await w.depart(s, hand ? 500 : 1300); if (my !== turn) return; }
  }
  leaving = false; const last = w && shown && canvas && !calm.matches ? copy(canvas) : null; cancelAnimationFrame(raf);
  open = false; doc.toggleAttribute('data-near', false); delete doc.dataset.wait; delete doc.dataset.dive; box.querySelector('.near-load')?.remove();
  if (last) { box.append(last); box.dataset.out = ''; void last.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease' }).finished.finally(() => { last.remove(); delete box.dataset.out; if (!open) box.hidden = true; }); } else box.hidden = true;
  w?.leave(); turned(false); trip?.up(hand); // also when the scene was not there yet: the map waits for this word to bring him in 3D
}
/** Is the scene asked for but not shown yet? */
export const nearComing = (): boolean => document.documentElement.dataset.wait === '' || (location.hash === '#poruch' && !open);
/** The code of the scene comes to a calm page: a tap then waits only for the place itself. The browser reads it beside the page and starts nothing. */
export function nearCode(): void { const l = document.querySelector<HTMLMetaElement>('meta[name=near]'); for (const f of l?.content.split(' ') ?? []) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: f })); l?.remove(); }
/** The scene is built as soon as the button is pressed, on a computer with a good line as soon as the mouse is on it. Nobody else pays for its files. */
export function nearAhead(button: HTMLElement): void {
  const nav = navigator as { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number }, line = nav.connection, go = (): void => { if (!making) make().catch(() => {}); };
  button.addEventListener('pointerdown', go, { once: true }); // a finger is on the button for a tenth of a second before the tap counts
  if ((nav.deviceMemory ?? 8) <= 4 || navigator.hardwareConcurrency <= 4) return;
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || line?.saveData || (line?.effectiveType && line.effectiveType !== '4g')) return;
  button.addEventListener('pointerenter', go, { once: true });
}
/** A picture of him right now, for the share card. */
export async function nearPhoto(w: number, h: number, p: Pads): Promise<HTMLCanvasElement | null> {
  try { await make(); } catch { return null; }
  const out = open && world!.outside; if (!open) { turned(true); world!.begin(false); world!.enter(); feed(); } else if (out) { world!.begin(false); feed(); } // he is in the picture, not the house he sits in
  const c = world!.photo(w, h, p);
  if (!open) { world!.leave(); turned(false); } else if (out) { world!.begin(true); feed(); }
  return c;
}
addEventListener('resize', fitNear);
document.addEventListener('visibilitychange', () => { if (!open) return; world?.sound.rest(document.hidden); if (!document.hidden) was = performance.now(); });
if (import.meta.env.DEV) Object.defineProperty(window, 'world', { get: () => world });
