/** Ukrainian names for places on the way north that OpenStreetMap has only in the local language. */
export const NAMES_UK: Record<string, string> = {
  'Umeå': 'Умео', 'Skellefteå': 'Шеллефтео', 'Piteå': 'Пітео', 'Luleå': 'Лулео', Kalix: 'Калікс', Haparanda: 'Гапаранда', Boden: 'Буден',
  'Härnösand': 'Гернесанд', 'Örnsköldsvik': 'Ерншельдсвік', Kramfors: 'Крамфорс', 'Timrå': 'Тімро', Hudiksvall: 'Гудіксвалль', 'Söderhamn': 'Седергамн',
  'Gävle': 'Євле', 'Övertorneå': 'Евертурнео', Pajala: 'Паяла', Kiruna: 'Кіруна', 'Gällivare': 'Єлліваре', Jokkmokk: 'Йоккмокк',
  Tornio: 'Торніо', Kemi: 'Кемі', Oulu: 'Оулу', Rovaniemi: 'Рованіємі', 'Kemijärvi': 'Кеміярві', 'Sodankylä': 'Соданкюля', Ivalo: 'Івало', Inari: 'Інарі',
  Utsjoki: 'Утсйокі', Karigasniemi: 'Карігасніємі', 'Kittilä': 'Кіттіля', Muonio: 'Муоніо', Pello: 'Пелло', Kaamanen: 'Каманен',
  Karasjok: 'Карасйок', 'Kárášjohka - Karasjok': 'Карасйок', Lakselv: 'Лаксельв', 'Leavdnja - Lakselv': 'Лаксельв', Olderfjord: 'Ольдерфьорд',
  Skaidi: 'Скайді', Hammerfest: 'Гаммерфест', Alta: 'Алта', Kautokeino: 'Кеутукейну', 'Honningsvåg': 'Гоннінгсвог', 'Tana bru': 'Тана-Бру',
  'Kirkenes': 'Кіркенес', 'Vadsø': 'Вадсе', 'Skarsvåg': 'Скарсвог', 'Nordkapp': 'Нордкап', 'Tromsø': 'Тромсе',
  // the villages along the last roads, on each of the ways he may take
  'Koskenkylä': 'Коскенкюля', Tervola: 'Тервола', Ternu: 'Терну', 'Vikajärvi': 'Вікаярві', 'Seipäjärvi': 'Сейпяярві', Torvinen: 'Торвінен', Aska: 'Аска',
  Peurasuvanto: 'Пеурасуванто', Tankavaara: 'Танкаваара', 'Saariselkä': 'Сааріселькя', Kukkola: 'Куккола', Karungi: 'Карунгі', Juoksenki: 'Юоксенкі',
  Turtola: 'Туртола', Jarhoinen: 'Яргойнен', 'Tapojärvi': 'Тапоярві', Palojoensuu: 'Палойоенсуу', 'Leppäjärvi': 'Леппяярві', 'Láhpoluoppal': 'Лагполуоппал',
  Skoganvarre: 'Скуганварре', Porsangmoen: 'Порсангмуен', 'Indre Billefjord': 'Індре-Біллефьорд', 'Børselv': 'Берсельв', Lebesby: 'Лебесбю', Masi: 'Масі',
  Rustefjelbma: 'Рустефʼєльбма', Skiippagurra: 'Скіппагурра', Polmak: 'Полмак', Sirma: 'Сірма', Rafsbotn: 'Рафсботн', Kvalsund: 'Квалсунн',
  'Repvåg': 'Репвог', 'Kamøyvær': 'Камейвер', 'Gjesvær': 'Єсвер', 'Nordvågen': 'Нордвоген',
};
/** What a place is called on the page. In the north of Norway the map has two or three names in one, «Leaibevuotna - Olderfjord - Leipovuono»: then the Norwegian one stands alone. */
export function nameOf(p: Record<string, string>): [name: string, ukrainian: boolean] {
  const latin = p['name:latin'] || p.name, no = p['name:no'], uk = p['name:uk'] || NAMES_UK[no] || NAMES_UK[latin];
  return [uk || (no && / - /.test(latin) ? no : latin), !!uk];
}

export interface Place { name: string; kind: 'city' | 'town' | 'village'; km: number; road: string | null }
