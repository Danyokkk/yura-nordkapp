/** JSON that Vercel's CDN keeps for everybody: thousands of viewers cost one call. Old data is better than an error. */
export const json = (data: unknown, seconds: number, stale: number): Response =>
  Response.json(data, {
    headers: {
      'cache-control': `public, max-age=${Math.min(30, seconds)}`,
      'vercel-cdn-cache-control': `public, s-maxage=${seconds}, stale-while-revalidate=${stale}, stale-if-error=86400`,
    },
  });
export const fail = (status: number, error: string): Response => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });
