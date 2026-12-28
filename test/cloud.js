// 오늘의책장 - 함께 보기 (Firebase Auth + Firestore)
// FIREBASE_CONFIG 가 없으면 아무것도 하지 않고, 앱은 기기 저장 전용으로 동작합니다.
const A = window.App;
const $ = s => document.querySelector(s);
const { esc, fmtMin, ymd, pad, toast } = A;
const cfg = window.FIREBASE_CONFIG;

const state = { user:null, profile:null, group:null, members:{}, records:[], ready:false };
let fb = null, auth = null, fs = null, pendingName = '';
let unsubOwn = null, unsubMembers = null, unsubMonth = null;
const now = new Date();
let tY = now.getFullYear(), tM = now.getMonth(), tSel = ymd(now), tWho = '';

const ERR = {
  'auth/invalid-email':'이메일 형식이 올바르지 않습니다',
  'auth/missing-password':'비밀번호를 입력해 주세요',
  'auth/weak-password':'비밀번호는 6자 이상이어야 합니다',
  'auth/email-already-in-use':'이미 가입된 이메일입니다. 로그인해 주세요',
  'auth/invalid-credential':'이메일 또는 비밀번호가 맞지 않습니다',
  'auth/user-not-found':'가입되지 않은 이메일입니다',
  'auth/wrong-password':'비밀번호가 맞지 않습니다',
  'auth/too-many-requests':'시도가 너무 많습니다. 잠시 후 다시 해 주세요',
  'auth/network-request-failed':'네트워크에 연결할 수 없습니다',
  'permission-denied':'권한이 없습니다 (그룹 코드를 확인해 주세요)'
};
const errMsg = e => ERR[e && e.code] || (e && e.message) || String(e);

/* ---------- 기록 변환 ---------- */
function toRemote(rec){
  const db = A.db, out = {};
  for (const k of ['id','type','date','minutes','memo','created','isbn','p1','p2','subject','cat','catName','books'])
    if (rec[k] !== undefined && rec[k] !== null) out[k] = rec[k];
  out.minutes = Math.round(+out.minutes || 0);
  if (rec.type === 'book' && rec.isbn) {
    const b = db.books[rec.isbn] || {};
    out.book = { title:b.title||'', authors:b.authors||'', publisher:b.publisher||'', cover:b.cover||'', pubDate:b.pubDate||'' };
  }
  if (Array.isArray(rec.books)) out.books = rec.books.map(x => { const b = db.books[x.isbn] || {};
    return { isbn:x.isbn, p1:x.p1||'', p2:x.p2||'', done:!!x.done, score:+x.score||0, title:b.title||'', authors:b.authors||'', cover:b.cover||'' }; });
  out.uid = state.user.uid;
  out.name = state.profile && state.profile.name || '';
  out.kid = A.kidId || 'k0'; out.kidName = A.kidName || '';
  out.upd = +rec.updated || 0;
  out.updated = fb.serverTimestamp();
  return out;
}
const recRef = id => fb.doc(fs, 'groups', state.group.id, 'records', id);

/* ---------- 앱 → 클라우드 ---------- */
const Cloud = window.Cloud = {
  put(rec){
    if (!state.group) return;
    fb.setDoc(recRef(rec.id), toRemote(rec)).catch(e => toast('공유 저장 실패: ' + errMsg(e)));
  },
  remove(id){
    if (!state.group) return;
    fb.deleteDoc(recRef(id)).catch(e => toast('공유 삭제 실패: ' + errMsg(e)));
  },
  async uploadAll(){
    if (!state.group) return 0;
    const recs = A.db.records; let n = 0;
    for (let i = 0; i < recs.length; i += 400) {
      const batch = fb.writeBatch(fs);
      for (const r of recs.slice(i, i+400)) { batch.set(recRef(r.id), toRemote(r)); n++; }
      await batch.commit();
    }
    return n;
  },
  saveCats(list){
    if (!state.user) return;
    fb.setDoc(fb.doc(fs, 'users', state.user.uid), { cats: list }, { merge:true }).catch(e => console.warn('cats', e));
  },
  onShow(v){ if (v === 'team') renderTeam(); if (v === 'set') renderAcct(); }
};

