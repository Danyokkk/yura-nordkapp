export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
/** One element from HTML text. Only our own strings go in; anything from outside is set with textContent or esc(). */
export function h<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}
export const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Changes text only when it differs, so screen readers and layout stay quiet. */
export const put = (el: Element | null | undefined, s: string): void => { if (el && el.textContent !== s) el.textContent = s; };
export const wide = matchMedia('(min-width: 900px)');
export const hover = matchMedia('(hover: hover) and (pointer: fine)');
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

let toastEl: HTMLElement | null = null, toastT = 0;
export function toast(msg: string): void {
  toastEl?.remove(); clearTimeout(toastT);
  toastEl = h(`<div class="toast" role="status"></div>`);
  toastEl.textContent = msg;
  document.body.append(toastEl);
  const el = toastEl;
  toastT = window.setTimeout(() => { el.dataset.out = ''; setTimeout(() => el.remove(), 250); }, 3600);
}
