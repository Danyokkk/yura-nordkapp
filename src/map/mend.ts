// The map library asks for every piece of the map once. What breaks off on its way stays empty until somebody moves the map or reloads the page. Here it is asked for again.
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { due, fresh, type Try } from '../core/again.ts';
import { crawls } from '../core/device.ts';

interface Piece { state: string; aborted?: boolean; tileID: { key: string }; actor?: unknown; abortController?: AbortController }
interface Keeper { _source: { type: string; tiles?: string[]; url?: string; setUrl(u: string): void; loaded(): boolean }; _inViewTiles: { getAllTiles(): Piece[] }; _loadTile(t: Piece, key: string, state: string, had: boolean): Promise<void> }
/** what an event of the library says beside its public type */
interface Said { sourceId?: string; tile?: Piece }

/** asleep: the map rests, as it does under the scene */
export function mend(m: MlMap, asleep: () => boolean): void {
  const tried = new WeakMap<object, Try>(), broke = new WeakSet<object>() /* pieces that failed; one that simply does not exist fails without a word */, came: Record<string, number> = {}, files = new Set<string>(); let back = -Infinity;
  const of = (o: object): Try => { let t = tried.get(o); if (!t) tried.set(o, (t = fresh())); return t; };
  const look = (): void => {
    if (document.hidden || asleep()) return; const now = performance.now(); let left = 12; // so many at once at most
    for (const id of files) { const s = m.getSource<GeoJSONSource>(id), from = (s?.serialize() as { data?: unknown } | undefined)?.data; if (!s || typeof from !== 'string') files.delete(id); else if (due(of(s), 'errored', now, -Infinity, back)) { files.delete(id); s.setData(from); } }
    for (const [id, k] of Object.entries((m.style as unknown as { tileManagers?: Record<string, Keeper> } | undefined)?.tileManagers ?? {})) {
      const s = k._source; if (!/^(vector|raster)/.test(s.type)) continue;
      if (!s.tiles) { if (s.url && due(of(s), s.loaded() ? 'errored' : 'loading', now, -Infinity, back, crawls)) s.setUrl(s.url); continue; } // nobody has said yet where its pieces are
      for (const t of k._inViewTiles.getAllTiles()) {
        // broken off, and then its layers have changed: the library calls it «loading» again, but nobody asks for it any more
        const lost = (t.state === 'errored' && broke.has(t)) || (t.state === 'loading' && s.type === 'vector' && !!t.actor && !t.abortController);
        if (!left) return; if ((!lost && t.state !== 'loading') || !due(of(t), lost ? 'errored' : 'loading', now, came[id], back, crawls)) continue; left--;
        // the old question ends first, then comes the new one. As long as the piece is «loading», the coarser piece below it stays in sight
        t.abortController?.abort(); setTimeout(() => { if (t.aborted) return; broke.delete(t); t.actor = undefined; t.state = 'loading'; void k._loadTile(t, t.tileID.key, 'loading', false); }, 20);
      }
    }
  };
  m.on('sourcedata', (e) => { const { sourceId: id, tile } = e as unknown as Said; if (id && tile?.state === 'loaded') came[id] = performance.now(); });
  m.on('error', (e) => { const { sourceId: id, tile } = e as unknown as Said; if (tile) broke.add(tile); else if (id && m.getSource(id)?.type === 'geojson') files.add(id); });
  addEventListener('online', () => { back = performance.now(); look(); }); setInterval(look, 1500);
}
