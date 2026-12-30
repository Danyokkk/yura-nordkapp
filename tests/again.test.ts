import assert from 'node:assert/strict';
import { test } from 'node:test';
import { due, fresh } from '../src/core/again.ts';

/** looks every 1.5 s, as the map does; gives the seconds at which something is asked for again */
const run = (state: (t: number) => 'loading' | 'errored', to: number, o: { last?: (t: number) => number; back?: number; slow?: boolean } = {}): number[] => {
  const s = fresh(), out: number[] = [];
  for (let t = 0; t <= to; t += 1500) if (due(s, state(t), t, o.last?.(t), o.back != null && t >= o.back ? o.back : undefined, () => !!o.slow)) out.push(t / 1000);
  return out;
};

test('what broke off is asked for again, each time after a longer pause, and not for ever', () => {
  const at = run(() => 'errored', 600e3), gaps = at.map((t, i) => t - (at[i - 1] ?? 0));
  assert.equal(at[0], 1.5); assert.equal(at.length, 8);
  for (let i = 1; i < gaps.length - 1; i++) assert.ok(gaps[i + 1] >= gaps[i], gaps.join());
  assert.ok(at[7] < 260, '' + at[7]);
});

test('back on the line everything is asked for at once, also what was given up', () => {
  const at = run(() => 'errored', 400e3, { back: 360e3 });
  assert.equal(at.filter((t) => t < 360).length, 8); assert.equal(at.find((t) => t >= 360), 360);
});

test('without an answer it is asked for again after a quarter of a minute, then with more patience', () => {
  const at = run(() => 'loading', 120e3);
  assert.deepEqual(at, [15, 45, 105]);
});

test('a slow line is not a dead one: as long as something comes, everything waits', () => {
  assert.deepEqual(run(() => 'loading', 60e3, { last: (t) => Math.floor(t / 9000) * 9000 }), []);
  assert.deepEqual(run(() => 'loading', 40e3, { slow: true }), [30]);
});

test('what hangs since before the line came back is not waited for long', () => {
  const at = run(() => 'loading', 14e3, { back: 6000 });
  assert.equal(at.length, 1); assert.ok(at[0] >= 11 && at[0] <= 12.5, '' + at[0]);
});

test('the others came through and one did not: it is asked for again without the longer patience', () => {
  const at = run(() => 'loading', 40e3, { last: (t) => (t >= 18e3 ? 18e3 : -Infinity) });
  assert.deepEqual(at, [15, 33]);
});
