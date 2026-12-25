// The moment he arrives: paper snow in the colours of the flag and of his jacket falls over the page. Once per visitor, never with reduced motion.
import { calm } from './dom.ts';
import { nearComing } from './near.ts';

const KEY = 'yuraParty', PAPER = ['#0057b8', '#ffd700', '#f2570f', '#ffffff'];
interface Bit { x: number; y: number; vx: number; vy: number; w: number; h: number; a: number; va: number; f: number; vf: number; c: string }

let on = false;
export function party(again = false): void {
  if (on || calm.matches || document.hidden) return;
  if (nearComing()) { setTimeout(() => party(again), 500); return; } // not over a scene that is still loading
  try { if (!again && localStorage.getItem(KEY)) return; localStorage.setItem(KEY, '1'); } catch { /* private mode: it may come twice */ }
  on = true;
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, d = Math.min(2, devicePixelRatio), W = innerWidth, H = innerHeight;
  cv.className = 'party'; cv.setAttribute('aria-hidden', 'true'); cv.width = W * d; cv.height = H * d; g.scale(d, d); document.body.append(cv);
  const n = Math.round(Math.min(220, 70 + W / 9)), r = Math.random;
  // two bursts from the lower corners, as from hand-held poppers
  const bits: Bit[] = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0, k = 0.55 + r() * 0.6, up = Math.sqrt(2 * 620 * H * 0.86) * k;
    return { x: left ? -10 : W + 10, y: H * (0.78 + r() * 0.12), vx: (left ? 1 : -1) * W * (0.14 + r() * 0.5), vy: -up, w: 6 + r() * 6, h: 9 + r() * 8, a: r() * 6.3, va: (r() - 0.5) * 9, f: r() * 6.3, vf: 5 + r() * 8, c: PAPER[i % PAPER.length] };
  });
  let was = performance.now(), age = 0;
  const frame = (t: number): void => {
    const dt = Math.max(0, Math.min(0.04, (t - was) / 1000)); was = t; age += dt; g.clearRect(0, 0, W, H); let alive = 0;
    for (const b of bits) {
      b.vy += 620 * dt; b.vy = Math.min(b.vy, 150 + b.w * 9); b.vx *= 1 - 1.15 * dt; b.x += (b.vx + Math.sin(b.f * 0.5) * 34) * dt; b.y += b.vy * dt; b.a += b.va * dt; b.f += b.vf * dt; // paper flutters down slowly
      if (b.y > H + 20) continue;
      alive++; g.save(); g.translate(b.x, b.y); g.rotate(b.a); const s = Math.cos(b.f); g.scale(1, s); g.fillStyle = b.c; g.globalAlpha = Math.min(1, Math.max(0, 7.5 - age)); g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      if (s < 0) { g.fillStyle = 'rgb(0 0 0 / .18)'; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); } g.restore();
    }
    if (alive && age < 7.5) requestAnimationFrame(frame); else { cv.remove(); on = false; }
  };
  requestAnimationFrame(frame);
}
