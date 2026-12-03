// '빼기' 버전(함께 기능 없음)용. tools/make_private.py가 만듭니다.
const PREFIX = 'booklog-private-', VERSION = PREFIX + 'v19';
const FILES = ['./', 'index.html', 'manifest.webmanifest', '../style.css', '../app.js', '../zxing.min.js', '../cloud.js', '../firebase.js', '../firebase-config.js', '../app-config.js', '../icon-navy-180.png', '../icon-navy-192.png', '../icon-navy-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
