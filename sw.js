const C = 'tally-v2', FILES = ['./', 'index.html', 'style.css', 'apple.css', 'betrag.js', 'localapi.js', 'demo.js', 'app.js', 'manifest.json', 'icons/apple-touch-icon.png', 'icons/tally-icon.svg', 'icons/tally-wortmarke.svg', 'fonts/inter-latin.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request)));
});
