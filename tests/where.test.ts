import { test } from 'node:test';
import assert from 'node:assert/strict';
import { local, open, told, unmanned, where, type Local, type Spot } from '../src/core/where.ts';
import type { Heard } from '../src/core/words.ts';

const HOUR = 36e5, T = (day: number, h: number, min = 0, mo = 12, wd = day % 7): Local => ({ mo, day, wd, min: h * 60 + min }); // December 2026: the 1st is a Tuesday
const s = (kind: Spot['kind'], name: string | null, m: number, more: Partial<Spot> = {}): Spot => ({ kind, name, m, ...more });
const heard = (words: Heard['words']): Heard => ({ from: 0, to: 1, lines: 100, words });
const still = (h: number, kmh: number | null = 0, fresh = true) => ({ kmh, still: h * HOUR, fresh });
/** the places around a retail park, measured from a point that was sent on the move: he sat in the burger place 138 m away */
const PARK = [s('fuel', 'St1', 89, { staff: false }), s('burger', 'Max', 117, { hours: 'Mo-Su 10:00-24:00' }), s('burger', 'McDonald\'s', 138, { hours: 'Mo-Fr 07:00-24:00; Sa-Su 09:00-24:00' }), s('fuel', 'Circle K', 139), s('hotel', 'Hotell Exempel', 204, { hours: '24/7' }), s('stop', 'Storheden', 60)];

test('opening hours as people write them', () => {
  const week = 'Mo-Fr 07:00-24:00; Sa 09:00-01:00; Su off; Dec 24 10:00-14:00; Dec 25-26 off';
  assert.equal(open(week, T(21, 8)), true, 'Monday'); assert.equal(open(week, T(21, 6)), false);
  assert.equal(open(week, T(20, 0, 30)), true, 'still open from Saturday'); assert.equal(open(week, T(20, 12)), false, 'Sunday');
  assert.equal(open(week, T(24, 12)), true); assert.equal(open(week, T(24, 18)), false, 'Christmas Eve'); assert.equal(open(week, T(25, 12)), false);
  assert.equal(open('24/7', T(25, 3)), true); assert.equal(open('Mo-Su 06:00-22:00', T(3, 23)), false); assert.equal(open('08:00+', T(3, 23)), true);
  for (const h of [undefined, '', 'by appointment', 'sunrise-sunset']) assert.equal(open(h, T(3, 12)), null, `${h}`);
  assert.deepEqual(local(Date.UTC(2026, 11, 26, 23, 30), 'Europe/Stockholm'), { mo: 12, day: 27, wd: 6, min: 30 });
});
test('where: one place next to him is a fact, a neighbour makes it a choice', () => {
  const a = where([s('fuel', 'Circle K', 12)], still(0.5), null); assert.equal(a.sure, 'yes'); assert.equal(a.spot?.name, 'Circle K');
  const b = where([s('fuel', 'BP', 45), s('burger', 'McDonald\'s', 60)], still(0.5), null); assert.equal(b.sure, 'open'); assert.equal(b.among.length, 2);
  assert.equal(where([], still(1), null).sure, 'no'); assert.equal(where([s('fuel', 'Circle K', 340)], still(1), null).sure, 'no', 'too far');
  assert.equal(where([s('fuel', 'St1', 10, { staff: false })], still(1), null).sure, 'no', 'pumps without a room are no place to stay');
});
test('where: a point that was sent on the way is no fact', () => {
  assert.notEqual(where([s('fuel', 'Circle K', 30)], still(1, 90, false), null).sure, 'yes');
  assert.equal(where([s('fuel', 'Circle K', 30)], still(1, 110, false), null).sure, 'open');
});
test('where: the chat settles what the map leaves open, and only what stands there', () => {
  const p = still(3, 21, false), t = T(27, 1), v = where(PARK, p, t);
  assert.equal(v.sure, 'open'); assert.ok(v.among.some((x) => x.name === 'McDonald\'s')); assert.ok(!v.among.some((x) => x.name === 'St1'), 'nobody can sit there');
  const one = where(PARK, p, t, { heard: heard({ mcdonalds: 1 }) }); assert.equal(one.spot?.name, 'McDonald\'s'); assert.equal(one.sure, 'likely');
  const three = where(PARK, p, t, { heard: heard({ mcdonalds: 3 }) }); assert.equal(three.sure, 'yes'); assert.equal(three.told, 3);
  assert.equal(where(PARK, p, t, { heard: heard({ ikea: 9, burgerking: 5 }) }).sure, 'open', 'there is no such house');
  assert.deepEqual(told(PARK[1], heard({ food: 4 })), { name: 0, kind: 4 });
});
test('where: a hotel wins only over a long night', () => {
  const l = [s('hotel', 'Hotell Exempel', 25), s('cafe', 'Kafé', 30)];
  assert.equal(where(l, still(6), T(3, 2)).spot?.kind, 'hotel'); assert.equal(where(l, still(0.5), T(3, 13)).spot?.kind, 'cafe');
});
test('where: a lit room rules out what is outside', () => {
  const l = [s('stop', 'Torget', 5), s('cafe', 'Kafé', 60)]; assert.equal(where(l, still(0.3), null, { indoors: true }).spot?.kind, 'cafe');
});
test('stations without staff', () => {
  for (const n of ['St1', 'Tanka', 'INGO', 'Circle K Automat', 'OKQ8 Minipris', 'Uno-X']) assert.ok(unmanned(n), n);
  for (const n of ['Circle K', 'Shell', 'St1 Helmisimpukka', 'WOG', 'Neste K', null]) assert.ok(!unmanned(n), `${n}`);
});
