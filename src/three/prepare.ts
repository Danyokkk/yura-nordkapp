// Hands programs and pictures to the graphics card in small portions before they are seen for the first time. Neither the page nor the first picture has to stop for them.
import { BackSide, DoubleSide, FrontSide, MeshDepthMaterial, WebGLRenderTarget, type Camera, type InstancedMesh, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Scene, type ShaderMaterial, type Side, type Texture } from 'three';
import { held, task, under, untouched } from '../core/device.ts';
import { alive, gl, life } from './gl.ts';

interface Program { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown; /** taken away as soon as nobody needs it any more */ program?: unknown }
interface How {
  /** the scene whose light and fog count, when the thing itself is not in it yet */
  scene?: Scene;
  /** sets what a program depends on (screen or picture, which lamp throws shadows) and takes it back */
  as?: As;
  /** not needed now */
  skip?: (o: Object3D) => boolean;
  /** somebody is already watching: so many ms of rest between two portions */
  gap?: number;
}
/** sets a state, does something in it and takes it back; key: names the state, then nothing is asked for twice in it */
export type As = ((f: () => void) => void) & { key?: string };
export { task };
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** ms of work without a break, and programs in the making at the same time: more of them would fill the queue to the card and stop the page */
const PORTION = 7, AT_ONCE = 8;

const OTHER: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };
/** The material three.js itself makes for the shadow of this one (WebGLShadowMap, getDepthMaterial): with the same settings it later finds the finished program. */
const shadows = new Map<string, MeshDepthMaterial>();
function shadowOf(m: MeshStandardMaterial): MeshDepthMaterial {
  const side = m.shadowSide ?? OTHER[m.side], cut = m.alphaToCoverage ? 0.5 : m.alphaTest, key = [side, m.map?.channel, m.alphaMap?.channel, cut > 0].join(); let d = shadows.get(key);
  if (!d) { shadows.set(key, (d = new MeshDepthMaterial())); d.side = side; d.map = m.map ?? null; d.alphaMap = m.alphaMap ?? null; d.alphaTest = cut; } return d;
}
let elsewhere: WebGLRenderTarget | null = null;
/** what the card has learned already: the program of a material in a state of the scene */
let learned = new WeakMap<Material, Map<string, Program>>(), known = 0;
/** when a program was given to the card. Asked in the same moment it would have to answer everything before it first, and the page would wait */
const born = new WeakMap<Program, number>(), YOUNG = 24, ready = (p: Program): boolean => !p.program || (performance.now() - (born.get(p) ?? 0) > YOUNG && p.isReady()); // one that is gone would never be ready

/** A phone may take the graphics away in the middle of it. What was asked for is never answered then: when they are back it begins again. */
export async function prepare(root: Object3D, cam: Camera, how: How = {}): Promise<void> {
  for (let n = 0; n < 5; n++) {
    const r = gl(); await alive(); const was = life, gone = (): boolean => life !== was || r.getContext().isContextLost(); let bad: unknown = null;
    if (known !== was) { known = was; learned = new WeakMap(); }
    try { await teach(root, cam, how, gone); } catch (e) { bad = e; }
    if (!gone()) { if (bad) throw bad; return; }
    await wait(60); // the news of it may still be on its way
  }
}
async function teach(root: Object3D, cam: Camera, { scene = root as Scene, as = (f) => f(), skip = () => false, gap = 0 }: How, gone: () => boolean): Promise<void> {
  const r = gl(), list: Mesh[] = [], seen = new Set<string>(), pics = new Set<Texture>(), mine = new Set<Program>(); let t = performance.now(), casts = false;
  const programs = (): Program[] => (r.info.programs ?? []) as unknown as Program[], busy = (): number => programs().reduce((n, p) => n + +!ready(p), 0);
  const breathe = async (): Promise<void> => { if (performance.now() - t < PORTION) return; await (gap ? wait(gap) : untouched()); t = performance.now(); };
  const order = async (m: Mesh, mat: Material, key: string, how: (f: () => void) => void): Promise<void> => {
    if (seen.has(key)) return; seen.add(key); const props = r.properties.get(mat) as { currentProgram?: Program }, id = as.key ? [scene.uuid, !!scene.environment, as.key, mat.version, key].join() : '', had = learned.get(mat);
    if (id && props.currentProgram && had?.get(id) === props.currentProgram) return;
    while (!gone() && busy() >= AT_ONCE) { await wait(4); t = performance.now(); } if (gone()) return;
    const one = Object.create(m, { material: { value: mat }, children: { value: [] } }) as Mesh; // this thing alone, without what hangs on it
    const n = programs().length; how(() => { r.compile(one, cam, scene); }); const p = props.currentProgram; for (const q of programs().slice(n)) { mine.add(q); born.set(q, performance.now()); } if (p) { mine.add(p); if (id) learned.set(mat, (had ?? new Map<string, Program>()).set(id, p)); } await breathe();
  };
  // shadows are drawn into a picture of their own, without fog
  const shade = (f: () => void): void => as(() => { const was = r.getRenderTarget(), fog = scene.fog; r.setRenderTarget(elsewhere ??= new WebGLRenderTarget(1, 1)); scene.fog = null; try { f(); } finally { scene.fog = fog; r.setRenderTarget(was); } });
  const walk = (o: Object3D): void => { if (skip(o)) return; if ((o as Mesh).material && (o as Mesh).geometry) list.push(o as Mesh); o.children.forEach(walk); };
  walk(root); as(() => scene.traverseVisible((o) => { if ((o as { isLight?: boolean }).isLight && o.castShadow) casts = true; }));
  for (const m of list) for (const mat of [m.material].flat()) {
    if (gone()) return; const kind = [m.type, !!(m as InstancedMesh).instanceColor, Object.keys(m.geometry.attributes), Object.keys(m.geometry.morphAttributes)].join('|');
    await order(m, mat, mat.uuid + kind, as);
    if (casts && m.castShadow) { const d = (m.customDepthMaterial as MeshDepthMaterial | undefined) ?? shadowOf(mat as MeshStandardMaterial); await order(m, d, ['shadow', kind, d.side, d.map?.channel, d.alphaMap?.channel, d.alphaTest > 0, m.customDepthMaterial?.uuid].join('|'), shade); }
    const more = (r.properties.get(mat) as { uniforms?: ShaderMaterial['uniforms'] }).uniforms ?? {}; // also what a changed shader brings with it
    for (const v of [...Object.values(mat), ...Object.values({ ...(mat as ShaderMaterial).uniforms, ...more }).flatMap((u) => u?.value)] as (Texture & { isRenderTargetTexture?: boolean; isCubeTexture?: boolean; isDepthTexture?: boolean } | null)[]) {
      if (v?.isTexture && v.version > 0 && v.image && (v.image as HTMLImageElement).complete !== false && !v.isRenderTargetTexture && !v.isCubeTexture && !v.isDepthTexture) pics.add(v);
    }
  }
  while (!gone() && [...mine].some((p) => !ready(p))) await wait(6); // what others have asked for meanwhile is not waited for
  t = performance.now();
  // Asks the card once per program; otherwise the first picture does all of it. Six at a time: only the first question waits for what else is in the queue
  let n = 0; for (const p of mine) { if (gone()) return; if (!p.program) continue; p.getUniforms(); p.getAttributes(); if (++n % 6 === 0) await breathe(); }
  for (const p of pics) { if (gone()) return; r.initTexture(p); await breathe(); }
}

/** The card has done everything it was given. */
async function finished(g: WebGL2RenderingContext): Promise<void> {
  const s = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); if (!s) return;
  for (let i = 0; i < 80 && !document.hidden /* nobody looks: there a timer takes a second, and nothing has to be smooth */ && !g.isContextLost() && g.getSyncParameter(s, g.SYNC_STATUS) !== g.SIGNALED; i++) await wait(4); g.deleteSync(s);
}
const DRAWS = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const, FEW = 9;
/** A program is only finished when something is drawn with it for the first time. With all of them in one picture the card stands still for a quarter of a second, and the map with it.
 *  So the picture is drawn before anybody sees it, each time with a few new programs more, and every time the card finishes first. Under a finger they come singly: a step that small is not felt. */
export async function rehearse(draw: () => void): Promise<void> {
  const g = gl().getContext() as WebGL2RenderingContext, own = g as unknown as Record<string, unknown>, real = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => void>, met = new Set<unknown>();
  for (let more = true; more && !under() && !g.isContextLost(); await finished(g), await (held() ? wait(30) : task())) {
    let left = held() ? 1 : FEW; more = false;
    const may = (): boolean => { const p: unknown = g.getParameter(g.CURRENT_PROGRAM); if (met.has(p)) return true; if (!left) { more = true; return false; } left--; met.add(p); return true; };
    for (const f of DRAWS) own[f] = (...a: unknown[]): void => { if (may()) real[f].apply(g, a); };
    try { draw(); } finally { for (const f of DRAWS) delete own[f]; }
  }
}
