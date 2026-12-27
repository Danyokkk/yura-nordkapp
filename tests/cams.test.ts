// Which road camera is shown, and which of its pictures: the choice must follow his real way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { RoadPt } from '../src/core/roads.ts';
import { beside, best, order, picture, place, working, type Feature, type RoadCam } from '../src/data/cams.ts';

const feature = (id: string, lat: number, lon: number, more: Partial<Feature['properties']> = {}): Feature => ({ id, geometry: { coordinates: [lon, lat, 0] }, properties: { collectionStatus: 'GATHERING', presets: [{ id: id + '01', inCollection: true }], ...more } });
/** a road due north along 25.7 degrees, a point every 150 metres; kilometres to its end */
const road: RoadPt[] = Array.from({ length: 2000 }, (_, i) => [66 + i * 0.00135, 25.7, (1999 - i) * 0.15]);
const NOW = Date.parse('2026-12-28T10:00:00Z');

test('only cameras that take pictures now are used', () => {
  const l = working([feature('A', 66.5, 25.7), feature('B', 66.6, 25.7, { collectionStatus: 'REMOVED_TEMPORARILY' }), feature('C', 66.7, 25.7, { presets: [{ id: 'C01', inCollection: false }] }), feature('D', 66.8, 25.7, { presets: undefined })]);
  assert.deepEqual(l, [{ id: 'A', lat: 66.5, lon: 25.7 }]);
});

test('cameras beside his road, in the order he passes them, with their kilometres', () => {
  const l = beside([{ id: 'far', lat: 66.5, lon: 25.8 }, { id: 'second', lat: 67.5, lon: 25.7005 }, { id: 'first', lat: 66.27, lon: 25.6995 }, { id: 'south', lat: 65.2, lon: 25.7 }, { id: 'edge', lat: 66.45, lon: 25.706 }], road);
  assert.deepEqual(l.map((c) => c.id), ['first', 'edge', 'second']);
  assert.ok(Math.abs(l[0].fin - (1999 - 200) * 0.15) < 0.1, `kilometres ${l[0].fin}`);
});

test('the nearest camera counts, one ahead of him rather than one behind', () => {
  const cam = (id: string, fin: number): RoadCam => ({ id, lat: 0, lon: 0, fin }), l = [cam('behind', 110), cam('ahead', 86), cam('later', 40)];
  assert.equal(best(l, 100)?.cam.id, 'ahead'); assert.equal(best(l, 100)?.km, 14);
  assert.equal(best(l, 105)?.cam.id, 'behind'); assert.equal(best(l, 105)?.km, -5);
  assert.equal(best(l, 300), null); assert.equal(best([], 10), null);
});

const presets = [{ id: 'X09', inCollection: true, direction: 'SPECIAL_DIRECTION', presentationName: 'Tienpinta' }, { id: 'X07', inCollection: true, direction: 'SPECIAL_DIRECTION', presentationName: 'Järvimaisema' }, { id: 'X02', inCollection: true, direction: 'DECREASING_DIRECTION' }, { id: 'X01', inCollection: true, direction: 'INCREASING_DIRECTION' }, { id: 'X05', inCollection: false, direction: 'INCREASING_DIRECTION' }];
const times = presets.map((p) => ({ id: p.id, measuredTime: '2026-12-28T09:50:00Z' }));

test('the picture of the road ahead of him comes first, the asphalt last', () => {
  const on = (roadNumber: number, t = times) => order(feature('X', 0, 0, { presets, roadAddress: { roadNumber } }), t, NOW).map((v) => v.id);
  assert.deepEqual(on(4), ['X01', 'X02', 'X07', 'X09']);
  assert.deepEqual(on(29), ['X02', 'X01', 'X07', 'X09']); // counted from Kemi to Tornio, he drives the other way
  assert.deepEqual(on(92), ['X02', 'X01', 'X07', 'X09']); // counted from the border to Kaamanen
  assert.deepEqual(on(4, times.map((t) => (t.id === 'X01' ? { ...t, measuredTime: '2026-12-27T20:00:00Z' } : t))), ['X02', 'X07', 'X09']); // an old picture is not shown
  assert.deepEqual(on(4, []), []);
});

test('address and place name of a picture', () => {
  const v = order(feature('X', 0, 0, { presets, roadAddress: { roadNumber: 4 } }), times, NOW)[0];
  assert.equal(picture(v), `https://weathercam.digitraffic.fi/X01.jpg?t=${Date.parse('2026-12-28T09:50:00Z') / 1000}`);
  assert.equal(picture(v, true), `https://weathercam.digitraffic.fi/X01.jpg?thumbnail=true&t=${Date.parse('2026-12-28T09:50:00Z') / 1000}`);
  assert.equal(place(feature('X', 0, 0, { municipality: 'Sodankylä', roadAddress: { roadNumber: 4 } })), 'Соданкюля, траса 4'); assert.equal(place(feature('X', 0, 0, { municipality: 'Pello' })), 'Pello');
});
