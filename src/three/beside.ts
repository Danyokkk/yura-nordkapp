// Talks to the workers that draw for the scene: one grows the trees, that takes a second, the other draws the ground meanwhile. Where there are none, the page does it itself, in portions.
import { board, trusted } from '../data/relief.ts';
import type { Ask } from './beside.worker.ts';
import { lite } from './gl.ts';
import { task } from './prepare.ts';
import { N, trees, type Trees } from './trees.ts';

const open = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>();
const workers = new Map<string, Worker>(), nameOf = (k: Ask['kind']): string => ((navigator.hardwareConcurrency || 4) < 3 ? 'one' : k); // two processors: one of them is the page's
let last = 0, able = typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';
/** It is there before the first piece of work comes. */
export function wake(kind: Ask['kind']): void { if (able) try { at(kind); } catch (e) { console.warn(e); able = false; } }
function at(kind: Ask['kind']): Worker { const k = nameOf(kind); let w = workers.get(k); if (!w) workers.set(k, (w = start())); return w; }
function ask<T>(q: { [K in Ask['kind']]: Omit<Extract<Ask, { kind: K }>, 'id'> }[Ask['kind']]): Promise<T> {
  const w = at(q.kind), id = ++last;
  return new Promise<T>((ok, no) => { open.set(id, { ok: ok as (v: never) => void, no }); w.postMessage({ ...q, id }); });
}
function start(): Worker {
  const w = new Worker(new URL('./beside.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<{ id: number; ok?: never; no?: string }>) => { const { id, ok, no } = e.data, q = open.get(id); if (!q) return; open.delete(id); if (no != null) q.no(Error(no)); else q.ok(ok as never); };
  w.onerror = () => { able = false; for (const q of open.values()) q.no(Error('worker')); open.clear(); };
  return w;
}
/** The trees of the north: their pictures and models. */
export async function askTrees(): Promise<Trees> {
  if (able && trusted()) try { const t = await ask<Trees>({ kind: 'trees', lite }), k = nameOf('trees'); if (k !== 'one') { workers.get(k)?.terminate(); workers.delete(k); } return t; } catch (e) { console.warn(e); able = false; } // they grow only once
  return trees(board(N, N), lite, task);
}
/** Water, forest and roads of a map tile as a picture; raw: the file of the tile. Null: it could not be done here. */
export async function askSheet(raw: Uint8Array, metres: number, size: number): Promise<Uint8ClampedArray | null> {
  if (able) try { return await ask<Uint8ClampedArray>({ kind: 'sheet', raw, metres, size }); } catch (e) { console.warn(e); able = false; }
  return null;
}
