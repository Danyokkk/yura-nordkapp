// GET /api/now: where he is, what is around him and what the chat says about it. The page asks for this first, before its own scripts have come.
import { getCache, waitUntil } from '@vercel/functions';
import { due, hearMore, heardOf, memory } from '../server/chat.ts';
import { json } from '../server/http.ts';
import { answer, placeOf, spotsHere, stands, tileUrl, type Store } from '../server/now.ts';
import { phone, recent, seed } from '../server/recording.ts';
import { inFlat } from '../server/stay.ts';
import { journey } from '../src/core/track.ts';

const KEY = 'yura-places-2', store: Store = {
  async get() { return (await getCache().get(KEY)) as Awaited<ReturnType<Store['get']>>; },
  async set(k) { await getCache().set(KEY, k, { ttl: 86400, name: 'places around him' }); },
};
const before = journey(seed).at;
export async function GET(): Promise<Response> {
  const mem = await memory();
  const d = await answer({
    phone, async last() { const t = await recent(); return t[t.length - 1] ?? seed[seed.length - 1]; }, tiles: tileUrl,
    place: placeOf, spots: (tiles, lat, lon) => spotsHere(store, tiles, lat, lon), async heard(lat, lon) { return heardOf(mem, lat, lon); }, async goal() { return before ?? journey(await recent()).at; },
    async flat(lat, lon) { return inFlat([...seed, ...(await recent())], lat, lon, Date.now()); },
  });
  const ask = !d.hidden && stands(d, d.since, Date.now()) && due(mem, d.lat, d.lon);
  if (ask) waitUntil(hearMore(d.lat, d.lon)); // the answer does not wait; the next one has it
  return d.silent ? json(d, 5, 5) : json(d, ask ? 45 : 60, 600); // one silent moment of the tracker must not stay for minutes
}
