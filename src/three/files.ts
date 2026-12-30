// The files of the 3D figure and of his rooms: which of them a state needs, and a way to ask for them early.
// Nothing here needs three.js: the downloads begin before the drawing library has come, beside everything more important.
import { lite } from '../core/device.ts';
import { around, type Cond, type Kind } from './cond.ts';

/** Yura is his head with the bones and the clips; winter, pack, hair (without the hat) and home are what he wears and carries. Phones get the light version of all of it. */
export type Model = 'yura' | 'winter' | 'pack' | 'hair' | 'home' | 'rest' | 'laptop' | 'fast' | 'car' | 'props' | 'penguin';
export const nameOf = (n: Model): string => (lite ? n + '-lite' : n);
export const urlOf = (file: string): string => `/models/${file}.glb?v=${__BUILD__}`;
/** here he lives for a while and has changed his clothes */
export const lives = (k: Kind): boolean => k === 'flat' || k === 'hotel';

/** What the small figure on the map needs. The rest (a backpack on the floor, a cold meal) comes when there is time. */
export function figureFiles(c: Cond): string[] {
  const k = around(c), l: Model[] = ['yura'];
  if (!k) l.push('winter', c.doing === 'car' ? 'car' : 'pack');
  else if (k === 'bedroom') return [...['yura', 'hair'].map((n) => nameOf(n as Model)), 'bed'];
  else if (k === 'wc') l.push('rest', 'pack');
  else { l.push('rest', lives(k) ? 'home' : 'winter', 'hair'); if (c.act === 'laptop') l.push('laptop'); if (k === 'burger') l.push('fast'); }
  return l.map(nameOf);
}

/** What the big scene needs besides: the room he is in, or the road. */
export function sceneFiles(c: Cond): string[] {
  const k = around(c), l = [nameOf('penguin')]; if (!k) { l.push(nameOf('props')); if (c.doing === 'car') l.push(nameOf('car')); } else { l.push('station'); if (k !== 'station') l.push(k); } return l;
}
/** Pictures of what the snow hides, in half the size for phones. */
export type Pic = 'spruce' | 'birch' | 'grass' | 'tufts';
export const picUrl = (n: Pic): string => `/img/scene/${n}${lite ? '-lite' : ''}.webp?v=${__BUILD__}`;
/** Which of them this weather uncovers. load: snow on the branches, 0..1; depth: snow on the ground, metres. */
export const bared = (load: number, depth: number): Pic[] => ['tufts', ...(load < 0.97 ? ['spruce', 'birch'] : []), ...(depth < 0.42 ? ['grass'] : [])] as Pic[];
const coming = new Map<string, Promise<ArrayBuffer | null>>();
/** Asks for files, by themselves with the lowest priority; they are unpacked when somebody needs them. */
export const ahead = (files: string[], priority = 'low'): Promise<unknown> => Promise.all(files.map((f) => {
  let p = coming.get(f); if (!p) coming.set(f, p = fetch(urlOf(f), { priority } as RequestInit).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)); return p;
}));
/** A file that was asked for early; null: ask in the usual way. */
export async function taken(f: string): Promise<ArrayBuffer | null> { const p = coming.get(f); if (!p) return null; const b = await p; coming.set(f, Promise.resolve(null)); return b; }
