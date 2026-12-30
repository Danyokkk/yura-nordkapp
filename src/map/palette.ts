// Map colours follow the real sun at Yura's place. Two regimes, bright snow while the sun is up and blue hour to night when it is down,
// each one blended by the exact height of the sun.
export interface Palette {
  dark: boolean;
  land: string; wood: string; farm: string; ice: string; town: string; townOpacity: number;
  water: string; shore: string; stream: string;
  road: string; roadBig: string; roadCase: string; rail: string; border: string; borderHalo: string;
  label: string; label2: string; halo: string; waterLabel: string;
  building: string; buildingTop: string;
  hillShadow: string; hillLight: string; hill: number;
  sky: string; horizon: string; fog: string;
  /** what the night lays over the picture of the real ground, and how much of it */
  veil: string; veilA: number;
  done: string; doneCase: string; next: string; plan: string; gps: string;
}
type Colors = Omit<Palette, 'dark'>;

const route = {
  dark: { done: '#4D9BFF', doneCase: '#FAF6F2', next: '#FF7A2B', plan: '#FFB184', gps: '#BFD9FF' },
  light: { done: '#1C64D8', doneCase: '#FFFFFF', next: '#F2570F', plan: '#E0672C', gps: '#0B3E94' },
};
// [sun altitude, colours]
const DARK: [number, Colors][] = [
  [-15, {
    land: '#0D1828', wood: '#0B1A24', farm: '#0F1B2B', ice: '#1B2B42', town: '#E09A55', townOpacity: 0.13,
    water: '#050B17', shore: '#15263F', stream: '#0F2138', road: '#2B3C57', roadBig: '#6E6A74', roadCase: '#0A1322', rail: '#24344C',
    border: '#7F9AC0', borderHalo: '#0D1828', label: '#E9F1FB', label2: '#A9BDD8', halo: '#0A1423', waterLabel: '#8DAEDB',
    building: '#22334D', buildingTop: '#2F4463', hillShadow: '#02060D', hillLight: '#2B4468', hill: 0.62,
    veil: '#071B3A', veilA: 0.73, sky: '#04080F', horizon: '#14294A', fog: '#0D1A2E', ...route.dark,
  }],
  [-7, {
    land: '#1A2D49', wood: '#152A3F', farm: '#1C304C', ice: '#2B4363', town: '#E8AC70', townOpacity: 0.13,
    water: '#0C1B33', shore: '#28426A', stream: '#1A3152', road: '#41587F', roadBig: '#8E8391', roadCase: '#14233A', rail: '#35496A',
    border: '#93AED4', borderHalo: '#1A2D49', label: '#F2F7FD', label2: '#B9CBE4', halo: '#13233A', waterLabel: '#9BBAE6',
    building: '#293E5F', buildingTop: '#355075', hillShadow: '#0B1526', hillLight: '#4A6B9B', hill: 0.6,
    veil: '#061D4C', veilA: 0.66, sky: '#0C1A33', horizon: '#4E6CA0', fog: '#233C61', ...route.dark,
  }],
  [-1, {
    land: '#38527C', wood: '#2E496A', farm: '#3B557F', ice: '#4B6894', town: '#F3BE88', townOpacity: 0.13,
    water: '#1D365C', shore: '#4C6B9C', stream: '#33507D', road: '#627CA6', roadBig: '#B5A8AE', roadCase: '#2B426A', rail: '#4F6890',
    border: '#B4C9E6', borderHalo: '#38527C', label: '#FFFFFF', label2: '#D3E0F2', halo: '#2A416A', waterLabel: '#A2BEE4',
    building: '#4A648F', buildingTop: '#5A76A3', hillShadow: '#1B2F52', hillLight: '#C39BA6', hill: 0.62,
    veil: '#12307C', veilA: 0.44, sky: '#2C4C83', horizon: '#F0A98B', fog: '#7E86AB', ...route.dark,
  }],
];
const LIGHT: [number, Colors][] = [
  [-1, {
    land: '#DEDCE9', wood: '#C2CCDB', farm: '#E2DFE9', ice: '#F0EEF6', town: '#C9C3D4', townOpacity: 0.55,
    water: '#8FA9CB', shore: '#7893BA', stream: '#94ADCE', road: '#FFFFFF', roadBig: '#FFF3E8', roadCase: '#A6B1C9', rail: '#ABB4C8',
    border: '#6E7FA3', borderHalo: '#F4F2F8', label: '#17263F', label2: '#40506F', halo: '#F3F1F8', waterLabel: '#38588A',
    building: '#CFCBDA', buildingTop: '#E6E2EC', hillShadow: '#5A6E9E', hillLight: '#FFE3D2', hill: 0.62,
    veil: '#A99CC8', veilA: 0.17, sky: '#6F92C9', horizon: '#FFD2B0', fog: '#EADCE2', ...route.light,
  }],
  [4, {
    land: '#ECEFF6', wood: '#D3DEE8', farm: '#EDEFF3', ice: '#FAFBFE', town: '#D2D5DF', townOpacity: 0.6,
    water: '#A3C0DE', shore: '#86A5C8', stream: '#A2BEDC', road: '#FFFFFF', roadBig: '#FFFFFF', roadCase: '#AEBDD0', rail: '#B0BCCD',
    border: '#7487A6', borderHalo: '#FFFFFF', label: '#142238', label2: '#42526B', halo: '#FFFFFF', waterLabel: '#3A628F',
    building: '#D5DAE4', buildingTop: '#EBEEF4', hillShadow: '#5F7BA9', hillLight: '#FFF4E6', hill: 0.6,
    veil: '#C9CDE4', veilA: 0.06, sky: '#7EADE2', horizon: '#FBE6D2', fog: '#EEF1F6', ...route.light,
  }],
  [14, {
    land: '#F2F6F9', wood: '#D6E2EA', farm: '#F4F7F9', ice: '#FFFFFF', town: '#DCE1E7', townOpacity: 0.65,
    water: '#AFD0E8', shore: '#8FB3D0', stream: '#AACBE3', road: '#FFFFFF', roadBig: '#FFFFFF', roadCase: '#B4C4D2', rail: '#B7C3CF',
    border: '#7A8FA8', borderHalo: '#FFFFFF', label: '#122033', label2: '#435468', halo: '#FFFFFF', waterLabel: '#39698F',
    building: '#DCE1E8', buildingTop: '#F1F4F7', hillShadow: '#7089AE', hillLight: '#FFFFFF', hill: 0.54,
    veil: '#FFFFFF', veilA: 0.0, sky: '#74B2EC', horizon: '#E8F2FA', fog: '#F0F5F9', ...route.light,
  }],
];

