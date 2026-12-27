// What Yura is doing. The phone tells how he moves, the map what stands around him, a look at his stream what he does there.
// Used by the page and by the server, so nothing here touches the browser.
const MIN = 6e4;

/** car: drives; walk: on foot; stand: at the road; rest: sits inside at a filling station, a shop, a café */
export type Doing = 'car' | 'walk' | 'stand' | 'rest';

/** the only answers a look at the stream can give */
export const ACTS = ['eating', 'drinking', 'resting', 'phone', 'talking', 'sleeping', 'shopping', 'walking', 'riding', 'waiting', 'unclear'] as const;
export const ROOMS = ['gas_station', 'shop', 'cafe', 'car', 'road', 'street', 'transport_station', 'hotel', 'home', 'other_indoor', 'unclear'] as const;
export type Act = (typeof ACTS)[number];
export type Room = (typeof ROOMS)[number];

/** at: when the picture was taken, unix ms; sure: 0..1 */
export interface Look { at: number; act: Act; room: Room; sure: number }
/** The nearest place on the map where people sit down; m: metres to it; at: its latitude and longitude */
export interface Spot { kind: 'fuel' | 'shop' | 'cafe' | 'hotel'; name: string | null; m: number; at?: [number, number] }

export const ACT_MS = 25 * MIN; // a picture tells what he does for this long
export const ROOM_MS = 75 * MIN; // and where he sits for this long, if he has not moved
export const RIDE_MS = 10 * MIN; // the phone fell silent on the way: he is still in the car for this long. In his record 14 of 19 such silences under ten minutes went on driving, of the 18 longer ones 5
export const REST_MS = 10 * MIN; // on the map alone he rests after standing this long next to a station or a shop
const SURE = 0.5;

const INSIDE: ReadonlySet<Room> = new Set<Room>(['gas_station', 'shop', 'cafe', 'transport_station', 'hotel', 'home', 'other_indoor']);
const CALM: ReadonlySet<Act> = new Set<Act>(['eating', 'drinking', 'resting', 'phone', 'talking', 'sleeping', 'shopping']);
export const inside = (r: Room | null): boolean => !!r && INSIDE.has(r);

/** Often the phone lies on a table and shows the ceiling. So several looks count together: the newest clear activity and the newest clear place. */
export function together(looks: Look[], now: number): Look | null {
  const l = looks.filter((x) => x.sure >= SURE && x.at <= now + MIN).sort((a, b) => b.at - a.at);
  const act = l.find((x) => x.act !== 'unclear' && now - x.at < ACT_MS), room = l.find((x) => x.room !== 'unclear' && now - x.at < ROOM_MS);
  if (!act && !room) return null;
  // he left the place after he was seen eating there
  const same = act && room && room.at > act.at && inside(room.room) !== inside(act.room) && act.room !== 'unclear' ? null : act;
  return { at: Math.max(same?.at ?? 0, room?.at ?? 0), act: same?.act ?? 'unclear', room: room?.room ?? same!.room, sure: Math.min(same?.sure ?? 1, room?.sure ?? 1) };
}

export interface Signs {
  now: number;
  /** what the phone says while its points are fresh: driving, km/h; null when there are no fresh points */
  car: boolean; kmh: number | null; fresh: boolean;
  /** ms since he last moved 100 m */
  still: number;
  spot: Spot | null; look: Look | null;
  /** it is night and the picture of his stream is dark: he is outside. When that was seen, unix ms */
  dark?: number | null;
  /** the last thing the phone has said is that he drives. When, unix ms */
  rode?: number | null;
}
/** by: who says so, 'none' when the phone is silent and nothing else tells. The page never claims more than that. at: when it was seen */
export interface Scene { doing: Doing; act: Act | null; room: Room | null; spot: Spot | null; by: 'phone' | 'stream' | 'map' | 'none'; at: number }

const REACH: Record<Spot['kind'], number> = { fuel: 130, shop: 70, cafe: 60, hotel: 50 };
export const close = (s: Spot | null): Spot | null => (s && s.m <= REACH[s.kind] ? s : null);
const ROOM: Record<Spot['kind'], Room> = { fuel: 'gas_station', shop: 'shop', cafe: 'cafe', hotel: 'hotel' };

export function judge(s: Signs): Scene {
  const spot = close(s.spot), out = (doing: Doing, by: Scene['by'], act: Act | null = null, room: Room | null = null, at = s.now): Scene => ({ doing, act, room, spot, by, at });
  if (s.fresh && s.car) return out('car', 'phone');
  // a look counts only while he is where he was looked at
  const l = s.look && s.look.sure >= SURE && s.now - s.look.at < ROOM_MS && s.look.at > s.now - s.still - 2 * MIN ? s.look : null;
  if (l) {
    const act = l.act !== 'unclear' && s.now - l.at < ACT_MS ? l.act : null;
    // the stream shows walls, the map tells which house it is
    const room = l.room === 'other_indoor' && spot && spot.kind !== 'hotel' ? ROOM[spot.kind] : l.room;
    if ((l.room === 'car' || act === 'riding') && s.now - l.at < ACT_MS) return out('car', 'stream', act, 'car', l.at);
    if (act === 'walking' && !inside(room)) return out('walk', 'stream', act, room, l.at);
    if (act === 'waiting' && room === 'gas_station') return out('stand', 'stream', act, room, l.at); // between the pumps, not at a table
    if (inside(room)) return out('rest', 'stream', act && CALM.has(act) ? act : null, room, l.at);
    if ((room === 'road' || room === 'street') && s.now - l.at < ACT_MS) return out(s.fresh && (s.kmh ?? 0) > 1.5 ? 'walk' : 'stand', 'stream', act, room, l.at);
  }
  if (s.rode && s.now - s.rode < RIDE_MS) return out('car', 'none', null, 'car', s.rode);
  // indoors the position jumps about: somebody who has not left a place for minutes does not walk
  if (s.fresh && (s.kmh ?? 0) > 1.5 && !(spot && s.still > 5 * MIN && !s.dark)) return out('walk', 'phone');
  if (spot && spot.kind !== 'hotel' && s.still >= REST_MS) return s.dark ? out('stand', 'stream', null, null, s.dark) : out('rest', 'map', null, ROOM[spot.kind]);
  return out('stand', s.fresh ? 'phone' : 'none');
}

/** He lifts his thumb and his sign only while he really waits for a car: the stream shows it, or his phone tells that he stopped less than 45 minutes ago. When it is silent nobody knows. */
export const hitches = (s: Pick<Scene, 'act' | 'by'>, still: number): boolean => s.act === 'waiting' || (s.by === 'phone' && still < 45 * MIN);
/** The ready picture that shows the same as the 3D figure. */
export const picture = (s: Scene, still: number): 'car-34' | 'yura-rest' | 'yura-hitch' | 'yura-stand' => (s.doing === 'car' ? 'car-34' : s.doing === 'rest' ? 'yura-rest' : s.doing === 'stand' && hitches(s, still) ? 'yura-hitch' : 'yura-stand');
