// The map library builds its drawing programs at the moment it first needs them, one after another, and the page stands still meanwhile:
// over a second at the start, up to three seconds when the 3D ground comes on, and again close to the ground, where the globe turns into a flat map.
// Here the graphics card builds them beside the page and the library takes them ready-made. At the start a layer simply appears as soon as its
// programs are there; what the 3D ground and the flat map need is built beforehand.
import type { Map as MlMap } from 'maplibre-gl';
import { held, under, untouched } from '../core/device.ts';
import { lean } from './lean.ts';

/** how a projection bends the ground: the code it adds to every program */
interface Bend { readonly name: string; readonly define: string; readonly prelude: unknown }
interface Kind { name: string; programConfiguration?: unknown; projectionShaderVariant: Bend; showOverdrawInspector: boolean; useTerrain: boolean; defines: string[]; /** it is rehearsed after this one */ like?: Kind }
interface Shelf { getProgram(k: Kind): object }
interface Painter { programCache: Shelf; context: { gl: WebGL2RenderingContext }; renderLayer(painter: unknown, tiles: unknown, layer: { id: string }, ...rest: unknown[]): void }
interface Shape { shaderVariantName: string; shaderDefine: string; shaderPreludeCode: unknown }
interface Land { getRenderableTiles(): { tileID: unknown }[]; releaseRTT(tile: unknown): void }
interface Inside { painter: Painter; terrain?: { tileManager: Land } | null; triggerRepaint(): void; style: { _layers?: Record<string, object>; projection?: Shape & { _mercatorProjection?: Shape; _verticalPerspectiveProjection?: Shape } } }
/** the map as it is now, flat, or round like the planet: each of them needs programs of its own */
export type Form = 'now' | 'flat' | 'round';
/** a program that was given to the graphics card, nobody waits for it */
interface Making { k: Kind; p: WebGLProgram; shaders: WebGLShader[]; at: number; /** nobody misses it yet: its first drawing waits until nobody moves the map */ late?: boolean }

export const DONE = 0x91b1; // COMPLETION_STATUS of KHR_parallel_shader_compile
/** ms: a program is not asked for right after it was started, the card would have to work off its whole queue first and the page would wait */
export const YOUNG = 24;
/** a card that has not said «ready» by then is simply waited for, as the library does; under the 3D scene nobody sees the map and it has all the time */
export const patience = (): number => (under() ? 6e4 : 6e3);
const LATER = new Error('built beside the page');
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** what these draw is kept and used again later, so it has to be there the first time: the library waits for them as before */
const KEPT = /prepare|heatmap|terrain|collision|error|composite/i;
/** these the planet does without */
const NEAR = /heatmap|terrain|collision|error|composite|fog/i;
/** and these only the planet has: the air around it and its depth */
const ROUND = /^(depth|atmosphere)$/;
/** the ground itself: without it the screen would be empty for a moment */
const GROUND = /^(raster|background)/;
/** layers that get their content some seconds after the map */
const LATE = new Set(['temps']);
/** these draw the same with hills and without, though the library would build them once more for the hills */
const LEVEL = /^(background|clippingMask|fill|fillOutline|fillPattern|raster|hillshade|sky)$/;
/** what the library gets instead of a program that is not ready: it draws nothing */
const BLANK = { failedToCreate: true, draw(): void {} };
const idOf = (k: Kind): string => [k.name, (k.programConfiguration as { cacheKey?: string } | null)?.cacheKey, k.projectionShaderVariant.name, k.useTerrain, k.showOverdrawInspector, k.defines.join()].join('|');
/** the same drawing on every kind of ground */
const family = (k: Kind): string => (ROUND.test(k.name) ? 'background||' : [k.name, (k.programConfiguration as { cacheKey?: string } | null)?.cacheKey, k.defines.join()].join('|')), of = (p: object): WebGLProgram | undefined => (p as { program?: WebGLProgram }).program;

