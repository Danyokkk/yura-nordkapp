// What Yura is doing. His phone tells how he moves, the map what stands around him, and his stream may confirm it.
// Used by the page and by the server, so nothing here touches the browser.
import type { Kind, Spot, Sure, Verdict } from './where.ts';
export type { Kind, Spot, Sure, Verdict };
const MIN = 6e4;

/** car: drives; walk: on foot; stand: outside, at the road; rest: inside, at a table or in a room */
export type Doing = 'car' | 'walk' | 'stand' | 'rest';
/** what is known beyond that. eating: only how the drawn figure passes the time in a place with food, no words say it */
export const ACTS = ['laptop', 'waiting', 'wc', 'bath', 'eating', 'talking', 'sleeping'] as const;
export const ROOMS = ['gas_station', 'burger', 'cafe', 'shop', 'hotel', 'flat', 'transport_station', 'bathroom', 'other_indoor', 'car'] as const;
export type Act = (typeof ACTS)[number];
export type Room = (typeof ROOMS)[number];

export const RIDE_MS = 10 * MIN; // the phone fell silent on the way: he is still in the car for this long. In his record 14 of 19 such silences under ten minutes went on driving, of the 18 longer ones 5
export const REST_MS = 10 * MIN; // on the map alone he sits somewhere after standing this long next to it
export const NAME_MS = 3 * MIN; // and has stopped there after this long: shorter is a crossing or a jam
export const SHOT_MS = 14 * MIN; // a picture of the stream counts this long, a new one comes every five minutes
const HITCH_MS = 3 * 60 * MIN;

/** the newest picture of his stream, read by picture.ts */
export interface Shot { at: number; inside: boolean | null; desk: boolean; pause?: boolean }
/** His stream shows the same lit room for a long time, see server/watch.ts. since: from when on, at: the newest picture, unix ms; sure: for three quarters of an hour */
export interface Doze { since: number; at: number; sure: boolean }
/** a picture counts only while he is where it was taken */
export const counts = (p: Shot | null | undefined, now: number, still: number): p is Shot => !!p && now - p.at < SHOT_MS && p.at > now - still - 2 * MIN;

export interface Signs {
  now: number;
  /** what the phone says while its points are fresh: driving, km/h; null when there are no fresh points */
  car: boolean; kmh: number | null; fresh: boolean;
  /** ms since he last moved 100 m */
  still: number;
  /** the last thing the phone has said is that he drives. When, unix ms */
  rode?: number | null;
  /** which place on the map he is at, see where.ts */
  place?: Verdict | null;
  /** the newest picture of his stream that tells something, see picture.ts */
  shot?: Shot | null;
  /** several people in the chat say that he has gone there for a moment; when, unix ms */
  gone?: { at: number; to: 'wc' | 'bath' } | null;
  /** he lies still in front of his camera; counts only in a hotel or a flat */
  sleep?: Doze | null;
  /** it is light outside */
  day?: boolean;
}
/** by: who says so, 'none' when the phone is silent and nothing else tells. The page never claims more than that. at: when it was seen */
export interface Scene {
  doing: Doing; act: Act | null; room: Room | null; by: 'phone' | 'stream' | 'map' | 'none'; at: number;
  /** the place, how sure it is, the two or three it may be, and then a sight right at his point */
  spot: Spot | null; sure: Sure; among: Spot[]; mark?: Spot;
  /** not the picture but people in the chat have told it */
  chat: boolean;
  /** the phone is silent and the stream tells nothing newer: this is where he was seen last, nobody knows where he is now */
  late: boolean;
  /** that he sleeps is likely, not certain */
  seems?: boolean;
  /** his journey is over: on the way home he holds no sign to Nordkapp */
  over?: boolean;
}

const ROOM: Partial<Record<Kind, Room>> = { fuel: 'gas_station', burger: 'burger', cafe: 'cafe', shop: 'shop', hotel: 'hotel', flat: 'flat', station: 'transport_station' };
export const roomOf = (k: Kind): Room | null => ROOM[k] ?? null;

