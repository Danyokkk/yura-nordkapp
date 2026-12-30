// The first answer of our server: where he is, what stands around him and what the chat says about it, in one small file that is the same for everybody.
import type { Doze } from '../core/doing.ts';
import type { Spot } from '../core/where.ts';
import type { Heard } from '../core/words.ts';
import type { Place } from './names.ts';

export interface Now {
  lat: number; lon: number;
  /** when his phone reported this point, unix ms */
  at: number;
  kmh: number | null; heading: number | null; alt: number | null; car: boolean;
  /** his phone lies still */
  still?: boolean;
  /** he hides his location: the point is the last recorded one */
  hidden: boolean;
  /** the tracker has not answered: hidden is only the careful guess, ask again soon */
  silent?: boolean;
  /** since when he has been within 100 m of it, unix ms */
  since: number;
  place: Place | null; land: string | null;
  /** when he reached the globe of Nordkapp, unix ms; null before that */
  goal?: number | null;
  /** every place around him where he may be, nearest first; empty while he drives or hides where he is */
  spots: Spot[];
  /** which places people in the chat of his stream have named since he came here */
  heard: Heard | null;
  /** he lies still in a hotel or a flat, as the picture of his stream shows it */
  sleep?: Doze | null;
  /** address of the vector tiles, so that the map can start without asking for it */
  tiles: string | null;
}
const good = (n: Partial<Now> | null): n is Now => typeof n?.lat === 'number' && typeof n.lon === 'number' && typeof n.at === 'number';
export async function fetchNow(): Promise<Now | null> {
  try { const r = await fetch('/api/now', { signal: AbortSignal.timeout(25e3) }), n = r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json() : null; return good(n) ? n : null; } catch { return null; }
}
/** The head of the page has asked before this script came. */
export const firstNow = (): Promise<Now | null> => (window.first ? window.first.then((n) => (good(n as Now | null) ? (n as Now) : null)) : fetchNow());
