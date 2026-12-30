// What this device can do. Phones and weak computers get the short way in: no flight from space, no 3D ground at first, lighter models.
// The head of the page decides it before the first picture; a weak graphics chip in a computer is only found here.
// ?lite and ?full in the address choose by hand.
const root = document.documentElement;

/** the name of the graphics chip, or '' when the browser does not tell */
function chip(): string {
  try {
    const g = document.createElement('canvas').getContext('webgl2'); if (!g) return '';
    const x = g.getExtension('WEBGL_debug_renderer_info'), name = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) ?? '');
    g.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}
/** Graphics built into the processor and the smallest cards of the last fifteen years */
const WEAK = [
  /intel.*\b(u?hd|gma)\b/i, /iris(?!.*\bxe\b)/i, /mali|adreno|powervr|videocore/i,
  /radeon(\(tm\)| \(tm\))?( rx)? (graphics|vega (?!56|64)\d\d?\b|(hd|r[2-7])\b|(4[56]0|5[56]0)\b)/i, /geforce (gt \d|mx ?\d|\d{3}m?x?\b|gtx [4-7]\d\dm?\b)/i,
];
export const weakChip = (name: string): boolean => WEAK.some((r) => r.test(name));

const forced = /[?&]full\b/.test(location.search), fast = !root.hasAttribute('data-lite'), name = fast ? chip() : '';
/** no graphics chip at work at all: his figure on the map stays a picture */
export const bare = /swiftshader|llvmpipe|software|basic render/i.test(name);
export const lite = !forced && (!fast || bare || weakChip(name));
if (lite && fast) { root.dataset.lite = ''; delete root.dataset.intro; }

const nav = navigator as { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } }, line = nav.connection;
/** little memory or few cores: here even a video beside the map is too much to start by itself */
export const small = lite && (bare || (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4);
/** the visitor asked the browser to save data */
export const saver = line?.saveData === true;
/** few data or a slow line */
export const thrifty = (): boolean => saver || /2g|3g/.test(line?.effectiveType ?? '');
/** Measured on the files of the page itself: a line below about three megabits. The map goes first there and nothing heavy comes beside it. */
export function crawls(): boolean {
  if (thrifty()) return true; let b = 0, busy = 0, to = 0; // busy: ms in which something came, without the pauses
  for (const e of (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => e.transferSize > 2e4 && e.name.startsWith(location.origin)).sort((p, q) => p.responseStart - q.responseStart)) { b += e.transferSize; busy += Math.max(0, e.responseEnd - Math.max(to, e.responseStart)); to = Math.max(to, e.responseEnd); }
  return b > 1e5 && (b * 8) / busy < 3000;
}
/** Resolves when the browser has a free moment, at the latest after ms. Safari does not tell: there the page has time when four short timers in a row came as they should. */
export const spare = (ms = 1200): Promise<void> => new Promise((r) => {
  if ('requestIdleCallback' in window) { requestIdleCallback(() => r(), { timeout: ms }); return; }
  const end = performance.now() + ms; let calm = 0, was = performance.now();
  const look = (): void => { const t = performance.now(); calm = t - was < 32 ? calm + 1 : 0; was = t; if (calm > 3 || t > end) r(); else setTimeout(look, 16); }; setTimeout(look, 16);
});
/** the 3D scene covers the map, or is just coming up: it has the whole device then */
export const under = (): boolean => document.documentElement.hasAttribute('data-near');
export const uncovered = async (): Promise<void> => { while (under()) await new Promise((r) => setTimeout(r, 300)); };
/** the next task of the page; a timer would take a second in a tab nobody looks at */
export const task = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** Tells whether somebody is moving the map right now. */
let moves = (): boolean => false; export const watchMoves = (f: () => boolean): void => { moves = f; };
let patience = 3500, still: Promise<void> | null = null;
/** He is there, and what still comes nobody misses yet: it can wait longer. */
export const patient = (): void => { patience = 1e4; };
/** A heavy step waits for the moment when nobody moves the map, and then takes a task of its own: under a finger every stop is felt, between two drags nobody notices it.
 *  All steps together wait only so many ms, so that everything comes also to somebody who never lets go. */
export const untouched = async (): Promise<void> => { if (held()) await (still ??= letGo()); await task(); };
/** somebody moves the map right now, and there is still time to wait for them */
export const held = (): boolean => patience > 0 && !under() && moves();
async function letGo(): Promise<void> { let t = performance.now(); do { await new Promise((r) => setTimeout(r, 40)); const n = performance.now(); patience -= n - t; t = n; } while (held()); still = null; }
export const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(r, ms, null))]);
