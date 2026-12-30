// Answers that were asked for before the code that reads them had come. Each of them can be taken once.
const kept = new Map<string, { p: Promise<Response>; own: AbortController; end: ReturnType<typeof setTimeout> }>();
export function ask(url: string, priority: 'high' | 'low' | 'auto' = 'auto'): void {
  if (kept.has(url)) return; const own = new AbortController(), p = fetch(url, { signal: own.signal, priority } as RequestInit); p.catch(() => {});
  kept.set(url, { p, own, end: setTimeout(() => { kept.delete(url); own.abort(); }, 6e4) }); // nobody has come for it
}
/** The answer that is on its way already, otherwise a new one. From now on it lives as long as the one who takes it lets it; one that broke on its way is asked for again. */
export function asked(url: string, signal: AbortSignal): Promise<Response> {
  const k = kept.get(url), anew = (): Promise<Response> => fetch(url, { signal }); if (!k) return anew(); kept.delete(url); clearTimeout(k.end);
  if (signal.aborted) k.own.abort(); else signal.addEventListener('abort', () => k.own.abort(), { once: true }); return k.p.catch(anew);
}
/** A picture from the net, decoded beside the page. Three tries: on the road the line breaks. */
export async function bitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap | null> {
  for (let n = 1; ; n++) try {
    const r = await asked(url, signal ?? AbortSignal.timeout(15e3)); if (r.status === 404 || r.status === 204) return null; if (!r.ok) throw Error('' + r.status);
    return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch (e) { if (n > 2 || signal?.aborted) throw e; await new Promise((f) => setTimeout(f, n * 900)); }
}
