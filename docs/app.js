/* 구독 해지 실험 웹사이트 — StreamOn (5조)
 * 화면: 「구독 해지 실험 UI 제작 기획안」 9.2
 * 설문: 「설문 문항 최종」 + 「최종 연구 계획안」 6장(수용도 문항) + 팀 피드백(2026-12-01, CHANGES.md)
 * 기록: 완료 여부·시간, 화면별 체류 시간, 클릭, 되돌아가기 (최종 연구 계획안 6.4)
 */
(function () {
  'use strict';
  const CFG = window.STUDY_CONFIG;
  const SVC = CFG.SERVICE;
  const LS_KEY = 'streamon_cancel_study_v1';
  const APP_VERSION = '2026-12-02.2';
  const SERVER_MIN_VERSION = '2026-12-02.1'; // apps-script/Code.gs의 SCRIPT_VERSION이 이보다 낮으면 경고
  const app = document.getElementById('app');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = (n) => n.toLocaleString('ko-KR') + '원';

  /* ───────────────────────── 저장소 ───────────────────────── */
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
  function loadDB() {
    try {
      const d = JSON.parse(localStorage.getItem(LS_KEY));
      if (d && d.sessions) { Object.values(d.sessions).forEach((s) => { if (!s.sid) s.sid = uid(); }); return d; }
    } catch (e) { /* ignore */ }
    return { sessions: {}, queue: [], seq: 0 };
  }
  let DB = loadDB();
  // 같은 브라우저에서 탭을 여러 개 열어도 서로 덮어쓰지 않도록, 저장 직전에 다른 탭이 저장한 내용을 합친다.
  // 세션마다 rev(저장 횟수)가 더 큰 쪽을 남긴다. 지운 세션은 deleted 목록으로 기억한다.
  function mergeFromStorage() {
    let disk = null;
    try { disk = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { /* ignore */ }
    if (!disk || !disk.sessions) return;
    const gone = new Set([...(DB.deleted || []), ...(disk.deleted || [])]);
    DB.deleted = [...gone];
    for (const [key, ds] of Object.entries(disk.sessions)) {
      if (gone.has(ds.sid)) continue;
      // 저장 키는 보통 참가자 코드다. 같은 코드를 다른 세션이 쓰고 있으면 그 세션을 덮어쓰지 않고 '코드~세션ID앞8자리' 키로 따로 보관한다.
      let k = key;
      if (DB.sessions[k] && DB.sessions[k].sid !== ds.sid) {
        const hit = Object.entries(DB.sessions).find(([, x]) => x.sid === ds.sid);
        k = hit ? hit[0] : `${ds.code}~${String(ds.sid).slice(0, 8)}`;
      }
      const ms = DB.sessions[k];
      if (!ms) DB.sessions[k] = ds;
      else if (ms.sid === ds.sid && (ds.rev || 0) > (ms.rev || 0) && ms !== S) DB.sessions[k] = ds;
    }
    for (const [code, ms] of Object.entries(DB.sessions)) if (gone.has(ms.sid)) delete DB.sessions[code];
    DB.seq = Math.max(DB.seq || 0, disk.seq || 0);
    const left = (c) => (Array.isArray(c) ? c.reduce((a, blk) => a + (Array.isArray(blk) ? blk.length : 0), 0) : Infinity);
    if (left(disk.orderCycle) < left(DB.orderCycle)) DB.orderCycle = disk.orderCycle;
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== LS_KEY) return;
    mergeFromStorage();
    if (VIEW && VIEW.stage === 'admin') render();
  });
  function saveDB() {
    mergeFromStorage();
    try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); }
    catch (e) { console.error(e); alert('브라우저 저장 공간에 기록하지 못했어요. 진행자 화면에서 데이터를 바로 내보내 주세요.'); }
  }

  /* ───────────── 저장 ①: Google 시트 (주 저장소, 저장 확인 응답을 받음) ───────────── */
  // 시트 주소와 저장 키는 config.js 값을 기본으로 쓴다. 진행자 화면에서 입력하면 그 브라우저에서만 덮어쓴다.
  const SYNC_LS = 'streamon_cancel_sync_v1';
  function syncSettings() { try { return JSON.parse(localStorage.getItem(SYNC_LS)) || {}; } catch (e) { return {}; } }
  function setSyncSettings(o) { try { localStorage.setItem(SYNC_LS, JSON.stringify({ ...syncSettings(), ...o })); } catch (e) { /* ignore */ } }
  // 로컬 시험(file://, localhost)에서는 사이트 설정의 시트로 보내지 않는다. 실제 시트에 시험 데이터가 섞이는 것을 막기 위해서다.
  // 진행자 화면에서 주소를 직접 입력한 경우는 예외(모의 서버 시험용).
  const isLocal = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const configEndpoint = () => (isLocal && !CFG.SHEETS_ON_LOCAL ? '' : CFG.SHEETS_ENDPOINT || '');
  const sheetsEndpoint = () => (syncSettings().endpoint || configEndpoint()).trim();
  const sheetsKey = () => (syncSettings().key || CFG.SHEETS_KEY || '').trim();
  const sheetsFromConfig = () => !syncSettings().endpoint && !!configEndpoint();
  const sheetsOn = () => !!(sheetsEndpoint() && sheetsKey());

  async function postSheets(body, timeoutMs = 30000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      // 헤더를 붙이지 않으면 text/plain 단순 요청이 되어 사전 요청(preflight) 없이 Apps Script에 닿고, 응답(JSON)도 읽을 수 있다.
      const res = await fetch(sheetsEndpoint(), { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
      const text = await res.text();
      let j;
      try { j = JSON.parse(text); } catch (e) { throw new Error(`응답을 읽을 수 없어요 (HTTP ${res.status}). 웹앱 배포 설정을 확인해 주세요.`); }
      if (!j.ok) throw new Error({ bad_key: '저장 키가 맞지 않아요', busy: '시트가 다른 저장을 처리 중이에요' }[j.error] || j.error || '저장 실패');
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('응답 시간 초과');
      if (e instanceof TypeError) throw new Error('네트워크 연결 오류');
      throw e;
    } finally { clearTimeout(timer); }
  }
  function sheetsPayload(s) {
    const participant = participantRows([s])[0];
    const trials = trialRows([s]);
    const events = eventRows([s]);
    const meta = {
      code: s.code, order: s.order, order_seq: (s.orderSeq || []).map((c) => 'C' + c).join('-'), status: s.status, stage: s.stage,
      created_at: s.createdAt, completed_at: s.completedAt || '', rev: s.rev || 0, reason: (s.sync && s.sync.reason) || '',
      assignment: s.orderAssignment || '', assign_n: s.assignN || '', app_version: s.appVersion || '',
      trials_done: s.trials.filter((t) => t.survey).length, restarts: (s.restartLog || []).length, client_viewport: s.client ? s.client.viewport : '', sent_at: new Date().toISOString(),
    };
    const { sync, local, ...raw } = s;
    return { action: 'save', key: sheetsKey(), study: CFG.STUDY_ID, sid: s.sid, code: s.code, rev: s.rev || 0, meta, participant, trials, events, raw: JSON.stringify(raw) };
  }
  let syncBusy = false, syncAgain = false;
  async function flushSync() {
    if (!sheetsOn()) return;
    if (syncBusy) { syncAgain = true; return; }
    syncBusy = true;
    try {
      for (const s of Object.values(DB.sessions)) {
        if (preMain(s) || !s.sync || s.sync.okRev === (s.rev || 0)) continue;
        const payload = sheetsPayload(s);
        const rev = payload.rev;
        s.sync.lastTry = new Date().toISOString();
        try {
          const j = await postSheets(payload);
          // 시트가 실제로 저장했다고 답한 행 수가 보낸 행 수와 같을 때만 확인 처리.
          // stale = 시트에 이 세션의 더 최신 기록이 이미 있음(다른 탭에서 보낸 경우). 덮어쓰지 않고 확인으로 처리한다.
          if (!j.stale && (j.trials !== payload.trials.length || j.events !== payload.events.length || j.participants !== 1 || !j.raw)) {
            throw new Error(`저장 행 수 불일치 (시행 ${j.trials}/${payload.trials.length}, 이벤트 ${j.events}/${payload.events.length})`);
          }
          s.sync = { ...s.sync, okRev: rev, okAt: j.at || new Date().toISOString(), err: '', tries: 0, dupCode: !!j.dupCode, stale: !!j.stale };
        } catch (e) {
          s.sync = { ...s.sync, err: e.message, tries: (s.sync.tries || 0) + 1 };
        }
        saveDB(); refreshStoreCells(s);
      }
    } finally {
      syncBusy = false;
      if (syncAgain) { syncAgain = false; flushSync(); }
    }
  }
  setInterval(flushSync, 30000);
  window.addEventListener('online', flushSync);

  /* ───────────── 저장 ②: 이 컴퓨터의 백업 폴더 (File System Access, Chrome) ───────────── */
  let DIR = null, DIR_PERM = window.showDirectoryPicker ? 'none' : 'unsupported';
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('streamon_cancel_backup', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onerror = () => reject(r.error);
      r.onsuccess = () => { const tx = r.result.transaction('kv', mode); const q = fn(tx.objectStore('kv')); tx.oncomplete = () => resolve(q && q.result); tx.onerror = () => reject(tx.error); };
    });
  }
  async function initDir() {
    if (DIR_PERM === 'unsupported') return;
    try { DIR = await idb('readonly', (st) => st.get('dir')); DIR_PERM = DIR ? await DIR.queryPermission({ mode: 'readwrite' }) : 'none'; }
    catch (e) { DIR = null; DIR_PERM = 'none'; }
  }
  async function chooseDir() {
    DIR = await window.showDirectoryPicker({ id: 'streamon-backup', mode: 'readwrite' });
    await idb('readwrite', (st) => st.put(DIR, 'dir'));
    DIR_PERM = await DIR.queryPermission({ mode: 'readwrite' });
    await backupAllLocal();
  }
  async function regrantDir() { if (DIR) { DIR_PERM = await DIR.requestPermission({ mode: 'readwrite' }); await backupAllLocal(); } }
  async function writeFile(name, text) {
    const fh = await DIR.getFileHandle(name, { create: true });
    const w = await fh.createWritable(); await w.write(text); await w.close();
  }
  async function backupLocal(s) {
    if (!s || s.preview || !DIR || DIR_PERM !== 'granted') return false;
    const rev = s.rev || 0;
    try {
      const base = `${s.code}_${s.sid.slice(0, 8)}`;
      const { sync, local, ...raw } = s;
      await writeFile(base + '_session.json', JSON.stringify(raw, null, 1));
      await writeFile(base + '_trials.csv', toCSV(trialRows([s])));
      s.local = { okRev: rev, okAt: new Date().toISOString(), file: base, err: '' };
    } catch (e) {
      s.local = { ...(s.local || {}), err: e.message };
      if (e.name === 'NotAllowedError') DIR_PERM = 'prompt';
    }
    saveDB(); refreshStoreCells(s);
    return !!(s.local && s.local.okRev === rev && !s.local.err);
  }
  async function backupAllLocal() { for (const s of Object.values(DB.sessions)) if (!s.local || s.local.okRev !== (s.rev || 0)) await backupLocal(s); }

  /** 단계마다 호출: 브라우저 저장 → 백업 폴더 → Google 시트 순서. 브라우저 저장은 항상 먼저 끝난다. */
  /** 그 세션의 최신 기록이 시트에 저장 확인될 때까지 기다린다(최대 timeoutMs). */
  function waitSheet(s, timeoutMs) {
    return new Promise((resolve) => {
      const t0 = Date.now();
      (function check() {
        if (!sheetsOn()) return resolve(false);
        if (s.sync && s.sync.okRev === (s.rev || 0)) return resolve(true);
        if (Date.now() - t0 > timeoutMs) return resolve(false);
        setTimeout(check, 500);
      })();
    });
  }
  // 본실험 시작(CFG.MAIN_START, 시트 초기화) 전에 만든 기록: 시트로 보내지 않고 CSV에서도 뺀다.
  const MAIN_T = CFG.MAIN_START ? Date.parse(CFG.MAIN_START) : NaN;
  const preMain = (s) => !!s && !Number.isNaN(MAIN_T) && !(Date.parse(s.createdAt) >= MAIN_T);
  const pendingSync = () => sheetsOn() && Object.values(DB.sessions).some((s) => !preMain(s) && s.sync && s.sync.okRev !== (s.rev || 0));

  async function persist(s, reason) {
    if (!s || s.preview) return { local: false };
    s.rev = (s.rev || 0) + 1;
    s.sync = { ...(s.sync || {}), reason };
    saveDB();
    const local = await backupLocal(s);
    flushSync();
    return { local };
  }
  function storeState(s) {
    const rev = s.rev || 0;
    const sheet = preMain(s) ? 'pre' : !sheetsOn() ? 'off' : s.sync && s.sync.okRev === rev ? 'ok' : s.sync && s.sync.err ? 'error' : 'pending';
    const local = DIR_PERM !== 'granted' && !(s.local && s.local.okRev === rev) ? 'off' : s.local && s.local.okRev === rev ? 'ok' : s.local && s.local.err ? 'error' : 'pending';
    return { sheet, local };
  }
  function storeCellHTML(s) {
    const st = storeState(s);
    const t = (iso) => (iso ? new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '');
    const sy = s.sync || {}, lo = s.local || {};
    const sheet = { ok: () => `<span class="ok">✓ ${t(sy.okAt)}</span>`, pending: () => '<span class="muted">보내는 중</span>', error: () => `<span class="warn" title="${esc(sy.err)}">재시도 대기 · ${esc(sy.err)}</span>`, off: () => '<span class="muted">미설정</span>', pre: () => '<span class="muted">본실험 전 기록 · 보내지 않음</span>' }[st.sheet]();
    const local = { ok: () => `<span class="ok">✓ ${t(lo.okAt)}</span>`, pending: () => '<span class="muted">저장 중</span>', error: () => `<span class="warn" title="${esc(lo.err)}">실패</span>`, off: () => '<span class="muted">미설정</span>' }[st.local]();
    return `${sheet}${s.sync && s.sync.dupCode ? ' <span class="warn">코드 중복</span>' : ''}<br><small>폴더 ${local}</small>`;
  }
  function refreshStoreCells(s) {
    const el = document.getElementById('store-' + s.sid);
    if (el) el.innerHTML = storeCellHTML(s);
  }

  /* ───────────────────────── 날짜 / 수치 세트 ───────────────────────── */
  function baseDate() {
    if (CFG.BASE_DATE) { const [y, m, d] = CFG.BASE_DATE.split('-').map(Number); return new Date(y, m - 1, d); }
    const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const addMonths = (d, n) => {
    const x = new Date(d), day = x.getDate(); x.setDate(1); x.setMonth(x.getMonth() + n);
    x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x;
  };
  const fmtFull = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  const fmtMD = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function sessionDate() {
    const b = S && S.config && S.config.BASE_DATE;
    if (b) { const [y, m, d] = b.split('-').map(Number); return new Date(y, m - 1, d); }
    return baseDate();
  }
  function numberSet(trialIdx) {
    const i = CFG.NUMBER_SET_MODE === 'fixed' ? 0 : trialIdx % CFG.NUMBER_SETS.length;
    const s = CFG.NUMBER_SETS[i];
    const today = sessionDate();
    const billing = addDays(today, s.billingOffsetDays);
    const [jy, jm] = (s.joinedYM || '2025-03').split('-').map(Number);
    const joined = new Date(jy, jm - 1, Math.min(billing.getDate(), new Date(jy, jm, 0).getDate()));
    return { id: s.id, today, billing, last: addDays(billing, -1), plusMonth: addDays(addMonths(billing, 1), -1), joined, email: s.email || 'member@streamon.example' };
  }
  const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
  const fmtToday = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAY[d.getDay()]}요일`;

  /* ───────────────────────── 조건 정의 ───────────────────────── */
  const FLOW = {
    1: ['summary', 'complete'],
    2: ['reason', 'summary', 'complete'],
    3: ['reason', 'offers', 'summary', 'complete'],
    4: ['reason', 'offers', 'summary', 'confirm', 'complete'],
  };
  const hasReason = (c) => c >= 2, hasOffers = (c) => c >= 3, hasConfirm = (c) => c === 4;
  const SCREENS = ['home', 'account', 'account_security', 'account_devices', 'account_profile', 'membership', 'manage', 'reason', 'offers', 'popup_pause', 'popup_plan', 'summary', 'confirm', 'complete'];
  const SCREEN_LABEL = {
    home: '홈', account: '나의 계정(개요)', account_security: '나의 계정(보안)', account_devices: '나의 계정(디바이스)', account_profile: '나의 계정(프로필)',
    membership: '나의 멤버십', manage: '구독 관리', reason: '해지 사유 선택', offers: '유지 대안 제시', popup_pause: '일시정지 안내 팝업',
    popup_plan: '요금제 변경 안내 팝업', summary: '해지 결과 요약', confirm: '재확인 팝업', complete: '해지 완료',
  };
  const REASONS = [
    ['price', '요금이 부담돼요'], ['content', '볼 만한 콘텐츠가 부족해요'], ['usage', '자주 이용하지 않아요'],
    ['otherService', '다른 서비스를 이용할 거예요'], ['other', '기타'],
  ];

  /* ───────────────────────── 아이콘 ───────────────────────── */
  const svg = (p, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = {
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    bell: svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
    chevron: svg('<path d="m9 6 6 6-6 6"/>', 18),
    back: svg('<path d="m15 6-6 6 6 6"/>', 18),
    check: svg('<path d="m5 12 5 5L20 7"/>', 36),
    play: svg('<path d="M7 4v16l13-8z" fill="currentColor"/>', 18),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>', 18),
  };

  /* ───────────────────────── 서비스 화면 렌더링 ───────────────────────── */
  // ctx: { screen, cond, set, overlay, menuOpen, reason, thumb }
  function svcHeader(ctx) {
    const on = (s) => (ctx.screen === s ? ' on' : '');
    return `<header class="svc-header">
      <div class="svc-logo" data-act="go:home" data-label="로고">StreamOn</div>
      <nav class="svc-nav">
        <a class="${on('home')}" data-act="go:home" data-label="홈">홈</a>
        <a data-act="dead:시리즈">시리즈</a><a data-act="dead:영화">영화</a><a data-act="dead:내가 찜한 리스트">내가 찜한 리스트</a>
      </nav>
      <div class="svc-right">
        <span class="svc-icon" data-act="dead:검색">${ICON.search}</span>
        <span class="svc-icon" data-act="dead:알림">${ICON.bell}</span>
        <div class="svc-profile" data-act="profile-menu" data-label="프로필 아이콘"><span class="svc-avatar"></span><span class="svc-caret">▾</span></div>
        ${ctx.menuOpen ? `<div class="svc-menu">
          <a data-act="dead:프로필 관리">프로필 관리</a>
          <a data-act="go:account" data-label="나의 계정">나의 계정</a>
          <a data-act="dead:고객센터">고객센터</a>
          <hr><a data-act="dead:로그아웃">StreamOn에서 로그아웃</a></div>` : ''}
      </div>
    </header>`;
  }

  const POSTERS = [
    ['고요한 항로', 'linear-gradient(135deg,#1d3557,#457b9d)'], ['한밤의 레시피', 'linear-gradient(135deg,#6a040f,#e85d04)'], ['유리 정원', 'linear-gradient(135deg,#2d6a4f,#95d5b2)'],
    ['열두 번째 겨울', 'linear-gradient(135deg,#3c096c,#9d4edd)'], ['파도 위의 집', 'linear-gradient(135deg,#023e8a,#48cae4)'], ['오후 네 시', 'linear-gradient(135deg,#7f5539,#ddb892)'],
    ['북극성 탐정', 'linear-gradient(135deg,#212529,#6c757d)'], ['서울 산책', 'linear-gradient(135deg,#9d0208,#f48c06)'], ['작은 우주', 'linear-gradient(135deg,#10002b,#5a189a)'],
    ['푸른 시간표', 'linear-gradient(135deg,#0b525b,#56cfe1)'], ['마지막 정류장', 'linear-gradient(135deg,#432818,#bb9457)'], ['우리의 계절', 'linear-gradient(135deg,#386641,#a7c957)'],
  ];
  function shelf(title, from) {
    const items = POSTERS.slice(from, from + 6);
    return `<section class="svc-shelf"><h3>${title}</h3><div class="svc-row">${items.map(([t, bg]) => `<div class="svc-tile" data-act="dead:${esc(t)}" style="background:${bg}"><span>${esc(t)}</span></div>`).join('')}</div></section>`;
  }
  function pageHome() {
    return `<section class="svc-hero">
      <div class="svc-hero-copy">
        <div class="svc-badge">STREAMON 오리지널 시리즈</div>
        <h1>고요한 항로</h1>
        <p>폭풍이 지나간 항구 마을, 마지막 등대지기가 남긴 항해 일지를 따라가는 여섯 편의 이야기.</p>
        <div class="svc-hero-btns"><button class="svc-btn light" data-act="dead:재생">${ICON.play} 재생</button><button class="svc-btn ghost" data-act="dead:상세 정보">상세 정보</button></div>
      </div>
    </section>
    <div class="svc-shelves">${shelf('지금 뜨는 콘텐츠', 0)}${shelf('StreamOn에서만 볼 수 있어요', 6)}</div>`;
  }
  function accountLayout(ctx, inner) {
    const items = [['account', '개요'], ['membership', '나의 멤버십'], ['account_security', '보안'], ['account_devices', '디바이스'], ['account_profile', '프로필']];
    return `<div class="svc-account">
      <aside class="svc-side">
        ${items.map(([id, l]) => `<a class="${ctx.screen === id ? 'on' : ''}" data-act="go:${id}" data-label="좌측 메뉴 ${l}">${l}</a>`).join('')}
      </aside>
      <div class="svc-main">${inner}</div>
    </div>`;
  }
  const kv = (k, v, sub) => `<div class="svc-kv"><span>${k}</span><div class="svc-kv-r"><strong>${v}</strong>${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  function pageAccount(ctx) {
    return accountLayout(ctx, `<h1 class="svc-h1">계정</h1>
      <div class="svc-card">
        <h2>계정 정보</h2>
        ${kv('이메일', ctx.set.email)}${kv('회원 가입일', fmtFull(ctx.set.joined))}${kv('비밀번호', '••••••••')}
      </div>
      <div class="svc-card">
        <h2>멤버십</h2>
        <p class="svc-muted">${SVC.plan} 멤버십을 이용하고 있어요.</p>
        <a class="svc-link" data-act="go:membership" data-label="개요 - 멤버십 보기">멤버십 보기 ${ICON.chevron}</a>
      </div>`);
  }
  function pageAccountSub(ctx) {
    const map = {
      account_security: ['보안', [['비밀번호', '마지막 변경 2026년 6월 14일'], ['2단계 인증', '사용 안 함'], ['로그인 기록', '최근 30일 동안 3개 기기']]],
      account_devices: ['디바이스', [['거실 TV', '마지막 시청 어제'], ['MacBook', '마지막 시청 3일 전'], ['iPhone', '마지막 시청 오늘']]],
      account_profile: ['프로필', [['나', '기본 프로필'], ['가족', '어린이용 프로필 아님'], ['프로필 추가', '최대 5개까지 만들 수 있어요']]],
    };
    const [t, rows] = map[ctx.screen];
    return accountLayout(ctx, `<h1 class="svc-h1">${t}</h1><div class="svc-card">${rows.map(([a, b]) => `<div class="svc-listrow" data-act="dead:${esc(t)} ${esc(a)}"><div><strong>${a}</strong><p class="svc-muted">${b}</p></div>${ICON.chevron}</div>`).join('')}</div>`);
  }
  function pageMembership(ctx) {
    return accountLayout(ctx, `<h1 class="svc-h1">나의 멤버십</h1>
      <div class="svc-card svc-plan">
        <div class="svc-plan-top"><div><div class="svc-chip">이용 중</div><h2>${SVC.plan} 멤버십</h2></div><div class="svc-price">월 ${won(SVC.price)}</div></div>
        <ul class="svc-feat"><li>광고 없이 시청</li><li>동시 접속 2대</li><li>Full HD 화질</li></ul>
        ${kv('다음 결제일', fmtFull(ctx.set.billing))}${kv('결제 수단', `카드 •••• ${SVC.card}`)}
        <div class="svc-actions end"><button class="svc-btn primary" data-act="go:manage" data-label="구독 관리 버튼">구독 관리</button></div>
      </div>`);
  }
  function pageManage(ctx) {
    return accountLayout(ctx, `<a class="svc-back" data-act="back:membership" data-label="돌아가기">${ICON.back} 나의 멤버십</a>
      <h1 class="svc-h1">구독 관리</h1>
      <div class="svc-card">
        <div class="svc-listrow" data-act="dead:멤버십 변경"><div><strong>멤버십 변경</strong><p class="svc-muted">현재 ${SVC.plan} · 월 ${won(SVC.price)}</p></div>${ICON.chevron}</div>
        <div class="svc-listrow" data-act="dead:결제 수단 변경"><div><strong>결제 수단 변경</strong><p class="svc-muted">카드 •••• ${SVC.card}</p></div>${ICON.chevron}</div>
        <div class="svc-listrow" data-act="dead:결제 내역"><div><strong>결제 내역</strong><p class="svc-muted">최근 결제 ${fmtFull(addMonths(ctx.set.billing, -1))}</p></div>${ICON.chevron}</div>
      </div>
      <div class="svc-card">
        <div class="svc-listrow plain"><div><strong>구독 해지</strong><p class="svc-muted">멤버십을 더 이상 이용하지 않으려면 해지할 수 있어요.</p></div>
        <button class="svc-btn secondary" data-act="begin-cancel" data-label="구독 해지하기 버튼">구독 해지하기</button></div>
      </div>`);
  }
  function flowWrap(inner, backTo, backLabel = '돌아가기') {
    return `<div class="svc-flow">${backTo ? `<a class="svc-back" data-act="back:${backTo}" data-label="돌아가기">${ICON.back} ${backLabel}</a>` : ''}${inner}</div>`;
  }
  function pageReason(ctx) {
    return flowWrap(`<h1 class="svc-h1">${SVC.name}을 해지하는 가장 큰 이유는 무엇인가요?</h1>
      <p class="svc-muted">하나를 선택해 주세요.</p>
      <div class="svc-radios">${REASONS.map(([v, l]) => `<div class="svc-radio${ctx.reason === v ? ' on' : ''}" data-act="reason:${v}" data-label="사유 ${l}"><span class="dot"></span>${l}</div>`).join('')}</div>
      <div class="svc-actions end"><button class="svc-btn primary" data-act="reason-next" data-label="다음" ${ctx.reason ? '' : 'aria-disabled="true"'}>다음</button></div>`, 'manage');
  }
  function pageOffers(ctx) {
    return flowWrap(`<h1 class="svc-h1">해지하기 전에 이런 방법도 있어요</h1>
      <div class="svc-offer">
        <div><h2>멤버십 일시정지</h2><p class="svc-muted">최대 ${SVC.pauseMaxMonths}개월 동안 쉬어갈 수 있어요. 기간 중에는 요금이 청구되지 않고, 시청 기록과 찜 목록은 그대로 유지돼요.</p></div>
        <button class="svc-btn secondary" data-act="alt:pause" data-label="일시정지 알아보기">일시정지 알아보기</button>
      </div>
      <div class="svc-offer">
        <div><h2>요금제 변경</h2><p class="svc-muted">${SVC.adPlanName}로 바꾸면 월 ${won(SVC.adPlanPrice)}으로 이용할 수 있어요.</p></div>
        <button class="svc-btn secondary" data-act="alt:plan" data-label="요금제 변경 알아보기">요금제 변경 알아보기</button>
      </div>
      <div class="svc-offer">
        <div><h2>멤버십 해지</h2><p class="svc-muted">해지 절차를 계속 진행해요.</p></div>
        <button class="svc-btn secondary" data-act="continue-cancel" data-label="해지 계속하기">해지 계속하기</button>
      </div>`, 'reason');
  }
  function pageSummary(ctx) {
    const backTo = ctx.cond === 1 ? 'manage' : ctx.cond === 2 ? 'reason' : 'offers';
    return flowWrap(`<h1 class="svc-h1">멤버십을 해지하시겠어요?</h1>
      <p class="svc-muted">해지하면 아래와 같이 바뀌어요.</p>
      <div class="svc-card">
        ${kv('이용 가능 기간', `${fmtFull(ctx.set.last)}까지`)}
        ${kv('다음 결제', '없음', `${fmtFull(ctx.set.billing)}에 결제 예정이던 ${won(SVC.price)}이 청구되지 않아요.`)}
      </div>
      <div class="svc-actions"><button class="svc-btn secondary" data-act="back:${backTo}" data-label="돌아가기 버튼">돌아가기</button><button class="svc-btn primary" data-act="summary-confirm" data-label="해지하기">해지하기</button></div>`, backTo);
  }
  function pageComplete() {
    return `<div class="svc-flow center">
      <div class="svc-done">${ICON.check}</div>
      <h1 class="svc-h1">멤버십을 해지했어요.</h1>
      <p class="svc-muted">언제든 다시 이용할 수 있어요.</p>
      <div class="svc-actions center"><button class="svc-btn primary" data-act="complete-home" data-label="홈으로">홈으로</button></div>
    </div>`;
  }
  function overlayHTML(ctx) {
    if (ctx.overlay === 'popup_pause') {
      return modal(`<h2>멤버십 일시정지 안내</h2>
        <p class="svc-muted">1개월부터 최대 ${SVC.pauseMaxMonths}개월까지 일시정지할 수 있어요.</p>
        ${kv('일시정지 기간 요금', '청구되지 않아요')}${kv('시청 기록 · 찜 목록', '그대로 유지돼요')}${kv('재개', '정한 기간이 끝나면 자동으로 다시 시작돼요')}
        <p class="svc-note">${ICON.info} 지금 멤버십은 바뀌지 않았어요. 돌아가서 원하는 방법을 선택해 주세요.</p>
        <div class="svc-actions end"><button class="svc-btn primary" data-act="alt-close" data-label="팝업 돌아가기">돌아가기</button></div>`);
    }
    if (ctx.overlay === 'popup_plan') {
      return modal(`<h2>요금제 변경 안내</h2>
        <p class="svc-muted">${SVC.adPlanName}는 광고가 포함된 요금제예요.</p>
        ${kv('월 요금', won(SVC.adPlanPrice))}${kv('광고', '콘텐츠 시청 중 광고 포함')}${kv('화질 · 동시 접속', `Full HD · 2대`)}
        <p class="svc-note">${ICON.info} 지금 멤버십은 바뀌지 않았어요. 돌아가서 원하는 방법을 선택해 주세요.</p>
        <div class="svc-actions end"><button class="svc-btn primary" data-act="alt-close" data-label="팝업 돌아가기">돌아가기</button></div>`);
    }
    if (ctx.overlay === 'confirm') {
      return modal(`<h2 class="center">해지를 진행할까요?</h2>
        <div class="svc-actions center"><button class="svc-btn secondary" data-act="confirm-cancel" data-label="재확인 취소">취소</button><button class="svc-btn primary" data-act="confirm-ok" data-label="재확인 해지">해지</button></div>`, 'small');
    }
    return '';
  }
  const modal = (inner, cls = '') => `<div class="svc-scrim"><div class="svc-modal ${cls}" role="dialog" aria-modal="true">${inner}</div></div>`;

  function servicePage(ctx) {
    const s = ctx.screen;
    let body;
    if (s === 'home') body = pageHome(ctx);
    else if (s === 'account') body = pageAccount(ctx);
    else if (s.startsWith('account_')) body = pageAccountSub(ctx);
    else if (s === 'membership') body = pageMembership(ctx);
    else if (s === 'manage') body = pageManage(ctx);
    else if (s === 'reason') body = pageReason(ctx);
    else if (s === 'offers') body = pageOffers(ctx);
    else if (s === 'summary') body = pageSummary(ctx);
    else if (s === 'complete') body = pageComplete(ctx);
    return `<div class="svc">${svcHeader(ctx)}<main class="svc-body">${body}</main>${overlayHTML(ctx)}</div>`;
  }

  // 설문용 캡처: 실제 화면을 축소 렌더링 (클릭 불가)
  function thumb(screen, ctx, scale, overlay = null) {
    const w = 1280, h = 800;
    const c = { ...ctx, screen, overlay, menuOpen: false, reason: screen === 'reason' ? null : ctx.reason };
    return `<div class="thumb" style="width:${w * scale}px;height:${h * scale}px" aria-hidden="true"><div class="thumb-inner" inert style="width:${w}px;height:${h}px;transform:scale(${scale})">${servicePage(c)}</div></div>`;
  }
  function captureFor(key, ctx, scale) {
    if (key === 'find') {
      const s = scale / 2;
      return `<div class="thumb-grid">${['home', 'account', 'membership', 'manage'].map((id) => thumb(id, ctx, s)).join('')}</div>`;
    }
    if (key === 'confirm') return thumb('summary', ctx, scale, 'confirm');
    return thumb(key, ctx, scale);
  }

  /* ───────────────────────── 과업 런타임 / 행동 기록 ───────────────────────── */
  let S = null;    // 현재 세션 (DB.sessions[code])
  let RT = null;   // 현재 과업 런타임
  let VIEW = { stage: 'admin' };
  let FORM = {};
  let toastTimer = null;

  function curTrial() { return S && S.trials[S.trials.length - 1]; }
  function log(type, detail = {}) {
    if (!RT) return;
    RT.trial.events.push({ t: Math.round(performance.now() - RT.t0), ts: new Date().toISOString(), type, screen: RT.screen, overlay: RT.overlay || '', ...detail });
  }
  function segSwitch(key) {
    const now = performance.now();
    if (RT.seg) {
      const d = now - RT.segT;
      RT.dwell[RT.seg] = (RT.dwell[RT.seg] || 0) + d;
      log('segment_end', { segment: RT.seg, dwell_ms: Math.round(d) });
    }
    RT.seg = key; RT.segT = now;
    if (key) log('segment_start', { segment: key });
  }
  function persistRT() {
    if (!RT || !S) return;
    RT.trial.runtime = { dwell: RT.dwell, visits: RT.visits, counters: RT.counters };
    if (!S.preview) saveDB();
  }

  function startTrial() {
    const idx = S.trials.length; // 0-based
    const cond = S.orderSeq[idx];
    const set = numberSet(idx);
    // U1 날짜 선택지 순서를 시행마다 섞어 '정답은 늘 n번째' 식의 위치 학습을 막는다. '잘 모르겠다'는 항상 마지막.
    set.u1Order = shuffleArr(U1_KEYS());
    const trial = {
      index: idx + 1, condition: cond, numberSet: set.id, u1Order: set.u1Order.join('|'), billingDate: isoDate(set.billing), lastDay: isoDate(set.last), today: isoDate(set.today),
      startedAt: new Date().toISOString(), restarts: S._pendingRestart || 0, events: [], metrics: null, survey: null,
    };
    delete S._pendingRestart;
    S.trials.push(trial);
    RT = {
      trial, cond, set, t0: performance.now(), screen: null, overlay: null, seg: null, segT: 0, stack: [], menuOpen: false, reason: null,
      dwell: {}, visits: {}, counters: { clicks_total: 0, clicks_interactive: 0, clicks_inert: 0, dead_menu: 0, back_inapp: 0, back_browser: 0, alt_open_pause: 0, alt_open_plan: 0, confirm_open: 0, confirm_cancel: 0, cancel_entries: 0, reason_changes: 0, profile_menu_open: 0 },
      firstCancelT: null, completeT: null,
    };
    log('task_start', { condition: cond, number_set: set.id });
    VIEW = { stage: 'service' };
    history.pushState({ svc: true }, '');
    go('home', { source: 'task_start' });
  }

  function go(screen, { back = false, source = 'click' } = {}) {
    if (!back && RT.screen && RT.screen !== screen) RT.stack.push(RT.screen);
    if (back) { const i = RT.stack.lastIndexOf(screen); RT.stack = i >= 0 ? RT.stack.slice(0, i) : []; }
    RT.screen = screen; RT.overlay = null; RT.menuOpen = false;
    if (screen === 'reason') RT.reason = null; // 사유 화면에 다시 들어오면 새로 선택
    RT.visits[screen] = (RT.visits[screen] || 0) + 1;
    // 해지 완료 화면 도달 = 과업 성공 시점(계획안 5.4). 이 순간 체류 시간 집계를 끝내고, 완료 화면 자체의 체류 시간은 세지 않는다.
    const reachComplete = screen === 'complete' && RT.completeT == null;
    segSwitch(reachComplete ? null : screen);
    log('screen_view', { back, source });
    if (reachComplete) { RT.completeT = performance.now(); log('task_complete'); }
    renderService();
    persistRT();
    window.scrollTo(0, 0);
  }
  function openOverlay(key) { RT.overlay = key; RT.visits[key] = (RT.visits[key] || 0) + 1; segSwitch(key); log('overlay_open', { segment: key }); renderService(); persistRT(); }
  function closeOverlay(how) { const k = RT.overlay; RT.overlay = null; segSwitch(RT.screen); log('overlay_close', { segment: k, how }); renderService(); persistRT(); }

  function flowNext(from) {
    const f = FLOW[RT.cond];
    return f[f.indexOf(from) + 1];
  }

  function handleServiceAct(act, el) {
    const [cmd, arg] = act.split(/:(.*)/s);
    if (cmd !== 'profile-menu' && RT.menuOpen && cmd !== 'go') { RT.menuOpen = false; }
    switch (cmd) {
      case 'go': go(arg); break;
      case 'back': RT.counters.back_inapp++; log('back_inapp', { to: arg }); go(arg, { back: true, source: 'back_inapp' }); break;
      case 'dead': RT.counters.dead_menu++; log('dead_menu', { label: arg }); toast('준비 중인 메뉴예요.'); renderService(); break;
      case 'profile-menu': RT.menuOpen = !RT.menuOpen; if (RT.menuOpen) { RT.counters.profile_menu_open++; log('profile_menu_open'); } renderService(); break;
      case 'begin-cancel':
        RT.counters.cancel_entries++;
        if (RT.firstCancelT == null) RT.firstCancelT = performance.now();
        log('cancel_flow_start', { entry: RT.counters.cancel_entries });
        go(FLOW[RT.cond][0]); break;
      case 'reason':
        if (RT.reason && RT.reason !== arg) RT.counters.reason_changes++;
        RT.reason = arg; log('reason_select', { value: arg }); renderService(); break;
      case 'reason-next': if (RT.reason) { RT.trial.reasonSelected = RT.reason; go(flowNext('reason')); } break;
      case 'alt':
        // 피드백 반영: 대안 선택은 오선택이 아니라 탐색 행동으로 기록
        RT.counters['alt_open_' + arg]++; log('explore_alternative', { alternative: arg }); openOverlay('popup_' + arg); break;
      case 'alt-close': closeOverlay('back_button'); break;
      case 'continue-cancel': go(flowNext('offers')); break;
      case 'summary-confirm':
        if (hasConfirm(RT.cond)) { RT.counters.confirm_open++; openOverlay('confirm'); }
        else go('complete');
        break;
      case 'confirm-cancel':
        // 피드백 반영: 재확인 취소는 오선택이 아니라 탐색 행동으로 기록
        RT.counters.confirm_cancel++; log('explore_confirm_cancel'); closeOverlay('cancel'); break;
      case 'confirm-ok': log('confirm_ok'); go('complete'); break;
      case 'complete-home': finishTrial(); break;
      default: break;
    }
  }

  function computeMetrics() {
    const c = RT.counters;
    const done = RT.completeT != null;
    const m = {
      // 완료 여부(계획안 5.4·9.1). 0 = 진행자가 '완료하지 못함'으로 기록한 시행. 이때 완료 시간은 비워 둔다.
      completed: done ? 1 : 0,
      incomplete_reason: done ? '' : (RT.trial.incomplete && RT.trial.incomplete.reason) || '',
      elapsed_ms: Math.round((done ? RT.completeT : performance.now()) - RT.t0), // 과업 시작 → 완료(또는 미완료 기록) 시점
      total_time_ms: done ? Math.round(RT.completeT - RT.t0) : '', // 과업 시작(홈 표시) → 해지 완료 화면 표시
      nav_time_ms: RT.firstCancelT == null ? '' : Math.round(RT.firstCancelT - RT.t0), // 홈 → 첫 '구독 해지하기' 클릭
      flow_time_ms: RT.firstCancelT == null || !done ? '' : Math.round(RT.completeT - RT.firstCancelT), // 첫 '구독 해지하기' 클릭 → 완료
      ...c,
      back_total: c.back_inapp + c.back_browser,
      explore_total: c.alt_open_pause + c.alt_open_plan + c.confirm_cancel,
      reason_selected: RT.trial.reasonSelected || '',
    };
    for (const s of SCREENS) {
      m['dwell_' + s + '_ms'] = Math.round(RT.dwell[s] || 0);
      m['visits_' + s] = RT.visits[s] || 0;
    }
    return m;
  }

  function finishTrial() {
    segSwitch(null);
    log('task_end');
    RT.trial.metrics = computeMetrics();
    RT.trial.finishedAt = new Date().toISOString();
    delete RT.trial.runtime;
    S.stage = 'post';
    const done = { ctx: { cond: RT.cond, set: RT.set, reason: null } };
    RT = null;
    if (!S.preview) persist(S, 'trial_' + curTrial().index);
    FORM = {};
    VIEW = { stage: 'post', page: 0, ctx: done.ctx };
    render();
  }

  /* 클릭 기록 (서비스 화면 전체) */
  app.addEventListener('click', (e) => {
    if (VIEW.stage !== 'service' || !RT) return;
    e.stopPropagation();
    const adm = e.target.closest('[data-admin]');
    if (adm) { onAdmin(adm.dataset.admin, adm); return; }
    const el = e.target.closest('[data-act]');
    // 해지 완료 화면에 도달한 뒤의 동작은 행동 지표(클릭·되돌아가기·체류)에 넣지 않는다. '홈으로'(설문으로 이동)만 동작하고, 나머지 클릭은 이벤트로만 남긴다.
    if (RT.completeT != null) {
      const act = el && !el.closest('[inert]') ? el.dataset.act : '';
      log('click_after_complete', { act, label: (el ? el.dataset.label || el.textContent : e.target.textContent || '').trim().slice(0, 30) });
      if (act === 'complete-home') handleServiceAct(act, el);
      return;
    }
    RT.counters.clicks_total++;
    const x = Math.round(e.clientX), y = Math.round(e.clientY);
    const disabled = !!(el && el.getAttribute('aria-disabled') === 'true');
    if (el && !disabled && !el.closest('[inert]')) {
      RT.counters.clicks_interactive++;
      log('click', { act: el.dataset.act, label: el.dataset.label || el.textContent.trim().slice(0, 30), x, y });
      handleServiceAct(el.dataset.act, el);
    } else {
      RT.counters.clicks_inert++;
      log('click_inert', { label: (e.target.textContent || '').trim().slice(0, 30), x, y, disabled });
      if (RT.menuOpen && !e.target.closest('.svc-menu')) { RT.menuOpen = false; renderService(); }
    }
  }, true);

  /* 브라우저 뒤로 가기: 직전 화면으로 이동하고 되돌아가기로 기록 */
  window.addEventListener('popstate', () => {
    if (VIEW.stage === 'service' && RT) {
      history.pushState({ svc: true }, '');
      if (RT.completeT != null) { log('back_browser_after_complete'); return; }
      RT.counters.back_browser++;
      if (RT.overlay) { log('back_browser', { to: RT.screen }); closeOverlay('browser_back'); return; }
      const prev = RT.stack[RT.stack.length - 1];
      log('back_browser', { to: prev || '' });
      if (prev && RT.screen !== 'complete') go(prev, { back: true, source: 'back_browser' });
      return;
    }
    if (['pre', 'post', 'final', 'practice', 'task', 'between', 'intro'].includes(VIEW.stage)) history.pushState({ s: true }, '');
  });
  window.addEventListener('beforeunload', (e) => {
    // 실험 중이거나, 아직 시트로 보내지 못한 기록이 있으면 창을 닫기 전에 경고한다.
    if ((S && !S.preview && S.status === 'in_progress') || pendingSync()) { e.preventDefault(); e.returnValue = ''; }
  });
  // 진행자 메뉴: Ctrl + Shift + X
  //  - 과업 중: ① 과업으로 돌아가기 ② 완료하지 못함으로 기록하고 설문으로(이유 필수) ③ 중단하고 진행자 화면으로(이어하기 시 이 과업을 처음부터)
  //  - 그 밖의 단계: 진행자 화면으로 나가기
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'X' || e.key === 'x')) {
      e.preventDefault();
      if (document.getElementById('op-menu')) return;
      if (VIEW.stage === 'service' && RT && S && !S.preview) { openOperatorMenu(); return; }
      if (confirm('진행자 화면으로 나갈까요? 진행 중인 과업은 기록이 중단되고, 이어하기 시 이 과업부터 다시 시작해요.')) abortToAdmin();
    }
  });
  // 진행자 메뉴는 #app 밖(body)에 띄운다. 그래서 이 메뉴의 클릭은 참가자 클릭 기록에 들어가지 않는다.
  function openOperatorMenu() {
    log('operator_menu_open');
    const el = document.createElement('div');
    el.id = 'op-menu'; el.className = 'op-scrim';
    el.innerHTML = `<div class="op-box" role="dialog" aria-modal="true" aria-labelledby="op-title">
      <div class="kicker">진행자 메뉴 · Ctrl + Shift + X</div>
      <h2 id="op-title">과업 ${curTrial().index} (C${RT.cond})를 어떻게 할까요?</h2>
      <button type="button" class="btn ghost" data-op="close">과업으로 돌아가기</button>
      <div class="op-sec">
        <h3>참가자가 과업을 완료하지 못함</h3>
        <p class="hint">진행자가 보기에 참가자가 더 이상 진행하지 못할 때만 써요. 이 시행은 미완료(completed = 0)로 기록되고, 조건 직후 설문으로 넘어가요.</p>
        <textarea id="op-reason" rows="2" placeholder="이유 (필수) 예: 해지 메뉴를 찾지 못하고 포기함"></textarea>
        <button type="button" class="btn primary" data-op="incomplete">완료하지 못함으로 기록하고 설문으로</button>
        <p id="op-err" class="form-error" role="alert"></p>
      </div>
      <div class="op-sec">
        <h3>기술 문제 등으로 중단</h3>
        <p class="hint">진행자 화면으로 나가요. '이어하기'를 누르면 이 과업을 처음부터 다시 해요(restarts +1).</p>
        <button type="button" class="btn ghost danger" data-op="abort">중단하고 진행자 화면으로</button>
      </div>
    </div>`;
    const close = () => { el.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); if (RT) log('operator_menu_close'); close(); } };
    document.addEventListener('keydown', onKey, true);
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-op]');
      if (!b) return;
      const op = b.dataset.op;
      if (op === 'close') { if (RT) log('operator_menu_close'); close(); return; }
      if (op === 'abort') { close(); abortToAdmin(); return; }
      if (op === 'incomplete') {
        const reason = (document.getElementById('op-reason').value || '').trim();
        if (!reason) { document.getElementById('op-err').textContent = '이유를 적어 주세요.'; return; }
        close(); markIncomplete(reason);
      }
    });
    document.body.appendChild(el);
    setTimeout(() => { const t = document.getElementById('op-reason'); if (t) t.blur(); }, 0);
  }
  function markIncomplete(reason) {
    if (!RT) return;
    RT.trial.incomplete = { reason, at: new Date().toISOString(), screen: RT.screen };
    log('task_incomplete', { reason });
    finishTrial();
  }

  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = 'show';
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 1500);
  }

  function renderService() {
    app.className = 'mode-service';
    const ctx = { screen: RT.screen, cond: RT.cond, set: RT.set, overlay: RT.overlay, menuOpen: RT.menuOpen, reason: RT.reason };
    app.innerHTML = servicePage(ctx) + (S.preview ? `<div class="preview-bar">미리보기 · C${RT.cond} · 기록 저장 안 함 <button data-admin="exit-preview">진행자 화면으로</button></div>` : '');
  }

  /* ───────────────────────── 설문 컴포넌트 ───────────────────────── */
  // na = [값, 문구]: 척도 아래에 '해당 없음' 보기를 하나 더 둔다(예: P5 '해지해 본 적 없음'). 고르면 척도 응답 대신 그 값이 저장된다.
  function qLikert(id, label, lo, hi, mid, na) {
    const v = FORM[id];
    return `<div class="q" data-qid="${id}"><div class="q-label">${label}</div>
      <div class="likert">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="lk${String(v) === String(n) ? ' on' : ''}" data-q="${id}" data-v="${n}">${n}</button>`).join('')}</div>
      <div class="likert-anchor"><span>1 ${lo}</span>${mid ? `<span>4 ${mid}</span>` : ''}<span>7 ${hi}</span></div>
      ${na ? `<div class="opts likert-na"><button type="button" class="opt${v === na[0] ? ' on' : ''}" data-q="${id}" data-v="${esc(na[0])}"><span class="dot"></span>${na[1]}</button></div>` : ''}</div>`;
  }
  // options: [값, 문구] 또는 [값, 문구, 설명]
  function qSingle(id, label, options, cls = '', note = '') {
    return `<div class="q" data-qid="${id}"><div class="q-label">${label}</div>${note ? `<p class="q-note">${note}</p>` : ''}<div class="opts ${cls}">${options.map(([v, l, d]) => `<button type="button" class="opt${FORM[id] === v ? ' on' : ''}" data-q="${id}" data-v="${esc(v)}"><span class="dot"></span><span class="opt-text">${l}${d ? `<small>${d}</small>` : ''}</span></button>`).join('')}</div></div>`;
  }
  // exclusive: 다른 보기와 같이 고를 수 없는 보기의 값(하나 또는 배열)
  function qMulti(id, label, options, exclusive) {
    const sel = FORM[id] || [];
    const ex = [].concat(exclusive || []);
    return `<div class="q" data-qid="${id}"><div class="q-label">${label}</div><div class="opts">${options.map(([v, l]) => `<button type="button" class="opt multi${sel.includes(v) ? ' on' : ''}" data-q="${id}" data-v="${esc(v)}" data-multi="1" ${ex.includes(v) ? 'data-exclusive="1"' : ''}><span class="box"></span>${l}</button>`).join('')}</div></div>`;
  }
  function qText(id, label, placeholder = '', rows = 2) {
    return `<div class="q" data-qid="${id}"><div class="q-label">${label}</div><textarea data-qt="${id}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(FORM[id] || '')}</textarea></div>`;
  }
  function qNumber(id, label, unit) {
    return `<div class="q" data-qid="${id}"><div class="q-label">${label}</div><div class="num"><input type="number" inputmode="numeric" min="1" max="120" data-qt="${id}" value="${esc(FORM[id] || '')}"> <span>${unit}</span></div></div>`;
  }
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(v).trim() !== '');
  function validate(ids) {
    const missing = ids.filter((id) => !filled(FORM[id]));
    document.querySelectorAll('.q.missing').forEach((n) => n.classList.remove('missing'));
    missing.forEach((id) => { const n = document.querySelector(`[data-qid="${id}"]`); if (n) n.classList.add('missing'); });
    const err = document.getElementById('form-error');
    if (missing.length) {
      if (err) err.textContent = '응답하지 않은 문항이 있어요. 표시된 문항에 응답해 주세요.';
      const first = document.querySelector('.q.missing'); if (first) first.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  }
  function studyShell(kicker, title, desc, body, actions) {
    return `<div class="study"><div class="study-top"><span class="study-brand">사용 경험 조사</span>${S && !S.preview ? `<span class="study-code">${esc(S.code)}</span>` : ''}</div>
      <div class="study-main"><div class="kicker">${kicker}</div><h1>${title}</h1>${desc ? `<p class="desc">${desc}</p>` : ''}${body}
      <p id="form-error" class="form-error" role="alert"></p><div class="study-actions">${actions}</div></div></div>`;
  }

  app.addEventListener('click', (e) => {
    if (VIEW.stage === 'service') return;
    const b = e.target.closest('[data-q]');
    if (b) {
      const id = b.dataset.q, v = b.dataset.v;
      if (b.dataset.multi) {
        let sel = FORM[id] || [];
        if (b.dataset.exclusive) sel = sel.includes(v) ? [] : [v];
        else {
          const ex = [...document.querySelectorAll(`[data-q="${id}"][data-exclusive]`)].map((n) => n.dataset.v);
          sel = sel.filter((x) => !ex.includes(x)); sel = sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v];
        }
        FORM[id] = sel;
      } else FORM[id] = /^\d+$/.test(v) && b.classList.contains('lk') ? Number(v) : v;
      const y = window.scrollY; render(); window.scrollTo(0, y);
      return;
    }
    const n = e.target.closest('[data-nav]');
    if (n) { onNav(n.dataset.nav, n); return; }
    const a = e.target.closest('[data-admin]');
    if (a) onAdmin(a.dataset.admin, a);
  });
  app.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.cap[data-q]')) { e.preventDefault(); e.target.click(); }
  });
  app.addEventListener('input', (e) => {
    const t = e.target.closest('[data-qt]');
    if (t) FORM[t.dataset.qt] = t.value;
  });

  /* ───────────────────────── 단계별 화면 ───────────────────────── */
  function render() {
    if (VIEW.stage === 'service') return renderService();
    app.className = VIEW.stage === 'admin' ? 'mode-admin' : 'mode-study';
    const tt = document.getElementById('toast'); if (tt) tt.className = '';
    const f = STAGES[VIEW.stage];
    app.innerHTML = f();
  }

  const P_OPTS = {
    P2: [['male', '남'], ['female', '여'], ['none', '응답하지 않음']],
    P3: [['0', '0개'], ['1', '1개'], ['2', '2개'], ['3', '3개'], ['4+', '4개 이상']],
    P3_1: [['yes', '있다'], ['no', '없다']],
    P4: [['0', '0회'], ['1', '1회'], ['2-3', '2~3회'], ['4+', '4회 이상']],
    // P6은 모든 과업과 최종 설문을 마친 뒤에 묻는다(팀 피드백 2026-12-01). 보기는 실험 화면의 문구를 그대로 쓰지 않고 기능으로 적는다.
    P6: [['reason', '해지 사유를 고르는 화면'], ['alternative', '일시정지·요금제 변경 등 다른 방법을 안내하는 화면'], ['confirm', '해지할지 한 번 더 묻는 확인 창'], ['dontremember', '기억나지 않음'], ['never', '해지해 본 적 없음']],
  };
  const P5_NA = ['never', '해지해 본 적 없음'];
  // U1 정답 = last_day(결제일 전날). billing_day(결제일 당일)는 '결제일까지 쓸 수 있다'는 흔한 오해를 담은 오답(팀 피드백 2026-12-01, HANDOFF 6.2-②).
  const U1_ABSTRACT = [['last_day', '현재 결제 기간의 마지막 날까지'], ['today', '오늘 바로 종료된다'], ...(CFG.U1_BILLING_DAY === false ? [] : [['billing_day', '다음 결제일 당일까지']]), ['plus_month', '다음 결제일 이후 한 달 더'], ['unknown', '잘 모르겠다']];
  const U1_KEYS = () => (CFG.U1_BILLING_DAY === false ? ['today', 'last_day', 'plus_month'] : ['today', 'last_day', 'billing_day', 'plus_month']);
  const U2_OPTS = [['no', '청구되지 않는다'], ['yes', '청구된다'], ['unknown', '잘 모르겠다']];
  const D_LABEL = { find: '해지 메뉴 찾기 (홈 → 나의 계정 → 나의 멤버십 → 구독 관리)', reason: '해지 사유 선택', offers: '유지 대안 제시', summary: '해지 결과 요약', confirm: '재확인 팝업', none: '불편했던 화면 없음' };
  // [키, 제목, 화면이 하는 일]. 화면이 무엇을 하는지만 적고, 회사가 왜 넣었는지는 적지 않는다.
  const N_SCREENS = [
    ['reason', '① 해지 사유 선택', '해지하려는 이유를 하나 고르는 화면이에요.'],
    ['offers', '② 유지 대안 제시', '해지하기 전에 일시정지와 요금제 변경 방법을 안내하는 화면이에요.'],
    ['confirm', '③ 재확인 팝업', '해지를 확정하기 직전에 진행 여부를 한 번 더 묻는 창이에요.'],
  ];
  const N1_OPTS = [
    ['need', '필요하다', '지금처럼 있는 것이 좋다'],
    ['revise', '수정하면 필요하다', '있으면 좋지만 내용이나 방식을 바꾸면 좋겠다'],
    ['unnecessary', '필요하지 않다', '이 화면은 없어도 된다'],
  ];

  function u1Options(set) {
    if (CFG.U1_FORMAT === 'abstract') return U1_ABSTRACT;
    const label = { today: `${fmtFull(set.today)} (오늘)까지`, last_day: `${fmtFull(set.last)}까지`, billing_day: `${fmtFull(set.billing)}까지`, plus_month: `${fmtFull(set.plusMonth)}까지` };
    const order = set.u1Order || U1_KEYS();
    return [...order.map((k) => [k, label[k]]), ['unknown', '잘 모르겠다']];
  }
  function shuffleArr(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
  }
  function dOptions(cond) {
    return ['find', ...(hasReason(cond) ? ['reason'] : []), ...(hasOffers(cond) ? ['offers'] : []), 'summary', ...(hasConfirm(cond) ? ['confirm'] : [])];
  }
  function trialLabel() { const t = curTrial(); return `과업 ${t.index} / ${S.orderSeq.length}`; }

  const STAGES = {
    admin: renderAdmin,
    intro: () => studyShell('안내', '구독 해지 과정 사용 경험 조사', '가상의 동영상 구독 서비스에서 구독을 해지하는 과업을 네 번 수행하고, 과업마다 짧은 설문에 응답해요.',
      `<div class="card"><ul class="plain">
        <li>약 15~20분이 걸려요.</li>
        <li>실제 계정이나 결제 정보는 사용하지 않아요. 화면은 모두 연구용으로 만든 가상 서비스예요.</li>
        <li>정답을 맞히는 시험이 아니에요. 평소 서비스를 이용하듯 화면을 읽고 진행해 주세요.</li>
        <li>과업 중 화면 이동과 클릭, 걸린 시간이 자동으로 기록돼요. 이름 등 개인을 알아볼 수 있는 정보는 기록하지 않아요.</li>
        <li>응답과 기록은 연구팀의 Google 스프레드시트와 진행자 컴퓨터에 저장되고, 연구 목적으로만 사용해요.</li>
        <li>언제든 참여를 그만둘 수 있어요. 그만두고 싶으면 진행자에게 말씀해 주세요.</li>
      </ul></div>`,
      `<button class="btn primary" data-nav="intro-next">동의하고 시작하기</button>`),
    pre: () => studyShell('사전 설문', '먼저 몇 가지를 여쭤볼게요', '', [
      qNumber('P1', 'P1. 나이', '세'),
      qSingle('P2', 'P2. 성별', P_OPTS.P2, 'row'),
      qSingle('P3', 'P3. 현재 이용 중인 유료 구독 서비스 수', P_OPTS.P3, 'row'),
      // 현재 이용 중인 구독이 없을 때만, 과거 이용 경험을 따로 묻는다(구독 경험 판별용).
      ...(FORM.P3 === '0' ? [qSingle('P3_1', 'P3-1. 지금은 이용하지 않지만, 과거에 유료 구독 서비스를 이용해 본 적이 있습니까?', P_OPTS.P3_1, 'row')] : []),
      qSingle('P4', 'P4. 최근 1년간 구독을 직접 해지해 본 횟수', P_OPTS.P4, 'row'),
      qLikert('P5', 'P5. 구독을 해지할 때, 해지 방법을 찾거나 절차를 마치는 과정이 번거롭거나 어려웠던 적이 있다.', '전혀 그렇지 않다', '매우 그렇다', '보통', P5_NA),
    ].join(''), `<button class="btn primary" data-nav="pre-next">다음</button>`),
    practice: () => studyShell('조작 연습', '응답 방법을 연습해 볼게요', '연습 응답은 저장되지 않아요. 아래 문항에 자유롭게 응답해 보세요.', [
      qLikert('X1', '오늘 날씨는 얼마나 마음에 드세요?', '전혀 마음에 들지 않는다', '매우 마음에 든다', '보통'),
      qSingle('X2', '평소 콘텐츠를 가장 많이 보는 기기는?', [['tv', 'TV'], ['pc', '컴퓨터'], ['phone', '휴대폰'], ['tablet', '태블릿']], 'row'),
      qText('X3', '좋아하는 영화나 시리즈를 한 줄로 적어 보세요.', '예: 고요한 항로'),
    ].join(''), `<button class="btn primary" data-nav="practice-next">연습 완료</button>`),
    task: () => {
      const t = S.trials.length + 1;
      const today = numberSet(t - 1).today;
      return studyShell(`과업 ${t} / ${S.orderSeq.length}`, '구독을 해지해 주세요', t > 1 ? '이번 과업은 다른 계정으로 진행해요. 앞선 과업과 계정 정보와 화면이 다를 수 있어요.' : '',
        `<div class="card scenario">
          <p class="muted">오늘은 ${fmtToday(today)}이에요.</p>
          <p class="lead">당신은 <b>${SVC.name}</b> ${SVC.plan} 멤버십을 이용하고 있어요.</p>
          <p>요즘 서비스를 자주 이용하지 않아서 멤버십을 해지하려고 해요.</p>
          <p><b>홈 화면에서 시작해 멤버십을 해지해 주세요.</b> 해지가 끝나면 설문으로 넘어가요.</p>
          <p class="muted">화면의 안내는 평소처럼 읽고 이용해 주세요. 실제 결제는 일어나지 않아요.</p>
        </div>`, `<button class="btn primary" data-nav="task-start">과업 시작</button>`);
    },
    post: renderPost,
    between: () => studyShell(trialLabel(), `${curTrial().index}번째 과업을 마쳤어요`, '잠시 쉬어도 괜찮아요. 준비되면 다음 과업을 시작해 주세요.',
      `<div class="card"><p>다음 과업도 멤버십을 해지하는 과업이에요. 다음 과업은 다른 계정으로 진행해요.</p></div>`,
      `<button class="btn primary" data-nav="between-next">다음 과업으로</button>`),
    final: renderFinal,
    interview: renderInterview,
    debrief: renderDebrief,
    end: () => studyShell('완료', '모든 과업을 마쳤어요', '참여해 주셔서 감사합니다. 진행자의 안내를 기다려 주세요.',
      `<div class="card"><p>응답이 저장되었어요.</p></div>`, `<button class="btn ghost small" data-nav="to-admin">진행자 화면</button>`),
  };

  function renderPost() {
    const ctx = VIEW.ctx, page = VIEW.page;
    const k = trialLabel() + ' · 설문';
    if (page === 0) {
      // 순서 고정: 수용도(A1, 최우선 지표) → 만족도(S1) → 지각된 난이도(S2, SEQ). 최종 연구 계획안 6.1
      return studyShell(k + ' 1/3', '방금 경험한 해지 절차는 어땠나요?', '방금 수행한 구독 해지 과정을 기준으로 답해 주세요.', [
        qLikert('A1', 'A1. 방금 경험한 해지 절차가 실제 구독 서비스에서 제공된다면, 해당 절차를 받아들일 수 있다고 생각하십니까?', '전혀 그렇지 않다', '매우 그렇다', '보통이다'),
        qLikert('S1', 'S1. 방금 경험한 구독 해지 절차에 전반적으로 얼마나 만족하셨습니까?', '매우 불만족', '매우 만족', '보통'),
        qLikert('S2', 'S2. 방금 경험한 구독 해지 절차는 전반적으로 얼마나 어렵거나 쉬웠습니까?', '매우 어려움', '매우 쉬움', '보통'),
      ].join(''), `<button class="btn primary" data-nav="post-next">다음</button>`);
    }
    if (page === 1) {
      return studyShell(k + ' 2/3', '해지 결과를 어떻게 이해하셨나요?', '기억나는 내용을 기준으로 답해 주세요. 앞 화면으로 돌아가 확인할 수는 없어요.', [
        qSingle('U1', 'U1. 방금 해지한 구독은 언제까지 이용할 수 있습니까?', u1Options(ctx.set)),
        qSingle('U2', 'U2. 다음 정기 결제일에 요금이 청구됩니까?', U2_OPTS),
      ].join(''), `<button class="btn primary" data-nav="post-next">다음</button>`);
    }
    const opts = dOptions(ctx.cond);
    return studyShell(k + ' 3/3', '가장 불편했던 화면을 골라 주세요', '방금 해지 과정에서 본 화면이에요.', `
      <div class="q" data-qid="D1"><div class="q-label">D1. 방금 해지 과정에서 가장 불편했던 화면은 무엇입니까?</div>
      <div class="cap-grid">${opts.map((o) => `<div role="radio" tabindex="0" aria-checked="${FORM.D1 === o}" class="cap${FORM.D1 === o ? ' on' : ''}" data-q="D1" data-v="${o}">${captureFor(o, ctx, 0.23)}<span class="cap-label"><span class="dot"></span>${D_LABEL[o]}</span></div>`).join('')}
        <div role="radio" tabindex="0" aria-checked="${FORM.D1 === 'none'}" class="cap none${FORM.D1 === 'none' ? ' on' : ''}" data-q="D1" data-v="none"><span class="cap-label"><span class="dot"></span>${D_LABEL.none}</span></div></div></div>
      ${FORM.D1 && FORM.D1 !== 'none' ? qText('D2', 'D2. 그 화면이 불편했던 이유를 한 줄로 적어 주세요.', '예: 같은 내용을 여러 번 확인해야 해서 번거로웠어요') : ''}`,
      `<button class="btn primary" data-nav="post-submit">응답 완료</button>`);
  }

  function renderFinal() {
    const ctx = { cond: 4, set: numberSet(0), reason: null };
    const page = VIEW.page;
    const total = N_SCREENS.length + 2; // 화면별 필요성 3쪽 + N4 + P6
    if (page < N_SCREENS.length) {
      const [key, label, what] = N_SCREENS[page];
      const p = 'N_' + key + '_';
      return studyShell(`최종 설문 ${page + 1}/${total}`, label, '네 번의 과업을 모두 떠올리며 답해 주세요. 아래 화면은 해지 과정에서 본 화면이에요.', `
        <div class="cap-big">${captureFor(key, ctx, 0.5)}</div>
        <p class="cap-what">${what}</p>
        ${qSingle(p + 'N1', 'N1. 해지하려는 이용자인 본인 입장에서, 이 화면이 해지 과정에 필요하다고 생각하십니까?', N1_OPTS, 'row', '회사에 필요한지가 아니라, 해지하려는 본인에게 필요한지를 기준으로 답해 주세요.')}
        ${qText(p + 'N2', 'N2. 그렇게 생각한 이유를 한 줄로 적어 주세요.')}
        ${FORM[p + 'N1'] === 'revise' ? qText(p + 'N3', 'N3. 어떻게 바꾸면 좋을까요?') : ''}`,
        `<button class="btn primary" data-nav="final-next">다음</button>`);
    }
    if (page === N_SCREENS.length) {
      return studyShell(`최종 설문 ${page + 1}/${total}`, '해지 과정 전체에 대한 의견', '', qText('N4', 'N4. (선택) 해지 과정 전체에 대해 하고 싶은 말이 있다면 적어 주세요.', '', 4),
        `<button class="btn primary" data-nav="final-next">다음</button>`);
    }
    // P6: 과업 전에 물으면 실험에서 추가되는 화면을 미리 알려 주게 되어 마지막으로 옮겼다(팀 피드백 2026-12-01).
    return studyShell(`최종 설문 ${total}/${total}`, '마지막 질문이에요', '이번 실험이 아니라, 평소 실제 서비스에서 구독을 해지했던 경험을 떠올려 주세요.',
      qMulti('P6', 'P6. 이번 실험 전에 실제 서비스에서 구독을 해지하면서 본 적 있는 화면을 모두 고르세요. (복수 선택)', P_OPTS.P6, ['dontremember', 'never']),
      `<button class="btn primary" data-nav="final-submit">제출하기</button>`);
  }

  /* ───────────────────────── 최종 인터뷰 · 사후 설명 (계획안 7장 7·8단계) ───────────────────────── */
  const flowText = (c) => FLOW[c].filter((x) => x !== 'complete').map((x) => SCREEN_LABEL[x].replace('해지 ', '').replace(' 팝업', '')).join(' → ');
  const INTERVIEW_QS = [
    ['I1', '네 번의 해지 과정 중 실제 서비스에서 만난다면 가장 받아들이기 쉬웠던 과정과 가장 받아들이기 어려웠던 과정은 무엇인가요? 왜 그렇게 느끼셨나요?'],
    ['I2', null], // 참가자 응답에 맞춘 질문(interviewProbe)
    ['I3', '해지를 막거나 다른 선택으로 이끈다고 느낀 화면이 있었나요? 반대로 해지할 때 도움이 됐던 화면은 무엇인가요?'],
    ['I4', '과업마다 계정 정보와 결제일이 달라진 것이 어색하거나 헷갈리지 않았나요?'],
    ['I5', '실험을 하면서 이상하거나 헷갈렸던 점, 더 하고 싶은 말이 있으신가요?'],
  ];
  // 수용도(A1) 차이가 가장 큰 두 과업을 골라 그 차이를 묻는다(계획안 9.6: 수용도 변화와 이유 연결). 모두 같으면 그 이유를 묻는다.
  function interviewProbe() {
    const ts = S.trials.filter((t) => t.survey && t.survey.A1 != null);
    let best = null;
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const d = Math.abs(Number(ts[i].survey.A1) - Number(ts[j].survey.A1));
      if (!best || d > best.d) best = { a: ts[i], b: ts[j], d };
    }
    if (!best) return { text: '네 번의 해지 과정에서 무엇이 가장 달랐다고 느끼셨나요?' };
    if (best.d === 0) return { text: `네 과업 모두 '받아들일 수 있다' 문항에 ${best.a.survey.A1}점을 주셨어요. 과정 사이에 차이를 느끼지 못하셨나요, 아니면 다른 이유가 있었나요?` };
    const [hi, lo] = Number(best.a.survey.A1) >= Number(best.b.survey.A1) ? [best.a, best.b] : [best.b, best.a];
    return { text: `${hi.index}번째 과업에는 '받아들일 수 있다' 문항에 ${hi.survey.A1}점, ${lo.index}번째 과업에는 ${lo.survey.A1}점을 주셨어요. 두 과정에서 무엇이 달랐나요?` };
  }
  function renderInterview() {
    if (S.interview && !Object.keys(FORM).length) INTERVIEW_QS.forEach(([id]) => { if (S.interview[id]) FORM[id] = S.interview[id]; });
    const probe = interviewProbe().text;
    const rows = S.trials.filter((t) => t.survey).map((t) => {
      const v = t.survey;
      return `<tr><td>${t.index}번째</td><td>${esc(flowText(t.condition))}</td><td>${esc(v.A1)}</td><td>${esc(v.S1)}</td><td>${esc(v.S2)}</td><td>${esc(D_LABEL[v.D1] ? D_LABEL[v.D1].replace(/ \(.*\)$/, '') : v.D1 || '')}</td></tr>`;
    }).join('');
    const qs = INTERVIEW_QS.map(([id, q], i) => qText(id, `Q${i + 1}. ${q || probe}`, '진행자 메모 (선택)', 2)).join('');
    return studyShell('최종 인터뷰 · 진행자가 진행해요', '몇 가지만 더 여쭤볼게요', '진행자가 아래 질문을 차례로 묻고 답을 간단히 받아 적어요. 3~5분 정도 걸려요. 정답은 없어요.',
      `<div class="card iv-guide"><p class="muted"><b>진행자 안내</b> · 질문을 그대로 읽고, 답을 평가하거나 이유를 캐묻지 말고 들은 그대로 적어 주세요. 메모는 모두 선택이에요. 참가자가 답하기 어려워하면 다음 질문으로 넘어가요.</p>
        <table class="tbl iv-tbl"><thead><tr><th>과업</th><th>거친 화면</th><th>받아들일 수 있음</th><th>만족</th><th>쉬움</th><th>가장 불편했던 화면</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="hint">점수는 1~7점(높을수록 그렇다·만족·쉬움). 참가자와 함께 보며 떠올리는 데 써요.</p></div>${qs}`,
      `<button class="btn primary" data-nav="interview-done">인터뷰 마치기</button>`);
  }
  function renderDebrief() {
    return studyShell('사후 설명', '실험의 목적을 알려 드릴게요', '참여해 주셔서 감사합니다. 진행자가 함께 읽어 드려요.',
      `<div class="card debrief"><ul class="plain">
        <li>이번 실험은 구독 해지 과정에 확인·안내 화면이 늘어날 때, 이용자가 그 해지 절차를 <b>받아들일 수 있다고 느끼는지</b> 알아보기 위한 것이었어요.</li>
        <li>네 번의 해지 과정은 화면 구성이 서로 달랐어요.
          <ul><li>기본 과정: 해지 결과 요약을 보고 해지</li><li>기본 과정에 해지 사유 선택이 추가된 과정</li><li>여기에 유지 대안(일시정지·요금제 변경) 안내가 추가된 과정</li><li>여기에 마지막으로 한 번 더 묻는 재확인 창이 추가된 과정</li></ul>
          네 과정을 하는 순서는 참가자마다 다르게 정해졌어요.</li>
        <li>과업마다 계정 정보와 결제일이 달랐던 것은, 앞 과업에서 본 답을 기억해서 고르지 않고 화면을 보고 답하도록 하기 위해서였어요.</li>
        <li>StreamOn은 연구용으로 만든 가상 서비스예요. 실제 결제나 해지는 일어나지 않았어요.</li>
        <li>어떤 응답도 맞거나 틀린 것이 아니에요. 응답은 참가자 코드(${esc(S.code)})로만 저장되고 연구 목적으로만 쓰여요.</li>
        <li>응답을 연구에 쓰지 않기를 원하시면 지금 진행자에게 말씀해 주세요. 분석에서 빼 드려요.</li>
      </ul></div>
      <div class="card debrief-ask"><p><b>부탁드려요</b> · 아직 참여하지 않은 분들의 응답에 영향을 줄 수 있어서, 실험이 모두 끝날 때까지 실험 내용(화면 구성, 질문)을 다른 사람에게 이야기하지 말아 주세요.</p></div>`,
      `<button class="btn ghost small" data-nav="debrief-withdraw">진행자: 참가자가 기록 사용 철회를 요청함</button><button class="btn primary" data-nav="debrief-done">확인했어요</button>`);
  }

  function onNav(cmd) {
    if (cmd === 'to-admin') { S = null; VIEW = { stage: 'admin' }; render(); return; }
    if (cmd === 'intro-next') { S.consentAt = new Date().toISOString(); FORM = {}; setStage('pre'); return; }
    if (cmd === 'pre-next') {
      const p1 = Number(FORM.P1);
      if (!validate(['P1', 'P2', 'P3', ...(FORM.P3 === '0' ? ['P3_1'] : []), 'P4', 'P5'])) return;
      if (!(p1 >= 10 && p1 <= 100)) { document.querySelector('[data-qid="P1"]').classList.add('missing'); document.getElementById('form-error').textContent = '나이를 숫자로 정확히 입력해 주세요.'; return; }
      S.pre = { ...FORM, P1: p1 };
      if (FORM.P3 !== '0') delete S.pre.P3_1;
      // 구독 경험 없음 = 현재 이용 0개이고 과거에도 이용한 적 없음. (이전 기준 'P3=0 & P4=0'은 과거 이용자를 잘못 거를 수 있어 바꿈)
      S.screening = { no_subscription_experience: FORM.P3 === '0' && FORM.P3_1 === 'no', rule: 'P3=0 & P3_1=no' };
      FORM = {};
      persist(S, 'pre');
      setStage(CFG.PRACTICE ? 'practice' : 'task');
      return;
    }
    if (cmd === 'practice-next') { FORM = {}; S.practiceDone = true; setStage('task'); return; }
    if (cmd === 'task-start') { S.stage = 'service'; startTrial(); return; }
    if (cmd === 'post-next') {
      const need = VIEW.page === 0 ? ['A1', 'S1', 'S2'] : ['U1', 'U2'];
      if (!validate(need)) return;
      VIEW.page++; render(); window.scrollTo(0, 0); return;
    }
    if (cmd === 'post-submit') {
      const need = ['D1', ...(FORM.D1 && FORM.D1 !== 'none' ? ['D2'] : [])];
      if (!validate(need)) return;
      const t = curTrial();
      t.survey = {
        A1: FORM.A1, S1: FORM.S1, S2: FORM.S2,
        U1: FORM.U1, U1_correct: FORM.U1 === 'last_day' ? 1 : 0, U2: FORM.U2, U2_correct: FORM.U2 === 'no' ? 1 : 0,
        U_score: (FORM.U1 === 'last_day' ? 1 : 0) + (FORM.U2 === 'no' ? 1 : 0), // 이해도 0~2점 (계획안 9.1)
        U1_format: CFG.U1_FORMAT, U1_order: CFG.U1_FORMAT === 'date' ? (t.u1Order || '') : '', D1: FORM.D1, D1_options: dOptions(t.condition).join('|'), D2: FORM.D1 === 'none' ? '' : (FORM.D2 || '').trim(), answeredAt: new Date().toISOString(),
      };
      FORM = {};
      if (S.preview) { S = null; VIEW = { stage: 'admin' }; render(); return; }
      persist(S, 'survey_' + t.index);
      setStage(S.trials.length < S.orderSeq.length ? 'between' : 'final');
      return;
    }
    if (cmd === 'between-next') { setStage('task'); return; }
    if (cmd === 'final-next') {
      if (VIEW.page < N_SCREENS.length) {
        const [key] = N_SCREENS[VIEW.page]; const p = 'N_' + key + '_';
        if (!validate([p + 'N1', p + 'N2', ...(FORM[p + 'N1'] === 'revise' ? [p + 'N3'] : [])])) return;
      }
      VIEW.page++; render(); window.scrollTo(0, 0); return;
    }
    if (cmd === 'final-submit') {
      if (!validate(['P6'])) return;
      const fin = { P6: FORM.P6.slice() };
      for (const [key] of N_SCREENS) { const p = 'N_' + key + '_'; fin[key] = { N1: FORM[p + 'N1'], N2: (FORM[p + 'N2'] || '').trim(), N3: FORM[p + 'N1'] === 'revise' ? (FORM[p + 'N3'] || '').trim() : '' }; }
      fin.N4 = (FORM.N4 || '').trim();
      S.final = fin; S.status = 'completed'; S.completedAt = new Date().toISOString();
      const done = S;
      // 시트 저장과 백업 폴더 저장이 둘 다 확인되지 않았을 때만 내려받기(기본값 'fallback'). true면 항상, false면 내려받지 않음.
      persist(done, 'completed').then(async ({ local }) => {
        const sheet = await waitSheet(done, 20000);
        if (CFG.AUTO_DOWNLOAD_ON_FINISH === true || (CFG.AUTO_DOWNLOAD_ON_FINISH === 'fallback' && !local && !sheet)) exportSession(done);
      });
      FORM = {};
      setStage('interview');
      return;
    }
    if (cmd === 'interview-done') {
      // 인터뷰 메모는 모두 선택. 비어 있어도 넘어간다.
      const iv = { probe: interviewProbe().text };
      INTERVIEW_QS.forEach(([id]) => { iv[id] = (FORM[id] || '').trim(); });
      S.interview = iv; S.interviewAt = new Date().toISOString();
      persist(S, 'interview');
      FORM = {}; setStage('debrief'); return;
    }
    if (cmd === 'debrief-done' || cmd === 'debrief-withdraw') {
      if (cmd === 'debrief-withdraw') {
        if (!confirm('참가자가 이번 기록을 연구에 쓰지 않기를 원한다고 표시할까요?\n기록은 지워지지 않고 \'철회\'로 표시되며, 분석 스크립트가 자동으로 뺍니다.')) return;
        S.withdrawnAt = new Date().toISOString();
      }
      S.debriefAt = new Date().toISOString();
      persist(S, cmd === 'debrief-withdraw' ? 'withdrawn' : 'debrief');
      FORM = {}; setStage('end'); return;
    }
  }
  function setStage(stage, page = 0) {
    if (S) { S.stage = stage; if (!S.preview) saveDB(); }
    VIEW = { stage, page }; render(); window.scrollTo(0, 0);
  }

  /* ───────────────────────── 진행자 화면 ───────────────────────── */
  const Counter0 = (arr) => arr.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
  function nextCode() {
    const used = new Set(Object.values(DB.sessions).map((x) => x.code));
    let n = DB.seq || 0, code;
    do { n++; code = CFG.CODE_PREFIX + String(n).padStart(CFG.CODE_DIGITS, '0'); } while (used.has(code));
    return code;
  }
  // 순서 묶음: 이름의 첫 글자(A~F)가 같은 4가지 순서가 균형 라틴방격 하나다(config.js ORDERS 설명).
  function orderBlocks() {
    const m = {};
    Object.keys(CFG.ORDERS).forEach((k) => { (m[k[0]] = m[k[0]] || []).push(k); });
    return Object.values(m);
  }
  // 시트에 연결되지 않았을 때 이 PC 안에서 쓰는 배정. 시트(Code.gs register_)와 같은 방식: 24가지를 한 바퀴에 한 번씩, 묶음 단위로.
  function orderCycle() {
    const ok = (c) => Array.isArray(c) && c.length && c.every((blk) => Array.isArray(blk) && blk.length && blk.every((k) => CFG.ORDERS[k]));
    if (!ok(DB.orderCycle)) { DB.orderCycle = shuffleArr(orderBlocks().map((blk) => shuffleArr(blk))); saveDB(); }
    return DB.orderCycle;
  }
  function peekOrder() { return orderCycle()[0][0]; }
  function takeOrder(k) {
    const c = orderCycle();
    c.forEach((blk) => { const i = blk.indexOf(k); if (i >= 0) blk.splice(i, 1); });
    DB.orderCycle = c.filter((blk) => blk.length);
    saveDB();
  }
  // 예전 Code.gs(2026-11-30.4 이하)는 A~D를 돌려준다. 새 이름의 묶음 A와 같은 순서라 그대로 옮겨 쓴다.
  const LEGACY_ORDER = { A: 'A1', B: 'A2', C: 'A3', D: 'A4' };
  function orderCounts() {
    const c = Object.fromEntries(Object.keys(CFG.ORDERS).map((k) => [k, 0]));
    Object.values(DB.sessions).forEach((s) => { if (!preMain(s) && s.status !== 'aborted' && c[s.order] !== undefined) c[s.order]++; });
    return c;
  }
  function storeCardHTML() {
    const sheetBadge = !sheetsOn() ? (isLocal && CFG.SHEETS_ENDPOINT ? '<span class="warn">로컬 시험 · 시트로 보내지 않음</span>' : '<span class="warn">미설정</span>') : sheetsFromConfig() ? '<span class="ok">자동 연결 (사이트 설정)</span>' : '<span class="ok">이 브라우저 설정 사용</span>';
    const dirBadge = { granted: `<span class="ok">사용 중 · ${esc(DIR && DIR.name)}</span>`, prompt: `<span class="warn">권한 필요 · ${esc(DIR && DIR.name)}</span>`, denied: '<span class="warn">권한 거부됨</span>', none: '<span class="warn">미설정</span>', unsupported: '<span class="warn">이 브라우저는 지원하지 않음 (Chrome 사용)</span>' }[DIR_PERM] || DIR_PERM;
    return `<section class="card store">
      <h2>데이터 저장</h2>
      <div class="store-grid">
        <div>
          <h3>① Google 시트 · 주 저장소 ${sheetBadge}</h3>
          <p class="hint">사이트 설정(config.js)으로 자동 연결돼요. 다른 시트로 보내야 할 때만 아래에 입력하세요(비우고 저장하면 사이트 설정으로 돌아가요).</p>
          <label class="field">웹앱 주소 (Apps Script /exec)<input id="sheet-url" value="${esc(syncSettings().endpoint || '')}" placeholder="${esc(CFG.SHEETS_ENDPOINT || 'https://script.google.com/macros/s/…/exec')}" autocomplete="off"></label>
          <label class="field">저장 키<input id="sheet-key" value="${esc(syncSettings().key || '')}" placeholder="${esc(CFG.SHEETS_KEY ? '사이트 설정 키 사용 중' : 'Code.gs의 DEFAULT_STUDY_KEY')}" autocomplete="off"></label>
          <div class="admin-row"><button class="btn ghost small" data-admin="sheet-save">저장</button><button class="btn ghost small" data-admin="sheet-test">연결 테스트</button><span id="sheet-test" class="hint"></span></div>
        </div>
        <div>
          <h3>② 이 컴퓨터 백업 폴더 (선택) ${dirBadge}</h3>
          <p class="hint">단계마다 <code>코드_세션ID_session.json</code>과 <code>_trials.csv</code>를 이 폴더에 덮어써요. 페이지를 새로 열면 Chrome이 권한을 다시 물을 수 있어요.</p>
          <div class="admin-row">${DIR_PERM === 'unsupported' ? '' : `<button class="btn ghost small" data-admin="dir-choose">${DIR ? '폴더 바꾸기' : '폴더 선택'}</button>`}${DIR_PERM === 'prompt' ? '<button class="btn primary small" data-admin="dir-regrant">권한 다시 허용</button>' : ''}</div>
        </div>
      </div>
    </section>`;
  }
  function renderAdmin() {
    const central = sheetsOn();
    const code = VIEW.code || nextCode();
    const autoOrder = central ? null : peekOrder();
    const order = VIEW.order || 'auto';
    const counts = orderCounts();
    const rows = Object.entries(DB.sessions).sort((a, b) => a[1].createdAt.localeCompare(b[1].createdAt));
    const codeCount = Counter0(Object.values(DB.sessions).map((s) => s.code));
    return `<div class="admin">
      <header class="admin-top"><div><div class="kicker">진행자 화면 · 참가자에게 보여주지 마세요</div><h1>구독 해지 실험 · StreamOn</h1></div>
        <div class="admin-meta">U1 형식: <b>${CFG.U1_FORMAT === 'date' ? '날짜 선택지' : '원문 선택지'}${CFG.U1_BILLING_DAY === false ? '' : ' + 결제일 당일'}</b> · 수치 세트: <b>${CFG.NUMBER_SET_MODE === 'fixed' ? '고정' : '시행별 변경'}</b> · 기준일: <b>${fmtFull(baseDate())}</b> · 앱 ${APP_VERSION}</div></header>
      <section class="admin-grid">
        <div class="card">
          <h2>새 참가자 시작</h2>
          ${central
            ? `<label class="field">참가자 코드<input id="adm-code" value="" placeholder="시작하면 시트에서 발급돼요 (P01, P02 …)" disabled></label>`
            : `<label class="field">참가자 코드 <span class="warn">로컬 발급 · 시트 미연결</span><input id="adm-code" value="${esc(code)}"></label>`}
          <div class="field">조건 순서 (24가지 · 균형 라틴방격 6묶음)
            <div class="orders"><button type="button" class="ord auto${order === 'auto' ? ' on' : ''}" data-admin="order" data-v="auto"><b>자동 배정</b><span>${central ? '시트에서 배정' : `이 PC 다음 순서: ${autoOrder} (${CFG.ORDERS[autoOrder].map((c) => 'C' + c).join(' → ')})`}</span><small>권장</small></button></div>
            <details class="ord-manual"${order !== 'auto' ? ' open' : ''}><summary>순서 직접 고르기${order !== 'auto' ? ` · 선택: <b>${esc(order)}</b>` : ''}</summary>
              <div class="ord-grid">${orderBlocks().map((blk) => blk.map((k) => `<button type="button" class="ord small${order === k ? ' on' : ''}" data-admin="order" data-v="${k}"><b>${k}</b><span>${CFG.ORDERS[k].join('→')}</span><small>${counts[k] ? `이 PC ${counts[k]}명` : '&nbsp;'}</small></button>`).join('')).join('')}</div>
              <p class="hint">한 줄(같은 글자 4개)이 균형 라틴방격 하나예요. 중단된 참가자를 대신할 때처럼 꼭 필요할 때만 고르세요.</p>
            </details>
            <p class="hint">${central ? '자동 배정은 시트가 모든 PC를 통틀어 24가지 순서를 한 번씩 배정해요. 한 줄(4가지)을 다 쓴 뒤 다음 줄로 넘어가서 4명마다 순서 균형이 맞아요. 여러 팀원이 동시에 진행해도 코드와 순서가 겹치지 않아요.' : '시트에 연결되지 않아 이 PC 안에서만 코드와 순서를 정해요. 여러 PC에서 동시에 진행하면 코드와 순서가 겹칠 수 있어요.'}</p>
          </div>
          <button class="btn primary" data-admin="start" id="adm-start">참가자 실험 시작</button>
          <span id="adm-start-msg" class="hint"></span>
        </div>
        <div class="card">
          <h2>조건 미리보기 · 파일럿</h2>
          <p class="hint">기록을 저장하지 않고 한 조건의 과업과 조건 직후 설문을 확인해요.</p>
          <div class="pv">${[1, 2, 3, 4].map((c) => `<button class="btn ghost" data-admin="preview" data-v="${c}">C${c} · ${FLOW[c].filter((x) => x !== 'complete').map((x) => SCREEN_LABEL[x].replace('해지 ', '')).join(' → ')}</button>`).join('')}</div>
        </div>
      </section>
      ${storeCardHTML()}
      <section class="card">
        <div class="admin-row"><h2>참가자 기록 (${rows.filter(([, s]) => !preMain(s)).length}명${rows.some(([, s]) => preMain(s)) ? ` · 본실험 전 ${rows.filter(([, s]) => preMain(s)).length}건` : ''})</h2>
          <div class="admin-exports"><button class="btn ghost small" data-admin="exp-trials">trials.csv</button><button class="btn ghost small" data-admin="exp-participants">participants.csv</button><button class="btn ghost small" data-admin="exp-events">events.csv</button><button class="btn ghost small" data-admin="exp-json">전체 JSON</button></div></div>
        <table class="tbl"><thead><tr><th>코드</th><th>순서</th><th>상태</th><th>진행</th><th>시작</th><th>선별</th><th>저장</th><th></th></tr></thead><tbody>
        ${rows.length ? rows.map(([key, s]) => `<tr><td>${esc(s.code)}${codeCount[s.code] > 1 ? ` <span class="warn" title="세션 ${esc(String(s.sid).slice(0, 8))}">코드 중복 · ${esc(String(s.sid).slice(0, 8))}</span>` : ''}</td><td>${s.order} (${s.orderSeq.map((c) => 'C' + c).join('→')})</td><td>${{ in_progress: '진행 중', completed: '완료', aborted: '중단' }[s.status] || s.status}</td>
          <td>${s.trials.filter((t) => t.survey).length}/${s.orderSeq.length}${s.final ? ' + 최종' : ''}${s.withdrawnAt ? ' · <span class="warn">철회</span>' : s.debriefAt ? ' · 설명 완료' : s.final ? ' · <span class="warn">인터뷰 전</span>' : ''}</td><td>${new Date(s.createdAt).toLocaleString('ko-KR')}</td>
          <td>${s.screening && s.screening.no_subscription_experience ? '<span class="warn">구독 경험 없음</span>' : ''}</td>
          <td class="store-cell" id="store-${s.sid}">${storeCellHTML(s)}</td>
          <td class="tbl-act">${preMain(s) ? '' : s.rev ? `<button class="btn ghost small" data-admin="resync" data-v="${esc(key)}">다시 저장</button>` : ''}${preMain(s) ? '' : s.status !== 'completed' ? `<button class="btn ghost small" data-admin="resume" data-v="${esc(key)}">이어하기</button>` : s.final && !s.debriefAt ? `<button class="btn ghost small" data-admin="resume" data-v="${esc(key)}">${s.interviewAt ? '사후 설명' : '인터뷰'} 이어하기</button>` : ''}<button class="btn ghost small" data-admin="dl" data-v="${esc(key)}">내려받기</button><button class="btn ghost small danger" data-admin="del" data-v="${esc(key)}">삭제</button></td></tr>`).join('') : '<tr><td colspan="8" class="muted">아직 기록이 없어요.</td></tr>'}
        </tbody></table>
        ${rows.some(([, s]) => preMain(s)) ? `<p class="hint warn">'본실험 전 기록'은 본실험 시작(시트 초기화, ${esc(new Date(MAIN_T).toLocaleString('ko-KR'))}) 전에 만든 시험 기록이에요. 시트로 보내지 않고 CSV 내보내기에서도 빠져요. 필요 없으면 '전체 기록 삭제'나 각 줄의 '삭제'로 지워도 돼요.</p>` : ''}
        <p class="hint">기록은 항상 이 브라우저(localStorage)에 먼저 저장되고, 단계마다 Google 시트와 백업 폴더로 복사돼요. 시트 저장이 실패하면 30초마다 다시 보내요. 브라우저 데이터를 지우지 마세요. 과업 중 진행자 메뉴(완료하지 못함 기록 · 중단): Ctrl + Shift + X</p>
        <button class="btn ghost small danger" data-admin="wipe">전체 기록 삭제</button>
      </section>
    </div>`;
  }
  const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  function offlineCode() {
    let c;
    do { c = 'X' + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(''); } while (Object.values(DB.sessions).some((x) => x.code === c));
    return c;
  }
  let starting = false;
  async function startSession() {
    if (starting) return;
    mergeFromStorage();
    if (pendingSync() && !confirm('아직 시트로 보내지 못한 기록이 있어요(아래 목록의 \'저장\' 열). 그래도 새 참가자를 시작할까요?\n기록은 브라우저에 있고 자동으로 다시 보내져요.')) return;
    const sid = uid();
    const want = VIEW.order && VIEW.order !== 'auto' ? VIEW.order : '';
    let code, order, assignment, assignN = null;
    if (sheetsOn()) {
      starting = true;
      const btn = document.getElementById('adm-start'), msg = document.getElementById('adm-start-msg');
      if (btn) btn.disabled = true; if (msg) msg.textContent = '시트에서 참가자 코드를 받는 중…';
      try {
        const j = await postSheets({ action: 'register', key: sheetsKey(), study: CFG.STUDY_ID, sid, order: want, client: `${innerWidth}x${innerHeight}` }, 15000);
        const got = CFG.ORDERS[j.order] ? j.order : LEGACY_ORDER[j.order];
        if (!j.code || !got) throw new Error(j.error || '발급 응답 오류');
        if (!j.version || j.version < SERVER_MIN_VERSION) console.warn('시트 스크립트가 예전 버전이라 순서를 묶음 A(A1~A4)에서만 배정해요. Code.gs를 다시 배포해 주세요.', j.version);
        code = j.code; order = got; assignment = j.assignment === 'manual' ? 'manual' : 'auto'; assignN = j.n;
      } catch (e) {
        const msgText = /unknown_action/.test(e.message) ? '시트 스크립트가 예전 버전이라 코드를 발급하지 못했어요.' : `시트에 연결하지 못했어요 (${e.message}).`;
        if (!confirm(`${msgText}\n임시 코드로 시작할까요? 임시 코드는 X로 시작하고 다른 PC와 겹치지 않아요. 기록은 나중에 시트로 다시 보내져요.`)) { starting = false; if (btn) btn.disabled = false; if (msg) msg.textContent = ''; return; }
        code = offlineCode();
      } finally { starting = false; }
    } else {
      if (!confirm('Google 시트 저장이 설정되지 않았어요. 이 브라우저에만 저장되고, 끝날 때 파일이 내려받아져요.\n그래도 시작할까요?')) return;
      code = (document.getElementById('adm-code') || {}).value?.trim() || nextCode();
      if (Object.values(DB.sessions).some((x) => x.code === code)) { alert('이미 있는 참가자 코드예요. 다른 코드를 입력하거나 목록에서 이어하기를 눌러 주세요.'); return; }
      const m = /(\d+)$/.exec(code); if (m && code.startsWith(CFG.CODE_PREFIX)) DB.seq = Math.max(DB.seq || 0, Number(m[1]));
    }
    if (!order) {
      // 시트에서 받지 못했을 때: 이 PC 안의 블록에서 배정
      order = want || peekOrder();
      takeOrder(order);
      assignment = (want ? 'manual' : 'auto') + (sheetsOn() ? '-offline' : '-local');
    }
    S = {
      study: CFG.STUDY_ID, sid, code, order, orderSeq: CFG.ORDERS[order], orderAssignment: assignment, assignN, appVersion: APP_VERSION,
      createdAt: new Date().toISOString(), status: 'in_progress', stage: 'intro', pre: null, trials: [], final: null,
      config: { U1_FORMAT: CFG.U1_FORMAT, U1_BILLING_DAY: CFG.U1_BILLING_DAY !== false, NUMBER_SET_MODE: CFG.NUMBER_SET_MODE, NUMBER_SETS: CFG.NUMBER_SETS, BASE_DATE: isoDate(baseDate()) },
      client: { ua: navigator.userAgent, screen: `${screen.width}x${screen.height}`, viewport: `${innerWidth}x${innerHeight}` },
    };
    // 저장 키는 참가자 코드. 이미 같은 코드의 다른 세션이 있으면(예: 시트 미연결 상태에서 겹친 경우) 덮어쓰지 않고 '코드~세션ID' 키를 쓴다.
    DB.sessions[DB.sessions[code] ? `${code}~${sid.slice(0, 8)}` : code] = S; VIEW.order = null; VIEW.code = null; saveDB();
    FORM = {}; history.pushState({ s: true }, '');
    setStage('intro');
  }
  function onAdmin(cmd, el) {
    const v = el.dataset.v;
    if (cmd === 'order') { const c = document.getElementById('adm-code'); if (c && !c.disabled) VIEW.code = c.value.trim(); VIEW.order = v; render(); return; }
    if (cmd === 'start') { startSession(); return; }
    if (cmd === 'preview') {
      const c = Number(v);
      S = { preview: true, code: 'PREVIEW', order: '-', orderSeq: [c], trials: [], status: 'preview' };
      FORM = {}; setStage('task');
      return;
    }
    if (cmd === 'exit-preview') { RT = null; S = null; VIEW = { stage: 'admin' }; render(); return; }
    if (cmd === 'resume') {
      if (preMain(DB.sessions[v])) { alert('본실험 시작 전에 만든 시험 기록이라 이어할 수 없어요. 새 참가자로 시작해 주세요.'); return; }
      S = DB.sessions[v];
      if (S.final && !S.debriefAt) {
        FORM = {}; history.pushState({ s: true }, '');
        setStage(S.interviewAt ? 'debrief' : 'interview');
        return;
      }
      const last = curTrial();
      // 과업은 끝났고 조건 직후 설문만 남았으면, 과업을 다시 하지 않고 그 설문 처음부터 이어 간다(학습 효과 방지).
      if (last && last.metrics && !last.survey) {
        S.status = 'in_progress'; FORM = {};
        const set = numberSet(last.index - 1);
        set.u1Order = last.u1Order ? last.u1Order.split('|') : U1_KEYS();
        S.resumeLog = [...(S.resumeLog || []), { trial: last.index, at: new Date().toISOString(), stage: 'post' }];
        S.stage = 'post'; saveDB(); history.pushState({ s: true }, '');
        VIEW = { stage: 'post', page: 0, ctx: { cond: last.condition, set, reason: null } }; render(); window.scrollTo(0, 0);
        return;
      }
      // 과업 도중에 끊겼으면 그 과업을 처음부터 다시 진행
      if (last && !last.survey) { S.trials.pop(); S._pendingRestart = (last.restarts || 0) + 1; S.restartLog = [...(S.restartLog || []), { trial: last.index, at: new Date().toISOString(), partialEvents: last.events.length }]; }
      S.status = 'in_progress';
      FORM = {};
      const stage = !S.consentAt ? 'intro' : !S.pre ? 'pre' : S.trials.length < S.orderSeq.length ? 'task' : 'final';
      saveDB(); history.pushState({ s: true }, ''); setStage(stage);
      return;
    }
    if (cmd === 'dl') { exportSession(DB.sessions[v]); return; }
    if (cmd === 'resync') { const s = DB.sessions[v]; if (s && !preMain(s)) { if (s.sync) s.sync.okRev = -1; if (s.local) s.local.okRev = -1; backupLocal(s).then(() => flushSync()); refreshStoreCells(s); } return; }
    if (cmd === 'sheet-save') {
      setSyncSettings({ endpoint: document.getElementById('sheet-url').value.trim(), key: document.getElementById('sheet-key').value.trim() });
      render(); flushSync(); return;
    }
    if (cmd === 'sheet-test') {
      const out = document.getElementById('sheet-test');
      if (!sheetsOn()) { out.innerHTML = '<span class="warn">주소와 저장 키를 먼저 저장해 주세요.</span>'; return; }
      out.textContent = '확인 중…';
      const t0 = performance.now();
      postSheets({ action: 'ping', key: sheetsKey(), study: CFG.STUDY_ID })
        .then((j) => {
          const old = !j.version || j.version < SERVER_MIN_VERSION;
          out.innerHTML = old
            ? `<span class="warn">연결됐지만 시트 스크립트가 예전 버전이에요 (${esc(j.version || '버전 없음')}). Code.gs를 다시 붙여 넣고 '배포 관리 → 새 버전'으로 배포해 주세요.</span>`
            : `<span class="ok">연결됨 · 시트 「${esc(j.sheet)}」 · 스크립트 ${esc(j.version)} · ${((performance.now() - t0) / 1000).toFixed(1)}초</span>`;
          flushSync();
        })
        .catch((e) => { out.innerHTML = `<span class="warn">연결 실패 · ${esc(e.message)}</span>`; });
      return;
    }
    if (cmd === 'dir-choose') { chooseDir().then(render).catch((e) => { if (e.name !== 'AbortError') alert('폴더를 설정하지 못했어요: ' + e.message); }); return; }
    if (cmd === 'dir-regrant') { regrantDir().then(render).catch((e) => alert('권한을 받지 못했어요: ' + e.message)); return; }
    if (cmd === 'del') { if (confirm(`${DB.sessions[v] ? DB.sessions[v].code : v} 기록을 이 브라우저에서 삭제할까요? (시트에 저장된 기록은 지워지지 않아요)`)) { const s = DB.sessions[v]; DB.deleted = [...(DB.deleted || []), s.sid]; delete DB.sessions[v]; saveDB(); render(); } return; }
    if (cmd === 'wipe') { if (confirm('이 브라우저의 모든 참가자 기록을 삭제할까요? 시트에 저장된 기록은 지워지지 않아요. 먼저 전체 JSON을 내보냈는지 확인하세요.') && confirm('정말 삭제할까요? 되돌릴 수 없어요.')) { DB = { sessions: {}, queue: [], seq: 0, deleted: [...(DB.deleted || []), ...Object.values(DB.sessions).map((s) => s.sid)] }; try { localStorage.setItem(LS_KEY, JSON.stringify(DB)); } catch (e) { /* ignore */ } render(); } return; }
    const all = Object.values(DB.sessions).filter((s) => !preMain(s)); // CSV는 본실험 기록만. 전체 JSON(DB)에는 모두 남는다.
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
    if (cmd === 'exp-trials') download(`trials_${stamp}.csv`, toCSV(trialRows(all)));
    if (cmd === 'exp-participants') download(`participants_${stamp}.csv`, toCSV(participantRows(all)));
    if (cmd === 'exp-events') download(`events_${stamp}.csv`, toCSV(eventRows(all)));
    if (cmd === 'exp-json') download(`all_sessions_${stamp}.json`, JSON.stringify(DB, null, 1), 'application/json');
  }
  function abortToAdmin() {
    if (RT) { log('aborted'); RT.trial.aborted = true; persistRT(); RT = null; }
    if (S && !S.preview && S.status !== 'completed') { S.status = 'aborted'; persist(S, 'aborted'); }
    S = null; VIEW = { stage: 'admin' }; render();
  }

  /* ───────────────────────── 내보내기 ───────────────────────── */
  function trialRows(sessions) {
    const out = [];
    for (const s of sessions) for (const t of s.trials) {
      if (!t.metrics) continue;
      out.push({
        participant: s.code, sid: s.sid, order_group: s.order, trial: t.index, condition: 'C' + t.condition, number_set: t.numberSet, today: t.today, billing_date: t.billingDate, last_day: t.lastDay,
        restarts: t.restarts || 0, started_at: t.startedAt, ...t.metrics, ...(t.survey || {}),
      });
    }
    return out;
  }
  function participantRows(sessions) {
    return sessions.map((s) => {
      const p = s.pre || {}, f = s.final || {};
      const r = {
        participant: s.code, sid: s.sid, order_group: s.order, order_seq: s.orderSeq.map((c) => 'C' + c).join('-'), order_assignment: s.orderAssignment, status: s.status, created_at: s.createdAt, completed_at: s.completedAt || '',
        P1_age: p.P1 ?? '', P2_gender: p.P2 ?? '', P3_subs: p.P3 ?? '', P3_1_past_subs: p.P3_1 ?? '', P4_cancels: p.P4 ?? '', P5_discomfort: p.P5 ?? '', P6_seen: (f.P6 || p.P6 || []).join('|'), P6_asked: f.P6 ? 'after' : p.P6 ? 'before' : '',
        screen_no_experience: s.screening ? Number(s.screening.no_subscription_experience) : '',
      };
      for (const [k] of N_SCREENS) { const x = f[k] || {}; r[`N1_${k}`] = x.N1 || ''; r[`N2_${k}`] = x.N2 || ''; r[`N3_${k}`] = x.N3 || ''; }
      r.N4 = f.N4 || '';
      const iv = s.interview || {};
      r.interview_probe = iv.probe || '';
      for (const id of ['I1', 'I2', 'I3', 'I4', 'I5']) r[`interview_${id}`] = iv[id] || '';
      r.interview_at = s.interviewAt || ''; r.debriefed_at = s.debriefAt || ''; r.withdrawn = s.withdrawnAt ? 1 : 0;
      return r;
    });
  }
  function eventRows(sessions) {
    const out = [];
    for (const s of sessions) for (const t of s.trials) for (const e of t.events) {
      const { t: ms, ts, type, screen, overlay, ...rest } = e;
      out.push({ participant: s.code, sid: s.sid, trial: t.index, condition: 'C' + t.condition, t_ms: ms, ts, type, screen, overlay, detail: JSON.stringify(rest) });
    }
    return out;
  }
  function toCSV(rows) {
    if (!rows.length) return '﻿';
    const cols = [];
    rows.forEach((r) => Object.keys(r).forEach((k) => { if (!cols.includes(k)) cols.push(k); }));
    const cell = (v) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
  }
  function download(name, content, type = 'text/csv;charset=utf-8') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function exportSession(s) {
    if (!s) return;
    // 파일 이름에 세션 ID 앞 8자리를 붙여 같은 코드의 다른 세션 파일이 섞이지 않게 한다.
    const base = `${s.code}_${String(s.sid || '').slice(0, 8)}`;
    download(`${base}_session.json`, JSON.stringify(s, null, 1), 'application/json');
    setTimeout(() => download(`${base}_trials.csv`, toCSV(trialRows([s]))), 300);
  }

  // 디버그/검증용
  window.__STUDY__ = { get DB() { return DB; }, get S() { return S; }, get RT() { return RT; }, get VIEW() { return VIEW; }, get DIR_PERM() { return DIR_PERM; }, numberSet, trialRows, participantRows, eventRows, flushSync, storeState };

  render();
  // 백업 폴더 권한을 확인한 뒤 진행자 화면을 다시 그리고, 보내지 못한 기록이 있으면 시트로 다시 보낸다.
  initDir().then(() => { if (VIEW.stage === 'admin') render(); backupAllLocal(); flushSync(); });
})();
