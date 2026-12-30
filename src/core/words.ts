// What the chat of his stream says about the place. Only counted: which words, by how many different people. No names and no messages are kept.
// The chat is loud and full of jokes, so a word counts only when it stands alone and the line does not tell him to go there.
export const WORDS = {
  mcdonalds: 'мак|маку|маком|маке|маці|макдак\\p{L}*|макдональ?д\\p{L}*|макдон\\p{L}*|мкдон\\p{L}*|mc ?donald\\p{L}*|mcd',
  burgerking: 'бургер ?кінг\\p{L}*|burger king|кінг бургер',
  max: 'макс бургер\\p{L}*|бургер макс|max burgers?',
  hesburger: 'хесбургер\\p{L}*|гесбургер\\p{L}*|hesburger',
  sibylla: 'сібілл?\\p{L}*|sibylla',
  circlek: 'circle ?k|цирк[ле]л? ?к\\p{L}*|сірк[ле]л? ?к\\p{L}*|серкл\\p{L}*|циркл\\p{L}*',
  neste: 'нест[еі]|neste', abc: 'abc|абц', shell: 'шелл|шелл?[іуа]|shell', st1: 'st ?1|ст ?1', teboil: 'тебойл\\p{L}*|teboil', okq8: 'okq8|окку? ?8', preem: 'пріем|преем|preem', esso: 'ессо|esso',
  scandic: 'сканд[іи][кч]\\p{L}*|scandic', ikea: 'ікеа|ікеї|ікею|икеа|икее|ikea',
  fuel: 'заправ[ацкоуи]\\p{L}*|азс|азк|бензоколонк\\p{L}*|gas station',
  food: 'кафе|кафешк\\p{L}*|кав[ʼ’\']?ярн\\p{L}*|кофейн\\p{L}*|ресторан\\p{L}*|рестік\\p{L}*|бургерн\\p{L}*|їдальн\\p{L}*|столовк\\p{L}*|фаст ?фуд\\p{L}*',
  hotel: 'готел\\p{L}*|отел\\p{L}*|хостел\\p{L}*|мотел\\p{L}*|гостиниц\\p{L}*|hotel|hostel|ресепшн\\p{L}*|рецепці\\p{L}*',
  flat: 'квартир\\p{L}*|апартамент\\p{L}*|апарт[иів]*|помешканн\\p{L}*|air ?bnb|(?:а[іиї]р|ейр|еір) ?б[іие]?[ \\-]?[ен]?нб[іи]?',
  station: 'вокзал\\p{L}*|автовокзал\\p{L}*|зал[іу]? очікування',
  stop: 'зупинк\\p{L}*|зупинц\\p{L}*|остановк\\p{L}*',
  shop: 'магаз\\p{L}*|супермаркет\\p{L}*|трц|тц|coop|ica|prisma|lidl|k ?market|s ?market',
  wc: 'туалет\\p{L}*|вбиральн\\p{L}*|параш\\p{L}*|толчок|толчк\\p{L}*|унітаз\\p{L}*|сортир\\p{L}*|тубзік\\p{L}*|какає|какать|срати|срать|пісяє|посцяти|toilet|wc',
  bath: '[ву] душ[іе]?|приймає душ|після душу|миється|помитис[яь]|моется|помыться|shower|ванн\\p{L}*|саун[аиіуо]\\p{L}*',
} as const;
export type Word = keyof typeof WORDS;
/** Only the server listens, the page takes no more than goneTo() from here. Made at the first use, the patterns stay out of the page: iPhones before iOS 16.4 cannot read a look back. */
interface Ear { find: (readonly [Word, RegExp])[]; /** advice, wishes and what is not there: «піди в мак», «краще в готель», «нахуй ті отелі» */ not: RegExp }
let ear: Ear | null = null;
const listen = (): Ear => (ear ??= {
  find: (Object.entries(WORDS) as [Word, string][]).map(([w, p]) => [w, new RegExp(`(?<![\\p{L}\\d])(?:${p})(?![\\p{L}\\d])`, 'iu')] as const),
  not: /(?<!\p{L})(?:пі?ди|йди|іди|їдь|їхай|сходи|зайди|заїдь|заїдеш|бігом|бігай|давай|краще|треба|тре|хоч[уе]ш?|хотів|замість|якби|якщо|нема|немає|нет|не|без|нах\p{L}*|похуй|поїдь|пошукай|шукай|знайди|найди|зніми|знімай|зняти|знімати|орендуй|орендувати|бронюй|забронюй|сними|снимай|снять|купи|закажи|був|була|було|були|вчора|завтра|потім|колись)(?!\p{L})/iu,
});

/** which places one line of the chat names */
export function hear(line: string): Word[] {
  const s = line.replace(/https?:\S+/g, ' ').replace(/[ʼ’`]/g, "'"), { find, not } = listen(); if (s.length > 160 || not.test(s)) return [];
  return find.filter(([, r]) => r.test(s)).map(([w]) => w);
}

/** words: how many different people used each word since he came here; quick: the same for the last eight minutes only, in which so many people have written at all */
export interface Heard { from: number; to: number; lines: number; words: Partial<Record<Word, number>>; quick?: Partial<Record<Word, number>>; people?: number }
/** He has gone to the restroom or into the shower for a moment: three people say so, and not only the usual jokes of a chat that is full of people. */
export function goneTo(h: Heard | null | undefined, now: number): { at: number; to: 'wc' | 'bath' } | null {
  if (!h?.quick || now - h.to > 5 * 6e4) return null; const need = Math.max(3, (h.people ?? 0) * 0.05), wc = h.quick.wc ?? 0, bath = h.quick.bath ?? 0;
  return Math.max(wc, bath) >= need ? { at: h.to, to: bath > wc ? 'bath' : 'wc' } : null;
}
