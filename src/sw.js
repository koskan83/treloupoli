/**
 * Service worker: the game opens without the internet. The build writes the public files into FILES and a fingerprint of them into VERSION (vite.config.ts).
 * The small things are kept at once, a model when it has been used; all of it (some 45 MB) only where the game was put on the device like an app.
 * Files whose name carries a fingerprint come from the store at once. Everything else is asked from the net first, so nobody is left with an old game, and comes from the store when the net is silent.
 */
const VERSION = '__VERSION__', FILES = __FILES__, STORE = `treloupoli-${VERSION}`, PATIENCE = 4000;
const here = new URL('./', self.location).href, MARK = new Map(FILES), keyOf = (file) => `${here}${file}?v=${MARK.get(file)}`, big = (file) => file.startsWith('models/');

async function fill(everything) {
  const store = await caches.open(STORE), olds = await Promise.all((await caches.keys()).filter((k) => k.startsWith('treloupoli-') && k !== STORE).map((k) => caches.open(k)));
  const one = async ([file]) => {
    const key = keyOf(file); if (await store.match(key)) return;
    for (const old of olds) { const hit = await old.match(key); if (hit) { await store.put(key, hit); return; } } // unchanged since the version before
    if (big(file) && !everything) return;
    const res = await fetch(here + file, { cache: 'no-cache' }); if (!res.ok) throw new Error(`${file} ${res.status}`); await store.put(key, res);
  };
  for (let i = 0; i < FILES.length; i += 6) await Promise.all(FILES.slice(i, i + 6).map(one)); // a few at a time: somebody is playing meanwhile
}
self.addEventListener('install', (e) => { e.waitUntil(fill(false).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('treloupoli-') && k !== STORE) await caches.delete(k); await self.clients.claim(); })()); });
self.addEventListener('message', (e) => { if (e.data === 'all') e.waitUntil(fill(true).catch(() => { /* the next visit goes on from here */ })); });

self.addEventListener('fetch', (e) => {
  const q = e.request, url = q.url.split(/[?#]/)[0]; if (q.method !== 'GET' || !url.startsWith(here)) return;
  const file = url.slice(here.length) || 'index.html'; if (!MARK.has(file)) return;
  e.respondWith((async () => {
    const store = await caches.open(STORE), mine = await store.match(keyOf(file));
    if (mine && file.startsWith('assets/')) return mine;
    let clock; const late = new Promise((r) => { clock = setTimeout(() => r(null), PATIENCE); });
    try {
      const net = fetch(q), res = await (mine ? Promise.race([net, late]) : net);
      if (!res || !res.ok) return mine ?? res;
      if (!mine && big(file)) e.waitUntil(store.put(keyOf(file), res.clone()).catch(() => { /* no room */ }));
      return res;
    } catch (err) { if (mine) return mine; throw err; } finally { clearTimeout(clock); }
  })());
});