/* ---------- 클라우드 → 앱 (다른 기기에서 쓴 내 기록 합치기) ---------- */
function watchOwn(){
  if (unsubOwn) unsubOwn();
  const q = fb.query(fb.collection(fs, 'groups', state.group.id, 'records'), fb.where('uid', '==', state.user.uid));
  unsubOwn = fb.onSnapshot(q, snap => {
    const db = A.db; let changed = false;
    const remote = new Map();
    snap.forEach(d => remote.set(d.id, d.data()));
    for (const [id, r] of [...remote]) if ((r.kid || 'k0') !== (A.kidId || 'k0')) remote.delete(id); // 다른 아이 기록은 건너뜀
    for (const [id, r] of remote) {
      const i = db.records.findIndex(x => x.id === id);
      const { uid, name, book, updated, kid, kidName, upd, ...rec } = r; rec.synced = true; if (upd) rec.updated = upd;
      if (book && rec.isbn && !db.books[rec.isbn]) db.books[rec.isbn] = { isbn:rec.isbn, ...book };
      if (Array.isArray(rec.books)) { for (const x of rec.books) if (x.isbn && !db.books[x.isbn]) db.books[x.isbn] = { isbn:x.isbn, title:x.title, authors:x.authors, cover:x.cover }; rec.books = rec.books.map(x => ({ isbn:x.isbn, p1:x.p1, p2:x.p2 })); }
      if (i < 0) { db.records.push(rec); changed = true; }
      else if (!db.records[i].synced || JSON.stringify({...db.records[i], synced:true}) !== JSON.stringify(rec)) {
        if (!snap.metadata.hasPendingWrites) { db.records[i] = rec; changed = true; }
      }
    }
    // 서버 기준으로 확인된 상태에서, 예전에 동기화됐는데 서버에 없으면 다른 기기에서 지운 것
    if (!snap.metadata.fromCache) {
      const before = db.records.length;
      db.records = db.records.filter(r => !r.synced || remote.has(r.id));
      if (db.records.length !== before) changed = true;
    }
    if (changed) { A.persist(); A.refresh(); }
  }, e => console.warn('own', e));
}

/* ---------- 그룹 구독 ---------- */
function watchGroup(){
  if (unsubMembers) unsubMembers();
  unsubMembers = fb.onSnapshot(fb.collection(fs, 'groups', state.group.id, 'members'), snap => {
    state.members = {}; snap.forEach(d => state.members[d.id] = d.data());
    renderTeam();
  }, e => console.warn('members', e));
  watchMonth();
}
function watchMonth(){
  if (unsubMonth) unsubMonth();
  if (!state.group) return;
  const from = `${tY}-${pad(tM+1)}-01`, to = `${tY}-${pad(tM+1)}-31`;
  state.records = []; state.ready = false; renderTeam();
  const q = fb.query(fb.collection(fs, 'groups', state.group.id, 'records'), fb.where('date', '>=', from), fb.where('date', '<=', to));
  unsubMonth = fb.onSnapshot(q, snap => {
    state.records = []; snap.forEach(d => state.records.push(d.data())); state.ready = true;
    renderTeam();
  }, e => { console.warn('month', e); $('#teamOff').textContent = '불러오기 실패: ' + errMsg(e); });
}
function stopAll(){ for (const u of [unsubOwn, unsubMembers, unsubMonth]) if (u) u(); unsubOwn = unsubMembers = unsubMonth = null; state.members = {}; state.records = []; }

async function enterGroup(gid){
  const g = await fb.getDoc(fb.doc(fs, 'groups', gid));
  if (!g.exists()) throw { message:'없는 그룹 코드입니다' };
  await fb.setDoc(fb.doc(fs, 'groups', gid, 'members', state.user.uid), { name: state.profile.name, joined: fb.serverTimestamp() });
  await fb.setDoc(fb.doc(fs, 'users', state.user.uid), { name: state.profile.name, group: gid }, { merge:true });
  state.profile.group = gid;
  state.group = { id: gid, ...g.data() };
  watchOwn(); watchGroup();
  const n = await Cloud.uploadAll();
  if (n) toast(`내 기록 ${n}건을 그룹에 올렸습니다`);
}
function newCode(){
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a = new Uint32Array(8); crypto.getRandomValues(a);
  return [...a].map(x => abc[x % abc.length]).join('');
}

