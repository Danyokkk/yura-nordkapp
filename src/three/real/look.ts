// The look of the real ground: the satellite picture in today's snow. Forest stays dark, fields and frozen lakes turn white, the sea stays open.
import { Vector3, Vector4, type MeshStandardMaterial } from 'three';
import { groundMat, type GroundU } from '../land.ts';
import { SNOW_M } from '../surface.ts';
import { lying } from '../thaw.ts';
import type { Cover } from './cover.ts';
import { LEVELS } from './reach.ts';

export interface RealU {
  /** 0: the bare satellite picture, as on the map; 1: today's snow */
  uWinter: { value: number };
  /** metres up to which trees of their own stand on the picture */
  uTrees: { value: number };
  /** how cold it has been: lakes are frozen, the sea is not */
  uIce: { value: number };
  /** heads of the street lamps in the scene, w: how bright; the one that is a real light has 0 */
  uPost: { value: Vector4[] };
  /** how bright the street lamps of the towns are; the house he sits in: its middle on the map, how far its corners reach, how bright its forecourt is */
  uTown: { value: number }; uHome: { value: Vector4 };
  /** where the scene stands on the map: x, z, and how far it is turned */
  uSeat: { value: Vector3 };
}
export const realU = (): RealU => ({ uWinter: { value: 1 }, uTrees: { value: 260 }, uIce: { value: 1 }, uPost: { value: Array.from({ length: 4 }, () => new Vector4()) }, uTown: { value: 0 }, uHome: { value: new Vector4() }, uSeat: { value: new Vector3() } });

