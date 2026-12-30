// The original site's self-test (48 checks), ported, plus checks for the new parts. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOTAL } from '../src/core/config.ts';
import { CUM, LANDS, LAST, R, cpIdx, cpKm, dist, lands, nextIdx, parseState, pointAt, project, ser, step } from '../src/core/route.ts';
import { chance, mode, speedOf, type Fix } from '../src/core/pace.ts';
import { cleanTrack, gpx, journey, merge, parseTrack, record, roadKm, trackAt, trackCum, type TrackPt } from '../src/core/track.ts';
import { dhms, fmtTemp, plural, span, uptimeMs } from '../src/core/format.ts';
import { RoadPlanner, along, decode, looks, nearest, type RoadPt } from '../src/core/roads.ts';
import { auroraReach, dayInfo, moonPos, sunPos } from '../src/core/sun.ts';
import { forecast } from '../src/core/forecast.ts';
import { snowLoad } from '../src/data/weather.ts';

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);
const T = Date.UTC(2026, 11, 20);

test('route scheme: Kyiv is 0 km, Nordkapp is the whole length', () => {
  near(project(R[0].lat, R[0].lon).km, 0);
  near(project(R[LAST].lat, R[LAST].lon).km, TOTAL);
  assert.ok(project(66.5, 25.73).d * 111.2 < 1);
});

test('GPS jumps are ignored and progress never shrinks', () => {
  const mk = () => { const s: any = { done: 0 }; step(s, ...pointAt(1000), T); return s; };
  let s = mk();
  near(s.done, 1000);
  assert.equal(step(s, ...pointAt(1400), T + 6e4), false); near(s.done, 1000);
  assert.equal(step(s, ...pointAt(950), T + 36e5), true); near(s.done, 1000);
  s = mk();
  assert.equal(step(s, ...pointAt(1600), T + 2 * 864e5), true); near(s.done, 1600);
  s = { done: 1234 };
  assert.equal(step(s, ...pointAt(1900), T), true); near(s.done, 1900);
});

test('saved state survives a round trip, garbage and the old scheme', () => {
  const s0 = { done: 777.5, lat: 50.1, lon: 25.3, at: T, follow: false };
  assert.equal(ser(parseState(ser(s0))), ser(s0));
  let s = parseState('{"done":1234}');
  assert.ok(s.done === 0 && s.lat === undefined && s.follow);
  s = parseState('{"done":4000,"lat":59.33,"lon":18.07}'); near(s.done, CUM[10], 1);
  assert.equal(parseState('{"v":2,"done":1234}').done, 1234);
  assert.ok(parseState('{oops').done === 0 && parseState(null).done === 0);
  s = parseState('{"done":"x","lat":999,"lon":1,"at":5}');
  assert.ok(s.done === 0 && s.lat === undefined && s.at === undefined);
});

test('track recording, GPX and merging', () => {
  const t: TrackPt[] = [];
  assert.ok(record(t, 50, 30, T) && !record(t, 50.0005, 30, T + 2e4) && record(t, 50.002, 30, T + 4e4) && !record(t, 50.01, 30, T + 3e4));
  assert.ok(t.length === 2 && t[1][2] === T / 1e3 + 40);
  const g = gpx(t);
  assert.ok(g.split('<trkpt').length === 3 && g.includes('lat="50.002" lon="30"><time>2026-12-20T00:00:40.000Z'));
  const m = merge([[50, 30, 100], [50.02, 30, 300]], [[50.01, 30, 200], [50.0201, 30, 310], [50.03, 30, 400]]);
  assert.equal(m.map((p) => p[2]).join(), '100,200,300,400');
  assert.equal(merge([], []).length, 0);
  const f = merge([[50, 30, 50, 1], [50.005, 30, 60, 1]], [[50.01, 30, 200]]), g2 = trackAt(f, trackCum(f), 0.2);
  assert.ok(f.length === 3 && f[0][3] === 1 && f[2].length === 3 && g2.t === null && gpx(f).split('<trkpt').length === 2);
  assert.equal(cleanTrack([[1, 2, 3, 1], [1, 2, 3, 4, 5]]).length, 1);
  assert.equal(parseTrack(JSON.stringify(t)).length, 2);
  assert.equal(parseTrack('{oops').length, 0);
  assert.equal(parseTrack('[[1,2],[1,2,"x"],[1,2,3]]').length, 1);
});

