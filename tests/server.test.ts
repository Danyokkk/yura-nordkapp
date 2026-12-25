import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tick, type Deps } from '../server/recorder.ts';
import { POINTS, valid } from '../server/places.ts';
import { seed } from '../server/recording.ts';
import { R } from '../src/core/route.ts';
import type { TrackPt } from '../src/core/track.ts';

/** a storage that remembers and counts */
const box = (start: TrackPt[] = []) => {
  const b = { v: start, writes: 0, load: async () => b.v.map((p) => [...p] as TrackPt), save: async (t: TrackPt[]) => { b.writes++; b.v = t.map((p) => [...p] as TrackPt); } };
  return b;
};
const SEED: TrackPt[] = [[60, 17, 1000], [60.01, 17, 1600]];
type Here = { lat: number; lon: number; at: number } | null;
const deps = (b: ReturnType<typeof box>, at: Here, older: TrackPt[] = [], known: TrackPt[] = []): Deps => ({ load: b.load, save: b.save, pull: async () => at, older: async (a) => older.filter((p) => p[2] > a), known, seed: SEED });

test('recorder: starts after the snapshot, adds new points, skips repeats', async () => {
  const b = box();
  assert.deepEqual(await tick(deps(b, { lat: 60.05, lon: 17, at: 2000e3 })), [[60.05, 17, 2000]]);
  assert.deepEqual(b.v, [[60.05, 17, 2000]], 'only what is newer than the snapshot is stored');
  assert.equal((await tick(deps(b, { lat: 60.05, lon: 17, at: 2100e3 }))).length, 1, 'he has not moved');
  assert.equal(b.writes, 1, 'nothing to write');
  assert.equal((await tick(deps(b, null))).length, 1, 'hidden location');
  assert.equal((await tick(deps(box(), { lat: 60.0101, lon: 17, at: 2000e3 }))).length, 0, 'closer than one step to the end of the snapshot');
});
test('recorder: a GPS jump is not a trip', async () => {
  assert.equal((await tick(deps(box(), { lat: 62, lon: 17, at: 1700e3 }))).length, 0); // 220 km in 100 s
  assert.equal((await tick(deps(box(), { lat: 62, lon: 17, at: 1600e3 + 4 * 36e5 }))).length, 1); // 220 km in 4 h
});
test('recorder: takes what the previous recorder has and keeps the order', async () => {
  const b = box([[60.03, 17, 1700]]);
  const t = await tick(deps(b, { lat: 60.2, lon: 17, at: 3000e3 }, [[60.01, 17, 1500], [60.06, 17, 1900], [60.12, 17, 2500]]));
  assert.deepEqual(t.map((p) => p[2]), [1700, 1900, 2500, 3000]);
  assert.deepEqual(b.v, t);
});
test('recorder: nothing is lost when the storage forgets or another process has written', async () => {
  const mine: TrackPt[] = [[60.05, 17, 2000], [60.1, 17, 2600]], empty = box();
  assert.deepEqual(await tick(deps(empty, null, [], mine)), mine);
  assert.deepEqual(empty.v, mine, 'an empty storage is filled again');
  const other = box([[60.05, 17, 2000], [60.07, 17, 2300]]);
  assert.deepEqual((await tick(deps(other, null, [], mine))).map((p) => p[2]), [2000, 2300, 2600]);
});
test('recorder: silent sources add nothing and break nothing', async () => {
  const no = async () => { throw Error('down'); };
  assert.deepEqual(await tick({ load: no, save: no, pull: no, older: no, known: [], seed: SEED }), []);
  assert.deepEqual(await tick({ load: no, save: no, pull: async () => ({ lat: 60.05, lon: 17, at: 2000e3 }), older: no, known: [], seed: SEED }), [[60.05, 17, 2000]]);
});
test('route proxy: only roads this site needs', () => {
  assert.ok(valid('30.52340,50.45010;9.99370,53.55110'));
  for (const p of ['', '30.5,50.4', '1;2', '30.5,50.4;-74.00600,40.71280', '30.5,50.4;x,y', Array(R.length + 2).fill('10.1,55.1').join(';'), '30.5,50.4;9.9,53.5?alternatives=3']) assert.ok(!valid(p), p);
  assert.equal(POINTS.length, 87);
});
test('route proxy: takes every whole route the page can ask for', () => {
  const via = R.map((r) => r.via);
  for (let n = 1; n < R.length; n++) assert.ok(valid([...via.slice(0, n), [63.24392, 18.51337], ...via.slice(n)].map((p) => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(';')), 'on the way to ' + R[n].name);
});
test('the snapshot is whole', () => { assert.ok(seed.length > 11000); assert.deepEqual(seed[0], [50.44989, 30.52013, 1797487200, 1]); for (let i = 1; i < seed.length; i++) assert.ok(seed[i][2] >= seed[i - 1][2]); });
