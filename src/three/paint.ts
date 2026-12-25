// Colours of filling stations: the roof edge and the pumps wear the colours that the station on the map is known by. No signs, no logos.
import { Color, type MeshStandardMaterial, type Object3D } from 'three';
import { meshes } from './gl.ts';

/** name on the map: body colour, lit strip */
const PAINT: [RegExp, string, string][] = [
  [/circle\s?k/i, '#d3131f', '#f04a18'], [/st1/i, '#0b7d3b', '#1fae4a'], [/shell/i, '#f2b705', '#e2231a'], [/preem/i, '#0f7a3d', '#ffcf1a'], [/okq?8/i, '#0a3f94', '#ffd100'], [/ingo/i, '#0c55b8', '#27a3ff'], [/tanka|qstar|bilisten|uno-?x/i, '#e8b400', '#e02a1f'], [/neste/i, '#0a5fa8', '#3db64a'],
  [/abc|s-market|prisma/i, '#0e7a3f', '#ffd21f'], [/teboil/i, '#0b3f8c', '#e3242b'], [/seo/i, '#c8102e', '#ffffff'], [/orlen/i, '#c4121f', '#ff3b30'], [/yx/i, '#c61a22', '#ff5a3c'], [/esso/i, '#1a3f9c', '#e4242c'], [/q8/i, '#143c8c', '#ffcf2e'], [/\bok\b/i, '#c8102e', '#ff4a3a'],
];
export const paintOf = (name: string | null): [string, string] => { const p = PAINT.find((x) => x[0].test(name ?? '')); return p ? [p[1], p[2]] : ['#b3131b', '#f2342a']; };

const coat = { value: new Color() };
/** The pump beside him on the map: the parts marked in its colours get the paint of the station. */
export function paintPump(o: Object3D, name: string | null): void {
  coat.value.set(paintOf(name)[0]);
  meshes(o, (_, mat) => {
    const m = mat as MeshStandardMaterial; if (m.userData.coat) return; m.userData.coat = true;
    m.onBeforeCompile = (s) => { s.uniforms.uCoat = coat; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uCoat;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.a > .5 ? uCoat : vColor.rgb;'); };
    m.customProgramCacheKey = () => 'pump'; m.needsUpdate = true;
  });
}
