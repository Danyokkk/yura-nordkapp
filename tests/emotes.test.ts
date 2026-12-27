import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blank, dress, learn, only, paint, pic, pics, type Pic } from '../src/core/emotes.ts';

const A = '01FHPDFPMG000DWASEV07BSCYM', B = '01KAY51DS96NVMY2YHN3KZ8W9B', C = '01M6Y1Z77V64TT3K871BPKWAQM', D = '01KC2M1QNZ1Q1E47KPM14VSERH';
const entry = (name: string, id = A, more: object = {}, own: object = {}): object => ({ id, name, flags: 0, ...own, data: { id, name, flags: 0, animated: true, host: { files: [{ name: '1x.webp', width: 56, height: 32 }, { name: '2x.avif', size: 9000 }, { name: '3x.avif', size: 190000 }] }, ...more } });
const plain = (id: string, over = false): Pic => ({ id, w: 32, h: 32, moves: false, over, most: 3 });
const SET = new Map([['kino', plain(A)], ['метушня', plain(B)], ['SteerR', plain(C, true)]]), find = (w: string): Pic | undefined => SET.get(w);

test('an entry of a 7TV set', () => {
  assert.deepEqual(pic(entry('kino')), ['kino', { id: A, w: 56, h: 32, moves: true, over: false, most: 2 }]);
  assert.equal(pic(entry('SteerR', A, {}, { flags: 1 }))![1].over, true);
  assert.equal(pic(entry('x', A, { host: { files: [{ name: '3x.webp', size: 150000 }, { name: '2x.webp', size: 90000 }] } }))![1].most, 2); // only the heavier format is listed
  assert.equal(pic(entry('flash', A, { flags: 1 << 17 }))![1].moves, false); // it flickers: it stands still
  for (const kind of [1 << 16, 1 << 18, 1 << 24]) assert.equal(pic(entry('x', A, { flags: kind })), null);
  for (const bad of [null, 5, 'x', {}, entry(''), entry('two words'), entry('x', '../evil'), entry('x', '"><img>')]) assert.equal(pic(bad), null);
  assert.deepEqual([...pics([entry('kino'), null, entry('x', '?')]).keys()], ['kino']);
  assert.equal(pics('nonsense').size, 0);
});
test('whole words become pictures, everything else stays as it was', () => {
  const t = (s: string) => dress([{ text: s }], find);
  assert.deepEqual(t('kino яка дорога'), [{ pic: SET.get('kino'), name: 'kino' }, { text: ' яка дорога' }]);
  assert.deepEqual(t('оце  метушня!'), [{ text: 'оце  метушня!' }]);
  assert.deepEqual(t('оце  метушня'), [{ text: 'оце  ' }, { pic: SET.get('метушня'), name: 'метушня' }]);
  assert.deepEqual(t('Kino kinо'), [{ text: 'Kino kinо' }]); // another case and a Cyrillic «о»
  assert.deepEqual(dress([{ emote: '25', name: 'Kappa' }, { text: ' kino' }], find), [{ emote: '25', name: 'Kappa' }, { text: ' ' }, { pic: SET.get('kino'), name: 'kino' }]);
  assert.deepEqual(dress([], find), []);
});
test('some pictures lie on the one before them', () => {
  const kino = { pic: SET.get('kino')!, name: 'kino' }, steer = { pic: SET.get('SteerR')!, name: 'SteerR' };
  assert.deepEqual(dress([{ text: 'kino SteerR так' }], find), [{ pile: [kino, steer] }, { text: ' так' }]);
  assert.deepEqual(dress([{ emote: '25', name: 'Kappa' }, { text: ' SteerR SteerR' }], find), [{ pile: [{ emote: '25', name: 'Kappa' }, steer, steer] }]);
  assert.deepEqual(dress([{ text: 'SteerR' }], find), [steer]); // nothing below it
  assert.deepEqual(dress([{ text: 'так SteerR' }], find), [{ text: 'так ' }, steer]);
});
test('only a few pictures and nothing else may be big', () => {
  const big = (s: string): boolean => only(dress([{ text: s }], find));
  assert.deepEqual(['kino', 'kino kino', 'kino SteerR', 'kino так', 'так', '', 'kino kino kino kino kino'].map(big), [true, true, true, false, false, false, false]);
  const long = { pic: { ...plain(A), w: 96 }, name: 'x' }; assert.deepEqual([only([long, long]), only([long, long, long])], [true, false]); // they would fill the chat
});
test('painted names', () => {
  const stops = [{ at: 0, color: -16776961 }, { at: 0.5, color: 16711935 }];
  assert.deepEqual(paint({ function: 'LINEAR_GRADIENT', angle: 90, repeat: false, stops }), { image: 'linear-gradient(90deg, rgb(255 0 0 / 1) 0%, rgb(0 255 0 / 1) 50%)', glow: '' });
  assert.equal(paint({ function: 'RADIAL_GRADIENT', shape: 'circle', repeat: true, stops })!.image, 'repeating-radial-gradient(circle, rgb(255 0 0 / 1) 0%, rgb(0 255 0 / 1) 50%)');
  assert.match(paint({ function: 'URL', image_url: 'https://cdn.7tv.app/paint/a/layer/b/1x.webp' })!.image, /, url\("https:\/\/cdn\.7tv\.app\/paint\/a\/layer\/b\/1x_static\.webp"\)$/);
  assert.equal(paint({ function: 'LINEAR_GRADIENT', stops, shadows: [{ x_offset: 0, y_offset: -90, radius: 1.5, color: -16776961 }, { radius: 'x' }] })!.glow, 'drop-shadow(0px -4px 1.5px rgb(255 0 0 / 1)) drop-shadow(0px 0px 0px rgb(0 0 0 / 0))');
  for (const bad of [null, {}, { function: 'URL', image_url: 'https://evil.example/x.webp' }, { function: 'URL', image_url: 'https://cdn.7tv.app/x"); color: red' }, { function: 'LINEAR_GRADIENT', stops: [] }, { function: 'x', stops }]) assert.equal(paint(bad), null);
});
test('news from 7TV about the people who write', () => {
  const s = blank(), who = (id: string, platform = 'TWITCH'): object => ({ connections: [{ id, platform }] }), give = (kind: string, ref_id: string, id: string, type = 'entitlement.create', platform?: string): string[] => learn(s, type, { object: { kind, ref_id, user: who(id, platform) } });
  assert.deepEqual(give('BADGE', C, '700'), ['700']); assert.deepEqual(give('BADGE', C, '700'), []); // told twice, drawn once
  assert.deepEqual(learn(s, 'cosmetic.create', { object: { id: C, kind: 'BADGE', data: { id: C, tooltip: 'Тест', host: { files: [{ frame_count: 50 }] } } } }), ['700']); assert.deepEqual(s.signs.get(C), { id: C, title: 'Тест', moves: true });
  assert.deepEqual(learn(s, 'emote_set.create', { object: { id: D } }), []); assert.deepEqual(learn(s, 'emote_set.update', { id: D, pushed: [{ value: entry('мій', B) }, { value: null }] }), []);
  assert.deepEqual(give('EMOTE_SET', D, '701'), ['701']); assert.deepEqual([...s.people.get('701')!.sets], [D]); assert.equal(s.sets.get(D)!.get('мій')!.id, B);
  assert.deepEqual(learn(s, 'emote_set.update', { id: D, updated: [{ old_value: { name: 'мій' }, value: entry('наш', B) }] }), ['701']); assert.deepEqual([...s.sets.get(D)!.keys()], ['наш']);
  assert.deepEqual(learn(s, 'emote_set.update', { id: D, pulled: [{ old_value: { name: 'наш' } }] }), ['701']); assert.equal(s.sets.get(D)!.size, 0);
  assert.deepEqual(give('EMOTE_SET', D, '701', 'entitlement.delete'), ['701']); assert.deepEqual(give('BADGE', A, '700', 'entitlement.delete'), []); assert.deepEqual(give('BADGE', C, '700', 'entitlement.delete'), ['700']);
  assert.deepEqual(give('PAINT', D, '702', 'entitlement.create', 'KICK'), []); assert.deepEqual(give('BADGE', 'x', '702'), []);
  for (const bad of [null, 5, {}, { object: null }, { object: { user: { connections: 'x' } } }]) for (const t of ['entitlement.create', 'cosmetic.create', 'emote_set.update', 'x']) assert.deepEqual(learn(s, t, bad), []);
});
