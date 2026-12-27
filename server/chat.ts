// The chat of his stream, read for some seconds at a time and without an account. It only advises where he is.
// Kept are numbers: which places were named since he came here, and by how many different people. No names, no messages.
import { createHash, randomBytes } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { TWITCH } from '../src/core/config.ts';
import { bareText, line } from '../src/core/irc.ts';
import { dist } from '../src/core/route.ts';
import { hear, type Heard, type Word } from '../src/core/words.ts';

const SOCKET = 'wss://irc-ws.chat.twitch.tv:443', KEY = 'yura-chat', SPAN = 40e3, QUICK = 8 * 60e3;
/** At a new place it listens nearly all the time for 25 minutes, later once in five minutes, and once in ten when nobody has written twice in a row: the stream is off. */
const EAGER = 1500, CALM = 5 * 60e3, DRY = 10 * 60e3;

/** The numbers of people run from 0 to 4095 and come from the writer and a secret of this stop: many people share each of them, so they count and tell nobody apart. */
export interface Memory { lat: number; lon: number; salt: string; from: number; to: number; busy: number; secs: number; lines: number; said: Partial<Record<Word, number[]>>; last: [number, Word, number][]; /** who has written in the last minutes */ who: [number, number][]; /** how many turns in a row have brought nothing */ dry: number }
export interface Line { id: string; host: boolean; text: string }

/** one message as Twitch sends it: «@tags :nick!… PRIVMSG #channel :text» */
export function parse(raw: string): Line | null {
  const l = line(raw), id = l?.command === 'PRIVMSG' ? l.tag('user-id') : ''; return l && id ? { id, host: /broadcaster/.test(l.tag('badges')), text: bareText(l.text) } : null;
}
export const fresh = (lat: number, lon: number, now: number): Memory => ({ lat, lon, salt: randomBytes(9).toString('base64'), from: now, to: now, busy: 0, secs: 0, lines: 0, said: {}, last: [], who: [], dry: 0 });
/** the same place, also when he walks to the house next door */
export const stays = (m: Memory | null, lat: number, lon: number): m is Memory => !!m && dist(m.lat, m.lon, lat, lon) < 0.25;
export const due = (m: Memory | null, lat: number, lon: number, now = Date.now()): boolean => !stays(m, lat, lon) || (m.busy < now && (m.dry > 1 ? now - m.to > DRY : m.secs < EAGER || now - m.to > CALM));

/** Counts what was said. The same sentence from ten people is one person's joke that the others copied. */
export function add(m: Memory, lines: Line[], now: number, secs: number): Memory {
  const said = { ...m.said }, last = m.last.filter(([t]) => now - t < QUICK), who = new Map(m.who.filter(([t]) => now - t < QUICK).map(([t, n]) => [n, t])), had = new Set<string>();
  for (const l of lines) {
    const id = createHash('sha256').update(m.salt + l.id).digest().readUInt16BE(0) & 4095, text = l.text.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim(); who.set(id, now); if (had.has(text)) continue; had.add(text);
    for (const w of hear(l.text)) for (const n of l.host ? [id, (id + 1) & 4095, (id + 2) & 4095] : [id]) { // he himself knows best: he counts for three
      const s = said[w] ?? []; if (!s.includes(n)) said[w] = [...s, n].slice(-40);
      if (!last.some(([, x, y]) => x === w && y === n)) last.push([now, w, n]);
    }
  }
  return { ...m, said, last, who: [...who].map(([n, t]) => [t, n]), lines: m.lines + lines.length, secs: m.secs + Math.round(secs), to: now, busy: 0, dry: lines.length ? 0 : m.dry + 1 };
}
export function heardOf(m: Memory | null, lat: number, lon: number, now = Date.now()): Heard | null {
  if (!stays(m, lat, lon) || !m.lines) return null;
  const quick: Heard['quick'] = {}; for (const [t, w] of m.last) if (now - t < QUICK) quick[w] = (quick[w] ?? 0) + 1;
  return { from: m.from, to: m.to, lines: m.lines, people: m.who.filter(([t]) => now - t < QUICK).length, words: Object.fromEntries(Object.entries(m.said).map(([w, n]) => [w, n.length])), quick };
}

/** Listens for a while; whatever has come by then is the answer. */
export function listen(ms: number): Promise<Line[]> {
  return new Promise((done) => {
    const out: Line[] = [], ws = new WebSocket(SOCKET), end = (): void => { clearTimeout(t); try { ws.close(); } catch { /* it was not open yet */ } done(out); }, t = setTimeout(end, ms);
    ws.onopen = () => { for (const s of ['CAP REQ :twitch.tv/tags', 'NICK justinfan' + (10000 + Math.floor(Math.random() * 80000)), 'JOIN #' + TWITCH]) ws.send(s); };
    ws.onmessage = (e) => { for (const l of String(e.data).split('\r\n')) { if (l.startsWith('PING')) ws.send('PONG' + l.slice(4)); else { const p = parse(l); if (p && out.length < 5000) out.push(p); } } };
    ws.onerror = ws.onclose = end;
  });
}
let mine: Memory | null = null; // the storage may forget, this process still remembers
export async function memory(): Promise<Memory | null> { const m = (await getCache().get(KEY).catch(() => null)) as Memory | null; return m && (!mine || m.to >= mine.to) ? m : mine; }
const keep = async (m: Memory): Promise<void> => { mine = m; await getCache().set(KEY, m, { ttl: 12 * 3600, name: 'words of the chat' }).catch(() => {}); };
/** One turn of listening, unless somebody else is at it. Never throws. */
export async function hearMore(lat: number, lon: number): Promise<void> {
  try {
    const t = Date.now(), m = await memory(); if (!due(m, lat, lon, t)) return;
    const mem = stays(m, lat, lon) ? m : fresh(lat, lon, t); await keep({ ...mem, busy: t + SPAN + 8e3 });
    const lines = await listen(SPAN), now = Date.now(), newer = await memory(); if (newer && newer.from > t && !stays(newer, lat, lon)) return; // he has moved on in the meantime
    await keep(add(mem, lines, now, (now - t) / 1e3));
  } catch (e) { console.warn('chat', e); }
}
