// Where he is. His own point and the map lead. His stream only advises: a bright room in the picture, the name of a place in the chat.
// Nothing here thinks or learns, it is plain arithmetic, tried on every stop of his trip. The page and the server use it, so nothing touches the browser.
import type { Heard, Word } from './words.ts';

const HOUR = 36e5;

export const KINDS = ['fuel', 'burger', 'cafe', 'shop', 'hotel', 'station', 'stop', 'border', 'wc', 'sight', 'flat'] as const;
export type Kind = (typeof KINDS)[number];
/** A place on the map. m: metres from his point to its wall; at: latitude and longitude */
export interface Spot {
  kind: Kind; name: string | null; m: number; at?: [number, number];
  /** a filling station: true when somebody works there and he can sit inside, false when there are only pumps */
  staff?: boolean;
  /** opening hours as the map writes them */
  hours?: string;
  /** a flat: somebody who knows has told that he lives here now, see server/stay.ts */
  known?: boolean;
}

/** In the country a bus stop is called after the nearest house, «Kylätie 1250». That is the address of the people who live there: such a stop goes without a name. */
export const called = (kind: Kind, name: string | null): string | null => (kind === 'stop' && name && /\s\d+\s?\p{L}?$/u.test(name) ? null : name);
/** chains that keep a shop with coffee and tables at nearly every station */
const HOSTS = /^(circle k|wog|okko|orlen|bp|abc|shell|moya|neste k|esso|okq8)\b/i;
/** chains that sell fuel from a pump with a card reader and have no room to sit in */
export const unmanned = (name: string | null): boolean => !!name && /automat|express|minipris|^(st ?1|såifa|qstar|tanka|ingo|din-?x|uno-?x|smart fuel|bilisten|gulf|preem)\b/i.test(name) && !/helmi|truck ?stop|7-eleven/i.test(name);

// ---------------------------------------------------------------- opening hours
export interface Local { mo: number; day: number; /** 0 is Monday */ wd: number; min: number }
const clocks = new Map<string, Intl.DateTimeFormat>();
export function local(ms: number, tz: string): Local {
  let f = clocks.get(tz); if (!f) clocks.set(tz, (f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })));
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { mo: +p.month, day: +p.day, wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), min: +p.hour * 60 + +p.minute };
}
/** the same clock some time ago */
function earlier(t: Local, ms: number): Local {
  let { mo, day, wd, min } = t; min -= Math.round(ms / 6e4);
  while (min < 0) { min += 1440; wd = (wd + 6) % 7; if (--day < 1) { mo = mo > 1 ? mo - 1 : 12; day = LAST[mo - 1]; } }
  return { mo, day, wd, min };
}
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'], LAST = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
interface Rule { dates: [number, number][]; days: boolean[] | null; times: [number, number][]; holiday: boolean }
const rules = new Map<string, Rule[] | null>();
/** «Mo-Fr 07:00-24:00; Sa 09:00-01:00; Dec 24 10:00-14:00»: what places on a road really write. null: nothing that can be read */
function read(hours: string): Rule[] | null {
  const had = rules.get(hours); if (had !== undefined) return had;
  const out: Rule[] = []; let r: Rule | null = null, range = false, day = -1, date = -1, full = false;
  const next = (): Rule => { r = { dates: [], days: null, times: [], holiday: false }; day = date = -1; range = false; full = false; out.push(r); return r; };
  for (const m of hours.replace(/"[^"]*"/g, '').matchAll(/([A-Z][a-z]{2})(?:\s*(\d{1,2})(?!\d*:))?|(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)|(\d{1,2}):(\d\d)\s*(?:-\s*(\d{1,2}):(\d\d)|\+)|(24\/7)|(off|closed)|(\d{1,2})(?!\d*:)|([-,;])/g)) {
    const [, mon, d, wd, h1, m1, h2, m2, always, off, num, mark] = m;
    if (mark) { if (mark === ';') r = null; range = mark === '-'; continue; }
    if (always) { next().times.push([0, 1440]); r = null; continue; }
    if (h1 != null || off) { const x: Rule = r ?? next(); full = true; if (h1 != null) { const a = +h1 * 60 + +m1, b = h2 == null ? 1440 : +h2 * 60 + +m2; x.times.push([a, b <= a ? b + 1440 : b]); } range = false; continue; }
    if (!r || full) next();
    const x = r! as Rule;
    if (wd) {
      const i = WD.indexOf(wd); if (i < 0) { x.holiday = true; range = false; continue; }
      x.days ??= Array(7).fill(false) as boolean[]; if (range && day >= 0) for (let k = day; k !== i; k = (k + 1) % 7) x.days[k] = true;
      x.days[i] = true; day = i; range = false;
    } else if (mon || num) {
      const i = mon ? MO.indexOf(mon) : date >= 0 ? Math.floor(date / 100) - 1 : -1; if (i < 0) continue;
      const a = (i + 1) * 100 + +(d ?? num ?? 1), b = (i + 1) * 100 + +(d ?? num ?? LAST[i]);
      if (range && x.dates.length) x.dates[x.dates.length - 1][1] = b; else x.dates.push([a, b]);
      date = a; range = false;
    }
  }
  const good = out.filter((x) => (x.times.length || /off|closed/.test(hours)) && !(x.holiday && !x.days && !x.dates.length)), res = good.length ? good : null; rules.set(hours, res); return res;
}
/** null: nobody knows */
export function open(hours: string | undefined, t: Local): boolean | null {
  const all = hours ? read(hours) : null; if (!all) return null;
  const on = (mo: number, day: number, wd: number, min: number): boolean => {
    const k = mo * 100 + day, fits = all.filter((r) => (!r.days || r.days[wd]) && (!r.dates.length || r.dates.some(([a, b]) => (a <= b ? k >= a && k <= b : k >= a || k <= b)))), r = fits.filter((x) => x.dates.length).at(-1) ?? fits.at(-1);
    return !!r && r.times.some(([a, b]) => min >= a && min < b);
  };
  const back = t.day > 1 ? [t.mo, t.day - 1] : [t.mo > 1 ? t.mo - 1 : 12, LAST[(t.mo + 10) % 12]];
  return on(t.mo, t.day, t.wd, t.min) || on(back[0], back[1], (t.wd + 6) % 7, t.min + 1440); // a place that closes at two in the night is still open from yesterday
}

