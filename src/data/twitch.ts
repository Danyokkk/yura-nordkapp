import { TWITCH, UPTIME, VIEWERS } from '../core/config.ts';
import { uptimeMs } from '../core/format.ts';

/** since: when the stream started, 0 offline, null not known yet; exact: that is its start, not just when we saw it */
export interface Stream { since: number | null; exact: boolean; viewers: number | null }
export const stream: Stream = { since: null, exact: false, viewers: null };

export const channelUrl = `https://www.twitch.tv/${TWITCH}`;
/** Twitch refreshes the live preview about every five minutes. */
export const thumbUrl = (w: number, h: number): string =>
  `https://static-cdn.jtvnw.net/previews-ttv/live_user_${TWITCH}-${w}x${h}.jpg?t=${Math.floor(Date.now() / 3e5)}`;

/** the one in the box: small on a phone, where the box is small */
export const thumb = (): string => (matchMedia('(min-width: 900px) and (min-height: 481px)').matches ? thumbUrl(640, 360) : thumbUrl(440, 248));

/** ms: a request may take LONG, the picture is asked when the first service has said nothing after LATE, an exact answer counts for KEEPS */
const LONG = 9e3, LATE = 1200, KEEPS = 6e5;
const text = (url: string): Promise<string> => fetch(url, { signal: AbortSignal.timeout(LONG) }).then((r) => (r.ok ? r.text() : Promise.reject(r.status)));
/** when the services gave their last good answer: is it on, how many people watch */
let sure = 0, counted = 0;
/** number of the last question, of the newest one whose answer counts, of the newest picture, and what that has said since the last exact answer. When a service hangs, questions overlap: an old answer never goes before a newer one. */
let asked = 0, heard = 0, seen = 0, shown: boolean | null = null;
/** The service that knows when it began. False: it tells nothing, and that happens often. */
async function begun(my: number): Promise<boolean> {
  const t = await text(UPTIME).catch(() => ''), ms = uptimeMs(t), since = Date.now() - ms; if ((!ms && !/offline/i.test(t)) || my < heard) return false; // any other answer is an error of the service and changes nothing
  if (!ms) stream.since = 0; else if (!stream.since || !stream.exact || Math.abs(since - stream.since) > 1e4) stream.since = since; // the same stream: do not move its start because of network delay
  stream.exact = !!ms; sure = Date.now(); heard = my; shown = null; return true;
}
/** Twitch has a picture only of a stream that runs, otherwise it sends us on to a stand-in. It is the one in the box, so it costs nothing more. It comes some minutes after the start and stays for some after the end, so the exact word goes first as long as it is fresh. Only when the stand-in has just given way to a picture, a new stream has begun. */
async function pictured(my: number): Promise<void> {
  const on = await fetch(thumb(), { signal: AbortSignal.timeout(LONG) }).then((r) => (r.ok ? !r.redirected : null), () => null); if (on == null || my < heard || my < seen) return;
  const was = shown; shown = on; seen = my; if (Date.now() - sure < KEEPS && !(on && was === false)) return;
  heard = my; if (!on) stream.since = 0; else if (!stream.since) { stream.since = Date.now(); stream.exact = false; }
}
/** Is the stream on, and how many people watch? told: after every answer, for one of them may come late or never. */
export function pollStream(told: () => void): void {
  const my = ++asked, up = begun(my);
  void Promise.race([up, new Promise<boolean>((f) => setTimeout(f, LATE, false))]).then(async (soon) => { if (!soon) await pictured(my); told(); if (!soon && (await up)) told(); });
  void text(VIEWERS).catch(() => '').then((t) => { if (/^\d+$/.test(t.trim())) { stream.viewers = +t; counted = Date.now(); } else if (Date.now() - counted > KEEPS) stream.viewers = null; else return; told(); });
}
