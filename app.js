/* 오늘의책장 - 서버 없이 기기 안(localStorage)에만 저장하는 독서·공부 기록 앱 */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const fmtMin = m => { m = +m || 0; const h = Math.floor(m/60), r = m%60; return h ? (r ? `${h}시간 ${r}분` : `${h}시간`) : `${r}분`; };


/* ---------- 화면 색(테마) ---------- */
// 밝은 화면 색만 바꾸고, 어두운 화면(다크 모드) 색은 그대로 둠
const THEMES = {
  sage:  { name:'크림·세이지', bg:'#f6f4ee', soft:'#fbfaf6', ink:'#3f4640', sub:'#878e88', line:'#e5e2d8', accent:'#7fa38a', accentSoft:'#e2ece4', sun:'#c9776b', sat:'#6f93b8', butter:'#f1e9cc', shadow:'rgba(90,110,95,.10)' },
  sky:   { name:'하늘·블루',   bg:'#f2f5f9', soft:'#f8fafc', ink:'#34404d', sub:'#7d8a98', line:'#dfe6ee', accent:'#6b93bd', accentSoft:'#e2ebf5', sun:'#d2747f', sat:'#5f86c4', butter:'#e6eef8', shadow:'rgba(70,100,140,.10)' },
  beige: { name:'베이지·코랄', bg:'#f8f3ec', soft:'#fcf9f5', ink:'#4a4038', sub:'#978c81', line:'#ebe2d6', accent:'#d19676', accentSoft:'#f5e5d9', sun:'#c96f62', sat:'#7b97bd', butter:'#f4eacb', shadow:'rgba(150,110,80,.10)' },
  pink:  { name:'분홍',        bg:'#fdf3f1', soft:'#fff8f6', ink:'#4a3b3e', sub:'#9a8a8d', line:'#f3dfdc', accent:'#ef8fa6', accentSoft:'#fde3e9', sun:'#e7798a', sat:'#86a6d8', butter:'#fdf0b5', shadow:'rgba(239,143,166,.14)' },
};
const DARK = { bg:'#221a1c', soft:'#382c30', ink:'#f3e6e8', sub:'#b9a6aa', line:'#4a3a3e', accent:'#f2a2b5', accentSoft:'#5a3a44', sun:'#f29aa8', sat:'#9cb7e3', butter:'#6b5d2c' };
const THKEY = (window.STORAGE_PREFIX || '') + 'booklog.theme';
// 화면 색은 아이마다: 아이에 정한 색이 없으면 순서대로 크림·세이지, 베이지·코랄, 하늘·블루, 분홍
const KID_THEMES = ['sage', 'beige', 'sky', 'pink'];
let themeId = 'sage';
try { const k = JSON.parse(localStorage.getItem((window.STORAGE_PREFIX || '') + 'booklog.kids') || 'null');
  if (k && Array.isArray(k.list) && k.list.length) { const i = Math.max(0, k.list.findIndex(x => x.id === k.cur)), kid = k.list[i];
    themeId = kid.theme || KID_THEMES[i % KID_THEMES.length]; } } catch {}
if (!THEMES[themeId]) themeId = 'sage';
const theme = () => THEMES[themeId];
function applyTheme(){
  const t = theme(), st = document.documentElement.style, ld = (l, d) => `light-dark(${l},${d})`;
  st.setProperty('--bg', ld(t.bg, DARK.bg)); st.setProperty('--soft', ld(t.soft, DARK.soft));
  st.setProperty('--ink', ld(t.ink, DARK.ink)); st.setProperty('--sub', ld(t.sub, DARK.sub));
  st.setProperty('--line', ld(t.line, DARK.line)); st.setProperty('--pink', ld(t.accent, DARK.accent));
  st.setProperty('--pink-soft', ld(t.accentSoft, DARK.accentSoft)); st.setProperty('--sun', ld(t.sun, DARK.sun));
  st.setProperty('--sat', ld(t.sat, DARK.sat)); st.setProperty('--butter', ld(t.butter, DARK.butter));
  st.setProperty('--shadow', ld(t.shadow, 'rgba(0,0,0,.3)'));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = t.bg;
}
applyTheme();

/* ---------- 저장소 ---------- */
// 테스트 버전은 STORAGE_PREFIX로 실제 앱과 저장 공간을 분리
const SP = window.STORAGE_PREFIX || '';
// 아이별 기록: 처음 아이(k0)는 예전 키 그대로 써서 기존 기록이 그대로 남음, 다른 아이는 키 끝에 .아이id
const KIDKEY = SP + 'booklog.kids';
const GRADES = ['6세','7세','초1','초2','초3','초4','초5','초6','중1','중2','중3','고1','고2','고3'];
let kids = { list: [{ id:'k0', name:'' }], cur: 'k0' };
try { const k = JSON.parse(localStorage.getItem(KIDKEY) || 'null'); if (k && Array.isArray(k.list) && k.list.length) kids = k; } catch {}
if (!kids.list.some(k => k.id === kids.cur)) kids.cur = kids.list[0].id;
const kidSuffix = id => id === 'k0' ? '' : '.' + id;
const dataKey = id => SP + 'booklog.v1' + kidSuffix(id), catKey = id => SP + 'booklog.cats' + kidSuffix(id);
const KEY = dataKey(kids.cur), CKEY = catKey(kids.cur), KKEY = SP + 'booklog.kakao';
const saveKids = (sync = true) => { try { localStorage.setItem(KIDKEY, JSON.stringify(kids)); } catch {} if (sync && window.Cloud && window.Cloud.saveKids) window.Cloud.saveKids(kidsForSync()); };
// 계정에 올리는 아이 목록: 지운 아이(gone)도 같이 올려서 다른 기기에서 다시 살아나지 않게
const kidsForSync = () => ({ list: kids.list.map(k => ({...k})), gone: kids.gone || [] });
const curKid = () => kids.list.find(k => k.id === kids.cur) || kids.list[0];
// 학년도(3월~다음 해 2월) y 의 학년. 학년은 '기준 학년도(gy)에 몇 학년(gi)'으로 저장해 해마다 자동으로 올라감
const gradeOf = (kid, y) => { if (!kid || kid.gy == null) return ''; const i = kid.gi + (y - kid.gy); return GRADES[i] || ''; };
const schoolYearOf = d => d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
const kidLabel = (kid, y) => [kid.name || '이름 없음', gradeOf(kid, y ?? schoolYearOf(new Date()))].filter(Boolean).join(' ');
const showKids = () => kids.list.length > 1 || !!kids.list[0].name;
let db = { books:{}, records:[] };
// 카테고리 글자 색 ('' = 기본 글자색)
const TEXT_PALETTE = ['', '#d6455d', '#e07b39', '#b8860b', '#2f9e6e', '#2f7fc1', '#7b5cc4', '#c2489a', '#8a6a4f'];
const tcStyle = c => c.textColor ? ` style="color:${esc(c.textColor)}"` : '';
const palHtml = c => `<div class="pal">
      <div class="pal-row"><span>글자 색</span><div class="swatches">${TEXT_PALETTE.map(p => `<button class="sw tc${p===(c.textColor||'')?' on':''}" data-act="text" data-v="${p}" aria-label="${p ? '글자 색' : '기본 글자 색'}"><span${p ? ` style="color:${p}"` : ''}>가</span></button>`).join('')}</div></div>
    </div>`;
const ICON_PAL = '<svg viewBox="0 0 24 24"><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-.9.7-1.6 1.7-1.6h2.2a3.8 3.8 0 0 0 3.8-3.8C20.5 6.9 16.7 3.5 12 3.5z"/><circle cx="7.6" cy="11.6" r="1.2"/><circle cx="10" cy="7.6" r="1.2"/><circle cx="14.6" cy="7.6" r="1.2"/></svg>';
let rowPal = '';
const PALETTE = ['#f4a6b8','#f7b89c','#f5d98b','#a8d8c4','#a9c8ec','#c7b3e6','#e9a9d6','#c9b8a6'];
const DEFAULT_CATS = [
  { id:'kbook', name:'한글책', kind:'book', color:'#f4a6b8' },
  { id:'ebook', name:'영어책', kind:'book', color:'#f7b89c' },
  { id:'study', name:'공부', kind:'time', color:'#a8d8c4' }
];
let cats = DEFAULT_CATS.map(c => ({...c}));
function load(){
  try { const raw = localStorage.getItem(KEY); if (raw) db = Object.assign({books:{},records:[]}, JSON.parse(raw)); } catch(e){ console.warn(e); }
  try { const c = JSON.parse(localStorage.getItem(CKEY) || 'null'); if (Array.isArray(c) && c.length) cats = c; } catch {}
  // 예전 버전 기록(항목 없음) → 기본 항목으로
  for (const r of db.records) if (!r.cat) { r.cat = r.type === 'study' ? 'study' : 'kbook'; r.catName = catById(r.cat).name; }
}
function persist(){
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch(e){ toast('저장에 실패했습니다: ' + e.message); return false; }
}
function saveCats(sync = true){ try { localStorage.setItem(CKEY, JSON.stringify(cats)); } catch {} if (sync && window.Cloud) window.Cloud.saveCats(cats); }
const arOn = c => c.kind === 'book' && (c.ar ?? /영어|집중/.test(c.name || ''));
const catById = id => cats.find(c => c.id === id) || { id, name: (db.records.find(r => r.cat === id) || {}).catName || '기타', kind:'time', color:'#c9b8a6' };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
// 개인 키(설정에서 입력)가 있으면 그걸, 없으면 앱 공용 키(app-config.js)를 사용
const getKakaoKey = () => { let k = ''; try { k = localStorage.getItem(KKEY) || ''; } catch {} return k || window.KAKAO_REST_KEY || ''; };
const DOW = '일월화수목금토';

/* ---------- 공통 UI ---------- */
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(()=>t.hidden = true, 2400); }
function show(v){
  $$('.view').forEach(e => e.classList.toggle('active', e.id === 'v-'+v));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'home') renderHome();
  if (v === 'books') renderShelf();
  if (v === 'stats') renderSub();
  if (v === 'set') { renderCatEdit(); renderKidEdit(); renderThemes(); renderStat(); }
  if (window.Cloud) window.Cloud.onShow(v);
  window.scrollTo(0,0);
}
$$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.v));
// 카카오 썸네일은 표지 비율이 다르면 흰 여백을 붙여 줌 → 원본 그림 주소를 쓰고, 안 열리면 썸네일로
function coverSrc(u){
  const m = /^https?:\/\/search\d*\.kakaocdn\.net\/thumb\/[^?]*\?.*?fname=([^&]+)/.exec(u || '');
  if (!m) return u || '';
  try { return decodeURIComponent(m[1]).replace(/^http:/, 'https:'); } catch { return u; }
}
const coverFb = u => coverSrc(u) !== u ? ` onerror="if(this.src!==this.dataset.fb)this.src=this.dataset.fb" data-fb="${esc(u)}"` : '';
const coverHtml = (b, cls='cover') => b && b.cover ? `<img class="${cls}" src="${esc(coverSrc(b.cover))}"${coverFb(b.cover)} alt="" referrerpolicy="no-referrer">` : `<div class="${cls}">책</div>`;
// 내용(메모) 안의 책 그림: 글자 사이에 [[b:책id]] 로 저장
const BTOK = /\[\[b:([^\]\s]+)\]\]/g;
const memoBooks = m => [...String(m || '').matchAll(BTOK)].map(x => x[1]);
const memoPlain = m => String(m || '').replace(BTOK, '').replace(/\n{2,}/g, '\n').trim();
const shortMin = t => t >= 60 ? Math.floor(t/60)+'h'+(t%60 ? t%60+'m' : '') : t+'m';

/* ---------- ISBN ---------- */
function normIsbn(s){
  s = String(s).replace(/[^0-9Xx]/g, '').toUpperCase();
  if (s.length === 10) { // ISBN-10 -> 13
    const b = '978' + s.slice(0,9); let sum = 0;
    for (let i=0;i<12;i++) sum += +b[i] * (i%2 ? 3 : 1);
    return b + ((10 - sum%10) % 10);
  }
  return s;
}
function validIsbn13(s){
  if (!/^97[89]\d{10}$/.test(s)) return false;
  let sum = 0; for (let i=0;i<12;i++) sum += +s[i] * (i%2 ? 3 : 1);
  return (10 - sum%10) % 10 === +s[12];
}

