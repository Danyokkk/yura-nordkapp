// GET /api/route?p=lon,lat;lon,lat: a road from OSRM for pages that cannot reach it themselves. The CDN keeps it for a day.
import { fail, json } from '../server/http.ts';
import { valid } from '../server/places.ts';
import { OSRM } from '../src/core/config.ts';

export async function GET(req: Request): Promise<Response> {
  const p = new URL(req.url).searchParams.get('p') ?? '';
  if (!valid(p)) return fail(400, 'bad points');
  try {
    const r = await fetch(`${OSRM}${p}?overview=full&geometries=polyline`, { signal: AbortSignal.timeout(20e3), headers: { 'user-agent': 'route-cache/1.0' } }), d = (await r.json()) as { code?: string; routes?: { geometry: string }[] };
    if (d.code === 'Ok' && d.routes?.[0]) return json({ code: 'Ok', routes: [{ geometry: d.routes[0].geometry }] }, 86400, 86400);
  } catch { /* the page tries again a little later */ }
  return fail(502, 'no route now');
}
