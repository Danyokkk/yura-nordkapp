// When something is asked for once more. On the road the line of a phone breaks off all the time, and what was on its way just then would stay away until somebody reloads the page.
// No hurry: a server that is down is not to be flooded, and on a slow line an answer may take long.

/** seconds from one try to the next; after the last one it is over, until the device is on the line again */
const PAUSE = [1.5, 3, 6, 12, 25, 40, 60, 60];
/** no answer for so many seconds, and nothing else from the same place either: the line is dead, not slow */
const DEAD = 15;

/** What was tried for one thing. at: since when it stands like this, in milliseconds */
export interface Try { n: number; at: number; state: 'loading' | 'errored' | '' }
export const fresh = (): Try => ({ n: 0, at: 0, state: '' });
/** Time to ask for it again? If so, that counts as a try. last: when something else from the same place came through, back: when the device was on the line again, slow: is the line a slow one? */
export function due(s: Try, state: 'loading' | 'errored', now: number, last = -Infinity, back = -Infinity, slow = (): boolean => false): boolean {
  if (s.state !== state) { s.state = state; s.at = now; }
  const line = back > s.at; // it broke off before the line was back
  if (state === 'errored') { if (line) s.n = 0; else if (s.n >= PAUSE.length || now - s.at < PAUSE[s.n] * 1000) return false; }
  else { const wait = now - Math.max(s.at, last, back), dead = (line ? 5 : last > s.at ? DEAD : DEAD * 2 ** Math.min(s.n, 3)) * 1000; if (wait < dead || (!line && wait < 2 * dead && slow())) return false; }
  s.n++; s.at = now; s.state = 'loading'; return true;
}
