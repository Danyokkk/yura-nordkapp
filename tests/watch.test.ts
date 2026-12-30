// Does he sleep? Only plain numbers of the preview picture decide it: the reader of its blocks, the comparison of two pictures, and what the page says then.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { about, boardDeed } from '../src/core/deed.ts';
import { judge, picture, type Doze, type Shot, type Signs } from '../src/core/doing.ts';
import type { Kind, Spot, Sure } from '../src/core/where.ts';
import { GAPS, LETTERS } from '../src/data/picture.ts';
import { answer, type Sources } from '../server/now.ts';
import { shrink, type Small } from '../server/peek.ts';
import { dozes, fit, looks, next, same, view, type View, type Watch } from '../server/watch.ts';

const MIN = 6e4, NOW = 1_800_000_000_000, LAT = 61.5, LON = 15.25; // an invented place
const bytes = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, 'base64'));
/** 48 × 32 pixels: red, green and blue above, white and black below; with full colours and with halved ones */
const FULL = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAgADADAREAAhEBAxEB/8QAGAABAQEBAQAAAAAAAAAAAAAAAAgGBQT/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAGAEBAQEBAQAAAAAAAAAAAAAAAAcFAwb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwDPMVQQHTdEQAZ9VG4A9qTqmA6boiADPqo3AFEPAtIABJAAAK3AABJAAAP/2Q==';
const HALF = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAgADADASIAAhEBAxEB/8QAFwABAQEBAAAAAAAAAAAAAAAAAAgGBf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAYAQADAQEAAAAAAAAAAAAAAAAABQcDBv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AM8ASqC6YDREGfAVQ8UQA4EyEkK3SQAAAP/Z';
test('peek: the mean colour of every block of a JPEG', () => {
  for (const f of [FULL, HALF]) {
    const s = shrink(bytes(f))!; assert.deepEqual([s.w, s.h], [6, 4]); const at = (x: number, y: number): number[] => [...s.px.subarray((y * s.w + x) * 3, (y * s.w + x) * 3 + 3)];
    for (const [x, y, c] of [[0, 0, [200, 40, 30]], [3, 1, [30, 160, 60]], [5, 0, [40, 60, 210]], [0, 3, [240, 240, 240]], [5, 3, [12, 12, 12]]] as [number, number, number[]][]) at(x, y).forEach((v, i) => assert.ok(Math.abs(v - c[i]) <= 6, `${x} ${y}: ${at(x, y)}`));
  }
});
test('peek: other files say nothing and do no harm', () => {
  assert.equal(shrink(new Uint8Array(0)), null); assert.equal(shrink(new Uint8Array([1, 2, 3])), null); assert.equal(shrink(bytes('iVBORw0KGgoAAAANSUhEUg==')), null, 'a PNG');
  const b = bytes(FULL); for (let n = 2; n < b.length; n += 7) shrink(b.subarray(0, n)); // cut off anywhere
  const odd = b.slice(); for (let i = 330; i < odd.length - 2; i++) odd[i] = (odd[i] * 31 + i) & 255; shrink(odd);
});

/** a room of 240 × 135 fields: a wall, a lamp, a bed; lie moves the one who lies there, light makes all of it brighter, front: somebody stands before the camera, that far from the left */
const room = (lie = 0, light = 1, card = false, front = -1): Small => {
  const w = 240, h = 135, px = new Uint8ClampedArray(w * h * 3), put = (x: number, y: number, c: number[]): void => { for (let i = 0; i < 3; i++) px[(y * w + x) * 3 + i] = c[i] * light; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, front >= 0 && x > front && x < front + 70 && y > 15 ? [205, 70, 40] : x > 180 && y < 60 ? [225, 200, 150] : y > 80 && x > 60 + lie && x < 170 + lie && y < 105 ? [120, 110, 100] : y > 90 ? [70, 55, 45] : [100, 88, 70]);
  if (card) for (const [l, v] of [[LETTERS, 235], [GAPS, 60]] as [number[], number][]) for (const k of l) { const X = 50 + (k % 122), Y = 100 + Math.floor(k / 122); for (let y = Math.floor((Y * h) / 124); y <= Math.ceil((Y * h) / 124); y++) for (let x = Math.floor((X * w) / 220); x <= Math.ceil((X * w) / 220); x++) put(x, y, [v, v, v]); }
  return { w, h, px };
};
const quiet = view(room()), turned = view(room(5)), up = view(room(0, 1, false, 60)), other = view(room(0, 0.6, false, 150));
/** pictures five minutes apart, one after the other */
const run = (l: View[], w: Watch | null = null, step = 5, from = NOW): Watch => l.reduce<Watch | null>((s, v, i) => next(s, v, from + i * step * MIN, LAT, LON), w)!;
const says = (w: Watch, now = w.at + MIN): string => { const z = dozes(w, LAT, LON, now); return z ? (z.sure ? 'sleeps' : 'seems') : '-'; };

