import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, judge, picture, roomOf, type Act, type Shot, type Signs } from '../src/core/doing.ts';
import { about, boardDeed, sightOf } from '../src/core/deed.ts';
import { KINDS, type Kind, type Spot, type Sure, type Verdict } from '../src/core/where.ts';

const MIN = 6e4, NOW = 1_800_000_000_000;
const spot = (kind: Kind, name: string | null = null, m = 40, more: Partial<Spot> = {}): Spot => ({ kind, name, m, at: [65.6, 22.1], ...more });
const at = (s: Spot, sure: Sure = 'yes', among = [s], told = 0): Verdict => ({ sure, spot: s, near: among, among, told, at: NOW - MIN });
const fuel = spot('fuel', 'Circle K', 96, { staff: true }), mac = spot('burger', 'McDonald\'s', 138), max = spot('burger', 'Max', 117), hotel = spot('hotel', 'Hotell Exempel', 20);
const shot = (ago: number, inside: boolean | null, desk = false): Shot => ({ at: NOW - ago * MIN, inside, desk });
const signs = (s: Partial<Signs>): Signs => ({ now: NOW, car: false, kmh: 0, fresh: true, still: 0, place: null, shot: null, ...s });
const plain = (t: string): string => t.replace(/\u00a0/g, ' ');
const says = (s: Partial<Signs>) => { const j = judge(signs(s)); return `${j.doing} ${j.by}: ${plain(about(j))}`; };