export const PARS = /* glsl */ `
uniform sampler2DArray uCov; uniform vec3 uLev[${LEVELS}]; uniform float uWinter, uTrees, uIce, uLoad, uTown; uniform vec4 uPost[4], uHome; vec3 gLamp = vec3(0.);
float lumi(vec3 c) { return dot(c, vec3(.25, .65, .10)); }
vec3 linr(vec3 c) { return c * c * (c * .3 + .7); }
/** picture, what the map says (red: water, green: forest, blue: roads) and how bright the picture is on average around the place */
void covered(vec2 p, vec2 dx, vec2 dy, out vec3 pic, out vec3 msk, out float wide) {
  float a = 1., b = 1.; vec4 P = vec4(0.), M = vec4(0.); wide = 0.; dx.x = -dx.x; dy.x = -dy.x;
  for (int i = 0; i < ${LEVELS}; i++) {
    float s = uLev[i].z; vec2 q = vec2(uLev[i].x - p.x, p.y - uLev[i].y) * s, e = abs(q); float k = (1. - smoothstep(.42, .5, max(e.x, e.y))); if (k <= 0.) continue;
    vec3 at = vec3(q + .5, float(i));
    if (a > .01) { vec4 c = textureGrad(uCov, at, dx * s, dy * s), w = textureLod(uCov, at, 4.5); P += c * a * k; wide += lumi(linr(w.rgb / max(w.a, .02))) * c.a * a * k; a *= 1. - k * c.a; }
    if (b > .01) { vec4 c = textureGrad(uCov, at + vec3(0., 0., ${LEVELS}.), dx * s, dy * s); M += c * b * k; b *= 1. - k * c.a; }
  }
  pic = P.a > .01 ? linr(P.rgb / P.a) : vec3(.10, .11, .08); wide = P.a > .01 ? wide / P.a : .1; msk = M.a > .01 ? M.rgb / M.a : vec3(0.);
}
/** Light of the street lamps: the streets of the map, blurred over a few metres, where many streets and houses stand close together. */
float lamps(vec2 p) {
  float a = 1., sum = 0., res = float(textureSize(uCov, 0).x);
  for (int i = 1; i < ${LEVELS}; i++) {
    float s = uLev[i].z, px = s * res; vec2 q = vec2(uLev[i].x - p.x, p.y - uLev[i].y) * s, e = abs(q); float k = (1. - smoothstep(.4, .5, max(e.x, e.y))); if (k <= 0.) continue;
    vec3 at = vec3(q + .5, float(i) + ${LEVELS}.); float street = textureLod(uCov, at, max(0., log2(9. * px))).b, town = textureLod(uCov, at, max(0., log2(110. * px))).b;
    sum += a * k * smoothstep(.10, .30, town) * smoothstep(.02, .75, street); a *= 1. - k; if (a < .02) break;
  }
  return sum;
}`;
const LAND = /* glsl */ `
#ifdef REAL
{
#ifdef ROAD
  gLand = smoothstep(vH + 2.4, vH + 5.6, abs(vG.x));
#else
  gLand = 1.;
#endif
  vec2 p = vP, dx = dFdx(p), dy = dFdy(p); gLandSlope = vec2(0.);
  if (uTown > .01) { // pools of light along the streets
    gLamp = vec3(1., .74, .47) * uTown * lamps(p) * (.55 + .9 * smoothstep(.36, .66, texture2D(uN, p * .0137).g));
    if (uHome.w > 0.) { float d = max(0., length(p - uHome.xy) - uHome.z * .55) / 13.; gLamp += vec3(.92, .96, 1.) * uHome.w * exp(-d * d); }
  }
  if (gLand > 0.) {
    float eye = length(vViewPosition), near = (1. - smoothstep(14., 110., eye)), wide; vec3 pic, msk; covered(p, dx, dy, pic, msk, wide);
    float L = lumi(pic), rel = L / (wide + .008), n1 = texture2D(uN, p * .021).r, n2 = texture2D(uN, p * .17 + .3).g, n3 = texture2D(uN, p * .0043 + .7).b, few = smoothstep(.0, .14, uDepth);
    vec4 s1 = texture2D(uSnowT, p / ${SNOW_M.toFixed(6)}), s2 = texture2D(uSnowT, p.yx / ${(320 / 29).toFixed(6)}), s3 = texture2D(uSnowT, p / 57.);
    float seen = smoothstep(.0, .5, uSnow);
    // snow; the picture keeps its furrows, paths and edges in it
    float high = smoothstep(70., 380., eye); vec3 sn = vec3(.85, .89, .94) * (.93 + .12 * n1) * mix(1., clamp(.52 + .48 * rel, .58 - .16 * high, 1.12), .62 + .38 * high) * mix(vec3(1.), clamp(pic / (L + .004), .7, 1.4), .05 + .08 * high); // from above more of the picture shows
    float hole = (n1 - .5) * .10 + (n2 - .5) * .07 + (s3.z - .45) * .10, cover = smoothstep(-.02, .035, uDepth - .035 + hole);
    // last year's grass where the snow is thin, coloured like the place itself
    vec3 soil = pic * vec3(1.02, .94, .82) * mix(1., .7, uWet);
    if (uDepth < .5 && near > .01) { vec3 gr = texture2D(uGrass, p * .4).rgb; soil = mix(soil, gr * 1.7 / (1. + 1.4 * gr) * (.5 + .6 * n1) * clamp(.6 + .4 * rel, .6, 1.3), near * .85); }
    vec3 col = mix(soil, sn, cover); float rough = mix(.95, .84, cover), white = cover, ao = 1.;
    // forest: crowns with snow on them; close to him the trees themselves stand there
    float wood = smoothstep(.25, .75, msk.g), bush = (1. - smoothstep(.018, .050, L)) * (1. - wood) * (1. - smoothstep(.72, 1.02, rel)), crown = max(wood * (1. - smoothstep(.82, 1.55, rel)), bush * .85);
    vec3 cr = mix(vec3(.012, .024, .019) * (.55 + .9 * n2), vec3(.30, .38, .47), uLoad * (.14 + .34 * smoothstep(.75, 1.5, rel)));
    float far = smoothstep(uTrees * .55, uTrees, eye);
    col = mix(col, cr, crown * mix(.30, .94, far)); white *= 1. - crown * mix(.3, 1., far);
    // roads in the distance: driven snow or wet asphalt
    float road = smoothstep(.55, .95, msk.b) * (1. - wood * .2); vec3 way = mix(vec3(.060, .064, .070), vec3(.52, .55, .59), clamp(uSnow * 1.25 - .28 + (n2 - .5) * .5, 0., 1.));
    col = mix(col, way, road * .9); white *= 1. - road * .6;
    // water: ice with snow on lakes, dark waves at sea
    float sea = smoothstep(.66, .92, msk.r), lake = smoothstep(.22, .48, msk.r) * (1. - sea), ice = uIce * lake, open = max(sea, lake * (1. - uIce));
    float blown = smoothstep(.50, .66, n3 * .6 + n1 * .4) * (1. - .75 * few * seen); // the wind sweeps the ice bare in places
    vec3 icy = mix(sn * vec3(.93, .97, 1.), vec3(.16, .21, .25), blown * .75);
    col = mix(col, icy, ice); rough = mix(rough, mix(.72, .16, blown), ice); white *= 1. - ice * blown;
    col = mix(col, vec3(.006, .012, .018), open); rough = mix(rough, .13, open); white *= 1. - open;
    vec2 wave = vec2(texture2D(uN, p * .055 + uT * vec2(.011, .006)).r - .5, texture2D(uN, p.yx * .061 - uT * vec2(.008, .013)).g - .5) + .6 * vec2(texture2D(uN, p * .23 - uT * .03).g - .5, texture2D(uN, p.yx * .21 + uT * .027).r - .5);
    gLandSlope = mix(((s1.xy - .5) * 1.32 + (s2.yx - .5) * 1.1 + (s3.xy - .5) * .55) * mix(.35, 1., cover) * (1. - ice * .6), wave * .55 * (.4 + length(uWind)), open);
    ao = mix(1., mix(.84, 1., smoothstep(.2, .62, s1.z)), near * cover);
    for (int i = 0; i < ${'${BLOBS}'}; i++) { vec4 b = uBlob[i]; if (b.z <= 0.) continue; vec2 e = (vWo.xz - b.xy) / b.zw; float d = dot(e, e); ao *= 1. - .66 * exp(-d * (.55 + d * .8)); }
    // on the way down from the map it is still the picture itself
    col = mix(pic, col, uWinter); rough = mix(.95, rough, uWinter); white *= uWinter;
#ifdef ROAD
    diffuseColor.rgb = mix(diffuseColor.rgb, col, gLand); gRough = mix(gRough, rough, gLand); gSnow = mix(gSnow, white, gLand); gAo = mix(gAo, ao, gLand);
#else
    diffuseColor.rgb = col; gRough = rough; gSnow = white; gAo = ao; gSlope = vec2(0.);
#endif
  }
}
#endif`;

/** road: also the road itself, for meshes that carry aP (place in the map) and aRoad (direction and half width). */
export function lookOf(cover: Cover, u: RealU, shared: GroundU, road: boolean, blobs: number): MeshStandardMaterial {
  return groundMat({ road, pars: PARS, land: LAND.replace('${BLOBS}', '' + blobs), uniforms: { ...cover.u, ...u, uLoad: lying.load } }, shared).mat;
}
