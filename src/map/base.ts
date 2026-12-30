// Which map the visitor has chosen. The page has to know it before the map is there: the light one is bright at night too.
/** easy: the light one. Few lines, no pictures of the land, no hills and houses: quick on every phone and easy to read. */
export type Base = 'winter' | 'easy' | 'sat' | 'osm';
const KEY = 'yuraBase', ALL: readonly string[] = ['winter', 'easy', 'sat', 'osm'];
export function keptBase(): Base { try { const b = localStorage.getItem(KEY) ?? ''; return ALL.includes(b) ? (b as Base) : 'winter'; } catch { return 'winter'; } }
export function keepBase(b: Base): void { try { localStorage.setItem(KEY, b); } catch { /* private mode */ } }
