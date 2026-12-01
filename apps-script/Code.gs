/**
 * 구독 해지 실험(5조) — Google 시트 저장용 Apps Script 웹앱
 *
 * 실험 웹사이트가 단계마다 참가자 1명의 전체 기록을 보내면, 이 스크립트가
 *   - 시트 4개(sessions, participants, trials, events)에 그 참가자의 행을 최신 내용으로 바꿔 쓰고
 *   - 원본 JSON을 Google Drive 폴더(HAS_raw_backup)에 파일로 저장한 뒤
 *   - 실제로 저장된 행 수를 돌려준다. 웹사이트는 이 수가 보낸 수와 같을 때만 '저장 확인'으로 표시한다.
 *
 * 설치 방법은 apps-script/SETUP.md 참고. 같은 참가자를 여러 번 보내도 행이 중복되지 않는다(sid 기준으로 교체).
 *
 * 저장 키는 웹사이트 설정(docs/config.js의 SHEETS_KEY)에도 들어 있어 공개되어 있다.
 * 그래서 키는 '아무 요청이나 받지 않기' 위한 최소 장치이고, 실제 보호는 아래 검사가 맡는다.
 *   - 데이터를 돌려주지 않는다(저장 결과의 행 수만 응답).
 *   - 기존 행은 같은 sid(무작위 세션 ID, 외부에 노출되지 않음)로만 교체된다. 남의 기록을 덮어쓸 수 없다.
 *   - 형식·크기 검사를 통과하지 못한 요청은 거절한다.
 */

var SCRIPT_VERSION = '2026-12-02.2'; // 웹(docs/app.js)의 SERVER_MIN_VERSION과 맞춘다
var SHEET_NAMES = ['assign', 'sessions', 'participants', 'trials', 'events', 'ping'];
// 조건 순서 24가지(4!)를 균형 라틴방격 6개 묶음으로 나눈 이름. docs/config.js의 ORDERS와 이름이 같아야 한다.
var ORDER_BLOCKS = [
  ['A1', 'A2', 'A3', 'A4'], ['B1', 'B2', 'B3', 'B4'], ['C1', 'C2', 'C3', 'C4'],
  ['D1', 'D2', 'D3', 'D4'], ['E1', 'E2', 'E3', 'E4'], ['F1', 'F2', 'F3', 'F4'],
];
var ORDERS = [].concat.apply([], ORDER_BLOCKS);
var DATA_SHEETS = ['sessions', 'participants', 'trials', 'events'];
var RAW_FOLDER_NAME = 'HAS_raw_backup';
var STUDY_ID = 'HAS5-cancel-2026';
var DEFAULT_STUDY_KEY = '13a7bf2477bbcf53'; // docs/config.js의 SHEETS_KEY와 같아야 한다. 바꾸면 두 곳 모두 바꾼다.

