// The stars behind the planet. They stand where they really are, so turning the globe turns the sky.
import { gmst, stars } from '../core/stars.ts';
import { lite } from '../core/device.ts';
import { $, win } from './dom.ts';

const cv = $<HTMLCanvasElement>('space'), g = cv.getContext('2d')!;
/** direction, size and colour of a star, all of one colour one after another: it is changed as seldom as possible */
interface Dot { x: number; y: number; z: number; R: number; ink: string }
let list: Dot[] = [], key = '', W = 0, H = 0, drawn = 0, late = 0;
const D = Math.PI / 180, tint = (c: number) => (c < 0.35 ? '205,222,255' : c < 1 ? '255,248,236' : '255,222,190');

export function drawSpace(lng: number, lat: number, bearing: number, t = Date.now()): void {
  const k = `${lng.toFixed(1)},${lat.toFixed(1)},${bearing.toFixed(1)},${win.w}x${win.h}`;
  if (k === key) return;
  if (lite) { const now = performance.now(); clearTimeout(late); if (now - drawn < 60) { late = window.setTimeout(() => drawSpace(lng, lat, bearing, t), 70); return; } drawn = now; } // a phone turns the planet, the sky follows in small steps
  key = k;
  if (!list.length) list = stars(win.w < 900 ? 900 : 2000).map((s) => { const q = Math.max(0, 6.4 - s.m); return { x: s.x, y: s.y, z: s.z, R: 0.5 + q * 0.24, ink: `rgba(${tint(s.c)},${Math.min(1, 0.34 + q * 0.2).toFixed(1)})` }; }).sort((a, b) => (a.ink < b.ink ? -1 : a.ink > b.ink ? 1 : 0));
  const dpr = Math.min(2, devicePixelRatio);
  if (W !== win.w || H !== win.h) { W = win.w; H = win.h; cv.width = W * dpr; cv.height = H * dpr; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  // camera above lng, lat looks down at the planet, so behind it lies the opposite side of the sky
  const a = (lng + gmst(t)) * D, b = lat * D, sb = Math.sin(b), cb = Math.cos(b), sa = Math.sin(a), ca = Math.cos(a);
  const e = [-sa, ca, 0], n = [-sb * ca, -sb * sa, cb], f = [-cb * ca, -cb * sa, -sb], r = bearing * D, cr = Math.cos(r), sr = Math.sin(r), F = Math.max(W, H) * 0.85;
  let ink = ''; for (const s of list) {
    const z = s.x * f[0] + s.y * f[1] + s.z * f[2];
    if (z < 0.25) continue;
    const x0 = s.x * e[0] + s.y * e[1], y0 = s.x * n[0] + s.y * n[1] + s.z * n[2];
    const x = W / 2 + ((x0 * cr - y0 * sr) / z) * F, y = H / 2 - ((x0 * sr + y0 * cr) / z) * F;
    if (x < -3 || y < -3 || x > W + 3 || y > H + 3) continue;
    if (s.ink !== ink) g.fillStyle = ink = s.ink;
    if (s.R < 0.9) g.fillRect(x, y, s.R * 1.6, s.R * 1.6);
    else { g.beginPath(); g.arc(x, y, s.R, 0, 7); g.fill(); }
  }
}
