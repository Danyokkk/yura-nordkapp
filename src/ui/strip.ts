// The road at the bottom of the screen: Kyiv to Nordkapp, where he is on it, and the replay of the recorded trip.
import { CP_COUNT, LAST, R, cpIdx } from '../core/route.ts';
import { nearest } from '../core/roads.ts';
import { trackAt, trackCum, type At, type TrackPt } from '../core/track.ts';
import { PLAY_MS } from '../core/config.ts';
import { fmtDateLong, fmtTime, km } from '../core/format.ts';
import { live, numbers, setFollow, trip } from '../live.ts';
import { $, calm, h, onEscape, put } from './dom.ts';
import { icon } from './icons.ts';

/** share of the way (0..1) of every stop, by road when roads are known */
let shareKey = '', shares: number[] = [];
export function stopShares(): number[] {
  const p = live.planner, n = numbers(), T = n.done + n.rem;
  const key = `${!!p.road}|${cpIdx(live.st.done)}|${Math.round(T / 20)}`;
  if (key === shareKey) return shares;
  shareKey = key;
  const road = p.doneRoad && p.roadRem != null ? p.doneRoad.filter((v) => !v[3]) : null, cum = road && trackCum(road); // measured like the way he has done
  let prev = 0;
  shares = R.map((r, i) => {
    let s: number;
    if (!i) s = 0;
    else if (i === LAST) s = 1;
    else if (cum && p.cpFin[i] != null) s = 1 - p.cpFin[i]! / T;
    else if (cum) { const c = nearest(road!, ...r.via); s = c.i > 0 ? (cum[c.i - 1] + c.t * (cum[c.i] - cum[c.i - 1])) / T : prev; }
    else s = R.slice(0, i + 1).reduce((a, x) => a + x.km, 0) / T;
    return (prev = Math.max(prev, Math.min(1, s)));
  });
  return shares;
}

export interface ReplayHooks { start(trk: TrackPt[], cum: number[]): void; frame(at: At, f: number, playing: boolean): void; stop(): void }
let hooks: ReplayHooks | null = null;
const rep = { on: false, playing: false, f: 0, trk: [] as TrackPt[], cum: [] as number[], raf: 0, was: 0, follow: true };
export const replaying = (): boolean => rep.on;

const box = $('strip');
const road = h('<div class="strip-road" aria-hidden="true"></div>');
const play = h<HTMLButtonElement>(`<button class="strip-btn" type="button"></button>`);
const inner = h(`<div class="strip-in" tabindex="0" role="slider" aria-label="Повтор подорожі" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="lane"><i class="n"></i><i class="d"></i><i class="g"></i></div><div class="me"></div></div>`);
const read = h('<div class="read" hidden><b></b><span></span></div>');
const shut = h<HTMLButtonElement>(`<button class="strip-btn strip-x" type="button" aria-label="Закрити повтор" hidden>${icon('close', 20)}</button>`);
const me = inner.querySelector<HTMLElement>('.me')!, [ln, ld, lg] = ['.n', '.d', '.g'].map((s) => inner.querySelector<HTMLElement>(s)!);
const pins: HTMLElement[] = [];
/** The steel globe that stands at the end of the road, on the cliff of Nordkapp. */
const GLOBE = '<div class="cape" aria-hidden="true"><svg viewBox="0 0 44 58" fill="none" stroke="currentColor" stroke-width="2"><circle cx="22" cy="21" r="18"/><ellipse cx="22" cy="21" rx="7" ry="18"/><ellipse cx="22" cy="21" rx="14" ry="18"/><path d="M4 21h36M7 11.500h30M7 30.500h30"/><path d="M15 38l-4 19h22l-4-19" fill="currentColor"/></svg></div>';

export function initStrip(hk: ReplayHooks): void {
  hooks = hk;
  R.forEach((r, i) => {
    if (i && !r.cp) return;
    const el = h(`<div class="stop"><span>${r.name}</span></div>`);
    el.dataset.i = '' + i;
    if (!i) el.dataset.edge = 'l';
    if (i === LAST) el.dataset.edge = 'r';
    pins.push(el); inner.append(el);
  });
  inner.append(read);
  box.append(road, h(GLOBE), inner, play, shut);
  play.addEventListener('click', () => { if (!rep.on) startReplay(); else setPlaying(!rep.playing); });
  shut.addEventListener('click', stopReplay);
  const toF = (e: PointerEvent) => { const b = inner.getBoundingClientRect(), n = numbers(); return Math.max(0, Math.min(1, (e.clientX - b.left) / b.width / ((n.share || 100) / 100))); };
  let drag = false;
  inner.addEventListener('pointerdown', (e) => {
    if (!live.trk.length) return;
    drag = true; inner.setPointerCapture(e.pointerId);
    if (!rep.on) startReplay(false);
    setPlaying(false); seek(toF(e));
  });
  inner.addEventListener('pointermove', (e) => { if (drag) seek(toF(e)); });
  const end = () => { drag = false; };
  inner.addEventListener('pointerup', end); inner.addEventListener('pointercancel', end);
  inner.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' ? 0.01 : e.key === 'ArrowLeft' ? -0.01 : 0;
    if (d) { e.preventDefault(); if (!rep.on) startReplay(false); setPlaying(false); seek(Math.max(0, Math.min(1, rep.f + d))); }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); play.click(); }
  });
  onEscape(4, () => rep.on && (stopReplay(), true));
  label();
  updateStrip();
}
const label = () => {
  play.innerHTML = icon(rep.playing ? 'pause' : 'play', 20);
  play.setAttribute('aria-label', rep.on ? (rep.playing ? 'Пауза' : 'Далі') : 'Відтворити запис подорожі'); play.title = play.getAttribute('aria-label')!;
};