test('stream uptime and durations', () => {
  assert.equal(uptimeMs('1 day, 1 hour, 54 minutes, 57 seconds'), 93297e3);
  assert.equal(uptimeMs('bilyiiii is offline'), 0);
  assert.equal(dhms(93297e3), '1д 1г 54хв 57с');
  assert.equal(dhms(3723e3), '1г 2хв 3с');
  assert.equal(span(2 * 864e5 + 14 * 36e5), '2 д 14 год');
  assert.equal(plural(21, 'день', 'дні', 'днів') + plural(3, 'день', 'дні', 'днів') + plural(12, 'день', 'дні', 'днів'), 'деньднідднів'.replace('дд', 'д'));
});

test('checkpoints count inside the city, the finish only on the spot', () => {
  const s: any = { done: 0, km: 0 }; step(s, 53.5574, 10.02155, 1);
  assert.ok(s.done === CUM[7] && R[cpIdx(s.done)].name === 'Коллінг');
  const f: any = { done: 0, km: 0 }; step(f, 71.1, 25.78, 1);
  assert.ok(f.done < CUM[LAST]);
});

test('replay position', () => {
  const t: TrackPt[] = [[50, 30, 0], [50, 31, 100], [51, 31, 300]], c = trackCum(t);
  const z = trackAt(t, c, 0), m = trackAt(t, c, 0.5), e = trackAt(t, c, 1);
  near(c[2], dist(50, 30, 50, 31) + 111.2, 0.01);
  assert.ok(z.lat === 50 && z.lon === 30 && z.t === 0);
  near(m.lon, 31);
  assert.ok(m.lat > 50 && m.t! > 100 && m.t! < 300 && e.lat === 51 && e.t === 300);
  assert.equal(trackAt([[50, 30, null], [50, 31, 100]] as any, [0, 71], 0.5).t, null);
  near(roadKm(t, [51, 32]), c[2] + dist(51, 31, 51, 32), 0.01);
});

test('temperature sign and rounding', () => {
  assert.deepEqual([-3.6, 12.5, 0.2, -0.4].map(fmtTemp), ['−4°C', '+13°C', '0°C', '0°C']);
});

test('speed from coordinates, jitter is not walking', () => {
  const tr: Fix[] = []; let v: number | null = null;
  for (let i = 0; i < 8; i++) v = speedOf(tr, { lat: 50 + i * 0.005, lon: 25, at: T + i * 2e4 });
  near(v!, 100, 1); assert.ok(tr.length <= 3);
  const st: Fix[] = []; let w: number | null = null;
  for (let i = 0; i < 8; i++) w = speedOf(st, { lat: 50 + (i % 2) * 0.00009, lon: 25, at: T + i * 2e4 });
  assert.ok(w! < 2 && speedOf([], { lat: 50, lon: 25, at: T }) === null);
});

test('car or on foot', () => {
  assert.deepEqual([mode(90, T, 0, T), mode(5, T, 0, T), mode(0, T, 0, T), mode(null, T, 0, T)], ['car', 'walk', 'walk', 'car']);
  assert.deepEqual([mode(null, T, T, T - 60e3), mode(null, T, T, T - 4 * 60e3), mode(90, T, T, T - 4 * 60e3)], ['car', 'walk', 'walk']);
  assert.deepEqual([mode(0, T, T - 30e3, T), mode(0, T, T - 120e3, T), mode(5, T, T - 30e3, T), mode(5, T, T - 120e3, T)], ['car', 'walk', 'car', 'walk']);
});

