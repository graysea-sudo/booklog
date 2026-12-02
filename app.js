/* 오늘의책장 - 서버 없이 기기 안(localStorage)에만 저장하는 독서·공부 기록 앱 */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const fmtMin = m => { m = +m || 0; const h = Math.floor(m/60), r = m%60; return h ? (r ? `${h}시간 ${r}분` : `${h}시간`) : `${r}분`; };

/* ---------- 저장소 ---------- */
const KEY = 'booklog.v1';
let db = { books:{}, records:[] };
function load(){
  try { const raw = localStorage.getItem(KEY); if (raw) db = Object.assign({books:{},records:[]}, JSON.parse(raw)); }
  catch(e){ console.warn(e); }
}
function persist(){
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch(e){ toast('저장에 실패했습니다: ' + e.message); return false; }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});
const getKakaoKey = () => { try { return localStorage.getItem('booklog.kakao') || ''; } catch { return ''; } };

/* ---------- 공통 UI ---------- */
let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(()=>t.hidden = true, 2400); }
const TITLES = {cal:'오늘의책장', add:'기록하기', team:'함께', books:'책장', set:'설정'};
function show(v){
  $$('.view').forEach(e => e.classList.toggle('active', e.id === 'v-'+v));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('#title').textContent = v === 'add' && editingId ? '기록 수정' : TITLES[v];
  if (v === 'cal') renderCal();
  if (v === 'books') renderShelf();
  if (v === 'set') renderStat();
  if (window.Cloud) window.Cloud.onShow(v);
  window.scrollTo(0,0);
}
$$('.tabs button').forEach(b => b.onclick = () => show(b.dataset.v));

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
async function lookup(isbn){
  if (db.books[isbn]) return db.books[isbn];
  for (const f of [fromKakao, fromGoogle, fromOpenLib]) {
    try { const b = await f(isbn); if (b && b.title) return { isbn, ...b }; }
    catch(e){ console.warn(f.name, e); }
  }
  return null;
}

/* ---------- 기록 화면 ---------- */
let recType = 'book', curBook = null, editingId = null;
$$('.seg button').forEach(b => b.onclick = () => setType(b.dataset.type));
function setType(t){
  recType = t;
  $$('.seg button').forEach(b => b.classList.toggle('on', b.dataset.type === t));
  $('#bookPart').hidden = t !== 'book';
  $('#studyPart').hidden = t !== 'study';
  $('#pagePart').hidden = t !== 'book';
}
function setMsg(text, err){ const m = $('#lookupMsg'); m.textContent = text; m.classList.toggle('err', !!err); }

function renderBookCard(){
  const c = $('#bookCard');
  if (!curBook) { c.hidden = true; c.innerHTML = ''; return; }
  c.hidden = false;
  const img = curBook.cover ? `<img src="${esc(curBook.cover)}" alt="" referrerpolicy="no-referrer">` : `<div class="cover">표지 없음</div>`;
  if (curBook.manual) {
    c.innerHTML = `${img}<div style="flex:1">
      <div class="bm">${isRealIsbn(curBook.isbn) ? 'ISBN '+esc(curBook.isbn)+' · ' : ''}책 정보를 직접 입력해 주세요</div>
      <input id="mTitle" placeholder="제목" value="${esc(curBook.title||'')}">
      <input id="mAuthor" placeholder="저자" value="${esc(curBook.authors||'')}">
      <input id="mPub" placeholder="출판사" value="${esc(curBook.publisher||'')}"></div>`;
    $('#mTitle').oninput = e => curBook.title = e.target.value.trim();
    $('#mAuthor').oninput = e => curBook.authors = e.target.value.trim();
    $('#mPub').oninput = e => curBook.publisher = e.target.value.trim();
  } else {
    const read = db.records.filter(r => r.isbn === curBook.isbn);
    const tot = read.reduce((a,r)=>a+(+r.minutes||0),0);
    c.innerHTML = `${img}<div style="flex:1">
      <div class="bt">${esc(curBook.title)}</div>
      <div class="bm">${esc(curBook.authors)}</div>
      <div class="bm">${esc([curBook.publisher, curBook.pubDate].filter(Boolean).join(' · '))}</div>
      <div class="bm">${isRealIsbn(curBook.isbn) ? 'ISBN '+esc(curBook.isbn) : '직접 입력한 책'}${curBook.pages ? ' · '+esc(curBook.pages)+'쪽' : ''}</div>
      ${read.length ? `<div class="bm">지금까지 ${read.length}회, 총 ${fmtMin(tot)} 읽음</div>` : ''}</div>`;
    const last = read.sort((a,b)=>b.date.localeCompare(a.date))[0];
    if (last && last.p2 && !$('#fP1').value && !editingId) $('#fP1').value = last.p2;
  }
}
async function handleIsbn(raw){
  const isbn = normIsbn(raw);
  if (!validIsbn13(isbn)) { setMsg('올바른 ISBN이 아닙니다: ' + raw, true); return; }
  $('#isbnIn').value = isbn; $('#results').innerHTML = '';
  setMsg('책 정보를 찾는 중…');
  const b = await lookup(isbn);
  if (b) { curBook = b; setMsg(''); }
  else { curBook = { isbn, title:'', authors:'', publisher:'', cover:'', manual:true }; setMsg('온라인에서 책 정보를 찾지 못했습니다. 아래에 직접 입력해 주세요.', true); }
  renderBookCard();
}
const isRealIsbn = k => /^97[89]\d{10}$/.test(k||'');