/* ---------- 설정 › 계정 화면 ---------- */
function renderAcct(msg){
  const box = $('#acct'); if (!box) return;
  const m = msg ? `<div class="msg">${esc(msg)}</div>` : '<div class="msg" id="acctMsg"></div>';
  if (!cfg) { box.innerHTML = '<p class="hint">아직 공유 서버(Firebase)가 연결되지 않았습니다. 지금은 이 기기에만 저장됩니다.</p>'; return; }
  if (!fb) { box.innerHTML = '<p class="hint">불러오는 중…</p>'; return; }
  if (!state.user) {
    box.innerHTML = `<div class="acct-box">
      <p class="hint" style="margin-top:0">로그인하면 그룹 사람들과 기록을 함께 볼 수 있어요. 처음이면 닉네임까지 넣고 "가입하기"를 누르세요.</p>
      <label>이메일<input id="aEmail" type="email" autocomplete="username" inputmode="email"></label>
      <label>비밀번호 (6자 이상)<input id="aPw" type="password" autocomplete="current-password"></label>
      <label>닉네임 (가입할 때만)<input id="aName" maxlength="20" placeholder="그룹에 보일 이름"></label>
      <div class="btns"><button class="primary" id="aLogin">로그인</button><button id="aJoin">가입하기</button></div>
      <button class="ghost" id="aReset" style="width:100%;margin-top:6px">비밀번호를 잊었어요</button>${m}</div>`;
    const v = () => [$('#aEmail').value.trim(), $('#aPw').value];
    $('#aLogin').onclick = () => run(() => fb.signInWithEmailAndPassword(auth, ...v()));
    $('#aJoin').onclick = () => run(async () => {
      const name = $('#aName').value.trim(); if (!name) throw { message:'닉네임을 입력해 주세요' };
      pendingName = name;
      const c = await fb.createUserWithEmailAndPassword(auth, ...v());
      await fb.updateProfile(c.user, { displayName: name });
      await fb.setDoc(fb.doc(fs, 'users', c.user.uid), { name, group: '', cats: A.cats }, { merge:true });
      state.profile = { name, group:'' }; renderAcct(); renderTeam();
    });
    $('#aReset').onclick = () => run(async () => { await fb.sendPasswordResetEmail(auth, v()[0]); renderAcct('비밀번호 재설정 메일을 보냈습니다'); });
    return;
  }
  const name = state.profile && state.profile.name || '';
  if (!state.group) {
    box.innerHTML = `<div class="acct-box">
      <div><b>${esc(name)}</b>님 · ${esc(state.user.email)}</div>
      <label>그룹 코드로 들어가기<input id="gCode" autocapitalize="characters" placeholder="받은 8자리 코드"></label>
      <div class="btns"><button class="primary" id="gJoin">들어가기</button></div>
      <label>또는 새 그룹 만들기<input id="gName" maxlength="30" placeholder="그룹 이름 (예: 우리 독서모임)"></label>
      <div class="btns"><button id="gNew">새 그룹 만들기</button></div>
      <div class="btns"><button class="ghost" id="aOut">로그아웃</button></div>${m}</div>`;
    $('#gJoin').onclick = () => run(async () => { const c = $('#gCode').value.trim().toUpperCase().replace(/\s/g,''); if (c.length < 6) throw { message:'코드를 확인해 주세요' }; await enterGroup(c); renderAcct(); });
    $('#gNew').onclick = () => run(async () => {
      const gname = $('#gName').value.trim() || `${name}의 그룹`, code = newCode();
      await fb.setDoc(fb.doc(fs, 'groups', code), { name: gname, createdBy: state.user.uid, created: fb.serverTimestamp() });
      await enterGroup(code); renderAcct();
    });
    $('#aOut').onclick = () => fb.signOut(auth);
    return;
  }
  box.innerHTML = `<div class="acct-box">
    <div><b>${esc(name)}</b>님 · ${esc(state.user.email)}</div>
    <div class="hint">그룹: ${esc(state.group.name || '')}</div>
    <div class="hint" style="margin-bottom:2px">초대 코드 (함께할 사람에게 알려 주세요)</div>
    <div class="code">${esc(state.group.id)}</div>
    <div class="btns"><button id="gCopy">코드 복사</button><button id="gUp">내 기록 다시 올리기</button></div>
    <div class="btns"><button class="ghost" id="gLeave">그룹 나가기</button><button class="ghost" id="aOut">로그아웃</button></div>${m}</div>`;
  $('#gCopy').onclick = () => navigator.clipboard.writeText(state.group.id).then(() => toast('복사했습니다'), () => toast('복사하지 못했습니다'));
  $('#gUp').onclick = () => run(async () => { const n = await Cloud.uploadAll(); renderAcct(`${n}건을 올렸습니다`); });
  $('#gLeave').onclick = () => run(async () => {
    await fb.deleteDoc(fb.doc(fs, 'groups', state.group.id, 'members', state.user.uid));
    await fb.setDoc(fb.doc(fs, 'users', state.user.uid), { name, group: '' }, { merge:true });
    stopAll(); state.group = null; state.profile.group = ''; renderAcct('그룹에서 나왔습니다. 내 기록은 이 기기에 그대로 있어요.'); renderTeam();
  });
  $('#aOut').onclick = () => fb.signOut(auth);
}
async function run(fn){
  const btns = [...document.querySelectorAll('#acct button')]; btns.forEach(b => b.disabled = true);
  try { await fn(); }
  catch(e){ const el = $('#acctMsg'); if (el) { el.textContent = errMsg(e); el.classList.add('err'); } else toast(errMsg(e)); }
  finally { btns.forEach(b => b.disabled = false); }
}