test('watch: what one picture tells', () => {
  assert.equal(quiet.pause, false); assert.equal(quiet.desk, false); assert.ok(quiet.mean > 60 && quiet.mean < 130, `${quiet.mean}`); assert.equal(view(room(0, 1, true)).pause, true, 'the card for a broken line');
  const f = fit({ w: 2, h: 1, px: new Uint8ClampedArray([0, 0, 0, 200, 100, 50]) }, 4, 1); assert.deepEqual([f[0], f[12], f[13], f[3]], [0, 200, 100, 255]);
});
test('watch: the same room, also when he turns over or the light changes a little', () => {
  assert.ok(same(quiet.g, quiet.g)); assert.ok(same(quiet.g, turned.g)); assert.ok(same(quiet.g, view(room(0, 1.12)).g), 'a little brighter'); assert.equal(same(quiet.g, up.g), false, 'he stands before the camera'); assert.equal(same(quiet.g, other.g), false); assert.equal(same(up.g, other.g), false); assert.equal(same([], []), false);
});
test('watch: half an hour without a change, and only then', () => {
  const still = (n: number): Watch => run(Array.from({ length: n }, (_, i) => (i % 4 === 2 ? turned : quiet)));
  assert.equal(says(still(1)), '-'); assert.equal(says(still(5)), '-', 'twenty minutes'); assert.equal(says(still(6)), 'seems', 'twenty-five'); assert.equal(says(still(9)), 'seems'); assert.equal(says(still(10)), 'sleeps', 'three quarters of an hour');
  assert.equal(dozes(still(10), LAT, LON, NOW + 50 * MIN)!.since, NOW); assert.equal(says(run([quiet, quiet, quiet], null, 15)), 'seems', 'also when only the timer looks, every quarter of an hour');
  assert.equal(says(run([quiet, up, quiet, up, quiet, up, quiet, up])), '-', 'somebody who moves about'); assert.equal(says(run(Array.from({ length: 12 }, (_, i) => view(room(0, 1, false, i * 14))))), '-', 'little by little is a change too');
});
test('watch: by day an empty room looks the same, so the word stays a guess', () => {
  const long = (hours: number): string => says(run(Array(20).fill(quiet) as View[], null, 5, NOW + hours * 60 * MIN)); assert.equal(long(0), 'sleeps', 'nine in the morning'); assert.equal(long(5), 'seems', 'two in the afternoon'); assert.equal(long(14), 'sleeps', 'eleven at night');
});
test('watch: he wakes up', () => {
  const deep = run(Array(12).fill(quiet) as View[]), later = deep.at + 5 * MIN; assert.equal(says(deep), 'sleeps');
  assert.equal(says(run([up], deep, 5, later)), 'seems', 'one different picture is not yet the morning'); assert.equal(says(run([up, other], deep, 5, later)), '-', 'two are'); assert.equal(says(run([up, up], deep, 5, later)), 'sleeps', 'he lies on his other side'); assert.equal(says(run([{ ...quiet, desk: true }], deep, 5, later)), '-', 'he sits at his computer');
  const dark = view(room(0, 0.05)); assert.equal(says(run([dark, dark, dark, dark], deep, 5, later)), 'sleeps', 'the lamp goes out'); assert.equal(says(run(Array(12).fill(dark) as View[])), '-', 'but nobody is said to fall asleep in the dark');
});
test('watch: no picture, no word', () => {
  const deep = run(Array(12).fill(quiet) as View[]), card: View = { ...quiet, pause: true }; assert.equal(says(deep, deep.at + 39 * MIN), 'sleeps'); assert.equal(says(deep, deep.at + 41 * MIN), '-', 'the stream is off');
  const cut = run(Array(9).fill(card) as View[], deep, 5, deep.at + 5 * MIN); assert.equal(says(cut, deep.at + 46 * MIN), '-', 'the line is broken'); assert.equal(says(run(Array(12).fill(card) as View[])), '-', 'the card is no room'); assert.equal(next(deep, quiet, deep.at, LAT, LON), deep, 'the same picture once more');
  assert.equal(dozes(deep, LAT + 0.01, LON, deep.at), null, 'he has gone'); assert.equal(next(deep, quiet, deep.at + 5 * MIN, LAT + 0.01, LON).asleep, null); assert.equal(says(run([quiet], deep, 5, deep.at + 200 * MIN)), '-', 'after a long gap it begins again');
  assert.equal(looks(null), true); assert.equal(looks(deep, deep.at + 3 * MIN), false); assert.equal(looks(deep, deep.at + 6 * MIN), true); assert.equal(looks({ ...deep, asked: deep.at + 5 * MIN }, deep.at + 6 * MIN), false, 'not every minute while the stream is off');
});

