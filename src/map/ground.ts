// Talks to the worker that builds what lies close to the ground: houses, lamps and trees of a tile, and pictures of the land under snow.
import { addProtocol } from 'maplibre-gl';
import { lite } from '../core/device.ts';
import type { AskSnow, AskTown, Town } from './ground.worker.ts';

type Ask = Omit<AskTown, 'id'> | Omit<AskSnow, 'id'>;
const open = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>();
let worker: Worker | null = null, last = 0;
/** pictures can be painted beside the page here */
export const canPaint = typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined' && 'transferToImageBitmap' in OffscreenCanvas.prototype;

function ask<T>(q: Ask, signal?: AbortSignal): Promise<T> {
  worker ??= start(); const id = ++last;
  return new Promise<T>((ok, no) => {
    if (signal?.aborted) { no(new DOMException('', 'AbortError')); return; }
    open.set(id, { ok: ok as (v: never) => void, no }); worker!.postMessage({ ...q, id });
    signal?.addEventListener('abort', () => { if (!open.delete(id)) return; worker?.postMessage({ id, kind: 'stop' }); no(new DOMException('', 'AbortError')); }, { once: true });
  });
}
function start(): Worker {
  const w = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module', name: lite ? 'lite' : 'full' });
  w.onmessage = (e: MessageEvent<{ id: number; ok?: never; no?: string }>) => { const { id, ok, no } = e.data, q = open.get(id); if (!q) { (ok as unknown as ImageBitmap | undefined)?.close?.(); return; } open.delete(id); if (no != null) q.no(Error(no)); else q.ok(ok as never); };
  w.onerror = () => { for (const q of open.values()) q.no(Error('worker')); open.clear(); };
  return w;
}
export const askTown = (tiles: string, x: number, y: number, trees: number, signal: AbortSignal): Promise<Town> => ask<Town>({ kind: 'town', tiles, x, y, trees }, signal);

/** The address of a picture under snow, for the map library: snow://z/x/y */
export const SNOW = 'snow://{z}/{x}/{y}';
if (canPaint) addProtocol('snow', async (p, ctl) => { const [z, x, y] = p.url.slice(7).split('/').map(Number); return { data: await ask<ImageBitmap>({ kind: 'snow', z, x, y }, ctl.signal), cacheControl: 'max-age=86400' }; });
