/* Offline copy of CropView Lab. Network first (4 s), saved copy when there is no signal. Scope: /lab/ only. */
const CACHE = 'cvlab-3.8.0-beta';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'lab-core.js', 'manifest.json', 'vendor/sensor-core.js', 'vendor/jszip.min.js',
  'vendor/comfortaa-latin-400-normal.woff2', 'vendor/comfortaa-latin-700-normal.woff2', '../icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('cvlab-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    net.catch(() => {});
    return Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]).then(r => r.ok ? r : saved, () => saved);
  })());
});