test('classic chance formula', () => {
  assert.equal(chance(0, TOTAL, -1, 14), null);
  near(chance(2500, 2500, 7, 7)!, 50);
  assert.ok(chance(3000, 2000, 7, 7)! > 50 && chance(2000, 3000, 7, 7)! < 50);
  assert.ok(chance(TOTAL, 0, 7, 7) === 100 && chance(1000, 4000, 7, 0) === 0);
  assert.ok(chance(0, TOTAL, 3, 11) === 1 && chance(4900, 100, 1, 13) === 99);
  let d = 0, prev = 0, up = true;
  for (let day = 1; day <= 11; day++) { d += 400; const c = chance(d, TOTAL - d, day, 14 - day)!; if (c < prev) up = false; prev = c; }
  assert.ok(up && prev === 99);
  assert.ok(chance(1000, 4000, 3, 11)! > chance(1000, 4000, 3 + 1 / 24, 11 - 1 / 24)!);
  assert.ok(chance(1000, 3800, 3, 11)! > chance(1000, 4000, 3, 11)!);
});

test('roads: decoding, nearest segment, next city and checkpoint', () => {
  const g = decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.equal(g.length, 3); near(g[0][0], 38.5); near(g[1][1], -120.95); near(g[2][0], 43.252); near(g[2][1], -126.453);
  assert.ok(g[0][2] === 0 && g[1][2] > 200 && g[2][2] > g[1][2] + 400);
  const line = [[50, 30], [50, 31], [51, 31]];
  let nr = nearest(line, 50.001, 30.5); assert.ok(nr.i === 1 && nr.d < 0.2); near(nr.t, 0.5, 0.01);
  nr = nearest(line, 50.5, 31.2); assert.ok(nr.i === 2 && nr.d > 10 && nr.d < 20);
  assert.ok(nearest(line, 50.5, 31.2, 2).i === 1 && nearest([[50, 30]], 50, 30).i === -1);
  assert.ok(nextIdx(0) === 1 && nextIdx(CUM[5]) === 6 && nextIdx(CUM[5] - 5) === 5 && nextIdx(TOTAL) === R.length);
  const cp = (d: number) => { const i = cpIdx(d); return i < 0 ? '' : R[i].cp + R[i].name; };
  assert.deepEqual([cp(0), cp(CUM[10] + 1), cp(CUM[11] + 1), cp(TOTAL)], ['1Гамбург', '5Рованіємі', '6Нордкап', '']);
  assert.equal(R.filter((r) => r.cp).map((r) => r.cp).join(''), '123456');
  assert.ok(cpKm(8, 1000, 700, [0, 0]) === 300 && cpKm(12, 700, 0, [0, 0]) === 700);
  near(cpKm(7, 0, undefined, [53.55, 8.99]), dist(53.55, 8.99, 53.55, 9.99));
});

test('countries on the scheme', () => {
  const q = (d: number) => lands(d).length, at = (a: number, b: number) => q(project(a, b).km);
  assert.deepEqual([0, CUM[6], CUM[7], CUM[8], CUM[9], CUM[10], CUM[11], TOTAL].map(q), [1, 1, 3, 4, 4, 5, 6, LANDS.length]);
  assert.ok(lands(CUM[7])[2].id === 'de' && LANDS.every((c, i) => !i || c.km > LANDS[i - 1].km));
  assert.deepEqual([at(51.668, 14.795), at(51.712, 14.495), at(55.76829, 12.99)], [2, 3, 5]);
});