export class Programs {
  private map: Inside;
  private shelf: Shelf | null = null;
  private get: (k: Kind) => object = () => ({});
  private known = new Set<object>();
  private seen: Kind[] = [];
  private gl: WebGL2RenderingContext | null = null;
  /** launch: the program is started and not waited for; hand: the library gets this one instead of a new one */
  private launch: { p: WebGLProgram | null; shaders: WebGLShader[] } | null = null;
  private hand: WebGLProgram | null = null;
  private busy: Promise<void> = Promise.resolve();
  /** can the card say when a program is ready */
  private quick = false;
  private ready = new Set<string>();
  private making = new Map<string, Making>();
  /** which programs a layer has drawn with: what was on the screen once never blinks */
  private drawn = new Map<string, Set<string>>();
  private names = new Set<string>(); private at = '';
  private timer = 0;
  /** programs that have not drawn anything yet, by what they draw, and what each used program draws */
  private fresh = new Map<string, WebGLProgram[]>();
  private kin = new Map<WebGLProgram, string>();

  constructor(map: MlMap) { this.map = map as unknown as Inside; this.watch(); }
  /** some layers are not on the screen yet, their programs are in the making */
  get pending(): boolean { return this.making.size > 0; }

  /** Remembers which programs the map uses. After the graphics card was away the library starts with an empty shelf, then so do we. */
  watch(): void {
    const painter = this.map.painter, { programCache: shelf, context: { gl } } = painter;
    if (shelf === this.shelf) return;
    this.shelf = shelf; this.known.clear(); this.fresh.clear(); this.kin.clear(); this.seen = []; this.ready.clear(); this.making.clear(); this.drawn.clear(); this.names = new Set(); this.slope = null;
    this.quick = !!gl.getExtension('KHR_parallel_shader_compile');
    const get = (this.get = shelf.getProgram.bind(shelf)), draw = painter.renderLayer;
    shelf.getProgram = (all) => {
      const k = this.one(all);
      if (!this.names.has(k.name)) { if (!this.can(k)) return BLANK; this.names.add(k.name); }
      const p = get(k); if (!this.known.has(p)) { this.known.add(p); const own = of(p); if (own) this.kin.set(own, family(k)); this.seen.push({ ...k }); this.ready.add(idOf(k)); if (k.projectionShaderVariant.name === 'globe' && !k.useTerrain && !ROUND.test(k.name)) this.twin(); } return p;
    };
    painter.renderLayer = (...a) => {
      lean(a[4]); this.turned();
      const was = this.names, at = this.at, id = a[2].id; let names = this.drawn.get(id); if (!names) this.drawn.set(id, names = new Set());
      this.names = names; this.at = id; try { draw.apply(painter, a); } finally { this.names = was; this.at = at; }
    };
    if (gl === this.gl) return;
    this.gl = gl;
    const make = gl.createProgram.bind(gl), shader = gl.createShader.bind(gl), ask = gl.getProgramParameter.bind(gl);
    gl.createProgram = () => { if (this.hand) return this.hand; const p = make(); if (this.launch) this.launch.p = p; return p; };
    gl.createShader = (t) => { if (this.hand) return {} as WebGLShader; const s = shader(t); if (this.launch && s) this.launch.shaders.push(s); return s; };
    gl.getProgramParameter = (p: WebGLProgram, what: number) => { if (this.launch) throw LATER; return ask(p, what); };
    for (const f of ['shaderSource', 'compileShader', 'attachShader', 'linkProgram', 'deleteShader'] as const) {
      const real = (gl[f] as (...a: unknown[]) => void).bind(gl);
      (gl as unknown as Record<string, unknown>)[f] = (...a: unknown[]) => { if (!this.hand) real(...a); };
    }
  }

