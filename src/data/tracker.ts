import { PULL_KEY } from '../core/config.ts';
import { leftover, type Report } from '../core/pace.ts';

// rtirl keeps the public location in a Firebase database. The same public pull key works over plain server-sent events,
// so no 250 KB client library is needed and the browser reconnects by itself. rtirl.com/api/pull is the second, independent way.
const STREAM = `https://rtirl-a1d7f-default-rtdb.firebaseio.com/pullables/${PULL_KEY}.json`;
const PULL = `https://rtirl.com/api/pull?key=${PULL_KEY}`;
const QUIET_MS = 75e3; // the database sends a keep-alive every 30 s; longer silence means a dead connection
const POLL_MS = 20e3;

export interface RawPoint {
  lat: number; lon: number; at: number;
  /** what the phone itself reports; the original site did not use these */
  gpsKmh: number | null; heading: number | null; alt: number | null; steps: number | null;
  /** the phone feels that it is in a vehicle. Alone this means little, right after a drive it means a red light or a jam */
  car: boolean;
  /** the phone lies still; while it does, small jumps of the position are no way */
  still?: boolean;
}
export type TrackerEvent = { type: 'point'; raw: RawPoint } | { type: 'hidden' } | { type: 'error' };

const num = (x: unknown): x is number => typeof x === 'number' && isFinite(x);

/** Applies a Firebase put/patch to a plain object. */
export function applyEvent(data: any, path: string, value: any, patch: boolean): any {
  const keys = path.split('/').filter(Boolean);
  if (!keys.length) return patch ? { ...(data ?? {}), ...value } : value;
  const root = { ...(data ?? {}) };
  let o = root;
  for (const k of keys.slice(0, -1)) o = o[k] = { ...(o[k] ?? {}) };
  const last = keys[keys.length - 1];
  o[last] = patch ? { ...(o[last] ?? {}), ...value } : value;
  return root;
}

/** before: the report before this one */
export function toEvent(d: any, now = Date.now(), before?: Report | null): TrackerEvent {
  const loc = d?.location, old = !!d && leftover(d, before);
  if (!loc || !num(loc.latitude) || !num(loc.longitude)) return { type: 'hidden' };
  return {
    type: 'point',
    raw: {
      lat: loc.latitude, lon: loc.longitude,
      at: num(d.reportedAt) ? Math.min(d.reportedAt, now) : now,
      gpsKmh: num(d.speed) && d.speed >= 0 && !old ? d.speed * 3.6 : null,
      heading: num(d.heading) && d.heading >= 0 && !old ? d.heading : null,
      alt: num(d.altitude?.EGM96) ? d.altitude.EGM96 : null,
      steps: num(d.pedometerSteps) ? d.pedometerSteps : null,
      car: d.activity === 'inVehicle', still: d.activity === 'still',
    },
  };
}
/** Reads one report after the other; the same one may come several times. */
export function reader(): (d: any, now?: number) => TrackerEvent {
  let cur: any = null, old: any = null;
  return (d, now = Date.now()) => { if (d?.reportedAt !== cur?.reportedAt) { old = cur; cur = d; } return toEvent(d, now, old); };
}

export function connectTracker(on: (e: TrackerEvent) => void): { refresh(): void; close(): void } {
  let es: EventSource | null = null, data: any = null, was: unknown = Symbol(), lastMsg = 0, closed = false;
  let retry = 0, poll = 0; const read = reader();

  const emit = () => {
    if (data && data.reportedAt === was) return; // steps or heartbeat without a new point
    was = data?.reportedAt;
    on(read(data));
  };
  const pull = () =>
    fetch(PULL, { cache: 'no-store', signal: AbortSignal.timeout(18e3) })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { if (!closed && d && (!data?.reportedAt || !(d.reportedAt < data.reportedAt))) { data = d; emit(); } })
      .catch(() => { if (!data) on({ type: 'error' }); });

  const setPolling = (yes: boolean) => {
    if (yes && !poll) { void pull(); poll = window.setInterval(() => { if (!document.hidden) void pull(); }, POLL_MS); }
    if (!yes && poll) { clearInterval(poll); poll = 0; }
  };
  const open = () => {
    clearTimeout(retry);
    es?.close();
    if (closed) return;
    lastMsg = Date.now();
    es = new EventSource(STREAM);
    const onData = (patch: boolean) => (e: MessageEvent) => {
      lastMsg = Date.now();
      setPolling(false);
      try { const m = JSON.parse(e.data); data = applyEvent(data, m.path, m.data, patch); emit(); } catch { /* not ours */ }
    };
    es.addEventListener('put', onData(false));
    es.addEventListener('patch', onData(true));
    es.addEventListener('keep-alive', () => { lastMsg = Date.now(); });
    es.onerror = () => {
      setPolling(true);
      if (es?.readyState === EventSource.CLOSED) { clearTimeout(retry); retry = window.setTimeout(open, 15e3); }
    };
  };
  open();
  const first = window.setTimeout(() => { if (!data) setPolling(true); }, 4000);
  const watch = window.setInterval(() => { if (!document.hidden && Date.now() - lastMsg > QUIET_MS) open(); }, 15e3);
  const onShow = () => { if (!document.hidden && Date.now() - lastMsg > 40e3) { open(); void pull(); } };
  document.addEventListener('visibilitychange', onShow);
  window.addEventListener('online', open);
  return {
    refresh() { was = Symbol(); open(); void pull(); },
    close() { closed = true; es?.close(); clearTimeout(first); clearTimeout(retry); clearInterval(watch); setPolling(false); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('online', open); },
  };
}