/** 처음 한 번 실행: 시트 탭과 Drive 폴더를 만들고 저장 키를 발급해 로그에 출력한다. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  SHEET_NAMES.forEach(function (n) { if (!ss.getSheetByName(n)) ss.insertSheet(n); });
  var folder = rawFolder_();
  Logger.log('설정 완료. 저장 키: ' + studyKey_());
  Logger.log('원본 JSON 폴더: ' + folder.getName() + ' (' + folder.getUrl() + ')');
  return studyKey_();
}

/** 브라우저 주소창으로 열었을 때 동작 확인용. 데이터는 돌려주지 않는다. */
function doGet() {
  return json_({ ok: true, service: 'HAS cancel study sheets', time: new Date().toISOString() });
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  if (body.key !== studyKey_() || body.study !== STUDY_ID) return json_({ ok: false, error: 'bad_key' });
  var invalid = body.action === 'save' ? validate_(body, e.postData.contents.length) : '';
  if (invalid) return json_({ ok: false, error: 'invalid:' + invalid });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: 'busy' });
  try {
    if (body.action === 'ping') return json_(ping_());
    if (body.action === 'admin_status') return json_(adminCheck_(body) || adminStatus_());
    if (body.action === 'admin_reset') return json_(adminCheck_(body) || adminReset_(body));
    if (body.action === 'register') return json_(register_(body));
    if (body.action === 'save') return json_(save_(body));
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

/** 스크립트 속성 STUDY_KEY가 있으면 그것을, 없으면 코드의 기본 키를 쓴다. */
function studyKey_() {
  return PropertiesService.getScriptProperties().getProperty('STUDY_KEY') || DEFAULT_STUDY_KEY;
}

/** 실험 웹사이트가 보내는 형식이 아니면 거절한다(장난성 요청 차단). */
function validate_(b, size) {
  if (size > 3000000) return 'too_large';
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(String(b.code || ''))) return 'code';
  if (!/^[A-Za-z0-9-]{16,40}$/.test(String(b.sid || ''))) return 'sid';
  if (!b.participant || typeof b.participant !== 'object') return 'participant';
  if (!Array.isArray(b.trials) || b.trials.length > 8) return 'trials';
  if (!Array.isArray(b.events) || b.events.length > 10000) return 'events';
  var bad = b.trials.concat(b.events, [b.participant]).some(function (r) {
    return !r || typeof r !== 'object' || Object.keys(r).length > 200 || String(r.participant) !== String(b.code);
  });
  return bad ? 'rows' : '';
}

function ping_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = new Date().toISOString();
  sheet_(ss, 'ping').appendRow([now, 'connection test']);
  return { ok: true, sheet: ss.getName(), at: now, version: SCRIPT_VERSION };
}

/**
 * 참가자 코드와 조건 순서를 발급한다. 잠금 안에서 처리하므로 여러 PC가 동시에 요청해도 코드가 겹치지 않는다.
 *  - 코드: P01, P02 … (스크립트 속성 CODE_SEQ로 센다. 시트 행을 지워도 번호가 되돌아가지 않는다.)
 *  - 순서: 24가지 순서를 한 바퀴(24명) 동안 한 번씩만 배정한다. 한 바퀴는 묶음 6개(균형 라틴방격)를 무작위 차례로 쓰고,
 *    묶음 안의 4가지 순서도 무작위 차례로 꺼낸다. 그래서 4명마다 자리·이월 균형이 맞고, 24명이면 24가지가 모두 한 번씩 나온다.
 *    진행자가 순서를 직접 고르면 그 순서를 쓰고, 이번 바퀴에 아직 남아 있으면 남은 목록에서 뺀다.
 *  - 같은 세션(sid)이 다시 요청하면(응답을 못 받아 재시도한 경우) 처음 발급한 값을 그대로 돌려준다.
 */
function register_(b) {
  if (!/^[A-Za-z0-9-]{16,40}$/.test(String(b.sid || ''))) return { ok: false, error: 'invalid:sid' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = sheet_(ss, 'assign');
  var head = ['n', 'code', 'order', 'assignment', 'sid', 'requested', 'assigned_at', 'client'];
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, head.length).setValues([head]);
  var last = sh.getLastRow();
  if (last > 1) {
    var rows = sh.getRange(2, 1, last - 1, 5).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][4]) === b.sid) return { ok: true, n: rows[i][0], code: String(rows[i][1]), order: String(rows[i][2]), assignment: String(rows[i][3]), repeat: true, version: SCRIPT_VERSION };
    }
  }
  var props = PropertiesService.getScriptProperties();
  var n = Number(props.getProperty('CODE_SEQ') || 0) + 1;
  var cycle = nonEmpty_(JSON.parse(props.getProperty('ORDER_CYCLE') || '[]'));
  if (!cycle.length) cycle = newCycle_();
  var requested = ORDERS.indexOf(b.order) >= 0 ? b.order : '';
  var order, assignment;
  if (requested) {
    order = requested; assignment = 'manual';
    cycle.forEach(function (blk) { var qi = blk.indexOf(requested); if (qi >= 0) blk.splice(qi, 1); });
  } else {
    order = cycle[0].shift(); assignment = 'auto';
  }
  var code = 'P' + (n < 10 ? '0' + n : String(n));
  props.setProperty('CODE_SEQ', String(n));
  props.setProperty('ORDER_CYCLE', JSON.stringify(nonEmpty_(cycle)));
  var row = { n: n, code: code, order: order, assignment: assignment, sid: b.sid, requested: requested, assigned_at: new Date().toISOString(), client: String(b.client || '').slice(0, 40) };
  sh.getRange(sh.getLastRow() + 1, 1, 1, head.length).setValues([head.map(function (k) { return cell_(row[k]); })]);
  return { ok: true, n: n, code: code, order: order, assignment: assignment, version: SCRIPT_VERSION };
}

