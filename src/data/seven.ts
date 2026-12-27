// What 7TV adds to the chat, straight from 7TV to this browser and only while the chat is open. Nothing of it is kept.
import { TWITCH_ID } from '../core/config.ts';
import { thrifty } from '../core/device.ts';
import { blank, learn, pics, type Coat, type Pic, type Pics, type Sign } from '../core/emotes.ts';

const FRESH = 30 * 60e3, seven = blank();
let everywhere: Pics = new Map(), own = '', next = 0, misses = 0, coming: Promise<boolean> | null = null;

const get = async (path: string): Promise<{ emotes?: unknown; emote_set?: { id?: string; emotes?: unknown } | null }> => { const r = await fetch('https://7tv.io/v3/' + path, { signal: AbortSignal.timeout(12e3) }); if (!r.ok) throw new Error('7TV ' + r.status); return r.json(); };
async function bring(): Promise<boolean> {
  if (Date.now() < next) return false;
  const [c, g] = await Promise.allSettled([get('users/twitch/' + TWITCH_ID), get('emote-sets/global')]);
  if (c.status === 'fulfilled') { own = c.value.emote_set?.id ?? ''; seven.sets.set(own, pics(c.value.emote_set?.emotes)); }
  if (g.status === 'fulfilled') everywhere = pics(g.value.emotes);
  misses = c.status === 'fulfilled' && g.status === 'fulfilled' ? 0 : misses + 1; next = Date.now() + (misses ? Math.min(FRESH, 12.5e3 * 2 ** misses) : FRESH); // away: asked again less and less often
  return c.status === 'fulfilled' || g.status === 'fulfilled';
}
/** Brings both sets when they are missing or old. Whoever asks while they are on their way waits for the same answer. True: something has come. */
const load = (): Promise<boolean> => (coming ??= bring().finally(() => { coming = null; }));

/** The picture a word stands for when this person writes it: from the set of the channel, from his own ones, or from the one for everybody. */
export function found(user: string, word: string): Pic | undefined {
  const p = seven.sets.get(own)?.get(word); if (p) return p;
  for (const id of seven.people.get(user)?.sets ?? []) { const q = seven.sets.get(id)?.get(word); if (q) return q; }
  return everywhere.get(word);
}
export const signOf = (user: string): Sign | undefined => seven.signs.get(seven.people.get(user)?.sign ?? '');
export const paintOf = (user: string): Coat | null => seven.paints.get(seven.people.get(user)?.paint ?? '') ?? null;

type Message = { op: number; d?: { type?: string; body?: unknown; heartbeat_interval?: number } };
/** Listens until the returned function is called. It tells who looks different now, null means everybody. */
export function hearSeven(changed: (who: string[] | null) => void): () => void {
  let ws: WebSocket | null = null, over = false, tries = 0, last = Date.now(), beat = 47e3, timer = 0;
  const fresh = async (): Promise<void> => { if ((await load()) && !over) changed(null); };
  const join = (): void => {
    if (over) return; const s = (ws = new WebSocket('wss://events.7tv.io/v3')), born = (last = Date.now());
    s.onmessage = (e) => {
      last = Date.now(); let m: Message; try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.op === 1) {
        beat = m.d?.heartbeat_interval || beat; const ask = (type: string, condition: Record<string, string>): void => s.send(JSON.stringify({ op: 35, d: { type, condition } }));
        for (const type of ['entitlement.*', 'cosmetic.*', 'emote_set.*']) ask(type, { platform: 'TWITCH', ctx: 'channel', id: TWITCH_ID }); if (own) ask('emote_set.update', { object_id: own });
      } else if (m.op === 0) { const who = learn(seven, m.d?.type ?? '', m.d?.body); if (who.length) changed(who); } else if (m.op === 4 || m.op === 7) s.close();
    };
    s.onclose = () => { if (over || ws !== s) return; if (Date.now() - born > 6e4) tries = 0; timer = window.setTimeout(join, Math.min(300e3, 2000 * 2 ** tries++) * (0.7 + Math.random() * 0.6)); };
  };
  void fresh().then(() => { if (!thrifty()) join(); }); // whoever saves data does without the signs and the own pictures of single people
  const watch = setInterval(() => { void fresh(); if (ws && Date.now() - last > beat * 2.5) { last = Date.now(); ws.close(); } }, 3e4);
  return () => { over = true; clearInterval(watch); clearTimeout(timer); ws?.close(); };
}
