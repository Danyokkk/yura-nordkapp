// Two small charts and a daylight strip. Plain SVG, one axis each, a value on hover or touch, and a table for screen readers.
import { DEAD, START } from '../core/config.ts';
import { HORIZON, sunPos } from '../core/sun.ts';
import { project } from '../core/route.ts';
import { fmtDate, fmtTime, fmtTimeIn, fmtWhen, km } from '../core/format.ts';
import { live, numbers, pos, simulation, stats } from '../live.ts';
import { h } from './dom.ts';

const W = 392;
const svg = (hh: number, body: string, label: string) => `<svg viewBox="0 0 ${W} ${hh}" role="img" aria-label="${label}">${body}</svg>`;
interface Tip { x: number; html: string; dots?: [number, number, string][] }

/** Pointer layer: finds the nearest value and shows it above the plot. */
function interactive(box: HTMLElement, hh: number, at: (x: number) => Tip | null): void {
  const s = box.querySelector('svg')!, tip = h('<div class="ch-tip" hidden></div>'), NS = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(NS, 'g');
  s.append(g); box.append(tip);
  const move = (e: PointerEvent) => {
    const b = s.getBoundingClientRect(), t = at(((e.clientX - b.left) / b.width) * W);
    if (!t) return hide();
    g.innerHTML = `<line x1="${t.x}" x2="${t.x}" y1="6" y2="${hh - 24}" class="ch-x"/>` + (t.dots ?? []).map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${c}" class="ch-d"/>`).join('');
    tip.innerHTML = t.html; tip.hidden = false;
    tip.style.left = `clamp(56px, ${(t.x / W) * 100}%, calc(100% - 56px))`;
  };
  const hide = () => { g.innerHTML = ''; tip.hidden = true; };
  s.addEventListener('pointermove', move); s.addEventListener('pointerdown', move); s.addEventListener('pointerleave', hide);
}

