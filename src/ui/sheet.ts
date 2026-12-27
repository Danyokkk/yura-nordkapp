// The panel: a drawer on a computer, a bottom sheet that follows the finger on a phone.
import { $, h, onEscape, wide } from './dom.ts';
import { icon } from './icons.ts';

const panel = $('panel'), scroll = $('scroll'), more = $('more');
let open = false, onOpen: (v: boolean) => void = () => {}, onSize: (px: number) => void = () => {};
export const isOpen = (): boolean => open;

const side = matchMedia('(orientation: landscape) and (max-height: 480px)');
/** height of the sheet that stays visible when it is closed; while the flight shows the road only the headline does, the map needs the room */
export function peek(): number {
  const b = $('board'), head = $('gantry').offsetTop;
  return head + ('tour' in document.documentElement.dataset && !side.matches ? 0 : b.offsetTop + b.offsetHeight + 14) + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sab')) || 0);
}
const range = () => Math.max(0, panel.offsetHeight - peek());
export function layout(): void {
  if (wide.matches) { panel.style.removeProperty('--y'); return; }
  panel.style.setProperty('--y', (open ? 0 : range()) + 'px');
  onSize(peek());
}
export function setOpen(v: boolean): void {
  if (v === open) { layout(); return; }
  open = v;
  if (v) { more.hidden = false; onOpen(true); }
  panel.toggleAttribute('data-open', v);
  $('grab').setAttribute('aria-label', v ? 'Згорнути панель' : 'Розгорнути панель');
  if (!v) {
    scroll.scrollTo({ top: 0, behavior: wide.matches ? 'auto' : 'smooth' });
    if (wide.matches) more.hidden = true; else setTimeout(() => { if (!open) more.hidden = true; }, 420);
    onOpen(false);
  }
  document.querySelectorAll('[data-more]').forEach((b) => { b.innerHTML = icon(v ? 'close' : 'chart', 20) + (v ? 'Згорнути' : 'Усі цифри'); b.setAttribute('aria-expanded', '' + v); });
  layout();
}

export function initSheet(open_: (v: boolean) => void, size: (px: number) => void): void {
  onOpen = open_; onSize = size;
  const b = h<HTMLButtonElement>(`<button class="plate" type="button" data-more aria-expanded="false" aria-controls="more">${icon('chart', 20)}Усі цифри</button>`);
  b.addEventListener('click', () => setOpen(!open));
  $('acts').append(b);
  onEscape(2, () => open && (setOpen(false), true));

  // finger
  let id = -1, y0 = 0, base = 0, moved = false, last = 0, lastT = 0, v = 0;
  panel.addEventListener('pointerdown', (e) => {
    if (wide.matches || e.button) return;
    const inBody = (e.target as HTMLElement).closest('.gantry, .more');
    if (open && inBody) return; // the body scrolls by itself
    id = e.pointerId; y0 = last = e.clientY; lastT = e.timeStamp; base = open ? 0 : range(); moved = false; v = 0;
  });
  panel.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const d = e.clientY - y0;
    if (!moved) { if (Math.abs(d) < 7) return; moved = true; panel.setPointerCapture(id); panel.dataset.drag = ''; if (!open) { more.hidden = false; onOpen(true); } }
    const dt = e.timeStamp - lastT;
    if (dt > 0) v = 0.7 * ((e.clientY - last) / dt) + 0.3 * v;
    last = e.clientY; lastT = e.timeStamp;
    const r = range(); let y = base + d;
    if (y < 0) y = -Math.sqrt(-y) * 2; else if (y > r) y = r + Math.sqrt(y - r) * 2.4; // resists past the ends
    panel.style.setProperty('--y', y + 'px');
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (!moved) return;
    delete panel.dataset.drag;
    const y = parseFloat(panel.style.getPropertyValue('--y')) || 0, up = Math.abs(v) > 0.35 ? v < 0 : y < range() * (open ? 0.25 : 0.75);
    if (up === open) { layout(); if (!open) setTimeout(() => { if (!open) more.hidden = true; }, 420); } else setOpen(up);
  };
  panel.addEventListener('pointerup', end); panel.addEventListener('pointercancel', end);
  $('grab').addEventListener('click', () => { if (!moved) setOpen(!open); moved = false; });
  wide.addEventListener('change', () => { setOpen(false); layout(); });
  new ResizeObserver(() => { if (!('drag' in panel.dataset)) layout(); }).observe($('gantry'));
  new ResizeObserver(() => { if (!('drag' in panel.dataset)) layout(); }).observe($('say'));
  layout();
}
