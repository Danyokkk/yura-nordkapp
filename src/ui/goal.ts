// Nordkapp is where he goes, and the page shows it all the time: where the road ahead leaves the picture a plate tells the finish and how far it is.
// A tap on it starts the flight along that road; the buttons of the flight and its words are here too.
import { GLOBE } from '../core/config.ts';
import { fmtRange, km, plural } from '../core/format.ts';
import { landAt } from '../data/geo.ts';
import { LAST } from '../core/route.ts';
import { live, numbers, on, pos, simulation } from '../live.ts';
import type { LiveMap } from '../map/map.ts';
import type { Stage, Tour } from '../map/tour.ts';
import type { PaddingOptions } from 'maplibre-gl';
import { $, h, onEscape, put, wide, win } from './dom.ts';
import { icon } from './icons.ts';
import { layout } from './sheet.ts';
import { onSide, sideBox } from './side.ts';
import { replaying } from './strip.ts';

/** the steel globe as a sign: a circle, two meridians, the equator and the foot it stands on */
export const GLOBE_SIGN = '<svg class="ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="9.6" r="7.6"/><ellipse cx="12" cy="9.6" rx="3.3" ry="7.6"/><path d="M4.4 9.6h15.2M5.6 5.6h12.8M5.6 13.6h12.8"/><path d="M9.6 17l-1.900 5h8.600l-1.900-5z" fill="currentColor" stroke="none"/></svg>';

let tour: Tour | null = null, view: LiveMap | null = null, stage: Stage = 'off', plate: HTMLButtonElement | null = null, bar: HTMLElement | null = null, left = 0, at: [number, number] = [0, 0], /** shown once more from its end: nobody goes home in between */ again = false;
/** the preview of the road is on: the headline and the strip belong to it */
export const touring = (): boolean => stage !== 'off';

/** The chat grows with every message and the stream opens and closes: the plate makes room. */
let soon = (_moving?: boolean): void => {}; const watcher = new ResizeObserver(() => { soon(); seat(); setTimeout(() => { soon(); seat(); }, 450); }); // and once more when it has faded in
export const keepClear = (e: Element): void => { watcher.observe(e); };
onSide(() => { soon(); seat(); });

/** the road from him to the finish, all its bends */
const road = (): ArrayLike<number>[] | null => { const r = live.planner.route; return r && live.planner.roadRem != null && r.length > 2 && !numbers().finished ? r : null; };
export const canFly = (): boolean => !!view && !!road() && live.conn !== 'hidden';

export async function startTour(): Promise<void> {
  const r = road(); if (!r || !tour) return; hooks!.before(); again = touring(); if (!again) hooks!.asked(); left = numbers().rem; at = pos(); // the headline is right from its first word, the sheet of a phone is measured by it
  const go = tour.start(r, at, left); again = false; await go;
}
export const stopTour = (): void => { tour?.stop(); };

/** what the headline says while the flight shows the road */
export function tourWords(): [string, string] {
  const here = live.land ? ` ${live.land.where}` : '', now = `Це показ дороги. Зараз Юра${here || ' ще в дорозі'}`;
  if (stage === 'go') { const l = landAt(at[0], at[1]); return [`${l ? l.name + ', д' : 'Д'}о Нордкапу ще ${left < 10 ? Math.max(0.1, left).toFixed(1).replace('.', ',') : km(left)}\u00a0км дорогою`, now]; }
  const s = simulation(), i = s?.marks.findIndex((m) => m.i === LAST) ?? -1, e = i >= 0 ? s!.f.marks[i] : null;
  return [`Нордкап, фініш подорожі${e ? `. Юра може бути тут ${fmtRange(e.early, e.late)}` : ''}`, now];
}

