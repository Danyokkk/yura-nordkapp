import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(globalThis, { matchMedia: () => ({ matches: false }) });
const { pollStream, stream } = await import('../src/data/twitch.ts');

/** what the three addresses answer: a text, a status, 'off' for the picture of a channel that is off, null for a service that never answers, a list for one that answers when the test wants it to */
type Say = string | number | null | ((say: string) => void)[];
let up: Say = null, views: Say = null, picture: Say = 'on', asked: string[] = [], told = 0;
Object.assign(globalThis, { fetch: (url: string): Promise<unknown> => {
  const kind = /uptime/.test(url) ? 'up' : /viewer/.test(url) ? 'views' : 'picture', say = { up, views, picture }[kind]; asked.push(kind);
  const answer = (x: string | number): unknown => ({ ok: typeof x === 'string', status: x, redirected: x === 'off', text: async () => x });
  return say === null ? new Promise(() => {}) : Array.isArray(say) ? new Promise((f) => say.push((x) => f(answer(x)))) : Promise.resolve(answer(say));
} });
const settle = async (): Promise<void> => { for (let i = 0; i < 3; i++) await new Promise((f) => setImmediate(f)); };
const poll = async (ms = 0): Promise<void> => { asked = []; told = 0; pollStream(() => told++); await settle(); if (ms) { mock.timers.tick(ms); await settle(); } };
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });

test('stream: a service that never answers does not hide the stream, its picture tells', async () => {
  await poll(); assert.equal(stream.since, null); assert.deepEqual(asked, ['up', 'views'], 'the picture is asked only when it is needed');
  await poll(1200); assert.ok(stream.since); assert.equal(stream.exact, false, 'nobody knows when it began'); assert.ok(told >= 1); assert.equal(stream.viewers, null);
  picture = 'off'; await poll(1200); assert.equal(stream.since, 0, 'Twitch sends a stand-in: the channel is off');
  picture = 500; await poll(1200); assert.equal(stream.since, 0, 'an error changes nothing');
});
test('stream: an error of the service is no answer, the picture is asked at once', async () => {
  up = 502; picture = 'on'; await poll(); assert.ok(stream.since); assert.equal(told, 1);
  up = 'Error from Twitch API'; picture = 'off'; await poll(); assert.equal(stream.since, 0);
});
test('stream: the exact word goes first', async () => {
  up = '2 hours, 10 minutes, 3 seconds'; views = '2204'; picture = 'off'; await poll(); assert.equal(Date.now() - stream.since!, 7803e3); assert.equal(stream.exact, true); assert.equal(stream.viewers, 2204); assert.deepEqual(asked, ['up', 'views']);
  up = null; views = 502; await poll(1200); assert.equal(stream.exact, true, 'a minute later the service is silent: what it said still counts'); assert.equal(stream.viewers, 2204);
  up = 'bilyiiii is offline'; picture = 'on'; await poll(); assert.equal(stream.since, 0); up = null; await poll(1200); assert.equal(stream.since, 0, 'the last picture stays there for some minutes');
  mock.timers.tick(11 * 6e4); await poll(1200); assert.ok(stream.since, 'by now the picture is right'); assert.equal(stream.exact, false); assert.equal(stream.viewers, null, 'the number is too old');
});
test('stream: it begins while the service is silent', async () => {
  up = 'bilyiiii is offline'; picture = 'off'; await poll(); assert.equal(stream.since, 0); up = null; await poll(1200); assert.equal(stream.since, 0);
  picture = 'on'; await poll(1200); assert.ok(stream.since, 'the stand-in has given way to a picture: that is news'); picture = 'off'; await poll(1200); assert.ok(stream.since, 'nobody who watches is thrown out by one odd answer while the exact word is fresh');
});
test('stream: an old answer never goes before a newer one', async () => {
  const waits: ((say: string) => void)[] = []; up = waits; picture = 500; await poll(); up = '1 hour, 0 minutes, 0 seconds'; await poll(); assert.equal(stream.exact, true);
  waits[0]('bilyiiii is offline'); await settle(); assert.ok(stream.since, 'the question was asked before'); assert.equal(stream.exact, true);
});
