// Addresses of the open tiles: heights of the ground (Mapterhorn) and satellite pictures (Esri).
export const DEM = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';
/** The same pictures stand under two names. Under one of them the server answers a browser only six questions at a time: on a computer twice as many come at once. On the line of a phone they would only push aside what is needed first. */
const LAND = ['server', 'services'].map((h) => `https://${h}.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`), one = (): boolean => (typeof document === 'undefined' ? self.name === 'lite' : 'lite' in document.documentElement.dataset);
export const pictures = (): string[] => (one() ? LAND.slice(0, 1) : LAND);
/** A picture always has the same name, the one the library of the map takes for it: otherwise it would be loaded twice. */
export const pictureAt = (z: number, x: number, y: number): string => { const p = pictures(); return p[(x + y) % p.length].replace('{z}', `${z}`).replace('{y}', `${y}`).replace('{x}', `${x}`); };
