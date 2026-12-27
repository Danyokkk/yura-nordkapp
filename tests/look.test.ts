import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PbfWriter } from 'pbf';
import { ask, look, read, type Eyes, type Memory } from '../server/look.ts';
import { answer, type Sources } from '../server/now.ts';
import { dist } from '../src/core/route.ts';
import { placeAt, roadName, spotAt, tilesFrom } from '../src/data/around.ts';

const MIN = 6e4, NOW = 1_800_000_000_000, JPEG = Buffer.from('ffd8ffe0', 'hex');
/** eyes that remember, count what they cost and see what they are told to see */
const eyes = (o: Partial<Eyes> = {}, start: Memory | null = null): Eyes & { m: Memory | null; asked: number; looked: number } => {
  const e: Eyes & { m: Memory | null; asked: number; looked: number } = { m: start, asked: 0, looked: 0,
    load: async () => structuredClone(e.m), save: async (m: Memory) => { e.m = structuredClone(m); },
    picture: async () => { e.looked++; return { at: NOW - 2 * MIN, id: 'p' + e.looked, jpeg: JPEG }; },
    ask: async () => { e.asked++; return { act: 'eating' as const, room: 'gas_station' as const, sure: 0.9 }; }, ...o };
  return e;
};

test('look: once in ten minutes, however many people come', async () => {
  const e = eyes();
  assert.deepEqual(await look(e, NOW), [{ at: NOW - 2 * MIN, act: 'eating', room: 'gas_station', sure: 0.9 }]);
  for (let i = 1; i < 10; i++) assert.equal((await look(e, NOW + i * MIN)).length, 1);
  assert.equal(e.asked, 1);
  await look(e, NOW + 10 * MIN); assert.equal(e.asked, 2);
});
test('look: the same picture is not paid for twice, no picture costs nothing', async () => {
  const same = eyes({ picture: async () => ({ at: NOW, id: 'x', jpeg: JPEG }) });
  await look(same, NOW); await look(same, NOW + 11 * MIN); assert.equal(same.asked, 1);
  const off = eyes({ picture: async () => null }); assert.deepEqual(await look(off, NOW), []); assert.equal(off.asked, 0);
});
test('look: without a shared memory nobody spends money', async () => {
  const e = eyes({ save: async () => {} }); assert.deepEqual(await look(e, NOW), []); assert.equal(e.asked, 0);
});
test('look: old looks are forgotten, a failed question leaves the earlier ones', async () => {
  const old: Memory = { tried: 0, id: '', looks: [{ at: NOW - 80 * MIN, act: 'eating', room: 'cafe', sure: 0.9 }, { at: NOW - 12 * MIN, act: 'resting', room: 'shop', sure: 0.9 }] };
  assert.deepEqual((await look(eyes({ ask: async () => null }, old), NOW)).map((l) => l.room), ['shop']);
});
test('look: only the listed words count', () => {
  assert.deepEqual(read('{"activity":"eating","place":"gas_station","confidence":"high"}'), { act: 'eating', room: 'gas_station', sure: 0.9 });
  for (const bad of ['', 'eating', '{}', '{"activity":"dancing","place":"cafe","confidence":"high"}', '{"activity":"eating","place":"cafe","confidence":"toString"}', 'null']) assert.equal(read(bad), null, bad);
});