/* ---------- 제목으로 찾기 / 직접 입력 ---------- */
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
let results = [];
function manualKey(){ return 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2,5); }
function pickBook(b){
  if (!b.isbn || !isRealIsbn(b.isbn)) b.isbn = b.isbn && db.books[b.isbn] ? b.isbn : manualKey();
  curBook = db.books[b.isbn] || b;
  $('#results').innerHTML = ''; setMsg(''); renderBookCard();
  $('#bookCard').scrollIntoView({behavior:'smooth', block:'center'});
}
function startManual(title){
  curBook = { isbn: manualKey(), title: title||'', authors:'', publisher:'', cover:'', manual:true };
  $('#results').innerHTML = ''; setMsg(''); renderBookCard();
  const t = $('#mTitle'); if (t) t.focus();
}
function renderResults(q){
  const box = $('#results');
  box.innerHTML = results.map((b,i) => `<li data-i="${i}">
    ${b.cover?`<img class="cover" src="${esc(b.cover)}" alt="" referrerpolicy="no-referrer">`:'<div class="cover">책</div>'}
    <div class="info"><div class="t">${b.saved?'<span class="tag book">내 책장</span>':''}${esc(b.title)}</div>
    <div class="s">${esc([b.authors, b.publisher, (b.pubDate||'').slice(0,4)].filter(Boolean).join(' · '))}</div></div></li>`).join('')
    + `<li class="manual" data-manual="1"><div class="info"><div class="t">찾는 책이 없나요? "${esc(q)}" 직접 입력하기</div></div></li>`;
  box.querySelectorAll('[data-i]').forEach(li => li.onclick = () => pickBook({...results[+li.dataset.i]}));
  box.querySelector('[data-manual]').onclick = () => startManual(q);
}
async function searchTitle(q){
  q = q.trim(); if (!q) { setMsg('ISBN이나 책 제목을 입력해 주세요', true); return; }
  curBook = null; renderBookCard(); setMsg('"'+q+'" 검색 중…');
  const ql = q.toLowerCase();
  const local = Object.values(db.books).filter(b => (b.title+' '+(b.authors||'')).toLowerCase().includes(ql)).map(b => ({...b, saved:true}));
  let online = [];
  for (const f of [titleFromKakao, titleFromGoogle]) {
    try { const r = await f(q); if (r && r.length) { online = r; break; } } catch(e){ console.warn(e); }
  }
  const seen = new Set(local.map(b=>b.isbn));
  results = [...local, ...online.filter(b => b.title && !(b.isbn && seen.has(b.isbn)))];
  setMsg(results.length ? '책을 골라 주세요' : '검색 결과가 없습니다. 아래에서 직접 입력할 수 있어요.', !results.length);
  renderResults(q);
}
function search(){
  const v = $('#isbnIn').value.trim();
  const digits = v.replace(/[-\s]/g,'');
  if (/^\d{9}[\dXx]$|^\d{13}$/.test(digits)) handleIsbn(v); else searchTitle(v);
}
$('#isbnGo').onclick = search;
$('#isbnIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search(); } };
$('#manualBtn').onclick = () => startManual($('#isbnIn').value.replace(/^[\d\s-]+$/,'').trim());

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

/* ---------- 시간 입력 ---------- */
function syncFromTimes(){
  const s = $('#fStart').value, e = $('#fEnd').value; if (!s || !e) return;
  let m = (+e.slice(0,2)*60 + +e.slice(3)) - (+s.slice(0,2)*60 + +s.slice(3)); if (m < 0) m += 1440;
  $('#fH').value = Math.floor(m/60); $('#fM').value = m%60;
}
$('#fStart').onchange = syncFromTimes; $('#fEnd').onchange = syncFromTimes;


/* ---------- 저장 ---------- */
function resetForm(){
  editingId = null; curBook = null; renderBookCard(); setMsg('');
  $('#recForm').reset(); $('#isbnIn').value = ''; $('#results').innerHTML = '';
  $('#fDate').value = ymd(new Date());
  $('#cancelEdit').hidden = true; $('#saveBtn').textContent = '저장';
}
$('#cancelEdit').onclick = () => { resetForm(); show('cal'); };
$('#recForm').onsubmit = e => {
  e.preventDefault();
  const minutes = (+$('#fH').value||0)*60 + (+$('#fM').value||0);
  if (!$('#fDate').value) return toast('날짜를 입력해 주세요');
  if (minutes <= 0) return toast('읽은/공부한 시간을 입력해 주세요');
  const rec = {
    id: editingId || (Date.now().toString(36) + Math.random().toString(36).slice(2,6)),
    type: recType, date: $('#fDate').value, minutes,
    start: $('#fStart').value, end: $('#fEnd').value,
    memo: $('#fMemo').value.trim(), created: Date.now()
  };
  if (recType === 'book') {
    if (!curBook) return toast('먼저 책을 스캔하거나 ISBN을 조회해 주세요');
    if (!curBook.title) return toast('책 제목을 입력해 주세요');
    const { manual, ...book } = curBook;
    db.books[book.isbn] = book;
    rec.isbn = book.isbn;
    rec.p1 = $('#fP1').value; rec.p2 = $('#fP2').value;
  } else {
    rec.subject = $('#fSubject').value.trim();
    if (!rec.subject) return toast('과목/내용을 입력해 주세요');
  }
  if (editingId) { const i = db.records.findIndex(r => r.id === editingId); if (i >= 0) { rec.created = db.records[i].created; db.records[i] = rec; } }
  else db.records.push(rec);
  if (!persist()) return;
  cloudPut(rec);
  toast(editingId ? '수정했습니다' : '저장했습니다');
  selDate = rec.date; const d = new Date(rec.date+'T00:00'); viewY = d.getFullYear(); viewM = d.getMonth();
  resetForm(); setType(rec.type); show('cal');
};
function editRec(id){
  const r = db.records.find(x => x.id === id); if (!r) return;
  resetForm(); editingId = id; setType(r.type);
  $('#fDate').value = r.date; $('#fStart').value = r.start||''; $('#fEnd').value = r.end||'';
  $('#fH').value = Math.floor(r.minutes/60); $('#fM').value = r.minutes%60; $('#fMemo').value = r.memo||'';
  if (r.type === 'book') { curBook = db.books[r.isbn] || {isbn:r.isbn,title:'',manual:true}; $('#fP1').value = r.p1||''; $('#fP2').value = r.p2||''; renderBookCard(); }
  else $('#fSubject').value = r.subject||'';
  $('#cancelEdit').hidden = false; $('#saveBtn').textContent = '수정 저장';
  show('add');
}
let delArm = null;
function delRec(id, btn){
  if (delArm !== id) { delArm = id; btn.textContent = '한 번 더 누르면 삭제'; setTimeout(()=>{ if (delArm === id) { delArm = null; btn.textContent = '삭제'; } }, 3000); return; }
  db.records = db.records.filter(r => r.id !== id); delArm = null; persist(); renderCal(); toast('삭제했습니다');
  if (window.Cloud) window.Cloud.remove(id);
}

/* ---------- 달력 ---------- */
const now = new Date();
let viewY = now.getFullYear(), viewM = now.getMonth(), selDate = ymd(now);
$('#prevM').onclick = () => { if (--viewM < 0) { viewM = 11; viewY--; } renderCal(); };
$('#nextM').onclick = () => { if (++viewM > 11) { viewM = 0; viewY++; } renderCal(); };
function byDate(){
  const m = {};
  for (const r of db.records) (m[r.date] ||= []).push(r);
  return m;
}
function renderCal(){
  const map = byDate();
  $('#calTitle').textContent = `${viewY}년 ${viewM+1}월`;
  const first = new Date(viewY, viewM, 1), startDow = first.getDay();
  const today = ymd(new Date());
  let html = '', bookMin = 0, studyMin = 0, days = 0;
  const cells = Math.ceil((startDow + new Date(viewY, viewM+1, 0).getDate())/7)*7;
  for (let i=0;i<cells;i++){
    const d = new Date(viewY, viewM, 1 - startDow + i), k = ymd(d), recs = map[k] || [];
    const inMonth = d.getMonth() === viewM;
    const b = recs.filter(r=>r.type==='book'), s = recs.filter(r=>r.type==='study');
    const tot = recs.reduce((a,r)=>a+r.minutes,0);
    if (inMonth) { bookMin += b.reduce((a,r)=>a+r.minutes,0); studyMin += s.reduce((a,r)=>a+r.minutes,0); if (recs.length) days++; }
    html += `<div class="day${inMonth?'':' out'}${k===today?' today':''}${k===selDate?' sel':''}" data-d="${k}">
      <span class="n">${d.getDate()}</span>
      <span class="dots">${b.length?'<i class="dot book"></i>':''}${s.length?'<i class="dot study"></i>':''}</span>
      ${tot?`<span class="m">${tot>=60?Math.floor(tot/60)+'h'+(tot%60?tot%60+'m':''):tot+'m'}</span>`:''}</div>`;
  }
  $('#calGrid').innerHTML = html;
  $$('#calGrid .day').forEach(el => el.onclick = () => {
    selDate = el.dataset.d;
    const d = new Date(selDate+'T00:00'); if (d.getMonth() !== viewM) { viewY = d.getFullYear(); viewM = d.getMonth(); }
    renderCal();
  });
  $('#calSum').textContent = days ? `이번 달 ${days}일 기록 · 독서 ${fmtMin(bookMin)} · 공부 ${fmtMin(studyMin)}` : '이번 달 기록이 아직 없습니다';
  renderDay(map[selDate] || []);
}
function recItem(r){
  const b = r.type === 'book' ? (db.books[r.isbn] || {title:'(알 수 없는 책)'}) : null;
  const pic = b ? (b.cover ? `<img class="cover" src="${esc(b.cover)}" alt="" referrerpolicy="no-referrer">` : `<div class="cover">책</div>`) : '';
  const title = b ? b.title : r.subject;
  const parts = [fmtMin(r.minutes)];
  if (r.start && r.end) parts.push(`${r.start}~${r.end}`);
  if (r.p1 || r.p2) parts.push(`${r.p1||'?'}~${r.p2||'?'}쪽`);
  return `<li>${pic}<div class="info">
    <div class="t"><span class="tag ${r.type}">${r.type==='book'?'독서':'공부'}</span>${esc(title)}</div>
    <div class="s">${esc(parts.join(' · '))}</div>
    ${r.memo?`<div class="memo">${esc(r.memo)}</div>`:''}
    <div class="acts"><button data-edit="${esc(r.id)}">수정</button><button class="danger" data-del="${esc(r.id)}">삭제</button></div>
  </div></li>`;
}
function renderDay(recs){
  const d = new Date(selDate+'T00:00');
  $('#dayTitle').textContent = `${d.getMonth()+1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
  const list = $('#dayList');
  list.innerHTML = recs.length ? recs.sort((a,b)=>(a.start||'').localeCompare(b.start||'')).map(recItem).join('')
    : `<li class="empty" style="display:block;border:0;background:none">이 날의 기록이 없습니다.<br><button class="primary" id="addThisDay" style="margin-top:10px">이 날짜로 기록하기</button></li>`;
  list.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editRec(b.dataset.edit));
  list.querySelectorAll('[data-del]').forEach(b => b.onclick = () => delRec(b.dataset.del, b));
  const add = $('#addThisDay'); if (add) add.onclick = () => { resetForm(); $('#fDate').value = selDate; show('add'); };
}

/* ---------- 책장 ---------- */
function renderShelf(){
  const q = $('#bookSearch').value.trim().toLowerCase();
  const stats = {};
  for (const r of db.records) if (r.type === 'book') { const s = stats[r.isbn] ||= {n:0,m:0,first:r.date,last:r.date}; s.n++; s.m += r.minutes; if (r.date < s.first) s.first = r.date; if (r.date > s.last) s.last = r.date; }
  const list = Object.values(db.books).filter(b => stats[b.isbn])
    .filter(b => !q || (b.title+' '+b.authors).toLowerCase().includes(q))
    .sort((a,b) => stats[b.isbn].last.localeCompare(stats[a.isbn].last));
  $('#shelf').innerHTML = list.length ? list.map(b => { const s = stats[b.isbn]; return `<li>
    ${b.cover?`<img class="cover" src="${esc(b.cover)}" alt="" referrerpolicy="no-referrer">`:'<div class="cover">책</div>'}
    <div class="info"><div class="t">${esc(b.title)}</div><div class="s">${esc(b.authors)}</div>
    <div class="s">${s.n}회 · 총 ${fmtMin(s.m)}</div><div class="s">${s.first}${s.first!==s.last?' ~ '+s.last:''}</div>
    <button style="margin-top:6px;min-height:34px;font-size:13px" data-isbn="${esc(b.isbn)}">이어서 기록</button></div></li>`; }).join('')
    : `<li class="empty" style="display:block;border:0;background:none">${q?'검색 결과가 없습니다.':'아직 기록한 책이 없습니다.'}</li>`;
  $$('#shelf [data-isbn]').forEach(btn => btn.onclick = () => { resetForm(); setType('book'); curBook = db.books[btn.dataset.isbn]; renderBookCard(); show('add'); });
}
$('#bookSearch').oninput = renderShelf;

/* ---------- 설정 / 백업 ---------- */
$('#kakaoKey').value = getKakaoKey();
$('#saveKey').onclick = () => { try { localStorage.setItem('booklog.kakao', $('#kakaoKey').value.trim()); toast('저장했습니다'); } catch(e){ toast(e.message); } };
$('#exportBtn').onclick = async () => {
  const json = JSON.stringify(db, null, 1);
  const name = `booklog-backup-${ymd(new Date())}.json`;
  const file = new File([json], name, {type:'application/json'});
  if (navigator.canShare && navigator.canShare({files:[file]})) {
    try { await navigator.share({files:[file], title:name}); return; } catch(e){ if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
};
$('#importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!j || !Array.isArray(j.records) || typeof j.books !== 'object') throw new Error('형식이 맞지 않습니다');
    const ids = new Set(db.records.map(r=>r.id)); let n = 0;
    for (const r of j.records) if (r && r.id && !ids.has(r.id)) { db.records.push(r); n++; }
    Object.assign(db.books, j.books);
    persist(); if (window.Cloud) window.Cloud.uploadAll(); $('#setMsg').textContent = `${n}건을 불러왔습니다 (중복 제외).`; renderStat();
  } catch(err){ $('#setMsg').textContent = '불러오기 실패: ' + err.message; }
};
function renderStat(){
  const tot = db.records.reduce((a,r)=>a+r.minutes,0);
  $('#stat').textContent = `기록 ${db.records.length}건 · 책 ${Object.keys(db.books).length}권 · 누적 ${fmtMin(tot)}`;
  $('#subjects').innerHTML = [...new Set(db.records.filter(r=>r.subject).map(r=>r.subject))].map(s=>`<option value="${esc(s)}">`).join('');
}

/* ---------- 공유(Firebase) 연동용 ---------- */
function cloudPut(rec){ if (window.Cloud) window.Cloud.put(rec); }
window.App = {
  get db(){ return db; }, persist, toast, esc, fmtMin, ymd, pad, show,
  refresh(){ const v = (document.querySelector('.view.active')||{}).id; renderStat(); if (v === 'v-cal') renderCal(); if (v === 'v-books') renderShelf(); }
};

/* ---------- 시작 ---------- */
load();
resetForm(); setType('book'); renderStat(); renderCal();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
