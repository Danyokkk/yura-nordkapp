// While he lives in a flat, a wool rug lies under his table on the map and a floor lamp burns beside him: one sees from afar that he is not on the road.
import { CanvasTexture, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshStandardMaterial, PointLight, SRGBColorSpace, Vector2, type BufferGeometry, type Sprite, type SpriteMaterial } from 'three';
import { lite } from '../core/device.ts';
import { glow } from './fall.ts';

const canvas = (w: number, h: number): CanvasRenderingContext2D => Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })!;
const picture = (g: CanvasRenderingContext2D): CanvasTexture => { const t = new CanvasTexture(g.canvas); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t; };
/** cream wool with thin dark lozenges, the same as in his room */
function wool(): CanvasTexture {
  const S = 512, N = lite ? 256 : S, g = canvas(N, N), R = S / 2; g.scale(N / S, N / S); g.fillStyle = '#d8ccb6'; g.fillRect(0, 0, S, S);
  let s = 7; const r = (): number => ((s = (s * 16807) % 2147483647) / 2147483647), wave = (x: number): number => Math.sin(x * 0.041) * 3 + Math.sin(x * 0.113 + 1) * 1.6;
  g.lineCap = 'round'; g.strokeStyle = '#4b4037';
  for (const dir of [1, -1]) for (let k = -4; k <= 8; k++) { g.lineWidth = 6.5; g.beginPath(); for (let x = -20; x <= S + 20; x += 8) { const y = R + dir * (x - R) * 0.72 + (k - 2) * 150 + wave(x + k * 90); if (x === -20) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
  const im = g.getImageData(0, 0, N, N), d = im.data, up = new Float32Array(N);
  for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) { const k = 1 + (up[x] = up[x] * 0.66 + (r() - 0.5) * 0.26); d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; } // the pile: short threads
  g.putImageData(im, 0, 0);
  const e = g.createRadialGradient(R, R, R * 0.86, R, R, R); e.addColorStop(0, 'rgba(60,46,32,0)'); e.addColorStop(1, 'rgba(60,46,32,.38)'); g.fillStyle = e; g.fillRect(0, 0, S, S);
  return picture(g);
}
/** the bulb shines through the linen: brightest in the middle, darker at the seams */
function linen(): CanvasTexture {
  const g = canvas(64, 64), l = g.createLinearGradient(0, 64, 0, 0); for (const [at, c] of [[0, '#8f5a26'], [0.05, '#e2a259'], [0.4, '#ffdda6'], [0.62, '#ffe3b2'], [0.95, '#d9964f'], [1, '#7d4d20']] as const) l.addColorStop(at, c);
  g.fillStyle = l; g.fillRect(0, 0, 64, 64); for (let x = 0; x < 64; x += 2) { g.fillStyle = `rgba(120,70,25,${x % 4 ? 0.05 : 0.09})`; g.fillRect(x, 0, 1, 64); } return picture(g);
}
export interface Home { root: Group; /** 0 night, 1 day */ day(k: number): void; halo: Sprite }
/** In the space of his body: he looks along +Z and sits at the origin. */
export function homely(): Home {
  const root = new Group(), put = (g: BufferGeometry, m: MeshStandardMaterial, casts = true): Mesh => { const o = new Mesh(g, m); o.castShadow = casts; o.receiveShadow = true; o.frustumCulled = false; root.add(o); return o; };
  const edge = new MeshStandardMaterial({ color: '#a8997f', roughness: 1 }), rug = put(new CylinderGeometry(0.8, 0.81, 0.014, 72), edge, false); rug.material = [edge, new MeshStandardMaterial({ map: wool(), roughness: 1 }), edge] as never; rug.position.set(0, 0.007, 0.3); rug.rotation.y = 0.5;
  const lamp = new Group(); lamp.position.set(-0.12, 0, -0.78); root.add(lamp);
  const turned = (l: [number, number][], n: number): LatheGeometry => new LatheGeometry(l.map(([x, y]) => new Vector2(x, y)), n);
  const brass = new MeshStandardMaterial({ color: '#8a6a3c', metalness: 0.85, roughness: 0.36 }), cloth = new MeshStandardMaterial({ color: '#efe2ca', roughness: 0.95, side: DoubleSide, emissive: '#ffffff', emissiveMap: linen() });
  lamp.add(put(turned([[0, 0], [0.135, 0], [0.14, 0.006], [0.138, 0.014], [0.12, 0.02], [0.018, 0.028], [0.0095, 0.045], [0.0085, 1.2], [0.014, 1.205], [0.014, 1.235], [0, 1.24]], 40), brass), put(turned([[0.198, 1.08], [0.2, 1.084], [0.152, 1.362], [0.149, 1.366]], 48), cloth, false));
  const bulb = new PointLight('#ffb46a', 1, 3.4, 1.8), halo = glow(1.15, '#ffbe78'); bulb.position.y = halo.position.y = 1.22; lamp.add(bulb, halo);
  return { root, day(k) { bulb.intensity = 2.3 - 1.5 * k; cloth.emissiveIntensity = 1.15 - 0.6 * k; (halo.material as SpriteMaterial).opacity = 0.42 * (1 - k); }, halo };
}
