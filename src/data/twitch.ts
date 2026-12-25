import { TWITCH, UPTIME, VIEWERS } from '../core/config.ts';
import { uptimeMs } from '../core/format.ts';

/** since: when the stream started, 0 offline, null not known yet */
export interface Stream { since: number | null; viewers: number | null }
export const stream: Stream = { since: null, viewers: null };

export const channelUrl = `https://www.twitch.tv/${TWITCH}`;
/** Twitch refreshes the live preview about every five minutes. */
export const thumbUrl = (w: number, h: number): string =>
  `https://static-cdn.jtvnw.net/previews-ttv/live_user_${TWITCH}-${w}x${h}.jpg?t=${Math.floor(Date.now() / 3e5)}`;

/** the one in the box: small on a phone, where the box is small */
export const thumb = (): string => (matchMedia('(min-width: 900px)').matches ? thumbUrl(640, 360) : thumbUrl(440, 248));

export async function pollStream(): Promise<Stream> {
  const [up, vw] = await Promise.allSettled([
    fetch(UPTIME).then((r) => (r.ok ? r.text() : Promise.reject(r.status))),
    fetch(VIEWERS).then((r) => (r.ok ? r.text() : '')),
  ]);
  if (up.status === 'fulfilled') {
    const ms = uptimeMs(up.value), since = Date.now() - ms;
    // the same stream: do not move its start because of network delay
    if (ms) { if (!stream.since || Math.abs(since - stream.since) > 1e4) stream.since = since; }
    else if (/offline/i.test(up.value)) stream.since = 0; // any other answer is a service error and changes nothing
  }
  if (vw.status === 'fulfilled') stream.viewers = /^\d+$/.test(vw.value.trim()) ? +vw.value : null;
  return stream;
}
