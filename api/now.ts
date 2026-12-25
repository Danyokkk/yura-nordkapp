// GET /api/now: where he is, what is around him and what his stream shows. The page asks for this first, before its own scripts have come.
import { waitUntil } from '@vercel/functions';
import { json } from '../server/http.ts';
import { canLook, lookNow, looks } from '../server/look.ts';
import { answer, aroundAt, tileUrl } from '../server/now.ts';
import { phone, recent, seed } from '../server/recording.ts';

export async function GET(): Promise<Response> {
  const seen = await looks();
  const data = await answer({ phone, async last() { const t = await recent(); return t[t.length - 1] ?? seed[seed.length - 1]; }, tiles: tileUrl, around: aroundAt, looks: seen.looks, eyes: canLook() });
  const look = seen.due && !data.hidden;
  if (look) waitUntil(lookNow()); // the answer does not wait; the next one has it
  return json(data, look ? 20 : 60, 600);
}