export function judge(s: Signs): Scene {
  const v = s.place && s.place.sure !== 'no' && s.still >= NAME_MS ? s.place : null, spot = v?.spot ?? null, room = spot ? roomOf(spot.kind) : null, flat = room === 'flat';
  const out = (doing: Doing, by: Scene['by'], act: Act | null = null, r: Room | null = null, at = s.now, is = v): Scene => ({ doing, act, room: r, by, at, spot: is?.spot ?? null, sure: is?.sure ?? 'no', among: is?.among ?? [], ...(is?.mark && { mark: is.mark }), chat: false, late: !s.fresh && by !== 'stream' && is?.spot?.kind !== 'flat' /* where.ts says a flat only while he can be taken to be there */ });
  if (s.fresh && s.car) return out('car', 'phone', null, 'car', s.now, null);
  const p = counts(s.shot, s.now, s.still) ? s.shot : null;
  const named = !!room && (v?.told ?? 0) >= 3, inside = p?.inside ?? (named ? true : null), seen = p?.at ?? (named ? v!.at : s.now); // several people name the house he sits in
  if (s.rode && s.now - s.rode < RIDE_MS && !inside && !spot?.known) return out('car', 'none', null, 'car', s.rode, null);
  if (s.sleep && v && (flat || room === 'hotel') && !p?.desk) return { ...out('rest', 'stream', 'sleeping', room, s.sleep.at), seems: !s.sleep.sure || v.sure !== 'yes' };
  // indoors the position jumps about: somebody who has not left a place for minutes does not walk
  if (s.fresh && (s.kmh ?? 0) > 1.5 && !inside && !(room && s.still > 5 * MIN && inside == null)) return out('walk', 'phone');
  if (inside === false) return out('stand', 'stream', s.day && s.still < HITCH_MS ? 'waiting' : null, null, seen);
  if (spot && (s.still >= REST_MS || inside || spot.known)) {
    if (s.gone && s.now - s.gone.at < 6 * MIN && room && !flat) return { ...out('rest', 'stream', s.gone.to, 'bathroom', s.gone.at), chat: true };
    if (inside && room) return { ...out('rest', 'stream', p?.desk ? 'laptop' : null, room, seen), chat: p?.inside == null };
    // by day he mostly stands in front of a filling station and looks for a car (18 pictures of 30), at night he mostly sits inside (55 of 75)
    if (!inside) return !room || (spot.kind === 'fuel' && (s.day || spot.staff === false)) ? out('stand', 'map') : out('rest', 'map', null, room);
  }
  if (inside) return out('rest', 'stream', p?.desk ? 'laptop' : null, 'other_indoor', seen);
  return out('stand', s.fresh ? 'phone' : 'none');
}

/** He lifts his thumb and his sign only while he really waits for a car: the stream shows it, or his phone tells that he stopped less than 45 minutes ago. When it is silent nobody knows. */
export const hitches = (s: Pick<Scene, 'act' | 'by' | 'over'>, still: number): boolean => !s.over && (s.act === 'waiting' || (s.by === 'phone' && still < 45 * MIN));
/** The ready picture that shows the same as the 3D figure. */
export const picture = (s: Scene, still: number): 'car-34' | 'yura-sleep' | 'yura-flat' | 'yura-hotel' | 'yura-rest' | 'yura-hitch' | 'yura-stand' => (s.doing === 'car' ? 'car-34' : s.doing === 'rest' ? (s.act === 'sleeping' ? 'yura-sleep' : s.room === 'flat' || s.room === 'hotel' ? `yura-${s.room}` : 'yura-rest') : s.doing === 'stand' && hitches(s, still) ? 'yura-hitch' : 'yura-stand');
/** its file, the small one for the map */
export const portrait = (n: ReturnType<typeof picture>): string => `/img/${n}${n === 'car-34' ? '' : '-s'}.webp`;
