// The live engine: keeps the state, asks every source at a polite rate, recovers from dropouts and computes the numbers.
import {
  CAR_KMH, DEAD, IDLE_MS, NAME, PULL_MS, SPEED_STALE_MS, STALE_MS, START, TEMP_KM, TEMP_MS, TEMP_OLD_MS, TOTAL, V_MAX,
} from './core/config.ts';
import { CP_COUNT, CUM, LANDS, LAST, R, cpIdx, cpKm, dist, lands, parseState, project, ser, step, type Land, type State, pointAt } from './core/route.ts';
import { RoadPlanner } from './core/roads.ts';
import { chance, mode, pace, speedOf, type Fix } from './core/pace.ts';
import { judge, type Doing, type Scene, type Signs } from './core/doing.ts';
import { gpx, merge, parseTrack, record, roadKm, type TrackPt } from './core/track.ts';
import { forecast, type Forecast } from './core/forecast.ts';
import { trackStats, type TrackStats } from './core/stats.ts';
import { auroraReach, dayInfo, phaseOf, sunPos, type DayInfo, type Phase, type SkyPos } from './core/sun.ts';
import { cachedRoute, fetchRoute, fetchSeed, fetchTrack } from './data/api.ts';
import { connectTracker, type RawPoint } from './data/tracker.ts';
import { outside } from './data/outside.ts';
import { pollStream, stream, thumbUrl } from './data/twitch.ts';
import { fetchKp, fetchLoad, fetchTempPoints, fetchWeather, type TempPoint, type Weather } from './data/weather.ts';
import { knownPlace, landAt, loadLands, placeNear, type Place } from './data/geo.ts';
import { fetchNow, firstNow, type Now } from './data/now.ts';

type Ev = 'fix' | 'tick' | 'road' | 'track' | 'weather' | 'stream' | 'place' | 'temps' | 'follow' | 'checkpoint';
const subs = new Map<Ev, Set<() => void>>();
export function on(evs: Ev | Ev[], f: () => void): void {
  for (const e of Array.isArray(evs) ? evs : [evs]) (subs.get(e) ?? subs.set(e, new Set()).get(e)!).add(f);
}
const emit = (e: Ev) => subs.get(e)?.forEach((f) => { try { f(); } catch (err) { console.error(e, err); } });

const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* full or off */ } };

export type Conn = 'wait' | 'live' | 'hidden' | 'err';
export type { Doing, Scene };

const st: State = parseState(lsGet('yuraState'));
if (st.lat != null) st.km = project(st.lat, st.lon!).km;
const recent: Fix[] = [];
if (st.lat != null && Date.now() - st.at! < STALE_MS) recent.push({ lat: st.lat, lon: st.lon!, at: st.at! });

export const live = {
  st,
  trk: parseTrack(lsGet('yuraTrack')) as TrackPt[],
  /** true once the shared recording or the snapshot has been merged in */
  trkReady: false,
  conn: 'wait' as Conn,
  seen: st.at ?? 0,
  raw: null as RawPoint | null,
  speed: null as number | null,
  lastCar: 0,
  /** his ride as the phone told it last: when and how fast; at is 0 once it has told that he does not drive */
  ride: { at: 0, kmh: 0 },
  planner: new RoadPlanner((p, n) => fetchRoute(p, n), () => emit('road')),
  weather: null as Weather | null, cpWeather: null as Weather | null, finWeather: null as Weather | null,
  kp: null as number | null,
  /** snow on branches and roofs around him, 0..1 */
  load: null as number | null,
  temps: [] as TempPoint[], tempsAt: 0,
  place: null as Place | null,
  land: null as Land | null,
  /** the borders are loaded */
  shaped: false,
  /** the last short answer of our server: what stands around him and what his stream shows */
  now: null as Now | null,
  /** when the picture of his stream was so dark that he must be outside, unix ms */
  dark: null as number | null,
  stream,
};

export const hasPos = () => live.st.lat != null;
export const pos = (): [number, number] => (live.st.lat != null ? [live.st.lat, live.st.lon!] : [R[0].lat, R[0].lon]);
export const isFresh = (now = Date.now()) => live.conn === 'live' && now - live.seen < STALE_MS;