/** The light map: bright at any hour, few and clear colours. Its roads have no edges, so they are darker than the land. */
export const EASY: Palette = {
  ...LIGHT[2][1], dark: false, land: '#F4F7FA', town: '#DFE6EE', townOpacity: 0.62, water: '#B4D6F0', road: '#C2CEDB', roadBig: '#9FB2C7', border: '#6F86A3', label2: '#43566D', waterLabel: '#2F6592', hill: 0, veilA: 0,
  sky: '#9CC9F0', horizon: '#EAF3FB', fog: '#F2F7FB',
};

const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255;
const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const srgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
/** Mix of two hex colours in linear light, so the middle does not turn muddy. */
export function mix(a: string, b: string, t: number): string {
  let s = '#';
  for (let i = 0; i < 3; i++) s += Math.round(srgb(lin(ch(a, i)) * (1 - t) + lin(ch(b, i)) * t) * 255).toString(16).padStart(2, '0');
  return s;
}
/** A colour of the real ground as it looks at this hour, the way the map lays the veil over the picture. */
export function under(h: string, p: Palette): string { let s = '#'; for (let i = 0; i < 3; i++) s += Math.round((ch(h, i) * (1 - p.veilA) + ch(p.veil, i) * p.veilA) * 255).toString(16).padStart(2, '0'); return s; }
/** the same as light, 0..1 per colour */
export const linear = (h: string): [number, number, number] => [lin(ch(h, 0)), lin(ch(h, 1)), lin(ch(h, 2))];
const grey = (h: string, t: number) => { const y = Math.round((ch(h, 0) * 0.3 + ch(h, 1) * 0.59 + ch(h, 2) * 0.11) * 255).toString(16).padStart(2, '0'); return mix(h, '#' + y + y + y, t); };

/** alt: sun altitude in degrees; cloud 0..1 takes some colour and contrast out of the land */
export function palette(alt: number, cloud = 0): Palette {
  const dark = alt < -1, keys = dark ? DARK : LIGHT;
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < alt) i++;
  const [a0, a] = keys[i - 1], [b0, b] = keys[i], t = Math.max(0, Math.min(1, (alt - a0) / (b0 - a0)));
  const out: Record<string, unknown> = { dark };
  for (const k of Object.keys(a) as (keyof Colors)[]) {
    const x = a[k], y = b[k];
    out[k] = typeof x === 'number' ? x + ((y as number) - x) * t : mix(x as string, y as string, t);
  }
  const p = out as unknown as Palette;
  if (cloud > 0.3) {
    const c = (cloud - 0.3) * 0.6;
    for (const k of ['land', 'wood', 'water', 'sky', 'horizon', 'fog', 'hillLight'] as const) p[k] = grey(p[k], c);
    p.hill *= 1 - c * 0.6;
  }
  return p;
}