/** 새 바퀴: 묶음 6개의 차례와 각 묶음 안 4가지 순서의 차례를 무작위로 섞는다. */
function newCycle_() {
  return shuffle_(ORDER_BLOCKS.map(function (blk) { return shuffle_(blk.slice()); }));
}
function nonEmpty_(cycle) {
  return (Array.isArray(cycle) ? cycle : []).filter(function (blk) { return Array.isArray(blk) && blk.length; });
}

function shuffle_(a) {
  for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}

/**
 * (직접 실행) 본실험을 P01부터 시작하기 직전에 한 번 실행한다. 진행자 컴퓨터에서 관리자 요청(admin_reset)으로도 실행할 수 있다.
 *  - 코드 번호와 순서 배정을 처음으로 되돌린다(다음 참가자 P01, 24가지 순서 새 바퀴).
 *  - 지금까지의 assign, sessions, participants, trials, events 탭은 지우지 않고 이름 뒤에 '_old_날짜시각'을 붙여 보관한다.
 *  - Drive 원본 폴더(HAS_raw_backup)에 있던 JSON 파일은 그 안의 'old_날짜시각' 폴더로 옮긴다.
 *    분석은 이 폴더의 파일로 하므로, 시험 기록과 본실험 기록이 섞이지 않게 한다.
 *  - 아무것도 지우지 않는다. 잘못 실행했으면 보관된 탭·폴더에서 되살릴 수 있다.
 */
function resetAssignments() {
  var r = resetCore_('editor');
  Logger.log('코드 발급을 초기화했어요. 다음 참가자는 P01이에요. 예전 탭은 _old_' + r.stamp + ', Drive 파일 ' + r.movedFiles + '개는 old_' + r.stamp + ' 폴더에 보관했어요.');
  return r;
}

function resetCore_(by) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd_HHmmss');
  var archived = {};
  ['assign'].concat(DATA_SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (sh) { archived[name] = Math.max(0, sh.getLastRow() - 1); sh.setName(name + '_old_' + stamp); }
    ss.insertSheet(name);
  });
  var moved = archiveRaw_(stamp);
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('CODE_SEQ');
  props.deleteProperty('ORDER_QUEUE');
  props.deleteProperty('ORDER_CYCLE');
  sheet_(ss, 'admin_log').appendRow([new Date().toISOString(), 'reset', by, stamp, JSON.stringify(archived), moved]);
  return { ok: true, stamp: stamp, archivedRows: archived, movedFiles: moved, version: SCRIPT_VERSION };
}

/** Drive 원본 폴더 바로 아래의 파일을 old_날짜시각 하위 폴더로 옮긴다. 옮긴 파일 수를 돌려준다. */
function archiveRaw_(stamp) {
  var folder = rawFolder_();
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  if (!files.length) return 0;
  var sub = folder.createFolder('old_' + stamp);
  files.forEach(function (f) { f.moveTo(sub); });
  return files.length;
}

/* ───────────── 관리자 요청 (진행자 컴퓨터의 apps-script/admin.py) ─────────────
 * 저장 키는 공개 사이트에 있으므로, 초기화 같은 관리 작업은 따로 만든 관리자 키가 있어야만 받는다.
 * 관리자 키는 스크립트 속성 ADMIN_KEY에만 있고 레포·사이트에는 없다. setupAdminKey를 한 번 실행해 만든다.
 */
