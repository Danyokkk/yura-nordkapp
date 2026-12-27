// The map library builds its drawing programs at the moment it first needs them, one after another, and the page stands still meanwhile:
// over a second at the start, up to three seconds when the 3D ground comes on, and again close to the ground, where the globe turns into a flat map.
// Here the graphics card builds them beside the page and the library takes them ready-made. At the start a layer simply appears as soon as its
// programs are there; what the 3D ground and the flat map need is built beforehand.
import type { Map as MlMap } from 'maplibre-gl';

/** how a projection bends the ground: the code it adds to every program */
interface Bend { readonly name: string; readonly define: string; readonly prelude: unknown }
interface Kind { name: string; programConfiguration?: unknown; projectionShaderVariant: Bend; showOverdrawInspector: boolean; useTerrain: boolean; defines: string[] }
interface Shelf { getProgram(k: Kind): object }
interface Painter { programCache: Shelf; context: { gl: WebGL2RenderingContext }; renderLayer(painter: unknown, tiles: unknown, layer: { id: string }, ...rest: unknown[]): void }
interface Inside { painter: Painter; terrain?: unknown; triggerRepaint(): void; style: { projection?: { shaderVariantName: string; shaderDefine: string; shaderPreludeCode: unknown; _mercatorProjection?: { shaderVariantName: string; shaderDefine: string; shaderPreludeCode: unknown } } } }
/** a program that was given to the graphics card, nobody waits for it */
interface Making { k: Kind; p: WebGLProgram; shaders: WebGLShader[]; at: number }

export const DONE = 0x91b1; // COMPLETION_STATUS of KHR_parallel_shader_compile
/** a card that has not said «ready» by then is simply waited for, as the library does; under the 3D scene nobody sees the map and it has all the time */
export const patience = (): number => (document.documentElement.hasAttribute('data-near') ? 6e4 : 6e3);
const LATER = new Error('built beside the page');
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** what these draw is kept and used again later, so it has to be there the first time: the library waits for them as before */
const KEPT = /prepare|heatmap|terrain|collision|error|composite/i;
/** what the library gets instead of a program that is not ready: it draws nothing */
const BLANK = { failedToCreate: true, draw(): void {} };
const idOf = (k: Kind): string => [k.name, (k.programConfiguration as { cacheKey?: string } | null)?.cacheKey, k.projectionShaderVariant.name, k.useTerrain, k.showOverdrawInspector, k.defines.join()].join('|');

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
  private names = new Set<string>();
  private timer = 0;

  constructor(map: MlMap) { this.map = map as unknown as Inside; this.watch(); }
  /** some layers are not on the screen yet, their programs are in the making */
  get pending(): boolean { return this.making.size > 0; }

  /** Remembers which programs the map uses. After the graphics card was away the library starts with an empty shelf, then so do we. */
  watch(): void {
    const painter = this.map.painter, { programCache: shelf, context: { gl } } = painter;
    if (shelf === this.shelf) return;
    this.shelf = shelf; this.known.clear(); this.seen = []; this.ready.clear(); this.making.clear(); this.drawn.clear(); this.names = new Set();
    this.quick = !!gl.getExtension('KHR_parallel_shader_compile');
    const get = (this.get = shelf.getProgram.bind(shelf)), draw = painter.renderLayer;
    shelf.getProgram = (k) => {
      if (!this.names.has(k.name)) { if (!this.can(k)) return BLANK; this.names.add(k.name); }
      const p = get(k); if (!this.known.has(p)) { this.known.add(p); this.seen.push({ ...k }); this.ready.add(idOf(k)); } return p;
    };
    painter.renderLayer = (...a) => {
      const was = this.names, id = a[2].id; let names = this.drawn.get(id); if (!names) this.drawn.set(id, names = new Set());
      this.names = names; try { draw.apply(painter, a); } finally { this.names = was; }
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

  /** Can this be drawn now? What nobody has built yet is started here and comes a moment later. On the 3D ground pictures of the tiles are kept, there the map waits. */
  private can(k: Kind): boolean {
    if (!this.quick || this.map.terrain || k.useTerrain || KEPT.test(k.name)) return true;
    const id = idOf(k); if (this.ready.has(id)) return true;
    if (this.making.has(id)) return false;
    const m = this.start(k); if (!m) return true;
    this.making.set(id, m); this.look();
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
      let n = 0; for (const [id, m] of this.making) if (this.done(m)) { this.making.delete(id); this.take(m); n++; }
      if (n) this.map.triggerRepaint();
      if (this.making.size) this.look();
    }, 24);
  }

  /** Builds what the map will need: with or without the 3D ground, bent like the globe as now or flat as close to the ground. */
  prepare(ground: boolean, flat: boolean): Promise<void> { return (this.busy = this.busy.then(() => this.build(ground, flat)).catch((e) => { console.warn(e); })); }
  private async build(ground: boolean, flat: boolean): Promise<void> {
    this.watch();
    const gl = this.gl!, shelf = this.shelf, now = this.map.style.projection, near = flat ? now?._mercatorProjection ?? null : now;
    if (!near || gl.isContextLost()) return;
    const bend: Bend = { name: near.shaderVariantName, define: near.shaderDefine, prelude: near.shaderPreludeCode }, kinds = new Map<string, Kind>();
    const add = (k: Kind): void => { kinds.set(idOf(k), k); };
    for (const k of this.seen) add({ ...k, useTerrain: ground, projectionShaderVariant: k.projectionShaderVariant.name === 'mercator' && !flat ? k.projectionShaderVariant : bend });
    if (ground) for (const name of ['terrain', 'terrainDepth']) add({ name, projectionShaderVariant: bend, showOverdrawInspector: false, useTerrain: true, defines: [] });
    const todo: Making[] = [];
    for (const k of kinds.values()) { const m = this.start(k); if (m) todo.push(m); }
    if (!todo.length) return;
    if (!this.quick) await wait(900);
    while (this.quick && !gl.isContextLost() && todo.some((m) => !this.done(m))) await wait(50);
    if (gl.isContextLost() || shelf !== this.map.painter.programCache) return;
    for (const m of todo) this.take(m);
  }
}
