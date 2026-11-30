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

var SHEET_NAMES = ['sessions', 'participants', 'trials', 'events', 'ping'];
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
  return { ok: true, sheet: ss.getName(), at: now };
}

function save_(b) {
  if (!b.sid || !b.code || !b.participant) throw new Error('missing_fields');
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var now = new Date().toISOString();
  var sessions = sheet_(ss, 'sessions');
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
  return { ok: true, sid: b.sid, rev: b.rev, participants: np, trials: nt, events: ne, raw: raw, dupCode: dupCode, at: now };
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
