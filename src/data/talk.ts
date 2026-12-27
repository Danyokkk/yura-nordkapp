// The live chat of his stream, straight from Twitch to this browser, without an account. Nothing of it is kept.
import { TWITCH } from '../core/config.ts';
import { gone, line, say, type Say } from '../core/irc.ts';

/** Listens until the returned function is called; a broken line is joined again by itself. */
export function hearChat(said: (s: Say) => void, taken: (g: { id?: string; user?: string }) => void): () => void {
  let ws: WebSocket | null = null, tries = 0, over = false, last = 0;
  const join = (): void => {
    if (over) return; if (ws) taken({}); // what the moderators have removed in between nobody tells: start afresh
    const s = (ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443')); last = Date.now();
    s.onopen = () => { for (const t of ['CAP REQ :twitch.tv/tags twitch.tv/commands', `NICK justinfan${10000 + Math.floor(Math.random() * 80000)}`, `JOIN #${TWITCH}`]) s.send(t); };
    s.onmessage = (e) => {
      last = Date.now(); tries = 0;
      for (const raw of String(e.data).split('\r\n')) { if (raw.startsWith('PING')) { s.send('PONG' + raw.slice(4)); continue; } const l = raw ? line(raw) : null; if (!l) continue; if (l.command === 'RECONNECT') { s.close(); return; } const g = gone(l); if (g) taken(g); else { const m = say(l); if (m) said(m); } }
    };
    s.onclose = () => { if (!over && ws === s) setTimeout(join, Math.min(60e3, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6)); };
  };
  join(); const watch = setInterval(() => { if (Date.now() - last > 36e4) ws?.close(); }, 6e4); // Twitch says something at least every five minutes
  return () => { over = true; clearInterval(watch); ws?.close(); };
}
