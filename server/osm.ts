// What stands around him, from OpenStreetMap itself. It knows more than the tiles of the map: when a place is open, whether a filling station has a shop.
// Asked only while he stands, once for each place, and remembered. When it does not answer, the tiles do.
import { called, unmanned, type Kind, type Spot } from '../src/core/where.ts';

const URL = 'https://overpass-api.de/api/interpreter', R = 350, BLOCK = 90;
/** houses where people live */
const HOMES = 'apartments|residential|house|detached|semidetached_house|terrace|dormitory|bungalow|cabin';
interface Pt { lat: number; lon: number }
export interface El { type: string; lat?: number; lon?: number; geometry?: (Pt | null)[]; members?: { role: string; geometry?: (Pt | null)[] }[]; tags?: Record<string, string> }

export const query = (lat: number, lon: number): string => {
  const at = `(around:${R},${lat.toFixed(5)},${lon.toFixed(5)})`, any = (k: string, v?: string) => `nwr${at}[${k}${v ? `~"^(${v})$"` : ''}];`;
  return `[out:json][timeout:12];(${any('amenity', 'fuel|fast_food|cafe|restaurant|food_court|bar|pub|ice_cream|toilets|shower|bus_station|ferry_terminal|library|cinema|theatre|townhall|place_of_worship')}${any('shop', 'supermarket|convenience|mall|department_store|kiosk|general|outdoor|bakery|yes')}${any('tourism', 'hotel|hostel|motel|guest_house|museum|attraction|viewpoint|gallery|zoo|theme_park')}${any('railway', 'station|halt')}${any('public_transport', 'station')}${any('highway', 'services|rest_area|bus_stop')}${any('historic', 'castle|monument|fort|ruins')}${any('barrier', 'border_control')}${any('aeroway', 'terminal')}nwr(around:${BLOCK},${lat.toFixed(5)},${lon.toFixed(5)})[building~"^(${HOMES})$"];);out tags geom 360;`;
};