  /** The map has become round or flat, or its hills came or went: now every layer needs another program. In the first seconds many are not built yet, and the page would stand still for one and a half seconds.
   *  So lines and names come a moment later then, only the ground is waited for. */
  private turned(): void {
    const s = this.map.style, now = `${s.projection?.shaderVariantName}${!!this.map.terrain}`; if (now === this.form) return; this.form = now;
    for (const n of this.drawn.values()) for (const k of n) if (!GROUND.test(k)) n.delete(k);
  }
  private form = '';
  /** The program that does the same work and is there already. How steep the land is, the library works out for each tile in a picture of its own: that does not depend on the shape of the map at all. */
  private one(k: Kind): Kind { return k.name === 'hillshadePrepare' ? (this.slope ??= { ...k }) : (k.useTerrain &&= !LEVEL.test(k.name), k); } // k is new for every call, so it may be changed
  private slope: Kind | null = null;
  /** Can this be drawn now? What nobody has built yet is started here and comes a moment later. On the 3D ground pictures of the tiles are kept, there the map waits. */
  private can(k: Kind): boolean {
    if (!this.quick || this.map.terrain || k.useTerrain || KEPT.test(k.name)) return true;
    const id = idOf(k); if (this.ready.has(id)) return true;
    if (this.making.has(id)) return false;
    const m = this.start(k); if (!m) return true;
    m.late = LATE.has(this.at); this.making.set(id, m); this.look();
    return false;
  }
  /** Gives a program to the graphics card without waiting for it; null: the library has it already. */
  private start(k: Kind): Making | null {
    const l: { p: WebGLProgram | null; shaders: WebGLShader[] } = (this.launch = { p: null, shaders: [] });
    try { this.get(k); } catch (e) { if (e !== LATER) throw e; if (l.p) return { k: { ...k }, p: l.p, shaders: l.shaders, at: performance.now() }; } finally { this.launch = null; }
    return null;
  }
  /** The library puts the finished program on its shelf. */
  private take(m: Making): void {
    this.hand = m.p;
    try { this.get(m.k); } catch { /* the library builds this one itself */ } finally { this.hand = null; }
    m.shaders.forEach((s) => this.gl!.deleteShader(s)); this.ready.add(idOf(m.k));
  }
  private done(m: Making): boolean { return !!this.gl!.getProgramParameter(m.p, DONE) || performance.now() - m.at > patience(); }
  /** Asks the card now and then what is ready, and the map is drawn again. */
  private look(): void {
    this.timer ||= window.setTimeout(() => {
      this.timer = 0; if (this.gl!.isContextLost()) { this.making.clear(); return; }
      // one at a time: the first drawing with each of them takes the card a moment too
      for (const [id, m] of this.making) if (!(m.late && held()) && this.done(m)) { this.making.delete(id); this.take(m); this.map.triggerRepaint(); break; }
      if (this.making.size) this.look();
    }, 24);
  }