function setupAdminKey() {
  var key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('ADMIN_KEY', key);
  Logger.log('관리자 키(진행자 컴퓨터 레포 폴더의 .admin_key 파일에 저장): ' + key);
  return key;
}

function adminCheck_(b) {
  var k = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!k || k.length < 32) return { ok: false, error: 'admin_not_set' };
  if (String(b.adminKey || '') !== k) return { ok: false, error: 'bad_admin_key' };
  return null;
}

/** 초기화 전에 확인용: 탭별 행 수, 기록된 참가자 코드·상태, 다음 번호, 남은 순서 수, Drive 파일 수. 응답 내용은 돌려주지 않는다. */
function adminStatus_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rows = {};
  ['assign'].concat(DATA_SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    rows[name] = sh ? Math.max(0, sh.getLastRow() - 1) : 0;
  });
  var people = [];
  var ses = ss.getSheetByName('sessions');
  if (ses && ses.getLastRow() > 1) {
    var head = ses.getRange(1, 1, 1, ses.getLastColumn()).getValues()[0].map(String);
    var ci = head.indexOf('code'), si = head.indexOf('status');
    ses.getRange(2, 1, ses.getLastRow() - 1, ses.getLastColumn()).getValues().forEach(function (r) {
      people.push(String(r[ci]) + ':' + String(si >= 0 ? r[si] : ''));
    });
  }
  var props = PropertiesService.getScriptProperties();
  var cycle = nonEmpty_(JSON.parse(props.getProperty('ORDER_CYCLE') || '[]'));
  var files = 0, it = rawFolder_().getFiles();
  while (it.hasNext()) { it.next(); files++; }
  return { ok: true, rows: rows, sessions: people, codeSeq: Number(props.getProperty('CODE_SEQ') || 0),
    ordersLeft: cycle.reduce(function (a, blk) { return a + blk.length; }, 0), rawFiles: files, version: SCRIPT_VERSION };
}

function adminReset_(b) {
  if (b.confirm !== 'RESET_FOR_MAIN') return { ok: false, error: 'confirm_required' };
  return resetCore_('admin');
}

function save_(b) {
  if (!b.sid || !b.code || !b.participant) throw new Error('missing_fields');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = new Date().toISOString();
  var sessions = sheet_(ss, 'sessions');
  // 같은 세션의 더 최신 기록이 이미 있으면(예: 같은 브라우저의 다른 탭이 늦게 예전 기록을 보낸 경우) 덮어쓰지 않는다.
  var storedRev = storedRev_(sessions, b.sid);
  if (storedRev !== null && Number(b.rev || 0) < storedRev) {
    return { ok: true, stale: true, sid: b.sid, rev: storedRev, version: SCRIPT_VERSION };
  }
  var dupCode = hasOtherSid_(sessions, b.code, b.sid);
  var meta = {};
  Object.keys(b.meta || {}).forEach(function (k) { meta[k] = b.meta[k]; });
  meta.sid = b.sid;
  meta.received_at = now;
  meta.dup_code = dupCode ? 1 : 0;

  replaceRows_(sessions, b.sid, [meta]);
  var np = replaceRows_(sheet_(ss, 'participants'), b.sid, [withSid_(b.participant, b.sid)]);
  var nt = replaceRows_(sheet_(ss, 'trials'), b.sid, (b.trials || []).map(function (r) { return withSid_(r, b.sid); }));
  var ne = replaceRows_(sheet_(ss, 'events'), b.sid, (b.events || []).map(function (r) { return withSid_(r, b.sid); }));
  var raw = false;
  if (b.raw) { saveRaw_(b.code, b.sid, b.raw); raw = true; }
  return { ok: true, sid: b.sid, rev: b.rev, participants: np, trials: nt, events: ne, raw: raw, dupCode: dupCode, at: now, version: SCRIPT_VERSION };
}

/* ───────────── 시트 도우미 ───────────── */

