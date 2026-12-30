/** «−4°C», «+13°C», «0°C» */
export const fmtTemp = (t: number): string => {
  const r = Math.round(t);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + '°C';
};
export const fmtDeg = (t: number): string => fmtTemp(t).slice(0, -1);

export const dhms = (ms: number): string => {
  const d = Math.floor(ms / 864e5);
  return `${d ? d + 'д ' : ''}${Math.floor((ms % 864e5) / 36e5)}г ${Math.floor((ms % 36e5) / 6e4)}хв ${Math.floor((ms % 6e4) / 1e3)}с`;
};

export function ago(ms: number): string {
  const m = Math.round(ms / 6e4);
  return m < 1 ? 'щойно' : m < 90 ? m + ' хв тому' : m < 2880 ? Math.round(m / 60) + ' год тому' : Math.round(m / 1440) + ' діб тому';
}

/** «2 д 14 год», «3 год 20 хв», «12 хв» */
export function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return h ? `${d} д ${h} год` : `${d} д`;
  if (h) return mm ? `${h} год ${mm} хв` : `${h} год`;
  return `${mm} хв`;
}

/** «11 днів і 5 годин», for sentences */
export function spanLong(ms: number): string {
  const h = Math.max(1, Math.floor(ms / 36e5)), d = Math.floor(h / 24), r = h % 24, a = `${d} ${plural(d, 'день', 'дні', 'днів')}`, b = `${r} ${plural(r, 'годину', 'години', 'годин')}`;
  return d && r ? `${a} і ${b}` : d ? a : b;
}

export const km = (x: number): string => Math.round(x).toLocaleString('uk-UA');

/** by its old name: systems from before autumn 2022 do not know «Europe/Kyiv» and refuse the whole format */
export const KYIV = 'Europe/Kiev';
const dDate = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: KYIV });
const dLong = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', timeZone: KYIV });
const dWhen = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: KYIV });
const dTime = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: KYIV });
export const fmtDate = (ms: number): string => dDate.format(ms);
export const fmtDateLong = (ms: number): string => dLong.format(ms);
/** «29 грудня», «26–28 грудня», «30 грудня – 1 січня» */
export function fmtRange(a: number, b: number): string {
  const x = fmtDateLong(a), y = fmtDateLong(b), [dx, mx] = x.split(/\s/), [dy, my] = y.split(/\s/);
  return x === y ? x : mx === my ? `${dx}–${dy} ${my}` : `${x} – ${y}`;
}
export const fmtWhen = (ms: number): string => dWhen.format(ms);
export const fmtTime = (ms: number): string => dTime.format(ms);
/** ms between UTC and the clocks of a time zone at that moment */
export function zoneShift(tz: string, ms: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(ms).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 6e4) * 6e4;
}
const tzFmt = new Map<string, Intl.DateTimeFormat>();
export function fmtTimeIn(ms: number, tz: string): string {
  let f = tzFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: tz }); tzFmt.set(tz, f); }
  return f.format(ms);
}

/** Ukrainian plural: plural(5, 'день', 'дні', 'днів') */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}

const UNIT: Record<string, number> = { week: 6048e5, day: 864e5, hour: 36e5, minute: 6e4, second: 1e3 };
/** "1 day, 2 hours, 3 minutes" from decapi to ms; 0 when offline or unknown */
export function uptimeMs(txt: string): number {
  let ms = 0;
  for (const m of String(txt).matchAll(/(\d+)\s*(week|day|hour|minute|second)/g)) ms += +m[1] * UNIT[m[2]];
  return ms;
}
