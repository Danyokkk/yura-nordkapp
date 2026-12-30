// GET /api/record: Vercel's timer calls this every 15 minutes (vercel.json), so the way is saved also while nobody has the page open.
import { waitUntil } from '@vercel/functions';
import { hearMore } from '../server/chat.ts';
import { stands } from '../server/now.ts';
import { phone, recent } from '../server/recording.ts';
import { watch } from '../server/watch.ts';

export async function GET(): Promise<Response> {
  const t = await recent(), p = await phone().catch(() => null), l = t[t.length - 1];
  if (p && l && stands(p, l[2] * 1e3, Date.now())) { waitUntil(hearMore(p.lat, p.lon)); waitUntil(watch(p.lat, p.lon)); } // while he stands: what does the chat call this place, and does he sleep?
  return Response.json({ points: t.length }, { headers: { 'cache-control': 'no-store' } });
}
