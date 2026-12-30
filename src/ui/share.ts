// The share card: a photo of Yura right now from the 3D scene, the live sentence and the board. One picture for Telegram, Instagram and friends.
import { km } from '../core/format.ts';
import { numbers } from '../live.ts';
import { $, h, toast } from './dom.ts';
import { icon } from './icons.ts';
import { nearPhoto } from './near.ts';
import { sentence } from './say.ts';
import { boardPicture } from './signs.ts';

const W = 1080, H = 1350, M = 64;
export const siteUrl = (): string => location.origin + '/';

function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of text.split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; }
  return line ? [...out, line] : out;
}
async function draw(): Promise<Blob | null> {
  await document.fonts.load('700 40px "Road UA"').catch(() => {});
  const photo = await nearPhoto(W, H, { left: 0, right: 0, top: 130, bottom: 480 }), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  if (photo) g.drawImage(photo, 0, 0); else { const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#0a1a36'); s.addColorStop(0.7, '#2c5a94'); s.addColorStop(1, '#dbe6f2'); g.fillStyle = s; g.fillRect(0, 0, W, H); }
  const veil = (y0: number, y1: number, a: number) => { const s = g.createLinearGradient(0, y0, 0, y1); s.addColorStop(0, `rgba(5,12,26,${a})`); s.addColorStop(1, 'rgba(5,12,26,0)'); g.fillStyle = s; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
  veil(0, 520, 0.8); veil(H, H - 420, 0.78);
  // the sentence
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  let size = 74, rows: string[] = [];
  do { g.font = `700 ${size}px "Road UA", sans-serif`; rows = wrap(g, sentence(), W - M * 2 - 90); size -= 4; } while (rows.length > 3 && size > 40);
  rows.forEach((r, i) => g.fillText(r, M, M + size + i * size * 1.16));
  // the board
  const led = boardPicture(W - M * 2 - 40), bw = W - M * 2, bh = Math.round(((bw - 40) * led.height) / led.width) + 78, y = H - M - 62 - bh;
  g.fillStyle = '#14171b'; g.beginPath(); g.roundRect(M, y, bw, bh, 20); g.fill(); g.strokeStyle = '#30363d'; g.lineWidth = 3; g.stroke();
  g.drawImage(led, M + 20, y + 20, bw - 40, ((bw - 40) * led.height) / led.width);
  g.font = '500 30px "Road UA", sans-serif'; g.fillStyle = '#c7ced6'; g.fillText($('board').querySelector('.board-cap span')!.textContent!, M + 24, y + bh - 20);
  g.textAlign = 'right'; g.fillText($('led-cap2').textContent!, W - M - 24, y + bh - 20); g.textAlign = 'left';
  g.font = '700 36px "Road UA", sans-serif'; g.fillStyle = '#fff'; g.fillText(location.host.replace(/^www\./, ''), M, H - M + 4);
  g.font = '500 26px "Road UA", sans-serif'; g.fillStyle = '#c7ced6'; g.textAlign = 'right'; g.fillText('3D-малюнок за живими даними', W - M, H - M + 2); g.textAlign = 'left';
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
}

let busy = false;
export async function shareCard(): Promise<void> {
  if (busy) return;
  busy = true; toast('Готую картку…');
  const blob = await draw().catch((e) => { console.warn(e); return null; }); busy = false;
  if (!blob) { toast('Картка не вийшла, спробуйте ще раз'); return; }
  const n = numbers(), text = `${sentence()}.${n.rem > 0 ? ` До Нордкапу ${km(n.rem)} км.` : ''} Наживо:`, file = new File([blob], 'yura-nordkapp.jpg', { type: 'image/jpeg' }), url = URL.createObjectURL(blob);
  const can = !!navigator.canShare?.({ files: [file] });
  const d = h<HTMLDialogElement>(`<dialog class="card-dlg" aria-label="Картка для друзів"><img alt="Юра зараз" width="${W}" height="${H}"><div class="card-acts">${can ? `<button type="button" class="plate go" data-a="send">${icon('share', 20)}Поділитися</button>` : ''}<a class="plate${can ? '' : ' go'}" download="yura-nordkapp.jpg">${icon('download', 20)}Завантажити</a><button type="button" class="plate" data-a="link">Скопіювати посилання</button></div><button type="button" class="card-x" aria-label="Закрити">${icon('close', 22)}</button></dialog>`);
  d.querySelector('img')!.src = url; d.querySelector('a')!.href = url;
  d.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (t === d || t.closest('.card-x')) d.close();
    if (a === 'send') void navigator.share({ files: [file], text, url: siteUrl() }).catch(() => {});
    if (a === 'link') void navigator.clipboard.writeText(`${text} ${siteUrl()}`).then(() => toast('Посилання скопійовано'), () => toast('Браузер не дав скопіювати'));
  });
  d.addEventListener('close', () => { d.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); });
  toast(''); document.body.append(d); d.showModal();
}