interface Hooks { before(): void; asked(): void; changed(): void; after(): void; strip(f: number | null): void; pads(): PaddingOptions }
let hooks: Hooks | null = null;
/** the map is here: the flight and the plate can work */
export function initGoal(v: LiveMap, make: (go: (l: number, share: number, p: [number, number]) => void, turn: (s: Stage, paused: boolean) => void) => Tour, k: Hooks): void {
  hooks = k; view = v; let told = 0;
  tour = make((l, share, p) => { left = l; at = p; k.strip(share); const t = performance.now(); if (t - told > 240 || share === 1) { told = t; k.changed(); } }, (s, paused) => {
    const was = stage; stage = s; document.documentElement.toggleAttribute('data-tour', s !== 'off'); controls(paused); if (s === 'off' && was !== 'off' && !again) { k.strip(null); k.after(); } k.changed(); if ((was === 'off') !== (s === 'off')) layout(); place(); // the sheet of a phone sinks to its headline and comes back
  });
  bar = h('<div class="tour" role="group" aria-label="Показ дороги до Нордкапу" hidden></div>'); $('map').after(bar);
  plate = h<HTMLButtonElement>(`<button class="goal" type="button" hidden>${GLOBE_SIGN}<b>Нордкап</b><span></span>${icon('play', 13)}</button>`); plate.addEventListener('click', () => void startTour()); $('map').after(plate);
  let last = 0, late = 0; soon = (moving = false): void => { const t = performance.now(); clearTimeout(late); if (t - last > 70) { last = t; place(moving); } else late = window.setTimeout(() => { last = performance.now(); place(moving); }, 80); };
  let seen = 0; v.map.on('move', () => { if (wide.matches) { soon(true); return; } const t = performance.now(); if (t - seen > 240) { seen = t; place(true); } }); v.atRest(() => soon()); addEventListener('resize', () => { soon(); seat(); }); keepClear($('tv'));
  // a hand on the map takes the camera, the flight waits
  const box = v.map.getCanvasContainer(); let down: PointerEvent | null = null;
  box.addEventListener('pointerdown', (e) => { down = e; }); box.addEventListener('pointermove', (e) => { if (down && touring() && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 7) { down = null; tour!.pause(true); } }); addEventListener('pointerup', () => { down = null; }); box.addEventListener('wheel', () => { if (touring()) tour!.pause(true); }, { passive: true });
  onEscape(3, () => touring() && (tour!.stop(), true));
  // the same flight from the panel
  const btn = h<HTMLButtonElement>(`<button type="button" class="plate" id="to-cape">${GLOBE_SIGN}Політ до Нордкапу</button>`), can = (): void => { btn.hidden = numbers().finished; btn.disabled = !canFly(); if (numbers().finished && stage === 'go') tour!.stop(); place(); };
  btn.addEventListener('click', () => { if (touring()) tour!.stop(); else void startTour(); }); $('acts').append(btn); on(['road', 'fix'], can); can();
}
function controls(paused: boolean): void {
  if (!bar) return; bar.hidden = stage === 'off'; if (stage === 'off') { bar.replaceChildren(); return; }
  const b = (ic: string, t: string, f: () => void, go = false): HTMLElement => { const x = h(`<button type="button" class="plate${go ? ' go' : ''}">${icon(ic as never, 20)}${t}</button>`); x.addEventListener('click', f); return x; }, end = stage === 'there', had = bar.contains(document.activeElement);
  bar.replaceChildren(end && !paused ? b('refresh', 'Ще раз', () => void startTour()) : b(paused ? 'play' : 'pause', paused ? 'Далі' : 'Пауза', () => tour!.pause(!paused)), b('follow', 'Назад до Юри', () => tour!.stop(), end));
  if (had) bar.querySelector<HTMLElement>('button')!.focus({ preventScroll: true }); seat();
}
/** The buttons of the flight stand in the free part of the map: beside the stream when it is open. */
function seat(): void { if (!bar || bar.hidden) return; const q = sideBox(); bar.style.right = wide.matches && q ? `${innerWidth - q.left}px` : ''; }

