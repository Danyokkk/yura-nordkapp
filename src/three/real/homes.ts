// Real houses: their outlines come from the map, walls, roofs and windows are drawn the way people build in the north.
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, Vector4 } from 'three';
import { EDGE, raw } from '../../core/houses.ts';
import type { House } from '../../data/ways.ts';
import { noiseTex } from '../noise.ts';
import { lying } from '../thaw.ts';
import type { Cover } from './cover.ts';
import { FRONT, ROOF } from './front.ts';
import { PARS, type RealU } from './look.ts';

/** how dark it is; the house he sits in: its place in the block that is drawn and how far its corners reach */
export const homeU = { uDark: { value: 0 }, /** how many people are still awake, 0..1 */ uAwake: { value: 1 }, uTown: { value: 0 }, uHost: { value: new Vector4() } };
/** One shape out of all houses of a block. */
export function build(list: House[], height: (x: number, z: number) => number, x0: number, z0: number): BufferGeometry | null {
  const { P, Q, U, C, W, D, ix } = raw(list, height, x0, z0); if (!ix.length) return null;
  const g = new BufferGeometry(); for (const [k, v, n] of [['position', P, 3], ['normal', Q, 3], ['uv', U, 2], ['color', C, 3], ['aWall', W, 4], ['aDoor', D, 1]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(v), n)); g.setIndex(ix); g.computeBoundingSphere(); return g;
}
/** Large flat roofs show themselves on the satellite picture. */
export function homeMat(cover: Cover, u: RealU): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }); m.customProgramCacheKey = () => 'homes';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, homeU, cover.u, { uSeat: u.uSeat, uDepth: lying.depth, uN: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWall; attribute float aDoor; varying vec4 vWall; varying vec2 vAt; varying float vUp, vHost, vDoor; varying vec2 vMap; uniform vec4 uHost; uniform vec3 uSeat; uniform float uDepth;').replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aWall.w > .5 && aWall.w < 1.5 || aWall.w > 2.1 && aWall.w < 2.3 && uv.y > .1) transformed.y += min(.34, uDepth * .45); // the snow on the roof\nvWall = aWall; vDoor = aDoor; vAt = uv; vUp = normal.y; vec2 wXZ = (modelMatrix * vec4(position, 1.)).xz; vHost = uHost.w * step(length(wXZ - uHost.xy), uHost.z); vMap = uSeat.xy + vec2(wXZ.x * cos(uSeat.z) - wXZ.y * sin(uSeat.z), wXZ.x * sin(uSeat.z) + wXZ.y * cos(uSeat.z));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vWall; varying vec2 vAt; varying float vUp, vHost, vDoor; varying vec2 vMap; uniform float uDark, uDepth, uAwake;\n#define AWAKE uAwake\n uniform sampler2D uN;' + PARS + ' vec3 gLit = vec3(0.); float gGlass = 0.;' + FRONT + ROOF)
      .replace('#include <color_fragment>', `
{ vec2 mx = dFdx(vMap), my = dFdy(vMap); vec3 c = vColor.rgb; float n = texture2D(uN, vAt * .13 + vWall.z * 7.).r, soft = length(fwidth(vAt)), lift = min(.34, uDepth * .45);
  if (vWall.w > 2.1 && vWall.w < 2.3) { c *= .85 + .3 * n; c = mix(c, vec3(.83, .87, .92), smoothstep(${EDGE - 0.012}, ${EDGE + 0.012}, vAt.y / ${EDGE} * (${EDGE} + lift)) * smoothstep(.02, .06, uDepth)); }
  else if (vWall.w > 1.5 && vWall.w < 2.1) { c *= .85 + .3 * n; if (vUp > .8) c = mix(c, vec3(.83, .87, .92), .75 * smoothstep(.02, .09, uDepth) * step(.1, c.r)); }
  else if (vWall.w > .5 && vWall.w < 1.5) {
    if (vUp > .98) { c *= .8 + .4 * n; float s = smoothstep(.02, .09, uDepth + (n - .5) * .06) * .93; vec3 pic, msk; float wide; covered(vMap, mx, my, pic, msk, wide); float rel = lumi(pic) / (wide + .01); c = mix(pic * .85, vec3(.83, .87, .92) * clamp(.42 + .5 * rel, .42, 1.06) * (.94 + .12 * n), s); }
    else c = roof(vAt, vWall.z, soft, n, vUp, uDepth, c); }
  else gGlass = front(vAt, vWall, vDoor, soft, n, uDark, vHost, clamp(uDepth * 5., 0., 1.), c, gLit);
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .12, gGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLit * 2.2 + diffuseColor.rgb * (vec3(1., .74, .47) * uTown * .16 + vec3(.92, .96, 1.) * vHost * .5) * exp(-max(0., vAt.y) * .3) * step(vWall.w, .5 + 3. * step(2.5, vWall.w)); // light from the street');
  };
  return m;
}
