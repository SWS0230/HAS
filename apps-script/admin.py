#!/usr/bin/env python3
"""진행자 컴퓨터에서 Google 시트(Apps Script 웹앱)에 관리 요청을 보낸다.

  python3 apps-script/admin.py status           # 지금 시트 상태(탭별 행 수, 기록된 코드·상태, 다음 번호, Drive 파일 수)
  python3 apps-script/admin.py reset --yes      # 본실험 시작 전 초기화(resetAssignments와 같음)

reset이 하는 일(아무것도 지우지 않는다):
  - 코드 번호·순서 배정을 처음으로(다음 참가자 P01, 24가지 새 바퀴)
  - assign·sessions·participants·trials·events 탭을 '이름_old_날짜시각'으로 보관하고 빈 탭을 새로 만듦
  - Drive HAS_raw_backup 폴더의 JSON 파일을 그 안의 'old_날짜시각' 폴더로 옮김

필요한 것
  - 웹앱 주소와 저장 키: docs/config.js에서 읽는다.
  - 관리자 키: 레포 폴더의 .admin_key 파일(공개 레포에 올라가지 않음, .gitignore) 또는 환경 변수 HAS_ADMIN_KEY.
    Apps Script 편집기에서 setupAdminKey를 한 번 실행하면 로그에 키가 나온다.
표준 라이브러리만 쓴다.
"""
import argparse
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def config():
    js = (ROOT / "docs" / "config.js").read_text(encoding="utf-8")
    get = lambda k: (re.search(rf"{k}:\s*'([^']*)'", js) or [None, ""])[1]
    return get("SHEETS_ENDPOINT"), get("SHEETS_KEY"), get("STUDY_ID")


def admin_key():
    k = os.environ.get("HAS_ADMIN_KEY", "").strip()
    f = ROOT / ".admin_key"
    if not k and f.exists():
        k = f.read_text(encoding="utf-8").strip()
    if not k:
        sys.exit("관리자 키가 없어요. Apps Script 편집기에서 setupAdminKey를 실행하고, 로그의 키를 레포 폴더의 .admin_key 파일에 저장해 주세요.")
    return k


def call(endpoint, body):
    req = urllib.request.Request(endpoint, data=json.dumps(body).encode("utf-8"), headers={"Content-Type": "text/plain;charset=utf-8"})
    with urllib.request.urlopen(req, timeout=60) as r:  # Apps Script는 302로 결과 주소를 돌려준다. urllib가 따라간다.
        return json.loads(r.read().decode("utf-8"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=["status", "reset"])
    ap.add_argument("--yes", action="store_true", help="reset 확인")
    ap.add_argument("--endpoint", help="웹앱 주소(기본: docs/config.js의 SHEETS_ENDPOINT)")
    a = ap.parse_args()
    endpoint, key, study = config()
    endpoint = a.endpoint or endpoint
    base = {"key": key, "study": study, "adminKey": admin_key()}

    st = call(endpoint, {**base, "action": "admin_status"})
    if not st.get("ok"):
        sys.exit(f"상태 확인 실패: {st.get('error')}" + (" (Apps Script를 최신 Code.gs로 다시 배포했는지 확인)" if st.get("error") == "unknown_action" else ""))
    print(f"스크립트 {st['version']} · 다음 번호 P{st['codeSeq'] + 1:02d} · 이번 바퀴 남은 순서 {st['ordersLeft']}가지 · Drive 원본 파일 {st['rawFiles']}개")
    print("탭별 행 수: " + ", ".join(f"{k} {v}" for k, v in st["rows"].items()))
    print("기록된 세션: " + (", ".join(st["sessions"]) if st["sessions"] else "없음"))
    if a.command == "status":
        return
    if not a.yes:
        sys.exit("초기화하려면 --yes를 붙여 다시 실행해 주세요.")
    r = call(endpoint, {**base, "action": "admin_reset", "confirm": "RESET_FOR_MAIN"})
    if not r.get("ok"):
        sys.exit(f"초기화 실패: {r.get('error')}")
    print(f"초기화 완료 · 보관 이름 _old_{r['stamp']} · 보관한 행: " + ", ".join(f"{k} {v}" for k, v in r["archivedRows"].items())
          + f" · Drive 파일 {r['movedFiles']}개를 old_{r['stamp']} 폴더로 옮김")
    after = call(endpoint, {**base, "action": "admin_status"})
    print(f"확인: 다음 번호 P{after['codeSeq'] + 1:02d}, 남은 순서 {after['ordersLeft'] or 24}가지(새 바퀴), 기록된 세션 {len(after['sessions'])}개, Drive 원본 파일 {after['rawFiles']}개")


if __name__ == "__main__":
    main()
