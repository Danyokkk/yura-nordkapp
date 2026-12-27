// Open pages move to a new version by themselves, as the original did, but only when nobody is touching them.
import { replaying } from './strip.ts';

let touched = Date.now(), newer = '';
/** only one reload per version: a cache somewhere on the way may still give out the old page */
const tried = (v?: string): string | null => { try { if (v) sessionStorage.setItem('yuraFor', v); return sessionStorage.getItem('yuraFor'); } catch { return newer; } };
for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, () => { touched = Date.now(); }, { passive: true, capture: true });
addEventListener('blur', () => { touched = Date.now(); }); // a click into the stream

async function look(): Promise<void> { try { const r = await fetch('/version.json', { cache: 'no-store' }), v = r.ok ? '' + (await r.json()).build : ''; if (v && v !== __BUILD__) newer = v; } catch { /* offline */ } }
/** A part of the page did not come. When a new version went online in between, the parts of this one are gone for good: only the new page helps, and it opens where he was, «Поруч» stands in the address. */
addEventListener('vite:preloadError', () => void look().then(() => { if (newer && tried() !== newer) { tried(newer); location.reload(); } }));
function go(): void { if (newer && tried() !== newer && !replaying() && !document.querySelector('dialog[open]') && (document.hidden || Date.now() - touched > 90e3)) { tried(newer); location.reload(); } }
const EVERY = 10 * 60e3;
let asked = Date.now();
async function ask(): Promise<void> {
  if (document.hidden) return; // forgotten tabs ask nothing; they find out when somebody comes back
  if (Date.now() - asked > EVERY) {
    asked = Date.now(); await look();
  }
  go();
}
export function watchVersion(): void {
  if (import.meta.env.DEV) return;
  setInterval(() => void ask(), 60e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden) go(); else void ask(); });
  if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});
}