/* ---------- 함께 탭 ---------- */
function renderTeam(){
  const off = $('#teamOff'), on = $('#teamOn');
  if (!state.group) {
    on.hidden = true; off.hidden = false;
    off.innerHTML = !cfg ? '아직 공유 기능이 켜지지 않았습니다.'
      : `그룹에 들어가면 다른 사람들의 기록을 함께 볼 수 있어요.<br><button class="primary" id="goSet" style="margin-top:12px">로그인 / 그룹 설정</button>`;
    const g = $('#goSet'); if (g) g.onclick = () => A.show('set');
    return;
  }
  off.hidden = true; on.hidden = false;
  $('#tTitle').textContent = `${tY}년 ${tM+1}월`;
  // 한 사람(계정)이 아이 여럿을 기록할 수 있어서, 순위·달력은 (계정, 아이) 단위
  const who = r => r.uid + '|' + (r.kid || 'k0');
  const parentOf = r => (state.members[r.uid] && state.members[r.uid].name) || r.name || '(알 수 없음)';
  const nameOf = r => r.kidName || parentOf(r);
  const mine = k => k.startsWith(state.user.uid + '|');
  const live = state.records.filter(r => r.minutes > 0);
  const people = [...new Map(live.map(r => [who(r), nameOf(r)])).entries()].sort((a,b) => a[1].localeCompare(b[1]));
  if (tWho && !people.some(([k]) => k === tWho)) people.push([tWho, '(이번 달 기록 없음)']);
  $('#tWho').innerHTML = `<option value="">모든 아이</option>` + people.map(([k,n]) => `<option value="${esc(k)}"${k===tWho?' selected':''}>${esc(n)}${mine(k)?' (우리 집)':''}</option>`).join('');
  const recs = live.filter(r => !tWho || who(r) === tWho);
  // 순위
  const tot = {};
  for (const r of live) { const t = tot[who(r)] ||= { m:0, days:new Set(), name:nameOf(r) }; t.m += r.minutes; t.days.add(r.date); }
  const rank = Object.entries(tot).sort((a,b) => b[1].m - a[1].m), max = rank.length ? rank[0][1].m : 1;
  $('#tRank').innerHTML = !state.ready ? '<li class="empty" style="display:block;border:0;background:none">불러오는 중…</li>'
    : rank.length ? rank.map(([u,t],i) => `<li><span class="no">${i+1}</span><span>${esc(t.name)}${mine(u)?' (우리 집)':''}</span><span class="v">${fmtMin(t.m)} · ${t.days.size}일</span><span class="bar"><i style="width:${Math.max(3, t.m/max*100)}%"></i></span></li>`).join('')
    : '<li class="empty" style="display:block;border:0;background:none">이번 달 기록이 아직 없습니다.</li>';
  // 달력
  const map = {}; for (const r of recs) (map[r.date] ||= []).push(r);
  const first = new Date(tY, tM, 1), sd = first.getDay(), cells = Math.ceil((sd + new Date(tY, tM+1, 0).getDate())/7)*7, today = ymd(new Date());
  let html = '';
  for (let i = 0; i < cells; i++) {
    const d = new Date(tY, tM, 1 - sd + i), k = ymd(d), rs = map[k] || [], inM = d.getMonth() === tM;
    const ppl = new Set(rs.map(who)).size, m = rs.reduce((a,r)=>a+r.minutes,0);
    html += `<div class="day${inM?'':' out'}${k===today?' today':''}${k===tSel?' sel':''}${d.getDay()===0?' sun':d.getDay()===6?' sat':''}" data-d="${k}"><span class="n">${d.getDate()}</span>
      ${inM && ppl ? (tWho ? `<span class="dots"><i style="background:var(--pink)"></i></span><span class="m">${A.shortMin(m)}</span>` : `<span class="cnt">${ppl}</span>`) : ''}</div>`;
  }
  $('#tGrid').innerHTML = html;
  document.querySelectorAll('#tGrid .day').forEach(el => el.onclick = () => { tSel = el.dataset.d; renderTeam(); });
  // 선택한 날
  const sel = new Date(tSel + 'T00:00');
  $('#tDayTitle').textContent = `${sel.getMonth()+1}월 ${sel.getDate()}일 (${'일월화수목금토'[sel.getDay()]})`;
  const day = (map[tSel] || []).slice().sort((a,b) => nameOf(a).localeCompare(nameOf(b)));
  $('#tDayList').innerHTML = day.length ? day.map(r => {
    const b = r.book || {}, color = (A.cats.find(x => x.id === r.cat) || {}).color || (r.type === 'book' ? '#f4a6b8' : '#a8d8c4');
    const label = r.catName || (r.type === 'book' ? '독서' : '공부');
    const list = Array.isArray(r.books) && r.books.length ? r.books : (r.book && b.title ? [{ ...b, p1:r.p1, p2:r.p2 }] : []);
    const pic = list[0] ? A.coverHtml(list[0]) : '';
    const parts = [fmtMin(r.minutes)]; if (list.length === 1 && (list[0].p1 || list[0].p2)) parts.push(`${list[0].p1||'?'}~${list[0].p2||'?'}쪽`); if (list.length > 1) parts.push(`${list.length}권`);
    return `<li>${pic}<div class="info"><div class="s"><span class="who">${esc(nameOf(r))}</span></div>
      <div class="t"><span class="tag" style="background:${esc(color)}">${esc(label)}</span>${esc(list.map(x => x.title).filter(Boolean).join(', '))}</div>
      <div class="s">${esc(parts.join(' · '))}</div>${r.memo?`<div class="memo">${esc(r.memo)}</div>`:''}</div></li>`;
  }).join('') : '<li class="empty" style="display:block;border:0;background:none">이 날의 기록이 없습니다.</li>';
}
$('#tWho').onchange = e => { tWho = e.target.value; renderTeam(); };
$('#tPrev').onclick = () => { if (--tM < 0) { tM = 11; tY--; } tSel = ymd(new Date(tY, tM, 1)); watchMonth(); };
$('#tNext').onclick = () => { if (++tM > 11) { tM = 0; tY++; } tSel = ymd(new Date(tY, tM, 1)); watchMonth(); };

