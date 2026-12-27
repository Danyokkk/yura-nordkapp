import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desk, measure, standby, tell } from '../src/data/picture.ts';

type RGB = [number, number, number];
/** a picture of w × h pixels, each with the colour that f gives */
const draw = (w: number, h: number, f: (x: number, y: number) => RGB): Uint8ClampedArray => { const p = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([...f(x, y), 255], (y * w + x) * 4); return p; };
/** the same scene in both sizes that the reader takes */
const both = (f: (x: number, y: number) => RGB): [Uint8ClampedArray, Uint8ClampedArray] => [draw(64, 36, (x, y) => f(x / 64, y / 36)), draw(220, 124, (x, y) => f(x / 220, y / 124))];
const says = (f: (x: number, y: number) => RGB, sun: number) => tell(...both(f), sun);
const grain = (x: number, y: number): number => ((x * 7919 + y * 104729) * 1000) % 17;

test('picture: a bright room at night, warm walls by day', () => {
  const room = (k: number) => (x: number, y: number): RGB => { const g = grain(x, y); return [170 * k + g, 145 * k + g, 110 * k + g]; };
  assert.equal(says(room(1), -20).inside, true); assert.equal(says(room(1), 5).inside, true);
  assert.equal(says(room(0.35), -20).inside, null, 'a dim room looks like a street');
});
test('picture: the dark says nothing, neither street nor bedroom', () => {
  assert.deepEqual(says((x, y) => { const v = y < 0.6 ? 4 : 40; return [v, v, v + 2]; }, -20), { inside: null, desk: false, pause: false });
  assert.deepEqual(says(() => [0, 0, 0], -20), { inside: null, desk: false, pause: false });
});
test('picture: sky and snow by day are outside, the same light at night is not judged', () => {
  const day = (_: number, y: number): RGB => (y < 0.55 ? [150, 175, 215] : [200, 205, 215]);
  assert.equal(says(day, 3).inside, false); assert.notEqual(says(day, -20).inside, false);
});
test('picture: the corners with his widget, the chat and the logo do not count', () => {
  const m = measure(draw(64, 36, (x, y) => ((y < 6 && (x < 11 || x >= 43)) || (y >= 33 && x < 9) ? [0, 0, 0] : [90, 90, 90]))); assert.equal(m.black, 0); assert.equal(Math.round(m.mean), 90);
});
test('picture: he shares the screen of his computer', () => {
  const X = 63, Y = 35, page = (x: number, y: number): RGB => (y % 9 < 5 && x % 23 < 17 ? [236, 236, 240] : [250, 250, 252]);
  const plate = (x: number, y: number): RGB | null => (x > 0 && x < 31 && y >= 36 && y < 53 ? (y < 45 ? [225, 225, 220] : [190, 30, 35]) : null);
  const shared = draw(220, 124, (x, y) => (x < X && y < Y ? [60 + (x % 7), 50, 45] : plate(x, y) ?? page(x, y))); assert.ok(desk(shared) >= 0.75, `${desk(shared)}`);
  assert.deepEqual(tell(draw(64, 36, () => [30, 30, 30]), shared, -20), { inside: true, desk: true, pause: false }, 'also in a dark room');
  const bright = draw(220, 124, (x, y) => page(x, y)); assert.ok(desk(bright) < 0.6, `${desk(bright)}`);
  const usual = draw(220, 124, (x, y) => (x > 0 && x < 31 && y < 17 ? (y < 9 ? [225, 225, 220] : [190, 30, 35]) : [60, 50, 45])); assert.ok(desk(usual) < 0, 'the plate in its usual corner');
});
test('picture: the card for a broken line says nothing about now', () => {
  assert.equal(standby(draw(220, 124, () => [180, 180, 180])), false); assert.equal(standby(draw(220, 124, () => [20, 20, 20])), false);
  assert.equal(standby(draw(220, 124, (x, y) => (y >= 100 && y < 116 && x % 3 === 0 ? [255, 255, 255] : [40, 40, 40]))), false, 'other bright lines at the same height');
});