/* ---------- 책 정보 조회 (카카오 → Google Books → Open Library) ---------- */
async function fetchJson(url, opt){
  const ctl = new AbortController(); const t = setTimeout(()=>ctl.abort(), 8000);
  try { const r = await fetch(url, {...opt, signal: ctl.signal}); if (!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function fromKakao(isbn){
  const key = getKakaoKey(); if (!key) return null;
  const j = await fetchJson('https://dapi.kakao.com/v3/search/book?target=isbn&query='+isbn, {headers:{Authorization:'KakaoAK '+key}});
  const d = j.documents && j.documents[0]; if (!d) return null;
  return { title:d.title, authors:(d.authors||[]).join(', '), publisher:d.publisher, pubDate:(d.datetime||'').slice(0,10), cover:d.thumbnail, pages:null, desc:d.contents };
}
async function fromGoogle(isbn){
  const j = await fetchJson('https://www.googleapis.com/books/v1/volumes?q=isbn:'+isbn);
  const v = j.items && j.items[0] && j.items[0].volumeInfo; if (!v) return null;
  let cover = v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail) || '';
  cover = cover.replace(/^http:/, 'https:');
  return { title:[v.title, v.subtitle].filter(Boolean).join(' : '), authors:(v.authors||[]).join(', '), publisher:v.publisher||'', pubDate:v.publishedDate||'', cover, pages:v.pageCount||null, desc:v.description||'' };
}
async function fromOpenLib(isbn){
  const j = await fetchJson(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const v = j['ISBN:'+isbn]; if (!v) return null;
  return { title:v.title, authors:(v.authors||[]).map(a=>a.name).join(', '), publisher:(v.publishers||[]).map(p=>p.name).join(', '), pubDate:v.publish_date||'', cover:v.cover && (v.cover.medium||v.cover.small) || '', pages:v.number_of_pages||null, desc:'' };
}
// 한국 ISBN(978-89, 979-11)인데 한글 없이 로마자(P'urŭn p'a 같은)로만 온 정보인지
const isKoreanIsbn = isbn => /^(97889|97911)/.test(isbn);
const hasHangul = t => /[\uAC00-\uD7A3]/.test(t || '');
const looksRomanized = b => !hasHangul(b.title) && (/[ŭŏŬŎʻʼ’']/.test(b.title + (b.authors||'')) || /[A-Za-z]/.test(b.title));
async function lookup(isbn){
  if (db.books[isbn]) return db.books[isbn];
  let roman = null;
  for (const f of [fromKakao, fromGoogle, fromOpenLib]) {
    try {
      const b = await f(isbn); if (!b || !b.title) continue;
      if (isKoreanIsbn(isbn) && looksRomanized(b)) { roman = roman || { isbn, ...b, romanized:true }; continue; }
      return { isbn, ...b };
    } catch(e){ console.warn(f.name, e); }
  }
  return roman;
}


/* ---------- 제목 검색 ---------- */
async function titleFromKakao(q){
  const key = getKakaoKey(); if (!key) return null;
  const j = await fetchJson('https://dapi.kakao.com/v3/search/book?target=title&size=15&query='+encodeURIComponent(q), {headers:{Authorization:'KakaoAK '+key}});
  return (j.documents||[]).map(d => ({ isbn: normIsbn((d.isbn||'').split(' ').pop()), title:d.title, authors:(d.authors||[]).join(', '), publisher:d.publisher, pubDate:(d.datetime||'').slice(0,10), cover:d.thumbnail, pages:null }));
}
async function titleFromGoogle(q){
  const j = await fetchJson('https://www.googleapis.com/books/v1/volumes?maxResults=15&q=intitle:'+encodeURIComponent(q));
  return (j.items||[]).map(it => { const v = it.volumeInfo||{};
    const ids = v.industryIdentifiers||[]; const i13 = ids.find(x=>x.type==='ISBN_13'), i10 = ids.find(x=>x.type==='ISBN_10');
    return { isbn: i13 ? i13.identifier : i10 ? normIsbn(i10.identifier) : '', title:[v.title, v.subtitle].filter(Boolean).join(' : '), authors:(v.authors||[]).join(', '), publisher:v.publisher||'', pubDate:v.publishedDate||'', cover:((v.imageLinks||{}).thumbnail||'').replace(/^http:/,'https:'), pages:v.pageCount||null };
  });
}

/* ---------- 바코드 스캐너 (ZXing) ---------- */
function makeReader(){
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13]);
  hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
  const r = new ZXing.MultiFormatReader(); r.setHints(hints); return r;
}
// 캔버스에서 EAN-13 읽기. 못 찾으면 null
function decodeCanvas(reader, cv){
  try {
    const src = new ZXing.HTMLCanvasElementLuminanceSource(cv);
    return reader.decode(new ZXing.BinaryBitmap(new ZXing.HybridBinarizer(src))).getText();
  } catch { return null; }
  finally { try { reader.reset(); } catch {} }
}
let stream = null, scanTimer = null;
function stopScan(){
  clearTimeout(scanTimer); scanTimer = null;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  $('#video').srcObject = null;
  $('#scanner').hidden = true;
}
async function startScan(){
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setMsg('이 환경에서는 실시간 카메라를 쓸 수 없습니다(HTTPS 필요). "사진으로 바코드 읽기"를 이용해 주세요.', true); return;
  }
  if (typeof ZXing === 'undefined') { setMsg('바코드 라이브러리를 불러오지 못했습니다.', true); return; }
  $('#scanner').hidden = false;
  const v = $('#video');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720} } });
    v.srcObject = stream;
    await v.play();
  } catch(e){
    stopScan();
    setMsg('카메라를 열 수 없습니다: ' + (e.name === 'NotAllowedError' ? '카메라 권한을 허용해 주세요 (설정 › Safari › 카메라).' : e.message), true);
    return;
  }
  const reader = makeReader(), cv = document.createElement('canvas'), ctx = cv.getContext('2d', {willReadFrequently:true});
  const tick = () => {
    if (!stream) return;
    const w = v.videoWidth, h = v.videoHeight;
    if (w && h) {
      // 화면 가운데 가로 띠 부분만 잘라서 해석 (빠르고 정확)
      const cw = Math.round(w * 0.9), ch = Math.round(h * 0.5);
      cv.width = cw; cv.height = ch;
      ctx.drawImage(v, (w-cw)/2, (h-ch)/2, cw, ch, 0, 0, cw, ch);
      const code = decodeCanvas(reader, cv);
      if (code && /^97[89]/.test(code)) { // 가격 부가기호 등은 무시
        if (navigator.vibrate) navigator.vibrate(80);
        stopScan(); handleIsbn(code); return;
      }
    }
    scanTimer = setTimeout(tick, 150);
  };
  tick();
}
$('#scanBtn').onclick = startScan;
$('#scanClose').onclick = stopScan;

// 사진 한 장으로 디코딩 (카메라 스트림이 막힌 환경용)
$('#photoIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  setMsg('사진에서 바코드를 읽는 중…');
  const url = URL.createObjectURL(f);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth*scale; cv.height = img.naturalHeight*scale;
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const code = decodeCanvas(makeReader(), cv);
    if (!code) throw new Error('not found');
    handleIsbn(code);
  } catch(err){ setMsg('사진에서 바코드를 찾지 못했습니다. 바코드가 크게 나오도록 다시 찍거나 ISBN을 직접 입력해 주세요.', true); }
  finally { URL.revokeObjectURL(url); }
};


