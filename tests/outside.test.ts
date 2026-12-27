import { test } from 'node:test';
import assert from 'node:assert/strict';
import { black, upright, verdict } from '../src/data/outside.ts';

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
test('outside: a dark website on his computer is not the night', () => {
  const w = 640, h = 360, draw = (f: (x: number, y: number) => number): Uint8ClampedArray => { const p = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.set([f(x, y), f(x, y), f(x, y), 255], (y * w + x) * 4); return p; };
  const boxes = upright(draw((x, y) => (x % 50 < 40 && y % 60 < 45 ? 34 : 12)), w, h), street = upright(draw((x, y) => (Math.abs(x - 300 - y * 0.4) < 3 ? 150 : (x * 7919 + y * 104729) % 9)), w, h);
  assert.ok(boxes > 100, `${boxes}`); assert.ok(street < 3, `${street}`);
  assert.equal(verdict(0.5, boxes), false); assert.equal(verdict(0.5, street), true); assert.equal(verdict(0.5, 11), true, 'the street with most edges so far');
});