test('doing: his phone alone', () => {
  assert.equal(says({ car: true, kmh: 90 }), 'car phone: Юра в машині');
  assert.equal(says({ kmh: 4 }), 'walk phone: Юра йде пішки');
  assert.equal(says({ still: 20 * MIN }), 'stand phone: Юра стоїть');
  assert.equal(says({ fresh: false, kmh: null, still: 20 * MIN }), 'stand none: Де Юра зараз, невідомо', 'a silent phone tells nothing');
});
test('doing: the map names the place after ten minutes, not when he passes it', () => {
  assert.equal(says({ place: at(fuel), still: 2 * MIN }), 'stand phone: Юра стоїть', 'a red light');
  assert.equal(says({ place: at(fuel), still: 4 * MIN }), 'stand phone: Юра зупинився біля заправки Circle K');
  assert.equal(says({ place: at(fuel), still: 12 * MIN }), 'rest map: Юра зупинився біля заправки Circle K');
  assert.equal(says({ place: at(fuel), still: 12 * MIN, day: true }), 'stand map: Юра зупинився біля заправки Circle K', 'by day he mostly stands in front of it and looks for a car');
  assert.equal(says({ place: at(spot('fuel', 'St1', 20, { staff: false })), still: 12 * MIN }), 'stand map: Юра зупинився біля заправки St1', 'nobody can sit there');
  assert.equal(says({ place: at(fuel), still: 12 * MIN, kmh: 3 }), 'rest map: Юра зупинився біля заправки Circle K', 'indoors the position jumps about');
  assert.equal(says({ place: at(fuel), still: 12 * MIN, car: true, kmh: 60 }), 'car phone: Юра в машині');
  assert.equal(says({ place: at(mac), still: 50 * MIN, fresh: false, kmh: null }), 'rest map: Востаннє Юру бачили біля McDonald’s', 'the last thing that is known');
  assert.equal(says({ place: at(spot('stop', 'Hertsön')), still: 12 * MIN }), 'stand map: Юра стоїть на зупинці Hertsön');
  assert.equal(says({ place: at(spot('stop', 'Kylätie 1250'), 'open', [spot('stop', 'Kylätie 1250'), spot('stop', 'Kylätie 1261')]), still: 12 * MIN }), 'stand map: Юра стоїть на зупинці', 'a stop in the country is called after a house, and its address is nobody\'s business');
  assert.equal(says({ place: at(spot('border', 'Medyka')), still: 40 * MIN }), 'stand map: Юра стоїть на кордоні');
  assert.equal(says({ place: at(spot('station', 'Luleå C')), still: 40 * MIN }), 'rest map: Юра зараз на вокзалі');
  assert.equal(says({ place: at(spot('sight', 'Storforsen')), still: 12 * MIN }), 'stand map: Юра зупинився біля Storforsen');
});
test('doing: nothing is said more surely than it is known', () => {
  assert.equal(says({ place: at(mac, 'likely'), still: 30 * MIN, shot: shot(3, true) }), 'rest stream: Юра, схоже, у McDonald’s');
  assert.equal(says({ place: at(mac, 'open', [mac, max, fuel]), still: 30 * MIN, shot: shot(3, true) }), 'rest stream: Юра сидить у теплі біля McDonald’s, Max або Circle K');
  assert.equal(says({ place: at(mac, 'open', [mac, max, fuel]), still: 30 * MIN }), 'rest map: Юра зупинився біля McDonald’s, Max або Circle K');
  assert.equal(says({ place: { ...at(mac), sure: 'no' }, still: 30 * MIN }), 'stand phone: Юра стоїть');
  const village = { ...at(hotel, 'open', [hotel, mac]), mark: spot('sight', 'Santa Claus Village', 4) };
  assert.equal(says({ place: village, still: 45 * MIN, fresh: false, kmh: null }), 'rest map: Востаннє Юру бачили біля Santa Claus Village', 'a sight right at his point');
  assert.deepEqual(boardDeed(judge(signs({ place: village, still: 45 * MIN, fresh: false, kmh: null })), 45 * MIN, null), []);
  const sign = (s: Partial<Signs>): string | null => sightOf(judge(signs({ place: village, still: 45 * MIN, ...s })))?.name ?? null;
  assert.equal(sign({ fresh: false, kmh: null }), 'Santa Claus Village'); assert.equal(sign({ day: true, shot: shot(3, false) }), 'Santa Claus Village', 'he waits for a car there');
  assert.equal(says({ place: village, still: 45 * MIN, shot: shot(3, true) }), 'rest stream: Юра сидить у теплі біля Santa Claus Village'); assert.equal(sign({ shot: shot(3, true) }), null, 'he sits in one of the houses, the sign shows those');
});
test('doing: a certain picture settles whether he is inside', () => {
  assert.equal(says({ place: at(fuel), still: 30 * MIN, shot: shot(3, true) }), 'rest stream: Юра зараз на заправці Circle K');
  assert.equal(says({ place: at(fuel), still: 30 * MIN, day: true, shot: shot(3, true) }), 'rest stream: Юра зараз на заправці Circle K');
  assert.equal(says({ place: at(fuel), still: 30 * MIN, day: true, shot: shot(3, false) }), 'stand stream: Юра чекає на машину біля заправки Circle K');
  assert.equal(says({ still: 30 * MIN, day: true, shot: shot(3, false) }), 'stand stream: Юра чекає на машину');
  assert.equal(says({ still: 30 * MIN, shot: shot(3, true) }), 'rest stream: Юра сидить у теплі', 'the map knows no house there');
  assert.equal(says({ place: at(mac), still: 90 * MIN, shot: shot(30, true) }), 'rest map: Юра зупинився біля McDonald’s', 'the picture is too old');
  assert.equal(says({ place: at(mac), still: 3 * MIN, shot: shot(8, true) }), 'stand phone: Юра зупинився біля McDonald’s', 'it was taken somewhere else');
  assert.equal(says({ place: at(mac), still: 30 * MIN, shot: shot(2, null) }), 'rest map: Юра зупинився біля McDonald’s', 'a dark picture says nothing');
  assert.equal(says({ car: true, kmh: 80, still: 0, shot: shot(1, true) }), 'car phone: Юра в машині', 'a phone that moves is right');
});
test('doing: the screen of his computer', () => {
  assert.equal(says({ place: at(mac), still: 60 * MIN, shot: shot(2, true, true) }), 'rest stream: Юра сидить за ноутбуком у McDonald’s');
  assert.equal(says({ place: at(mac, 'likely'), still: 60 * MIN, shot: shot(2, true, true) }), 'rest stream: Юра сидить за ноутбуком, схоже, у McDonald’s');
  assert.equal(says({ still: 60 * MIN, shot: shot(2, true, true) }), 'rest stream: Юра сидить за ноутбуком у теплі');
});
test('doing: three people in the chat name the place', () => {
  assert.equal(says({ place: at(mac, 'yes', [mac], 3), still: 30 * MIN }), 'rest stream: Юра зараз у McDonald’s');
  assert.equal(judge(signs({ place: at(mac, 'yes', [mac], 3), still: 30 * MIN })).chat, true);
  assert.equal(says({ place: at(mac, 'likely', [mac], 1), still: 30 * MIN }), 'rest map: Юра зупинився біля McDonald’s', 'one person may joke');
  assert.equal(says({ place: at(spot('stop', 'Hertsön'), 'yes', undefined, 5), still: 30 * MIN }), 'stand map: Юра стоїть на зупинці Hertsön');
});
test('doing: restroom and shower, with respect', () => {
  assert.equal(says({ place: at(mac), still: 30 * MIN, gone: { at: NOW - MIN, to: 'wc' } }), 'rest stream: Юра відійшов до вбиральні');
  assert.equal(says({ place: at(hotel), still: 90 * MIN, gone: { at: NOW - MIN, to: 'bath' } }), 'rest stream: Юра пішов у душ');
  assert.equal(says({ place: at(mac), still: 30 * MIN, gone: { at: NOW - 8 * MIN, to: 'wc' } }), 'rest map: Юра зупинився біля McDonald’s', 'he is back by now');
  assert.equal(says({ still: 30 * MIN, gone: { at: NOW, to: 'wc' } }), 'stand phone: Юра стоїть', 'there is no house');
});
test('doing: a hotel has no name', () => {
  for (const s of [{ still: 90 * MIN }, { still: 90 * MIN, shot: shot(2, true) }, { still: 90 * MIN, shot: shot(2, true, true) }, { still: 12 * MIN, day: true }]) for (const v of [at(hotel), at(hotel, 'likely'), at(hotel, 'open', [hotel, mac])]) {
    const j = judge(signs({ ...s, place: v })); assert.doesNotMatch(about(j) + boardDeed(j, 90 * MIN, null).join(), /Exempel/);
  }
  assert.equal(says({ place: at(hotel), still: 90 * MIN, shot: shot(2, true) }), 'rest stream: Юра зараз у готелі');
  assert.equal(says({ place: at(hotel, 'likely'), still: 90 * MIN }), 'rest map: Юра, схоже, у готелі');
});
test('doing: the phone falls silent on the way', () => {
  const ride = (min: number) => ({ fresh: false, kmh: null, still: min * MIN, rode: NOW - min * MIN });
  assert.equal(says({ ...ride(4) }), 'car none: Востаннє Юру бачили в машині'); assert.equal(says({ ...ride(2), fresh: true }), 'car none: Юра в машині', 'a visitor who comes two minutes after the last point');
  assert.equal(says({ ...ride(11) }), 'stand none: Де Юра зараз, невідомо', 'by now he has mostly arrived');
  assert.equal(says({ ...ride(12), place: at(mac) }), 'rest map: Востаннє Юру бачили біля McDonald’s');
  assert.equal(says({ ...ride(3), shot: shot(20, true) }), 'car none: Востаннє Юру бачили в машині', 'he sat there before he got in');
  assert.equal(says({ ...ride(6), place: at(mac), shot: shot(1, true) }), 'rest stream: Юра зараз у McDonald’s', 'he has arrived');
  assert.equal(picture(judge(signs(ride(4))), 4 * MIN), 'car-34', 'no sign in his hands on the way');
});
test('doing: a phone that has been silent for hours tells where he was, not where he is', () => {
  for (const [s, near] of [[hotel, 'біля готелю'], [mac, 'біля McDonald’s'], [fuel, 'біля заправки Circle K']] as [Spot, string][]) for (const sure of ['yes', 'likely'] as Sure[]) for (const day of [true, false]) {
    const quiet = { place: at(s, sure), still: 6 * 60 * MIN, fresh: false, kmh: null, day }, j = judge(signs(quiet));
    assert.equal(plain(about(j)), `Востаннє Юру бачили ${near}`); assert.equal(j.late, true); assert.match(boardDeed(j, quiet.still, null)[0], /^був біля /);
    assert.equal(judge(signs({ ...quiet, fresh: true })).late, false); const seen = judge(signs({ ...quiet, shot: shot(2, true) })); assert.equal(seen.late, false, 'his stream shows him now'); assert.match(about(seen), /^Юра/);
  }
});
test('picture: his sign is up only while he really waits for a car', () => {
  const shows = (s: Partial<Signs>) => picture(judge(signs(s)), s.still ?? 0);
  assert.equal(shows({ still: 20 * MIN }), 'yura-hitch', 'his phone tells that he has just stopped at the road');
  assert.equal(shows({ still: 50 * MIN }), 'yura-stand', 'nobody lifts a thumb for an hour');
  assert.equal(shows({ still: 50 * MIN, day: true, shot: shot(3, false) }), 'yura-hitch', 'the stream shows him outside');
  assert.equal(shows({ fresh: false, kmh: null, still: 20 * MIN }), 'yura-stand', 'a silent phone tells nothing');
  assert.equal(shows({ still: 20 * MIN, place: at(mac) }), 'yura-rest');
  assert.equal(shows({ still: 5 * MIN, place: at(mac), shot: shot(3, true) }), 'yura-rest');
  assert.equal(shows({ car: true, kmh: 90 }), 'car-34'); assert.equal(shows({ kmh: 4 }), 'yura-stand');
});
test('deed: every answer has words that read well, sleep is not told without his stream, and a line for the board', () => {
  const said = new Set<Act | null>();
  for (const kind of KINDS) for (const name of ['Назва', null]) for (const sure of ['yes', 'likely', 'open'] as Sure[]) for (const p of [null, shot(2, true), shot(2, true, true), shot(2, false)]) for (const day of [true, false]) for (const gone of [null, { at: NOW, to: 'wc' as const }, { at: NOW, to: 'bath' as const }]) {
    const a = spot(kind, name), j = judge(signs({ still: 30 * MIN, day, shot: p, gone, place: at(a, sure, sure === 'open' ? [a, mac] : [a]) })), t = plain(about(j)), key = `${kind} ${name} ${sure}: ${t}`; said.add(j.act);
    assert.match(t, /^Юра,? [а-яіїєґ’ ,]+(McDonald’s)?$/i, key); assert.doesNotMatch(t, /спить|спит|null|undefined| {2}|,,/i, key);
    assert.doesNotMatch(t, /[аеєиіїоуюя] у (?![вф])[аеєиіїоуюя]|[бвгджзйклмнпрстфхцчшщь] в /i, key);
    assert.ok(boardDeed(j, 30 * MIN, null).every((x) => x.length > 3), key); if (j.doing === 'rest' && !j.act) assert.equal(j.room, roomOf(kind) ?? 'other_indoor', key);
  }
  for (const kind of KINDS) if (kind !== 'flat') /* see flat.test.ts */ for (const name of ['Назва', null]) { const a = spot(kind, name), t = plain(about(judge(signs({ still: 30 * MIN, fresh: false, kmh: null, place: at(a) })))); assert.match(t, /^Востаннє Юру бачили (біля|на|поруч)[а-яіїєґ’ ]*$/i, t); }
  for (const a of ACTS) if (a !== 'eating' && a !== 'talking' && a !== 'sleeping' /* see watch.test.ts */) assert.ok(said.has(a), a);
  const board = (s: Partial<Signs>, t: number) => boardDeed(judge(signs({ ...s, still: t * MIN })), t * MIN, 0);
  assert.deepEqual(board({ place: at(fuel) }, 134), ['біля заправки, 2 год', 'біля заправки']);
  assert.deepEqual(board({}, 20), ['чекає на машину']);
  assert.deepEqual(board({}, 130), ['стоїть уже 2 год']);
  assert.deepEqual(board({ place: at(mac), shot: shot(2, true, true) }, 60), ['за ноутбуком у фастфуді', 'зараз у фастфуді, 1 год', 'у фастфуді']);
});
