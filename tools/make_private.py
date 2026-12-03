# 원래 앱(index.html)에서 '함께' 기능만 뺀 버전('빼기', private/)을 다시 만듭니다.
# 원래 앱을 반영할 때마다 실행하세요:  python3 tools/make_private.py
# private/는 원래 앱의 app.js, style.css 등을 그대로 불러 쓰고, '함께' 탭과 '함께 보기 계정' 설정만 숨깁니다.
import re, os
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..') + '/'
P = R + 'private/'
os.makedirs(P, exist_ok=True)

h = open(R + 'index.html').read()
# 원래 앱 파일을 한 단계 위에서 불러오기
h = re.sub(r'(href|src)="(?!https?:|#|data:|\.\./)([^"]+\.(?:png|css|js|svg)(?:\?[^"]*)?)"', r'\1="../\2"', h)
h = h.replace('<title>오늘의책장 - 독서·공부 기록</title>', '<title>오늘의책장</title>')
# '함께' 탭/화면/설정 숨김 (요소는 남겨 둬야 app.js, cloud.js가 그대로 동작해요)
blk = '<h2>함께 보기 계정</h2>\n    <div id="acct"></div>'
assert blk in h and 'data-v="team"' in h, '함께 관련 요소를 찾지 못했어요'
h = h.replace(blk, '<div class="no-team">' + blk + '</div>', 1)
h = h.replace('</head>', '<style>.tabs button[data-v="team"],#v-team,.no-team{display:none!important}.tabs{grid-template-columns:repeat(4,1fr)!important}</style>\n</head>', 1)
assert 'href="manifest.webmanifest"' in h
open(P + 'index.html', 'w').write(h)

m = open(R + 'manifest.webmanifest').read()
m = m.replace('"src": "icon-', '"src": "../icon-')
open(P + 'manifest.webmanifest', 'w').write(m)

sw = open(R + 'sw.js').read()
v = re.search(r"booklog-v(\d+)", sw).group(1)
open(P + 'sw.js', 'w').write(f"""// '빼기' 버전(함께 기능 없음)용. tools/make_private.py가 만듭니다.
const PREFIX = 'booklog-private-', VERSION = PREFIX + 'v{v}';
const FILES = ['./', 'index.html', 'manifest.webmanifest', '../style.css', '../app.js', '../zxing.min.js', '../cloud.js', '../firebase.js', '../firebase-config.js', '../app-config.js', '../icon-navy-180.png', '../icon-navy-192.png', '../icon-navy-512.png'];
self.addEventListener('install', e => {{ e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); }});
self.addEventListener('activate', e => {{ e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); }});
self.addEventListener('fetch', e => {{
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, {{ cache: 'no-cache' }}).then(r => {{ const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); return r; }})
    .catch(() => caches.match(e.request, {{ ignoreSearch: true }})));
}});
""")
print('private/ 만들었어요 (sw', v + ')')
