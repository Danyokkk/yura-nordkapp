// Metres around a place on the map: x to the west, z to the north. Whoever looks north has the west on the left, as in the scene.
export const TURN = 40075016.686;
export const mercX = (lon: number): number => lon / 360 + 0.5;
export const mercY = (lat: number): number => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

export class Frame {
  /** where the frame begins, in map squares from 0 to 1, and how many metres the whole map is wide at this latitude */
  readonly x0: number; readonly y0: number; readonly k: number;
  constructor(lat: number, lon: number) { this.x0 = mercX(lon); this.y0 = mercY(lat); this.k = TURN * Math.cos((lat * Math.PI) / 180); }
  x(mx: number): number { return (this.x0 - mx) * this.k; }
  z(my: number): number { return (this.y0 - my) * this.k; }
  mx(x: number): number { return this.x0 - x / this.k; }
  my(z: number): number { return this.y0 - z / this.k; }
  at(lat: number, lon: number): [number, number] { return [this.x(mercX(lon)), this.z(mercY(lat))]; }
  back(x: number, z: number): [number, number] {
    return [(Math.atan(Math.sinh(Math.PI * (1 - 2 * this.my(z)))) * 180) / Math.PI, (this.mx(x) - 0.5) * 360];
  }
  /** metres that one point of a map tile covers; px: points of a tile side */
  grain(z: number, px: number): number { return this.k / (px * 2 ** z); }
  /** the zoom whose points come closest to this many metres */
  zoomFor(m: number, px: number): number { return Math.round(Math.log2(this.k / (px * m))); }
  /** all tiles of a zoom that touch the square around a point */
  tiles(z: number, x: number, zz: number, r: number): { z: number; x: number; y: number }[] {
    const n = 2 ** z, a = Math.floor(this.mx(x + r) * n), b = Math.floor(this.mx(x - r) * n), c = Math.floor(this.my(zz + r) * n), d = Math.floor(this.my(zz - r) * n), out = [];
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) out.push({ z, x: ((i % n) + n) % n, y: j });
    return out;
  }
  /** a tile in metres: its west, east, south and north edge */
  box(z: number, x: number, y: number): { w: number; e: number; s: number; n: number } { const n = 2 ** z; return { w: this.x(x / n), e: this.x((x + 1) / n), n: this.z(y / n), s: this.z((y + 1) / n) }; }
}

export const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
