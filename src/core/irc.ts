// What Twitch's chat sends, taken apart. The page shows the chat with it; the server only counts which places are named.
import { km, plural } from './format.ts';

export interface Line { tag(name: string): string; command: string; text: string }
/** «@tags :who COMMAND #channel :text» */
export function line(raw: string): Line | null {
  const m = /^(?:@(\S+) )?(?::\S+ )?([A-Z]+)(?: #\S+)?(?: :(.*))?$/.exec(raw); if (!m) return null; let t: Map<string, string> | null = null;
  return { command: m[2], text: m[3] ?? '', tag: (k) => (t ??= new Map((m[1] ?? '').split(';').map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1).replace(/\\(.)/g, (_, c: string) => ({ s: ' ', ':': ';', r: ' ', n: ' ' })[c] ?? c)]; }))).get(k) ?? '' };
}
/** «/me waves» comes wrapped in control signs */
export const bareText = (s: string): string => s.replace(/^\u0001ACTION (.*)\u0001$/, '$1');

/** a piece of a message: words, or one of Twitch's small pictures */
export type Part = { text: string } | { emote: string; name: string };
export interface Say { id: string; user: string; name: string; color: string; host: boolean; /** Twitch's own news: a raid, a gift */ note: boolean; /** the signs beside the name: «subscriber/0» */ signs: string[]; parts: Part[] }

/** the strongest swear words, not the harmless ones that only look alike: небо, себе, страхує. What stands before a word is found with it: a look back is something iPhones before iOS 16.4 cannot read */
const RUDE = /(^|[^\p{L}])((?:(?:на|по|о|ни|ні|не|до|а|від|от|за|роз|раз|при)?ху[йїєяюеёі]|\p{L}*пизд|\p{L}*п[іi]зд[аеіуюояиьє]|(?:за|на|ви|вы|по|про|від|от|до|у|об|роз|раз|пере|під|при|долбо|довбо|з['’]|в['’]|с[ъь])?(?:[їєеё]|й[оеє])б(?!анкс)(?:[аулноиыеёіщ]|ть|(?!\p{L}))|бля(?:[дт]|(?!\p{L}))|\p{L}*п[иі]д[ао]р(?!у)|н[иі]г+ер(?!і|и[яї])|nigg(?:er|a)|fagg?ot|\p{L}*p[iy]zd|(?:na|ni|po|o)?k?[hx]u[iy](?!\p{L})|blya(?:[td]|(?!\p{L}))|(?:za|na|vy|ot|do|po|pro|u|ob)?[yj]?eb(?:at|an(?!k)|al|uc)|pid[ao]r)\p{L}*)/giu;
const mask = (w: string): string => w[0] + '***';
/** The word without tricks: «бляяя» is stretched, «хyй» is written with a Latin «y». Two equal consonants are nothing special: піддашшя. */
const TWINS: Record<string, string> = { a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у' };
const plain = (w: string): string => (/\p{Script=Cyrillic}/u.test(w) ? w.replace(/[aceiopxy]/gi, (c) => TWINS[c.toLowerCase()]) : w).replace(/([аеєиіїоуюяыэёaeiouy])\1+|(\p{L})\2\2+/giu, '$1$2');
export const soft = (s: string): string => s.replace(RUDE, (_, before: string, w: string) => before + mask(w)).replace(/\p{L}+/gu, (w) => { const p = plain(w); return p === w || p.search(RUDE) < 0 ? w : mask(w); });
/** Addresses are shown short and lead nowhere: a chat full of strangers is no place to click. */
const words = (s: string): string => soft(s).replace(/https?:\/\/(?:www\.)?([^\s/]+)(\/\S*)?/gi, (_, host: string, path = '') => host + (path.length > 14 ? '/…' : path)).replace(/\p{M}{4,}/gu, '');
/** emotes: «25:0-4,12-16/1902:6-10», counted in whole characters */
export function cut(text: string, emotes: string): Part[] {
  const c = [...text], at: [number, number, string][] = [], out: Part[] = []; let i = 0;
  for (const e of emotes.split('/')) { const [id, where = ''] = e.split(':'); if (/^[\w-]{1,80}$/.test(id)) for (const r of where.split(',')) { const [a, b] = r.split('-').map(Number); if (a >= 0 && b >= a && b < c.length) at.push([a, b, id]); } }
  for (const [a, b, id] of at.sort((x, y) => x[0] - y[0])) { if (a < i) continue; if (a > i) out.push({ text: words(c.slice(i, a).join('')) }); out.push({ emote: id, name: c.slice(a, b + 1).join('') }); i = b + 1; }
  if (i < c.length) out.push({ text: words(c.slice(i).join('')) });
  return out;
}
const HUES = ['#ff7a59', '#5fc4ff', '#ffd166', '#8ee07a', '#c9a2ff', '#ff8fb8', '#61e2d2', '#ffb26b'];
/** One message for the page. Null: nothing to show, such as a command to a robot or the robot's answer. */
export function say(l: Line): Say | null {
  const user = l.tag('user-id'), id = l.tag('id'), name = l.tag('display-name') || l.tag('login'); if (!user || !id || !name) return null;
  const base = { id, user, name, color: /^#[\da-f]{6}$/i.test(l.tag('color')) ? l.tag('color') : HUES[+user.slice(-3) % HUES.length], host: /broadcaster/.test(l.tag('badges')), signs: [] as string[] };
  if (l.command === 'PRIVMSG') { const t = bareText(l.text).trim(); return !t || t[0] === '!' || /bot-badge/.test(l.tag('badges')) ? null : { ...base, note: false, signs: l.tag('badges').split(',').filter((b) => /^[\w-]+\/[\w-]+$/.test(b)).slice(0, 4), parts: cut(bareText(l.text), l.tag('emotes')) }; }
  if (l.command !== 'USERNOTICE') return null;
  const n = (k: string): number => +l.tag('msg-param-' + k) || 0, months = n('cumulative-months'), gifts = n('mass-gift-count'), people = n('viewerCount');
  const news = { sub: 'підтримує канал підпискою', resub: `підтримує канал уже ${months} ${plural(months, 'місяць', 'місяці', 'місяців')}`, submysterygift: `дарує глядачам ${gifts} ${plural(gifts, 'підписку', 'підписки', 'підписок')}`, raid: `приводить ${km(people)} ${plural(people, 'глядача', 'глядачів', 'глядачів')}` }[l.tag('msg-id')];
  return news ? { ...base, note: true, parts: [{ text: news }] } : l.tag('msg-id') === 'announcement' && l.text ? { ...base, note: true, parts: cut(l.text, l.tag('emotes')) } : null;
}
/** What the moderators took away: one message, all of one person, or everything. */
export const gone = (l: Line): { id?: string; user?: string } | null => (l.command === 'CLEARMSG' ? { id: l.tag('target-msg-id') } : l.command === 'CLEARCHAT' ? { user: l.tag('target-user-id') || undefined } : null);
