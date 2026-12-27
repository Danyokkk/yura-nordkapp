import { DEAD, START } from './config.ts';
import { project } from './route.ts';
import type { TrackPt } from './track.ts';

/**
 * The simulation next to the classic formula. It replays Yura's own record: every future 6-hour piece of the trip is a
 * random piece of the same part of the day from the days already recorded, with its rides, waits and nights.
 * Thousands of such futures give the share that makes it in time and a range of finish dates.
 */
export interface Forecast {
  runs: number;
  /** share of futures that reach Nordkapp before the deadline, 0..1 */
  p: number;
  early: number; mid: number; late: number; // finish: 10th, 50th and 90th percentile, unix ms
  ends: number[]; // finish: every percentile from 0 to 100
  marks: { early: number; mid: number; late: number }[]; // the same for each requested distance
  fan: { t: number; lo: number; mid: number; hi: number }[]; // km covered from now
  histDays: number;
}

const H = 36e5, BLOCK = 6;
/** Beyond Rovaniemi there is less traffic, narrower roads and no daylight: assume rides go this much slower. */
export const NORTH_FACTOR = 0.75;
export const NORTH_KM = 709;

/** Km of progress for every clock hour since the start. */
export function hourly(trk: TrackPt[], now: number): Float32Array {
  const n = Math.max(1, Math.floor((now - START) / H)), out = new Float32Array(n);
  let best = 0, first = true;
  for (const p of trk) {
    const km = project(p[0], p[1]).km, h = Math.floor((p[2] * 1e3 - START) / H);
    if (first) { first = false; best = Math.max(best, Math.min(km, 60)); }
    if (km > best) {
      if (km - best < 400 && h >= 0 && h < n) out[h] += km - best;
      best = km;
    }
  }
  return out;
}

/** Small seeded generator: every viewer sees the same numbers for the same data. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const q = (sorted: Float64Array, p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];

export function forecast(trk: TrackPt[], now: number, rem: number, marks: number[] = [], runs = 4000): Forecast | null {
  const hist = hourly(trk, now), hours = hist.length;
  if (hours < 24 || rem < 1) return null;
  const h0 = Math.floor((now - START) / H);
  const maxBlocks = Math.ceil((21 * 24) / BLOCK);
  const rand = rng(Math.round(rem) * 7919 + hours);
  const eta = new Float64Array(runs), mEta = marks.map(() => new Float64Array(runs));
  const fanN = Math.min(maxBlocks, Math.max(1, Math.ceil((DEAD - now) / H / BLOCK))) + 1;
  const fan = Array.from({ length: fanN }, () => new Float64Array(runs));

  for (let r = 0; r < runs; r++) {
    let km = 0, end = Infinity;
    const mt = marks.map(() => Infinity);
    for (let b = 0; b < maxBlocks; b++) {
      if (b < fanN) fan[b][r] = Math.min(km, rem);
      const start = h0 + b * BLOCK, slot = start % 24;
      const daysAvail = Math.floor((hours - BLOCK - slot) / 24) + 1;
      const s = daysAvail > 0 ? slot + 24 * Math.floor(rand() * daysAvail) : Math.floor(rand() * Math.max(1, hours - BLOCK));
      for (let i = 0; i < BLOCK; i++) {
        let d = hist[s + i];
        if (rem - km < NORTH_KM) d *= NORTH_FACTOR;
        if (d > 0) {
          const t = now + (b * BLOCK + i) * H;
          for (let k = 0; k < marks.length; k++) if (mt[k] === Infinity && km + d >= marks[k]) mt[k] = t + ((marks[k] - km) / d) * H;
          if (km + d >= rem) { end = t + ((rem - km) / d) * H; km = rem; break; }
          km += d;
        }
      }
      if (end < Infinity) { for (let f = b + 1; f < fanN; f++) fan[f][r] = rem; break; }
    }
    const cap = now + maxBlocks * BLOCK * H;
    eta[r] = Math.min(end, cap);
    for (let k = 0; k < marks.length; k++) mEta[k][r] = Math.min(mt[k], cap);
  }
  let ok = 0;
  for (const t of eta) if (t <= DEAD) ok++;
  eta.sort();
  mEta.forEach((a) => a.sort());
  return {
    runs, p: ok / runs,
    early: q(eta, 0.1), mid: q(eta, 0.5), late: q(eta, 0.9), ends: Array.from({ length: 101 }, (_, i) => q(eta, i / 100)),
    marks: mEta.map((a) => ({ early: q(a, 0.1), mid: q(a, 0.5), late: q(a, 0.9) })),
    fan: fan.map((a, b) => { a.sort(); return { t: now + b * BLOCK * H, lo: q(a, 0.1), mid: q(a, 0.5), hi: q(a, 0.9) }; }),
    histDays: hours / 24,
  };
}
