// 카메라 봇 service worker (v10): offline shell + Web Share Target receiver.
const CACHE = 'camera-bot-v10';
const SHELL = ['./', './index.html', './app.js', './providers.js', './director.js', './auteur.js', './catalog.js', './models.json', './keys.enc.js', './style.css', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'cb-share').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const fd = await e.request.formData();
      const f = fd.get('image');
      if (f && f.size) await (await caches.open('cb-share')).put('shared-image', new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg' } }));
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // API calls go straight to network, never cached
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