const spot = (kind: Kind, more: Partial<Spot> = {}): Spot => ({ kind, name: kind === 'hotel' ? 'Hotell Exempel' : null, m: 5, ...more }), doze = (sure = true): Doze => ({ since: NOW - 60 * MIN, at: NOW - 2 * MIN, sure });
const signs = (kind: Kind, m: Partial<Signs> = {}, sure: Sure = 'yes'): Signs => ({ now: NOW, car: false, kmh: null, fresh: false, still: 90 * MIN, place: { sure, spot: spot(kind), near: [], among: [spot(kind)], told: 0, at: 0 }, sleep: doze(), ...m });
const tells = (s: Signs): string => about(judge(s)).replace(/\u00a0/g, ' ');
test('doing: he sleeps, told only at home and only while his stream shows it', () => {
  assert.equal(tells(signs('flat')), 'Юра спить у квартирі'); assert.equal(tells(signs('hotel')), 'Юра спить у готелі', 'without its name'); assert.equal(tells(signs('flat', { sleep: doze(false) })), 'Юра, схоже, спить у квартирі'); assert.equal(tells(signs('hotel', {}, 'likely')), 'Юра, схоже, спить у готелі');
  for (const k of ['burger', 'fuel', 'cafe', 'station', 'shop'] as Kind[]) assert.doesNotMatch(tells(signs(k)), /спить/, `${k}: a nap at a table is not told`);
  const at = (m: Partial<Shot>): Shot => ({ at: NOW - MIN, inside: null, desk: false, ...m }); assert.equal(tells(signs('flat', { shot: at({ inside: true, desk: true }) })), 'Юра сидить за ноутбуком у квартирі'); assert.equal(tells(signs('flat', { shot: at({ inside: false }), day: true })), 'Юра спить у квартирі', 'a bright window is no street');
  assert.equal(tells(signs('flat', { fresh: true, car: true, kmh: 60 })), 'Юра в машині'); assert.equal(tells(signs('flat', { sleep: null })), 'Юра відпочиває у квартирі'); assert.doesNotMatch(tells(signs('flat', { place: null })), /спить/, 'he hides where he is');
  const j = judge(signs('flat')); assert.equal(j.act, 'sleeping'); assert.equal(j.by, 'stream'); assert.equal(j.late, false); assert.equal(picture(j, 90 * MIN), 'yura-sleep'); assert.equal(boardDeed(j, 90 * MIN, null)[0], 'спить у квартирі'); assert.deepEqual(boardDeed(judge(signs('flat', { sleep: doze(false) })), 90 * MIN, null), ['схоже, спить']);
});
test('answer: the word leaves the server only for a hotel or a flat', async () => {
  const from = (spots: Spot[], hidden = false): Sources => ({ async phone() { return hidden ? null : { lat: LAT, lon: LON, at: NOW - 20 * MIN, kmh: null, heading: null, alt: null, car: false }; }, async last() { return [LAT, LON, (NOW - 90 * MIN) / 1e3]; }, async tiles() { return 'x'; }, async place() { return null; }, async spots() { return spots; }, async heard() { return null; }, async sleep() { return doze(); } });
  assert.deepEqual((await answer(from([spot('hotel')]), NOW)).sleep, doze()); assert.deepEqual((await answer({ ...from([]), async flat() { return true; } }, NOW)).sleep, doze()); assert.equal('sleep' in (await answer(from([spot('burger', { name: 'Max' })]), NOW)), false); assert.equal('sleep' in (await answer(from([spot('hotel')], true), NOW)), false, 'he hides where he is');
});
