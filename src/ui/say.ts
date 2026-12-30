// The live sentence: what is known about Yura right now, in plain Ukrainian, never more than the data shows.
import { DEAD, START, TOTAL } from '../core/config.ts';
import { about, around } from '../core/deed.ts';
import { ago, fmtDateLong, fmtTime, km, plural, span, spanLong } from '../core/format.ts';
import { finishAt, gpsPoints, hasPos, hasWay, isFresh, live, numbers, scene, standing } from '../live.ts';

const KIND = { city: 'міста', town: 'міста', village: 'селища' } as const, INSIDE = { city: 'місті', town: 'місті', village: 'селищі' } as const;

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
  const p = live.place, home = is.room === 'flat' && p && p.km < (p.kind === 'city' ? 6 : 2) ? ` в ${INSIDE[p.kind]} ${p.name}` : ''; // a flat is in a town, not next to it
  /** «…біля заправки, неподалік міста Лулео у Швеції» */
  const town = (t: string): string => home ? `${t}${home}${where}` : `${t}${by ? ', ' + (/біля/.test(t) ? by.replace(/^біля/, 'неподалік') : by) : ''}${where}`;
  if (!isFresh(now)) {
    const t = now - live.seen, near = is.by === 'map' ? around(is) : ''; if (is.room === 'flat' && !is.late) return town(about(is)); // indoors the phone is silent, and that is no news
    if (is.by === 'stream') return is.spot ? town(about(is)) : `${about(is)}. Остання точка${where}${by ? ', ' + by : ''}`;
    if (near) return `${town(`Востаннє Юру бачили ${near}`)}, ${ago(t)}`;
    return `Востаннє Юру бачили${is.doing === 'car' ? ' в\u00a0машині' : ''}${where}${by ? ', ' + by : ''}${t > 36e5 * 48 ? '' : ', ' + ago(t)}`;
  }
  if (is.doing === 'car') {
    const v = live.speed;
    return `Юра їде${land ? ' ' + land.through : ''}${v != null && v > 1 ? `, ${Math.round(v)}\u00a0км/\u2060год` : ''}${tail ? ', ' + tail : ''}`;
  }
  if (is.doing === 'walk') return `Юра йде пішки${where}${tail ? ', ' + tail : ''}`;
  if (is.doing === 'rest') return town(about(is));
  const s = standing(now);
  return `${is.spot ? town(about(is)) : `${about(is)}${where}${tail ? ', ' + tail : ''}`}${is.by !== 'stream' && s > 8 * 60e3 && s < 24 * 36e5 ? `, уже ${span(s)}` : ''}`; // the stream tells what he does now, not for how long
}

/** the button for his recorded way; how many points it has is known when it is there */
export const gpxText = (): string => { const n = gpsPoints(); return hasWay() ? `Завантажити GPX, ${km(n)} ${plural(n, 'точка', 'точки', 'точок')}` : 'Завантажити GPX'; };

export function status(now = Date.now()): { conn: string; text: string } {
  const t = live.seen ? ago(now - live.seen) : '';
  if (live.conn === 'wait' && !hasPos()) return { conn: 'wait', text: 'Підключаюсь до його телефона…' };
  if (live.conn === 'hidden' && now < START) return { conn: 'wait', text: 'Локація з’явиться, коли він вирушить' };
  if (live.conn === 'hidden') return { conn: 'hidden', text: `Юра приховав локацію${t ? `, остання точка ${t}` : ''}` };
  if (live.conn === 'err') return { conn: 'err', text: `Трекер не відповідає, пробую ще${t ? `. Остання точка ${t}` : ''}` };
  if (live.conn === 'wait') return { conn: 'wait', text: `Підключаюсь. Остання точка ${t}` };
  const is = scene(now), seen = is.by !== 'stream' ? '' : is.chat ? 'так кажуть у чаті' : `видно в ефірі о\u00a0${fmtTime(is.at)}`;
  if (!isFresh(now)) return { conn: 'stale', text: seen ? `${seen[0].toUpperCase()}${seen.slice(1)}, GPS мовчить ${span(now - live.seen)}` : is.by === 'map' ? `Останнє місце, GPS мовчить ${span(now - live.seen)}` : `GPS мовчить, остання точка ${t}` };
  const s = Math.round((now - live.seen) / 1000), still = standing(now);
  return { conn: 'live', text: `Наживо, оновлено ${s < 3 ? 'щойно' : s + ' с тому'}${seen ? ', ' + seen : is.by === 'map' && still < 24 * 36e5 ? `, ${is.room === 'flat' ? 'на місці' : 'стоїть'} ${span(still)}` : ''}` };
}