// ---------------------------------------------------------------- the verdict
export interface Point {
  /** how fast he was when this point was sent; null: nobody knows, taken as standing */
  kmh: number | null;
  /** ms within 100 m of it */
  still: number;
  /** points still arrive: the place is exact. A phone that is silent may lie a house further by now */
  fresh?: boolean;
  /** ms since his phone has sent its last point */
  quiet?: number;
}
/** what the stream adds */
export interface Advice { /** the picture shows a lit room, or he sits at his computer */ indoors?: boolean; heard?: Heard | null }
/** yes: said as a fact; likely: «схоже»; open: one of a few places; no: nothing here fits */
export type Sure = 'yes' | 'likely' | 'open' | 'no';
export interface Verdict {
  sure: Sure; spot: Spot | null;
  /** everything around him that counts, the likeliest first */
  near: Spot[];
  /** open: the ones he may be at, two or three; otherwise only the spot */
  among: Spot[];
  /** open: a sight with a name right at his point, nearer than the likeliest place. It tells better where he is than one of the houses around it */
  mark?: Spot;
  /** how many different people in the chat have named the place, and when the chat was last read */
  told: number; at: number;
}
/** where people on the road spend their time, by the stops of this trip */
const FIT: Record<Kind, number> = { fuel: 0.8, burger: 1.2, cafe: 0.6, shop: 0.4, hotel: 0.5, station: 1, stop: 0.3, border: 0.9, wc: 0.08, sight: 0.05, flat: 0 };
const OUTDOORS: ReadonlySet<Kind> = new Set<Kind>(['stop', 'border', 'sight']);
/** metres within which a place counts at all, and within which a sight is right where he is */
const FAR = 350, HERE = 40;
/** km/h: when the last point of a silent phone was faster, he only drove past what stands there. In his record he woke up somewhere else after 17 of 20 such silences, up to 75 km further */
const PASSES = 45;

const words = (s: string): string => s.toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\d]+/gu, ' ').trim();
/** how many different people have named this place in the chat, and whether they used its own name or only said what kind of place it is */
export function told(s: Spot, h: Heard | null | undefined): { name: number; kind: number } {
  let name = 0, kind = 0;
  for (const [w, n] of Object.entries(h?.words ?? {}) as [Word, number][]) { const [k, brand] = MEANS[w] ?? []; if (brand) { if (s.name && brand.test(words(s.name))) name = Math.max(name, n); } else if (k?.includes(s.kind)) kind = Math.max(kind, n); }
  return { name, kind };
}
/** what the words of the chat stand for: kinds of places, or the name of one chain */
export const MEANS: Partial<Record<Word, [Kind[], RegExp?]>> = {
  mcdonalds: [['burger'], /^mc ?donald/], burgerking: [['burger'], /^burger king/], max: [['burger'], /^max\b/], hesburger: [['burger'], /^hesburger/], sibylla: [['burger'], /^sibylla/], circlek: [['fuel'], /^circle k/],
  neste: [['fuel'], /^neste/], abc: [['fuel'], /^abc\b/], shell: [['fuel'], /^shell/], st1: [['fuel'], /^st ?1/], teboil: [['fuel'], /^teboil/], okq8: [['fuel'], /^okq8/], preem: [['fuel'], /^preem/], esso: [['fuel'], /^esso/],
  scandic: [['hotel']], ikea: [['shop'], /^ikea/], fuel: [['fuel']], food: [['burger', 'cafe']], hotel: [['hotel']], station: [['station']], stop: [['stop']], shop: [['shop']], flat: [['flat']],
};

