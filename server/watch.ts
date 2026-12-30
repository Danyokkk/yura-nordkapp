// Is he asleep? The preview picture of his stream tells it by plain arithmetic. He carries the camera with him wherever he goes, so a lit room
// that hardly changes for half an hour means that he lies in bed. Tried on the 400 overview pictures of his first two broadcasts: a hotel night of
// seven hours and a nap were found from their second quarter of an hour on, and no waking hour in a room was taken for sleep.
// No AI. Kept are the grey values of two pictures in 32 × 18 fields, never a picture. The page tells it only while he is in a hotel or a flat.
import { getCache } from '@vercel/functions';
import { TWITCH } from '../src/core/config.ts';
import type { Doze } from '../src/core/doing.ts';
import { dist } from '../src/core/route.ts';
import { desk, standby } from '../src/data/picture.ts';
import { shrink, type Small } from './peek.ts';

const MIN = 60e3, W = 32, H = 18, KEY = 'yura-watch', PICTURE = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${TWITCH}-1920x1080.jpg`;
/** Twitch makes a new picture every five minutes; the timer looks every fifteen while nobody has the page open */
const EVERY = 5 * MIN;
/** so long nothing has changed before it is said that he seems to sleep, and before the «seems» goes */
const QUIET = 25 * MIN, SURE = 45 * MIN;
/** without a newer picture the word ends */
const OLD = 40 * MIN;

/** What one picture tells: how bright its fields are, without the corners where his widget and the chat lie. desk: he shares the screen of his computer; pause: only the card for a broken line */
export interface View { g: number[]; mean: number; desk: boolean; pause: boolean }
/** at: the newest picture, unix ms. from, first: since when hardly anything has changed, and the picture of then. moved: how many pictures in a row looked different. asked: the last try to get one */
export interface Watch { lat: number; lon: number; at: number; g: number[]; from: number; first: number[]; moved: number; asleep: number | null; asked: number }

const covered = (x: number, y: number): boolean => (y < 3 && (x < 6 || x >= 21)) || (y >= 16 && x < 5);
/** the picture at the size that picture.ts was made for, four numbers per pixel */
export function fit(s: Small, w: number, h: number): Uint8ClampedArray {
  const o = new Uint8ClampedArray(w * h * 4), cut = (v: number, n: number): number => Math.max(0, Math.min(n - 1, v));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = cut(((x + 0.5) * s.w) / w - 0.5, s.w), v = cut(((y + 0.5) * s.h) / h - 0.5, s.h), x0 = Math.floor(u), y0 = Math.floor(v), x1 = Math.min(s.w - 1, x0 + 1), y1 = Math.min(s.h - 1, y0 + 1), fx = u - x0, fy = v - y0;
    for (let c = 0; c < 3; c++) { const p = (X: number, Y: number): number => s.px[(Y * s.w + X) * 3 + c]; o[(y * w + x) * 4 + c] = (p(x0, y0) * (1 - fx) + p(x1, y0) * fx) * (1 - fy) + (p(x0, y1) * (1 - fx) + p(x1, y1) * fx) * fy; }
    o[(y * w + x) * 4 + 3] = 255;
  }
  return o;
}
export function view(s: Small): View {
  const sum = new Float64Array(W * H), n = new Float64Array(W * H), fine = fit(s, 220, 124), g: number[] = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const i = (y * s.w + x) * 3, k = Math.floor((y * H) / s.h) * W + Math.floor((x * W) / s.w); sum[k] += s.px[i] * 0.2126 + s.px[i + 1] * 0.7152 + s.px[i + 2] * 0.0722; n[k]++; }
  for (let k = 0; k < W * H; k++) if (!covered(k % W, Math.floor(k / W))) g.push(Math.round((sum[k] / n[k]) * 10) / 10);
  const pause = standby(fine); return { g, mean: g.reduce((a, v) => a + v, 0) / g.length, pause, desk: !pause && desk(fine) >= 0.75 };
}

/** Hardly anything is different, apart from all of it being a little brighter or darker. Asleep, two pictures a quarter of an hour apart differ by 5 at most and in 9 fields of 100; awake in a room by 11 and in 25 at least. */
export function same(a: number[], b: number[]): boolean {
  if (a.length !== b.length || !a.length) return false;
  const add = (l: number[]): number => l.reduce((s, v) => s + v + 30, 0), k = add(b) / add(a); let sum = 0, some = 0, far = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(b[i] - ((a[i] + 30) * k - 30)); sum += d; if (d > 5) some++; if (d > 12) far++; }
  return sum <= 6 * a.length && some <= 0.25 * a.length && far <= 0.12 * a.length;
}

/** The state after one more picture. */
export function next(w: Watch | null, v: View, at: number, lat: number, lon: number): Watch {
  const now: Watch = { lat, lon, at, g: v.g, from: at, first: v.g, moved: 0, asleep: null, asked: at };
  if (w && at <= w.at) return w;
  if (v.pause) return w ? { ...w, asked: at } : { ...now, at: 0, g: [], first: [] }; // the line is broken: nobody sees him, and after a while the word ends
  if (!w || v.desk || dist(w.lat, w.lon, lat, lon) > 0.25 || at - w.at > 180 * MIN) return now;
  if (same(w.g, v.g) && same(w.first, v.g)) return { ...now, from: w.from, first: w.first, asleep: w.asleep ?? (at - w.from >= QUIET && v.mean >= 12 ? w.from : null) }; // in the dark every picture is the same: nobody is said to fall asleep there
  const moved = w.moved + 1; return { ...now, moved, asleep: moved < 2 ? w.asleep : null }; // he turns over or the lamp goes out: one different picture is not yet the morning
}
/** From late evening to the forenoon by the sun. By day an empty room looks the same as one in which somebody sleeps, so the «seems» stays. */
const night = (lon: number, now: number): boolean => { const h = (((now / 36e5 + lon / 15) % 24) + 24) % 24; return h < 11 || h > 21; };
/** the word for the page */
export const dozes = (w: Watch | null, lat: number, lon: number, now = Date.now()): Doze | null =>
  w?.asleep != null && now - w.at < OLD && dist(w.lat, w.lon, lat, lon) < 0.25 ? { since: w.asleep, at: w.at, sure: !w.moved && w.at - w.asleep >= SURE && night(lon, now) } : null;

let mine: Watch | null = null; // the storage may forget, this process still remembers
export async function seen(): Promise<Watch | null> { const w = (await getCache().get(KEY).catch(() => null)) as Watch | null; return w && (!mine || w.asked >= mine.asked) ? w : mine; }
/** is it time for another look */
export const looks = (w: Watch | null, now = Date.now()): boolean => !w || (now - w.at > EVERY + 20e3 && now - w.asked > 2 * MIN);
/** Looks once at the newest picture. Never throws. */
export async function watch(lat: number, lon: number): Promise<void> {
  try {
    const t = Date.now(), w = await seen(); if (!looks(w, t)) return;
    const r = await fetch(PICTURE, { signal: AbortSignal.timeout(9000) }), s = r.ok && !r.redirected ? shrink(new Uint8Array(await r.arrayBuffer())) : null; // another address: the channel is off
    const till = Date.parse(r.headers.get('expires') ?? ''), at = till ? Math.min(t, till - EVERY) : t - 2 * MIN;
    mine = s ? { ...next(w, view(s), at, lat, lon), asked: t } : w ? { ...w, asked: t } : null; if (mine) await getCache().set(KEY, mine, { ttl: 6 * 3600, name: 'how much the picture of the stream changes' }).catch(() => {});
  } catch (e) { console.warn('picture', e); }
}
