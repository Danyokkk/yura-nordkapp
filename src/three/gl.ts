// One WebGL context for all my 3D: the small figure on the map and the big scene take turns with it.
import { BufferAttribute, CustomToneMapping, LinearFilter, LinearMipmapLinearFilter, PCFShadowMap, SRGBColorSpace, ShaderChunk, Texture, WebGLRenderer, type Object3D, type Mesh, type Material } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { lite, untouched } from '../core/device.ts';
import { nameOf, taken, urlOf, type Model } from './files.ts';

/** phones and weak machines get the light models and fewer trees and flakes */
export { lite };

/** Colour like on film: AgX keeps bright cloth from burning out, a little contrast and colour is added back. */
function filmCurve(): void {
  const k = 'tonemapping_pars_fragment', src = ShaderChunk[k], a = src.indexOf('vec3 AgXToneMapping'), b = src.indexOf('\n}', a) + 2;
  const fn = src.slice(a, b).replace('AgXToneMapping', 'CustomToneMapping').replace('color = AgXOutsetMatrix * color;', 'color = pow( max( color, vec3( 0. ) ), vec3( 1.14 ) ) * 1.045; float agxL = dot( color, vec3( .2126, .7152, .0722 ) ); color = agxL + ( color - agxL ) * 1.3; color = AgXOutsetMatrix * color;');
  ShaderChunk[k] = src.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', '') + '\n' + fn;
}

/** Soft edges of shadows. three.js takes five samples in a pattern that changes from pixel to pixel, which looks like woven cloth on skin. Here are more of them, always at the same places. */
function shadowEdge(): void {
  const n = lite ? 8 : 16, taps = Array.from({ length: n }, (_, i) => { const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963229728653; return `texture( shadowMap, vec3( shadowCoord.xy + vec2( ${(r * Math.cos(a)).toFixed(4)}, ${(r * Math.sin(a)).toFixed(4)} ) * radius, shadowCoord.z ) )`; });
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(/float phi = interleavedGradientNoise[\s\S]*?\)\s*\*\s*0\.2;/, `shadow = ( ${taps.join(' + ')} ) / ${n}.0;`);
}

/** Headlights (here the only spot lights whose light fades slowly with distance) are no cones: wide to the sides, even along the road from three metres on, weak straight down and above the horizon. */
function lowBeam(): void {
  const at = 'float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );';
  ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace(at, at + `
		if ( spotLight.decay < 1.5 ) {
			vec3 ahead = - spotLight.direction, to = - light.direction, up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz; up = normalize( up - ahead * dot( up, ahead ) );
			float down = - dot( to, up ), side = dot( to, cross( ahead, up ) );
			spotAttenuation = smoothstep( 0.0, 0.3, dot( to, ahead ) ) * exp( - 3.6 * side * side ) * ( down > 0.0 ? pow( min( 1.0, 0.1 / max( down, 0.001 ) ), 2.25 ) * ( 1.0 - smoothstep( 0.2, 0.62, down ) ) : 0.35 + 0.65 * exp( - 500.0 * down * down ) );
		}`);
}

let r: WebGLRenderer | null = null;
const back: (() => void)[] = [];
/** A phone may take the graphics memory away while the page sleeps. What was baked on the graphics card is made again here. */
export const onBack = (f: () => void): (() => void) => { back.push(f); return () => { const i = back.indexOf(f); if (i >= 0) back.splice(i, 1); }; };
/** grows each time the graphics card has forgotten everything */
export let life = 0;
let away = false; const waits: (() => void)[] = [];
/** Resolves when the graphics are there. A phone that keeps them for itself is not waited for without end. */
export const alive = (s = 12): Promise<void> => (away ? new Promise((ok, no) => {
  waits.push(ok); const t = setInterval(() => { if (away && (document.hidden || --s > 0)) return; clearInterval(t); if (away) no(Error('the graphics did not come back')); }, 1000); // a page nobody looks at may wait longer
}) : Promise.resolve());
export function gl(): WebGLRenderer {
  if (r) return r;
  filmCurve(); shadowEdge(); lowBeam();
  r = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance', stencil: false });
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = CustomToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = PCFShadowMap;
  r.setClearColor(0, 0);
  r.debug.checkShaderErrors = import.meta.env.DEV; // each check is a question to the card that stops the page
  r.capabilities.getMaxAnisotropy(); // the same: asked now, while the card has nothing to do, and remembered
  const cv = r.domElement;
  cv.addEventListener('webglcontextlost', () => { life++; away = true; cv.style.visibility = 'hidden'; });
  cv.addEventListener('webglcontextrestored', () => setTimeout(() => {
    if (r!.getContext().isContextLost()) return; // gone again already
    away = false; for (const f of [...back]) try { f(); } catch (e) { console.warn(e); } cv.style.visibility = ''; for (const f of waits.splice(0)) f();
  }));
  return r;
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map<string, Promise<GLTF>>();
/** On the road the line breaks: three tries before giving up. */
async function load(name: string): Promise<GLTF> {
  const b = await taken(name); await untouched(); if (b) try { return await loader.parseAsync(b, ''); } catch { /* broken on the way: once more from the start */ }
  const url = urlOf(name);
  for (let n = 1; ; n++) try { return await loader.loadAsync(url); } catch (e) { if (n > 2) throw e; await new Promise((r) => setTimeout(r, n * 1200)); }
}
export function model(name: string): Promise<GLTF> {
  let p = cache.get(name);
  if (!p) { p = load(name); p.catch(() => cache.delete(name)); cache.set(name, p); }
  return p;
}
/** a picture of light, decoded beside the main thread: AVIF keeps the dark walls clean, WebP is for old browsers. Several tries, the line on the road breaks. */
export async function pic(name: string, mips = true): Promise<Texture> {
  const i = new Image(); i.decoding = 'async';
  for (let n = 0; ; n++) try { i.src = `/img/station/${name}.${n ? 'webp' : 'avif'}?v=${__BUILD__}${n > 1 ? '&n=' + n : ''}`; await i.decode(); break; } catch (e) { if (n > 2) throw e; if (n) await new Promise((r) => setTimeout(r, n * 1200)); }
  const t = new Texture(i); t.flipY = false; t.anisotropy = lite ? 4 : 8; t.magFilter = LinearFilter; t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter; t.generateMipmaps = mips; t.needsUpdate = true; return t;
}
/** how such a picture is read: it holds light up to m times as bright as white */
/** `dim`: a room at night is stored as a logarithm, so that dark walls get as many steps as bright ones and no stains */
export const DEC = 'vec3 dec(sampler2D t, vec2 u, float m) { return m * pow(texture2D(t, u).rgb, vec3(2.2)); } vec3 dim(sampler2D t, vec2 u) { return (exp2(texture2D(t, u).rgb * 9.6457) - 1.) / 200.; }';

/** The light version on phones. */
export const best = (name: Model): Promise<GLTF> => model(nameOf(name));

export const meshes = (o: Object3D, f: (m: Mesh, mat: Material) => void): void => o.traverse((x) => { const m = x as Mesh; if (m.isMesh) f(m, m.material as Material); });

/** A flat plate whose UVs were lost in export: maps the picture over its bounding box, front side towards +Z. */
export function plateUv(m: Mesh): void {
  const g = m.geometry;
  if (g.getAttribute('uv')) return;
  g.computeBoundingBox();
  const b = g.boundingBox!, p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) uv.set([(p.getX(i) - b.min.x) / (b.max.x - b.min.x), 1 - (p.getY(i) - b.min.y) / (b.max.y - b.min.y)], i * 2);
  g.setAttribute('uv', new BufferAttribute(uv, 2));
}
