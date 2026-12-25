// Keeps the shell of the site for a bad connection on the road. Live data always comes from the network.
const CACHE = 'yura-2', KEEP = /^\/(assets|models|fonts|img|data)\//, MOST = 120;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).catch(() => {}).then(() => self.clients.claim())));
// some browsers give no storage (private windows, a full phone): then everything simply comes from the network
const find = (key) => caches.match(key).catch(() => undefined);
const store = async (key, r) => {
  try {
    const c = await caches.open(CACHE); await c.put(key, r);
    const all = await c.keys(); if (all.length > MOST) await Promise.all(all.slice(0, all.length - MOST).map((k) => c.delete(k))); // files of old builds
  } catch { /* no room: the site works without it */ }
};
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname === '/version.json') return;
  const load = async (key) => { const r = await fetch(e.request); if (r.status === 200) e.waitUntil(store(key, r.clone())); return r; };
  if (e.request.mode === 'navigate') e.respondWith(load('/').catch(async () => (await find('/')) ?? Response.error()));
  else if (KEEP.test(u.pathname)) e.respondWith(find(e.request).then((hit) => hit ?? load(e.request)));
});
