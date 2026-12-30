import { test } from 'node:test';
import assert from 'node:assert/strict';
import { query, spotsOf, type El } from '../server/osm.ts';
import { answer, spotsHere, stands, type Raw, type Sources, type Store } from '../server/now.ts';

const LAT = 65.6, LON = 22.1, dy = (m: number): number => LAT + m / 111320, dx = (m: number): number => LON + m / (111320 * Math.cos((LAT * Math.PI) / 180));
const node = (m: number, e: number, tags: Record<string, string>): El => ({ type: 'node', lat: dy(m), lon: dx(e), tags });
/** a house from metres north and east to metres north and east */
const house = (n0: number, e0: number, n1: number, e1: number, tags: Record<string, string>): El => ({ type: 'way', geometry: [[n0, e0], [n0, e1], [n1, e1], [n1, e0], [n0, e0]].map(([n, e]) => ({ lat: dy(n), lon: dx(e) })), tags });

test('osm: distances go to the wall, inside it is zero', () => {
  const [a] = spotsOf([house(40, -10, 60, 10, { amenity: 'fast_food', name: 'Burger Test', opening_hours: 'Mo-Su 10:00-22:00' })], LAT, LON);
  assert.ok(Math.abs(a.m - 40) <= 1, `${a.m}`); assert.equal(a.kind, 'burger'); assert.equal(a.hours, 'Mo-Su 10:00-22:00'); assert.ok(Math.abs(a.at![0] - dy(48)) < 1e-4);
  assert.equal(spotsOf([house(-20, -20, 20, 20, { tourism: 'hotel' })], LAT, LON)[0].m, 0); assert.deepEqual(spotsOf([node(400, 0, { amenity: 'cafe' })], LAT, LON), [], 'out of reach');
});
test('osm: a station and its own shop are one place with staff, pumps alone are not', () => {
  const l = spotsOf([node(50, 0, { amenity: 'fuel', name: 'Circle K' }), node(30, 5, { shop: 'convenience', name: 'Circle K' }), node(120, 0, { amenity: 'fuel', name: 'St1', shop: 'no' }), node(200, 0, { amenity: 'fuel', name: 'Tanka' }), node(90, 90, { amenity: 'fuel', name: 'Shell', shop: 'kiosk' })], LAT, LON);
  assert.deepEqual(l.map((s) => [s.name, s.staff]), [['Circle K', true], ['St1', false], ['Shell', true], ['Tanka', false]]); assert.equal(l[0].m, 30);
});
test('osm: what counts as a place', () => {
  const k = (t: Record<string, string>): string => spotsOf([node(10, 0, t)], LAT, LON)[0]?.kind ?? '-';
  assert.equal(k({ tourism: 'hostel' }), 'hotel'); assert.equal(k({ railway: 'station', name: 'X' }), 'station'); assert.equal(k({ highway: 'bus_stop', name: 'X' }), 'stop'); assert.equal(k({ highway: 'bus_stop' }), '-'); assert.equal(k({ amenity: 'toilets' }), 'wc');
  assert.equal(k({ barrier: 'border_control' }), 'border'); assert.equal(k({ tourism: 'viewpoint', name: 'X' }), 'sight'); assert.equal(k({ tourism: 'viewpoint' }), '-'); assert.equal(k({ shop: 'supermarket', name: 'X' }), 'shop'); assert.equal(k({ shop: 'hairdresser', name: 'X' }), '-'); assert.equal(k({ shop: 'supermarket' }), '-');
  for (const v of ['hospital', 'clinic', 'police', 'pharmacy']) assert.equal(k({ amenity: v, name: 'X' }), '-', v + ' is nobody\'s business');
  assert.match(query(65.60302, 22.13663), /around:350,65\.60302,22\.13663/); assert.doesNotMatch(query(1, 2), /hospital|clinic|police/);
});
test('osm: a stop that is called after a house goes without a name, the address is somebody\'s home', () => {
  const l = spotsOf([node(44, 0, { highway: 'bus_stop', name: 'Kylätie 1250' }), node(-90, 0, { highway: 'bus_stop', name: 'Kylätie 1261 B' }), node(300, 0, { highway: 'bus_stop', name: 'Torget' })], LAT, LON);
  assert.deepEqual(l.map((s) => [s.kind, s.name, s.m]), [['stop', null, 44], ['stop', 'Torget', 300]]);
});
test('osm: a pair of platforms is one stop', () => { assert.equal(spotsOf([node(10, 0, { highway: 'bus_stop', name: 'Torget' }), node(40, 0, { highway: 'bus_stop', name: 'Torget' })], LAT, LON).length, 1); });

