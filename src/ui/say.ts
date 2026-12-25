// The live sentence: what is known about Yura right now, in plain Ukrainian, never more than the data shows.
import { DEAD, START, TOTAL } from '../core/config.ts';
import { ago, fmtDateLong, km, span, spanLong } from '../core/format.ts';
import { doing, finishAt, hasPos, isFresh, live, numbers } from '../live.ts';

const KIND = { city: 'міста', town: 'міста', village: 'селища' } as const;

/** «біля міста Сундсвалль», «неподалік міста Умео» */
export function near(): string {
  const p = live.place;
  return p ? `${p.km > 14 ? 'неподалік' : 'біля'} ${KIND[p.kind]} ${p.name}` : '';
}
/** ms since he last moved at least 100 m */
export function standing(now = Date.now()): number {
  const l = live.trk[live.trk.length - 1];
  return l ? Math.max(0, now - l[2] * 1e3) : 0;
}

/** short words stay with the next one, numbers with what they count: a line never ends with «у», «на» or «23» */
const glue = (s: string): string => s.replace(/(^|\s)([а-яіїєґ]{1,2}) /giu, '$1$2\u00a0').replace(/(\d) (?=[а-яіїєґ])/giu, '$1\u00a0');
export const sentence = (now = Date.now()): string => glue(words(now));
function words(now: number): string {
  const n = numbers(now);
  if (now < START && !n.ready) return `Скоро старт: ${fmtDateLong(START)} Юра вирушає автостопом із Києва на Нордкап`;
  if (n.finished) { const t = finishAt(now); return `Юра доїхав! Автостопом із Києва до Нордкапу${t ? ` за ${spanLong(t - START)}` : ''}, без грошей`; }
  if (now >= DEAD) return `Час вийшов. Юра подолав ${km(n.done)} км із ${km(n.done + n.rem || TOTAL)}`;
  if (!hasPos()) return 'Юра їде автостопом із Києва на Нордкап: 7 країн, 14 днів, без грошей';
  const land = live.land, where = land ? ' ' + land.where : '', by = near();
  const tail = [by, live.place?.road && doing(now) === 'car' ? `трасою\u00a0${live.place.road.replace(' ', '\u00a0')}` : ''].filter(Boolean).join(', ');
  if (!isFresh(now)) {
    const t = now - live.seen;
    return `Востаннє Юру бачили${where}${by ? ', ' + by : ''}${t > 36e5 * 48 ? '' : ', ' + ago(t)}`;
  }
  const what = doing(now);
  if (what === 'car') {
    const v = live.speed;
    return `Юра їде${land ? ' ' + land.through : ''}${v != null && v > 1 ? `, ${Math.round(v)}\u00a0км/\u2060год` : ''}${tail ? ', ' + tail : ''}`;
  }
  if (what === 'walk') return `Юра йде пішки${where}${tail ? ', ' + tail : ''}`;
  const s = standing(now);
  return `Юра стоїть${where}${tail ? ', ' + tail : ''}${s > 8 * 60e3 && s < 24 * 36e5 ? `, уже ${span(s)}` : ''}`;
}

export function status(now = Date.now()): { conn: string; text: string } {
  const t = live.seen ? ago(now - live.seen) : '';
  if (live.conn === 'wait' && !hasPos()) return { conn: 'wait', text: 'Підключаюсь до його телефона…' };
  if (live.conn === 'hidden' && now < START) return { conn: 'wait', text: 'Локація з’явиться, коли він вирушить' };
  if (live.conn === 'hidden') return { conn: 'hidden', text: `Юра приховав локацію${t ? `, остання точка ${t}` : ''}` };
  if (live.conn === 'err') return { conn: 'err', text: `Трекер не відповідає, пробую ще${t ? `. Остання точка ${t}` : ''}` };
  if (live.conn === 'wait') return { conn: 'wait', text: `Підключаюсь. Остання точка ${t}` };
  if (!isFresh(now)) return { conn: 'stale', text: `Точок немає або GPS вимкнено, остання ${t}` };
  const s = Math.round((now - live.seen) / 1000);
  return { conn: 'live', text: `Наживо, оновлено ${s < 3 ? 'щойно' : s + ' с тому'}` };
}
