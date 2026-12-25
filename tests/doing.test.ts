import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, ROOMS, judge, picture, together, type Look, type Signs, type Spot } from '../src/core/doing.ts';
import { boardDeed, deed } from '../src/core/deed.ts';

const MIN = 6e4, NOW = 1_800_000_000_000;
const fuel: Spot = { kind: 'fuel', name: 'Circle K', m: 96 };
const seen = (ago: number, act: Look['act'], room: Look['room'], sure = 0.9): Look => ({ at: NOW - ago * MIN, act, room, sure });
const signs = (s: Partial<Signs>): Signs => ({ now: NOW, car: false, kmh: 0, fresh: true, still: 0, spot: null, look: null, ...s });
const says = (s: Partial<Signs>) => { const j = judge(signs(s)); return `${j.doing} ${j.by}: ${deed(j, s.fresh ?? true)}`.replace(/\u00a0/g, ' '); };

test('doing: his phone alone', () => {
  assert.equal(says({ car: true, kmh: 90 }), 'car phone: в машині');
  assert.equal(says({ kmh: 4 }), 'walk phone: йде пішки');
  assert.equal(says({ still: 20 * MIN }), 'stand phone: стоїть');
  assert.equal(says({ fresh: false, kmh: null, still: 20 * MIN }), 'stand none: стоїть', 'a silent phone tells nothing');
});
test('doing: next to a filling station he rests after ten minutes, not when he passes it', () => {
  assert.equal(says({ spot: fuel, still: 4 * MIN }), 'stand phone: стоїть');
  assert.equal(says({ spot: fuel, still: 12 * MIN }), 'rest map: зупинився біля заправки Circle K');
  assert.equal(says({ spot: fuel, still: 12 * MIN, kmh: 3 }), 'rest map: зупинився біля заправки Circle K', 'indoors the position jumps about');
  assert.equal(says({ spot: fuel, still: 12 * MIN, car: true, kmh: 60 }), 'car phone: в машині');
  assert.equal(says({ spot: { ...fuel, m: 400 }, still: 12 * MIN }), 'stand phone: стоїть', 'too far to be there');
  assert.equal(says({ spot: { kind: 'hotel', name: null, m: 10 }, still: 90 * MIN }), 'stand phone: стоїть', 'nobody is told that he may be in a hotel');
  assert.equal(says({ spot: fuel, still: 50 * MIN, fresh: false, kmh: null }), 'rest map: зупинився біля заправки Circle K', 'the last thing that is known');
});
test('doing: the stream tells what the phone cannot', () => {
  assert.equal(says({ spot: fuel, still: 30 * MIN, look: seen(3, 'eating', 'gas_station') }), 'rest stream: їсть на заправці Circle K');
  assert.equal(says({ spot: fuel, still: 30 * MIN, look: seen(3, 'eating', 'other_indoor') }), 'rest stream: їсть на заправці Circle K', 'walls in the picture, the station on the map');
  assert.equal(says({ fresh: false, kmh: null, spot: fuel, still: 50 * MIN, look: seen(4, 'walking', 'street') }), 'walk stream: йде пішки', 'he has left the station');
  assert.equal(says({ fresh: false, kmh: null, spot: fuel, still: 50 * MIN, look: seen(4, 'riding', 'car') }), 'car stream: в машині');
  assert.equal(says({ still: 20 * MIN, look: seen(4, 'waiting', 'road') }), 'stand stream: чекає на машину');
  assert.equal(says({ still: 60 * MIN, look: seen(40, 'eating', 'gas_station') }), 'rest stream: зараз на заправці', 'after 25 minutes nobody knows whether he still eats');
  assert.equal(says({ still: 2 * MIN, kmh: 4, look: seen(20, 'eating', 'gas_station') }), 'walk phone: йде пішки', 'he has gone on since then');
  assert.equal(says({ car: true, kmh: 80, look: seen(1, 'eating', 'gas_station') }), 'car phone: в машині', 'a phone that moves is right');
  assert.equal(says({ still: 60 * MIN, look: seen(3, 'eating', 'gas_station', 0.3) }), 'stand phone: стоїть', 'a guess is not told');
});
test('doing: the phone falls silent on the way', () => {
  const ride = (min: number) => ({ fresh: false, kmh: null, still: min * MIN, rode: NOW - min * MIN });
  assert.equal(says({ ...ride(4) }), 'car none: в машині'); assert.equal(says({ ...ride(2), fresh: true }), 'car none: в машині', 'a visitor who comes two minutes after the last point');
  assert.equal(says({ ...ride(11) }), 'stand none: стоїть', 'by now he has mostly arrived');
  assert.equal(says({ ...ride(12), spot: fuel }), 'rest map: зупинився біля заправки Circle K');
  assert.equal(says({ ...ride(3), look: seen(20, 'eating', 'gas_station') }), 'car none: в машині', 'he ate before he got in');
  assert.equal(says({ ...ride(5), look: seen(1, 'waiting', 'road') }), 'stand stream: чекає на машину', 'he has got out again');
  assert.equal(picture(judge(signs(ride(4))), 4 * MIN), 'car-34', 'no sign in his hands on the way');
});
test('doing: at night a dark picture of the stream puts him outside', () => {
  const night = { spot: fuel, still: 90 * MIN, dark: NOW - 3 * MIN };
  assert.equal(says({ ...night, fresh: false, kmh: null }), 'stand stream: зараз надворі', 'the map alone would seat him at a table');
  assert.equal(says(night), 'stand stream: зараз надворі');
  assert.equal(says({ ...night, kmh: 4 }), 'walk phone: йде пішки', 'outside the position does not jump about');
  assert.equal(says({ ...night, dark: null }), 'rest map: зупинився біля заправки Circle K');
  assert.equal(says({ ...night, look: seen(2, 'eating', 'gas_station') }), 'rest stream: їсть на заправці Circle K', 'who has looked knows better');
  assert.equal(says({ dark: NOW, fresh: false, kmh: null, still: 50 * MIN }), 'stand none: стоїть', 'far from any house a dark picture says nothing new');
  assert.equal(says({ spot: fuel, still: 30 * MIN, look: seen(3, 'waiting', 'gas_station') }), 'stand stream: чекає на машину', 'between the pumps, not at a table');
});
test('doing: several looks together, a ceiling says nothing new', () => {
  assert.deepEqual(together([seen(12, 'eating', 'gas_station'), seen(2, 'unclear', 'unclear', 0.9)], NOW), { at: NOW - 12 * MIN, act: 'eating', room: 'gas_station', sure: 0.9 });
  assert.equal(together([seen(12, 'eating', 'gas_station'), seen(2, 'unclear', 'street')], NOW)?.act, 'unclear', 'he is outside again');
  assert.equal(together([seen(12, 'eating', 'gas_station'), seen(2, 'walking', 'street')], NOW)?.room, 'street');
  assert.equal(together([seen(90, 'eating', 'gas_station')], NOW), null, 'too old');
  assert.equal(together([seen(-5, 'eating', 'gas_station')], NOW), null, 'from the future');
  assert.equal(together([], NOW), null);
});
test('picture: his sign is up only while he really waits for a car', () => {
  const shows = (s: Partial<Signs>) => picture(judge(signs(s)), s.still ?? 0);
  assert.equal(shows({ still: 20 * MIN }), 'yura-hitch', 'his phone tells that he has just stopped at the road');
  assert.equal(shows({ still: 50 * MIN }), 'yura-stand', 'nobody lifts a thumb for an hour');
  assert.equal(shows({ still: 50 * MIN, look: seen(3, 'waiting', 'road') }), 'yura-hitch', 'the stream shows him waiting');
  assert.equal(shows({ fresh: false, kmh: null, still: 20 * MIN }), 'yura-stand', 'a silent phone tells nothing');
  assert.equal(shows({ still: 20 * MIN, spot: fuel }), 'yura-rest');
  assert.equal(shows({ still: 5 * MIN, look: seen(3, 'eating', 'gas_station') }), 'yura-rest');
  assert.equal(shows({ car: true, kmh: 90 }), 'car-34'); assert.equal(shows({ kmh: 4 }), 'yura-stand');
});
test('deed: every answer has words, sleep is not told, and a line for the board', () => {
  for (const act of ACTS) for (const room of ROOMS) {
    const j = judge(signs({ still: 30 * MIN, fresh: false, kmh: null, look: seen(2, act, room) })), t = deed(j);
    assert.match(t, /^[а-яіїєґ’ ]+$/i, `${act} ${room}: ${t}`);
    assert.doesNotMatch(t, /спить|спит/i);
    assert.doesNotMatch(t, /[аеєиіїоуюя] у (?![вф])|[бвгджзйклмнпрстфхцчшщь] в /i, t);
    assert.ok(boardDeed(j, 30 * MIN, null).every((x) => x.length > 3), `${act} ${room}`);
  }
  assert.deepEqual(boardDeed(judge(signs({ spot: fuel, still: 134 * MIN })), 134 * MIN, 0), ['біля заправки, 2 год', 'біля заправки']);
  assert.deepEqual(boardDeed(judge(signs({ still: 20 * MIN })), 20 * MIN, 0), ['чекає на машину']);
  assert.deepEqual(boardDeed(judge(signs({ still: 130 * MIN })), 130 * MIN, 0), ['стоїть уже 2 год']);
  assert.deepEqual(boardDeed(judge(signs({ look: seen(1, 'phone', 'gas_station'), still: 9 * MIN })), 9 * MIN, 0), ['сидить у телефоні на заправці', 'сидить у телефоні']);
});
