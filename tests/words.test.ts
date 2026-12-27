import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goneTo, hear, type Heard } from '../src/core/words.ts';
import { add, due, fresh, heardOf, parse, stays, type Line } from '../server/chat.ts';

const MIN = 6e4, NOW = 1_800_000_000_000;
test('words: names of places, also inside a sentence and in every case', () => {
  assert.deepEqual(hear('він у маку сидить'), ['mcdonalds']); assert.deepEqual(hear('це макдональдс?'), ['mcdonalds']); assert.deepEqual(hear('Circle K топ'), ['circlek']);
  assert.deepEqual(hear('юра в готелі'), ['hotel']); assert.deepEqual(hear('на заправці тепло'), ['fuel']); assert.deepEqual(hear('він в туалеті'), ['wc']); assert.deepEqual(hear('в душі миється'), ['bath']); assert.deepEqual(hear('він у сауні'), ['bath']); assert.deepEqual(hear('саунд кар'), []);
  assert.deepEqual(hear('він шел по дорозі'), [], 'walked is no filling station'); assert.deepEqual(hear('це shell'), ['shell']); assert.deepEqual(hear('він на шеллі'), ['shell']);
});
test('words: other words that only look alike, advice and wishes do not count', () => {
  for (const t of ['макс привіт', 'маківка', 'смак', 'готельєр не тут', 'ти капець', 'маком не їж', 'піди в мак', 'краще в готель', 'треба на заправку', 'нема туалету', 'https://example.com/hotel', 'вчора був у маку', 'мак ' + 'а'.repeat(200)]) assert.deepEqual(hear(t), [], t);
});
test('chat: a message as Twitch sends it', () => {
  const raw = '@badge-info=;badges=broadcaster/1;color=#FF0000;display-name=X;user-id=42;user-type= :x!x@x.tmi.twitch.tv PRIVMSG #ch :я в маку :)';
  assert.deepEqual(parse(raw), { id: '42', host: true, text: 'я в маку :)' }); assert.equal(parse('PING :tmi.twitch.tv'), null); assert.equal(parse(':x JOIN #ch'), null);
  assert.equal(parse('@badges=;user-id=7 :x!x@x PRIVMSG #ch :\u0001ACTION в маку\u0001')?.text, 'в маку');
});
const say = (...t: [string, string][]): Line[] => t.map(([id, text]) => ({ id, host: false, text }));
test('chat: counts people, not lines; nothing else is kept', () => {
  let m = fresh(65.6, 22.1, NOW); m = add(m, say(['1', 'він у маку'], ['1', 'мак!!'], ['2', 'це мак'], ['3', 'він у маку'], ['4', 'привіт']), NOW, 40);
  const h = heardOf(m, 65.6, 22.1, NOW)!; assert.equal(h.words.mcdonalds, 2, 'the same sentence again is a copy'); assert.equal(h.lines, 5); assert.equal(h.people, 4);
  assert.doesNotMatch(JSON.stringify(m), /привіт|маку/, 'no messages'); assert.ok(Object.values(m.said).flat().every((n) => n! >= 0 && n! < 4096));
  assert.equal(heardOf(m, 65.7, 22.1, NOW), null, 'another place'); assert.ok(stays(m, 65.601, 22.1)); assert.ok(!stays(null, 1, 1));
  assert.equal(heardOf(add(fresh(65.6, 22.1, NOW), [{ id: '9', host: true, text: 'я в маку' }], NOW, 40), 65.6, 22.1, NOW)?.words.mcdonalds, 3, 'he himself knows best');
});
test('chat: listens much at a new place, then seldom, and never twice at once', () => {
  const m = fresh(65.6, 22.1, NOW); assert.ok(due(null, 65.6, 22.1, NOW)); assert.ok(due(m, 65.6, 22.1, NOW + 1)); assert.ok(!due({ ...m, busy: NOW + 9e3 }, 65.6, 22.1, NOW));
  assert.ok(!due({ ...m, secs: 2000 }, 65.6, 22.1, NOW + MIN)); assert.ok(due({ ...m, secs: 2000 }, 65.6, 22.1, NOW + 6 * MIN)); assert.ok(due({ ...m, secs: 2000 }, 66.6, 22.1, NOW), 'he has moved');
  let off = add(m, [], NOW, 40); assert.equal(off.dry, 1); assert.ok(due(off, 65.6, 22.1, NOW + MIN)); off = add(off, [], NOW, 40); assert.ok(!due(off, 65.6, 22.1, NOW + 6 * MIN), 'nobody writes: the stream is off'); assert.ok(due(off, 65.6, 22.1, NOW + 11 * MIN)); assert.equal(add(off, say(['1', 'привіт']), NOW, 40).dry, 0);
});
test('chat: gone for a moment only when several people say it, in a full chat more of them', () => {
  const h = (wc: number, people: number, to = NOW): Heard => ({ from: 0, to, lines: 50, words: {}, quick: { wc }, people });
  assert.equal(goneTo(h(2, 20), NOW), null); assert.equal(goneTo(h(3, 20), NOW)?.to, 'wc'); assert.equal(goneTo(h(3, 200), NOW), null); assert.equal(goneTo(h(5, 20, NOW - 9 * MIN), NOW), null, 'too long ago'); assert.equal(goneTo(null, NOW), null);
  assert.equal(goneTo({ from: 0, to: NOW, lines: 9, words: {}, quick: { bath: 4, wc: 1 }, people: 9 }, NOW)?.to, 'bath');
});
