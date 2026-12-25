// The stars behind the planet. They stand where they really are, so turning the globe turns the sky.
import { gmst, stars, type Star } from '../core/stars.ts';
import { $ } from './dom.ts';

const cv = $<HTMLCanvasElement>('space'), g = cv.getContext('2d')!;
let list: Star[] = [], key = '', W = 0, H = 0;
const D = Math.PI / 180, tint = (c: number) => (c < 0.35 ? '205,222,255' : c < 1 ? '255,248,236' : '255,222,190');

export function drawSpace(lng: number, lat: number, bearing: number, t = Date.now()): void {
  const k = `${lng.toFixed(1)},${lat.toFixed(1)},${bearing.toFixed(1)},${innerWidth}x${innerHeight}`;
  if (k === key) return;
  key = k;
  if (!list.length) list = stars(innerWidth < 900 ? 900 : 2000);
  const dpr = Math.min(2, devicePixelRatio);
  if (W !== innerWidth || H !== innerHeight) { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  // camera above lng, lat looks down at the planet, so behind it lies the opposite side of the sky
  const a = (lng + gmst(t)) * D, b = lat * D, sb = Math.sin(b), cb = Math.cos(b), sa = Math.sin(a), ca = Math.cos(a);
  const e = [-sa, ca, 0], n = [-sb * ca, -sb * sa, cb], f = [-cb * ca, -cb * sa, -sb], r = bearing * D, cr = Math.cos(r), sr = Math.sin(r), F = Math.max(W, H) * 0.85;
  for (const s of list) {
    const z = s.x * f[0] + s.y * f[1] + s.z * f[2];
    if (z < 0.25) continue;
    const x0 = s.x * e[0] + s.y * e[1], y0 = s.x * n[0] + s.y * n[1] + s.z * n[2];
    const x = W / 2 + ((x0 * cr - y0 * sr) / z) * F, y = H / 2 - ((x0 * sr + y0 * cr) / z) * F;
    if (x < -3 || y < -3 || x > W + 3 || y > H + 3) continue;
    const q = Math.max(0, 6.4 - s.m), R = 0.5 + q * 0.24;
    g.fillStyle = `rgba(${tint(s.c)},${Math.min(1, 0.34 + q * 0.2).toFixed(2)})`;
    if (R < 0.9) g.fillRect(x, y, R * 1.6, R * 1.6);
    else { g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); }
  }
}
