import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cut, gone, line, say, soft } from '../src/core/irc.ts';

const msg = (text: string, tags = ''): string => `@badge-info=;badges=;color=#1E90FF;display-name=Глядач;emotes=;id=aa-1;user-id=700123;${tags} :someone!someone@someone.tmi.twitch.tv PRIVMSG #channel :${text}`;
const shown = (raw: string) => say(line(raw)!);

test('a message is taken apart', () => {
  const m = shown(msg('Привіт: як ти?'))!;
  assert.deepEqual([m.id, m.user, m.name, m.color, m.host, m.note], ['aa-1', '700123', 'Глядач', '#1E90FF', false, false]);
  assert.deepEqual(m.parts, [{ text: 'Привіт: як ти?' }]);
  assert.deepEqual(shown(msg('\u0001ACTION махає\u0001'))!.parts, [{ text: 'махає' }]);
  assert.equal(shown(msg('Доброго ранку').replace('badges=;', 'badges=broadcaster/1,subscriber/0;'))!.host, true);
  assert.deepEqual(shown(msg('Привіт').replace('badges=;', 'badges=subscriber/0,went-outside/1,<b>/1,x;'))!.signs, ['subscriber/0', 'went-outside/1']);
  assert.match(shown(msg('без кольору').replace('#1E90FF', ''))!.color, /^#[\da-f]{6}$/);
});
test('little pictures stand where Twitch says, counted in whole characters', () => {
  assert.deepEqual(cut('🎄 Kappa так', '25:2-6'), [{ text: '🎄 ' }, { emote: '25', name: 'Kappa' }, { text: ' так' }]);
  assert.deepEqual(cut('LUL LUL', '425618:0-2,4-6'), [{ emote: '425618', name: 'LUL' }, { text: ' ' }, { emote: '425618', name: 'LUL' }]);
  assert.deepEqual(cut('abc', '..:0-2/a b:0-1/25:1-9/25:2-1/:0-1'), [{ text: 'abc' }]); // broken or strange places change nothing
  assert.deepEqual(cut('abc', ''), [{ text: 'abc' }]);
});
test('addresses are short, commands and robots stay out', () => {
  assert.deepEqual(cut('дивись https://www.youtube.com/watch?v=abcdefghijk&t=5 і http://a.ua/x', ''), [{ text: 'дивись youtube.com/… і a.ua/x' }]);
  assert.equal(shown(msg('!карта')), null);
  assert.equal(shown(msg('Підписуйся').replace('badges=;', 'badges=moderator/1,bot-badge/1;')), null);
  assert.equal(shown(msg('  ')), null);
});
test('strong swear words are masked, words that only look alike are not', () => {
  for (const w of ['небо', 'себе', 'треба', 'страхує', 'психує', 'хлеб', 'поїзд', 'Нігерія', 'ребро', 'дебати', 'веб', 'обід', 'хуртовина', 'подарую', 'блякла', 'потреба', 'Ебро', 'обедать', 'худі', 'похід', 'пізній', 'підозра', 'підрахунок', 'підписка', 'йод', 'район', 'бойова', 'знайомий', 'двойка', 'найбільше', 'з\'їв', 'обʼїзд', 'не худий', 'незабаром', 'небіж']) assert.equal(soft(w), w);
  for (const w of ['хуй', 'нахуй', 'Охуєнно', 'пиздець', 'пізда', 'їбать', 'єбать', 'ебаный', 'заєбісь', 'наебал', 'долбоёб', 'бля', 'блядь', 'блять', 'підор', 'пидорас', 'уйебан', 'уйобок', 'йобаний', 'нехуй', 'съебался', 'выебывается']) assert.equal(soft(w), w[0] + '***');
  assert.equal(soft('та їбать, як холодно!'), 'та ї***, як холодно!');
  for (const w of ['бляя', 'бляяяяяя', 'БЛЯЯЯТЬ', 'хуууй', 'пиииздец', 'піздааа', 'хyй', 'xуй', 'пiзда', 'нaxyй', 'єбaaaть', 'їїїбать', 'підоооор', 'pizdec', 'pizdaaa', 'nahuy', 'xuy', 'blyat', 'blya', 'zaebal', 'yebany', 'pidor']) assert.equal(soft(w), w[0] + '***', w);
  for (const w of ['Анна', 'піддався', 'піддорожжя', 'піддашшя', 'Піддар’я', 'зоопарк', 'Ebanks', 'Ебанкс', 'xудi', 'Pіzza', 'підданий', 'беззвучно', 'віддає', 'оббіг', 'введення', 'тааак', 'неее', 'Юрааа', 'даввай', 'Huittinen', 'Nebula', 'eBay', 'zebra', 'debate', 'Sebastian', 'Esteban', 'rebate', 'Pizza', 'Hubby', 'hey', 'huge', 'Blyth', 'rebel', 'Ebba']) assert.equal(soft(w), w, w);
});
test('news of the channel in Ukrainian', () => {
  const news = (id: string, more: string): string => `@badges=;color=;display-name=Hanna;emotes=;id=n-1;login=hanna;user-id=55;msg-id=${id};${more};system-msg=x\\sy :tmi.twitch.tv USERNOTICE #channel`;
  assert.deepEqual(shown(news('raid', 'msg-param-viewerCount=1204'))!.parts, [{ text: 'приводить 1\u00a0204 глядачів' }]);
  assert.deepEqual(shown(news('resub', 'msg-param-cumulative-months=3'))!.parts, [{ text: 'підтримує канал уже 3 місяці' }]);
  assert.deepEqual(shown(news('submysterygift', 'msg-param-mass-gift-count=5'))!.parts, [{ text: 'дарує глядачам 5 підписок' }]);
  assert.equal(shown(news('subgift', 'msg-param-months=1')), null); // the five single gifts after it
  assert.equal(line(news('raid', 'x=1'))!.tag('system-msg'), 'x y');
});
test('what the moderators remove', () => {
  assert.deepEqual(gone(line('@login=foo;target-msg-id=aa-1;tmi-sent-ts=1 :tmi.twitch.tv CLEARMSG #channel :text')!), { id: 'aa-1' });
  assert.deepEqual(gone(line('@ban-duration=600;target-user-id=700123 :tmi.twitch.tv CLEARCHAT #channel :someone')!), { user: '700123' });
  assert.deepEqual(gone(line('@room-id=1 :tmi.twitch.tv CLEARCHAT #channel')!), { user: undefined });
  assert.equal(gone(line(msg('hi'))!), null);
  assert.equal(line(':tmi.twitch.tv RECONNECT')!.command, 'RECONNECT');
});