/** what the server knows about the place where he is now; null when he has left it */
const here = (): Now | null => { const n = live.now; return n && dist(n.lat, n.lon, ...pos()) < 0.15 ? n : null; };
/** ms since he last moved at least 100 m */
export function standing(now = Date.now()): number {
  const l = live.trk[live.trk.length - 1], from = here()?.since ?? (l ? l[2] * 1e3 : 0);
  return from ? Math.max(0, now - from) : 0;
}
function signs(now: number): Signs {
  const fresh = now - live.seen < IDLE_MS;
  // a gap between two points: he is still in the car only when he has just been in one
  const car = fresh && (live.speed == null ? now - live.lastCar < IDLE_MS : mode(live.speed, now, live.lastCar, live.seen) === 'car');
  return { now, fresh, car, kmh: live.speed, still: standing(now), spot: here()?.spot ?? null, look: live.conn === 'hidden' ? null : live.now?.look ?? null, dark: live.dark && now - live.dark < 12 * 60e3 ? live.dark : null, rode: live.ride.at || null };
}
/** What he is doing now, as far as his phone, the map and his stream can tell. */
export const scene = (now = Date.now()): Scene => judge(signs(now));
export const doing = (now = Date.now()): Doing => scene(now).doing;

/** Direction of travel, degrees from north: from the phone, otherwise from the last recorded points. */
export function heading(): number {
  if (live.raw?.heading != null && (live.raw.gpsKmh ?? 0) > 1) return live.raw.heading;
  const t = live.trk, b = t[t.length - 1];
  for (let i = t.length - 2; i >= 0 && i > t.length - 12; i--) {
    const a = t[i];
    if (dist(a[0], a[1], b[0], b[1]) > 0.3) {
      return ((Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 180) / Math.PI + 360) % 360;
    }
  }
  return 10;
}

export interface Numbers {
  ready: boolean; finished: boolean;
  done: number; rem: number; share: number;
  /** km per day */
  his: number | null; need: number | null;
  chance: number | null;
  /** finish at the current average pace, unix ms */
  eta: number | null;
  /** how long he can stand still and still make it at his average pace, ms */
  spare: number | null;
  cp: { i: number; num: number; total: number; name: string; km: number } | null;
  lands: Land[];
}
let numCache: { key: string; done: number; rem: number } | null = null;

/** The same arithmetic as the original panel: road distances when the roads are loaded, otherwise the route scheme. */
export function numbers(now = Date.now()): Numbers {
  const p = live.planner, s = live.st, fin = TOTAL - s.done < 1;
  const key = `${s.lat},${s.lon},${s.done},${p.roadRem},${p.doneRoad?.length}`;
  if (numCache?.key !== key) {
    numCache = {
      key,
      rem: fin ? 0 : Math.max(0, p.roadRem ?? TOTAL - s.done),
      done: p.roadRem != null && p.doneRoad && s.lat != null ? roadKm(p.doneRoad, [s.lat, s.lon!]) : s.done,
    };
  }
  const { done, rem } = numCache, el = (now - START) / 864e5, left = (DEAD - now) / 864e5;
  const { his, need } = pace(done, rem, el, left), c = fin ? -1 : cpIdx(s.done);
  // borders from real country shapes; the scheme is only a fallback
  let n = lands(s.done).length;
  if (live.land && s.lat != null) n = Math.max(LANDS.indexOf(live.land) + 1, lands(s.done - 150).length);
  return {
    ready: s.done > 0, finished: fin || rem < 1, done, rem, share: (done / (done + rem || 1)) * 100, his, need,
    chance: s.done > 0 ? chance(done, rem, el, left) : null,
    eta: his && his > 0 ? now + (rem / his) * 864e5 : null,
    spare: his && his > 0 ? DEAD - now - (rem / his) * 864e5 : null,
    cp: c < 0 ? null : {
      i: c, num: R[c].cp, total: CP_COUNT, name: R[c].name,
      km: cpKm(c, rem, p.roadRem == null ? null : p.cpFin[c], pos()),
    },
    lands: LANDS.slice(0, n),
  };
}

let fcKey = '', fcVal: Forecast | null = null, fcMarks: { i: number; km: number }[] = [];
/** Simulation, recomputed when the distance or the hour changes. */
export function simulation(now = Date.now()): { f: Forecast; marks: { i: number; km: number }[] } | null {
  const n = numbers(now);
  if (!n.ready || n.finished || !live.trkReady || live.trk.length < 50) return null;
  const key = `${Math.round(n.rem)}|${Math.floor(now / 36e5)}|${live.trk.length >> 5}`;
  if (key !== fcKey) {
    fcKey = key;
    fcMarks = R.flatMap((r, i) => {
      if (!r.cp || !n.cp || i < n.cp.i) return [];
      const fin = live.planner.cpFin[i];
      return [{ i, km: live.planner.roadRem != null && fin != null ? n.rem - fin : CUM[i] - live.st.done }];
    });
    fcVal = forecast(live.trk, now, n.rem, fcMarks.map((m) => m.km));
  }
  return fcVal && { f: fcVal, marks: fcMarks };
}

