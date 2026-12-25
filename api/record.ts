// GET /api/record: Vercel's timer calls this every 15 minutes (vercel.json), so the way is saved also while nobody has the page open.
import { recent } from '../server/recording.ts';

export async function GET(): Promise<Response> {
  return Response.json({ points: (await recent()).length }, { headers: { 'cache-control': 'no-store' } });
}
