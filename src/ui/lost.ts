// Whoever has wandered off over the map finds the way back with one tap: while he is out of the picture a button tells in which direction he is and brings the map back to him.
import { hasPos, live } from '../live.ts';
import type { LiveMap } from '../map/map.ts';
import { $, h, wide, win } from './dom.ts';
import { icon } from './icons.ts';

/** at: the place where he is drawn */
export function initLost(v: LiveMap, at: () => [number, number], go: () => void, busy: () => boolean): void {
  const box = h(`<div class="lost" hidden><button type="button" class="plate">${icon('arrow', 20)}До Юри</button></div>`), arrow = box.querySelector<SVGElement>('.ic')!, m = v.map, k = Math.PI / 180;
  box.firstElementChild!.addEventListener('click', go); $('map').after(box);
  let last = 0; const y = (lat: number): number => Math.asinh(Math.tan(lat * k)) / (2 * Math.PI);
  const look = (still: boolean): void => {
    if (!still && box.hidden) return; const t = performance.now(); if (!still && t - last < 90) return; last = t; // it comes when the map stands, and goes at once
    const [lat, lon] = at(), c = m.getCenter(), size = 512 * 2 ** m.getZoom(), r = m.getBearing() * k, e = ((lon - c.lng) / 360) * size, n = (y(lat) - y(c.lat)) * size, right = e * Math.cos(r) - n * Math.sin(r), front = e * Math.sin(r) + n * Math.cos(r);
    // what lies behind the eye the map library turns everything round, and on the planet he can be on the far side; the eye is one and a half screens away
    const eye = 1.5 * win.h, ball = size / (2 * Math.PI) / Math.cos(c.lat * k), hid = front * Math.sin(m.getPitch() * k) < -eye || (m.getZoom() < 6 && Math.sin(lat * k) * Math.sin(c.lat * k) + Math.cos(lat * k) * Math.cos(c.lat * k) * Math.cos((lon - c.lng) * k) < ball / (ball + eye));
    const q = m.project([lon, lat]), p = v.pads, seen = !hid && q.x > (wide.matches ? (p.left ?? 0) - 20 : -10) && q.x < win.w + 10 && q.y > 20 && q.y < win.h - (p.bottom ?? 0) + 70;
    const show = hasPos() && live.conn !== 'hidden' && !busy() && !seen; if (box.hidden === show) box.hidden = !show; if (show) arrow.style.transform = `rotate(${Math.round(Math.atan2(right, front) / k)}deg)`;
  };
  m.on('move', () => look(false)); v.atRest(() => look(true)); addEventListener('resize', () => look(true));
}