  /** On the way down from the planet the map becomes flat in the middle of the flight: whatever is drawn on the ball gets its program for the flat map at once. */
  private twin(): void { this.soon ||= window.setTimeout(() => { this.soon = 0; void this.prepare(false, 'flat'); }, 60); }
  private soon = 0;
  /** The round ground, for the program of the planet. */
  round(): { variantName: string; vertexShaderPrelude: string; define: string } | null {
    const s = this.map.style?.projection?._verticalPerspectiveProjection; if (!s) return null;
    return { variantName: s.shaderVariantName, define: s.shaderDefine, vertexShaderPrelude: `const float PI = 3.141592653589793;\nuniform mat4 u_projection_matrix;\n${(s.shaderPreludeCode as { vertexSource: string }).vertexSource}` };
  }
  /** Builds what the map will need, with or without the 3D ground. */
  prepare(ground: boolean, form: Form): Promise<void> { return (this.busy = this.busy.then(() => this.build(ground, form)).catch((e) => { console.warn(e); })); }
  private async build(ground: boolean, form: Form): Promise<void> {
    this.watch();
    const gl = this.gl!, shelf = this.shelf, now = this.map.style?.projection, near = form === 'flat' ? now?._mercatorProjection : form === 'round' ? now?._verticalPerspectiveProjection : now;
    if (!near || gl.isContextLost()) return;
    const bend: Bend = { name: near.shaderVariantName, define: near.shaderDefine, prelude: near.shaderPreludeCode }, kinds = new Map<string, Kind>();
    const add = (all: Kind): void => { const k = this.one(all); kinds.set(idOf(k), k); };
    for (const k of [...this.seen, ...this.coming()]) if (form === 'round' ? !NEAR.test(k.name) : !ROUND.test(k.name) || bend.name === 'globe') add({ ...k, useTerrain: ground, projectionShaderVariant: k.projectionShaderVariant.name === 'mercator' && form === 'now' ? k.projectionShaderVariant : bend });
    if (form === 'round') for (const name of ['depth', 'atmosphere']) add({ name, projectionShaderVariant: bend, showOverdrawInspector: false, useTerrain: false, defines: [] });
    if (ground) for (const name of ['terrain', 'terrainDepth']) add({ name, projectionShaderVariant: bend, showOverdrawInspector: false, useTerrain: true, defines: [] });
    const todo: Making[] = [];
    // two at a time: the graphics card works through them beside the page, but it draws nothing while it takes a new one
    for (const k of kinds.values()) { const m = this.start(k); if (m && todo.push(m) % 2 === 0) { if (!document.hidden) await wait(20); await untouched(); } if (gl.isContextLost()) return; }
    if (!todo.length) return;
    if (!this.quick) await wait(900);
    while (this.quick && !gl.isContextLost() && todo.some((m) => !this.done(m))) await wait(50);
    if (gl.isContextLost() || shelf !== this.map.painter.programCache) return;
    for (const m of todo) { this.take(m); const p = of(this.get(m.k)), f = family(m.k.like ?? m.k); if (p && !/^terrain/.test(m.k.name)) { const l = this.fresh.get(f); if (l) l.push(p); else this.fresh.set(f, [p]); } }
    await this.rehearse();
  }
  /** The temperatures along the way are seldom in sight at the start and their colour goes by the value, and the yellow line of the replay is not there before somebody takes hold of him: both need a program of their own.
   *  They are made after the library's description of the layer. */
  private coming(): Kind[] {
    const made = (id: string, after: string, name: string, own: (p: string) => boolean): Kind[] => {
      const layer = this.map.style._layers?.[id], like = this.seen.find((k) => k.name === after), C = like?.programConfiguration?.constructor as (new (layer: object, zoom: number, own: (p: string) => boolean) => object) | undefined;
      return layer && C ? [{ ...like!, like, name, programConfiguration: new C(layer, 8, own) }] : [];
    };
    return [...made('temps', 'symbolSDF', 'symbolSDF', (p) => p.startsWith('text')), ...made('ghost', 'line', 'lineGradient', () => true)];
  }
  /** A program is only finished when something is drawn with it for the first time, and the map stands still for that. So every new one draws a single point in the corner beforehand,
   *  one after another, each right after the map has drawn the same thing in its usual way: then all it depends on is the same. */
  private async rehearse(): Promise<void> {
    const gl = this.gl!, own = gl as unknown as { drawElements?: unknown }; if (!this.fresh.size || 'drawElements' in Object.getOwnPropertyDescriptors(gl)) return;
    const real = WebGL2RenderingContext.prototype.drawElements; let last = 0, idle = 0;
    gl.drawElements = (mode, n, type, from) => {
      real.call(gl, mode, n, type, from); const t = performance.now(); if (t - last < 80 || held()) return;
      const now = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, f = now && this.kin.get(now), l = f ? this.fresh.get(f) : null; if (!l) return; last = t;
      const p = l.pop()!; idle = 0; if (!l.length) this.fresh.delete(f!);
      gl.useProgram(p); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); real.call(gl, mode, Math.min(n, mode === gl.TRIANGLES ? 3 : 2), type, from); gl.disable(gl.SCISSOR_TEST); gl.useProgram(now);
    };
    try { for (let i = 0; i < 40 && idle++ < 9 && this.fresh.size && !under() && !gl.isContextLost(); i++) { this.anew(i); this.map.triggerRepaint(); await wait(100); await untouched(); } } finally { delete own.drawElements; if (!under()) this.fresh.clear(); } // what is not in the picture now has nothing to follow
  }
  /** On the 3D ground the painted layers are kept as pictures of the land and nobody draws them while the map is at rest. So one piece of land after another is painted anew, then they have something to follow. */
  private anew(i: number): void { const land = this.map.terrain?.tileManager, l = land?.getRenderableTiles() ?? []; if (l.length) land!.releaseRTT(l[i % l.length].tileID); }
  /** The map is in sight again: the rest of the rehearsal. */
  again(): void { if (this.fresh.size) this.busy = this.busy.then(() => this.rehearse()).catch((e) => { console.warn(e); }); }
}