type Box = [number, number, number, number];
/** the bend where the road left the picture last time */
let edge = 0;
/** The free part of the map, the size of the plate and what stands in its way. While the map moves it stays as it was: to measure it anew the browser would have to arrange the whole page once more, in every picture. */
let measured: { p: PaddingOptions; w: number; h: number; big: Box[]; signs: Box[] } | null = null;
function measure(W: number): NonNullable<typeof measured> {
  const boxes = (s: string): Box[] => [...document.querySelectorAll<HTMLElement>(s)].flatMap((e) => { const q = e.getBoundingClientRect(); return q.width && q.right > 0 && q.left < W && getComputedStyle(e).opacity !== '0' ? [[q.left, q.top, q.right, q.bottom] as Box] : []; });
  return { p: hooks!.pads(), w: plate!.offsetWidth || 190, h: plate!.offsetHeight || 40, big: boxes('.seg, #tools, #tv, .chat, .side-tab, .gantry'), signs: boxes('.cp, .cam-pin') };
}
const words = (): void => { const n = Math.round(numbers().rem); put(plate!.querySelector('span'), `${km(n)} км`); plate!.setAttribute('aria-label', `Нордкап: показати дорогу до нього, ще ${n} ${plural(n, 'кілометр', 'кілометри', 'кілометрів')}`); };
/** Puts the plate where the road to Nordkapp leaves the free part of the map. moving: the map is on its way, the last look comes when it stands */
export function place(moving = false): void {
  if (!plate || !view || document.documentElement.hasAttribute('data-near')) return; const r = road(), off = (): void => { plate!.hidden = true; }; if (!r || touring() || replaying() || live.conn === 'hidden' || 'obs' in document.documentElement.dataset) { off(); return; }
  const m = view.map, W = win.w, H = win.h; if (m.getZoom() < 4.7) { off(); return; }
  if (!wide.matches) { // on a phone it has its own place above the sheet and only leaves when the finish itself is in the picture
    const g = m.project([GLOBE[1], GLOBE[0]]); if (g.x > 0 && g.y > 0 && g.x < W && g.y < H - (view.pads.bottom ?? 0)) { off(); return; } if (!moving || plate.hidden) words(); if (plate.style.transform) plate.style.transform = ''; plate.hidden = false; return;
  }
  const { p, w, h: hh, big: walls, signs } = moving && measured ? measured : (measured = measure(W)), box = { l: (p.left ?? 0) + 8, t: (p.top ?? 0) + 8, r: W - (p.right ?? 0) - 8, b: H - (p.bottom ?? 0) - 8 }, inside = (x: number, y: number): boolean => x > box.l && x < box.r && y > box.t && y < box.b;
  const g = m.project([GLOBE[1], GLOBE[0]]); if (inside(g.x, g.y) || (g.x > 0 && g.y > 0 && g.x < W && g.y < H)) { off(); return; } // the finish itself is in the picture
  // from the finish back to him: the first bend that can be seen
  const n = r.length, step = Math.max(1, Math.floor(n / 500)), xy = (i: number): { x: number; y: number } => (i <= 0 ? m.project([pos()[1], pos()[0]]) : m.project([r[i][1], r[i][0]])), seen = (i: number): boolean => { const q = xy(i); return inside(q.x, q.y); };
  let i = moving && edge && edge < n - 1 ? Math.min(n - 1, edge + step * 6) : n - 1; while (i > 0 && !seen(i)) i -= step; edge = i; if (i <= 0) { i = 0; if (!seen(0)) { off(); return; } } let j = Math.min(n - 1, i + step); while (j - i > 1) { const c = (i + j) >> 1; if (seen(c)) i = c; else j = c; }
  const a = xy(i), b = xy(Math.min(n - 1, i + 1)); let u = 0, o = 1; for (let k = 0; k < 12; k++) { const c = (u + o) / 2; if (inside(a.x + (b.x - a.x) * c, a.y + (b.y - a.y) * c)) u = c; else o = c; }
  const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, h0 = m.project([pos()[1], pos()[0]]);
  // panels, plates and he himself are in the way: the plate goes to the nearest free place beside them
  const full: Box[] = [[h0.x - 96, h0.y - 186, h0.x + 96, h0.y + 58], ...walls, ...(moving ? [] : signs)], big = 1 + walls.length; // the signs of the road wander with the map: they count again when it stands
  const hit = (cx: number, cy: number): Box | undefined => full.find((q) => cx + w / 2 > q[0] - 5 && cx - w / 2 < q[2] + 5 && cy + hh / 2 > q[1] - 5 && cy - hh / 2 < q[3] + 5), fits = (cx: number, cy: number): boolean => cx >= box.l + w / 2 - 1 && cx <= box.r - w / 2 + 1 && cy >= box.t + hh / 2 - 1 && cy <= box.b - hh / 2 + 1 && !hit(cx, cy);
  let X = Math.max(box.l + w / 2, Math.min(box.r - w / 2, x)), Y = Math.max(box.t + hh / 2, Math.min(box.b - hh / 2, y)); const q = hit(X, Y);
  if (q) { const ways: [number, number][] = []; for (const [l, t, rr, bb] of full) ways.push([X, bb + 8 + hh / 2], [X, t - 8 - hh / 2], [l - 8 - w / 2, Y], [rr + 8 + w / 2, Y]); for (const [l, , rr] of full.slice(0, big)) for (const [, t, , bb] of full.slice(0, big)) for (const a of [l - 8 - w / 2, rr + 8 + w / 2]) ways.push([a, bb + 8 + hh / 2], [a, t - 8 - hh / 2]); const free = ways.filter(([a, b]) => fits(a, b)).sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y))[0]; if (!free) { off(); return; } [X, Y] = free; }
  words(); plate.hidden = false; plate.style.transform = `translate(${Math.round(X - w / 2)}px, ${Math.round(Y - hh / 2)}px)`;
}