export function weigh(s: Spot, p: Point, t: Local | null, a: Advice = {}): number {
  const v = (p.kmh ?? 0) / 3.6, r = (p.fresh ? 55 : 80) + (v > 1.7 ? v * 15 : 0), wide = s.kind === 'station' || s.kind === 'border' ? 40 : 0, d = Math.max(0, s.m - wide) / r; // on the way he rolls on for some seconds after the last point
  const night = t ? t.min >= 21 * 60 || t.min < 9 * 60 : false, long = p.still > 4 * HOUR || (night && p.still > 1.5 * HOUR);
  // a house where people live counts only when he spends the night or half a day right there, or when the chat says so
  if (s.kind === 'flat') { const n = told(s, a.heard).kind; return s.known ? 50 : n >= 3 ? 1 + 2 * Math.min(4, n) : long && s.m <= 15 ? (night ? 1.2 : 0.7) : 0; }
  let w = s.kind === 'fuel' ? (s.staff === false ? 0.05 : s.staff || HOSTS.test(s.name ?? '') ? 1.2 : FIT.fuel) : s.kind === 'hotel' && long ? 1.6 : FIT[s.kind];
  const n = told(s, a.heard);
  if (t && s.hours && open(s.hours, t) === false) w *= n.name || open(s.hours, earlier(t, p.still)) ? 0.8 : 0.5; // hours on the map are often out of date, so this only makes it less likely, and hardly when it was open as he came
  if (a.indoors && (OUTDOORS.has(s.kind) || s.staff === false)) w *= 0.3;
  return w * Math.exp(-0.5 * d * d) * (1 + 6 * Math.min(4, n.name) + 2 * Math.min(4, n.kind));
}
const rank = (spots: Spot[], p: Point, t: Local | null, a: Advice): { s: Spot; w: number }[] => spots.filter((s) => s.m <= FAR).map((s) => ({ s, w: weigh(s, p, t, a) })).sort((x, y) => y.w - x.w);
/** the flat he lives in, when that is the likeliest place, also when nobody knows any more whether he is still there */
export function home(spots: Spot[], p: Point, t: Local | null, a: Advice = {}): Spot | null { const top = rank(spots, p, t, a)[0]; return top && top.w >= 0.12 && top.s.kind === 'flat' ? top.s : null; }
/** One leaves a flat in the morning, and his phone is often silent then: from eleven o'clock on it takes a sign of life that he is still there. */
const stays = (p: Point, t: Local | null, a: Advice): boolean => !!a.indoors || (p.quiet ?? 0) < HOUR || p.still < Math.max(8 * HOUR, t ? ((t.min + 780) % 1440) * 6e4 : 0);
export function where(spots: Spot[], p: Point, t: Local | null, a: Advice = {}): Verdict {
  const list = rank(spots, p, t, a), top = list[0], near = list.filter((x) => x.w > 0.02 && x.s.kind !== 'flat').map((x) => x.s);
  // in a flat the places around him do not count, and none of them is named: it would only tell where he lives
  const flat = home(spots, p, t, a); if (flat) { const n = told(flat, a.heard).kind; return stays(p, t, a) ? { sure: flat.known || n >= 3 ? 'yes' : 'likely', spot: flat, near: [], among: [flat], told: n, at: a.heard?.to ?? 0 } : { sure: 'no', spot: null, near: [], among: [], told: 0, at: 0 }; }
  if (!top || top.w < 0.12) return { sure: 'no', spot: null, near, among: [], told: 0, at: 0 };
  const v = (p.kmh ?? 0) / 3.6, away = 0.25 + (v / 8) ** 2, share = top.w / (away + list.reduce((n, x) => n + x.w, 0)), n = told(top.s, a.heard), people = n.name || n.kind; // away: he may be somewhere that is not on the map, the more likely the faster he was
  const lead = top.w / Math.max(0.01, list[1]?.w ?? 0); if (!p.fresh && (p.kmh ?? 0) > PASSES && people < 3) return { sure: 'no', spot: null, near, among: [], told: 0, at: 0 };
  const sure: Sure = (share > 0.68 && v < 2) || (people >= 3 && share > 0.6) ? 'yes' : share > 0.42 && lead > 1.7 && (v < 8 || people > 0) ? 'likely' : 'open';
  const mark = sure === 'open' && v < 5 ? spots.filter((s) => s.kind === 'sight' && s.name && s.m <= Math.min(HERE, top.s.m)).sort((x, y) => x.m - y.m)[0] : undefined;
  return { ...(mark && { mark }), sure, spot: top.s, near: mark && !near.includes(mark) ? [...near, mark] : near, among: sure === 'open' ? list.filter((x) => x === top || (x.w > top.w * 0.45 && x.s.kind !== 'hotel')).slice(0, 3).map((x) => x.s) : [top.s], told: people, at: a.heard?.to ?? 0 };
}
