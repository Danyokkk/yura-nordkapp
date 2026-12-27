// The real place around him: metres on the map, the road he is on and where it leads. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Frame } from '../src/core/frame.ts';
import { Net, STEP, along, below, course, mouth, project, roadAt, thin, type Cls, type Way } from '../src/core/course.ts';
import { decode } from '../src/core/roads.ts';
import { cachedRoute, closely } from '../src/data/api.ts';
import { cut, within } from '../src/data/ways.ts';

const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);
/** a road through points: x to the west, z to the north, metres */
const way = (p: [number, number][], cls: Cls = 'primary', more: Partial<Way> = {}): Way => ({ p: Float64Array.from(p.flat()), cls, one: 0, ramp: false, paved: true, over: '', half: 3.75, ...more });
const net = (...w: Way[]) => { const n = new Net(); n.add(w); return n; };
/** his road from a place on; he looks along ux, uz and drives */
const drive = (n: Net, x: number, z: number, ux: number, uz: number, ahead = 500, behind = 50, plan: [number, number][] | null = null) => course(n, roadAt(n.ways, x, z, ux, uz, 30, true)!, ahead, behind, plan);
const end = (c: { n: number; x: Float64Array; z: Float64Array }) => [c.x[c.n - 1], c.z[c.n - 1]] as const;

test('a place on the map and back; west is to the left of north', () => {
  const f = new Frame(65.6, 22.1), [x, z] = f.at(65.609, 22.1); near(x, 0); near(z, 1001, 3);
  assert.ok(f.at(65.6, 22.0)[0] > 4000 && f.at(65.6, 22.2)[0] < -4000);
  const [lat, lon] = f.back(...f.at(65.71, 22.37)); near(lat, 65.71, 1e-9); near(lon, 22.37, 1e-9);
  const t = f.tiles(14, 0, 0, 1); assert.equal(t.length, 1); const b = f.box(t[0].z, t[0].x, t[0].y); assert.ok(b.w > 0 && b.e < 0 && b.n > 0 && b.s < 0);
});

test('in a car a road across his way is not his, on foot the nearest one is', () => {
  const his = way([[0, -500], [0, 500]]), across = way([[-500, 0], [500, 0]], 'secondary');
  assert.equal(roadAt([across, his], 3, 1, 0, 1, 30, true)!.at.way, his);
  assert.equal(roadAt([across, his], 9, 1, 0, 1, 30, false)!.at.way, across);
  assert.equal(roadAt([his], 0, 0, 0, -1, 30, true)!.to, -1); // against the points of the line
  assert.equal(roadAt([his], 80, 0, 0, 1, 30, true), null);
});

test('his road is a smooth line with a point every two metres', () => {
  const c = drive(net(way([[0, -200], [0, 200], [60, 420]])), 0, 0, 0, 1, 300, 100);
  for (let i = 1; i < c.n; i++) near(Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1]), STEP, 0.35);
  near(c.x[c.here], 0, 0.1); near(c.z[c.here], 0, 1.1);
  const q = project(c, 5, 50); near(q.d, 5, 0.1); const p = along(c, q.s); near(p.x, 0, 0.1); near(p.z, 50, 0.1); near(p.uz, 1, 1e-3);
});

test('it goes on over the gap between two map sheets', () => {
  const [x, z] = end(drive(net(way([[0, -100], [0, 100]]), way([[0.6, 101.7], [0, 600]])), 0, 0, 0, 1)); near(x, 0, 1); assert.ok(z > 480);
});

test('where roads meet the plan tells which one is his', () => {
  const n = net(way([[0, -200], [0, 100]]), way([[0, 100], [0, 700]]), way([[0, 100], [600, 130]], 'tertiary'));
  assert.ok(end(drive(n, 0, 0, 0, 1))[1] > 450);
  const [x, z] = end(drive(n, 0, 0, 0, 1, 500, 50, [[0, -200], [0, 100], [600, 130]])); assert.ok(x > 350 && z < 140, `${x} ${z}`);
});