const NOW = 1_800_000_000_000, raw = (m: Partial<Raw> = {}): Raw => ({ lat: LAT, lon: LON, at: NOW - 5e3, kmh: 0, heading: null, alt: null, car: false, ...m });
const cafe = { kind: 'cafe' as const, name: 'Kafé', m: 20, at: [LAT, LON] as [number, number] };
const from = (phone: Raw | null, minutes: number): Sources & { asked: string[] } => { const asked: string[] = []; return { asked, async phone() { return phone; }, async last() { return [LAT, LON, (NOW - minutes * 6e4) / 1e3]; }, async tiles() { return 'x'; }, async place() { return null; }, async spots() { asked.push('spots'); return [cafe]; }, async heard() { asked.push('chat'); return { from: 0, to: NOW, lines: 3, words: { food: 2 } }; } }; };
test('answer: places and chat while he stands', async () => {
  const s = from(raw(), 30), a = await answer(s, NOW); assert.deepEqual(a.spots, [cafe]); assert.equal(a.heard?.words.food, 2); assert.equal(a.since, NOW - 30 * 6e4); assert.equal(a.land, 'se'); assert.equal(a.hidden, false);
});
test('answer: the name of a hotel never leaves the server', async () => {
  const s = { ...from(raw(), 300), async spots() { return [{ kind: 'hotel' as const, name: 'Hotell Exempel', m: 20 }, cafe]; } }; assert.doesNotMatch(JSON.stringify(await answer(s, NOW)), /Exempel/);
});
test('answer: nobody is asked while he drives or hides where he is', async () => {
  for (const [p, min] of [[raw({ kmh: 80, car: true }), 0], [raw(), 1], [null, 30]] as [Raw | null, number][]) { const s = from(p, min), a = await answer(s, NOW); assert.deepEqual(s.asked, [], `${min}`); assert.deepEqual(a.spots, []); assert.equal(a.heard, null); assert.equal(a.hidden, !p); }
  assert.ok(stands(raw({ kmh: 21, at: NOW - 36e5 }), NOW - 36e5, NOW), 'silent since the last metres of his ride');
});
test('answer: the hour he reached the globe comes with it', async () => {
  const t = NOW - 5 * 864e5; assert.equal((await answer({ ...from(raw(), 1), async goal() { return t; } }, NOW)).goal, t); assert.equal((await answer(from(raw(), 1), NOW)).goal, null);
});
test('answer: broken sources leave a gap, not an error', async () => {
  const no = async () => { throw Error('down'); }, a = await answer({ phone: no, tiles: no, place: no, spots: no, heard: no, async last() { return [LAT, LON, NOW / 1e3 - 600]; } }, NOW); assert.equal(a.hidden, true); assert.equal(a.silent, true, 'nobody knows whether he hides'); assert.deepEqual(a.spots, []); assert.equal(a.lat, LAT); assert.equal((await answer(from(null, 30), NOW)).silent, undefined, 'he hides');
});
test('places around him are remembered: another process finds them in the store', async () => {
  let had: Awaited<ReturnType<Store['get']>> = { lat: 10, lon: 10, all: [node(10, 0, { amenity: 'cafe', name: 'X' })].map((e) => ({ ...e, lat: 10.0001, lon: 10 })) }; const store: Store = { async get() { return had; }, async set(k) { had = k; } };
  const l = await spotsHere(store, null, 10, 10); assert.equal(l[0].name, 'X'); had = null; assert.equal((await spotsHere(store, null, 10.0003, 10)).length, 1, 'thirty metres further nobody is asked again');
});
