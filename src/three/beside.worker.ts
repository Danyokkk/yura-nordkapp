// Works beside the page for the scene: grows the trees and draws where water, forest and roads are.
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { board } from '../data/relief.ts';
import { sheet } from './real/sheet.ts';
import { N, trees } from './trees.ts';

export type Ask = { id: number; kind: 'trees'; lite: boolean } | { id: number; kind: 'sheet'; raw: Uint8Array; metres: number; size: number };
const post = self.postMessage.bind(self) as (m: unknown, t?: Transferable[]) => void, boards = new Map<number, ReturnType<typeof board>>();

self.addEventListener('message', async (e: MessageEvent<Ask>) => {
  const q = e.data;
  try {
    if (q.kind === 'trees') { const t = await trees(board(N, N), q.lite, async () => {}); post({ id: q.id, ok: t }, [t.px.buffer, ...Object.values(t.near).flatMap((s) => [s.pos.buffer, s.nor.buffer, s.uv.buffer, s.ix.buffer])]); return; }
    const c = boards.get(q.size) ?? board(q.size, q.size); boards.set(q.size, c); sheet(c, new VectorTile(new PbfReader(q.raw)), q.metres, q.size); const px = c.getImageData(0, 0, q.size, q.size).data; post({ id: q.id, ok: px }, [px.buffer]);
  } catch (x) { post({ id: q.id, no: '' + x }); }
});
