// GET /api/track            the whole recording
// GET /api/track?after=SEC  only points newer than this second
import { json } from '../server/http.ts';
import { recent, seed } from '../server/recording.ts';

export async function GET(req: Request): Promise<Response> {
  const after = Math.floor(Number(new URL(req.url).searchParams.get('after')) || 0), more = await recent();
  const all = after >= seed[seed.length - 1][2] ? more : [...seed, ...more];
  return json(after > 0 ? all.filter((p) => p[2] > after) : all, 60, 600);
}