test('a roundabout is driven counter-clockwise and left where he has to leave it', () => {
  const ring: [number, number][] = Array.from({ length: 21 }, (_, i) => [15 * Math.sin((i * Math.PI) / 10), 100 + 15 * Math.cos((i * Math.PI) / 10)]); ring[20] = ring[0];
  const n = net(way([[0, -200], [0, 85]]), way(ring), way([[0, 115], [0, 600]]), way([[15, 100], [600, 100]]), way([[-15, 100], [-600, 100]]));
  const left = drive(n, 0, 0, 0, 1, 500, 50, [[0, -200], [0, 85], [-15, 100], [0, 115], [15, 100], [600, 100]]); // to the west: around by the east and the north
  assert.ok(end(left)[0] > 300 && Math.min(...left.x) < -11 && Math.max(...left.z) > 111, `${end(left)} ${Math.min(...left.x)}`);
  const right = drive(n, 0, 0, 0, 1, 500, 50, [[0, -200], [0, 85], [-15, 100], [-600, 100]]);
  assert.ok(end(right)[0] < -300 && Math.max(...right.x) < 3 && Math.max(...right.z) < 106, `${end(right)}`);
  const on = drive(n, 0, 0, 0, 1); assert.ok(end(on)[1] > 400 && Math.min(...on.x) < -11 && Math.max(...on.x) < 4, `${end(on)} ${Math.min(...on.x)} ${Math.max(...on.x)}`); // nobody knows: straight on
});

test('a roundabout that is drawn as several arcs is one all the same', () => {
  const at = (i: number): [number, number] => [15 * Math.sin((i * Math.PI) / 10), 100 + 15 * Math.cos((i * Math.PI) / 10)], arc = (a: number): [number, number][] => Array.from({ length: 6 }, (_, k) => at((a + k) % 20));
  const arms = () => [way([[0, -200], [0, 85]]), way([[0, 115], [0, 600]]), way([[15, 100], [600, 100]]), way([[-15, 100], [-600, 100]])];
  const n = net(...arms(), way(arc(0), 'tertiary', { one: 1, half: 3 }), way(arc(5), 'secondary', { one: 1 }), way(arc(10).reverse(), 'secondary', { one: -1 }), way(arc(15), 'secondary', { one: 1 }));
  assert.equal(n.rings.size, 1); assert.equal(n.ways.length, 5); assert.equal([...n.rings.keys()][0].cls, 'secondary');
  const left = drive(n, 0, 0, 0, 1, 500, 50, [[0, -200], [0, 85], [-15, 100], [0, 115], [15, 100], [600, 100]]);
  assert.ok(end(left)[0] > 300 && Math.min(...left.x) < -11 && Math.max(...left.z) > 111, `${end(left)} ${Math.min(...left.x)}`);
  // one-way streets around a block of houses, and a circle with a gap, are none
  const c: [number, number][] = [[0, 0], [-60, 0], [-60, 60], [0, 60]]; assert.equal(net(...c.map((p, i) => way([p, c[(i + 1) % 4]], 'minor', { one: 1 }))).rings.size, 0);
  assert.equal(net(way(arc(0), 'secondary', { one: 1 }), way(arc(5), 'secondary', { one: 1 }), way(arc(10), 'secondary', { one: 1 })).rings.size, 0);
});

test('the other carriageway ends a little way after it has become one with his road', () => {
  const both = way([[0, -400], [0, 0]]), n = net(both, way([[0, 0], [-6, 40], [-6, 700]], 'primary', { one: 1 }), way([[6, 700], [6, 40], [0, 0]], 'primary', { one: 1 }));
  const his = drive(n, 0, -100, 0, 1, 700, 200), line = Array.from({ length: his.n }, (_, i): [number, number] => [his.x[i], his.z[i]]); assert.ok(end(his)[0] < -5 && end(his)[1] > 550);
  const o = roadAt(n.ways, 6, 300, 0, -1, 30, true)!, c = course(n, o, 900, 200, line.slice().reverse(), line, (w) => w === both), [x, z] = end(c);
  near(x, 0, 0.5); near(z, -30, 2.5); near(c.tail[1], 30, 2.5); assert.equal(c.tail[0], 0); assert.ok(c.z[0] > 480 && c.x[0] > 5); // on the way back it has not reached his road yet
});

