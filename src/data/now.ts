// The first answer of our server: where he is, what stands around him and what his stream shows, in one small file that is the same for everybody.
import type { Look, Spot } from '../core/doing.ts';
import type { Place } from './names.ts';

export interface Now {
  lat: number; lon: number;
  /** when his phone reported this point, unix ms */
  at: number;
  kmh: number | null; heading: number | null; alt: number | null; car: boolean;
  /** he hides his location: the point is the last recorded one */
  hidden: boolean;
  /** since when he has been within 100 m of it, unix ms */
  since: number;
  place: Place | null; land: string | null; spot: Spot | null; look: Look | null;
  /** somebody looks at his stream: the page then says so in its sources */
  eyes: boolean;
  /** address of the vector tiles, so that the map can start without asking for it */
  tiles: string | null;
}
const good = (n: Partial<Now> | null): n is Now => typeof n?.lat === 'number' && typeof n.lon === 'number' && typeof n.at === 'number';
export async function fetchNow(): Promise<Now | null> {
  try { const r = await fetch('/api/now'), n = r.ok && /json/.test(r.headers.get('content-type') ?? '') ? await r.json() : null; return good(n) ? n : null; } catch { return null; }
}
/** The head of the page has asked before this script came. */
export const firstNow = (): Promise<Now | null> => (window.first ? window.first.then((n) => (good(n as Now | null) ? (n as Now) : null)) : fetchNow());
