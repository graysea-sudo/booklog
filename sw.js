// 오프라인 실행용 캐시. 파일을 바꾸면 VERSION을 올려 주세요.
const VERSION = 'booklog-v18';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'zxing.min.js', 'cloud.js', 'firebase.js', 'firebase-config.js', 'app-config.js', 'manifest.webmanifest', 'icon-navy-180.png', 'icon-navy-192.png', 'icon-navy-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return; // 책 정보 API 등 외부 요청은 그대로
  // 네트워크 우선, 실패하면 캐시 (업데이트가 바로 반영되도록)
  // cache:'no-cache' → 폰에 저장된 옛 파일 대신 서버에 최신인지 확인 (새 버전이 바로 보이도록)
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true})));
});
