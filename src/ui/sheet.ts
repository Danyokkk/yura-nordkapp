// The panel: a drawer on a computer, a bottom sheet that follows the finger on a phone.
import { $, h, onEscape, side, wide } from './dom.ts';
import { icon } from './icons.ts';

const panel = $('panel'), scroll = $('scroll'), more = $('more');
let open = false, onOpen: (v: boolean) => void = () => {}, onSize: (px: number) => void = () => {};
export const isOpen = (): boolean => open;

/** height of the sheet that stays visible when it is closed; while the flight shows the road only the headline does, the map needs the room */
export function peek(): number {
  const b = $('board'), head = $('gantry').offsetTop;
  return head + ('tour' in document.documentElement.dataset && !side.matches ? 0 : b.offsetTop + b.offsetHeight + 14) + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0);
}
const range = () => Math.max(0, panel.offsetHeight - peek());
/** Where the sheet stands, px below its open place. It goes straight to the transform: through a variable the browser would look at the styles of everything inside in every picture. */
let at = 0; const move = (y: number): void => { at = y; panel.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`; };
export function layout(): void {
  if (wide.matches) { panel.style.transform = ''; return; }
  move(open ? 0 : range()); onSize(peek());
}
/** On a phone the numbers lie ready below the edge of the screen, out of reach until the sheet comes up; the browser does not draw what cannot be seen. */
let rest = 0; const within = (v: boolean): void => { clearTimeout(rest); if (more.inert === !v) return; if (wide.matches) more.inert = !v; else rest = window.setTimeout(() => { more.inert = !v; }, 460); }; // everything inside gets new styles by it: when the sheet has come to rest
export function setOpen(v: boolean): void {
  if (v === open) { layout(); return; }
  open = v;
  if (v) { more.hidden = false; within(true); onOpen(true); }
  panel.toggleAttribute('data-open', v);
  $('grab').setAttribute('aria-label', v ? 'Згорнути панель' : 'Розгорнути панель');
  if (!v) {
    scroll.scrollTo({ top: 0, behavior: wide.matches ? 'auto' : 'smooth' });
    if (wide.matches) more.hidden = true; else within(false);
    onOpen(false);
  }
  document.querySelectorAll('[data-more]').forEach((b) => { b.innerHTML = icon(v ? 'close' : 'chart', 20) + (v ? 'Згорнути' : 'Усі цифри'); b.setAttribute('aria-expanded', '' + v); });
  layout();
}
/** The numbers are written before anybody asks for them: the first pull is as smooth as the next. */
export function laidOut(): void { if (wide.matches || !more.hidden) return; more.inert = !open; more.hidden = false; }

export function initSheet(open_: (v: boolean) => void, size: (px: number) => void): void {
  onOpen = open_; onSize = size;
  const b = h<HTMLButtonElement>(`<button class="plate" type="button" data-more aria-expanded="false" aria-controls="more">${icon('chart', 20)}Усі цифри</button>`);
  b.addEventListener('click', () => setOpen(!open));
  $('acts').append(b);
  onEscape(2, () => open && (setOpen(false), true));

  // finger: the sheet is measured when it touches down and then only moved
  let id = -1, y0 = 0, base = 0, moved = false, last = 0, lastT = 0, v = 0, r = 0;
  const down = (n: number, y: number, t: number): void => { id = n; y0 = last = y; lastT = t; r = range(); moved = false; v = 0; };
  const go = (y1: number, t: number): boolean => {
    const d = y1 - y0;
    if (!moved) { if (Math.abs(d) < 7) return false; moved = true; y0 = y1 - Math.sign(d); base = new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42; panel.dataset.drag = ''; // caught on its way it stays under the finger
      if (!open) { more.hidden = false; onOpen(true); } }
    const dt = t - lastT; if (dt > 0) v = 0.7 * ((y1 - last) / dt) + 0.3 * v; last = y1; lastT = t;
    let y = base + y1 - y0; if (y < 0) y = -Math.sqrt(-y) * 2; else if (y > r) y = r + Math.sqrt(y - r) * 2.4; // resists past the ends
    move(y); return true;
  };
  const end = (t: number): void => {
    id = -1; if (!moved) return; if (t - lastT > 90) v = 0; // the finger rested before it left
    const up = Math.abs(v) > 0.35 ? v < 0 : at < r * (open ? 0.25 : 0.75), far = Math.abs(at - (up ? 0 : r));
    panel.style.transitionDuration = `${Math.max(0.2, Math.min(0.42, (2.25 * far) / Math.max(0.01, Math.abs(v)) / 1e3)).toFixed(3)}s`; // it goes on as fast as the finger was: the curve starts 2.25 times as steep as it is on average
    delete panel.dataset.drag; if (up !== open) setOpen(up); else { layout(); if (!open) onOpen(false); }
  };
  panel.addEventListener('transitionend', (e) => { if (e.target === panel) panel.style.transitionDuration = ''; });
  panel.addEventListener('pointerdown', (e) => {
    if (wide.matches || e.button) return;
    if (open && (e.target as HTMLElement).closest('.gantry, .more')) { moved = false; return; } // the body scrolls by itself
    down(e.pointerId, e.clientY, e.timeStamp);
  });
  panel.addEventListener('pointermove', (e) => { if (e.pointerId === id) { const was = moved; if (go(e.clientY, e.timeStamp) && !was) panel.setPointerCapture(id); } });
  const lift = (e: PointerEvent): void => { if (e.pointerId === id) end(e.timeStamp); };
  panel.addEventListener('pointerup', lift); panel.addEventListener('pointercancel', lift);
  // open and at its top the page inside cannot go up any more: pulled down there, the whole sheet comes along
  let first: Touch | null = null, pull = false; const own = (e: TouchEvent): Touch | undefined => [...e.changedTouches].find((t) => t.identifier === first?.identifier);
  scroll.addEventListener('touchstart', (e) => { if (pull) return; const t = e.changedTouches[0]; first = !wide.matches && open && id < 0 && e.touches.length === 1 && scroll.scrollTop <= 0 ? t : null; }, { passive: true });
  scroll.addEventListener('touchmove', (e) => {
    const t = own(e); if (!t) return;
    if (!pull) { const dy = t.clientY - first!.clientY, dx = Math.abs(t.clientX - first!.clientX); if (dy < 4 && dx < 4 && dy > -4) return; if (dy < 4 || dx > dy || !e.cancelable) { first = null; return; } pull = true; down(-2, first!.clientY, e.timeStamp); }
    e.preventDefault(); go(t.clientY, e.timeStamp);
  }, { passive: false });
  const let_ = (e: TouchEvent): void => { if (!own(e)) return; first = null; if (pull) { pull = false; end(e.timeStamp); } }; scroll.addEventListener('touchend', let_); scroll.addEventListener('touchcancel', let_);

  $('grab').addEventListener('click', (e) => { if (!moved || !e.detail) setOpen(!open); moved = false; }); // detail 0: a key
  // a tap anywhere on the closed sheet opens it, a tap on the map above the open one closes it
  panel.addEventListener('click', (e) => { if (wide.matches || open || moved || (e.target as HTMLElement).closest('button, a')) return; setOpen(true); });
  document.addEventListener('pointerdown', (e) => { if (open && !wide.matches && (e.target as HTMLElement).closest('#map, #world')) setOpen(false); }, true);
  wide.addEventListener('change', () => { within(true); setOpen(false); more.hidden = true; layout(); });
  new ResizeObserver(() => { if (!('drag' in panel.dataset)) layout(); }).observe($('gantry'));
  new ResizeObserver(() => { if (!('drag' in panel.dataset)) layout(); }).observe($('say'));
  layout();
}