const LIVES = RegExp(`^(${HOMES})$`);
function kindOf(t: Record<string, string>): Kind | null {
  const a = t.amenity, name = t.name ?? t.brand;
  if (a === 'fuel') return 'fuel';
  if (/^(hotel|hostel|motel|guest_house)$/.test(t.tourism ?? '')) return 'hotel';
  if (a === 'fast_food') return 'burger';
  if (/^(cafe|restaurant|food_court|bar|pub|ice_cream)$/.test(a ?? '') || t.shop === 'bakery') return 'cafe';
  if (/^(station|halt)$/.test(t.railway ?? '') || a === 'bus_station' || a === 'ferry_terminal' || t.aeroway === 'terminal' || t.public_transport === 'station') return 'station';
  if (t.barrier === 'border_control') return 'border';
  if (a === 'toilets' || a === 'shower') return 'wc';
  if (t.shop) return name && /^(supermarket|convenience|mall|department_store|kiosk|general|outdoor)$/.test(t.shop) ? 'shop' : null;
  if (t.highway === 'bus_stop') return name ? 'stop' : null;
  const sight = /^(museum|attraction|viewpoint|gallery|zoo|theme_park)$/.test(t.tourism ?? '') || /^(castle|monument|fort|ruins)$/.test(t.historic ?? '') || /^(library|cinema|theatre|townhall|place_of_worship)$/.test(a ?? '') || /^(services|rest_area)$/.test(t.highway ?? '');
  if (sight) return name && t.access !== 'private' ? 'sight' : null; // one without a name tells nobody anything; hospitals and the like are nobody's business
  return LIVES.test(t.building ?? '') ? 'flat' : null;
}
/** metres from his point to a place, 0 when he is inside its walls; and the middle of it */
function reach(e: El, lat: number, lon: number): { m: number; at: [number, number] } | null {
  const k = Math.cos((lat * Math.PI) / 180), P = (q: Pt): [number, number] => [(q.lon - lon) * 111320 * k, (q.lat - lat) * 111320];
  if (e.lat != null && e.lon != null) return { m: Math.hypot(...P(e as Pt)), at: [e.lat, e.lon] };
  const rings = (e.geometry ? [e.geometry] : (e.members ?? []).filter((x) => x.role !== 'inner' && x.geometry).map((x) => x.geometry!)); let best = Infinity, inside = false, la = 0, lo = 0, n = 0;
  for (const g of rings) for (let i = 0; i < g.length; i++) {
    const b = g[i]; if (!b) continue; la += b.lat; lo += b.lon; n++; const a = g[i - 1]; if (!a) continue;
    const [ax, ay] = P(a), [bx, by] = P(b), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t)); if (ay > 0 !== by > 0 && 0 < ((bx - ax) * -ay) / (by - ay) + ax) inside = !inside;
  }
  return n ? { m: inside ? 0 : best, at: [la / n, lo / n] } : null;
}
const same = (a: string | null, b: string | null): boolean => { const f = (s: string | null) => (s ?? '').toLowerCase().replace(/[^\p{L}\d]/gu, ''), x = f(a), y = f(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
const apart = (a: Spot, b: Spot): number => { const k = Math.cos((a.at![0] * Math.PI) / 180); return Math.hypot((a.at![1] - b.at![1]) * 111320 * k, (a.at![0] - b.at![0]) * 111320); };

export function spotsOf(all: El[], lat: number, lon: number): Spot[] {
  let list: (Spot & { own?: boolean })[] = [];
  for (const e of all) {
    const t = e.tags ?? {}, kind = kindOf(t), r = kind && reach(e, lat, lon); if (!kind || !r || r.m > (kind === 'flat' ? BLOCK : R)) continue;
    const name = kind === 'flat' ? null : t['name:uk'] ?? (kind === 'sight' ? t['name:en'] : undefined) ?? t.name ?? t.brand ?? null /* what a sight is, few can read in Finnish; a shop is called as its sign says */, s: Spot = { kind, name: called(kind, name), m: Math.round(r.m), at: [+r.at[0].toFixed(6), +r.at[1].toFixed(6)] };
    if (kind === 'fuel') { if (t.shop === 'no' || t.automated === 'yes' || /self.?serv/i.test(t.description ?? '')) s.staff = false; else if (t.shop) s.staff = true; }
    if (t.opening_hours) s.hours = t.opening_hours.slice(0, 200); list.push(s);
  }
  // a filling station and its own shop or café are one place, and he sits where the shop is
  for (const f of list.filter((s) => s.kind === 'fuel')) for (const s of list) if ((s.kind === 'shop' || s.kind === 'cafe' || s.kind === 'burger') && apart(f, s) < 90 && (same(f.name, s.name) || (!s.name && apart(f, s) < 45)) && f.staff !== false) { f.staff = true; f.at = s.at; f.m = Math.min(f.m, s.m); f.hours ??= s.hours; s.own = true; }
  list = list.filter((s) => !s.own).sort((a, b) => a.m - b.m);
  for (const f of list) if (f.kind === 'fuel' && f.staff == null && unmanned(f.name)) f.staff = false;
  // two platforms of one stop, two gates of one border
  return list.filter((s, i) => !list.slice(0, i).some((x) => x.kind === s.kind && apart(x, s) < 150 && (same(x.name, s.name) || (!x.name && !s.name)))).slice(0, 60);
}

/** Everything of these kinds around a place, as OpenStreetMap has it. */
export async function elementsAround(lat: number, lon: number): Promise<El[]> {
  const r = await fetch(URL, { method: 'POST', body: 'data=' + encodeURIComponent(query(lat, lon)), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'place-lookup/1.0' }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw Error('osm ' + r.status);
  const d = (await r.json()) as { elements?: El[]; remark?: string }; if (!d.elements || /error/i.test(d.remark ?? '')) throw Error('osm ' + d.remark); // it answers 200 also when it has given up half way
  const near = d.elements.map((e) => ({ e, k: kindOf(e.tags ?? {}), m: reach(e, lat, lon)?.m ?? 1e9 })).filter((x) => x.k).sort((a, b) => a.m - b.m), homes = near.filter((x) => x.k === 'flat').slice(0, 12);
  return [...near.filter((x) => x.k !== 'flat').slice(0, 150), ...homes].map((x) => slim(x.e)); // the nearest are enough, and the shared memory takes no big files
}
/** Only what is needed later: a town centre has hundreds of outlines. */
const KEEP = /^(building|amenity|tourism|shop|railway|public_transport|highway|historic|barrier|aeroway|name|name:uk|name:en|brand|opening_hours|automated|description|access)$/;
const slim = (e: El): El => {
  const r = (g?: (Pt | null)[]): (Pt | null)[] | undefined => g?.map((p) => p && { lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6) });
  return { type: e.type, ...(e.lat != null && { lat: e.lat, lon: e.lon }), ...(e.geometry && { geometry: r(e.geometry) }), ...(e.members && { members: e.members.filter((m) => m.role !== 'inner').map((m) => ({ role: m.role, geometry: r(m.geometry) })) }), tags: Object.fromEntries(Object.entries(e.tags ?? {}).filter(([k]) => KEEP.test(k)).map(([k, v]) => [k, v.slice(0, 200)])) };
};
