// The small card of one checkpoint: when he passed it, or how far it is and when he may get there.
import { CP_COUNT, LAST, R } from '../core/route.ts';
import { fmtDateLong, fmtRange, fmtTemp, fmtTime, km } from '../core/format.ts';
import { kindOf } from '../data/weather.ts';
import { live, numbers, simulation, stats } from '../live.ts';
import { stopShares } from './strip.ts';
import { h } from './dom.ts';
import { canFly, GLOBE_SIGN, startTour } from './goal.ts';
import { closePop, fitPop, openPop } from './tools.ts';

export function cpCard(i: number, anchor: HTMLElement): void {
  const n = numbers(), r = R[i], passed = n.cp ? i < n.cp.i : n.ready, el = h('<div class="pop card" role="dialog"></div>');
  const sim = simulation(), at = sim?.marks.findIndex((m) => m.i === i) ?? -1, e = at >= 0 ? sim!.f.marks[at] : null, t = stats()?.stops[i];
  const ahead = n.cp?.i === i ? n.cp.km : (stopShares()[i] * (n.done + n.rem) - n.done), w = n.cp?.i === i ? live.cpWeather : i === R.length - 1 ? live.finWeather : null;
  const p = [`Чекпоінт ${r.cp} з ${CP_COUNT}`];
  if (passed) p.push(t ? `Юра був тут ${fmtDateLong(t)} о ${fmtTime(t)}` : 'Уже пройдено');
  else {
    p.push(`Ще ${km(Math.max(0, ahead))} км дорогою`);
    if (e) p.push(`Орієнтовно ${fmtRange(e.early, e.late)}`);
    if (w && i !== LAST) p.push(`Зараз там ${fmtTemp(w.temp)}, ${kindOf(w.code).text}`);
  }
  el.innerHTML = `<b>${r.name}</b>${p.map((x) => `<p>${x}</p>`).join('')}`;
  if (i === LAST && canFly()) { const b = h(`<button type="button">${GLOBE_SIGN}Політ до Нордкапу</button>`); b.addEventListener('click', () => { closePop(); void startTour(); }); el.append(b); }
  if (i === LAST) void import('./finish.ts').then((m) => { if (el.isConnected) { el.classList.add('cape-card'); el.querySelector('b')!.after(m.capeBlock()); fitPop(anchor, el); } }); // the live photo of the end of the road
  el.setAttribute('aria-label', r.name); anchor.id ||= 'cp-' + i;
  openPop(anchor, el);
}