function sheet_(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

function withSid_(row, sid) {
  var o = { sid: sid };
  Object.keys(row || {}).forEach(function (k) { if (k !== 'sid') o[k] = row[k]; });
  return o;
}

/** 첫 행(머리글)을 읽고, 새 열이 있으면 오른쪽에 붙인다. 첫 열은 항상 sid. */
function header_(sh, rows) {
  var lastCol = sh.getLastColumn();
  var head = lastCol > 0 && sh.getLastRow() > 0 ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  if (!head.length) head = ['sid'];
  var changed = false;
  rows.forEach(function (r) {
    Object.keys(r).forEach(function (k) { if (head.indexOf(k) < 0) { head.push(k); changed = true; } });
  });
  if (changed || sh.getLastRow() === 0) sh.getRange(1, 1, 1, head.length).setValues([head]);
  return head;
}

/** sid가 같은 기존 행을 지우고 rows를 새로 붙인다. 저장 후 그 sid의 행 수를 다시 세어 돌려준다. */
function replaceRows_(sh, sid, rows) {
  var head = header_(sh, rows);
  var last = sh.getLastRow();
  if (last > 1) {
    var ids = sh.getRange(2, 1, last - 1, 1).getValues();
    // 아래쪽부터 연속 구간 단위로 지운다(행 번호가 밀리지 않도록).
    var end = -1;
    for (var i = ids.length - 1; i >= -1; i--) {
      var hit = i >= 0 && String(ids[i][0]) === sid;
      if (hit && end < 0) end = i;
      if (!hit && end >= 0) { sh.deleteRows(i + 3, end - i); end = -1; }
    }
  }
  if (rows.length) {
    var values = rows.map(function (r) { return head.map(function (k) { return cell_(r[k]); }); });
    sh.getRange(sh.getLastRow() + 1, 1, values.length, head.length).setValues(values);
  }
  return countSid_(sh, sid);
}

function countSid_(sh, sid) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  return sh.getRange(2, 1, last - 1, 1).getValues().filter(function (r) { return String(r[0]) === sid; }).length;
}

function storedRev_(sh, sid) {
  var last = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (last < 2 || lastCol < 1) return null;
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var ri = head.indexOf('rev');
  if (ri < 0) return null;
  var rows = sh.getRange(2, 1, last - 1, lastCol).getValues();
  for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === sid) return Number(rows[i][ri]) || 0;
  return null;
}

function hasOtherSid_(sh, code, sid) {
  var last = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (last < 2 || lastCol < 1) return false;
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var ci = head.indexOf('code');
  if (ci < 0) return false;
  return sh.getRange(2, 1, last - 1, lastCol).getValues().some(function (r) { return String(r[ci]) === code && String(r[0]) !== sid; });
}

/**
 * 시트가 값을 멋대로 바꾸지 않게 한다.
 *  - '2-3', '2026-12-24' 같은 문자열이 날짜·숫자로 바뀌는 것을 막고
 *  - 자유응답이 '='로 시작해 수식으로 실행되는 것을 막는다.
 * 앞에 붙인 작은따옴표(')는 시트에 보이지 않고 값을 텍스트로 고정한다.
 */
function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  var s = typeof v === 'string' ? v : JSON.stringify(v);
  if (/^[=+\-@]/.test(s) || /^[\d][\d\s.:\/\-]*$/.test(s)) return "'" + s;
  return s;
}

/* ───────────── 원본 JSON (Drive) ───────────── */

function rawFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('RAW_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* 지워졌으면 새로 만든다 */ } }
  var f = DriveApp.createFolder(RAW_FOLDER_NAME);
  props.setProperty('RAW_FOLDER_ID', f.getId());
  return f;
}

function saveRaw_(code, sid, raw) {
  var folder = rawFolder_();
  var name = code + '_' + sid + '.json';
  var it = folder.getFilesByName(name);
  if (it.hasNext()) { it.next().setContent(raw); return; }
  folder.createFile(name, raw, 'application/json');
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