// the real question goes to a stand-in for the API on this computer
let body: any = null, reply: object = {};
const api = createServer((q, s) => { let t = ''; q.on('data', (d) => { t += d; }).on('end', () => { body = { path: q.url, beta: q.headers['anthropic-beta'], ...JSON.parse(t) }; s.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply)); }); });
await new Promise<void>((r) => api.listen(0, '127.0.0.1', r)); after(() => api.close());
process.env.ANTHROPIC_API_KEY = 'nothing-real'; process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`; delete process.env.LOOK_MODEL;
const says = (text: string, stop_reason = 'end_turn') => ({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 30 } });
test('ask: the picture goes out with the two lists, the answer comes back as a look', async () => {
  reply = says('{"activity":"phone","place":"cafe","confidence":"medium"}');
  assert.deepEqual(await ask(JPEG), { act: 'phone', room: 'cafe', sure: 0.65 });
  assert.match(body.path, /^\/v1\/messages/); assert.equal(body.model, 'claude-opus-5-6'); assert.equal(body.fallbacks, 'default'); assert.match(body.beta, /server-side-fallback/);
  assert.equal(body.output_config.format.type, 'json_schema'); assert.ok(body.output_config.format.schema.properties.activity.enum.includes('eating'));
  assert.equal(body.messages[0].content[0].source.data, JPEG.toString('base64'));
});
test('ask: a refusal or a cut answer is no answer', async () => {
  reply = says('', 'refusal'); assert.equal(await ask(JPEG), null);
  reply = says('{"activity":"ph', 'max_tokens'); assert.equal(await ask(JPEG), null);
});

const SRC: Sources = {
  phone: async () => ({ lat: 63.29578, lon: 18.71996, at: NOW - 5 * MIN, kmh: 0, heading: null, alt: 30, car: false }), last: async () => [63.2957, 18.7199, NOW / 1e3 - 3000],
  tiles: async () => 'https://tiles.example/{z}/{x}/{y}.pbf', around: async () => ({ place: { name: 'Ерншельдсвік', kind: 'town', km: 0.8, road: null }, spot: { kind: 'fuel', name: 'Circle K', m: 96 } }),
  looks: [{ at: NOW - 4 * MIN, act: 'eating', room: 'gas_station', sure: 0.9 }], eyes: true,
};
test('now: one answer with everything', async () => {
  const n = await answer(SRC, NOW);
  assert.equal(n.land, 'se'); assert.equal(n.since, NOW - 3000e3, 'he came to this place when the recording says so'); assert.equal(n.spot?.name, 'Circle K'); assert.equal(n.look?.act, 'eating'); assert.equal(n.eyes, true);
});
test('now: he hides his location: the recorded point, and nobody tells what the stream shows', async () => {
  const n = await answer({ ...SRC, phone: async () => null }, NOW);
  assert.equal(n.hidden, true); assert.equal(n.look, null); assert.equal(n.lat, 63.2957);
});
test('now: silent sources leave their fields empty', async () => {
  const no = async () => { throw Error('silent'); }, n = await answer({ ...SRC, phone: no, tiles: no, around: no, looks: [] }, NOW);
  assert.deepEqual([n.hidden, n.place, n.spot, n.look, n.tiles], [true, null, null, null, null]); assert.equal(n.land, 'se');
});

/** a small vector tile with points: [layer, x, y (0..4096), words] */
function tile(points: [string, number, number, Record<string, string>][]): Uint8Array {
  const w = new PbfWriter();
  for (const layer of new Set(points.map((p) => p[0]))) w.writeMessage(3, (_, l: PbfWriter) => {
    const keys: string[] = [], vals: string[] = [], at = (a: string[], s: string) => (a.includes(s) ? a.indexOf(s) : a.push(s) - 1);
    l.writeVarintField(15, 2); l.writeStringField(1, layer);
    for (const [, x, y, p] of points.filter((q) => q[0] === layer)) l.writeMessage(2, (_, f: PbfWriter) => { f.writePackedVarint(2, Object.entries(p).flatMap(([k, v]) => [at(keys, k), at(vals, v)])); f.writeVarintField(3, 1); f.writePackedVarint(4, [9, x << 1, y << 1]); }, null);
    keys.forEach((k) => l.writeStringField(3, k)); vals.forEach((v) => l.writeMessage(4, (_, m: PbfWriter) => m.writeStringField(1, v), null)); l.writeVarintField(5, 4096);
  }, null);
  return w.finish();
}
const real = globalThis.fetch; after(() => { globalThis.fetch = real; });
/** the point 63.29578, 18.71996 lies in the tile 14/9043/4480-ish: everything is placed relative to it, in metres */
async function around(points: [string, number, Record<string, string>][]): Promise<ReturnType<typeof tilesFrom>> {
  const lat = 63.29578, lon = 18.71996, n = 2 ** 14, s = Math.sin((lat * Math.PI) / 180), fx = ((lon + 180) / 360) * n, fy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n, px = (40075e3 * Math.cos((lat * Math.PI) / 180)) / n / 4096;
  const X = Math.floor(fx), Y = Math.floor(fy), t = tile(points.map(([l, m, p]) => [l, Math.round((fx - X) * 4096 + m / px), Math.round((fy - Y) * 4096), p]));
  globalThis.fetch = (async (u: string) => new Response(u.includes(`14/${X}/${Y}.`) ? (t as Uint8Array<ArrayBuffer>) : new Uint8Array(0))) as unknown as typeof fetch;
  return tilesFrom('https://tiles.example/{z}/{x}/{y}.pbf');
}
test('around: a filling station wins over the shop inside it, far places do not count', async () => {
  const shop = { class: 'shop', subclass: 'convenience', name: 'Kiosk' }, fuel = { class: 'fuel', subclass: 'fuel', name: 'Circle K' };
  const { at, ...spot } = (await spotAt(await around([['poi', 20, shop], ['poi', 40, fuel]]), 63.29578, 18.71996))!;
  assert.deepEqual(spot, { kind: 'fuel', name: 'Circle K', m: 40 });
  assert.ok(Math.abs(dist(63.29578, 18.71996, ...at!) * 1000 - 40) < 1.5, 'the scene puts the camera at the house itself');
  assert.equal((await spotAt(await around([['poi', 20, shop]]), 63.29578, 18.71996))?.kind, 'shop');
  assert.equal(await spotAt(await around([['poi', 300, fuel], ['poi', 5, { class: 'school', subclass: 'school', name: 'Skola' }]]), 63.29578, 18.71996), null);
});
test('around: the road sign shows the road, not its slip road', () => {
  assert.equal(roadName('E 4.15'), 'E\u00a04'); assert.equal(roadName('E4.02;97'), 'E4'); assert.equal(roadName('E 75;4'), 'E\u00a075'); assert.equal(roadName('97'), '97'); assert.equal(roadName('E 6'), 'E\u00a06');
});
test('around: a charging post in a car park is no filling station', async () => {
  const post = { class: 'fuel', subclass: 'charging_station', name: 'Scandic hotel' }, coop = { class: 'grocery', subclass: 'supermarket', name: 'Coop' };
  assert.equal(await spotAt(await around([['poi', 30, post]]), 63.29578, 18.71996), null);
  assert.equal((await spotAt(await around([['poi', 10, post], ['poi', 40, coop]]), 63.29578, 18.71996))?.name, 'Coop');
});
test('around: no tiles is an error, not an empty place', async () => {
  globalThis.fetch = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(spotAt(tilesFrom('https://tiles.example/{z}/{x}/{y}.pbf'), 63.29578, 18.71996));
  await assert.rejects(placeAt(tilesFrom('https://tiles.example/{z}/{x}/{y}.pbf'), 63.29578, 18.71996));
});
