// Words for where he is and what he does. Only what his phone, the map or his stream shows, and «схоже» where it is not certain.
// Never told: that he sleeps, whose home it is, the name of the hotel and what stands around a flat.
import type { Scene } from './doing.ts';
import type { Kind, Spot } from './where.ts';
import { span } from './format.ts';

/** inside; with a name: [before it, whether the name follows] */
const IN: Record<Kind, [string, string]> = {
  fuel: ['на заправці', 'на заправці'], burger: ['у фастфуді', 'у'], cafe: ['у кафе', 'у закладі'], shop: ['у магазині', 'у магазині'], hotel: ['у готелі', ''], station: ['на вокзалі', ''],
  stop: ['на зупинці', 'на зупинці'], border: ['на кордоні', ''], wc: ['біля вбиральні', ''], sight: ['поруч', 'біля'], flat: ['у квартирі', ''],
};
const BY: Record<Kind, [string, string]> = {
  fuel: ['біля заправки', 'біля заправки'], burger: ['біля фастфуду', 'біля'], cafe: ['біля кафе', 'біля закладу'], shop: ['біля магазину', 'біля магазину'], hotel: ['біля готелю', ''], station: ['біля вокзалу', ''],
  stop: ['на зупинці', 'на зупинці'], border: ['на кордоні', ''], wc: ['біля вбиральні', ''], sight: ['поруч', 'біля'], flat: ['у квартирі', ''],
};
/** a name when it fits a sentence */
export const nameOf = (s: Spot, max = 20): string | null => { const n = s.name?.replace(/'/g, '’').trim(); return n && n.length <= max ? n.replace(/ /g, '\u00a0') : null; };
const say = (t: Record<Kind, [string, string]>, s: Spot, max?: number): string => { const n = nameOf(s, max), [bare, full] = t[s.kind]; return n && full ? `${full} ${n}` : bare; };
export const at = (s: Spot, max?: number): string => say(IN, s, max);
export const beside = (s: Spot, max?: number): string => say(BY, s, max);
/** «Max, McDonald’s або Circle K»; a place without a usable name goes by its kind */
const WHAT: Record<Kind, string> = { fuel: 'заправка', burger: 'фастфуд', cafe: 'кафе', shop: 'магазин', hotel: 'готель', station: 'вокзал', stop: 'зупинка', border: 'кордон', wc: 'вбиральня', sight: 'пам’ятка', flat: 'квартира' };
export const kindName = (k: Kind): string => WHAT[k];
export const list = (l: Spot[], max?: number): string => { const w = [...new Set(l.map((s) => (s.kind === 'hotel' ? null : nameOf(s, max)) ?? WHAT[s.kind]))]; return w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} або ${w[w.length - 1]}`; };
/** «біля Max, McDonald’s або Circle K»: only when every one of them has a name, otherwise the likeliest alone */
export const around = (s: Scene, max?: number): string => (s.sure === 'open' && s.among.length > 1 && s.among.every((x) => nameOf(x, max) && x.kind !== 'hotel') ? 'біля ' + list(s.among, max) : s.spot ? beside(s.spot, max) : '');

/** «зараз на вокзалі», «зараз у кафе» */
const IS = { laptop: 'сидить за ноутбуком' } as const;
/** What he does, for a sentence that begins with «Юра». */
export function deed(s: Scene): string {
  if (s.doing === 'car') return 'в машині';
  if (s.doing === 'walk') return 'йде пішки';
  const near = around(s);
  if (s.doing === 'stand') return s.act === 'waiting' ? `чекає на машину${near ? ' ' + near : ''}` : near ? `${/^на /.test(near) ? 'стоїть' : 'зупинився'} ${near}` : s.by === 'stream' ? 'зараз надворі' : 'стоїть';
  if (s.act === 'wc') return 'відійшов до вбиральні';
  if (s.act === 'bath') return 'пішов у душ';
  if (s.by === 'map' && s.spot?.kind !== 'hotel' && s.spot?.kind !== 'station' && s.spot?.kind !== 'flat') return 'зупинився ' + near;
  const does = s.act === 'laptop' ? IS.laptop : '', open = s.sure === 'open' && s.among.length > 1;
  if (!s.spot || s.room === 'other_indoor') return does ? does + ' у теплі' : 'сидить у теплі';
  if (open) return `${does || 'сидить'} у теплі ${near}`;
  return s.sure === 'yes' ? `${does || (s.spot.kind === 'flat' ? 'відпочиває' : 'зараз')} ${at(s.spot)}` : does ? `${does}, схоже, ${at(s.spot)}` : `, схоже, ${at(s.spot)}`;
}
/** «Юра зараз у McDonald’s», «Юра, схоже, у McDonald’s» */
export function about(s: Scene): string {
  if (s.late && s.doing !== 'walk') { const where = s.doing === 'car' ? 'в машині' : around(s); return where ? `Востаннє Юру бачили ${where}` : 'Де Юра зараз, невідомо'; }
  const d = deed(s); return `Юра${d.startsWith(',') ? '' : ' '}${d}`;
}

const WAITS = 45 * 6e4;
/** The same for the LED board, longest first: the board takes the first that fits. still: ms without moving */
export function boardDeed(s: Scene, still: number, kmh: number | null): string[] {
  const t = still >= 36e5 ? `${Math.floor(still / 36e5)} год` : span(still);
  if (s.doing === 'car') return s.by === 'phone' && kmh != null ? [`у машині, ${Math.round(kmh)} км/год`] : ['зараз у машині'];
  if (s.doing === 'walk') return ['іде пішки'];
  const spot = s.spot, short = spot ? BY[spot.kind][0] : '';
  if (s.act === 'waiting') return ['чекає на машину'];
  if (s.late && spot) return [`був ${short}`, short];
  if (s.act === 'wc') return ['зараз повернеться']; if (s.act === 'bath') return ['пішов у душ'];
  if (s.doing === 'stand') return spot && s.by !== 'phone' ? [`${short}, ${t}`, short] : [s.by === 'phone' && still < WAITS ? 'чекає на машину' : s.by === 'phone' ? `стоїть уже ${t}` : 'зараз надворі'];
  if (!spot || s.room === 'other_indoor') return s.act === 'laptop' ? ['сидить за ноутбуком'] : ['сидить у теплі'];
  if (s.by === 'map') return [`${short}, ${t}`, short];
  const inside = IN[spot.kind][0];
  return [...(s.act === 'laptop' ? [`за ноутбуком ${s.sure === 'open' ? 'у теплі' : inside}`] : []), `зараз ${s.sure === 'open' ? 'у теплі' : inside}, ${t}`, s.sure === 'open' ? 'сидить у теплі' : inside];
}