test('road planner: splits at Yura, moves vertices as he drives, survives a failed request', async () => {
  const mkRoute = (): RoadPt[] => { // straight lines through all routing points, km to the end
    const pts: RoadPt[] = [];
    for (let i = 1; i < R.length; i++) for (let k = 0; k < 200; k++) {
      const a = R[i - 1].via, b = R[i].via; pts.push([a[0] + ((b[0] - a[0]) * k) / 200, a[1] + ((b[1] - a[1]) * k) / 200, 0]);
    }
    pts.push([...R[LAST].via, 0]);
    for (let i = pts.length - 2; i >= 0; i--) pts[i][2] = pts[i + 1][2] + dist(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    return pts;
  };
  let calls = 0;
  const p = new RoadPlanner(async () => { calls++; return mkRoute(); }, () => {});
  const at = mkRoute()[1900], st: any = { done: project(at[0], at[1]).km, lat: at[0], lon: at[1], at: T, follow: true };
  p.plan(st); await new Promise((r) => setTimeout(r, 5));
  assert.ok(p.road && calls === 1); near(p.roadRem!, at[2], 0.5);
  const l = p.lines(st), nx = l.next[l.next.length - 1];
  assert.ok(dist(nx[0], nx[1], R[cpIdx(st.done)].lat, R[cpIdx(st.done)].lon) < 1, 'orange line ends at the next checkpoint');
  const before = p.doneRoad!.length, to = mkRoute()[1950];
  st.lat = to[0]; st.lon = to[1]; st.done = project(to[0], to[1]).km; p.plan(st);
  assert.ok(calls === 1 && p.doneRoad!.length > before); near(p.roadRem!, to[2], 0.5);
  // the answer to a request made without a position arrives after the first GPS point: no line back to Kyiv
  let give: (r: RoadPt[]) => void = () => {};
  const late = new RoadPlanner(() => new Promise((r) => { give = r; }), () => {}), s2: any = { done: 0, lat: null, lon: null, at: null, follow: true };
  late.plan(s2); Object.assign(s2, st); late.plan(s2); give(mkRoute()); await new Promise((r) => setTimeout(r, 5));
  assert.ok(late.road); near(late.roadRem!, to[2], 0.5);
  assert.ok(dist(late.lines(s2).next[1][0], late.lines(s2).next[1][1], to[0], to[1]) < 30, 'the orange line starts at him');
  const bad = new RoadPlanner(async () => { throw Error('down'); }, () => {});
  bad.plan(st); await new Promise((r) => setTimeout(r, 5));
  assert.ok(!bad.road && bad.roadRem === null && bad.lines(st).next.length > 1);
});

test('after the globe: the journey ends there, his way home does not belong to it', async () => {
  const P = (lat: number, lon: number, k: number): TrackPt => [lat, lon, Date.parse('2026-12-30T12:00:00+02:00') / 1e3 + k * 600];
  const up = [P(70.5, 25.1, 0), P(71, 25.7, 1), P(71.155, 25.779, 2)], top = [P(71.1696, 25.7831, 3), P(71.1709, 25.7829, 4)], home = [P(71.1, 25.75, 5), P(70.4, 25, 9), P(71.1709, 25.7829, 40)];
  assert.deepEqual(journey(up), { trk: up, at: null }); assert.equal(journey([P(71.17, 25, 0)]).at, null, 'as far north, but 28 km west of it');
  const j = journey([...up, ...top, ...home]); assert.deepEqual(j.trk, [...up, ...top]); assert.equal(j.at, top[0][2] * 1e3);
  // somebody opens the page when he is already back in Rovaniemi: the whole way is asked for once and drawn to Nordkapp, not back to him
  const way = R.map((r): RoadPt => [...r.via, 0]), asked: unknown[] = [], st: any = { done: TOTAL, lat: 66.5, lon: 25.73, at: T, follow: true };
  const p = new RoadPlanner(async (pts, n) => { asked.push(pts.length, n); return way; }, () => {}); p.plan(st); assert.equal(p.waiting, false);
  await new Promise((r) => setTimeout(r, 5)); p.plan(st); assert.deepEqual(asked, [R.length, R.length]); assert.equal(p.roadRem, null);
  const q = new RoadPlanner(async () => { throw Error('down'); }, () => {}); assert.ok(q.restore(way, R.length, st));
  for (const l of [p.lines(st), q.lines(st)]) { const e = l.done[l.done.length - 1]; assert.deepEqual([e[0], e[1], l.next.length, l.plan.length], [...R[LAST].via, 0, 0]); }
});

test('sun, polar night and moon', () => {
  const noon = Date.UTC(2026, 11, 25, 12);
  const s = dayInfo(noon, 62.339, 17.355); // Open-Meteo: 08:19 - 13:21 UTC
  near(s.rise!, Date.UTC(2026, 11, 25, 8, 19), 3 * 6e4); near(s.set!, Date.UTC(2026, 11, 25, 13, 21), 3 * 6e4);
  assert.equal(dayInfo(noon, 71.17, 25.78).length, 0);
  assert.equal(dayInfo(Date.UTC(2026, 5, 21, 12), 71.17, 25.78).length, 864e5);
  assert.ok(sunPos(noon, 50.45, 30.52).alt > 10 && sunPos(noon + 432e5, 50.45, 30.52).alt < -30);
  assert.ok(moonPos(Date.UTC(2026, 11, 24, 2), 60, 18).lit > 0.98, 'full moon on 24 December 2026');
  assert.ok(auroraReach(1, 71.17, 25.78) > 0.9 && auroraReach(1, 50.45, 30.52) === 0);
});

test('simulation: repeatable, and sensible at the extremes', () => {
  const trk: TrackPt[] = [], t0 = Date.parse('2026-12-17T14:00:00+02:00');
  for (let h = 0; h <= 8 * 24; h++) { const [a, b] = pointAt(h * 16); trk.push([a, b, t0 / 1e3 + h * 3600]); } // steady 384 km a day
  const now = t0 + 8 * 864e5, rem = TOTAL - 8 * 384;
  const a = forecast(trk, now, rem)!, b = forecast(trk, now, rem)!;
  assert.deepEqual(a, b);
  assert.ok(a.p > 0.95 && a.early <= a.mid && a.mid <= a.late);
  assert.ok(forecast(trk, now, 6000)!.p < 0.05, 'too far to make it');
  assert.equal(forecast(trk.slice(0, 5), t0 + 36e5, rem), null, 'not enough history yet');
});

test('snow on the branches follows snowfall, thaw, rain and wind', () => {
  const H = 36e5, T = Array.from({ length: 96 }, (_, i) => i * H), row = (v: number) => T.map(() => v), day = (a: number, b: number, v: number) => T.map((_, i) => (i >= a && i < b ? v : 0));
  const now = 95 * H;
  assert.equal(snowLoad(T, row(3), row(0), row(0.3), row(5), now), 0); // drizzle and thaw: bare trees
  assert.equal(snowLoad(T, row(-3), day(80, 90, 1), row(0), row(5), now), 1); // ten centimetres of fresh snow
  near(snowLoad(T, row(-3), day(80, 82, 1), row(0), row(5), now), 0.44, 1e-9);
  assert.ok(snowLoad(T, row(-3), day(20, 30, 1), row(0), row(45), now) < 0.1); // a storm blows it away
  assert.equal(snowLoad(T, T.map((_, i) => (i < 60 ? -5 : 4)), day(10, 30, 1), row(0), row(5), now), 0); // thaw after a snowy night
  assert.equal(snowLoad(T, row(-3), day(80, 90, 1), row(0), row(5), 79 * H), 0); // the future does not count
});

test('roads: bends are kept, and he follows them from one place to the next', () => {
  // a straight kilometre, then a bend of 90 degrees with a radius of 200 metres, then another straight kilometre: a vertex every 10 metres
  const pts: [number, number][] = [], k = Math.cos((65 * Math.PI) / 180) * 111.32, put = (x: number, y: number) => pts.push([65 + y / 111.32, 22 + x / k]);
  for (let s = 0; s < 1; s += 0.01) put(0, s); for (let a = 0; a < 90; a += 3) put(0.2 - 0.2 * Math.cos((a * Math.PI) / 180), 1 + 0.2 * Math.sin((a * Math.PI) / 180)); for (let s = 0; s <= 1; s += 0.01) put(0.2 + s, 1.2);
  let la = 0, lo = 0, str = ''; const enc = (v: number) => { v = v < 0 ? ~(v << 1) : v << 1; for (; v >= 32; v >>= 5) str += String.fromCharCode((32 | (v & 31)) + 63); str += String.fromCharCode(v + 63); };
  for (const [p, q] of pts) { const A = Math.round(p * 1e5), B = Math.round(q * 1e5); enc(A - la); enc(B - lo); la = A; lo = B; }
  const all = decode(str, 0), few = decode(str), bent = decode(str, 0.15, 0.003), worst = (l: RoadPt[]) => Math.max(...all.map((p) => nearest(l, p[0], p[1]).d));
  assert.equal(all.length, pts.length); assert.ok(few.length < 20 && worst(few) > 0.008, `${few.length} ${worst(few)}`); assert.ok(bent.length < 32 && worst(bent) < 0.0045, `${bent.length} ${worst(bent)}`);
  assert.deepEqual(bent.filter((p) => !p[3]), few, 'without the extra bends it is the road along which the original site counts');
  near(bent.at(-1)![2], all.at(-1)![2], 1e-9); assert.ok(bent.every((p, i) => !i || p[2] > bent[i - 1][2])); // the kilometres stay the same
  const a = [65 + 0.8 / 111.32, 22 + 0.01 / k], b = [65 + 1.2 / 111.32, 22 + 0.6 / k], w = along(all, a, b)!; assert.ok(w.length > 40); assert.deepEqual([w[0], w.at(-1)], [a, b]);
  const back = along(all, b, a)!; assert.ok(Math.abs(back.length - w.length) < 2 && back[1][1] > back.at(-2)![1]);
  assert.equal(along(all, [65, 22.1], b), null); // he is not on this road
  assert.equal(along(all, a, a)!.length, 2);
  // where he looks on the way: along the road, also when his phone puts him 25 metres beside it at the end
  const km = (l: [number, number][]) => { let s = 0; return l.map((p, i) => [p[0], p[1], (s += i ? Math.hypot((p[0] - l[i - 1][0]) * 111.32, (p[1] - l[i - 1][1]) * k) : 0)]); }, off: [number, number] = [b[0] + 0.025 / 111.32, b[1]];
  const l = looks(km(along(all, a, off)!), 90)!; near(l[0], 0, 3); near(l.at(-1)!, 90, 3); assert.ok(l.every((d) => d >= 0 && d < 93) && l.some((d) => d > 30 && d < 60), l.map(Math.round).join(' '));
  // the scene had driven him 300 metres ahead, then he is put back to what his phone told: he keeps looking where he drives
  const ahead = [65 + 1.2 / 111.32, 22 + 0.9 / k]; assert.equal(looks(km(along(all, ahead, b)!), 90), null); assert.ok(looks(km(along(all, b, ahead)!), 90)); assert.ok(looks(km(along(all, ahead, b)!), 270), 'really turned around: his phone says so too'); assert.ok(looks(km(along(all, ahead, b)!), null));
  // the bend itself is no turning around: at its end his phone looks to the east, he came from the south
  assert.ok(looks(km(along(all, a, [65 + 1.2 / 111.32, 22 + 0.24 / k])!), 90)); const east = (m: number): [number, number] => [b[0], b[1] + m / 1000 / k]; assert.equal(looks(km([east(0), east(10), east(20)]), 90), null, 'a few metres tell nothing'); assert.equal(looks(km([east(0), east(500)]), 90), null);
});