/* ---------- 책 찾기 시트 ---------- */
let sheetCb = null, results = [], pendingIsbn = '', sheetVideo = false;
const isRealIsbn = k => /^97[89]\d{10}$/.test(k||'');
function manualKey(){ return 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2,5); }
function setMsg(text, err){ const m = $('#lookupMsg'); m.textContent = text; m.classList.toggle('err', !!err); }
function openSheet(title, cb, scan, video, catId){
  sheetCb = cb; pendingIsbn = ''; sheetVideo = !!video;
  $('#scanBtn').hidden = sheetVideo; $('#photoIn').closest('label').hidden = sheetVideo;
  $('#isbnIn').placeholder = sheetVideo ? '영화·시리즈 제목 (예: 페파 피그)' : '책 제목 또는 ISBN';
  $('#mAuthorL').firstChild.textContent = sheetVideo ? '채널·제작' : '저자';
  $('#mPubL').hidden = sheetVideo; $('#mOk').textContent = sheetVideo ? '이 영상으로 선택' : '이 책으로 선택';
  $('#sheetTitle').textContent = title + ' 고르기';
  $('#isbnIn').value = ''; $('#results').innerHTML = ''; $('#manualForm').hidden = true; setMsg('');
  $('#sheet').hidden = false;
  if (scan) startScan(); else if (catId) showReading(catId);
}
// 이 항목에서 읽던(보던) 것 중 아직 완독하지 않은 것: 최근에 읽은 순, 지금 칸에 이미 넣은 건 빼고
function showReading(catId){
  const seen = new Map(), done = new Set(), inRow = new Set(((rows[catId] || {}).books || []).map(x => x.isbn));
  for (const r of db.records) for (const x of recBooks(r)) {
    if (x.done) done.add(x.isbn);
    if (r.cat !== catId) continue;
    const s = seen.get(x.isbn);
    if (!s || r.date > s.date) seen.set(x.isbn, { date: r.date, p2: x.p2 || '' });
  }
  // 오늘 넣은 책은 오늘 기록 기준(완독 전이면 계속 보임)
  for (const x of ((rows[catId] || {}).books || [])) { if (!seen.has(x.isbn) || seen.get(x.isbn).date < selDate) seen.set(x.isbn, { date: selDate, p2: x.p2 || '' }); if (x.done) done.add(x.isbn); else if (inRow.has(x.isbn)) done.delete(x.isbn); }
  const list = [...seen.entries()].filter(([i]) => (!done.has(i) || inRow.has(i)) && db.books[i])
    .sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, 10);
  if (!list.length) return;
  results = list.map(([i]) => db.books[i]);
  const md = k => `${+k.slice(5,7)}/${+k.slice(8)}`;
  $('#results').innerHTML = `<li class="r-head">${sheetVideo ? '이어서 보기' : '이어서 읽기'} <span>아직 완독하지 않은 ${sheetVideo ? '영상' : '책'}</span></li>`
    + list.map(([i, s], n) => `<li data-i="${n}">${coverHtml(db.books[i])}
    <div class="info"><div class="t">${esc(db.books[i].title)}</div>
    <div class="s">${inRow.has(i) ? '<b class="today">오늘 넣음 · 누르면 고치기</b>' : `지난번 ${md(s.date)}${s.p2 ? ` · ${esc(s.p2)}쪽까지` : ''}`}</div></div></li>`).join('');
  $('#results').querySelectorAll('[data-i]').forEach(li => li.onclick = () => pickBook(results[+li.dataset.i]));
}
function closeSheet(){ $('#sheet').hidden = true; sheetCb = null; $('#sheet').classList.remove('detail'); $('#bookDetail').hidden = true; }
// 책 하나의 쪽수·AR·완독·점수 (bi < 0 이면 새로 넣기)
function openDetail(c, r, isbn, bi){
  const b = db.books[isbn] || { isbn, title:'(알 수 없는 책)' }, video = c.kind === 'video', isNew = bi < 0;
  const x = isNew ? { isbn, p1: video ? '' : lastPage(isbn, selDate), p2: '' } : { ...r.books[bi] };
  let ar = b.ar || '', arShared = !!b.arShared;
  $('#sheetTitle').textContent = c.name + (isNew ? ' 넣기' : ' 고치기');
  $('#sheet').classList.add('detail'); $('#bookDetail').hidden = false; $('#sheet').hidden = false;
  const box = $('#bookDetail');
  const draw = () => {
    box.innerHTML = `<div class="bd-book">${coverHtml(b)}<div><div class="t">${esc(b.title)}</div><div class="s">${esc([b.authors, b.publisher].filter(Boolean).join(' · '))}</div></div></div>
      ${video ? '' : `<div class="bd-row"><span class="lb">읽은 쪽</span><input id="bdP1" inputmode="numeric" value="${esc(x.p1)}" placeholder="시작"><span>~</span><input id="bdP2" inputmode="numeric" value="${esc(x.p2)}" placeholder="끝"><span>쪽</span>
        <button id="bdDone" class="chip${x.done ? ' on' : ''}">완독</button></div>`}
      ${arOn(c) ? `<div class="bd-row"><span class="lb">AR</span><input id="bdAr" class="${arShared ? 'shared' : ''}" inputmode="decimal" maxlength="4" value="${esc(ar)}" placeholder="예: 3.2"><span class="hint" id="bdArHint">${arShared ? '다른 사람이 적은 값' : ''}</span></div>` : ''}
      <div class="bd-row"><span class="lb">점수</span><div class="bd-score">${[5,4,3,2,1].map(n => `<button class="chip${+x.score === n ? ' on' : ''}" data-sc="${n}">${n}점</button>`).join('')}</div></div>
      <button class="primary big" id="bdOk">${isNew ? '넣기' : '저장'}</button>
      ${isNew ? '' : `<button class="ghost" id="bdDel">이 ${video ? '영상' : '책'} 빼기</button>`}`;
    const v = id => { const el = $(id); return el ? el.value.trim() : ''; };
    const keep = () => { if (!video) { x.p1 = v('#bdP1'); x.p2 = v('#bdP2'); } if (arOn(c)) ar = v('#bdAr').replace(/[^0-9.]/g, '').slice(0, 4); };
    if ($('#bdDone')) $('#bdDone').onclick = () => { keep(); x.done = !x.done; if (!x.done) delete x.done; draw(); };
    box.querySelectorAll('[data-sc]').forEach(el => el.onclick = () => { keep(); x.score = +x.score === +el.dataset.sc ? 0 : +el.dataset.sc; if (!x.score) delete x.score; draw(); });
    if ($('#bdAr')) $('#bdAr').oninput = () => { arShared = false; $('#bdAr').classList.remove('shared'); $('#bdArHint').textContent = ''; };
    $('#bdOk').onclick = () => {
      keep();
      if (arOn(c) && (ar !== (b.ar || '') || (!arShared && b.arShared))) {
        if (ar) b.ar = ar; else delete b.ar; b.arT = Date.now();
        if (arShared) b.arShared = true; else delete b.arShared;
        if (ar && !arShared && window.Cloud && window.Cloud.arPut) window.Cloud.arPut(isbn, ar);
      }
      const item = Object.assign({ isbn, p1: x.p1 || '', p2: x.p2 || '' }, x.done ? { done:true } : {}, +x.score ? { score:+x.score } : {}, !isNew && r.books[bi] && r.books[bi].note ? { note:r.books[bi].note } : {});
      if (isNew) r.books.push(item); else r.books[bi] = item;
      if (!memoBooks(r.pics).includes(isbn)) insertBookToken(c.id, r, isbn); // 그림을 지웠던 책을 다시 고르면 커서 자리에 다시 넣음
      r.skip = false; dirty = true; closeSheet(); renderRows();
    };
    if ($('#bdDel')) $('#bdDel').onclick = () => { r.books.splice(bi, 1); r.pics = (r.pics || '').split(`[[b:${isbn}]]`).join('').replace(/\n{2,}/g, '\n').trim(); dirty = true; closeSheet(); renderRows(); };
  };
  draw();
  // AR이 비어 있으면 다른 사람이 적어 둔 값 찾기
  if (arOn(c) && !ar && /^\d{13}$/.test(isbn) && window.Cloud && window.Cloud.arReady && window.Cloud.arReady())
    window.Cloud.arGet(isbn).then(val => { if (!val || ar || !$('#bdAr') || $('#bdAr').value) return; ar = val; arShared = true; $('#bdAr').value = val; $('#bdAr').classList.add('shared'); $('#bdArHint').textContent = '다른 사람이 적은 값'; }).catch(() => {});
}
$('#sheetClose').onclick = closeSheet;
$('#sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };
function pickBook(b){
  b = {...b}; delete b.saved;
  if (!b.isbn || (!isRealIsbn(b.isbn) && !/^v-/.test(b.isbn) && !db.books[b.isbn])) b.isbn = manualKey();
  if (sheetVideo) b.video = true;
  const book = db.books[b.isbn] || b;
  const cb = sheetCb; closeSheet(); if (cb) cb(book);
}
function showManual(title, isbn){
  pendingIsbn = isbn || '';
  $('#results').innerHTML = ''; $('#manualForm').hidden = false;
  $('#mTitle').value = title || ''; $('#mAuthor').value = ''; $('#mPub').value = '';
  $('#mTitle').focus();
}
$('#manualBtn').onclick = () => showManual($('#isbnIn').value.replace(/^[\d\s-]+$/,'').trim());
$('#mOk').onclick = () => {
  const title = $('#mTitle').value.trim(); if (!title) return toast('제목을 입력해 주세요');
  pickBook({ isbn: pendingIsbn, title, authors: $('#mAuthor').value.trim(), publisher: $('#mPub').value.trim(), cover:'' });
};
async function handleIsbn(raw){
  const isbn = normIsbn(raw);
  if (!validIsbn13(isbn)) { setMsg('올바른 ISBN이 아닙니다: ' + raw, true); return; }
  $('#isbnIn').value = isbn; $('#results').innerHTML = ''; $('#manualForm').hidden = true;
  setMsg('책 정보를 찾는 중…');
  const b = await lookup(isbn);
  if (b && b.romanized) {
    // 한글 정보를 못 찾음: 로마자 정보는 참고로만 보여 주고 한글로 직접 입력 받기
    setMsg(`한글 책 정보를 찾지 못했어요. 참고: ${b.title}${b.authors ? ' / ' + b.authors : ''}. 한글 제목과 저자를 입력해 주세요.`, true);
    showManual('', isbn); $('#mPub').value = b.publisher || '';
  }
  else if (b) pickBook(b);
  else { setMsg('온라인에서 책 정보를 찾지 못했습니다. 직접 입력해 주세요.', true); showManual('', isbn); }
}
function renderResults(q){
  const box = $('#results');
  box.innerHTML = results.map((b,i) => `<li data-i="${i}">${coverHtml(b)}
    <div class="info"><div class="t">${b.saved?'<span class="tag" style="background:var(--pink)">내 책장</span>':''}${esc(b.title)}</div>
    <div class="s">${esc([b.authors, b.publisher, (b.pubDate||'').slice(0,4)].filter(Boolean).join(' · '))}</div></div></li>`).join('')
    + `<li class="manual" data-manual="1"><div class="info"><div class="t">${sheetVideo ? '찾는 영상이 없나요?' : '찾는 책이 없나요?'} 직접 입력하기</div></div></li>`;
  box.querySelectorAll('[data-i]').forEach(li => li.onclick = () => pickBook(results[+li.dataset.i]));
  box.querySelector('[data-manual]').onclick = () => showManual(q);
}
async function searchTitle(q){
  q = q.trim(); if (!q) { setMsg('ISBN이나 책 제목을 입력해 주세요', true); return; }
  $('#manualForm').hidden = true; setMsg('"'+q+'" 검색 중…');
  const ql = q.toLowerCase();
  const local = Object.values(db.books).filter(b => (b.title+' '+(b.authors||'')).toLowerCase().includes(ql)).map(b => ({...b, saved:true}));
  let online = [];
  for (const f of [titleFromKakao, titleFromGoogle]) {
    try { const r = await f(q); if (r && r.length) { online = r; break; } } catch(e){ console.warn(e); }
  }
  const seen = new Set(local.map(b=>b.isbn));
  results = [...local, ...online.filter(b => b.title && !(b.isbn && seen.has(b.isbn)))];
  setMsg(results.length ? '책을 골라 주세요' : '검색 결과가 없습니다. 직접 입력할 수 있어요.', !results.length);
  renderResults(q);
}
/* 영상(OTT) 검색: 애플 아이튠즈 검색(영화·TV 시즌, 한국 스토어) + TVmaze(TV 시리즈). 둘 다 키 없이 쓸 수 있음 */
function jsonp(url, ms = 8000){
  return new Promise((res, rej) => {
    const cb = '__jp' + Date.now().toString(36) + Math.random().toString(36).slice(2,6), s = document.createElement('script');
    const t = setTimeout(() => { done(); rej(new Error('timeout')); }, ms);
    const done = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    window[cb] = d => { done(); res(d); };
    s.onerror = () => { done(); rej(new Error('load')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb; document.head.appendChild(s);
  });
}
async function videoFromItunes(q){
  const base = 'https://itunes.apple.com/search?country=KR&lang=ko_kr&limit=15&term=' + encodeURIComponent(q);
  const [tv, mv] = await Promise.all([jsonp(base + '&media=tvShow&entity=tvSeason').catch(() => ({})), jsonp(base + '&media=movie&entity=movie').catch(() => ({}))]);
  const art = u => (u || '').replace(/\/\d+x\d+bb\./, '/300x300bb.');
  return [...(tv.results || []).map(d => ({ isbn: 'v-it-' + d.collectionId, title: d.collectionName, authors: d.artistName || '', publisher: 'TV', pubDate: d.releaseDate || '', cover: art(d.artworkUrl100), video: true })),
          ...(mv.results || []).map(d => ({ isbn: 'v-it-' + d.trackId, title: d.trackName, authors: d.artistName || '', publisher: '영화', pubDate: d.releaseDate || '', cover: art(d.artworkUrl100), video: true }))];
}
async function videoFromTvmaze(q){
  const r = await fetch('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(q)); if (!r.ok) return [];
  return (await r.json()).slice(0, 10).map(({ show: s }) => ({ isbn: 'v-tm-' + s.id, title: s.name, authors: (s.network || s.webChannel || {}).name || '', publisher: 'TV', pubDate: s.premiered || '', cover: (s.image || {}).medium || '', video: true }));
}
// 한글 제목은 해외 서비스에서 잘 안 잡혀서, 한국어 위키백과로 영어 제목을 찾아 한 번 더 검색
async function koToEnTitles(q){
  const u = 'https://ko.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=6&prop=langlinks|pageimages&lllang=en&lllimit=1&piprop=thumbnail&pithumbsize=300&gsrsearch=' + encodeURIComponent(q);
  const r = await fetch(u); if (!r.ok) return { en: [], pages: [] };
  const pages = Object.values((await r.json()).query?.pages || {}).sort((x, y) => x.index - y.index);
  const en = [...new Set(pages.map(p => ((p.langlinks || [])[0] || {})['*']).filter(Boolean).map(t => t.replace(/\s*\([^)]*\)\s*$/, '')))].slice(0, 3);
  return { en, pages };
}
async function searchVideo(q){
  q = q.trim(); if (!q) { setMsg('영화나 시리즈 제목을 입력해 주세요', true); return; }
  $('#manualForm').hidden = true; setMsg('"'+q+'" 검색 중…');
  const ql = q.toLowerCase();
  const local = Object.values(db.books).filter(b => b.video && (b.title+' '+(b.authors||'')).toLowerCase().includes(ql)).map(b => ({...b, saved:true}));
  const [it, tm] = await Promise.all([videoFromItunes(q).catch(() => []), videoFromTvmaze(q).catch(() => [])]);
  let more = [];
  if (/[가-힣]/.test(q)) {
    const ko = await koToEnTitles(q).catch(() => ({ en: [], pages: [] }));
    const r2 = await Promise.all(ko.en.flatMap(t => [videoFromItunes(t).catch(() => []), videoFromTvmaze(t).catch(() => [])]));
    more = r2.flat();
    if (!it.length && !tm.length && !more.length) // 그래도 없으면 위키백과 문서 제목(한글)과 그림으로라도
      more = ko.pages.map(p => ({ isbn: 'v-kw-' + p.pageid, title: p.title, authors: '', publisher: '', pubDate: '', cover: (p.thumbnail || {}).source || '', video: true }));
  }
  const seen = new Set(local.map(b => b.isbn)), names = new Set();
  results = [...local, ...it, ...tm, ...more].filter(b => { if (!b.title || (!b.saved && seen.has(b.isbn))) return false; const k = b.title.toLowerCase(); if (names.has(k)) return false; names.add(k); return true; });
  setMsg(results.length ? '골라 주세요' : '검색 결과가 없습니다. 직접 입력할 수 있어요.', !results.length);
  renderResults(q);
}
function search(){
  if (sheetVideo) return searchVideo($('#isbnIn').value);
  const v = $('#isbnIn').value.trim(), digits = v.replace(/[-\s]/g,'');
  if (/^\d{9}[\dXx]$|^\d{13}$/.test(digits)) handleIsbn(v); else searchTitle(v);
}
$('#isbnGo').onclick = search;
$('#isbnIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search(); } };

/* ---------- 달력 ---------- */
const now = new Date();
let viewY = now.getFullYear(), viewM = now.getMonth(), selDate = ymd(now);
// 달력 접기: 접으면 고른 날이 있는 한 주만 보이고, ‹ › 는 한 주씩 이동
const FOLDKEY = SP + 'booklog.calFold';
let calFolded = localStorage.getItem(FOLDKEY) !== '0'; // 처음에는 접힌 상태(한 주)
const addDays = (k, n) => { const d = new Date(k + 'T00:00'); d.setDate(d.getDate() + n); return ymd(d); };
function moveMonth(dm){ const d = new Date(viewY, viewM + dm, 1); viewY = d.getFullYear(); viewM = d.getMonth(); renderCal(); }
$('#prevM').onclick = () => calFolded ? selectDate(addDays(selDate, -7)) : moveMonth(-1);
$('#nextM').onclick = () => calFolded ? selectDate(addDays(selDate, 7)) : moveMonth(1);
$('#calFold').onclick = () => {
  calFolded = !calFolded; try { localStorage.setItem(FOLDKEY, calFolded ? '1' : '0'); } catch {}
  const d = new Date(selDate + 'T00:00'); viewY = d.getFullYear(); viewM = d.getMonth(); renderCal();
};
$('#prevY').onclick = () => moveMonth(-12); $('#nextY').onclick = () => moveMonth(12);
$('#goToday').onclick = () => selectDate(ymd(new Date()));
function selectDate(k){
  if (dirty && k !== selDate && !confirmLeave()) return;
  selDate = k; const d = new Date(k+'T00:00');
  if (d.getMonth() !== viewM || d.getFullYear() !== viewY) { viewY = d.getFullYear(); viewM = d.getMonth(); }
  renderHome();
}
let leaveArm = 0;
function confirmLeave(){
  if (Date.now() - leaveArm < 4000) { dirty = false; return true; }
  leaveArm = Date.now(); toast('입력하지 않은 내용이 있어요. 한 번 더 누르면 이동합니다'); return false;
}
function byDate(){ const m = {}; for (const r of db.records) (m[r.date] ||= []).push(r); return m; }
function renderCal(){
  const map = byDate();
  $('#calTitle').textContent = `${viewY}년 ${viewM+1}월`;
  const sd = new Date(viewY, viewM, 1).getDay(), cells = Math.ceil((sd + new Date(viewY, viewM+1, 0).getDate())/7)*7, today = ymd(new Date());
  let html = '', tot = 0, days = 0;
  // 접었을 때 보여 줄 줄(주): 고른 날이 이 달에 있으면 그 주, 아니면 첫 주
  const sIdx = Math.round((new Date(selDate + 'T00:00') - new Date(viewY, viewM, 1 - sd)) / 864e5);
  const foldRow = sIdx >= 0 && sIdx < cells ? Math.floor(sIdx / 7) : 0;
  for (let i = 0; i < cells; i++) {
    const d = new Date(viewY, viewM, 1 - sd + i), k = ymd(d), recs = (map[k] || []).filter(r => r.minutes > 0), inM = d.getMonth() === viewM;
    if (calFolded && Math.floor(i / 7) !== foldRow) { const t0 = recs.reduce((a,r)=>a+r.minutes,0); if (inM && t0) { tot += t0; days++; } continue; }
    const t = recs.reduce((a,r)=>a+r.minutes,0);
    if (inM && t) { tot += t; days++; }
    const colors = [...new Set(recs.map(r => catById(r.cat).color))].slice(0,4);
    html += `<div class="day${inM?'':' out'}${k===today?' today':''}${k===selDate?' sel':''}${d.getDay()===0?' sun':d.getDay()===6?' sat':''}" data-d="${k}">
      <span class="n">${d.getDate()}</span><span class="dots">${colors.map(c=>`<i style="background:${esc(c)}"></i>`).join('')}</span>
      ${t?`<span class="m">${shortMin(t)}</span>`:''}</div>`;
  }
  $('#calGrid').innerHTML = html;
  $('#homeCal').classList.toggle('folded', calFolded);
  $('#calFold').textContent = calFolded ? '펼치기 ▼' : '접기 ▲'; $('#calFold').setAttribute('aria-expanded', !calFolded);
  $('#prevM').setAttribute('aria-label', calFolded ? '이전 주' : '이전 달'); $('#nextM').setAttribute('aria-label', calFolded ? '다음 주' : '다음 달');
  $$('#calGrid .day').forEach(el => el.onclick = () => selectDate(el.dataset.d));
  $('#calSum').textContent = days ? `이번 달 ${days}일 · ${fmtMin(tot)}` : '이번 달 기록이 아직 없어요';
}

/* ---------- 선택한 날짜 입력 패널 ---------- */
// 한 기록에 책 여러 권: rec.books = [{isbn,p1,p2}] (예전 기록은 rec.isbn 한 권)
const recBooks = r => Array.isArray(r.books) && r.books.length ? r.books : (r.isbn ? [{ isbn:r.isbn, p1:r.p1||'', p2:r.p2||'' }] : []);
const pagesTxt = x => x.done ? '완독' : x.p1 && x.p2 ? `${x.p1}~${x.p2}쪽` : x.p2 ? `${x.p2}쪽까지` : x.p1 ? `${x.p1}쪽부터` : '';
// 이 책을 지난번 어디까지 읽었는지
function lastPage(isbn, before){
  let best = null;
  for (const r of db.records) if (r.date < before) for (const x of recBooks(r)) if (x.isbn === isbn && x.p2 && (!best || r.date > best.date)) best = { date:r.date, p2:x.p2 };
  return best ? best.p2 : '';
}
let rows = {}, dirty = false;
const recsOf = (date, catId) => db.records.filter(r => r.date === date && r.cat === catId);
function loadRows(){
  rows = {}; dirty = false;
  for (const c of cats) {
    const rs = recsOf(selDate, c.id), r0 = rs[0] || {};
    const m = rs.reduce((a,r)=>a+r.minutes,0);
    const books = rs.flatMap(recBooks).map(x => ({...x}));
    const sp = splitMemo(rs.map(r=>r.memo).filter(Boolean).join('\n'));
    rows[c.id] = { h: m ? Math.floor(m/60) : '', m: m ? m%60 : '', memo: sp.text, pics: sp.pics, pre: sp.pre, books, skip: !!r0.skip, saved: rs.length > 0 };
  }
}
function rowMin(r){ return (+r.h||0)*60 + (+r.m||0); }
const ICON_CAM = '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const ICON_FIND = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>';
function statusOf(c){
  const r = rows[c.id]; const m = rowMin(r);
  return m ? fmtMin(m) : r.skip ? '안 함' : '미입력';
}
function renderChips(){
  $('#chips').innerHTML = cats.map(c => { const r = rows[c.id], m = rowMin(r);
    return `<li class="${m||r.skip?'done':''}"><i style="background:${esc(c.color)}"></i><b>${esc(c.name)}</b><span>${esc(statusOf(c))}</span></li>`; }).join('');
}
function renderRows(){
  const d = new Date(selDate+'T00:00');
  $('#pDate').textContent = `${d.getMonth()+1}/${d.getDate()}(${DOW[d.getDay()]})`;
  $('#rows').innerHTML = cats.map(c => {
    const r = rows[c.id];
    return `<div class="cat${r.skip?' skipped off':''}" data-c="${esc(c.id)}">
      <div class="cat-head"><i style="background:${esc(c.color)}"></i><b><span>${esc(c.name)}</span> <span class="st">${esc(statusOf(c))}</span></b>
        ${c.kind==='book' ? `<button data-act="scan" aria-label="바코드 스캔">${ICON_CAM}</button><button data-act="find" aria-label="책 검색">${ICON_FIND}</button>` : c.kind==='video' ? `<button data-act="find" aria-label="영상 검색">${ICON_FIND}</button>` : ''}<button data-act="pal" class="${rowPal===c.id?'on':''}" aria-label="색 고르기">${ICON_PAL}</button></div>
      ${rowPal === c.id ? palHtml(c) : ''}
      <div class="time"><input data-f="h" type="number" inputmode="numeric" min="0" max="23" value="${esc(r.h)}"><span class="u">h</span>
        <input data-f="m" type="number" inputmode="numeric" min="0" max="59" value="${esc(r.m)}"><span class="u">m</span>
        <div class="quick"><button data-add="5">5m</button><button data-add="15">15m</button><button data-add="30">30m</button><button data-add="60">1h</button><button class="skip${r.skip?' on':''}" data-act="skip">안함</button></div></div>
      ${r.pre ? `<textarea data-f="pre" rows="2"${tcStyle(c)}>${esc(r.pre)}</textarea>` : ''}
      ${r.pics ? `<div class="memo-ed pic-ed" data-f="pics" contenteditable="true" role="textbox" aria-label="책 그림 (엔터로 줄 바꾸기)">${edHtml(r.pics)}</div>` : ''}
      ${r.books.length ? `<div class="bk-list">
        ${r.books.some(x => !memoBooks(r.pics).includes(x.isbn)) ? `<div class="bk-covers scroll">${r.books.map((x, bi) => memoBooks(r.pics).includes(x.isbn) ? '' : `<div class="bk-cv" data-bi="${bi}">${coverHtml(db.books[x.isbn] || { title:'' })}<button class="x" data-act="unbook" aria-label="책 빼기">✕</button></div>`).join('')}</div>` : ''}
        ${r.books.map((x, bi) => { const b = db.books[x.isbn] || { title:'(알 수 없는 책)' };
          const pg = x.done ? '' : pagesTxt(x), info = [arOn(c) && b.ar ? 'AR ' + b.ar : '', +x.score ? x.score + '점' : ''].filter(Boolean);
          return `<div class="bk-line${x.done ? ' is-done' : ''}" data-bi="${bi}"><span class="bt">${esc(b.title)}${pg ? ` <span class="pg">(${esc(pg)})</span>` : ''}${info.map(t => ` <em>${esc(t)}</em>`).join('')}</span><input class="bnote" data-bf="note" value="${esc(x.note || '')}" aria-label="이 책 내용"></div>`; }).join('')}
      </div>` : ''}
      <textarea data-f="memo" rows="3"${tcStyle(c)} placeholder="${esc(c.name)} 내용을 입력해 주세요">${esc(r.memo)}</textarea></div>`;
  }).join('') + addCatHtml();
  renderChips(); arFill();
}
// 저장 글자(memo) = 책 그림 줄(그림만 있는 줄) + 글. 글이 섞인 줄의 그림은 그림 줄로 옮기고 글은 그대로 둠
// 첫 그림 줄보다 먼저 적은 글은 pre(그림 위 글)로 따로 둠
function splitMemo(m){
  const pics = [], text = [], pre = [];
  for (const line of String(m || '').split('\n')) {
    const toks = line.match(BTOK) || [], rest = line.replace(BTOK, '');
    if (toks.length) pics.push(toks.join(''));
    if (!toks.length || rest.trim()) (pics.length ? text : pre).push(toks.length ? rest.trim() : line);
  }
  const trim = a => a.join('\n').replace(/^\n+|\n+$/g, '');
  return pics.length ? { pre: trim(pre), pics: pics.join('\n'), text: trim(text) } : { pre: '', pics: '', text: trim(pre) };
}
const joinMemo = (pics, text, pre) => [String(pre || '').trim(), String(pics || '').trim(), String(text || '').trim()].filter(Boolean).join('\n');
// 내용 칸 ↔ 저장 글자
const NOCOVER = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="70" height="100"><rect width="70" height="100" fill="#e6e2d8"/><text x="35" y="55" font-size="16" text-anchor="middle" fill="#8a8a8a">책</text></svg>');
function edHtml(m){
  if (!m) return '';
  return String(m || '').split('\n').map(line => {
    let h = '', last = 0;
    for (const t of line.matchAll(BTOK)) {
      h += esc(line.slice(last, t.index));
      const b = db.books[t[1]] || { title:'' };
      h += `<img class="mb" data-isbn="${esc(t[1])}" src="${esc(coverSrc(b.cover) || NOCOVER)}"${b.cover ? coverFb(b.cover) : ''} alt="" referrerpolicy="no-referrer">`;
      last = t.index + t[0].length;
    }
    h += esc(line.slice(last));
    return `<div>${h || '<br>'}</div>`;
  }).join('');
}
function edText(node, keepTail){
  let out = '';
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  const walk = n => {
    for (const k of n.childNodes) {
      if (k.nodeType === 3) { out += k.nodeValue.replace(/\u00a0/g, ' ').replace(/\u200b/g, ''); continue; }
      if (k.nodeType !== 1) continue;
      if (k.dataset && k.dataset.isbn) { out += `[[b:${k.dataset.isbn}]]`; continue; }
      if (k.tagName === 'BR') { out += '\n'; continue; }
      const block = /^(DIV|P|LI)$/.test(k.tagName);
      if (block) nl();
      walk(k);
      if (block) nl();
    }
  };
  walk(node);
  return keepTail ? out : out.replace(/\n+$/, '');
}
// 내용 칸의 마지막 커서 자리를 항목별로 기억 → 책을 고르면 그 자리에 그림을 넣음
const caretAt = {}, caretRange = {};
document.addEventListener('selectionchange', () => {
  const sel = getSelection(); if (!sel.rangeCount) return;
  const n = sel.anchorNode, ed = n && (n.nodeType === 1 ? n : n.parentElement)?.closest('.memo-ed'); if (!ed) return;
  caretRange[ed.closest('.cat').dataset.c] = sel.getRangeAt(0).cloneRange();
});
// 마지막으로 쓴 칸이 아래 내용 칸이면 그 커서 자리를 기억
const lastField = {}, memoAt = {};
document.addEventListener('focusin', e => {
  const el = e.target.closest && e.target.closest('.cat'); if (!el) return;
  if (e.target.matches('textarea[data-f=memo]')) lastField[el.dataset.c] = 'memo';
  else if (e.target.closest('.pic-ed')) lastField[el.dataset.c] = 'pics';
});
// 기억한 자리에 표시 글자를 잠깐 넣어서 저장 글자에서 몇 번째인지 셈
function caretOffset(catId){
  const rg = caretRange[catId], ed = $(`.cat[data-c="${CSS.escape(catId)}"] .pic-ed`);
  if (!rg || !ed || !ed.contains(rg.startContainer)) return null;
  const mk = document.createTextNode('\uE000');
  try { const r2 = rg.cloneRange(); r2.collapse(false); r2.insertNode(mk); } catch { return null; }
  const t = edText(ed, true), i = t.indexOf('\uE000');
  mk.remove(); ed.normalize();
  return i < 0 ? null : i;
}
function insertBookToken(catId, r, isbn){
  const m = r.pics || '', tok = `[[b:${isbn}]]`;
  // 그림이 아직 없고 내용 칸에 커서가 있었으면: 커서 앞 글은 그림 위로, 뒤 글은 아래 내용 칸에 그대로
  if (!m && memoAt[catId] != null) {
    const t = r.memo || '', k = Math.min(memoAt[catId], t.length);
    const before = t.slice(0, k).replace(/\s+$/, ''), after = t.slice(k).replace(/^\n+/, '');
    delete memoAt[catId];
    if (before) { r.pre = [String(r.pre || '').trim(), before].filter(Boolean).join('\n'); r.memo = after; }
    r.pics = tok; caretAt[catId] = tok.length; delete caretRange[catId]; return;
  }
  delete memoAt[catId];
  let at = caretAt[catId]; if (at == null) at = m.length;
  // 커서가 줄 끝(그림 뒤)에 있으면 같은 줄에 나란히 붙임
  // 엔터만 치고 끝난 빈 줄은 저장 글자에 없으니 줄바꿈을 채워 줌
  const before = at > m.length ? m + '\n'.repeat(Math.min(3, at - m.length)) : m.slice(0, at), after = m.slice(Math.min(at, m.length));
  // 커서 자리에 그대로 붙임: 그림 옆에 커서가 있으면 다음 책은 옆에 나란히, 엔터를 치면 아랫줄
  r.pics = before + tok + after;
  caretAt[catId] = (before + tok).length; delete caretRange[catId];
}
function refreshRow(id){ // 입력 중 포커스를 잃지 않게 상태 글자만 갱신
  const el = $(`.cat[data-c="${CSS.escape(id)}"]`); if (!el) return;
  const c = cats.find(x => x.id === id), r = rows[id];
  el.querySelector('.st').textContent = statusOf(c);
  el.classList.toggle('skipped', r.skip); el.classList.toggle('off', r.skip);
  el.querySelector('[data-act=skip]').classList.toggle('on', r.skip);
  renderChips();
}
$('#rows').addEventListener('input', e => {
  if (e.target.matches('[data-ar]')) {
    const el = e.target.closest('.cat'), x = rows[el.dataset.c].books[+e.target.closest('[data-bi]').dataset.bi], b = db.books[x.isbn]; if (!b) return;
    const v = e.target.value.replace(/[^0-9.]/g, '').slice(0, 4); if (v !== e.target.value) e.target.value = v;
    if (v) b.ar = v; else delete b.ar; b.arT = Date.now(); delete b.arShared; dirty = true;
    e.target.classList.remove('shared');
    return;
  }
  const bf = e.target.dataset.bf; if (!bf) return;
  const el = e.target.closest('.cat'), mb = e.target.closest('[data-bi]');
  rows[el.dataset.c].books[+mb.dataset.bi][bf] = e.target.value; dirty = true;
  if (bf === 'score') e.target.classList.toggle('on', !!e.target.value);
});
$('#rows').addEventListener('input', e => {
  const f = e.target.dataset.f, el = e.target.closest('.cat'); if (!f || !el) return;
  const r = rows[el.dataset.c]; r[f] = e.target.isContentEditable ? edText(e.target) : e.target.value; dirty = true;
  if ((f === 'h' || f === 'm') && rowMin(r)) r.skip = false;
  refreshRow(el.dataset.c);
});
$('#rows').addEventListener('change', e => {
  if (!e.target.matches('[data-ar]')) return;
  const isbn = e.target.closest('.bk-ar').dataset.isbn, b = db.books[isbn];
  if (b && b.ar && window.Cloud && window.Cloud.arPut) window.Cloud.arPut(isbn, b.ar);
});
// AR 칸이 비어 있으면 다른 사람이 적어 둔 값을 찾아 채움 (로그인한 경우)
const arAsked = new Set();
function arFill(){
  if (!window.Cloud || !window.Cloud.arReady || !window.Cloud.arReady()) return;
  for (const c of cats) if (arOn(c) && rows[c.id]) for (const x of rows[c.id].books) {
    const b = db.books[x.isbn];
    if (!b || b.ar || arAsked.has(x.isbn) || !/^\d{13}$/.test(x.isbn)) continue;
    arAsked.add(x.isbn);
    window.Cloud.arGet(x.isbn).then(v => {
      if (!v || b.ar) return;
      b.ar = v; b.arShared = true; b.arT = Date.now(); persist();
      renderRows();
    }).catch(() => arAsked.delete(x.isbn));
  }
}
$('#rows').addEventListener('click', e => {
  const btn = e.target.closest('button'); if (!btn || !btn.closest('.cat')) return;
  const el = btn.closest('.cat'), id = el.dataset.c, r = rows[id], c = cats.find(x => x.id === id);
  if (btn.dataset.add) {
    const m = rowMin(r) + +btn.dataset.add; r.h = Math.floor(m/60); r.m = m%60; r.skip = false; dirty = true;
    el.querySelector('[data-f=h]').value = r.h; el.querySelector('[data-f=m]').value = r.m; refreshRow(id); return;
  }
  const act = btn.dataset.act;
  if (act === 'pal') { rowPal = rowPal === id ? '' : id; renderRows(); return; }
  if (act === 'dot' || act === 'text') {
    if (act === 'dot') c.color = btn.dataset.v; else if (btn.dataset.v) c.textColor = btn.dataset.v; else delete c.textColor;
    const d = dirty; saveCats(); dirty = d; renderRows(); renderCal(); return;
  }
  if (act === 'skip') { r.skip = !r.skip; if (r.skip) { r.h = ''; r.m = ''; el.querySelector('[data-f=h]').value = ''; el.querySelector('[data-f=m]').value = ''; } dirty = true; refreshRow(id); }
  if (act === 'scan' || act === 'find') {
    const ta = el.querySelector('textarea[data-f=memo]');
    if (lastField[id] === 'memo' && ta) { memoAt[id] = ta.selectionStart; delete caretAt[id]; }
    else { delete memoAt[id]; const off = caretOffset(c.id); if (off != null) caretAt[c.id] = off; }
  }
  if (act === 'scan' || act === 'find') openSheet(c.name, book => {
    db.books[book.isbn] = book;
    const bi = r.books.findIndex(x => x.isbn === book.isbn);
    openDetail(c, r, book.isbn, bi);
  }, act === 'scan', c.kind === 'video', c.id);
  if (act === 'unbook') { const ub = r.books[+btn.closest('[data-bi]').dataset.bi]; if (ub) r.pics = (r.pics || '').split(`[[b:${ub.isbn}]]`).join('').replace(/\n{2,}/g, '\n').trim(); r.books.splice(+btn.closest('[data-bi]').dataset.bi, 1); dirty = true; renderRows(); }
});
$('#pCancel').onclick = () => { loadRows(); renderRows(); toast('입력 전 상태로 되돌렸어요'); };
$('#pSave').onclick = () => {
  // 책·영상이나 내용을 넣었는데 시간이 없으면 저장하지 않고 시간을 먼저 받기 ("안함"은 시간 입력한 것으로 봄)
  for (const c of cats) {
    const r = rows[c.id];
    if (!rowMin(r) && !r.skip && (r.books.length || (r.memo || '').trim() || (r.pre || '').trim() || (r.pics || '').trim())) {
      toast(`${c.name} 시간을 입력해 주세요 (안 했으면 "안함")`);
      const el = $(`.cat[data-c="${CSS.escape(c.id)}"]`);
      if (el) { el.scrollIntoView({ behavior:'smooth', block:'center' }); el.classList.add('need'); setTimeout(() => el.classList.remove('need'), 1600); el.querySelector('[data-f=h]').focus({ preventScroll:true }); }
      return;
    }
  }
  let saved = 0, removed = 0;
  for (const c of cats) {
    const r = rows[c.id], m = rowMin(r), old = recsOf(selDate, c.id);
    if (m > 1440) return toast(`${c.name}: 하루 24시간을 넘을 수 없어요`);
    const keep = m > 0 || r.skip;
    if (!keep) { // 지우기
      for (const o of old) { db.records = db.records.filter(x => x !== o); if (window.Cloud) window.Cloud.remove(o.id); markDeleted(o); removed++; }
      continue;
    }
    const base = old[0] || { id: Date.now().toString(36) + Math.random().toString(36).slice(2,6), created: Date.now() };
    const rec = { id: base.id, created: base.created, date: selDate, cat: c.id, catName: c.name, type: c.kind === 'book' ? 'book' : 'study',
      minutes: m, skip: !m && r.skip, memo: joinMemo(r.pics, r.memo, r.pre) };
    if ((c.kind === 'book' || c.kind === 'video') && r.books.length) {
      rec.books = r.books.map(x => Object.assign({ isbn:x.isbn, p1:x.p1||'', p2:x.p2||'' }, x.done ? { done:true } : {}, +x.score ? { score:+x.score } : {}, x.note && x.note.trim() ? { note:x.note.trim().slice(0, 300) } : {}));
      rec.isbn = rec.books[0].isbn; rec.p1 = rec.books[0].p1; rec.p2 = rec.books[0].p2; // 예전 버전과 호환
    }
    if (c.kind !== 'book') rec.subject = c.name;
    for (const o of old.slice(1)) { db.records = db.records.filter(x => x !== o); if (window.Cloud) window.Cloud.remove(o.id); markDeleted(o); }
    // 고친 시각: 내용이 바뀌었을 때만 새로 (기기끼리 합칠 때 더 최근 것을 남기려고)
    const same = old[0] && JSON.stringify({...old[0], updated:0}) === JSON.stringify({...rec, updated:0});
    rec.updated = same && old[0].updated ? old[0].updated : Date.now();
    const i = db.records.indexOf(old[0]);
    if (i >= 0) db.records[i] = rec; else db.records.push(rec);
    if (window.Cloud) window.Cloud.put(rec); // '안함'도 기기끼리 맞춤 (함께 탭에서는 0분이라 안 보임)
    if (m > 0) saved++;
  }
  if (!persist()) return;
  dirty = false;
  toast(saved ? `${saved}개 항목을 입력했어요` : removed ? '기록을 지웠어요' : '저장했어요');
  renderHome();
};
function renderHome(){ renderCal(); if (!dirty) loadRows(); renderRows(); }

/* ---------- 이 날 기록 공유 (이미지 / 글자) ---------- */
// 항목 순서대로. 아무것도 입력 안 한 항목(미입력)은 빼고, "안 함"이어도 적은 내용은 함께 보여 줌
function dayData(date){
  const d = new Date(date + 'T00:00');
  const k = curKid(), who = showKids() && k.name ? k.name + ' · ' : '';
  const title = `${who}${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
  const items = cats.map(c => {
    const rs = recsOf(date, c.id), m = rs.reduce((a,r) => a + r.minutes, 0), r0 = rs[0] || {};
    const books = m ? rs.flatMap(recBooks).map(x => ({ isbn: x.isbn, book: db.books[x.isbn] || { title:'(알 수 없는 책)' }, pages: pagesTxt(x), score: +x.score || 0 })) : [];
    return { name: c.name, color: c.color, textColor: c.textColor || '', minutes: m, status: m ? fmtMin(m) : (r0.skip ? '안 함' : '미입력'),
      books, memo: rs.map(r => r.memo).filter(Boolean).join('\n') };
  }).filter(x => x.status !== '미입력' || memoPlain(x.memo) || memoBooks(x.memo).length);
  // 저장 안 된 다른 항목의 기록(지운 항목 등)도 합계에는 포함
  const total = db.records.filter(r => r.date === date && r.minutes > 0).reduce((a,r) => a + r.minutes, 0);
  return { title, items, total: fmtMin(total), totalMin: total };
}
function dayText(date){
  const t = dayData(date);
  const lines = [`[${t.title}]`];
  for (const x of t.items) {
    lines.push(`■ ${x.name} | ${x.status}`);
    for (const k of x.books) lines.push(`   《${k.book.title}》${k.book.authors ? ' (' + k.book.authors + ')' : ''}${k.pages ? ' ' + k.pages : ''}${k.score ? ' [' + k.score + '점]' : ''}`);
    if (memoPlain(x.memo)) lines.push(`   ${memoPlain(x.memo).replace(/\n/g, ' ')}`);
  }
  lines.push(`합계 ${t.total}`);
  return lines.join('\n');
}
async function copyText(){
  if (dirty) return toast('먼저 "입력"을 눌러 저장해 주세요');
  const text = dayText(selDate);
  try { await navigator.clipboard.writeText(text); return toast('글자로 복사했어요. 글쓰기 화면에 붙여넣으세요'); } catch {}
  const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px'; document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove();
  toast(ok ? '글자로 복사했어요' : '복사하지 못했어요');
}

// 표지 그림 불러오기 (다른 사이트 그림은 허용될 때만 그릴 수 있음)
// 카카오 등 표지 그림 서버는 다른 사이트에서 그림으로 굽는 걸(CORS) 허용하지 않아
// 바로 불러오기가 막히면 그림 중계 서비스(wsrv.nl, CORS 허용)를 거쳐 다시 불러옴
function loadImgOnce(url, ms){
  return new Promise(res => {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer';
    const t = setTimeout(() => res(null), ms);
    img.onload = () => { clearTimeout(t); res(img); }; img.onerror = () => { clearTimeout(t); res(null); };
    img.src = url;
  });
}
async function loadImg(src){
  if (!src) return null;
  const url = src.replace(/^http:/, 'https:');
  return await loadImgOnce(url, 4000) || await loadImgOnce('https://wsrv.nl/?w=240&url=' + encodeURIComponent(url), 8000);
}
function wrapLines(ctx, text, maxW){
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) { // 한글은 글자 단위로 줄바꿈
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch.trim() ? ch : ''; }
      else line += ch;
    }
    out.push(line);
  }
  return out;
}
async function dayImage(date, noCovers){
  const t = dayData(date);
  const W = 1080, P = 48, FONT = '-apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  const T = theme(), C = { pink:T.accent, soft:T.accentSoft, line:T.line, ink:T.ink, sub:T.sub, bg:T.bg, white:'#ffffff', off:'#bcaeb1', sun:T.sun };
  // 내용(메모)을 글 줄과 그림 칸으로 나눔
  for (const x of t.items) {
    const inMemo = memoBooks(x.memo);
    x.cover = x.books.filter(k => !inMemo.includes(k.isbn));
    x.blocks = [];
    for (const line of String(x.memo || '').split('\n')) {
      let last = 0;
      // 한 줄에 그림이 여럿이면 나란히: 그림 앞 글 → 그림 줄 → 그림 뒤 글
      const tks = [...line.matchAll(BTOK)];
      if (!tks.length) { x.blocks.push({ text: line.trim() }); continue; }
      const head = line.slice(0, tks[0].index).trim(), tail = line.replace(BTOK, ' ').slice(head.length).replace(/\s+/g, ' ').trim();
      if (head) x.blocks.push({ text: head });
      x.blocks.push({ row: tks.map(tk => ({ book: db.books[tk[1]] || { title:'' } })) });
      if (tail) x.blocks.push({ text: tail });
    }
    while (x.blocks.length && x.blocks[x.blocks.length-1].text === '') x.blocks.pop();
    while (x.blocks.length && x.blocks[0].text === '') x.blocks.shift();
  }
  if (!noCovers) await Promise.all([...t.items.flatMap(x => x.books), ...t.items.flatMap(x => x.blocks.filter(b => b.row).flatMap(b => b.row))].map(async k => { k.img = await loadImg(k.book.cover); }));
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  const innerW = W - P*2, bodyX = P + 28, bodyW = innerW - 56;
  // 1차: 높이 계산, 2차: 그리기
  const layout = draw => {
    let y = P;
    if (draw) { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, cv.height); }
    const card = (x, yy, w, h, fill) => { if (!draw) return; ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, yy, w, h, 0); ctx.fill(); ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke(); };
    // 날짜 띠
    if (draw) { ctx.fillStyle = C.pink; ctx.beginPath(); ctx.roundRect(P, y, innerW, 110, [28, 28, 0, 0]); ctx.fill();
      ctx.fillStyle = C.white; ctx.font = `bold 46px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t.title, W/2, y + 57); }
    y += 110;
    t.items.forEach((x, i) => {
      const done = x.minutes > 0;
      // 항목 | 시간
      card(P, y, innerW/2, 88, C.soft); card(P + innerW/2, y, innerW/2, 88, C.white);
      if (draw) {
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillStyle = x.color; ctx.beginPath(); ctx.arc(P + 38, y + 44, 11, 0, 7); ctx.fill();
        ctx.fillStyle = C.ink; ctx.font = `600 38px ${FONT}`; ctx.fillText(x.name, P + 62, y + 46);
        ctx.fillStyle = done ? C.ink : C.off; ctx.font = `${done ? 'bold' : '500'} 38px ${FONT}`; ctx.fillText(x.status, P + innerW/2 + 30, y + 46);
      }
      y += 88;
      // 책들 / 메모: 표지는 가로로 나란히, 책은 한 줄씩 (제목 (쪽수))
      if (x.books.length || x.blocks.length) {
        const top = y, cw = 108, chh = 154, gap = 16, perRow = Math.max(1, Math.floor((bodyW + gap) / (cw + gap)));
        const coverRows = x.cover.length ? Math.ceil(x.cover.length / perRow) : 0;
        const coversH = coverRows ? coverRows * chh + (coverRows - 1) * gap + 22 : 0;
        ctx.font = `34px ${FONT}`;
        const BW = 86; // 점수 배지 자리
        const lines = x.books.map(k => { const tail = k.pages ? ` (${k.pages})` : '', ls = wrapLines(ctx, k.book.title, bodyW), last = ls.pop(), room = bodyW - (k.score ? BW + 12 : 0);
          if (ctx.measureText(last + tail).width <= room) ls.push(last + tail);
          else if (ctx.measureText(last + tail).width <= bodyW) ls.push(last + tail, '');
          else ls.push(last, tail.trim());
          return ls; });
        const linesH = lines.reduce((s, l) => s + l.length * 46 + 8, 0);
        ctx.font = `30px ${FONT}`;
        const IMH = 210, IMW = Math.round(IMH * 0.7), IGAP = 14, perIm = Math.max(1, Math.floor((bodyW + IGAP) / (IMW + IGAP))); // 내용 안 그림
        const ml = x.blocks.flatMap(bk => {
          if (!bk.row) return bk.text ? wrapLines(ctx, bk.text, bodyW) : [''];
          const out = []; for (let i = 0; i < bk.row.length; i += perIm) out.push({ row: bk.row.slice(i, i + perIm) }); return out; });
        const memoH = ml.length ? ml.reduce((a, l) => a + (typeof l === 'string' ? 42 : IMH + 12), 0) + (x.books.length ? 14 : 0) : 0;
        const h = 28 + coversH + linesH + memoH + 22;
        card(P, top, innerW, h, C.white);
        if (draw) {
          let by = top + 28;
          x.cover.forEach((k, n) => {
            const cx = bodyX + (n % perRow) * (cw + gap), cy = by + Math.floor(n / perRow) * (chh + gap), img = k.img;
            if (img) { const r = Math.min(cw / img.width, chh / img.height), dw = img.width*r, dh = img.height*r; ctx.drawImage(img, cx + (cw-dw)/2, cy + (chh-dh), dw, dh); }
            else { ctx.fillStyle = C.soft; ctx.fillRect(cx, cy, cw, chh); ctx.fillStyle = C.sub; ctx.font = `26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('책', cx + cw/2, cy + chh/2); ctx.textAlign = 'left'; }
          });
          by += coversH; ctx.textBaseline = 'top';
          for (const l of ml) { if (typeof l === 'string') continue;
            l.row.forEach((k, n) => {
              const img = k.img, ix = bodyX + n * (IMW + IGAP);
              if (img) { const r = Math.min(IMW / img.width, IMH / img.height); ctx.drawImage(img, ix, by + IMH - img.height*r, img.width*r, img.height*r); }
              else { ctx.fillStyle = C.soft; ctx.fillRect(ix, by, IMW, IMH); ctx.fillStyle = C.sub; ctx.font = `26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('책', ix + IMW/2, by + IMH/2); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; }
            });
            by += IMH + 12; }
          x.books.forEach((k, n) => {
            ctx.font = `34px ${FONT}`;
            lines[n].forEach((l, li) => {
              // 쪽수/완독 부분은 회색으로
              const tail = k.pages ? ` (${k.pages})` : '', cut = l.endsWith(tail) && tail ? l.length - tail.length : -1;
              if (cut >= 0) { ctx.fillStyle = C.ink; ctx.fillText(l.slice(0, cut), bodyX, by); ctx.fillStyle = C.sub; ctx.fillText(tail, bodyX + ctx.measureText(l.slice(0, cut)).width, by); }
              else { ctx.fillStyle = tail && l === tail.trim() ? C.sub : C.ink; ctx.fillText(l, bodyX, by); }
              if (k.score && li === lines[n].length - 1) { // 마지막 줄 끝에 점수 배지
                ctx.font = `34px ${FONT}`; const bx = bodyX + (l ? ctx.measureText(l).width + 12 : 0);
                ctx.fillStyle = '#8f9aa6'; ctx.beginPath(); ctx.roundRect(bx, by + 1, BW, 40, 6); ctx.fill();
                ctx.fillStyle = C.white; ctx.font = `bold 28px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(`${k.score}점`, bx + BW/2, by + 7); ctx.textAlign = 'left';
              }
              by += 46;
            });
            by += 8;
          });
          if (ml.some(l => typeof l === 'string')) { if (x.books.length) by += 14; ctx.font = `30px ${FONT}`;
            for (const l of ml) { if (typeof l !== 'string') continue;
              if (typeof l === 'string') { ctx.fillStyle = x.textColor || C.ink; ctx.fillText(l, bodyX, by); by += 42; continue; }
              l.row.forEach((k, n) => {
                const img = k.img, ix = bodyX + n * (IMW + IGAP);
                if (img) { const r = Math.min(IMW / img.width, IMH / img.height); ctx.drawImage(img, ix, by + IMH - img.height*r, img.width*r, img.height*r); }
                else { ctx.fillStyle = C.soft; ctx.fillRect(ix, by, IMW, IMH); ctx.fillStyle = C.sub; ctx.font = `26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('책', ix + IMW/2, by + IMH/2); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = `30px ${FONT}`; }
              });
              by += IMH + 12;
            } }
        }
        y += h;
      }
    });
    // 합계
    card(P, y, innerW/2, 92, C.soft); card(P + innerW/2, y, innerW/2, 92, C.white);
    if (draw) { ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = C.ink; ctx.font = `bold 38px ${FONT}`; ctx.fillText('합계', P + 30, y + 48);
      ctx.fillStyle = C.sun; ctx.fillText(t.total, P + innerW/2 + 30, y + 48);
      ctx.fillStyle = C.sub; ctx.font = `26px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText('오늘의책장', W - P, y + 92 + 40); }
    y += 92 + 80;
    return y;
  };
  cv.width = W; cv.height = layout(false);
  layout(true);
  return await new Promise((res, rej) => { try { cv.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/png'); } catch(e){ rej(e); } });
}
async function shareImage(){
  if (dirty) return toast('먼저 "입력"을 눌러 저장해 주세요');
  const btn = $('#shareImg'); btn.disabled = true; const old = btn.textContent; btn.textContent = '이미지 만드는 중…';
  try {
    let blob; try { blob = await dayImage(selDate); } catch { blob = await dayImage(selDate, true); } // 표지 때문에 실패하면 표지 없이
    const file = new File([blob], `오늘의책장-${selDate}.png`, { type:'image/png' });
    if (navigator.canShare && navigator.canShare({ files:[file] })) {
      try { await navigator.share({ files:[file] }); return; } catch(e){ if (e.name === 'AbortError') return; }
    }
    showImage(blob);
  } catch(e){ console.warn(e); toast('이미지를 만들지 못했어요'); }
  finally { btn.disabled = false; btn.textContent = old; }
}
// 공유가 안 되는 브라우저: 이미지를 띄워서 길게 눌러 저장
function showImage(blob){
  const url = URL.createObjectURL(blob);
  const ov = document.createElement('div'); ov.className = 'sheet';
  ov.innerHTML = `<div class="sheet-box"><div class="sheet-head"><b>이미지를 길게 눌러 저장하세요</b><button class="x" aria-label="닫기">✕</button></div><img src="${url}" alt="" style="width:100%;border-radius:12px"></div>`;
  ov.onclick = e => { if (e.target === ov || e.target.closest('.x')) { ov.remove(); URL.revokeObjectURL(url); } };
  document.body.appendChild(ov);
}
$('#shareImg').onclick = shareImage;
$('#copyText').onclick = copyText;
window.__dayImage = dayImage; window.__dayText = dayText;

/* ---------- 항목 추가 (오늘 화면) ---------- */
let addOpen = false, addColor = '';
function addCatHtml(){
  if (!addOpen) return ''; // 항목 추가는 설정에서만
  if (!addColor) addColor = PALETTE.find(p => !cats.some(c => c.color === p)) || PALETTE[cats.length % PALETTE.length];
  return `<div class="add-form">
    <div class="add-title">새 항목</div>
    <input id="ncName" maxlength="12" placeholder="예: 수학, 과학책, 피아노">
    <div class="kind-seg"><button data-kind="time" class="on">시간만</button><button data-kind="book">책 고르기</button><button data-kind="video">영상 고르기</button></div>
    <div class="swatches">${PALETTE.map(p => `<button class="sw${p===addColor?' on':''}" data-color="${p}" style="background:${p}" aria-label="색"></button>`).join('')}</div>
    <div class="btn-row"><button id="ncCancel">취소</button><button class="primary" id="ncOk">추가</button></div></div>`;
}
$('#rows').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'addCatOpen') { addOpen = true; addColor = ''; renderRows(); $('#ncName').focus(); return; }
  if (!t.closest('.add-form')) return;
  if (t.dataset.kind) { t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); }
  if (t.dataset.color) { addColor = t.dataset.color; t.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === t)); }
  if (t.id === 'ncCancel') { addOpen = false; renderRows(); }
  if (t.id === 'ncOk') {
    const name = $('#ncName').value.trim(); if (!name) return toast('항목 이름을 입력해 주세요');
    if (cats.some(c => c.name === name)) return toast('같은 이름의 항목이 있어요');
    const kind = $('.kind-seg .on').dataset.kind;
    const c = { id: 'c' + Date.now().toString(36), name, kind, color: addColor };
    cats.push(c); saveCats(); addOpen = false;
    rows[c.id] = { h:'', m:'', memo:'', pics:'', books:[], skip:false, saved:false };
    renderRows(); toast(`"${name}" 항목을 추가했어요`);
  }
}, true);

/* ---------- 분석: 월간 ---------- */
let sY = now.getFullYear(), sM = now.getMonth(), sFilter = '';
function moveStat(dm){ const d = new Date(sY, sM + dm, 1); sY = d.getFullYear(); sM = d.getMonth(); renderStats(); }
$('#sPrevM').onclick = () => moveStat(-1); $('#sNextM').onclick = () => moveStat(1);
$('#sPrevY').onclick = () => moveStat(-12); $('#sNextY').onclick = () => moveStat(12);
function monthStats(){
  const last = new Date(sY, sM+1, 0).getDate(), today = new Date();
  const isCur = sY === today.getFullYear() && sM === today.getMonth(), future = new Date(sY, sM, 1) > today;
  const upto = future ? 0 : isCur ? today.getDate() : last; // 지금까지 지난 날 수
  const pre = `${sY}-${pad(sM+1)}-`;
  const recs = db.records.filter(r => r.date.startsWith(pre) && r.minutes > 0 && +r.date.slice(8) <= upto);
  const per = cats.map(c => { const rs = recs.filter(r => r.cat === c.id); const days = new Set(rs.map(r => r.date)).size;
    return { c, days, off: upto - days, min: rs.reduce((a,r)=>a+r.minutes,0) }; });
  return { last, upto, per, recs, activeDays: new Set(recs.map(r => r.date)).size, total: recs.reduce((a,r)=>a+r.minutes,0) };
}
function drawChart(st){
  const box = $('#sChart'), svg = box.querySelector('svg'), W = box.clientWidth, H = box.clientHeight;
  if (!W) return;
  const L = 34, R = 8, Tp = 22, B = 44, cw = W - L - R, ch = H - Tp - B;
  const max = Math.max(5, Math.ceil(Math.max(st.upto, ...st.per.map(p => p.days)) / 5) * 5);
  const y = v => Tp + ch - v / max * ch;
  let g = '';
  for (let v = 0; v <= max; v += max > 20 ? 10 : 5) g += `<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="var(--sub)">${v}</text>`;
  const n = st.per.length, slot = cw / Math.max(n, 1), bw = Math.min(26, slot * 0.28);
  st.per.forEach((p, i) => {
    const cx = L + slot * i + slot / 2;
    const bar = (x, v, fill, bold) => `<rect x="${x}" y="${y(v)}" width="${bw}" height="${Math.max(0, Tp + ch - y(v))}" rx="3" fill="${fill}"/>`
      + `<text x="${x + bw/2}" y="${y(v) - 5}" text-anchor="middle" font-size="13" font-weight="${bold ? 700 : 500}" fill="${bold ? 'var(--ink)' : 'var(--sub)'}">${v}</text>`;
    g += bar(cx - bw - 2, p.days, 'var(--st-on)', true) + bar(cx + 2, Math.max(0, p.off), 'var(--st-off)', false);
    const name = W < 380 && p.c.name.length > 4 ? p.c.name.slice(0, 4) + '…' : p.c.name;
    g += `<text x="${cx}" y="${H - B + 20}" text-anchor="middle" font-size="12" fill="var(--ink)">${esc(name)}</text>`;
    g += `<text x="${cx}" y="${H - B + 36}" text-anchor="middle" font-size="11" fill="var(--sub)">${p.min ? esc(shortMin(p.min)) : ''}</text>`;
  });
  g += `<text x="4" y="12" font-size="11" fill="var(--sub)">(일)</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
}
const statRO = new ResizeObserver(() => { if ($('#v-stats').classList.contains('active')) drawChart(monthStats()); });
statRO.observe($('#sChart'));
function renderStats(){
  const st = monthStats(), m = sM + 1;
  $('#sTitle').textContent = `${sY}년 ${m}월`;
  $('#sProgTitle').textContent = `${m}월 학습 진행률`;
  $('#sRange').textContent = st.upto ? `${m}.1 ~ ${m}.${st.upto}` : '아직 시작 전';
  drawChart(st);
  $('#sSum').innerHTML = `<div><b>${st.activeDays}</b><span>기록한 날 / ${st.upto}일</span></div><div><b>${esc(fmtMin(st.total))}</b><span>총 시간</span></div><div><b>${st.activeDays ? esc(fmtMin(Math.round(st.total / st.activeDays))) : '0분'}</b><span>기록한 날 평균</span></div>`;
  $('#sTimeTitle').textContent = `${m}월 학습시간`;
  if (sFilter && !cats.some(c => c.id === sFilter)) sFilter = '';
  $('#sFilter').innerHTML = [['', '전체']].concat(cats.map(c => [c.id, c.name])).map(([id, n]) => `<button class="${id === sFilter ? 'on' : ''}" data-f="${esc(id)}">${esc(n)}</button>`).join('');
  $$('#sFilter button').forEach(b => b.onclick = () => { sFilter = b.dataset.f; renderStats(); });
  // 달력: 전체면 그날 한 항목 이름, 항목을 고르면 그날 시간
  const pre = `${sY}-${pad(m)}-`, map = {};
  for (const r of db.records) if (r.date.startsWith(pre) && r.minutes > 0) (map[r.date] ||= []).push(r);
  const sd = new Date(sY, sM, 1).getDay(), cells = Math.ceil((sd + st.last) / 7) * 7, today = ymd(new Date());
  let html = '';
  for (let i = 0; i < cells; i++) {
    const d = new Date(sY, sM, 1 - sd + i), k = ymd(d), inM = d.getMonth() === sM, rs = inM ? (map[k] || []) : [];
    let body = '';
    if (sFilter) { const t = rs.filter(r => r.cat === sFilter).reduce((a,r)=>a+r.minutes,0); if (t) body = `<span class="st-time">${esc(shortMin(t))}</span>`; }
    else { const ids = [...new Set(rs.map(r => r.cat))].sort((a,b) => cats.findIndex(c=>c.id===a) - cats.findIndex(c=>c.id===b));
      body = ids.map(id => `<span class="st-cat"><i></i>${esc(catById(id).name)}</span>`).join(''); }
    html += `<div class="sday${inM?'':' out'}${k===today?' today':''}${d.getDay()===0?' sun':d.getDay()===6?' sat':''}" data-d="${k}"><span class="n">${d.getDate()}</span>${body}</div>`;
  }
  $('#sGrid').innerHTML = html;
  $$('#sGrid .sday:not(.out)').forEach(el => el.onclick = () => { if (dirty) return; selDate = el.dataset.d; viewY = sY; viewM = sM; show('home'); });
}

/* ---------- 분석: 하위 탭 / 일 평균 ---------- */
let sTab = 'month';
const schoolYear = d => d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear();
let aY = schoolYear(now);
function setSTab(t){ sTab = t; $$('.sub-tabs button').forEach(b => b.classList.toggle('on', b.dataset.st === t));
  $('#stMonth').hidden = t !== 'month'; $('#stAvg').hidden = t !== 'avg'; $('#stGraph').hidden = t !== 'graph'; $('#stYear').hidden = t === 'month'; renderSub(); }
function renderSub(){ sTab === 'avg' ? renderAvg() : sTab === 'graph' ? renderGraph() : renderStats(); }
$$('.sub-tabs button').forEach(b => b.onclick = () => setSTab(b.dataset.st));
const hm = m => { m = Math.round(m); if (!m) return '-'; const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h${r ? ' ' + r + 'm' : ''}` : `${r}m`; };
function avgYears(){
  let first = Math.min(aY, schoolYear(new Date())), last = Math.max(aY, schoolYear(new Date()));
  for (const r of db.records) if (r.minutes > 0) { const y = schoolYear(new Date(r.date + 'T00:00')); if (y < first) first = y; }
  const ys = []; for (let y = first; y <= last; y++) ys.push(y); return ys;
}
$('#aPrev').onclick = () => { aY--; renderSub(); }; $('#aNext').onclick = () => { aY++; renderSub(); };
function renderYears(){
  const ys = avgYears();
  $('#aYears').innerHTML = ys.map(y => { const g = gradeOf(curKid(), y); return `<button class="${y === aY ? 'on' : ''}" data-y="${y}">${y}${g ? `<small>${g}</small>` : ''}</button>`; }).join('');
  $$('#aYears button').forEach(b => b.onclick = () => { aY = +b.dataset.y; renderSub(); });
  const on = $('#aYears .on'); if (on) { const L = $('#aYears'); L.scrollLeft = on.offsetLeft - L.clientWidth / 2 + on.offsetWidth / 2; }
}
function avgCols(){
  const months = []; for (let i = 0; i < 12; i++) { const d = new Date(aY, 2 + i, 1); months.push([d.getFullYear(), d.getMonth()]); }
  return months.map(([y, m]) => { const pre = `${y}-${pad(m+1)}-`; const rs = db.records.filter(r => r.minutes > 0 && r.date.startsWith(pre));
    const per = {}; for (const r of rs) per[r.cat] = (per[r.cat] || 0) + r.minutes;
    return { y, m, days: new Set(rs.map(r => r.date)).size, per, total: rs.reduce((s, r) => s + r.minutes, 0) }; });
}
function renderAvg(){
  renderYears();
  const col = avgCols();
  const yd = col.reduce((s, c) => s + c.days, 0), yt = col.reduce((s, c) => s + c.total, 0);
  let t = `<thead><tr><th rowspan="2" class="hd">구분</th><th colspan="10">${aY}년</th><th colspan="2">${aY + 1}년</th><th rowspan="2" class="yr">연간<br><small>(총기록일)</small></th></tr><tr>`
    + col.map(c => `<th>${c.m + 1}월</th>`).join('') + `</tr></thead><tbody>`;
  t += `<tr class="days"><th class="hd">기록일수</th>` + col.map(c => c.days ? `<td><button data-y="${c.y}" data-m="${c.m}">${c.days}일</button></td>` : `<td class="z">-</td>`).join('') + `<td class="yr">${yd ? `(${yd}일)` : '-'}</td></tr>`;
  for (const c of cats) t += `<tr><th class="hd">${esc(c.name)}</th>` + col.map(x => `<td${x.per[c.id] ? '' : ' class="z"'}>${x.days ? hm((x.per[c.id] || 0) / x.days) : '-'}</td>`).join('')
    + `<td class="yr">${yd ? hm(col.reduce((s, x) => s + (x.per[c.id] || 0), 0) / yd) : '-'}</td></tr>`;
  t += `<tr class="tot"><th class="hd">총시간</th>` + col.map(x => `<td${x.days ? '' : ' class="z"'}>${x.days ? hm(x.total / x.days) : '-'}</td>`).join('') + `<td class="yr">${yd ? hm(yt / yd) : '-'}</td></tr></tbody>`;
  $('#aTbl').innerHTML = t;
  $$('#aTbl .days button').forEach(b => b.onclick = () => { sY = +b.dataset.y; sM = +b.dataset.m; setSTab('month'); window.scrollTo(0, 0); });
}

/* ---------- 분석: 그래프 ---------- */
const G_COLORS = ['#4a8fc4', '#f0a35e', '#7fbf9a', '#a58fd0', '#e98b8b', '#5fbcc4', '#d4b84f', '#93a3b4'];
const gColor = c => G_COLORS[Math.max(0, cats.indexOf(c)) % G_COLORS.length];
const gOff = new Set();
function renderGraph(){
  renderYears();
  for (const id of [...gOff]) if (!cats.some(c => c.id === id)) gOff.delete(id);
  const allOn = !gOff.size;
  $('#gFilter').innerHTML = `<button class="g-all${allOn ? ' on' : ''}" data-g="">전체</button>` + cats.map(c =>
    `<label class="g-chk${gOff.has(c.id) ? '' : ' on'}" style="--c:${gColor(c)}"><input type="checkbox" data-g="${esc(c.id)}"${gOff.has(c.id) ? '' : ' checked'}><i></i>${esc(c.name)}</label>`).join('');
  $('#gFilter .g-all').onclick = () => { gOff.clear(); renderGraph(); };
  $$('#gFilter input').forEach(x => x.onchange = () => { x.checked ? gOff.delete(x.dataset.g) : gOff.add(x.dataset.g); renderGraph(); });
  drawGraph();
}
function drawGraph(){
  const box = $('#gChart'), svg = box.querySelector('svg'), W = box.clientWidth, H = box.clientHeight;
  if (!W) return;
  let col = avgCols(); const t = new Date(), cur = schoolYear(t);
  if (aY === cur) { const n = (t.getMonth() + 10) % 12 + 1; col = col.slice(0, n); } // 이번 학년도는 이번 달까지만
  const on = cats.filter(c => !gOff.has(c.id));
  const bars = col.map(x => ({ x, parts: on.map(c => ({ c, v: x.days ? (x.per[c.id] || 0) / x.days : 0 })).filter(p => p.v > 0) }));
  bars.forEach(b => b.sum = b.parts.reduce((s, p) => s + p.v, 0));
  const maxH = Math.max(1, Math.ceil(Math.max(0, ...bars.map(b => b.sum)) / 60));
  const step = maxH > 6 ? 2 : 1, top = Math.ceil(maxH / step) * step;
  const L = 30, R = 8, Tp = 30, B = 30, cw = W - L - R, ch = H - Tp - B, y = v => Tp + ch - v / (top * 60) * ch;
  let g = `<text x="4" y="14" font-size="11" fill="var(--sub)">(시간)</text>`;
  for (let v = 0; v <= top; v += step) g += `<line x1="${L}" x2="${W-R}" y1="${y(v*60)}" y2="${y(v*60)}" stroke="var(--line)"/><text x="${L-6}" y="${y(v*60)+4}" text-anchor="end" font-size="11" fill="var(--sub)">${v}</text>`;
  const slot = cw / Math.max(bars.length, 6), bw = Math.min(30, slot * 0.6);
  const lab = v => { v = Math.round(v); return slot < 44 ? `${Math.floor(v/60)}:${pad(v%60)}` : hm(v); };
  bars.forEach((b, i) => {
    const cx = L + slot * i + slot / 2; let acc = 0;
    g += `<g class="gbar" data-y="${b.x.y}" data-m="${b.x.m}"><rect x="${cx - slot/2}" y="${Tp}" width="${slot}" height="${ch}" fill="transparent"/>`;
    b.parts.forEach((p, k) => { const y0 = y(acc), y1 = y(acc + p.v); acc += p.v;
      g += `<rect x="${cx - bw/2}" y="${y1}" width="${bw}" height="${Math.max(0, y0 - y1)}" fill="${p.c && gColor(p.c)}"${k === b.parts.length - 1 ? ' rx="2"' : ''}/>`; });
    if (b.sum) g += `<text x="${cx}" y="${y(b.sum) - 5}" text-anchor="middle" font-size="10" fill="var(--ink)">${esc(lab(b.sum))}</text>`;
    g += `</g><text x="${cx}" y="${H - B + 18}" text-anchor="middle" font-size="${slot < 36 ? 11 : 12}" fill="var(--ink)">${b.x.m + 1}월</text>`;
  });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
  svg.querySelectorAll('.gbar').forEach(el => el.onclick = () => { sY = +el.dataset.y; sM = +el.dataset.m; setSTab('month'); window.scrollTo(0, 0); });
}
new ResizeObserver(() => { if (sTab === 'graph' && $('#v-stats').classList.contains('active')) drawGraph(); }).observe($('#gChart'));

/* ---------- 책장 ---------- */
function renderShelf(){
  const q = $('#bookSearch').value.trim().toLowerCase();
  const stats = {};
  for (const r of db.records) { const bs = recBooks(r); if (!bs.length || !r.minutes) continue;
    for (const x of bs) { const s = stats[x.isbn] ||= {n:0,m:0,first:r.date,last:r.date}; s.n++; s.m += r.minutes / bs.length; if (r.date < s.first) s.first = r.date; if (r.date > s.last) s.last = r.date; } }
  const list = Object.values(db.books).filter(b => stats[b.isbn])
    .filter(b => !q || (b.title+' '+(b.authors||'')).toLowerCase().includes(q))
    .sort((a,b) => stats[b.isbn].last.localeCompare(stats[a.isbn].last));
  $('#shelf').innerHTML = list.length ? list.map(b => { const s = stats[b.isbn]; return `<li>${coverHtml(b)}
    <div class="info"><div class="t">${esc(b.title)}</div><div class="s">${esc(b.authors||'')}</div>
    <div class="s">${s.n}회 · 약 ${fmtMin(Math.round(s.m))}</div><div class="s">${s.first}${s.first!==s.last?' ~ '+s.last:''}</div>
    <div class="acts"><button data-isbn="${esc(b.isbn)}">오늘 이어서 읽기</button></div></div></li>`; }).join('')
    : `<li class="empty" style="display:block;border:0;background:none">${q?'검색 결과가 없습니다.':'아직 기록한 책이 없습니다.'}</li>`;
  $$('#shelf [data-isbn]').forEach(btn => btn.onclick = () => {
    const isbn = btn.dataset.isbn, last = db.records.filter(r => recBooks(r).some(x => x.isbn === isbn)).sort((a,b)=>b.date.localeCompare(a.date))[0];
    const c = cats.find(x => x.id === (last && last.cat) && x.kind === 'book') || cats.find(x => x.kind === 'book');
    if (!c) return toast('설정에서 "책" 종류 항목을 먼저 만들어 주세요');
    dirty = false; selDate = ymd(new Date()); viewY = now.getFullYear(); viewM = now.getMonth();
    show('home');
    const r = rows[c.id]; if (!r.books.some(x => x.isbn === isbn)) r.books.push({ isbn, p1: lastPage(isbn, selDate), p2:'' }); dirty = true; renderRows();
    const el = $(`.cat[data-c="${CSS.escape(c.id)}"]`); if (el) el.scrollIntoView({behavior:'smooth', block:'center'});
  });
}
$('#bookSearch').oninput = renderShelf;

/* ---------- 설정 › 기록 항목 ---------- */
let colorOpen = -1;
function renderCatEdit(){
  $('#catEdit').innerHTML = cats.map((c,i) => `<li data-i="${i}">
    <span class="handle" aria-label="끌어서 순서 바꾸기"><svg viewBox="0 0 24 24"><path d="M5 8h14M5 12h14M5 16h14"/></svg></span>
    <button class="sw sw-a" data-act="color" aria-label="내용 글자 색 고르기"><span${tcStyle(c)}>가</span></button>
    <input data-f="name" value="${esc(c.name)}" maxlength="12">
    <select data-f="kind"><option value="book"${c.kind==='book'&&!arOn(c)?' selected':''}>책</option><option value="bookar"${arOn(c)?' selected':''}>책+AR</option><option value="video"${c.kind==='video'?' selected':''}>영상</option><option value="time"${c.kind!=='book'&&c.kind!=='video'?' selected':''}>시간만</option></select>
    <button class="del" data-act="del" aria-label="삭제">✕</button>
    ${i === colorOpen ? palHtml(c) : ''}</li>`).join('');
}
$('#catEdit').addEventListener('change', e => {
  const li = e.target.closest('li'), c = cats[+li.dataset.i], f = e.target.dataset.f;
  if (f === 'name') { const v = e.target.value.trim(); if (!v) { e.target.value = c.name; return; } c.name = v; }
  if (f === 'kind') { const v = e.target.value; c.kind = v === 'bookar' ? 'book' : v; if (c.kind === 'book') c.ar = v === 'bookar'; else delete c.ar; }
  saveCats(); dirty = false;
});
// 손잡이를 위아래로 끌어 순서 바꾸기 (터치/마우스 공통)
let drag = null;
$('#catEdit').addEventListener('pointerdown', e => {
  const h = e.target.closest('.handle'); if (!h) return;
  e.preventDefault();
  const li = h.closest('li'), items = [...$('#catEdit').children];
  drag = { li, from: items.indexOf(li), to: items.indexOf(li), y0: e.clientY, items, rects: items.map(x => x.getBoundingClientRect()), id: e.pointerId };
  h.setPointerCapture(e.pointerId); li.classList.add('dragging');
});
$('#catEdit').addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y0, r = drag.rects[drag.from], mid = r.top + r.height/2 + dy;
  drag.li.style.transform = `translateY(${dy}px)`;
  const to = drag.rects.filter((x, i) => i !== drag.from && x.top + x.height/2 < mid).length;
  drag.to = to;
  const step = r.height + 6;
  drag.items.forEach((it, i) => { if (it === drag.li) return;
    const shift = (drag.from < to && i > drag.from && i <= to) ? -step : (drag.from > to && i < drag.from && i >= to) ? step : 0;
    it.style.transform = shift ? `translateY(${shift}px)` : ''; });
});
function endDrag(e){
  if (!drag || e.pointerId !== drag.id) return;
  const { from, to } = drag; drag = null;
  if (from !== to) { const [c] = cats.splice(from, 1); cats.splice(to, 0, c); colorOpen = -1; saveCats(); dirty = false; }
  renderCatEdit();
}
$('#catEdit').addEventListener('pointerup', endDrag);
$('#catEdit').addEventListener('pointercancel', endDrag);
let catDelArm = -1;
$('#catEdit').addEventListener('click', e => {
  const btn = e.target.closest('button'); if (!btn) return;
  const i = +btn.closest('li').dataset.i, c = cats[i];
  if (btn.dataset.act === 'color') { colorOpen = colorOpen === i ? -1 : i; renderCatEdit(); }
  if (btn.dataset.act === 'dot') { c.color = btn.dataset.v; saveCats(); renderCatEdit(); dirty = false; }
  if (btn.dataset.act === 'text') { c.textColor = btn.dataset.v; if (!c.textColor) delete c.textColor; saveCats(); renderCatEdit(); dirty = false; }
  if (btn.dataset.act === 'del') {
    if (cats.length === 1) return toast('항목은 하나 이상 있어야 해요');
    if (catDelArm !== i) { catDelArm = i; toast('한 번 더 누르면 항목을 지웁니다 (기록은 남아요)'); setTimeout(() => catDelArm = -1, 3000); return; }
    cats.splice(i, 1); catDelArm = -1; colorOpen = -1; saveCats(); renderCatEdit(); dirty = false;
  }
});
$('#catAdd').onclick = () => {
  cats.push({ id: 'c' + Date.now().toString(36), name: '새 항목', kind: 'time', color: PALETTE[cats.length % PALETTE.length] });
  saveCats(); renderCatEdit(); dirty = false;
  const inp = $$('#catEdit input'); inp[inp.length-1].select();
};

/* ---------- 설정 / 백업 ---------- */
$('#kakaoKey').value = getKakaoKey();
$('#saveKey').onclick = () => { try { localStorage.setItem(KKEY, $('#kakaoKey').value.trim()); toast('저장했습니다'); } catch(e){ toast(e.message); } };
// 백업 파일: 모든 아이의 기록·항목·책을 한 파일로. 가져올 때는 지우지 않고 합침
function markDeleted(o){ (db.deleted ||= {})[o.id] = Date.now(); }
function readKid(id){
  if (id === kids.cur) return { db, cats };
  let d = { books:{}, records:[] }, c = null;
  try { const raw = localStorage.getItem(dataKey(id)); if (raw) d = Object.assign({ books:{}, records:[] }, JSON.parse(raw)); } catch {}
  try { c = JSON.parse(localStorage.getItem(catKey(id)) || 'null'); } catch {}
  return { db: d, cats: Array.isArray(c) && c.length ? c : DEFAULT_CATS.map(x => ({...x})) };
}
function writeKid(id, d, c){
  if (id === kids.cur) { db = d; cats = c; persist(); saveCats(); return; }
  localStorage.setItem(dataKey(id), JSON.stringify(d)); localStorage.setItem(catKey(id), JSON.stringify(c));
}
const recTime = r => r.updated || r.created || 0;
// 같은 날·같은 항목 기록은 한 칸이므로, 둘 다 있으면 더 최근에 고친 쪽을 남김
function mergeKid(d, c, inD, inC){
  let added = 0, updated = 0;
  const del = Object.assign({}, inD.deleted || {}, d.deleted || {});
  for (const [id, t] of Object.entries(inD.deleted || {})) del[id] = Math.max(t, (d.deleted || {})[id] || 0);
  const slot = r => r.date + '|' + r.cat, mine = new Map(d.records.map(r => [slot(r), r]));
  for (const r of inD.records || []) {
    if (!r || !r.id || !r.date) continue;
    if (del[r.id] && del[r.id] >= recTime(r)) continue;
    const m = d.records.find(x => x.id === r.id) || mine.get(slot(r));
    delete r.synced; // 파일에서 온 기록은 아직 서버와 맞춘 적 없는 것으로
    if (!m) { d.records.push(r); mine.set(slot(r), r); added++; }
    else if (recTime(r) > recTime(m)) { d.records[d.records.indexOf(m)] = r; mine.set(slot(r), r); updated++; }
  }
  d.records = d.records.filter(r => !(del[r.id] && del[r.id] >= recTime(r)));
  d.deleted = del;
  d.books = Object.assign({}, inD.books || {}, d.books || {});
  for (const x of inC || []) if (x && x.id && !c.find(y => y.id === x.id)) c.push(x);
  for (const r of d.records) if (!r.cat) { r.cat = r.type === 'study' ? 'study' : 'kbook'; }
  return { added, updated };
}
if ($('#exportBtn')) $('#exportBtn').onclick = async () => {
  const data = {};
  for (const k of kids.list) data[k.id] = readKid(k.id);
  const json = JSON.stringify({ app:'booklog', v:2, exported: new Date().toISOString(), kids: kids.list, data }, null, 1);
  const name = `booklog-${ymd(new Date())}.json`;
  const file = new File([json], name, {type:'application/json'});
  if (navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title:name}); return; } catch(e){ if (e.name === 'AbortError') return; }
  }
  const el = document.createElement('a'); el.href = URL.createObjectURL(file); el.download = name; el.click();
  setTimeout(()=>URL.revokeObjectURL(el.href), 5000);
};
if ($('#importIn')) $('#importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (dirty) { $('#setMsg').textContent = '오늘 화면에서 먼저 "입력"을 눌러 저장해 주세요.'; return; }
  try {
    const j = JSON.parse(await f.text());
    let parts; // [{kid, db, cats}]
    if (j && j.v === 2 && j.data) parts = (j.kids || []).map(k => ({ kid: k, db: (j.data[k.id] || {}).db, cats: (j.data[k.id] || {}).cats })).filter(x => x.db);
    else if (j && Array.isArray(j.records) && typeof j.books === 'object') parts = [{ kid: curKid(), db: j, cats: j.cats }]; // 예전 백업 파일: 지금 아이에게
    else throw new Error('형식이 맞지 않습니다');
    let added = 0, updated = 0, newKids = 0;
    for (const part of parts) {
      // 같은 아이 찾기: id가 같거나, 이름이 같으면 같은 아이로 봄
      let k = kids.list.find(x => x.id === part.kid.id) || (part.kid.name && kids.list.find(x => x.name === part.kid.name));
      if (!k) { k = { ...part.kid }; if (kids.list.some(x => x.id === k.id)) k.id = 'k' + Date.now().toString(36) + newKids; kids.list.push(k); newKids++; }
      else { if (!k.name && part.kid.name) k.name = part.kid.name; if (k.gy == null && part.kid.gy != null) { k.gy = part.kid.gy; k.gi = part.kid.gi; } if (!k.theme && part.kid.theme) k.theme = part.kid.theme; }
      const cur = readKid(k.id), d = cur.db, c = cur.cats;
      const res = mergeKid(d, c, Object.assign({ books:{}, records:[] }, part.db), part.cats);
      added += res.added; updated += res.updated; writeKid(k.id, d, c);
    }
    saveKids(); renderKidBars(); renderKidEdit(); renderStat(); if (window.Cloud) window.Cloud.uploadAll();
    $('#setMsg').textContent = `가져와서 합쳤어요: 새 기록 ${added}건, 더 최근 것으로 바뀐 기록 ${updated}건${newKids ? `, 새 아이 ${newKids}명` : ''}.`;
    loadRows(); renderHome && renderHome();
  } catch(err){ $('#setMsg').textContent = '가져오기 실패: ' + err.message; }
};
function renderStat(){
  const tot = db.records.reduce((a,r)=>a+r.minutes,0);
  $('#stat').textContent = `기록 ${db.records.filter(r=>r.minutes).length}건 · 책 ${Object.keys(db.books).length}권 · 누적 ${fmtMin(tot)}`;
}

/* ---------- 공유(Firebase) 연동용 ---------- */
// 계정의 아이 목록과 합치기. 이름이 같은 아이는 같은 아이로 보고 이 기기의 아이 id를 계정 것으로 바꿈
function mergeKids(remote){
  const res = { reload:false };
  if (!remote || !Array.isArray(remote.list)) return res;
  const gone = [...new Set([...(kids.gone || []), ...(remote.gone || [])])];
  for (const rk of remote.list) {
    if (!rk || !rk.id || gone.includes(rk.id)) continue;
    let k = kids.list.find(x => x.id === rk.id);
    if (!k && rk.name) {
      k = kids.list.find(x => x.name === rk.name && x.id !== 'k0' && !remote.list.some(y => y.id === x.id));
      if (k) { // 이 기기의 아이 id → 계정의 아이 id (저장 공간도 옮김)
        for (const f of [dataKey, catKey]) { const v = localStorage.getItem(f(k.id)); if (v != null) { localStorage.setItem(f(rk.id), v); localStorage.removeItem(f(k.id)); } }
        if (kids.cur === k.id) { kids.cur = rk.id; res.reload = true; }
        k.id = rk.id;
      }
    }
    if (!k) { kids.list.push({ ...rk }); continue; }
    if ((+rk.t || 0) > (+k.t || 0)) { const id = k.id; Object.keys(k).forEach(x => delete k[x]); Object.assign(k, rk, { id }); }
  }
  kids.gone = gone;
  kids.list = kids.list.filter(k => !gone.includes(k.id) || k.id === kids.cur);
  if (!kids.list.length) kids.list = [{ id:'k0', name:'' }];
  if (!kids.list.some(k => k.id === kids.cur)) { kids.cur = kids.list[0].id; res.reload = true; }
  saveKids(false);
  if (!res.reload) { renderKidBars(); renderKidEdit(); }
  return res;
}
window.App = {
  mergeKids, kidsForSync,
  saveKidDb(id, d){ if (id === kids.cur) { db = d; persist(); } else try { localStorage.setItem(dataKey(id), JSON.stringify(d)); } catch {} },
  allKids(){ return kids.list.map(k => ({ id: k.id, name: showKids() ? k.name || '' : '', db: readKid(k.id).db })); },
  get db(){ return db; }, get cats(){ return cats; }, get kidId(){ return kids.cur; }, get kidName(){ return showKids() ? curKid().name || '' : ''; },
  setCats(list){ if (!Array.isArray(list) || !list.length) return; cats = list; saveCats(false); dirty = false; this.refresh(); if ((document.querySelector('.view.active')||{}).id === 'v-set') renderCatEdit(); }, catById, persist, toast, esc, fmtMin, ymd, pad, show, coverHtml, shortMin,
  refresh(){ const v = (document.querySelector('.view.active')||{}).id; renderStat(); if (v === 'v-home') renderHome(); if (v === 'v-books') renderShelf(); }
};

/* ---------- 설정 › 화면 색 ---------- */
function renderThemes(){
  $('#themePick').innerHTML = Object.entries(THEMES).map(([id, t]) => `<button class="${id === themeId ? 'on' : ''}" data-theme="${id}" style="background:${t.bg};color:${t.ink}">
    <span class="dots"><i style="background:${t.accent}"></i><i style="background:${t.accentSoft}"></i><i style="background:${t.line}"></i></span>${t.name}</button>`).join('');
}
$('#themePick').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  themeId = b.dataset.theme; curKid().theme = themeId; curKid().t = Date.now(); saveKids();
  applyTheme(); renderThemes();
});

/* ---------- 아이 ---------- */
function renderKidBars(){
  const on = showKids();
  $$('.kid-bar').forEach(bar => {
    bar.hidden = !on; if (!on) return;
    bar.innerHTML = kids.list.map((k, i) => `<button class="${k.id === kids.cur ? 'on' : ''}" data-kid="${esc(k.id)}"><i style="background:${THEMES[k.theme || KID_THEMES[i % KID_THEMES.length]].accent}"></i>${esc(kidLabel(k))}</button>`).join('');
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.kid-bar button'); if (!b || b.dataset.kid === kids.cur) return;
  if (dirty) return toast('먼저 "입력"을 눌러 저장해 주세요');
  switchKid(b.dataset.kid);
});
function switchKid(id){
  kids.cur = id; saveKids(false);
  sessionStorage.setItem(SP + 'booklog.view', (document.querySelector('.view.active')||{}).id || '');
  location.reload();
}
let kidDelArm = '';
function renderKidEdit(){
  const y = schoolYearOf(new Date());
  $('#kidEdit').innerHTML = kids.list.map(k => `<li data-kid="${esc(k.id)}">
    <input data-kf="name" value="${esc(k.name)}" maxlength="10" placeholder="이름">
    <select data-kf="grade" aria-label="${y}학년도 학년"><option value="">학년</option>${GRADES.map((g, i) => `<option value="${i}"${gradeOf(k, y) === g ? ' selected' : ''}>${g}</option>`).join('')}</select>
    ${k.id === kids.cur ? '<span class="kid-cur">지금 보는 아이</span>' : `<button data-act="pick">보기</button>`}
    ${kids.list.length > 1 ? '<button class="del" data-act="del" aria-label="삭제">✕</button>' : ''}</li>`).join('');
}
$('#kidEdit').addEventListener('change', e => {
  const li = e.target.closest('li'), k = kids.list.find(x => x.id === li.dataset.kid), f = e.target.dataset.kf; if (!k) return;
  if (f === 'name') k.name = e.target.value.trim();
  if (f === 'grade') { if (e.target.value === '') { delete k.gy; delete k.gi; } else { k.gy = schoolYearOf(new Date()); k.gi = +e.target.value; } }
  k.t = Date.now(); saveKids(); renderKidBars();
});
$('#kidEdit').addEventListener('click', e => {
  const btn = e.target.closest('button'); if (!btn) return;
  const id = btn.closest('li').dataset.kid, k = kids.list.find(x => x.id === id);
  if (btn.dataset.act === 'pick') { if (dirty) return toast('먼저 "입력"을 눌러 저장해 주세요'); switchKid(id); }
  if (btn.dataset.act === 'del') {
    if (id === kids.cur) return toast('지금 보고 있는 아이는 지울 수 없어요. 다른 아이를 먼저 골라 주세요');
    if (kidDelArm !== id) { kidDelArm = id; toast(`한 번 더 누르면 "${k.name || '이름 없음'}"의 기록이 모두 지워져요`); setTimeout(() => kidDelArm = '', 3000); return; }
    try { localStorage.removeItem(dataKey(id)); localStorage.removeItem(catKey(id)); } catch {}
    kids.list = kids.list.filter(x => x.id !== id); (kids.gone ||= []).push(id); kidDelArm = ''; saveKids(); renderKidEdit(); renderKidBars(); toast('지웠어요');
  }
});
$('#kidAdd').onclick = () => {
  const id = 'k' + Date.now().toString(36);
  kids.list.push({ id, name: '', theme: KID_THEMES[kids.list.length % KID_THEMES.length], t: Date.now() });
  try { localStorage.setItem(catKey(id), JSON.stringify(cats)); } catch {} // 기록 항목은 지금 아이 것을 복사해서 시작
  saveKids(); renderKidEdit(); renderKidBars();
  const inp = $$('#kidEdit input'); inp[inp.length - 1].focus();
};

/* ---------- 시작 ---------- */
load();
renderHome();
renderKidBars();
{ const v = sessionStorage.getItem(SP + 'booklog.view'); sessionStorage.removeItem(SP + 'booklog.view'); if (v && v !== 'v-home' && $('#' + v)) show(v.slice(2)); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(()=>{}); // 테스트 폴더에서는 test/sw.js
})();
