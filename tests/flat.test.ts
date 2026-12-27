// He rents a flat: his phone is silent indoors, the service goes on repeating the speed of the last drive, and no map has a sign for the place. All places here are invented.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { about, boardDeed } from '../src/core/deed.ts';
import { judge, picture, type Signs } from '../src/core/doing.ts';
import { leftover } from '../src/core/pace.ts';
import type { TrackPt } from '../src/core/track.ts';
import { where, type Advice, type Local, type Point, type Spot } from '../src/core/where.ts';
import { hear, type Heard } from '../src/core/words.ts';
import { reader, toEvent } from '../src/data/tracker.ts';
import { answer, stands, type Raw, type Sources } from '../server/now.ts';
import { query, spotsOf, type El } from '../server/osm.ts';
import { inFlat } from '../server/stay.ts';

const MIN = 6e4, HOUR = 36e5, NOW = Date.UTC(2027, 0, 14, 20), LAT = 61.5, LON = 15.25; // ten in the evening, local time 21:00
const report = (m: Record<string, unknown> = {}) => ({ location: { latitude: LAT, longitude: LON }, reportedAt: NOW - 5e3, speed: 21.03, heading: 44.9, activity: 'inVehicle', ...m });
const move = (d: ReturnType<typeof report>, before?: ReturnType<typeof report>) => { const e = toEvent(d, NOW, before); assert.equal(e.type, 'point'); return e.type === 'point' ? [e.raw.gpsKmh == null ? null : Math.round(e.raw.gpsKmh), e.raw.heading, e.raw.car, e.raw.still] : []; };

test('phone: a speed that is left over from the last drive does not count', () => {
  assert.deepEqual(move(report()), [76, 44.9, true, false], 'a real drive');
  assert.deepEqual(move(report({ activity: 'still' })), [null, null, false, true], 'the phone lies still');
  assert.deepEqual(move(report({ activity: 'still', speed: 0 })), [0, 44.9, false, true]); assert.deepEqual(move(report({ activity: 'still', speed: 0.6 })), [2, 44.9, false, true]);
  assert.deepEqual(move(report({ activity: 'walking' })), [null, null, false, false], 'nobody walks that fast'); assert.deepEqual(move(report({ activity: 'walking', speed: 1.4 })), [5, 44.9, false, false]);
  assert.deepEqual(move(report({ activity: undefined })), [76, 44.9, false, false], 'without a feeling the number is all there is');
  assert.equal(leftover({ speed: -1, activity: 'still' }), false); assert.equal(leftover({}), false);
});
test('phone: no drive gives exactly the same two numbers twice while the position stays behind', () => {
  const read = reader(), kmh = (d: ReturnType<typeof report> | null): number | null | string => { const e = read(d, NOW); return e.type === 'point' ? e.raw.gpsKmh && Math.round(e.raw.gpsKmh) : e.type; };
  const a = report({ reportedAt: NOW - 60e3 }), b = report({ reportedAt: NOW - 30e3 }), c = report({ reportedAt: NOW - 5e3, speed: 22.4, heading: 47 });
  assert.equal(kmh(a), 76); assert.equal(kmh(a), 76, 'the same report again'); assert.equal(kmh(b), null); assert.equal(kmh(b), null, 'also when it is read again'); assert.equal(kmh(c), 81); assert.equal(kmh(null), 'hidden');
  const gone = report({ reportedAt: NOW - 5e3, location: { latitude: LAT + 0.0055, longitude: LON } }); assert.equal(leftover(gone, b), false, 'six hundred metres in half a minute: a real drive'); assert.equal(leftover({ ...gone, reportedAt: b.reportedAt }, b), false);
});

