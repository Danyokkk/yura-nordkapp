import { test } from 'node:test';
import assert from 'node:assert/strict';
import { black, verdict } from '../src/data/outside.ts';

/** a picture of 64 × 36 pixels, each with the brightness that f gives */
const picture = (f: (x: number, y: number) => number): Uint8ClampedArray => { const p = new Uint8ClampedArray(64 * 36 * 4); for (let y = 0; y < 36; y++) for (let x = 0; x < 64; x++) p.set([f(x, y), f(x, y), f(x, y), 255], (y * 64 + x) * 4); return p; };

test('outside: black sky and black ground', () => {
  assert.equal(black(picture(() => 0)), 1); assert.equal(black(picture(() => 120)), 0);
  const road = black(picture((_, y) => (y < 20 ? 6 : 60))); assert.ok(road > 0.4 && road < 0.6, `${road}`);
  assert.equal(verdict(road), true);
});
test('outside: the corners with chat, widget and logo do not count', () => {
  assert.equal(black(picture((x, y) => ((y < 6 && (x < 11 || x >= 43)) || (y >= 33 && x < 9) ? 0 : 90))), 0);
});
test('outside: a lit room, a pocket', () => {
  assert.equal(verdict(0.31), false, 'the darkest room so far');
  assert.equal(verdict(0.34), true, 'the lightest street so far');
  assert.equal(verdict(0.99), null, 'the camera is covered');
});
