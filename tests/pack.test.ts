// The planned road in a small file: every number that the page works out from it must be the one from the whole answer of the road service.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pack, unpack } from '../src/core/pack.ts';
import { RoadPlanner, decode, fromPolyline, nearest, type RoadPt } from '../src/core/roads.ts';
import { LAST, R, dist, nextIdx, step, type State } from '../src/core/route.ts';
import { roadKm, trackCum } from '../src/core/track.ts';

/** a winding road through all cities, a vertex about every 90 metres */
const whole = ((): string => {
  let str = '', la = 0, lo = 0; const enc = (x: number): void => { let v = x < 0 ? ~(x << 1) : x << 1; for (; v >= 32; v >>= 5) str += String.fromCharCode((32 | (v & 31)) + 63); str += String.fromCharCode(v + 63); };
  for (let i = 1; i <= LAST; i++) {
    const a = R[i - 1].via, b = R[i].via, n = Math.round(dist(...a, ...b) / 0.09);
    for (let k = i > 1 ? 1 : 0; k <= n; k++) { const t = k / n, w = Math.sin(t * Math.PI) * (0.004 * Math.sin(k / 9) + 0.02 * Math.sin(k / 150)), A = Math.round((a[0] + (b[0] - a[0]) * t + w) * 1e5), B = Math.round((a[1] + (b[1] - a[1]) * t - w) * 1e5); enc(A - la); enc(B - lo); la = A; lo = B; }
  }
  return str;
})();
const at = (km: number): { st: State; n: number; pos: [number, number] } => { const p = decode(whole, 0).find((x) => x[2] >= km)!, pos: [number, number] = [p[0] + 0.0004, p[1]], st: State = { done: 0, follow: true }; step(st, ...pos, 1); return { st, n: nextIdx(st.done), pos }; };
const own = (l: RoadPt[]): RoadPt[] => l.filter((v) => !v[3]);
const numbers = (pts: RoadPt[], n: number, st: State): { done: number; rem: number; fin: number[]; past: number[] } => {
  const p = new RoadPlanner(() => Promise.reject(Error('nobody asks')), () => {}); assert.ok(p.restore(pts, n, st)); p.plan(st); const road = own(p.doneRoad!), cum = trackCum(road);
  return { done: roadKm(road, [st.lat!, st.lon!]), rem: p.roadRem!, fin: R.map((_, i) => p.cpFin[i] ?? 0), past: R.slice(1, n).map((r) => { const c = nearest(road, ...r.via); return cum[c.i - 1] + c.t * (cum[c.i] - cum[c.i - 1]); }) };
};

test('packed road: the same kilometres as from the whole answer, in a fraction of its size', () => {
  const full = fromPolyline(whole);
  for (const km of [400, 2600, 3900]) {
    const { st, n, pos } = at(km), k = JSON.parse(JSON.stringify(pack(whole, n, pos))), u = unpack(k), a = numbers(full, n, st), b = numbers(u, n, st);
    assert.ok(Math.abs(a.done - b.done) < 0.02 && Math.abs(a.rem - b.rem) < 0.005, `${km}: ${a.done} ${b.done}, ${a.rem} ${b.rem}`);
    a.fin.forEach((x, i) => assert.ok(Math.abs(x - b.fin[i]) < 0.01, `${R[i].name} ahead`)); a.past.forEach((x, i) => assert.ok(Math.abs(x - b.past[i]) < 0.25, `${R[i + 1].name} behind`));
    const here = nearest(full, ...pos).i, tail = full.slice(here); assert.deepEqual(u.slice(-tail.length).map((p) => [p[0], p[1], p[3] ?? 0]), tail.map((p) => [p[0], p[1], p[3] ?? 0]), 'not one point ahead of him is missing');
    assert.ok(u.length < full.length && u.every((p, i) => !i || p[2] <= u[i - 1][2]));
    const all = decode(whole, 0); for (let i = 0; i < all.length; i += 101) assert.ok(nearest(u, all[i][0], all[i][1]).d < 0.016, 'the thinned line stays on the road');
    const near = decode(k.near, 0); assert.ok(near.length > 300 && nearest(near, ...pos).d < 0.1);
  }
});

test('the ready road is awaited, and the road service is asked only when he is not on it', async () => {
  const { st, n, pos } = at(2600), pts = unpack(pack(whole, n, pos)); let calls = 0; const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const make = (): RoadPlanner => new RoadPlanner(async () => { calls++; return fromPolyline(whole); }, () => {});
  const a = make(), nobody: State = { done: 0, follow: true }; void a.expect(wait(20).then(() => ({ pts, n })), nobody); a.plan(nobody); a.plan(st); assert.ok(a.waiting && !calls); await wait(40);
  assert.equal(a.road, false); a.plan(st); assert.ok(a.road && a.roadRem! > 1000 && calls === 0); // it came before his place was known, and is used as soon as it is
  const b = make(), off: State = { ...st, lat: st.lat! + 0.3 }; await b.expect(Promise.resolve({ pts, n }), off); await wait(5); assert.equal(calls, 1); assert.ok(b.road);
  const c = make(); await c.expect(Promise.reject(Error('no server')), st); await wait(5); assert.equal(calls, 2); assert.ok(c.road && c.roadRem! > 1000);
});
