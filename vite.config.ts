import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';

const build = Date.now().toString(36);
/** version.json tells open pages that a newer build is online */
const version: Plugin = { name: 'version', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build }) }); } };

/** Link previews need whole addresses. Vercel tells the build which address the site has. */
const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '';
const address: Plugin = { name: 'address', transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%SITE%', site) } };

/** The map comes in a piece of its own beside the words. The page names its files at once, so the browser does not learn about them one after another. */
const ahead: Plugin = {
  name: 'ahead', apply: 'build', // the scene next to him is only named: near.ts asks for its code when the page is calm
  transformIndexHtml: {
    order: 'post',
    handler(_html, ctx) {
      const all = Object.values(ctx.bundle ?? {}).filter((c) => c.type === 'chunk'), of = (f: string) => all.find((c) => c.fileName === f), main = all.find((c) => c.isEntry), stage = all.find((c) => c.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/stage.ts'));
      const want = new Set<string>(), add = (f: string): void => { if (want.has(f) || f === main?.fileName || main?.imports.includes(f)) return; want.add(f); of(f)?.imports.forEach(add); };
      if (stage) add(stage.fileName); const now = [...want], world = all.find((c) => c.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/three/world.ts')); if (world) add(world.fileName);
      return [...now.map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, fetchpriority: 'low', href: '/' + f }, injectTo: 'head' as const })), { tag: 'meta', attrs: { name: 'near', content: [...want].slice(now.length).map((f) => '/' + f).join(' ') }, injectTo: 'head' as const }];
    },
  },
};

/** The functions of the api folder, also while developing and in the local preview: the same code that runs on Vercel, and like its CDN this keeps the answers. */
type Load = (file: string) => Promise<Record<string, unknown>>;
type Answer = { status: number; headers: [string, string][]; body: Buffer };
const serve = (load: Load): Connect.NextHandleFunction => {
  const kept = new Map<string, { until: number; answer: Promise<Answer> }>();
  const ask = async (file: string, url: URL): Promise<Answer> => {
    const r = await ((await load(file)).GET as (r: Request) => Promise<Response>)(new Request(url)), s = /s-maxage=(\d+)/.exec(r.headers.get('vercel-cdn-cache-control') ?? '')?.[1];
    kept.get(url.href)!.until = Date.now() + (r.ok ? +(s ?? 0) * 1e3 : 0);
    return { status: r.status, headers: [...r.headers], body: Buffer.from(await r.arrayBuffer()) };
  };
  return async (req, res, next) => {
    const name = /^\/api\/(\w+)(?=\?|$)/.exec(req.url ?? '')?.[1], file = resolve(`api/${name}.ts`);
    if (!name || !existsSync(file)) return next();
    const url = new URL(req.url!, 'http://localhost');
    try {
      let k = kept.get(url.href);
      if (!k || k.until < Date.now()) { k = { until: Infinity, answer: Promise.resolve(null as never) }; kept.set(url.href, k); k.answer = ask(file, url); }
      const a = await k.answer;
      res.statusCode = a.status; a.headers.forEach(([n, v]) => res.setHeader(n, v)); res.end(a.body);
    } catch (e) { kept.delete(url.href); next(e); }
  };
};
const api: Plugin = {
  name: 'api',
  configureServer(s) { s.middlewares.use(serve((f) => s.ssrLoadModule(f))); },
  configurePreviewServer(s) { s.middlewares.use(serve((f) => import(pathToFileURL(f).href))); },
};

/** The styles stand in the page itself: the first picture waits for one file and not for two. */
const dressed: Plugin = {
  name: 'dressed', apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html, ctx) => html.replace(/<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"[^>]*>/g, (link, file: string) => { const css = ctx.bundle?.[file]; return css?.type === 'asset' ? `<style>${css.source}</style>` : link; }),
  },
};
export default defineConfig({
  plugins: [version, address, dressed, ahead, api],
  define: { __BUILD__: JSON.stringify(build) },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // Safari 16: iPhones before iOS 16.4 cannot read some of the newest syntax, and one such place stops the whole page. A piece that is loaded later does not ask for the styles again, they are in the page.
  build: { target: ['es2022', 'safari16'], assetsInlineLimit: 2048, chunkSizeWarningLimit: 1300, modulePreload: { resolveDependencies: (_file, deps) => deps.filter((f) => !f.endsWith('.css')) } },
});
