// Hands programs and pictures to the graphics card in small portions before they are seen for the first time. Neither the page nor the first picture has to stop for them.
import { BackSide, DoubleSide, FrontSide, MeshDepthMaterial, WebGLRenderTarget, type Camera, type InstancedMesh, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Scene, type ShaderMaterial, type Side, type Texture } from 'three';
import { gl } from './gl.ts';

interface Program { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown }
interface How {
  /** the scene whose light and fog count, when the thing itself is not in it yet */
  scene?: Scene;
  /** sets what a program depends on (screen or picture, which lamp throws shadows) and takes it back */
  as?: (f: () => void) => void;
  /** not needed now */
  skip?: (o: Object3D) => boolean;
  /** somebody is already watching: so many ms of rest between two portions */
  gap?: number;
}
/** the next task of the page; a timer would take a second in a tab nobody looks at */
export const task = (): Promise<void> => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** ms of work without a break, and programs in the making at the same time: more of them would fill the queue to the card and stop the page */
const PORTION = 7, AT_ONCE = 8;

const OTHER: Record<Side, Side> = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide };
/** The material three.js itself makes for the shadow of this one (WebGLShadowMap, getDepthMaterial): with the same settings it later finds the finished program. */
function shadowOf(m: MeshStandardMaterial): MeshDepthMaterial {
  const d = new MeshDepthMaterial(); d.side = m.shadowSide ?? OTHER[m.side]; d.map = m.map ?? null; d.alphaMap = m.alphaMap ?? null; d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest; return d;
}
let elsewhere: WebGLRenderTarget | null = null;

export async function prepare(root: Object3D, cam: Camera, { scene = root as Scene, as = (f) => f(), skip = () => false, gap = 0 }: How = {}): Promise<void> {
  const r = gl(), list: Mesh[] = [], seen = new Set<string>(), pics = new Set<Texture>(); let t = performance.now(), casts = false;
  const programs = (): Program[] => (r.info.programs ?? []) as unknown as Program[], busy = (): number => programs().reduce((n, p) => n + +!p.isReady(), 0);
  const breathe = async (): Promise<void> => { if (performance.now() - t < PORTION) return; await (gap ? wait(gap) : task()); t = performance.now(); };
  const order = async (m: Mesh, mat: Material, key: string, how: (f: () => void) => void): Promise<void> => {
    if (seen.has(key)) return; seen.add(key);
    while (busy() >= AT_ONCE) { await wait(4); t = performance.now(); }
    const one = Object.create(m, { material: { value: mat }, children: { value: [] } }) as Mesh; // this thing alone, without what hangs on it
    how(() => { r.compile(one, cam, scene); }); await breathe();
  };
  // shadows are drawn into a picture of their own, without fog
  const shade = (f: () => void): void => as(() => { const was = r.getRenderTarget(), fog = scene.fog; r.setRenderTarget(elsewhere ??= new WebGLRenderTarget(1, 1)); scene.fog = null; try { f(); } finally { scene.fog = fog; r.setRenderTarget(was); } });
  const walk = (o: Object3D): void => { if (skip(o)) return; if ((o as Mesh).material && (o as Mesh).geometry) list.push(o as Mesh); o.children.forEach(walk); };
  walk(root); as(() => scene.traverseVisible((o) => { if ((o as { isLight?: boolean }).isLight && o.castShadow) casts = true; }));
  for (const m of list) for (const mat of [m.material].flat()) {
    const kind = [m.type, !!(m as InstancedMesh).instanceColor, Object.keys(m.geometry.attributes), Object.keys(m.geometry.morphAttributes)].join('|');
    await order(m, mat, mat.uuid + kind, as);
    if (casts && m.castShadow) { const d = (m.customDepthMaterial as MeshDepthMaterial | undefined) ?? shadowOf(mat as MeshStandardMaterial); await order(m, d, ['shadow', kind, d.side, d.map?.channel, d.alphaMap?.channel, d.alphaTest > 0, m.customDepthMaterial?.uuid].join('|'), shade); }
    for (const v of [...Object.values(mat), ...Object.values((mat as ShaderMaterial).uniforms ?? {}).map((u) => u.value)] as (Texture & { isRenderTargetTexture?: boolean; isCubeTexture?: boolean } | null)[]) {
      if (v?.isTexture && v.version > 0 && v.image && (v.image as HTMLImageElement).complete !== false && !v.isRenderTargetTexture && !v.isCubeTexture) pics.add(v);
    }
  }
  while (busy()) await wait(6);
  t = performance.now();
  // Asks the card once per program; otherwise the first picture does all of it. Six at a time: only the first question waits for what else is in the queue
  let n = 0; for (const p of [...programs()]) { p.getUniforms(); p.getAttributes(); if (++n % 6 === 0) await breathe(); }
  for (const p of pics) { r.initTexture(p); await breathe(); }
}
