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
};

export interface Place { name: string; kind: 'city' | 'town' | 'village'; km: number; road: string | null }
