// Everything behind the numbers: forecast, days, checkpoints, countries, sky, road, stream, method, sources.
import { CAR_KMH, DEAD, IDLE_MS, PLAY_MS, START, TOTAL } from '../core/config.ts';
import { REST_MS } from '../core/doing.ts';
import { CP_COUNT, LAST, LANDS, R } from '../core/route.ts';
import { KYIV, dhms, fmtDateLong, fmtRange, fmtTemp, fmtTimeIn, fmtWhen, km, plural, span } from '../core/format.ts';
import { kindOf } from '../data/weather.ts';
import { channelUrl, stream } from '../data/twitch.ts';
import { downloadGpx, hasWay, isFresh, live, numbers, polarNightIn, pos, simulation, sky, stats } from '../live.ts';
import { daysChart, fanChart, lightStrip } from './charts.ts';
import { $, h, put, toast } from './dom.ts';
import { icon } from './icons.ts';
import { gpxText } from './say.ts';
import { isOpen } from './sheet.ts';
import { fillWhy } from './why.ts';

const root = $('more');
let built = false, extra: typeof import('./finish.ts') | null = null;
const SECTIONS = `
<section><h2>Де він зараз</h2><div class="why" id="m-why"></div></section>
<section><h2>Чи встигне Юра</h2><p id="m-verdict"></p><div class="chart" id="m-fan"></div><p id="m-sim" class="soft"></p></section>
<section id="m-ahead"><h2>Попереду</h2><div id="m-cape"></div><ol class="miles" id="m-miles"></ol></section>
<section hidden><h2>Коли Юра торкнеться глобуса?</h2><div class="guess" id="m-guess"></div></section>
<section><h2>Усе в цифрах</h2><div class="bar" role="img" id="m-bar"><i></i></div><dl id="m-dl"></dl></section>
<section><h2>Кілометри за добу</h2><p id="m-best" class="soft"></p><div class="chart" id="m-days"></div></section>
<section><h2>Чекпоінти</h2><ol class="cps" id="m-cps"></ol></section>
<section><h2>Країни</h2><ol class="lands" id="m-lands"></ol></section>
<section><h2>Небо над Юрою</h2><p id="m-wx"></p><div id="m-day"></div><p id="m-light" class="soft"></p><div class="kp" id="m-kp"></div><p id="m-aurora" class="soft"></p></section>
<section><h2>Дорога</h2><p id="m-road"></p><div class="row"><button type="button" class="btn" id="m-gpx"></button><button type="button" class="btn" id="m-replay">${icon('play', 18)}Відтворити запис</button></div></section>
<section><h2>Ефір</h2><p id="m-live"></p><p><a href="${channelUrl}" target="_blank" rel="noopener">twitch.tv/bilyiiii</a></p></section>
<section class="how"><h2>Як це пораховано</h2>
<details><summary>Шанс і прогноз</summary><p>Його темп: пройдено, поділене на доби в дорозі. Потрібний темп: залишилось, поділене на доби до дедлайну. <b>Шанс = 50% × його темп / потрібний темп</b>, у межах від 1 до 99%. Їде рівно стільки, скільки треба, це 50%.</p><p>Симуляція працює інакше: вона 4 000 разів складає решту дороги з випадкових шестигодинних шматків його ж подорожі, з поїздками, чеканням і ночами. За Рованіємі поїздки сповільнено на чверть, бо там менше машин і немає світла.</p></details>
<details><summary>Попереду і дорога до глобуса</summary><p>Відстані до кордонів, Полярного кола, тунелю й глобуса взято з його дороги, дати дає та сама симуляція. Полярна ніч починається там, де сонце не зійде в день, коли Юра туди доїде.</p><p>Чи відкриті останні 13 км, скільки там градусів і який вітер, щоп’ять хвилин повідомляє норвезька дорожня служба Statens vegvesen. Її камера стоїть за 1,6 км від глобуса. Ваш прогноз зберігається лише у вашому браузері.</p></details>
<details><summary>Лінії на карті</summary><p>Синя лінія це пройдене дорогами від Києва до Юри. Помаранчева суцільна веде до наступного чекпоінта, пунктир до Нордкапу. Тонка лінія це справжній запис GPS. Шлях перебудовується, щойно Юра з нього з’їжджає. Львів він об’їхав трасою М-06, тому там шлях закріплено на об’їзді.</p><p>Якщо сервіс доріг недоступний, відстані рахуються за схемою маршруту, разом ${km(TOTAL)} км.</p></details>
<details><summary>Швидкість, машина і людина</summary><p>Швидкість береться з телефона або з координат за останні 30 секунд. Швидше за ${CAR_KMH}\u00a0км/\u2060год означає, що він у машині, і ще хвилину після цього, бо бувають світлофори. Якщо нових точок немає понад ${IDLE_MS / 6e4} хв, фігура на карті стоїть там, де Юру бачили востаннє. Кількість поїздок це оцінка: їзда, розділена зупинками від десяти хвилин.</p></details>
<details><summary>Де він і що робить</summary><p>Чи Юра їде, чи йде, видно з телефона. Коли він зупинився, сторінка шукає на карті заправки, кафе, магазини, готелі, вокзали й пам’ятки за 350\u00a0метрів навколо і зважує, де люди в дорозі справді сидять, що ближче і що ще відчинено. Після ${REST_MS / 6e4}\u00a0хвилин на місці Юра на карті сідає за столик.</p><p>Ефір лише підказує. Раз на п’ять хвилин сторінка міряє світло й кольори на маленькому кадрі стріму: видно світле приміщення, денне небо чи екран його ноутбука. Сервер рахує, скільки різних людей у чаті назвали місце. Імена й повідомлення не зберігаються.</p><p>Готель сторінка не називає, а коли Юра ховає локацію, про місце мовчить. Їжа на столику намальована.</p></details>
<details><summary>Чат ефіру</summary><p>Повідомлення йдуть із Twitch просто у ваш браузер. Вони з’являються на чотири секунди пізніше, щоб те, що модератори видаляють одразу, сюди не потрапляло. Смайли, значки біля імен і кольорові імена беруться з Twitch і 7TV. Найгрубіші слова приховано. Сторінка нічого з чату не зберігає.</p></details>
<details><summary>Запис маршруту</summary><p>Точки GPS збирає сервер раз на 5 хвилин і ця сторінка, поки вона відкрита. Повтор програє весь шлях за ${PLAY_MS / 1e3} секунд. Де GPS не писався, шлях прокладено дорогами: часу для цих точок немає, у GPX вони не потрапляють.</p></details>
<details><summary>Сцена «Поруч» і фото дороги</summary><p>Це справжнє місце, де зараз Юра. Дорога, рельєф, будинки, ліс і вода взяті з карт і супутникових знімків, погода, сніг і світло теж справжні. Дерева, фасади, машина й сам Юра домальовані. Коли GPS мовчить, машина ще трохи їде далі приблизно, і сцена про це каже.</p><p>У Фінляндії та Норвегії вздовж траси стоять відкриті дорожні камери, вони позначені на карті. Сцена показує фото з найближчої до Юри. Де такої камери поруч немає, є посилання на те саме місце в Google Street View. Ті фото зняли раніше, часто влітку.</p></details>
<details><summary>Світло, погода, сяйво</summary><p>Карта освітлена справжнім сонцем у тому місці, де зараз Юра: день, сутінки й ніч настають разом із ним. Планета здалеку показує справжню межу дня і ночі. Температура й сніг це розрахунок погодної моделі Open-Meteo, точки оновлюються раз на 15 хвилин. Сяйво залежить від індексу Kp від NOAA.</p></details>
</section>
<section class="src"><h2>Джерела</h2><p>Координати: <a href="https://rtirl.com" target="_blank" rel="noopener">RealtimeIRL</a>, публічний ключ Юри. Дороги: <a href="https://project-osrm.org" target="_blank" rel="noopener">OSRM</a>. Карта: <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a>, дані <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>. Рельєф: <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a>. Планета: NASA Blue Marble і Black Marble. Супутник: Esri, Maxar, Earthstar Geographics. Дорожні камери: <a href="https://www.digitraffic.fi/en/" target="_blank" rel="noopener">Fintraffic / digitraffic.fi</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, і <a href="https://www.vegvesen.no/trafikk/" target="_blank" rel="noopener">Statens vegvesen</a>, <a href="https://data.norge.no/nlod/en/2.0" target="_blank" rel="noopener">NLOD</a>. Погода: <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>. Сонячна активність: NOAA SWPC. Ефір: Twitch, decapi.me. Смайли й значки в чаті: Twitch, <a href="https://7tv.app" target="_blank" rel="noopener">7TV</a>. Кордони: Natural Earth. Шрифти: Road UA (Андрій Константинов, Mint Type, CC BY-ND 4.0), Fixel (MacPaw, OFL).</p><p>Це неофіційна сторінка підтримки. Уся подорож належить Юрі.</p></section>`;