/* ---------- 시작 ---------- */
async function boot(){
  renderAcct(); renderTeam();
  if (!cfg) return;
  try { fb = await import('./firebase.js'); }
  catch(e){ renderAcct(); $('#acct').innerHTML = '<p class="hint">공유 기능을 불러오지 못했습니다 (인터넷 연결 확인).</p>'; return; }
  const app = fb.initializeApp(cfg);
  auth = fb.getAuth(app);
  try { fs = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) }); }
  catch { fs = fb.initializeFirestore(app, {}); }
  if (window.FIREBASE_EMULATOR) { window.__cloud = { fb, auth, get fs(){ return fs; } }; fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings:true }); fb.connectFirestoreEmulator(fs, '127.0.0.1', 8080); }
  fb.onAuthStateChanged(auth, async user => {
    stopAll(); state.user = user; state.profile = null; state.group = null;
    if (user) {
      try {
        const p = await fb.getDoc(fb.doc(fs, 'users', user.uid));
        state.profile = p.exists() ? p.data() : { name: pendingName || user.displayName || user.email.split('@')[0], group:'' };
        // 항목(카테고리)은 사람마다 따로: 계정에 저장된 게 있으면 그걸 쓰고, 없으면 이 기기 것을 계정에 올림
        if (Array.isArray(state.profile.cats) && state.profile.cats.length) A.setCats(state.profile.cats);
        else Cloud.saveCats(A.cats);
        if (state.profile.group) {
          const g = await fb.getDoc(fb.doc(fs, 'groups', state.profile.group));
          if (g.exists()) { state.group = { id: g.id, ...g.data() }; watchOwn(); watchGroup(); }
        }
      } catch(e){ console.warn(e); toast('계정 정보를 불러오지 못했습니다: ' + errMsg(e)); }
    }
    renderAcct(); renderTeam();
  });
}
boot();