/** In the preview of the road ahead his face goes on from where he is to the end; f: share of that way, null when it is over */
export function goOn(f: number | null): void { fore = f; const at = numbers().share / 100, x = at + (1 - at) * (f ?? 0); me.style.left = x * 100 + '%'; room(x); }
let fore: number | null = null;
/** where the names stand, pixels along the road; up: this one has no room on the lower floor */
let names: { el: HTMLElement; c: number; l: number; r: number; up: boolean }[] = [], wide = 0;
/** The name of the stop where his face is goes one floor up, and the little post under it is not drawn across his face. x: share of the road */
function room(x: number): void { const q = x * wide; for (const n of names) { n.el.toggleAttribute('data-up', n.up || (q > n.l - 32 && q < n.r + 32)); n.el.toggleAttribute('data-me', Math.abs(q - n.c) < 32); } }
export function updateStrip(): void {
  const n = numbers(), sh = stopShares(), at = n.share / 100, nx = n.cp ? sh[n.cp.i] : 1;
  pins.forEach((el) => {
    const i = +el.dataset.i!;
    el.style.left = sh[i] * 100 + '%';
    el.dataset.state = i === 0 || (n.cp ? i < n.cp.i : n.ready) ? 'done' : n.cp?.i === i ? 'next' : 'ahead';
  });
  // names that would touch go one floor up
  wide = inner.clientWidth; names = [];
  let edge = -99, up = false;
  if (wide) for (const el of pins) {
    const w = (el.firstElementChild as HTMLElement).offsetWidth, c = sh[+el.dataset.i!] * wide, l = el.dataset.edge === 'l' ? c : el.dataset.edge === 'r' ? c - w : c - w / 2;
    up = !up && l < edge + 12; names.push({ el, c, l, r: l + w, up });
    if (!up) edge = l + w;
  }
  ld.style.width = at * 100 + '%'; ln.style.left = at * 100 + '%'; ln.style.width = Math.max(0, nx - at) * 100 + '%';
  lg.style.width = rep.on ? rep.f * at * 100 + '%' : '0';
  const x = rep.on ? rep.f * at : at + (1 - at) * (fore ?? 0); me.style.left = x * 100 + '%'; room(x);
  play.disabled = live.trk.length < 2;
  inner.setAttribute('aria-valuenow', '' + Math.round(n.share));
  inner.setAttribute('aria-valuetext', `Пройдено ${km(n.done)} км, ${Math.round(n.share)} %. Чекпоінтів ${n.cp ? n.cp.num - 1 : CP_COUNT} з ${CP_COUNT}`);
}

function setPlaying(v: boolean): void {
  if (rep.playing === v) return;
  rep.playing = v; rep.was = performance.now(); label();
  cancelAnimationFrame(rep.raf);
  if (v) { if (rep.f >= 1) rep.f = 0; rep.raf = requestAnimationFrame(tick); } else seek(rep.f);
}
function tick(t: number): void {
  const dt = Math.max(0, Math.min(100, t - rep.was)); rep.was = t;
  rep.f = Math.min(1, rep.f + dt / PLAY_MS);
  seek(rep.f);
  if (rep.f >= 1) setPlaying(false); else rep.raf = requestAnimationFrame(tick);
}
export function startReplay(run = true): void {
  if (live.trk.length < 2) return;
  rep.on = true; rep.trk = trip().slice(); rep.cum = trackCum(rep.trk); rep.f = 0; rep.follow = live.st.follow;
  setFollow(false);
  box.dataset.replay = ''; me.dataset.replay = ''; shut.hidden = false; read.hidden = false;
  hooks!.start(rep.trk, rep.cum);
  seek(0);
  if (run) setPlaying(!calm.matches);
  label();
}
export function stopReplay(): void {
  if (!rep.on) return;
  setPlaying(false); rep.on = false;
  delete box.dataset.replay; delete me.dataset.replay; shut.hidden = true; read.hidden = true;
  hooks!.stop(); if (rep.follow) setFollow(true);
  label(); updateStrip();
}
function seek(f: number): void {
  rep.f = f;
  const a = trackAt(rep.trk, rep.cum, f), share = numbers().share / 100;
  lg.style.width = f * share * 100 + '%'; me.style.left = f * share * 100 + '%'; room(f * share);
  read.style.left = `clamp(90px, ${f * share * 100}%, calc(100% - 90px))`;
  const when = a.t == null ? 'без запису GPS' : `${fmtDateLong(a.t * 1e3)}, ${fmtTime(a.t * 1e3)}`;
  put(read.firstElementChild!, `${km(f * rep.cum[rep.cum.length - 1])} км`); put(read.lastElementChild!, when);
  hooks!.frame(a, f, rep.playing);
}
