// Real houses: their outlines come from the map, walls, roofs and windows are drawn the way people build in the north.
import { BufferAttribute, BufferGeometry, MeshStandardMaterial, ShapeUtils, Vector2, Vector4 } from 'three';
import type { House } from '../../data/ways.ts';
import { noiseTex, rng } from '../noise.ts';
import { lying } from '../thaw.ts';
import type { Cover } from './cover.ts';
import { PARS, type RealU } from './look.ts';

/** wall colours: Falu red, white, ochre, grey, blue; and sheet metal for halls */
const WOOD: [number, number, number][] = [[0.23, 0.036, 0.022], [0.23, 0.036, 0.022], [0.20, 0.045, 0.028], [0.62, 0.61, 0.57], [0.60, 0.42, 0.17], [0.55, 0.47, 0.30], [0.27, 0.28, 0.28], [0.13, 0.20, 0.27], [0.10, 0.075, 0.055]], TIN: [number, number, number][] = [[0.42, 0.44, 0.46], [0.60, 0.61, 0.61], [0.20, 0.22, 0.25], [0.30, 0.10, 0.07]];
/** how dark it is; the house he sits in: its place in the block that is drawn and how far its corners reach */
export const homeU = { uDark: { value: 0 }, uTown: { value: 0 }, uHost: { value: new Vector4() } };
/** The smallest rectangle around the corners: middle, direction of the long side, half of both sides. */
export function frameOf(r: [number, number][]): { x: number; z: number; ux: number; uz: number; a: number; b: number; fill: number } {
  let best = { x: 0, z: 0, ux: 1, uz: 0, a: 1, b: 1, fill: 0 }, area = Infinity, own = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) own += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.4) continue; const ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (const [x, z] of r) { const u = (x - r[0][0]) * ux + (z - r[0][1]) * uz, v = -(x - r[0][0]) * uz + (z - r[0][1]) * ux; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
    const s = (a1 - a0) * (b1 - b0); if (s >= area) continue; area = s; const u = (a0 + a1) / 2, v = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
    best = { x: r[0][0] + u * ux - v * uz, z: r[0][1] + u * uz + v * ux, ux: long ? ux : -uz, uz: long ? uz : ux, a: (long ? a1 - a0 : b1 - b0) / 2, b: (long ? b1 - b0 : a1 - a0) / 2, fill: Math.abs(own) / 2 / s };
  }
  return best;
}
/** One shape out of all houses of a block, in metres around (x0, z0). */
export function build(list: House[], height: (x: number, z: number) => number, x0: number, z0: number): BufferGeometry | null {
  const P: number[] = [], Q: number[] = [], U: number[] = [], C: number[] = [], W: number[] = [], ix: number[] = [];
  /** four corners, counted so that they turn left when seen from outside; w: length of the wall, floors (0: no windows), seed; kind 1: roof */
  const face = (c: number[][], uv: number[][], col: number[], w: [number, number, number, number]): void => {
    const b = P.length / 3, e = [0, 1, 2].map((k) => c[1][k] - c[0][k]), f = [0, 1, 2].map((k) => c[c.length - 1][k] - c[0][k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1;
    c.forEach((p, i) => { P.push(p[0] - x0, p[1], p[2] - z0); Q.push(n[0] / l, n[1] / l, n[2] / l); U.push(...uv[i]); C.push(...col); W.push(...w); }); for (let i = 2; i < c.length; i++) ix.push(b, b + i - 1, b + i);
  };
  for (const h of list) {
    const r = rng(Math.round(h.x * 7.3) * 92821 + Math.round(h.z * 5.1)), f = frameOf(h.ring), size = 4 * f.a * f.b * f.fill; if (size < 9) continue;
    let lo = 1e9, hi = -1e9; for (const [x, z] of h.ring) { const y = height(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const seed = Math.floor(r() * 91) / 91, hall = size > 420 || (f.fill < 0.62 && size > 260), shed = size < 42, high = Math.min(40, h.high > 5.6 || h.high < 4.9 ? h.high : hall ? 5.5 : shed ? 2.5 : seed > 0.55 ? 5.1 : 3.1), y0 = lo - 0.4, y1 = (hi + lo) / 2 + high, floors = shed ? 0 : Math.max(1, Math.round(high / 2.9)), col = hall ? TIN[Math.floor(r() * TIN.length)] : shed ? WOOD[Math.floor(r() * 2.4)] : WOOD[Math.floor(r() * WOOD.length)], dim = col.map((c) => c * (0.86 + 0.28 * r()));
    if (!hall && f.fill > 0.72 && f.b < 9) {
      // a pitched roof over the rectangle, with eaves
      const { ux, uz, a, b } = f, at = (u: number, v: number, y: number) => [f.x + u * ux - v * uz, y, f.z + u * uz + v * ux], pitch = shed ? 0.42 : 0.62, top = y1 + b * pitch, base = (hi + lo) / 2, uvw = (len: number, y: number) => [len, y - base];
      const wall = (u0: number, v0: number, u1: number, v1: number, gable: boolean): void => { const l = Math.hypot(u1 - u0, v1 - v0), c = [at(u0, v0, y0), at(u1, v1, y0), at(u1, v1, y1)], t = [uvw(0, y0), uvw(l, y0), uvw(l, y1)]; if (gable) { c.push(at((u0 + u1) / 2, (v0 + v1) / 2, top)); t.push(uvw(l / 2, top)); } c.push(at(u0, v0, y1)); t.push(uvw(0, y1)); face(c, t, dim, [l, floors, seed, 0]); };
      wall(-a, -b, -a, b, true); wall(-a, b, a, b, false); wall(a, b, a, -b, true); wall(a, -b, -a, -b, false);
      const o = shed ? 0.25 : 0.45, yo = y1 - o * pitch, th = 0.16, run = Math.hypot(b + o, top - yo), tin = [0.075, 0.07, 0.068];
      for (const s of [1, -1]) {
        const A = at(-(a + o) * s, (b + o) * s, yo + th), B = at((a + o) * s, (b + o) * s, yo + th), D = at((a + o) * s, 0, top + th), E = at(-(a + o) * s, 0, top + th), dn = (p: number[]) => [p[0], p[1] - th, p[2]];
        face([A, B, D, E], [[0, 0], [2 * (a + o), 0], [2 * (a + o), run], [0, run]], tin, [2 * (a + o), 0, seed, 1]); face([dn(A), dn(B), B, A], [[0, 0], [1, 0], [1, th], [0, th]], [0.62, 0.61, 0.58], [1, 0, seed, 2]); face([dn(B), dn(D), D, B], [[0, 0], [run, 0], [run, th], [0, th]], [0.62, 0.61, 0.58], [1, 0, seed, 2]); face([dn(E), dn(A), A, E], [[0, 0], [run, 0], [run, th], [0, th]], [0.62, 0.61, 0.58], [1, 0, seed, 2]);
      }
      if (!shed && r() < 0.75) { const u = a * (r() - 0.5), q = 0.38, yb = top - 0.5, yt = top + 0.95, k = [[-q, -q], [-q, q], [q, q], [q, -q]].map(([p, v]) => [u + p, v]); for (let i = 0; i < 4; i++) { const p = k[i], n = k[(i + 1) % 4]; face([at(p[0], p[1], yb), at(n[0], n[1], yb), at(n[0], n[1], yt), at(p[0], p[1], yt)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.20, 0.075, 0.055], [1, 0, seed, 2]); } face(k.map((p) => at(p[0], p[1], yt)), [[0, 0], [1, 0], [1, 1], [0, 1]], tin, [1, 0, seed, 1]); }
    } else {
      let own = 0; const g = h.ring; for (let i = 0, j = g.length - 1; i < g.length; j = i++) own += g[j][0] * g[i][1] - g[i][0] * g[j][1];
      const ring = own > 0 ? [...g].reverse() : g, base = (hi + lo) / 2, y2 = y1 + 0.35; // turning so that walls look outwards
      for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 0.2) face([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y2, q[1]], [p[0], y2, p[1]]], [[0, y0 - base], [l, y0 - base], [l, y2 - base], [0, y2 - base]], dim, [l, floors, seed, hall ? 3 : 0]); }
      const b = P.length / 3; for (const [x, z] of ring) { P.push(x - x0, y1 + 0.1, z - z0); Q.push(0, 1, 0); U.push(x - x0, z - z0); C.push(0.09, 0.09, 0.095); W.push(1, 0, seed, 1); }
      for (const t of ShapeUtils.triangulateShape(ring.map(([x, z]) => new Vector2(x, z)), [])) { const [i, j, k] = t, p = ring[i], q = ring[j], s = ring[k], up = (q[1] - p[1]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[1] - p[1]) > 0; ix.push(b + i, b + (up ? j : k), b + (up ? k : j)); }
    }
  }
  if (!ix.length) return null;
  const g = new BufferGeometry(); for (const [k, v, n] of [['position', P, 3], ['normal', Q, 3], ['uv', U, 2], ['color', C, 3], ['aWall', W, 4]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(v), n)); g.setIndex(ix); g.computeBoundingSphere(); return g;
}
/** Large flat roofs show themselves on the satellite picture. */
export function homeMat(cover: Cover, u: RealU): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }); m.customProgramCacheKey = () => 'homes';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, homeU, cover.u, { uSeat: u.uSeat, uDepth: lying.depth, uN: { value: noiseTex() } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aWall; varying vec4 vWall; varying vec2 vAt; varying float vUp, vHost; varying vec2 vMap; uniform vec4 uHost; uniform vec3 uSeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vAt = uv; vUp = normal.y; vec2 wXZ = (modelMatrix * vec4(position, 1.)).xz; vHost = uHost.w * step(length(wXZ - uHost.xy), uHost.z); vMap = uSeat.xy + vec2(wXZ.x * cos(uSeat.z) - wXZ.y * sin(uSeat.z), wXZ.x * sin(uSeat.z) + wXZ.y * cos(uSeat.z));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vWall; varying vec2 vAt; varying float vUp, vHost; varying vec2 vMap; uniform float uDark, uDepth; uniform sampler2D uN;' + PARS + ' vec3 gLit = vec3(0.); float gGlass = 0.;')
      .replace('#include <color_fragment>', `
{ vec2 mx = dFdx(vMap), my = dFdy(vMap); vec3 c = vColor.rgb; float n = texture2D(uN, vAt * .13 + vWall.z * 7.).r, soft = length(fwidth(vAt));
  if (vWall.w > 2.5) { float rib = abs(fract(vAt.x * 3.3) - .5); c *= mix(.86 + .28 * rib, 1., smoothstep(.05, .25, soft)) * (.88 + .24 * n); }
  else if (vWall.w > 1.5) c *= .85 + .3 * n;
  else if (vWall.w > .5) {
    c *= .8 + .4 * n; float s = smoothstep(.02, .09, uDepth + (n - .5) * .06) * smoothstep(.45, .7, vUp); vec3 sn = vec3(.83, .87, .92);
    if (vUp > .98) { vec3 pic, msk; float wide; covered(vMap, mx, my, pic, msk, wide); float rel = lumi(pic) / (wide + .01); c = pic * .85; sn *= clamp(.42 + .5 * rel, .42, 1.06) * (.94 + .12 * n); s *= .93; }
    c = mix(c, sn, s); }
  else { // upright boards, white corners
    float b = abs(fract(vAt.x * 6.2) - .5); c *= mix(.80 + .32 * smoothstep(.02, .14, b), 1., smoothstep(.03, .14, soft)) * (.82 + .36 * n);
    float edge = min(vAt.x, vWall.x - vAt.x); if (vWall.y > .5) c = mix(c, vec3(.66, .65, .62), smoothstep(.17, .15, edge)); if (vAt.y < .35) c = mix(vec3(.20, .20, .195), c, smoothstep(.3, .35, vAt.y)); }
  // windows with white frames; behind some of them somebody is at home
  if (vWall.y > .5 && (vWall.w < .5 || vWall.w > 2.5)) {
    float wide = vWall.w > 2.5 ? 4.2 : 2.7, cnt = max(1., floor((vWall.x - .9) / wide)), cell = vWall.x / cnt, fl = floor((vAt.y - .35) / 2.85); vec2 q = vec2((fract(vAt.x / cell) - .5) * cell, vAt.y - .35 - fl * 2.85 - 1.5), id = vec2(floor(vAt.x / cell), fl) + floor(vWall.z * 91. + .5);
    float has = step(-.5, fl) * step(fl, vWall.y - .5) * step(1.7, vWall.x), door = step(fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5), .12) * step(fl, .5) * step(-.5, fl); vec2 e = abs(q) - (vWall.w > 2.5 ? vec2(1.1, .55) : vec2(.52, .62)); float d = max(e.x, e.y), aa = max(soft, .012);
    float frame = has * smoothstep(.12 + aa, .12 - aa, d), glass = has * smoothstep(aa, -aa, d) * (1. - smoothstep(.035 + aa, .035 - aa, abs(q.x)) * .8);
    float rnd = fract(sin(dot(id, vec2(39.35, 11.13))) * 24634.6); vec3 warm = mix(vec3(1., .62, .28), vec3(1., .82, .58), fract(rnd * 7.));
    c = mix(c, vec3(.70, .70, .67), frame * (1. - door * .4)); c = mix(c, vec3(.018, .022, .028), glass); gGlass = glass;
    gLit = warm * glass * max(step(rnd, vWall.w > 2.5 ? .30 : .46) * uDark, vHost) * (.55 + .9 * fract(rnd * 13.)) * (.75 + .5 * smoothstep(-.6, .5, q.y)); }
  diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .12, gGlass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gLit * 2.2 + diffuseColor.rgb * (vec3(1., .74, .47) * uTown * .16 + vec3(.92, .96, 1.) * vHost * .5) * exp(-max(0., vAt.y) * .3) * step(vWall.w, .5 + 3. * step(2.5, vWall.w)); // light from the street');
  };
  return m;
}
