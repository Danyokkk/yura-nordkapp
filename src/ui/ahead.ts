// Towns ahead on the road, for the blue distance sign.
import { nearest } from '../core/roads.ts';
import { LAST, R } from '../core/route.ts';
import { START } from '../core/config.ts';
import { hasPos, live, numbers } from '../live.ts';
import { stopShares } from './strip.ts';

// name, lat, lon, weight: bigger towns are worth showing from further away
const TOWNS: [string, number, number, number][] = [
  ['Познань', 52.41, 16.93, 3], ['Берлін', 52.52, 13.4, 3], ['Оденсе', 55.4, 10.39, 2], ['Мальме', 55.6, 13.0, 3], ['Єнчепінг', 57.78, 14.16, 2], ['Лінчепінг', 58.41, 15.62, 2],
  ['Уппсала', 59.86, 17.64, 2], ['Євле', 60.67, 17.14, 2], ['Гудіксвалль', 61.73, 17.1, 1], ['Сундсвалль', 62.39, 17.31, 3], ['Тімро', 62.487, 17.326, 1], ['Гернесанд', 62.632, 17.94, 1],
  ['Ерншельдсвік', 63.291, 18.715, 2], ['Умео', 63.826, 20.263, 3], ['Шеллефтео', 64.75, 20.953, 2], ['Пітео', 65.317, 21.479, 1], ['Лулео', 65.585, 22.155, 3], ['Калікс', 65.855, 23.143, 1],
  ['Торніо', 65.848, 24.147, 2], ['Кемі', 65.736, 24.564, 2], ['Соданкюля', 67.416, 26.589, 2], ['Івало', 68.657, 27.539, 2], ['Інарі', 68.906, 27.029, 1], ['Карасйок', 69.472, 25.511, 2],
  ['Лаксельв', 70.051, 24.972, 2], ['Ольдерфьорд', 70.474, 25.062, 1],
];
export interface Ahead { name: string; km: number; cp: number; fin: number }

let cache: { route: unknown; at: number; list: { name: string; w: number; fin: number }[] } | null = null;
/** km to the finish from every town that the planned road really passes */
function towns(): { name: string; w: number; fin: number }[] {
  const r = live.planner.route;
  if (!r || live.planner.roadRem == null) return [];
  if (cache && (cache.route === r || Date.now() - cache.at < 12e4)) return cache.list;
  const list = TOWNS.flatMap(([name, la, lo, w]) => {
    const s = nearest(r, la, lo);
    return s.d < 9 && s.i > 0 ? [{ name, w, fin: r[s.i - 1][2] - s.t * (r[s.i - 1][2] - r[s.i][2]) }] : [];
  });
  cache = { route: r, at: Date.now(), list };
  return list;
}

/** After the finish: the last stops and Kyiv, now behind him. */
export function behind(): { name: string; km: number }[] {
  const n = numbers(), sh = stopShares(); return [LAST - 1, LAST - 2, 0].map((i) => ({ name: R[i].name, km: (1 - sh[i]) * (n.done + n.rem) }));
}
/** Before the start, or when nobody knows where he is, distances are counted from Kyiv. */
export const fromKyiv = (): boolean => !hasPos() && (Date.now() < START || (live.conn !== 'wait' && live.trkReady));
/** Rows of the sign: one or two towns, the next checkpoint, Nordkapp. */
export function ahead(max = 4): Ahead[] {
  const n = numbers(), out: Ahead[] = [];
  if ((!n.ready && !fromKyiv()) || n.finished || live.planner.waiting) return out;
  if (n.cp) out.push({ name: n.cp.name, km: n.cp.km, cp: n.cp.num, fin: n.rem - n.cp.km });
  if (n.cp && n.cp.i !== LAST) out.push({ name: R[LAST].name, km: n.rem, cp: R[LAST].cp, fin: 0 });
  const t = towns().map((x) => ({ ...x, km: n.rem - x.fin })).filter((x) => x.km > 6 && !out.some((o) => o.name === x.name || Math.abs(o.km - x.km) < 12)).sort((a, b) => a.km - b.km);
  const add = (x: (typeof t)[0] | undefined) => { if (x && out.length < max && !out.some((o) => o.name === x.name)) out.push({ name: x.name, km: x.km, cp: 0, fin: x.fin }); };
  add(t.find((x) => x.w >= 2 || x.km < 60)); // the closest town worth a line
  add(t.find((x) => x.w === 3)); // and the closest big one
  return out.sort((a, b) => a.km - b.km);
}