export function buildMore(replay: () => void): void {
  if (built) return;
  built = true;
  root.innerHTML = SECTIONS;
  $('m-gpx').addEventListener('click', downloadGpx);
  $('m-replay').addEventListener('click', replay);
  void import('./finish.ts').then((m) => { extra = m; updateMore(true); }).catch((e) => { console.warn(e); $('m-ahead').hidden = true; });
  updateMore(true);
}
const rowsOf = (el: HTMLElement, rows: string[]) => { const s = rows.join(''); if (el.dataset.k !== s) { el.dataset.k = s; el.innerHTML = s; } };

let heavyAt = 0, heavyKey = '';
/** Text every time, charts at most every ten seconds, and only while the panel is open. */
export function updateMore(force = false): void {
  if (!built || (!force && !isOpen())) return;
  const now = Date.now(), n = numbers(now), sim = simulation(now), w = live.weather, s = stats(now), sk = sky(now);

  fillWhy($('m-why'));
  // forecast
  put($('m-verdict'), n.finished ? 'Доїхав.' : n.his == null || n.need == null ? (now < START ? 'Челендж ще не стартував.' : 'Час вийшов.')
    : `${n.his >= n.need ? 'Поки встигає' : 'Поки відстає'}: у середньому їде ${km(n.his)} км за добу, а треба ${km(n.need)}. У такому темпі фініш ${fmtDateLong(n.eta!)}.${n.spare && n.spare > 36e5 ? ` Може простояти на місці ще ${span(n.spare)} і все одно встигне.` : ''}`);
  if (sim) {
    const p = Math.round(sim.f.p * 100), a = fmtDateLong(sim.f.early), b = fmtDateLong(sim.f.late);
    put($('m-sim'), `У ${p} зі 100 симуляцій Юра встигає. Найімовірніша дата ${fmtDateLong(sim.f.mid)}${a === b ? '' : `, у 8 випадках із 10 це ${fmtRange(sim.f.early, sim.f.late)}`}.`);
  } else put($('m-sim'), '');

  // what lies ahead of him, and the visitor's own forecast
  if (extra) { $('m-ahead').hidden = n.finished; if (!n.finished) extra.fillAhead($('m-cape'), $('m-miles')); extra.fillGuess($('m-guess')); }

  // the table
  $('m-bar').firstElementChild!.setAttribute('style', `width:${n.share}%`);
  $('m-bar').setAttribute('aria-label', `Пройдено ${n.share.toFixed(0)} %`);
  const at = pos(), dl: [string, string][] = [
    ['Пройдено', `${km(n.done)} км (${n.share.toFixed(0)}%)`], ['Залишилось', `${km(n.rem)} км`],
    ['Його темп', n.his == null ? '–' : `${km(n.his)} км/добу`], ['Треба в середньому', n.need == null ? '–' : `${km(n.need)} км/добу`],
    ['Наступний чекпоінт', n.cp ? `${n.cp.name}, ${n.cp.num} з ${n.cp.total}, ${km(n.cp.km)} км` : 'усі пройдено'],
    ['Подолані країни', `${n.lands.length} з ${LANDS.length}`], ['До дедлайну', now < DEAD ? dhms(DEAD - now) : 'час вийшов'],
    ['Швидкість', isFresh(now) && live.speed != null ? `${Math.round(live.speed)}\u00a0км/\u2060год` : 'невідома'],
    ...(live.st.lat == null ? [] : [['Координати', `${at[0].toFixed(5)}, ${at[1].toFixed(5)}`] as [string, string]]),
    ...(live.raw?.alt == null ? [] : [['Висота над морем', `${Math.round(live.raw.alt)} м`] as [string, string]]),
  ];
  rowsOf($('m-dl'), dl.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`));

  // sky
  if (w) {
    const k = kindOf(w.code), feels = w.feels != null && Math.abs(w.feels - w.temp) >= 2 ? `, відчувається як ${fmtTemp(w.feels)}` : '';
    put($('m-wx'), `${fmtTemp(w.temp)}, ${k.text}${feels}${w.wind != null ? `. Вітер ${Math.round(w.wind)}\u00a0км/\u2060год` : ''}${w.snowDepth ? `, снігу ${Math.max(1, Math.round(w.snowDepth * 100))} см` : ''}.`);
  } else put($('m-wx'), 'Температура недоступна.');
  const tz = live.land?.tz ?? KYIV, d = sk.day, pn = polarNightIn(now);
  put($('m-light'), (d.rise && d.set ? `Сонце сходить о ${fmtTimeIn(d.rise, tz)} і сідає о ${fmtTimeIn(d.set, tz)} за місцевим часом: ${span(d.length)} світла.` : d.length ? 'Полярний день.' : 'Полярна ніч: сонце сьогодні не зійде.')
    + (pn != null && pn > 5 ? ` Полярна ніч почнеться через ${km(pn)} км.` : ''));
  if (live.kp != null) {
    const kp = Math.round(live.kp);
    rowsOf($('m-kp'), [Array.from({ length: 9 }, (_, i) => `<i${i < kp ? ' data-on' : ''}></i>`).join('')]);
    put($('m-aurora'), `Індекс Kp ${live.kp.toFixed(1).replace('.', ',')} з 9. ${sk.aurora > 0.6 ? 'Там, де зараз Юра, сяйво можна побачити, щойно стемніє і розійдуться хмари.' : sk.aurora > 0.2 ? 'Над Юрою сяйво може бути видно низько на півночі.' : 'Для сяйва над Юрою зараз замало.'}`);
  }

  // road and stream
  if (s) put($('m-road'), `${s.rides} ${plural(s.rides, 'поїздка', 'поїздки', 'поїздок')} автостопом і ${Math.round(s.drive / 36e5)} год на колесах.${s.longestRide ? ` Найдовша без зупинки: ${km(s.longestRide.km)} км, ${fmtDateLong(s.longestRide.from)}.` : ''} Це оцінка за записом GPS.`);
  const g = $<HTMLButtonElement>('m-gpx'), gt = gpxText(); g.disabled = $<HTMLButtonElement>('m-replay').disabled = !hasWay();
  if (g.dataset.t !== gt) { g.dataset.t = gt; g.innerHTML = icon('download', 18) + gt; }
  const day = Math.min(14, Math.max(1, Math.floor((now - START) / 864e5) + 1));
  put($('m-live'), now < START ? 'Ефір почнеться зі стартом.' : `Ефір триває, день ${day} з 14: ${dhms(Math.min(now, DEAD) - START)} від старту. ${stream.since ? `Поточний стрім на Twitch іде${stream.exact ? ' ' + dhms(now - stream.since) : ''}${stream.viewers != null ? `, дивляться ${km(stream.viewers)}` : ''}.` : stream.since === 0 ? 'Стрім на Twitch зараз вимкнено.' : ''}`);

  // new roads or a new recording change the whole picture, so the charts follow at once
  const key = `${Math.round(n.done + n.rem)}|${live.trkReady}|${!!s}|${!!sim}`;
  if (!force && key === heavyKey && now - heavyAt < 1e4) return;
  heavyAt = now; heavyKey = key;
  fanChart($('m-fan')); daysChart($('m-days')); lightStrip($('m-day'));
  if (s) {
    put($('m-best'), s.bestDay ? `Найбільше за добу: ${km(s.bestDay.km)} км, ${fmtDateLong(s.bestDay.t + 432e5)}.` : '');
    rowsOf($('m-cps'), R.flatMap((r, i) => {
      if (!r.cp) return [];
      const passed = n.cp ? i < n.cp.i : n.ready, m = sim?.marks.findIndex((x) => x.i === i) ?? -1, e = m >= 0 ? sim!.f.marks[m] : null;
      const when = passed ? (s.stops[i] ? fmtWhen(s.stops[i]!) : 'пройдено') : e ? `орієнтовно ${fmtRange(e.early, e.late)}` : 'попереду';
      return [`<li data-s="${passed ? 'done' : n.cp?.i === i ? 'next' : 'ahead'}"><i>${passed ? icon('check', 15) : r.cp}</i><b>${r.name}</b><span>${when}</span></li>`];
    }));
    rowsOf($('m-lands'), s.lands.map(({ land, t }, i) => {
      const inIt = i < n.lands.length;
      return `<li data-s="${inIt ? (i === n.lands.length - 1 ? 'next' : 'done') : 'ahead'}"><b>${land.name}</b><small>${land.native === land.name ? '' : land.native}</small><span>${!inIt ? 'попереду' : i === 0 ? 'старт ' + fmtWhen(START) : t ? fmtWhen(t) : ''}</span></li>`;
    }));
  }
}
export { CP_COUNT, LAST, h, toast };