let statKey = '', statVal: TrackStats | null = null;
export function stats(now = Date.now()): TrackStats | null {
  if (!live.trk.length) return null;
  const key = live.trk.length + '|' + Math.floor(now / 864e5) + '|' + live.shaped;
  if (key !== statKey) { statKey = key; statVal = trackStats(live.trk, now, landAt); }
  return statVal;
}

let finVal: number | null = null;
/** When he reached the globe of Nordkapp, unix ms; null until then. */
export function finishAt(now = Date.now()): number | null {
  if (finVal || !numbers(now).finished) return finVal;
  const p = stats(now)?.stops[LAST] ?? (live.trk.find((x) => dist(x[0], x[1], R[LAST].lat, R[LAST].lon) < 1.2)?.[2] ?? 0) * 1e3;
  if (p && live.trkReady) finVal = p;
  return p || live.st.at || null;
}

/** Where he should be by the calendar. Used only for the light of the page until his phone answers. */
export const planned = (now = Date.now()): [number, number] => pointAt(TOTAL * Math.max(0, Math.min(1, (now - START) / (DEAD - START))));

export interface Sky { sun: SkyPos; day: DayInfo; phase: Phase; kp: number | null; aurora: number }
export function sky(now = Date.now(), at = pos()): Sky {
  const sun = sunPos(now, at[0], at[1]);
  return { sun, day: dayInfo(now, at[0], at[1]), phase: phaseOf(sun.alt), kp: live.kp, aurora: live.kp == null ? 0 : auroraReach(live.kp, at[0], at[1]) };
}
/** Km ahead by road where the sun no longer rises on the day he is expected there; null if it is behind or unknown. */
export function polarNightIn(now = Date.now()): number | null {
  const r = live.planner.route, n = numbers(now);
  if (!r || live.planner.roadRem == null || !n.his) return null;
  const from = r[0][2];
  for (let i = 0; i < r.length; i += 25) {
    const km = from - r[i][2];
    if (dayInfo(now + (km / n.his) * 864e5, r[i][0], r[i][1]).length === 0) return km;
  }
  return null;
}