const s = (kind: Spot['kind'], m: number, more: Partial<Spot> = {}): Spot => ({ kind, name: null, m, ...more }), known = s('flat', 0, { known: true });
const T = (h: number, min = 0): Local => ({ mo: 1, day: 14, wd: 3, min: h * 60 + min }), p = (h: number, quiet = 0): Point => ({ kmh: null, still: h * HOUR, fresh: quiet < 2 * MIN, quiet });
const heard = (words: Heard['words']): Heard => ({ from: 0, to: NOW, lines: 100, words });
const is = (l: Spot[], q: Point, t: Local | null, a?: Advice): string => { const v = where(l, q, t, a); return `${v.sure} ${v.spot?.kind ?? '-'} ${v.near.length}`; };
test('where: a house where people live counts only for a night or half a day', () => {
  const l = [s('flat', 4), s('cafe', 30), s('hotel', 120)];
  assert.equal(where(l, p(0.5), T(18)).spot?.kind, 'cafe', 'he stands at the road next to it'); assert.ok(where(l, p(0.5), T(18)).near.every((x) => x.kind !== 'flat'), 'and it is no place to name');
  assert.equal(is(l, p(5), T(2)), 'likely flat 0', 'the night'); assert.equal(is([s('flat', 40), s('cafe', 30)], p(5), T(2)).includes('flat'), false, 'forty metres away it is any house');
  assert.equal(where([s('flat', 4), s('burger', 10, { hours: '24/7' })], p(3), T(2), { heard: heard({ food: 4 }) }).spot?.kind, 'burger', 'the chat sees him eat');
});
test('where: the chat, or somebody who knows', () => {
  assert.equal(is([s('flat', 0), s('cafe', 20)], p(0.5), T(18), { heard: heard({ flat: 3 }) }), 'yes flat 0'); assert.equal(is([s('flat', 0), s('cafe', 20)], p(0.5), T(18), { heard: heard({ flat: 2 }) }).includes('flat'), false, 'two may be joking');
  assert.equal(is([known, s('cafe', 5, { hours: '24/7' }), s('hotel', 3)], p(0.1), T(18)), 'yes flat 0', 'nothing around him is named');
});
test('where: from eleven in the morning on it takes a sign of life', () => {
  assert.equal(is([known], p(17, 17 * HOUR), T(10, 59)), 'yes flat 0'); assert.equal(is([known], p(17.1, 17 * HOUR), T(11, 5)), 'no - 0', 'his phone is silent since the evening');
  assert.equal(is([known], p(17.1, 10 * MIN), T(11, 5)), 'yes flat 0', 'his phone has just answered from there'); assert.equal(is([known], p(17.1, 17 * HOUR), T(11, 5), { indoors: true }), 'yes flat 0', 'one sees the room');
  assert.equal(is([known], p(6, 6 * HOUR), T(12)), 'yes flat 0', 'he came at six in the morning'); assert.equal(is([s('flat', 4), s('cafe', 30)], p(17.1, 17 * HOUR), T(11, 5)), 'no - 0', 'and the café next door is not guessed instead');
});

const signs = (m: Partial<Signs> = {}): Signs => ({ now: NOW, car: false, kmh: null, fresh: false, still: 20 * MIN, place: { sure: 'yes', spot: known, near: [], among: [known], told: 0, at: 0 }, ...m });
const says = (m?: Partial<Signs>): string => { const j = judge(signs(m)); return `${j.doing} ${j.room} ${j.late}: ${about(j).replace(/\u00a0/g, ' ')}`; };
test('doing: he is in a flat, also while his phone is silent', () => {
  assert.equal(says(), 'rest flat false: Юра відпочиває у квартирі'); assert.equal(says({ still: 4 * MIN, rode: NOW - 6 * MIN }), 'rest flat false: Юра відпочиває у квартирі', 'known at once, not after ten minutes');
  assert.equal(says({ place: { sure: 'likely', spot: s('flat', 4), near: [], among: [s('flat', 4)], told: 0, at: 0 }, still: 5 * HOUR }), 'rest flat false: Юра, схоже, у квартирі');
  assert.equal(says({ shot: { at: NOW - MIN, inside: true, desk: true } }), 'rest flat false: Юра сидить за ноутбуком у квартирі'); assert.equal(says({ shot: { at: NOW - MIN, inside: false, desk: false }, day: true }).startsWith('stand null'), true, 'the picture shows daylight');
  assert.equal(says({ gone: { at: NOW - MIN, to: 'bath' } }), 'rest flat false: Юра відпочиває у квартирі', 'what he does at home is nobody\'s business');
  assert.equal(says({ fresh: true, car: true, kmh: 70 }), 'car car false: Юра в машині'); assert.equal(says({ place: { sure: 'no', spot: null, near: [], among: [], told: 0, at: 0 }, still: 18 * HOUR }), 'stand null true: Де Юра зараз, невідомо');
  const b = boardDeed(judge(signs()), 20 * MIN, null); assert.ok(b.length && b.every((x) => /у квартирі/.test(x)), b.join('|'));
});
test('picture: until the 3D figure is there he sits at his laptop at home, not at a table of a café', () => {
  assert.equal(picture(judge(signs()), 20 * MIN), 'yura-flat'); assert.equal(picture(judge(signs({ place: { sure: 'yes', spot: s('cafe', 5), near: [], among: [s('cafe', 5)], told: 0, at: 0 } })), 20 * MIN), 'yura-rest');
});
test('words: a flat in the chat, and advice about one', () => {
  for (const t of ['юра в квартирі', 'гарна квартира', 'це аірбнб?', 'airbnb топ', 'він в апартаментах', 'помешкання норм']) assert.deepEqual(hear(t), ['flat'], t);
  for (const t of ['зніми квартиру', 'краще орендуй апартаменти', 'сними квартиру', 'квартал темний', 'треба квартиру']) assert.deepEqual(hear(t), [], t);
});

