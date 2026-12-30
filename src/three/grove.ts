// The trees of the north along the real road, see trees.ts: their cloth of light, frost and wind.
import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RGBAFormat, SRGBColorSpace, UnsignedByteType, type IUniform, type Vector3 } from 'three';
import { askTrees } from './beside.ts';
import { noiseTex } from './noise.ts';
import { lying } from './thaw.ts';
import { N, SIZE, TREES, unit, type Cell, type Kind, type Shape } from './trees.ts';

export type { Kind } from './trees.ts';
const solid = (s: Shape): BufferGeometry => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(s.pos, 3)); g.setAttribute('normal', new BufferAttribute(s.nor, 3)); g.setAttribute('uv', new BufferAttribute(s.uv, 2)); g.setIndex(new BufferAttribute(s.ix, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
/** two pictures that cross, one metre wide and high; which tree they show comes with each of them */
function sheets(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ix: number[] = [];
  for (const [a, b] of [[1, 0], [0, 1]]) { const o = pos.length / 3; for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x * a, y, x * b); nor.push(...unit([x * a * 1.3, 0.55 + 0.6 * y, x * b * 1.3])); uv.push(x + 0.5, 1 - y); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(ix); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- material
/** cut: for the pictures in the distance: x, z and radius of the circle in which full models stand */
function material(map: DataTexture, sway: IUniform<number>, cut?: IUniform<Vector3>): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ map, roughness: 0.92, side: DoubleSide, alphaTest: 0.4 }); mat.alphaToCoverage = true; mat.userData.windy = true;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSway: sway, uLoad: lying.load, uN: { value: noiseTex() }, ...(cut ? { uCut: cut } : {}) });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uSway; varying vec2 vTree; ${cut ? 'attribute vec4 aCell; uniform vec3 uCut;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${cut ? 'vMapUv = aCell.xy + uv * aCell.zw;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vTree = vec2(0.);
#ifdef USE_INSTANCING
{ vTree = instanceMatrix[3].xz * .37; float ph = instanceMatrix[3].x * .7 + instanceMatrix[3].z * .37, y = position.y${cut ? ' * 7.' : ''}, k = y * y * .0014${cut ? ' / max(.5, length(instanceMatrix[0].xyz))' : ''}; transformed.x += sin(uSway + ph) * k; transformed.z += cos(uSway * .83 + ph * 1.7) * k * .7; }
#endif`)
      .replace('#include <project_vertex>', `${cut ? '#ifdef USE_INSTANCING\nif (distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.)).xz, uCut.xy) < uCut.z) transformed *= 0.; // a full model stands here\n#endif\n' : ''}#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTree; uniform float uLoad; uniform sampler2D uN;')
      .replace('#include <map_fragment>', `
{ vec4 t = texture2D(map, vMapUv); vec2 q = vMapUv + vTree; float l = dot(t.rgb, vec3(.3, .59, .11));
  if (vMapUv.x > .76 && vMapUv.y > .5) { t.a = 1.; t.rgb = mix(t.rgb, vec3(.80, .84, .90), smoothstep(.55, .95, uLoad * (.3 + .9 * texture2D(uN, q * vec2(5., 2.)).r)) * (vMapUv.x > .85 ? .34 : .5)); } // snow the wind has pressed against the stem
  else {
    vec2 e = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * ${N}.; t.a = min(1., t.a * (1.15 + .22 * max(0., log2(max(e.x, e.y)))) * (1. + .35 * uLoad)); // thin twigs stay visible far away
    if (vMapUv.x < .5) t.rgb = mix(t.rgb, vec3(.50, .53, .58), clamp(uLoad * (.15 + .95 * texture2D(uN, q * vec2(2.3, 1.9)).r), 0., .8)); // frost and snow on the twigs of the birch
    else { float m = texture2D(uN, q * vec2(9., 7.)).r * .6 + texture2D(uN, q * vec2(31., 23.)).g * .4; t.rgb = mix(t.rgb, vec3(.62, .66, .72), smoothstep(-.12, .12, uLoad * 1.05 - .12 - m) * (.12 + .84 * smoothstep(.016, .085, l))); } // the pine carries it in lumps, on the needles that look up
  }
  diffuseColor *= t; }`)
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .07) discard;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection; // a crown is lit the same from both sides of the picture');
  };
  mat.customProgramCacheKey = () => (cut ? 'grove-far' : 'grove'); return mat;
}

export interface Grove { near: Record<Kind, BufferGeometry>; mat: MeshStandardMaterial; sheets: BufferGeometry; far: (cut: IUniform<Vector3>) => MeshStandardMaterial }
let made: Promise<Grove> | null = null;
/** Grown once, beside the page. */
export const grove = (sway: IUniform<number>): Promise<Grove> => (made ??= plant(sway));
/** the place of a tree in the picture, for each one in the distance: u, v, width, height; and its width and height in metres */
export function sheet(k: Kind, second: boolean): { cell: Cell; w: number; h: number } { const c = TREES[k][+second]; return { cell: [c[0] / N, c[1] / N, c[2] / N, c[3] / N], w: SIZE[k][0], h: SIZE[k][1] }; }
async function plant(sway: IUniform<number>): Promise<Grove> {
  const t = await askTrees(), near = { birch: solid(t.near.birch), bush: solid(t.near.bush), pine: solid(t.near.pine) };
  const map = new DataTexture(t.px, N, N, RGBAFormat, UnsignedByteType); map.colorSpace = SRGBColorSpace; map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  return { near, mat: material(map, sway), sheets: sheets(), far: (cut) => material(map, sway, cut) };
}