// ---------------------------------------------------------------- sources
let lastCpIdx = -2;
function onPoint(p: RawPoint): void {
  const v = speedOf(recent, { lat: p.lat, lon: p.lon, at: p.at });
  if (v != null && v <= 2 * V_MAX) live.speed = v; // faster than that is a GPS jump
  if (p.gpsKmh != null && p.gpsKmh <= 2 * V_MAX) live.speed = p.gpsKmh; // the phone measures it directly
  if (live.speed != null && live.speed > CAR_KMH && Date.now() - p.at < SPEED_STALE_MS) live.lastCar = Date.now();
  const kmh = p.gpsKmh ?? v;
  if (kmh != null && kmh > CAR_KMH && kmh <= 2 * V_MAX) live.ride = { at: p.at, kmh };
  else if (!p.car || p.at - live.ride.at > 5 * 60e3) live.ride.at = 0; // at a red light or in a jam the ride goes on
  live.raw = p; live.conn = 'live'; live.seen = p.at;
  if (step(live.st, p.lat, p.lon, p.at)) {
    lsSet('yuraState', ser(live.st));
    if (record(live.trk, p.lat, p.lon, p.at)) { lsSet('yuraTrack', JSON.stringify(live.trk)); emit('track'); }
  }
  arrived(p.lat, p.lon);
}
/** The server answers before his phone does: where he is, which country and town that is, what stands around him. */
function takeNow(n: Now | null): void {
  if (!n) return;
  live.now = n; knownPlace(n.lat, n.lon, n.place, n.tiles);
  if (n.at > live.seen) {
    if (!n.hidden) onPoint({ lat: n.lat, lon: n.lon, at: n.at, gpsKmh: n.kmh, heading: n.heading, alt: n.alt, steps: null, car: n.car });
    else if (step(live.st, n.lat, n.lon, n.at)) { live.seen = n.at; lsSet('yuraState', ser(live.st)); arrived(n.lat, n.lon); }
  } else if (!live.land && hasPos()) live.land = landOf(...pos());
  emit('place'); void peek();
}
/** When nobody looks at his stream for us, the page itself can tell one thing, and only in the dark: is he outside? Asked when the map alone would seat him at a table. */
let peeked = 0;
async function peek(): Promise<void> {
  const now = Date.now(), slot = Math.floor(now / 3e5); // a new preview comes every five minutes
  if (slot === peeked || document.hidden || !stream.since || live.conn === 'hidden' || live.now?.eyes || judge({ ...signs(now), dark: null }).by !== 'map') return;
  const was = doing(); peeked = slot;
  const yes = sunPos(now, ...pos()).alt < -6 ? await outside(thumbUrl(640, 360)) : false;
  if (yes != null) live.dark = yes ? now - 2 * 60e3 : null;
  if (doing() !== was) emit('place');
}
/** what Twitch says about the stream: is it on, how many people watch */
const askStream = (): void => void pollStream().then(() => { emit('stream'); void peek(); });
/** By the borders; until they are here, by the server's word for a place nearby. */
const landOf = (lat: number, lon: number): Land | null => landAt(lat, lon) ?? (live.now && dist(live.now.lat, live.now.lon, lat, lon) < 15 ? LANDS.find((l) => l.id === live.now!.land) ?? null : null);
/** He hides his location or the tracker is silent: the shared recording still knows where he was last. */
function fromRecord(): void {
  const p = live.trk[live.trk.length - 1], at = p ? p[2] * 1e3 : 0;
  if (live.conn === 'live' || live.conn === 'wait' || !live.trkReady || at <= (live.st.at ?? 0) || !step(live.st, p[0], p[1], at)) return;
  live.seen = at; lsSet('yuraState', ser(live.st));
  arrived(p[0], p[1]);
}
/** Everything that depends on where he is. */
function arrived(lat: number, lon: number): void {
  live.land = landOf(lat, lon);
  const c = cpIdx(live.st.done);
  if (lastCpIdx !== -2 && c !== lastCpIdx) emit('checkpoint');
  lastCpIdx = c;
  expire();
  emit('fix');
  void weather();
  live.planner.plan(live.st);
  placeNear(lat, lon).then((x) => { live.place = x; emit('place'); }).catch(() => {});
}
/** An old speed is never shown as current. */
function expire(): void {
  if (live.speed != null && (live.conn !== 'live' || Date.now() - live.seen > SPEED_STALE_MS)) live.speed = null;
}

let wxTry = 0, wxCp = -2, wxPos: [number, number] | null = null;
async function weather(): Promise<void> {
  const now = Date.now(), at = pos(), c = cpIdx(live.st.done), other = c !== wxCp;
  if (live.weather && now - live.weather.at > TEMP_OLD_MS) { live.weather = null; emit('weather'); }
  if (other && live.cpWeather) { live.cpWeather = null; emit('weather'); } // the next checkpoint is another city now
  if (now - wxTry < (other ? 3e3 : 60e3) || (!other && wxPos && live.weather && now - live.weather.at < TEMP_MS && dist(...wxPos, ...at) < TEMP_KM)) return;
  wxTry = now;
  const cp = R[c < 0 ? LAST : c], fin = R[LAST];
  try {
    const [a, b, f] = await fetchWeather([at, [cp.lat, cp.lon], [fin.lat, fin.lon]]);
    if (a) { live.weather = a; wxPos = at; }
    if (b && cpIdx(live.st.done) === c) { live.cpWeather = b; wxCp = c; }
    if (f) live.finWeather = f;
    emit('weather');
    void snowLies();
    if (cpIdx(live.st.done) !== c) setTimeout(() => void weather(), 3100);
  } catch { wxTry = Date.now() - 40e3; /* the service hiccups at times: try again in 20 s */ }
}

let ldAt = 0, ldPos: [number, number] | null = null;
async function snowLies(): Promise<void> {
  const at = pos(); if (document.hidden || !hasPos() || (Date.now() - ldAt < 60 * 60e3 && ldPos && dist(...ldPos, ...at) < 30)) return;
  ldAt = Date.now(); ldPos = at;
  try { const k = await fetchLoad(...at); if (k != null) { live.load = k; emit('weather'); } } catch { ldAt = Date.now() - 55 * 60e3; }
}

