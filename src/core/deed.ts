// Words for what he is doing. Only what his phone, the map or his stream shows. That he sleeps is never told, and nobody's home is named.
import type { Room, Scene, Spot } from './doing.ts';
import { span } from './format.ts';

const AT: Partial<Record<Room, string>> = { gas_station: 'на заправці', shop: 'у магазині', cafe: 'у кафе', transport_station: 'на вокзалі', hotel: 'у готелі', home: 'у гостях', other_indoor: 'у теплі' };
const BY: Record<Spot['kind'], string> = { fuel: 'біля заправки', shop: 'біля магазину', cafe: 'біля кафе', hotel: 'біля готелю' };
/** where nobody has said what he does there */
const JUST: Partial<Record<Room, string>> = { shop: 'зайшов до магазину', cafe: 'сидить у кафе', transport_station: 'чекає на вокзалі', other_indoor: 'сидить у теплі' };

/** «відпочиває в кафе», «їсть у кафе»: у between consonants, в after a vowel */
const join = (a: string, b: string): string => `${a} ${/[аеєиіїоуюя]$/i.test(a) && b.startsWith('у ') && !/^у [вф]/i.test(b) ? 'в' + b.slice(1) : b}`;
/** a sign's name when it fits a sentence */
const named = (s: Spot): string => (s.name && s.name.length <= 18 ? ' ' + s.name.replace(/ /g, '\u00a0') : '');
export const beside = (s: Spot): string => BY[s.kind] + named(s);

/** What he does, for a sentence that begins with «Юра». here: his phone is on the line, so the station on the map is the one in the picture. */
export function deed(s: Scene, here = false): string {
  if (s.doing === 'car') return 'в машині';
  if (s.doing === 'walk') return 'йде пішки';
  if (s.doing === 'stand') return s.act === 'waiting' ? 'чекає на машину' : s.by === 'stream' ? 'зараз надворі' : 'стоїть';
  if (s.by === 'map' && s.spot) return 'зупинився ' + beside(s.spot);
  const at = AT[s.room ?? 'other_indoor'] ?? AT.other_indoor!, full = here && s.spot?.kind === 'fuel' && s.room === 'gas_station' ? at + named(s.spot) : at;
  const does = s.act === 'eating' ? 'їсть' : s.act === 'phone' ? 'сидить у телефоні' : s.act === 'talking' ? 'розмовляє' : s.act === 'drinking' || s.act === 'resting' || s.act === 'sleeping' ? 'відпочиває' : '';
  return does ? join(does, full) : JUST[s.room ?? 'other_indoor'] ?? join('зараз', full);
}

const WAITS = 45 * 6e4;
/** The same for the LED board, longest first: the board takes the first that fits. still: ms without moving */
export function boardDeed(s: Scene, still: number, kmh: number | null): string[] {
  const t = still >= 36e5 ? `${Math.floor(still / 36e5)} год` : span(still);
  if (s.doing === 'car') return s.by === 'phone' && kmh != null ? [`у машині, ${Math.round(kmh)} км/год`] : ['зараз у машині'];
  if (s.doing === 'walk') return ['іде пішки'];
  if (s.doing === 'stand') return [s.act === 'waiting' || (s.by === 'phone' && still < WAITS) ? 'чекає на машину' : s.by === 'phone' ? `стоїть уже ${t}` : 'зараз надворі'];
  if (s.by === 'map' && s.spot) return [`${BY[s.spot.kind]}, ${t}`, BY[s.spot.kind]];
  const d = deed(s);
  return [d, d.split(/ (?=(?:на|у|в) (?:заправці|магазині|кафе|вокзалі|готелі|гостях|теплі)$)/)[0]];
}
