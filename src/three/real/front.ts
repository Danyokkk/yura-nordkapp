// The fronts of the houses, painted by the graphics card: boards, plaster or sheet metal, windows with curtains and the candle arches
// that stand in every second window of the north in December, doors with a lamp. The scene and the map show the same houses with it.
/** AWAKE has to be defined before it: how many people still have their lights on, 0..1 */
export const FRONT = /* glsl */ `
float h21(vec2 p) { return fract(sin(dot(p, vec2(39.35, 11.13))) * 24634.6); }
/** p: along the wall and up from the ground, metres; w: length of the wall, floors + height / 100, seed, kind (0 wall, .25 gable, 3 hall); door: its place on this wall, below 0: none;
    soft: metres that a pixel covers; n: noise; dark: how dark it is outside; host: he sits in this house; snow: 0..1. Gives the colour, the light that comes out and how much of it is glass */
float front(vec2 p, vec4 w, float door, float soft, float n, float dark, float host, float snow, inout vec3 c, out vec3 lit) {
  lit = vec3(0.); float aa = max(soft, .008), fl = floor(w.y + .001), high = fract(w.y + .00001) * 100., s1 = fract(w.z * 17.31), s2 = fract(w.z * 53.77), s3 = fract(w.z * 91.7), glass = 0.;
  bool hall = w.w > 2.5, flats = fl > 2.5 && !hall, gable = w.w > .1 && w.w < .5; float near = (1. - smoothstep(.05, .22, soft)), far = smoothstep(.7, 2.4, soft), edge = min(p.x, w.x - p.x);
  vec3 trim = hall ? vec3(.36, .37, .38) : vec3(.68, .67, .64), snowy = vec3(.80, .85, .91);
  // the wall itself
  if (hall) { float rib = abs(fract(p.x * 3.3) - .5); c *= mix(.86 + .28 * rib, 1., smoothstep(.05, .25, soft)) * (.88 + .24 * n); c *= 1. - .45 * smoothstep(-aa, aa, p.y - high + .8); }
  else if (flats) { float j = abs(fract((p.y - .35) / 2.85 + .5) - .5) * 2.85; c *= (.88 + .24 * n) * (1. - .22 * near * (1. - smoothstep(.01, .03 + aa, j))); }
  else { // upright boards, each a little different, and white corners
    float bd = p.x * 6.2, b = abs(fract(bd) - .5); c *= mix((.80 + .32 * smoothstep(.02, .14, b)) * (.92 + .16 * h21(vec2(floor(bd), w.z * 91.))), 1., smoothstep(.03, .14, soft)) * (.84 + .32 * n);
    if (fl > .5) c = mix(c, trim, (1. - smoothstep(.16 - aa, .16 + aa, edge)));
  }
  if (!hall && !gable) c *= 1. - .45 * exp(-max(0., high - p.y) / .38); // shade under the eaves
  if (fl > .5) {
    float wide = hall ? 4.2 : flats ? mix(2.9, 3.6, s2) : mix(2.5, 3.3, s1), cnt = max(1., floor((w.x - .8) / wide)), cell = w.x / cnt, f = floor((p.y - .35) / 2.85), ix = floor(p.x / cell), cx = (ix + .5) * cell;
    vec2 hs = hall ? vec2(1.1, .5) : flats ? vec2(.55 + .35 * s1, .62) : s2 < .4 ? vec2(.88, .54) : vec2(.50, .64), q = vec2((fract(p.x / cell) - .5) * cell, p.y - .35 - f * 2.85 - 1.5), id = vec2(ix, f) + floor(w.z * 91. + .5);
    float has = step(-.5, f) * step(f, fl - .5) * step(1.7, w.x) * (gable ? step(p.y, high + .2) : 1.);
    if (door > 0. && (f < .5 || flats)) has *= step(hs.x + (flats ? .75 : .95), abs(cx - door));
    if (gable && w.x > 6.4 && p.y > high + .3) { q = vec2(p.x - w.x * .5, p.y - high - .95); hs = vec2(.44, .48); id = vec2(50.5, w.z * 91.); has = 1.; } // the room under the roof
    float r1 = h21(id), r2 = h21(id + 3.7), r3 = h21(id + 8.1); if (hall) has *= step(.3, r3);
    float d = max(abs(q.x) - hs.x, abs(q.y) - hs.y), frame = has * (1. - smoothstep(.11 - aa, .11 + aa, d)), bar = (1. - smoothstep(.028 - aa, .028 + aa, hs.x > .7 ? abs(abs(q.x) - hs.x * .38) : abs(q.x)));
    if (s3 < .5 && !hall) bar = max(bar, (1. - smoothstep(.02 - aa, .02 + aa, abs(q.y - hs.y * .3))));
    glass = has * (1. - smoothstep(-aa, aa, d)) * (1. - bar * .85);
    if (!hall) c *= 1. - .4 * has * near * (1. - smoothstep(.16, .34, d)) * step(q.y, -hs.y - .1); // shade under the sill
    c = mix(c, trim, frame); vec2 v = q / hs; float curt = hall ? 0. : smoothstep(.56, .70, abs(v.x) + .03 * sin(q.x * 70.) * near) * step(.2, r2);
    c = mix(c, mix(vec3(.018, .022, .028), vec3(.12, .115, .105), curt * .8), glass);
    // somebody is at home: a lamp in the room, curtains, things on the window sill
    vec3 warm = hall ? vec3(.92, .96, 1.) : mix(vec3(1., .60, .26), vec3(1., .82, .58), fract(r1 * 7.)); vec2 l = vec2(v.x - r3 + .5, v.y - .5); float on = max(step(r1, (hall ? .30 : .50) * AWAKE) * dark, host);
    float room = (.55 + .8 * fract(r1 * 13.)) * mix(.85, .42 + .95 * exp(-dot(l, l) * 1.2), near) * (1. - .42 * curt) * mix(1., .5 + .5 * smoothstep(-.02, .02, v.y + .78 - .7 * h21(vec2(floor(q.x * 4.5), id.x + id.y))), near);
    lit = warm * room * on * glass;
    if (!hall && dark > 0.) {
      if (r2 < .30 + .14 * AWAKE) { // seven candles in an arch
        float k = clamp(floor(q.x / .085 + .5), -3., 3.), e = length(q - vec2(k * .085, .16 - hs.y + .13 * (1. - abs(k) / 3.))); vec2 g = vec2(q.x * 3.2, (q.y + hs.y - .22) * 5.);
        lit += vec3(1., .62, .26) * glass * dark * mix(.7 * exp(-dot(g, g)), (1. - smoothstep(.006, .022 + aa, e)) * 3.6 + .5 * exp(-e * 20.), near); }
      else if (r2 < .58) { vec2 e = q - vec2(0., .1); float r = length(e), a = .09 + .10 * pow(abs(cos(atan(e.x, e.y) * 3.5)), 3.); lit += vec3(1., .42, .15) * glass * dark * ((1. - smoothstep(a - aa, a + aa, r)) * 1.3 + .25 * exp(-r * 7.)); } // a paper star
    }
    if (!hall) { float sy = q.y + hs.y + .11, sill = has * (1. - smoothstep(hs.x + .17 - aa, hs.x + .17 + aa, abs(q.x))); c = mix(c, trim * .85, sill * (1. - smoothstep(.04 - aa, .04 + aa, abs(sy + .03)))); float s = sill * snow * (1. - smoothstep(.045 - aa, .045 + aa, abs(sy - .05 - .03 * n))); c = mix(c, snowy, s); lit *= 1. - s; }
    if (flats && door > 0. && p.y > 2.9 && p.y < high - .5) { float y = abs(fract((p.y - .35) / 2.85 + .5) - .5) * 2.85, e = max(abs(p.x - door) - .42, y - .72), g = (1. - smoothstep(-aa, aa, e)); c = mix(mix(c, trim, (1. - smoothstep(.1 - aa, .1 + aa, e))), vec3(.03), g); glass = max(glass, g); lit += vec3(1., .86, .62) * g * .62 * dark; } // the staircase is always lit
    if (door > 0. && !hall && p.y < 3.6) {
      float big = flats ? 1. : 0.; vec2 e = vec2(p.x - door, p.y - 1.42), g = abs(e) - vec2(.5 + .35 * big, 1.07); float k = max(g.x, g.y); vec3 leaf = s3 < .3 ? vec3(.05, .10, .07) : s3 < .55 ? vec3(.06, .11, .19) : s3 < .8 ? vec3(.24, .10, .045) : vec3(.55, .54, .51);
      c = mix(c, trim, (1. - smoothstep(.11 - aa, .11 + aa, k))); c = mix(c, leaf * (.85 + .3 * n), (1. - smoothstep(-aa, aa, k)));
      float pane = (1. - smoothstep(-aa, aa, max(abs(e.x) - (.26 + .36 * big), abs(e.y - mix(.55, .12, big)) - mix(.27, .78, big)))); c = mix(c, vec3(.02, .025, .03), pane); glass = max(glass, pane); lit += vec3(1., .80, .52) * pane * dark * mix(.5, 1.1, big);
      vec2 o = p - vec2(door + .82 + .35 * big, 2.12); float r = length(o); lit += c * vec3(1., .74, .44) * dark * 1.7 * exp(-r * r * .8) + vec3(1., .85, .62) * dark * 3. * (1. - smoothstep(.045, .075 + aa, r)); }
    if (hall && door > 0. && s2 > .3) { // a shop: a wall of glass with shelves behind it and a board above
      float half_ = min(9., w.x * .32); vec2 e = vec2(p.x - door, p.y - 1.62); float k = max(abs(e.x) - half_, abs(e.y) - 1.42), g = (1. - smoothstep(-aa, aa, k)), m = (1. - smoothstep(.045 - aa, .045 + aa, min(abs(fract(e.x / 1.55 + .5) - .5) * 1.55, abs(e.y - .75)))); vec2 at = floor(vec2(e.x * 1.9, e.y * 2.3));
      vec3 goods = mix(vec3(.86), .5 + .5 * cos(6.283 * (h21(at + w.z * 9.) + vec3(0., .33, .67))), .38) * (.55 + .45 * step(.16, fract(e.y * 2.3))); c = mix(mix(c, trim * .5, (1. - smoothstep(.1 - aa, .1 + aa, k))), vec3(.03, .034, .04), g * (1. - m)); glass = max(glass * (1. - g), g * (1. - m)); lit = lit * (1. - g) + g * (1. - m) * vec3(.96, .97, 1.) * (.10 + .95 * dark) * mix(vec3(.72), goods, near) + c * exp(-max(k, 0.) * .9) * .5 * dark;
      vec3 paint = s3 < .3 ? vec3(.46, .035, .03) : s3 < .55 ? vec3(.03, .15, .34) : s3 < .8 ? vec3(.04, .22, .09) : vec3(.62, .40, .04); float b = (1. - smoothstep(-aa, aa, max(abs(e.x) - half_, abs(p.y - 3.66) - .42))); c = mix(c, paint, b); lit = mix(lit, paint * .9 * dark, b); }
  }
  // the foot of the wall: stone, and the snow that the wind has left there
  if (!hall) c = mix(vec3(.20, .20, .195) * (.8 + .4 * n), c, smoothstep(.35 - aa, .35 + aa, p.y)); float s = (1. - smoothstep(-aa, .05 + aa, p.y - (.10 + .42 * n) * snow)) * snow; c = mix(c, snowy, s); lit *= 1. - s; glass *= (1. - s) * (1. - far);
  if (fl > .5) lit = mix(lit, (hall ? vec3(.9, .95, 1.) * .05 : vec3(1., .70, .40) * .085) * dark, far); // so far away that single windows melt together
  return glass;
}`;
/** Snow, tiles and tin of a roof. p: along the eaves and up the slope, metres; up: how steep (1: flat) */
export const ROOF = /* glsl */ `
vec3 roof(vec2 p, float seed, float soft, float n, float up, float depth, vec3 c) {
  float fine = (1. - smoothstep(.03, .16, soft)), tiles = step(.45, fract(seed * 7.3)); c *= .8 + .4 * n;
  if (up < .98) { float row = fract(p.y * 2.9), col = abs(fract(p.x * (tiles > .5 ? 4.2 : 1.8)) - .5); c *= mix(1., tiles > .5 ? (.62 + .5 * row) * (.8 + .5 * col) : .82 + .5 * smoothstep(.44, .49, col), fine); if (tiles > .5) c *= mix(vec3(1.), vec3(2.6, 1.0, .72), step(.72, fract(seed * 31.))); }
  float s = smoothstep(.02, .09, depth + (n - .5) * .06) * smoothstep(.45, .7, up); if (up < .98) s *= smoothstep(.02, .10, p.y - .10 - .30 * n * n); // near the eaves it has slid off
  return mix(c, vec3(.83, .87, .92) * (.95 + .1 * n), s);
}`;