let tpTry = 0;
async function temps(): Promise<void> {
  if (document.hidden || Date.now() - tpTry < 15 * 60e3) return;
  tpTry = Date.now();
  try { const d = await fetchTempPoints(); live.temps = d.points; live.tempsAt = d.at; emit('temps'); } catch { tpTry = Date.now() - 13 * 60e3; }
}
let kpTry = 0;
async function aurora(): Promise<void> {
  if (document.hidden || Date.now() - kpTry < 30 * 60e3) return;
  kpTry = Date.now();
  try { live.kp = await fetchKp(); emit('weather'); } catch { /* try again later */ }
}

let srvT = 0, pulled = 0;
let tracker: ReturnType<typeof connectTracker> | null = null;
async function pullTrack(): Promise<void> {
  if (srvT && (document.hidden || Date.now() - pulled < 45e3)) return;
  pulled = Date.now();
  if (srvT) return take(await fetchTrack(srvT));
  const seed = await fetchSeed().catch(() => null), more = fetchTrack(seed?.length ? seed[seed.length - 1][2] : 0);
  // both parts at once; when the server is slow, the snapshot does not wait for it
  const quick = seed ? await Promise.race([more, new Promise<null>((r) => setTimeout(r, 2500, null))]) : await more;
  take(seed && quick ? [...seed, ...quick] : seed ?? quick);
  const late = quick ? null : await more;
  if (late) take(late);
}
/** Adds points of the shared recording to what this page knows. */
function take(t: TrackPt[] | null): void {
  if (t?.length) {
    const last = t[t.length - 1][2];
    // the first time the shared recording wins: from this browser keep only the points that are newer
    live.trk = srvT ? merge(live.trk, t) : merge(live.trk.filter((p) => p[2] > last), t);
    if (last * 1e3 - live.seen > STALE_MS && live.conn === 'live') tracker?.refresh(); // the server knows more than this page
    srvT = last;
    lsSet('yuraTrack', JSON.stringify(live.trk));
  }
  if (t) live.trkReady = true;
  emit('track');
  fromRecord();
}

export function setFollow(v: boolean): void {
  if (live.st.follow === v) return;
  live.st.follow = v; lsSet('yuraState', ser(live.st)); emit('follow');
}
/** The «Оновити» button: ask every source again without reloading the page. */
export function refreshAll(): void {
  wxTry = tpTry = kpTry = pulled = 0; wxPos = null; wxCp = -2;
  tracker?.refresh();
  void weather(); void temps(); void aurora(); void pullTrack(); void fetchNow().then(takeNow);
  askStream();
  live.planner.plan(live.st);
}
export function downloadGpx(): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([gpx(live.trk)], { type: 'application/gpx+xml' }));
  a.download = 'yura-nordkapp.gpx'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
}
export const gpsPoints = () => live.trk.reduce((n, p) => n + (p[3] ? 0 : 1), 0);

/** later: the map is drawn, now the rest may come: the recorded way, borders, temperatures along the road, the sun. */
export function start(later: Promise<void>): void {
  const saved = cachedRoute();
  if (saved) live.planner.restore(saved.pts, saved.n, live.st);
  live.planner.plan(live.st, live.st.lat == null); // without a position only draw; the request waits for the first point
  void firstNow().then(takeNow);
  tracker = connectTracker((e) => {
    if (e.type === 'point') onPoint(e.raw);
    else { live.conn = e.type === 'hidden' ? 'hidden' : 'err'; expire(); emit('fix'); fromRecord(); }
  });
  setTimeout(() => live.planner.plan(live.st), 4000); // the stream is offline: build from Kyiv
  if (hasPos()) void weather();
  void later.then(() => {
    loadLands().then(() => { live.shaped = true; live.land = hasPos() ? landOf(...pos()) : null; emit('place'); emit('track'); }).catch(() => {});
    void pullTrack(); void temps(); void aurora();
    setInterval(() => void pullTrack(), PULL_MS);
  });
  askStream();
  setInterval(() => { const s = live.speed; expire(); emit('tick'); if (s !== live.speed) emit('fix'); }, 1000);
  setInterval(() => {
    if (document.hidden) return;
    live.planner.plan(live.st); void weather(); void temps(); void aurora();
    askStream();
  }, 60e3);
  setInterval(() => { if (!document.hidden) void fetchNow().then(takeNow); }, 2 * 60e3);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    void fetchNow().then(takeNow); void pullTrack(); void weather(); askStream();
  });
}
export { NAME, dist, R };
