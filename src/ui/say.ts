// The live sentence: what is known about Yura right now, in plain Ukrainian, never more than the data shows.
import { DEAD, START, TOTAL } from '../core/config.ts';
import { beside, deed } from '../core/deed.ts';
import { ago, fmtDateLong, fmtTime, km, span, spanLong } from '../core/format.ts';
import { finishAt, hasPos, isFresh, live, numbers, scene, standing } from '../live.ts';

const KIND = { city: 'міста', town: 'міста', village: 'селища' } as const;

/** «біля міста Сундсвалль», «неподалік міста Умео» */
export function near(): string {
  const p = live.place;
  return p ? `${p.km > 14 ? 'неподалік' : 'біля'} ${KIND[p.kind]} ${p.name}` : '';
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
  const is = scene(now), tail = [by, live.place?.road && is.doing === 'car' ? `трасою\u00a0${live.place.road.replace(' ', '\u00a0')}` : ''].filter(Boolean).join(', ');
  if (!isFresh(now)) {
    const t = now - live.seen;
    if (is.by === 'stream') return `Юра ${deed(is)}. Остання точка${where}${by ? ', ' + by : ''}`;
    return `Востаннє Юру бачили${is.doing === 'car' ? ' в\u00a0машині' : ''}${where}${by ? ', ' + by : ''}${t > 36e5 * 48 ? '' : ', ' + ago(t)}`;
  }
  if (is.doing === 'car') {
    const v = live.speed;
    return `Юра їде${land ? ' ' + land.through : ''}${v != null && v > 1 ? `, ${Math.round(v)}\u00a0км/\u2060год` : ''}${tail ? ', ' + tail : ''}`;
  }
  if (is.doing === 'walk') return `Юра йде пішки${where}${tail ? ', ' + tail : ''}`;
  if (is.doing === 'rest') return `Юра ${deed(is, true)}${where}${tail ? ', ' + (is.by === 'map' ? tail.replace(/^біля/, 'неподалік') : tail) : ''}`;
  const s = standing(now);
  return `Юра ${deed(is, true)}${where}${tail ? ', ' + tail : ''}${is.by !== 'stream' && s > 8 * 60e3 && s < 24 * 36e5 ? `, уже ${span(s)}` : ''}`; // the stream tells what he does now, not for how long
}

export function status(now = Date.now()): { conn: string; text: string } {
  const t = live.seen ? ago(now - live.seen) : '';
  if (live.conn === 'wait' && !hasPos()) return { conn: 'wait', text: 'Підключаюсь до його телефона…' };
  if (live.conn === 'hidden' && now < START) return { conn: 'wait', text: 'Локація з’явиться, коли він вирушить' };
  if (live.conn === 'hidden') return { conn: 'hidden', text: `Юра приховав локацію${t ? `, остання точка ${t}` : ''}` };
  if (live.conn === 'err') return { conn: 'err', text: `Трекер не відповідає, пробую ще${t ? `. Остання точка ${t}` : ''}` };
  if (live.conn === 'wait') return { conn: 'wait', text: `Підключаюсь. Остання точка ${t}` };
  const is = scene(now), seen = is.by === 'stream' ? fmtTime(is.at) : '';
  if (!isFresh(now)) {
    if (seen) return { conn: 'stale', text: `Видно в ефірі о\u00a0${seen}, GPS мовчить ${span(now - live.seen)}` };
    return { conn: 'stale', text: is.by === 'map' && is.spot ? `GPS мовчить, остання точка ${beside(is.spot)}` : `Точок немає або GPS вимкнено, остання ${t}` };
  }
  const s = Math.round((now - live.seen) / 1000), still = standing(now);
  return { conn: 'live', text: `Наживо, оновлено ${s < 3 ? 'щойно' : s + ' с тому'}${seen ? `, видно в ефірі о\u00a0${seen}` : is.by === 'map' && still < 24 * 36e5 ? `, стоїть ${span(still)}` : ''}` };
}
