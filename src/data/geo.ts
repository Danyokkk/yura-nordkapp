import { LANDS, dist, type Land } from '../core/route.ts';

type Ring = [number, number][];
let shapes: Record<string, Ring[]> | null = null;
export async function loadLands(): Promise<Record<string, Ring[]>> {
  shapes ??= await fetch(`/data/lands.json?v=${__BUILD__}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  return shapes!;
}
const inside = (x: number, y: number, r: Ring): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};
/** The country a point is in. Coasts are simplified, so a point just off shore belongs to the nearest one within 15 km. */
export function landAt(lat: number, lon: number): Land | null {
  if (!shapes) return null;
  for (const l of LANDS) if (shapes[l.id]?.some((r) => inside(lon, lat, r))) return l;
  let best: Land | null = null, bd = 15;
  for (const l of LANDS) for (const r of shapes[l.id] ?? []) for (const p of r) {
    if (Math.abs(p[1] - lat) > 0.2) continue;
    const d = dist(lat, lon, p[1], p[0]);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

/** Ukrainian names for places on the way north that OpenStreetMap has only in the local language. */
export const NAMES_UK: Record<string, string> = {
  'Umeå': 'Умео', 'Skellefteå': 'Шеллефтео', 'Piteå': 'Пітео', 'Luleå': 'Лулео', Kalix: 'Калікс', Haparanda: 'Гапаранда', Boden: 'Буден',
  'Härnösand': 'Гернесанд', 'Örnsköldsvik': 'Ерншельдсвік', Kramfors: 'Крамфорс', 'Timrå': 'Тімро', Hudiksvall: 'Гудіксвалль', 'Söderhamn': 'Седергамн',
  'Gävle': 'Євле', 'Övertorneå': 'Евертурнео', Pajala: 'Паяла', Kiruna: 'Кіруна', 'Gällivare': 'Єлліваре', Jokkmokk: 'Йоккмокк',
  Tornio: 'Торніо', Kemi: 'Кемі', Oulu: 'Оулу', Rovaniemi: 'Рованіємі', 'Kemijärvi': 'Кеміярві', 'Sodankylä': 'Соданкюля', Ivalo: 'Івало', Inari: 'Інарі',
  Utsjoki: 'Утсйокі', Karigasniemi: 'Карігасніємі', 'Kittilä': 'Кіттіля', Muonio: 'Муоніо', Pello: 'Пелло', Kaamanen: 'Каманен',
  Karasjok: 'Карасйок', 'Kárášjohka - Karasjok': 'Карасйок', Lakselv: 'Лаксельв', 'Leavdnja - Lakselv': 'Лаксельв', Olderfjord: 'Ольдерфьорд',
  Skaidi: 'Скайді', Hammerfest: 'Гаммерфест', Alta: 'Алта', Kautokeino: 'Кеутукейну', 'Honningsvåg': 'Гоннінгсвог', 'Tana bru': 'Тана-Бру',
  'Kirkenes': 'Кіркенес', 'Vadsø': 'Вадсе', 'Skarsvåg': 'Скарсвог', 'Nordkapp': 'Нордкап', 'Tromsø': 'Тромсе',
};

export interface Place { name: string; kind: 'city' | 'town' | 'village'; km: number; road: string | null }
let tilesUrl: string | null = null;
let last: { lat: number; lon: number; place: Place | null } | null = null;

/** Nearest known town and the road he is on, read from the same vector tiles the map uses. */
export async function placeNear(lat: number, lon: number): Promise<Place | null> {
  if (last && dist(last.lat, last.lon, lat, lon) < 0.4) return last.place;
  const [{ VectorTile }, { PbfReader }] = await Promise.all([import('@mapbox/vector-tile'), import('pbf')]);
  tilesUrl ??= (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0] as string;
  const tile = async (z: number) => {
    const n = 2 ** z, s = Math.sin((lat * Math.PI) / 180);
    const x = Math.floor(((lon + 180) / 360) * n), y = Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n);
    const r = await fetch(tilesUrl!.replace('{z}', '' + z).replace('{x}', '' + x).replace('{y}', '' + y));
    if (!r.ok) throw Error('tile ' + r.status);
    return { t: new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))), x, y, z };
  };
  let best: Place | null = null, score = Infinity;
  for (const z of [9, 7]) {
    const a = await tile(z), L = a.t.layers.place;
    for (let i = 0; i < (L?.length ?? 0); i++) {
      const f = L.feature(i), p = f.properties as Record<string, string>, kind = p.class;
      if (kind !== 'city' && kind !== 'town' && kind !== 'village') continue;
      const [lo, la] = (f.toGeoJSON(a.x, a.y, a.z).geometry as unknown as { coordinates: [number, number] }).coordinates;
      const km = dist(lat, lon, la, lo), latin = p['name:latin'] || p.name, uk = p['name:uk'] || NAMES_UK[latin];
      // a big town 12 km away says more than a village 3 km away, and a name in Ukrainian is easier to read
      const s = km / (kind === 'city' ? 4 : kind === 'town' ? 2.5 : 1) + (uk ? 0 : 4);
      if (latin && s < score) { score = s; best = { name: uk || latin, kind, km, road: null }; }
    }
    if (best) break;
  }
  try {
    const b = await tile(12), N = b.t.layers.transportation_name, k = Math.cos((lat * Math.PI) / 180);
    let m = 180, ref: string | null = null;
    for (let i = 0; i < (N?.length ?? 0); i++) {
      const f = N.feature(i), p = f.properties as Record<string, string>;
      if (!p.ref || !/motorway|trunk|primary|secondary/.test(p.class)) continue;
      const g = f.toGeoJSON(b.x, b.y, b.z).geometry as any;
      if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue; // shields are points without a line
      for (const l of g.type === 'MultiLineString' ? g.coordinates : [g.coordinates]) for (let j = 1; j < l.length; j++) {
        const ax = (l[j - 1][0] - lon) * k, ay = l[j - 1][1] - lat, dx = (l[j][0] - l[j - 1][0]) * k, dy = l[j][1] - l[j - 1][1];
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(ax + dx * t, ay + dy * t) * 111200;
        if (d < m) { m = d; ref = p.ref; }
      }
    }
    if (best && ref) best.road = ref.split(';')[0].replace(/\s+/g, '\u00a0');
  } catch { /* no road number, not a problem */ }
  last = { lat, lon, place: best };
  return best;
}
