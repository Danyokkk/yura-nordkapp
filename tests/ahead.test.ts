// The last part of his way: what he passes, whether the road to the globe is open, and the cameras of Norway beside it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CIRCLE, miles, shareBy } from '../src/core/miles.ts';
import { beside, picture } from '../src/data/cams.ts';
import { CAPE_CAM, capeWeather, lastRoad, nextConvoy, norPlace, norwegian, sites, type AirRow, type CamRow, type RoadRow, type Row } from '../src/data/norway.ts';

/** a road from south of the Arctic Circle to the globe through the places that matter, a point about every 300 metres */
const knots = [[66.5, 25.73], [69.4, 25.85], [70.0808, 24.916], [70.8914, 25.679], [71.09148, 25.78156], [71.1694, 25.7831]], dist = (a: number[], b: number[]): number => Math.hypot((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 111.2;
const road = (() => {
  const p = knots.flatMap((a, i) => { const b = knots[i + 1]; if (!b) return [a]; const n = Math.ceil(dist(a, b) / 0.3); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }), out: [number, number, number][] = []; let km = 0;
  for (let i = p.length - 1; i >= 0; i--) { if (i < p.length - 1) km += dist(p[i], p[i + 1]); out.unshift([p[i][0], p[i][1], km]); } return out;
})(), whole = road[0][2], land = (lat: number): string => (lat < 69.4 ? 'fi' : 'no');

test('what he passes comes in the order of the road, with true distances', () => {
  const l = miles(road, land, whole - 100), at = (id: string): number => l.find((m) => m.id === id)!.fin;
  assert.deepEqual(l.map((m) => m.id), ['circle', 'dark', 'no', 'sea', 'tunnel', 'turn', 'end']);
  assert.ok(Math.abs(whole - at('circle') - (CIRCLE - 66.5) * 111.2) < 0.2); assert.ok(Math.abs(whole - at('no') - dist(knots[0], knots[1])) < 0.4);
  assert.ok(at('turn') > 8 && at('turn') < 10); assert.equal(at('end'), 0);
});
test('nothing that lies behind him or on another road is told', () => {
  const l = miles(road.slice(1500), land, null).map((m) => m.id); assert.ok(!l.includes('circle') && !l.includes('no')); assert.deepEqual(l.slice(-1), ['end']);
  assert.deepEqual(miles([[70.1, 23, 90], [70.2, 23, 0]], () => 'no', null).map((m) => m.id), ['end']); assert.deepEqual(miles([], land, null), []);
});
test('how many of the simulated futures are there by a certain hour', () => {
  const e = [10, 20, 30, 40, 50]; assert.equal(shareBy(e, 5), 0); assert.equal(shareBy(e, 60), 1); assert.equal(shareBy(e, 30), 0.5); assert.equal(shareBy(e, 25), 0.375); assert.equal(shareBy([], 5), 0); assert.equal(shareBy([7, 7, 7], 7), 1);
});

const report = (types: string, from: string, to: string | null, more: Partial<RoadRow> = {}): Row<RoadRow> => ({ geometry: null, properties: { SITUATION_ID: 'A', SECONDARY_TYPES: types, DESCRIPTION: null, START_TIME: from, END_TIME: to, COORDINATES_FOR_DISPLAY_LATITUDE: 71.1, ...more } });
test('the last road: open until the winter rules begin, then only behind the snow plough', () => {
  const winter = [report('closedPermanentlyForTheWinter', '2027-01-01T00:00:00+01:00', '2027-04-27T00:00:00+02:00'), report('convoyService', '2027-01-01T00:00:00+01:00', '2027-04-27T00:00:00+02:00')], T = (s: string): number => Date.parse(s);
  assert.deepEqual(lastRoad(winter, T('2026-12-29T10:00:00Z')), { state: 'open', from: T('2026-12-31T23:00:00Z') });
  assert.deepEqual(lastRoad(winter, T('2027-01-02T10:00:00Z')), { state: 'convoy', from: null });
  assert.deepEqual(lastRoad(winter, T('2027-05-02T10:00:00Z')), { state: 'open', from: null });
});
test('a storm closes it, reports from further south do not', () => {
  const now = Date.parse('2026-12-29T10:00:00Z'), storm = report('roadClosed', '2026-12-29T08:00:00Z', null, { SITUATION_ID: 'B' });
  assert.equal(lastRoad([storm], now).state, 'closed'); assert.equal(lastRoad([{ ...storm, properties: { ...storm.properties, COORDINATES_FOR_DISPLAY_LATITUDE: 70.6 } }], now).state, 'open');
  assert.equal(lastRoad([report('badWeather', '2026-12-29T08:00:00Z', null, { DESCRIPTION: 'Kolonnekjøring på grunn av uvær' })], now).state, 'convoy');
  assert.equal(lastRoad([report('slippery', '2026-12-29T08:00:00Z', null)], now).state, 'open'); assert.equal(lastRoad([report('roadClosed', '2026-12-28T08:00:00Z', '2026-12-29T09:00:00Z')], now).state, 'open'); assert.equal(lastRoad([], now).state, 'open');
});
test('the next convoy by the clocks of Norway', () => {
  const at = (s: string): string => new Date(nextConvoy(Date.parse(s))).toISOString();
  assert.equal(at('2027-01-01T05:00:00Z'), '2027-01-01T07:30:00.000Z'); assert.equal(at('2027-01-01T07:30:00Z'), '2027-01-01T09:00:00.000Z'); assert.equal(at('2027-01-01T18:31:00Z'), '2027-01-02T07:30:00.000Z');
});
test('weather at the globe only while its station talks', () => {
  const row = (t: string): Row<AirRow>[] => [{ geometry: null, properties: { AIR_TEMPERATURE: -2.3, WIND_SPEED: 10, MAXIMUM_WIND_SPEED: null, MEASUREMENT_TIME: t } }], now = Date.parse('2026-12-27T11:30:00Z');
  assert.deepEqual(capeWeather(row('2026-12-27T12:00:00+01:00'), now), { temp: -2.3, wind: 36, gust: null, at: Date.parse('2026-12-27T11:00:00Z') });
  assert.equal(capeWeather(row('2026-12-27T06:00:00+01:00'), now), null); assert.equal(capeWeather([], now), null);
});

const cam = (id: string, lat: number, lon: number, to: string | null, state = 'videoOrImagesAvailable', name = 'Nordkapp', no = 'E69'): Row<CamRow> => ({ geometry: { coordinates: [lon, lat] }, properties: { CAMERA_ID: id, DESCRIPTION: name, ORIENTATION_DESCRIPTION: to, STATUS_STILL_IMAGE_AVAILABILITY: state, ROAD_NUMBER: no } });
test('cameras of Norway: one mast with two pictures, the way ahead first, broken ones and slopes left out', () => {
  const l = sites([cam('3001033_1', 70.1764, 23.8919, 'Alta', undefined, 'Levddon', 'E6'), cam('3001033_2', 70.1764, 23.8919, 'Skaidi', undefined, 'Levddon', 'E6'), cam('2000012_1', 71.15675, 25.7792, 'Nordkapp'), cam('3001034_1', 71.035, 25.8325, 'Honningsvåg', 'videoOrImagesUnavailableDueToCameraFault'), cam('3001036_1', 71.0147, 25.8894, null), cam('3001150_1', 70.8914, 25.679, null, undefined, 'Vesterpollen')]);
  assert.deepEqual(l.map((s) => s.id), ['no:3001033', CAPE_CAM, 'no:3001150']); assert.deepEqual(l[0].views, [{ id: 'no:3001033_2', way: 1 }, { id: 'no:3001033_1', way: -1 }]); assert.equal(l[1].views[0].way, 1); assert.equal(l[2].views[0].way, 2);
  assert.equal(norPlace(l[1]), 'Нордкап, траса E 69'); assert.equal(norPlace({ name: 'Suossjavri', road: 'R92' }), 'Suossjavri, траса 92'); assert.ok(norwegian(CAPE_CAM) && !norwegian('C1450001'));
  assert.equal(picture({ id: 'no:2000012_1', way: 1, at: 6e4 }), 'https://kamera.atlas.vegvesen.no/api/images/2000012_1?t=60'); assert.deepEqual(beside(l, road).map((c) => c.id), ['no:3001150', CAPE_CAM]);
});