test('a road that comes back to where it began keeps its length', () => {
  const l: number[][] = Array.from({ length: 41 }, (_, i) => [200 * Math.sin((i * Math.PI) / 20), 200 - 200 * Math.cos((i * Math.PI) / 20)]);
  const t = thin(l, 0.2); let s = 0; for (let i = 1; i < t.length; i++) s += Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]); assert.ok(s > 1230, `${s}`);
  assert.deepEqual(thin([[0, 0], [5, 0.01], [10, 0]], 0.2), [[0, 0], [10, 0]]);
});

test('a long tunnel ends his road at the mouth, a short one does not', async () => {
  const hill = (m: number) => net(way([[0, -300], [0, 200]]), way([[0, 200], [0, 200 + m]], 'primary', { over: 'tunnel' }), way([[0, 200 + m], [0, 2000]]));
  const deep = hill(900), c = drive(deep, 0, 0, 0, 1, 800); assert.equal(c.gate, true); near(end(c)[1], 200, 3);
  const low = drive(hill(90), 0, 0, 0, 1, 800); assert.equal(low.gate, false); assert.ok(end(low)[1] > 700);
  const b = below(deep.ways, 4, 600)!; assert.ok(b); const m = (await mouth(deep, b, 0, 1, async () => {}))!; near(m.at.z, 175, 0.5); assert.equal(m.to, 1);
  const back = (await mouth(deep, below(deep.ways, 0, 600)!, 0, -1, async () => {}))!; near(back.at.z, 1125, 0.5); assert.equal(back.to, -1); // he came from the other side
  assert.equal(below(deep.ways, 0, 100), null);
});

test('lines end exactly at the edge of a map sheet', () => {
  const p = cut([{ x: -20, y: 50 }, { x: 60, y: 50 }, { x: 140, y: 90 }], 100); assert.equal(p.length, 1); assert.deepEqual([p[0][0].x, p[0].at(-1)!.x, p[0].at(-1)!.y], [0, 100, 70]);
  assert.equal(within(1, 1, [[0, 0], [2, 0], [2, 2], [0, 2]]), true); assert.equal(within(3, 1, [[0, 0], [2, 0], [2, 2], [0, 2]]), false);
});

test('the planned road is known with every bend of it', () => {
  // a line in Google's format with a point every hundred metres or so
  const enc = (l: [number, number][]) => { let a = 0, b = 0, s = ''; const put = (v: number) => { v = v < 0 ? ~(v << 1) : v << 1; for (; v >= 32; v >>= 5) s += String.fromCharCode((32 | (v & 31)) + 63); s += String.fromCharCode(v + 63); }; for (const [p, q] of l) { const x = Math.round(p * 1e5), y = Math.round(q * 1e5); put(x - a); put(y - b); a = x; b = y; } return s; };
  const g = enc(Array.from({ length: 300 }, (_, i) => [65 + i * 0.001, 22 + (i % 2) * 0.0003]));
  assert.equal(decode(g, 0).length, 300); assert.ok(decode(g).length <= 300);
  (globalThis as any).localStorage = { getItem: (k: string) => (k === 'yuraRoad' ? JSON.stringify({ at: Date.now(), n: 0, g }) : null), setItem() {} };
  assert.ok(cachedRoute()); const l = closely(65.1, 22.0001, 3)!; near(l[0][0], 65.1, 0.0021); assert.ok(l.length > 24 && l.length < 32, `${l.length}`);
  assert.equal(closely(65.1, 22.4), null);
});
