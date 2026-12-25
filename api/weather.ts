// GET /api/weather: temperatures along the way, one request to Open-Meteo per 15 minutes for all viewers.
import { fail, json } from '../server/http.ts';
import { POINTS } from '../server/places.ts';
import { WEATHER } from '../src/core/config.ts';

export async function GET(): Promise<Response> {
  const url = `${WEATHER}?current=temperature_2m&latitude=${POINTS.map((p) => p[0])}&longitude=${POINTS.map((p) => p[1])}`;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(9000) }), d = (await r.json()) as { current?: { temperature_2m?: number } }[];
      const points = d.flatMap((x, k) => (typeof x?.current?.temperature_2m === 'number' ? [[...POINTS[k], x.current.temperature_2m]] : []));
      if (points.length) return json({ at: Date.now(), points }, 900, 3600);
    } catch { /* one more try, then the CDN keeps the previous answer */ }
  }
  return fail(502, 'no weather now');
}
