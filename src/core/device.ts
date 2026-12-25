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
/** resolves when the browser has a free moment, at the latest after ms */
export const spare = (ms = 1200): Promise<void> => new Promise((r) => { if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: ms }); else setTimeout(r, 200); });
export const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(r, ms, null))]);