const K = Math.cos((LAT * Math.PI) / 180), box = (r: number, tags: Record<string, string>): El => ({ type: 'way', tags, geometry: [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]].map(([x, y]) => ({ lat: LAT + y / 111320, lon: LON + x / (111320 * K) })) });
test('osm: a house where people live, without its name', () => {
  const l = spotsOf([box(12, { building: 'apartments', name: 'Invented House' })], LAT, LON); assert.equal(l.length, 1); assert.equal(l[0].kind, 'flat'); assert.equal(l[0].m, 0); assert.equal(l[0].name, null);
  assert.deepEqual(spotsOf([box(12, { building: 'yes' }), box(12, { building: 'retail' })], LAT, LON), []); assert.equal(spotsOf([box(12, { building: 'apartments', amenity: 'cafe', name: 'Kafé' })], LAT, LON)[0].kind, 'cafe'); assert.match(query(LAT, LON), /around:90,[\d.,]+\)\[building~/);
});
const raw: Raw = { lat: LAT, lon: LON, at: NOW - 20 * MIN, kmh: null, heading: null, alt: null, car: false, still: true }, cafe: Spot = { kind: 'cafe', name: 'Kafé', m: 20, at: [LAT, LON] }, house: Spot = { kind: 'flat', name: null, m: 3, at: [LAT, LON] };
const from = (hours: number, spots: Spot[], words: Heard['words'], flat = false): Sources & { asked: string[] } => { const asked: string[] = []; return { asked, async phone() { return raw; }, async last() { return [LAT, LON, (NOW - hours * HOUR) / 1e3]; }, async tiles() { return 'x'; }, async place() { return null; }, async spots() { asked.push('spots'); return spots; }, async heard() { return heard(words); }, async flat() { return flat; } }; };
test('answer: where he lives does not leave the server: no house, no address, no neighbours', async () => {
  const a = from(0.4, [cafe, house], {}, true); assert.deepEqual((await answer(a, NOW)).spots, [{ kind: 'flat', name: null, m: 0, known: true }]); assert.deepEqual(a.asked, [], 'nobody is asked what stands there');
  assert.deepEqual((await answer(from(5, [cafe, house], {}), NOW)).spots, [{ kind: 'flat', name: null, m: 3 }], 'half a day at a house where people live'); assert.deepEqual((await answer(from(0.5, [cafe], { flat: 3 }), NOW)).spots, [{ kind: 'flat', name: null, m: 0 }], 'three people say so');
  assert.deepEqual((await answer(from(0.5, [cafe, house], {}), NOW)).spots, [cafe], 'a short stop next to one'); assert.equal((await answer(from(0.4, [], {}, true), NOW)).still, true);
});
test('stay: the word belongs to the place of that moment and ends with it', () => {
  const at = NOW - HOUR, trk = [[LAT - 1, LON, (at - 9 * HOUR) / 1e3], [LAT, LON, (at - MIN) / 1e3]] as TrackPt[], on = (lat: number, now = NOW, t = trk): boolean => inFlat(t, lat, LON, now, [at]);
  assert.equal(on(LAT), true); assert.equal(on(LAT + 0.0005), true, 'fifty metres are the same house'); assert.equal(on(LAT + 0.003), false, 'he has gone'); assert.equal(on(LAT - 1), false); assert.equal(on(LAT, at - 1), false, 'not before'); assert.equal(on(LAT, at + 49 * HOUR), false, 'not for ever'); assert.equal(on(LAT, NOW, []), false);
  assert.ok(stands(raw, NOW - 20 * MIN, NOW));
});
