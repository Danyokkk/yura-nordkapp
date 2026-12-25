// The «Поруч» view: loads the 3D world only when it is needed, feeds it with live data, handles fingers and mouse.
import { bare } from '../core/device.ts';
import { on, setFollow } from '../live.ts';
import { ahead } from './ahead.ts';
import { $, calm, h, put } from './dom.ts';
import { icon } from './icons.ts';
import type { Pads, World } from '../three/world.ts';

let world: World | null = null, making: Promise<World> | null = null, canvas: HTMLCanvasElement | null = null;
let open = false, raf = 0, was = 0;
let feed: () => void = () => {}, turned: (open: boolean) => void = () => {};
/** the figure on the map gives the canvas away and takes it back */
export const onNear = (f: (open: boolean) => void): void => { turned = f; };
export const isNear = (): boolean => open;
/** is the scene dark enough for white text */
let dark = true, inked: () => void = () => {};
export const nearDark = (): boolean => dark;
export const onNearInk = (f: () => void): void => { inked = f; };
let pads: () => Pads = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
export const nearPads = (f: typeof pads): void => { pads = f; };
const box = $('world');
/** words and buttons of this view: they lie above the veil, the scene below it */
const ui = h('<div class="near-ui" hidden></div>'); document.querySelector('.scrim')!.after(ui);

/** what is real in this picture and what is drawn */
const note = (goal: boolean, room: '' | 'fuel' | 'room'): void => {
  const p = ui.querySelector('.near-note'); if (!p) return;
  put(p, goal ? 'Погода й світло справжні, плато, глобус і море змодельовані.' : room ? `Погода, світло й годинник справжні, ${room === 'fuel' ? 'заправка' : 'кімната'} і їжа домальовані.` : 'Погода, світло й відстані справжні, дорога й ліс домальовані.');
};
/** Loads three.js and the models once. */
function make(): Promise<World> {
  return (making ??= (async () => {
    const [{ World }, { gl, onBack }, { cond }, { lie, uncover }] = await Promise.all([import('../three/world.ts'), import('../three/gl.ts'), import('../three/cond.ts'), import('../three/thaw.ts')]);
    const w = await World.make(); canvas = gl().domElement;
    feed = () => {
      const c = cond(); w.set(c, ahead(3)); ui.toggleAttribute('data-car', w.driving); note(c.goal, !w.indoor ? '' : c.fuel ? 'fuel' : 'room');
      const d = w.indoor || c.sun.alt < -1.5; if (d !== dark) { dark = d; inked(); }
    };
    on(['fix', 'weather', 'road', 'place'], () => { if (open) feed(); }); setInterval(() => { if (open) feed(); }, 20e3); onBack(() => { if (open) feed(); }); w.changed = () => { if (open) feed(); };
    { const c = cond(); lie(c.load, c.snow); }
    const inside = cond().doing === 'rest' ? w.sit().catch((e) => { console.warn(e); return w.paved; }) : w.paved; // without the room he waits at the road
    await Promise.all([w.ready, inside, Promise.race([uncover(), new Promise((r) => setTimeout(r, 5000))])]);
    await w.warm(cond(), ahead(3));
    return (world = w);
  })().catch((e) => { making = null; throw e; }));
}

/** Buttons and fingers of the full view. */
function controls(cv: HTMLCanvasElement): void {
  if (ui.firstChild) return;
  ui.append(h(`<p class="near-note">Погода, світло й відстані справжні, дорога й ліс домальовані.</p>`), h(`<div class="near-acts"><button type="button" class="plate" id="near-wave">${icon('person', 20)}Помахати Юрі</button><button type="button" class="plate" id="near-sound" aria-pressed="false">${icon('sound', 20)}Звук дороги</button></div>`));
  $('near-wave').addEventListener('click', () => world!.wave());
  $('near-sound').addEventListener('click', () => { const v = world!.sound.toggle(), b = $('near-sound'); b.setAttribute('aria-pressed', '' + v); b.innerHTML = icon(v ? 'sound' : 'mute', 20) + (v ? 'Вимкнути звук' : 'Звук дороги'); });
  // one finger or the mouse turns, two fingers or the wheel come closer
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
const frame = (t: number): void => {
  if (!open) return;
  raf = requestAnimationFrame(frame);
  const d = t - was, pause = bare ? 240 : calm.matches ? 90 : 0; if (d < pause || d < 0) return; // reduced motion, or the processor draws everything: a slow slideshow instead of a film
  was = t; world?.render(d, pause);
};
export const fitNear = (): void => { if (open) world?.resize(innerWidth, innerHeight, pads()); };

export async function setNear(v: boolean): Promise<void> {
  if (v === open) return;
  open = v; box.hidden = !v; ui.hidden = true; const doc = document.documentElement; doc.toggleAttribute('data-near', v); doc.toggleAttribute('data-wait', v && !world); // the map stays in sight until the scene is ready
  cancelAnimationFrame(raf);
  world?.sound.rest(!v);
  if (!v) { if (world) { world.leave(); turned(false); } return; }
  setFollow(true);
  if (!world) {
    box.querySelector('.near-load')?.remove();
    box.append(h('<div class="near-load" role="status"><i></i><span>Збираю дорогу довкола Юри…</span></div>'));
    try { await make(); } catch (e) {
      console.warn(e); if (!open) return;
      box.querySelector('.near-load')!.toggleAttribute('data-no', true); doc.dataset.wait = 'no';
      box.querySelector('.near-load span')!.textContent = /webgl/i.test('' + e) ? 'Цей пристрій не показує 3D. Карта працює.' : 'Сцена не завантажилась. Перевірте інтернет і відкрийте «Поруч» ще раз.';
      return;
    }
  }
  if (!open || !world || !canvas) return;
  turned(true); canvas.removeAttribute('style'); box.prepend(canvas); controls(canvas); ui.hidden = false; world.enter(); feed(); fitNear();
  box.dataset.ready = ''; was = performance.now(); raf = requestAnimationFrame(frame); delete doc.dataset.wait;
}
/** Is the scene asked for but not shown yet? */
export const nearComing = (): boolean => document.documentElement.dataset.wait === '' || (location.hash === '#poruch' && !open);
/** On a computer with a good line the scene is built as soon as the mouse is on the button. Nobody else pays for its files. */
export function nearAhead(button: HTMLElement): void {
  const nav = navigator as { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number }, line = nav.connection;
  if ((nav.deviceMemory ?? 8) <= 4 || navigator.hardwareConcurrency <= 4) return;
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || line?.saveData || (line?.effectiveType && line.effectiveType !== '4g')) return;
  button.addEventListener('pointerenter', () => { if (!making) make().catch(() => {}); }, { once: true });
}
/** A picture of him right now, for the share card. */
export async function nearPhoto(w: number, h: number, p: Pads): Promise<HTMLCanvasElement | null> {
  try { await make(); } catch { return null; }
  if (!open) { turned(true); world!.enter(); feed(); }
  const c = world!.photo(w, h, p);
  if (!open) { world!.leave(); turned(false); }
  return c;
}
addEventListener('resize', fitNear);
document.addEventListener('visibilitychange', () => { if (!open) return; world?.sound.rest(document.hidden); if (!document.hidden) was = performance.now(); });
if (import.meta.env.DEV) Object.defineProperty(window, 'world', { get: () => world });
