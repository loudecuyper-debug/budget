// Verhoog VERSION bij elke publicatie, anders blijft het toestel de oude bestanden gebruiken.
const VERSION = '4';
const PREFIX = 'budget:' + new URL(self.registration.scope).pathname + ':';
const CACHE = PREFIX + VERSION, FONTS = 'budget-fonts';
const CSS = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@700;800&family=Outfit:wght@400;500;600;700&display=swap';
const FILES = ['./', 'style.css', 'main.js', 'logic.js', 'migrate.js', 'store.js', 'context.js', 'parts.js', 'add.js', 'plan.js', 'start.js', 'vendor/preact-htm.js', 'manifest.json', 'icons/icon.png'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
  // Lettertypes ook meteen bewaren; lukt dat niet, dan werkt de app met het gewone lettertype.
  try {
    const fonts = await caches.open(FONTS), res = await fetch(CSS), text = await res.clone().text();
    await fonts.put(CSS, res);
    await Promise.all((text.match(/https:\/\/fonts\.gstatic\.com[^)]+/g) || []).map(async (u) => fonts.put(u, await fetch(u))));
  } catch (err) { /* geen internet of geblokkeerd */ }
  await self.skipWaiting();
})()));
// Wis enkel eigen oude versies: andere apps delen dit adres.
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // De testversie staat in een submap en regelt zichzelf.
  if (url.href.startsWith(self.registration.scope + 'test/')) return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith((async () => {
      const cache = await caches.open(FONTS), hit = await cache.match(e.request.url, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') cache.put(e.request.url, res.clone());
      return res;
    })());
  } else if (e.request.url.startsWith(self.registration.scope)) {
    e.respondWith((async () => {
      // Eerst het netwerk, zodat een oude cache nooit een witte pagina blijft tonen.
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request.mode === 'navigate' ? './' : e.request, res.clone());
        return res;
      } catch (err) {
        return (await cache.match(e.request.mode === 'navigate' ? './' : e.request)) || Response.error();
      }
    })());
  }
});
