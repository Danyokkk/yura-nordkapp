// Before a layer whose data come from another source than those of the layer below it, the map library draws a mask of every tile in sight,
// on the globe even twice, no matter whether that layer draws anything then. On a phone that was more than half of all drawing commands,
// and on an iPhone it is the number of commands that makes a map slow. Here a mask is drawn when something really goes through it.
// And two sources that lie on the same tiles share their masks.
interface Tile { key: string }
interface Pass { renderTileClippingMasks(layer: { source: string }, tiles: Tile[]): void; stencilModeForClipping(tile: Tile): object; /** whose masks lie there now, nothing when something else was drawn over them */ currentStencilSource?: string; tileClippingMaskIDs?: Record<string, number> }
type Waiting = Pass & Skies & { due?: [{ source: string }, Tile[]] | null };
// The library also forgets the part of the map that a panel covers when it works out where the sky begins. With the middle of the map lowered,
// as it is on a phone, a strip stayed open between the far end of the ground and the sky, as soon as somebody tilted the map far. While the map
// bends into the globe a hair of space is left there too: the sky goes a few points deeper then, the ground covers what is too much.
interface Prog { draw(...a: unknown[]): unknown }
interface Skies { useProgram?(name: string, ...a: unknown[]): Prog; projectedCamera?: { centerPoint: { y: number }; height: number }; data?: { pixelRatio: number } }
let low = 0, dense = 1; const lowered = new WeakSet<Prog>();

const same = (had: Record<string, number> | undefined, tiles: Tile[]): boolean => { if (!had) return false; for (const t of tiles) if (!(t.key in had)) return false; return Object.keys(had).length === tiles.length; };

const done = new WeakSet<object>();
/** pass: what the library makes for every picture; its class is changed once, for all of them */
export function lean(pass: unknown): void {
  const kind = Object.getPrototypeOf(pass) as Waiting | null; if (!kind || done.has(kind)) return; done.add(kind);
  const use = kind.useProgram; if (use) kind.useProgram = function (this: Waiting, name, ...a) {
    const p = use.call(this, name, ...a); if (name !== 'sky' && name !== 'fog') return p;
    const c = this.projectedCamera; low = c && this.data ? Math.max(0, c.centerPoint.y - c.height / 2) * this.data.pixelRatio : 0; dense = this.data?.pixelRatio ?? 1;
    if (!lowered.has(p)) {
      lowered.add(p); const own = Object.prototype.hasOwnProperty.call(p, 'draw') ? p.draw : null; // one that is not ready yet is only a stand-in
      p.draw = function (...b) {
        const u = b[6] as { u_horizon?: [number, number]; /** how much it is a globe */ u_sky_blend?: number } | undefined, t = u?.u_sky_blend ?? 0;
        if (u?.u_horizon) u.u_horizon = [u.u_horizon[0], u.u_horizon[1] - low - (t > 0 && t < 1 ? Math.min(90, 9 / (1 - t)) * dense : 0)];
        return (own ?? (Object.getPrototypeOf(p) as Prog).draw).apply(p, b);
      };
    }
    return p;
  };
  const mask = kind.renderTileClippingMasks, mode = kind.stencilModeForClipping; if (!mask || !mode) return; // another version of the library: as it is
  kind.renderTileClippingMasks = function (this: Waiting, layer, tiles) { this.due = [layer, tiles]; };
  kind.stencilModeForClipping = function (this: Waiting, tile) { const d = this.due; if (d) { this.due = null; if (this.currentStencilSource !== undefined && same(this.tileClippingMaskIDs, d[1])) this.currentStencilSource = d[0].source; else mask.apply(this, d); } return mode.call(this, tile); };
}
