// GET /api/road: the planned road of the whole journey, by the cities he has passed and the place where he is, to Nordkapp.
// A page could ask OSRM for it itself, and does so when he has left this road. Here it is three times smaller, and the CDN has it ready.
import { OSRM } from '../src/core/config.ts';
import { pack } from '../src/core/pack.ts';
import { R, nextIdx, step, type State } from '../src/core/route.ts';
import { fail, json } from '../server/http.ts';
import { phone, recent, seed } from '../server/recording.ts';

export async function GET(): Promise<Response> {
  const more = await recent(), p = await phone().catch(() => null), l = more[more.length - 1] ?? seed[seed.length - 1], pos: [number, number] = p ? [p.lat, p.lon] : [l[0], l[1]];
  const st: State = { done: 0, follow: true }; step(st, pos[0], pos[1], Date.now()); const n = nextIdx(st.done), via = R.map((r) => r.via); // the same question as RoadPlanner asks
  try {
    const path = (n < R.length ? [...via.slice(0, n), pos, ...via.slice(n)] : via).map(([lat, lon]) => lon.toFixed(5) + ',' + lat.toFixed(5)).join(';');
    const r = await fetch(`${OSRM}${path}?overview=full&geometries=polyline`, { signal: AbortSignal.timeout(20e3), headers: { 'user-agent': 'route-cache/1.0' } }), d = (await r.json()) as { code?: string; routes?: { geometry: string }[] };
    if (d.code === 'Ok' && d.routes?.[0]) return json(pack(d.routes[0].geometry, n, pos), 300, 86400);
  } catch { /* the page asks OSRM itself */ }
  return fail(502, 'no route now');
}