/** Km covered over the two weeks: the real line, the range of simulated futures, the deadline. */
export function fanChart(box: HTMLElement): void {
  const now = Date.now(), n = numbers(now), sim = simulation(now), T = n.done + n.rem;
  if (!live.trk.length || !n.ready) { box.replaceChildren(); return; }
  const H = 200, L = 6, Rr = W - 8, top = 22, bot = H - 24;
  const end = Math.max(DEAD, now) + 6 * 36e5, x = (t: number) => L + ((t - START) / (end - START)) * (Rr - L), y = (k: number) => bot - (k / (T * 1.03)) * (bot - top);
  // real progress, one point per hour, scaled so that its end agrees with the road distance shown above
  const real: [number, number][] = [[START, 0]];
  let best = 0, next = 0;
  for (const p of live.trk) { const k = project(p[0], p[1]).km, t = p[2] * 1e3; if (k > best && k - best < 400) best = k; if (t >= next) { real.push([Math.max(START, t), best]); next = t + 36e5; } }
  const f = best > 0 ? n.done / best : 1, line = real.map(([t, k]) => [t, k * f] as [number, number]);
  line.push([now, n.done]);
  const path = (a: [number, number][]) => a.map(([t, k], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(k).toFixed(1)}`).join('');
  let body = '';
  for (const k of [1000, 2000, 3000, 4000]) if (k < T * 0.96) body += `<line x1="${L}" x2="${Rr}" y1="${y(k)}" y2="${y(k)}" class="ch-g"/><text x="${L}" y="${y(k) - 4}" class="ch-t">${km(k)}</text>`;
  body += `<line x1="${L}" x2="${Rr}" y1="${y(T)}" y2="${y(T)}" class="ch-goal"/><text x="${L}" y="${y(T) - 6}" class="ch-t b">Нордкап, ${km(T)} км</text>`;
  body += `<line x1="${x(DEAD)}" x2="${x(DEAD)}" y1="${top - 6}" y2="${bot}" class="ch-dead"/><text x="${x(DEAD) - 5}" y="${bot - 6}" text-anchor="end" class="ch-t">дедлайн</text>`;
  if (sim) {
    const a = sim.f.fan.map((p) => ({ t: p.t, lo: n.done + p.lo, mid: n.done + p.mid, hi: n.done + p.hi })), up = a.map((p) => [p.t, p.hi] as [number, number]), lo = a.map((p) => [p.t, p.lo] as [number, number]).reverse();
    body += `<path d="${path([...up, ...lo])}Z" class="ch-fan"/><path d="${path(a.map((p) => [p.t, p.mid]))}" class="ch-mid"/>`;
  }
  body += `<path d="${path(line)}" class="ch-real"/><circle cx="${x(now)}" cy="${y(n.done)}" r="5" class="ch-now"/>`;
  for (let t = START - 14 * 36e5 + 864e5; t < end; t += 2 * 864e5) body += `<text x="${x(t)}" y="${H - 7}" text-anchor="middle" class="ch-t">${fmtDate(t).replace(/\D+$/, '')}</text>`;
  box.innerHTML = svg(H, body, `Пройдено ${km(n.done)} з ${km(T)} км. ${sim ? `Найімовірніший фініш ${fmtDate(sim.f.mid)}` : ''}`) + `<div class="ch-key"><span><i class="k-real"></i>пройдено</span>${sim ? '<span><i class="k-fan"></i>8 з 10 симуляцій</span>' : ''}</div>`;
  interactive(box, H, (px) => {
    const t = START + ((px - L) / (Rr - L)) * (end - START);
    if (t < START || t > end) return null;
    if (t <= now) { let i = 1; while (i < line.length - 1 && line[i][0] < t) i++; const p = line[i]; return { x: x(p[0]), html: `<b>${km(p[1])} км</b>${fmtWhen(p[0])}`, dots: [[x(p[0]), y(p[1]), 'var(--c-real)']] }; }
    const fan = sim?.f.fan; if (!fan) return null;
    const p = fan.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { x: x(p.t), html: `<b>${km(n.done + p.lo)}–${km(n.done + p.hi)} км</b>${fmtWhen(p.t)}`, dots: [[x(p.t), y(n.done + p.mid), 'var(--c-fan)']] };
  });
}

/** Km for each day of the trip, with the pace that is needed from now on. */
export function daysChart(box: HTMLElement): void {
  const s = stats(), n = numbers();
  if (!s) { box.replaceChildren(); return; }
  const H = 168, days = Array.from({ length: 15 }, (_, i) => ({ t: START - 14 * 36e5 + i * 864e5, km: s.days[i]?.km ?? null }));
  const max = Math.max(...s.days.map((d) => d.km), n.need ?? 0, 100) * 1.14, bw = W / 15, y = (k: number) => H - 24 - (k / max) * (H - 38);
  const today = s.days.length - 1, bestI = s.days.indexOf(s.bestDay!);
  let body = '';
  days.forEach((d, i) => {
    const cx = i * bw + bw / 2;
    if (d.km != null && d.km > 0.5) {
      const yy = y(d.km), hh = H - 24 - yy, w = bw - 5, r = Math.min(4, hh);
      body += `<path d="M${cx - w / 2} ${H - 24}V${yy + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${H - 24}z" class="ch-bar${i === today ? ' now' : ''}"/>`;
      if (i === bestI || i === today) body += `<text x="${cx}" y="${yy - 5}" text-anchor="middle" class="ch-t b">${km(d.km)}</text>`;
    } else body += `<rect x="${cx - 2}" y="${H - 27}" width="4" height="3" rx="1.5" class="ch-none"/>`;
    if (i % 2 === 0) body += `<text x="${cx}" y="${H - 7}" text-anchor="middle" class="ch-t">${fmtDate(d.t + 12 * 36e5).replace(/\D+$/, '')}</text>`;
  });
  if (n.need) body += `<line x1="0" x2="${W}" y1="${y(n.need)}" y2="${y(n.need)}" class="ch-need"/><text x="${W - 2}" y="${y(n.need) - 5}" text-anchor="end" class="ch-t">треба ${km(n.need)}</text>`;
  box.innerHTML = svg(H, body, `Кілометри за добу: ${s.days.map((d) => `${fmtDate(d.t + 432e5)} ${km(d.km)}`).join(', ')}`);
  interactive(box, H, (px) => { const i = Math.max(0, Math.min(14, Math.floor(px / bw))), d = days[i]; return d.km == null ? null : { x: i * bw + bw / 2, html: `<b>${km(d.km)} км</b>${fmtDate(d.t + 432e5)}` }; });
}

/** 24 hours at his place, coloured by the height of the sun. */
export function lightStrip(box: HTMLElement): void {
  const now = Date.now(), [la, lo] = pos(), tz = live.land?.tz ?? 'Europe/Kyiv';
  const local = new Date(new Date(now).toLocaleString('en-US', { timeZone: tz })), mid = now - (local.getHours() * 36e5 + local.getMinutes() * 6e4 + local.getSeconds() * 1e3);
  const col = (a: number) => (a > 6 ? '#8fc4f2' : a > HORIZON ? '#f7c58f' : a > -6 ? '#6f86bd' : a > -12 ? '#34507e' : '#14233c');
  const stops = Array.from({ length: 49 }, (_, i) => `${col(sunPos(mid + i * 18e5, la, lo).alt)} ${((i / 48) * 100).toFixed(1)}%`);
  box.innerHTML = `<div class="day"><i style="background:linear-gradient(90deg,${stops})"></i><b style="left:${((now - mid) / 864e5) * 100}%"></b></div><div class="day-h"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>`;
  void fmtTime; void fmtTimeIn;
}
