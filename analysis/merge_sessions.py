#!/usr/bin/env python3
"""참가자별 실험 기록(JSON)을 합쳐 분석용 CSV 3개를 만든다.

입력: 웹사이트가 내려받게 한 JSON 파일들. 아래 두 형식을 모두 읽는다.
  - 참가자 1명 파일: P01_session.json (실험 종료 시 자동 다운로드)
  - 전체 파일: all_sessions_*.json (진행자 화면의 '전체 JSON')

출력: 웹사이트 진행자 화면의 내보내기와 같은 열 구성
  - trials.csv        참가자 × 시행 1행 (A1·S1·S2·U1·U2·U_score·D1·D2, 완료 여부·시간·클릭·체류)
  - participants.csv  참가자 1행 (사전 설문 P1~P5, 최종 설문 N1~N4·P6)
  - events.csv        모든 클릭·화면 이벤트

사용법:
  python3 analysis/merge_sessions.py                    # data/raw/*.json → data/merged/
  python3 analysis/merge_sessions.py 파일1.json 폴더 ... -o 출력폴더

본실험 시작(docs/config.js의 MAIN_START, 시트 초기화) 전에 만든 기록은 시험 기록이라 건너뛴다(--include-pre-main으로 포함).
같은 세션(sid)이 여러 파일에 있으면(브라우저 백업, Drive 원본 등) 하나만 쓴다: 완료된 기록, 그다음 더 많이 저장된(rev) 기록.
서로 다른 세션이 같은 참가자 코드를 쓰면 둘 다 남기고 경고한다(코드는 시트가 발급하므로 보통 생기지 않음).
모든 CSV에 세션 ID(sid) 열이 있으므로, 같은 코드라도 sid로 구분된다. analyze_plan.py는 sid를 참가자 단위로 쓴다.
표준 라이브러리만 쓴다.
"""
import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
N_SCREENS = ["reason", "offers", "confirm"]


def main_start():
    """docs/config.js의 MAIN_START(본실험 시작 = 시트 초기화 시각). 이보다 먼저 만든 기록은 시험 기록이다."""
    import re
    from datetime import datetime
    m = re.search(r"MAIN_START:\s*'([^']+)'", (ROOT / "docs" / "config.js").read_text(encoding="utf-8"))
    return datetime.fromisoformat(m.group(1)) if m else None


def before_main(created_at, start):
    """created_at(ISO, 끝이 Z일 수 있음)이 본실험 시작 전이면 True. 시각이 없으면 판단하지 않는다(False)."""
    from datetime import datetime
    if not start or not created_at:
        return False
    try:
        return datetime.fromisoformat(str(created_at).replace("Z", "+00:00")) < start
    except ValueError:
        return False


def load_sessions(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, dict) and "sessions" in data:  # 전체 JSON
        return list(data["sessions"].values())
    if isinstance(data, dict) and "trials" in data:  # 참가자 1명
        return [data]
    if isinstance(data, list):
        return [s for s in data if isinstance(s, dict) and "trials" in s]
    raise ValueError(f"알 수 없는 형식: {path}")


def pick(a, b):
    """같은 코드의 두 기록 중 분석에 쓸 것을 고른다."""
    def key(s):
        return (s.get("status") == "completed", s.get("rev") or 0, s.get("completedAt") or "", len(s.get("trials", [])))
    return a if key(a) >= key(b) else b


def trial_rows(sessions):
    out = []
    for s in sessions:
        for t in s.get("trials", []):
            if not t.get("metrics"):
                continue
            row = {
                "participant": s["code"], "sid": s.get("sid"), "order_group": s.get("order"), "trial": t["index"],
                "condition": f"C{t['condition']}", "number_set": t.get("numberSet"), "today": t.get("today"),
                "billing_date": t.get("billingDate"), "last_day": t.get("lastDay"),
                "restarts": t.get("restarts") or 0, "started_at": t.get("startedAt"),
            }
            row.update(t["metrics"])
            row.update(t.get("survey") or {})
            out.append(row)
    return out


def participant_rows(sessions):
    out = []
    for s in sessions:
        p, f = s.get("pre") or {}, s.get("final") or {}
        scr = s.get("screening")
        r = {
            "participant": s["code"], "sid": s.get("sid"), "order_group": s.get("order"),
            "order_seq": "-".join(f"C{c}" for c in s.get("orderSeq", [])),
            "order_assignment": s.get("orderAssignment"), "status": s.get("status"),
            "created_at": s.get("createdAt"), "completed_at": s.get("completedAt") or "",
            "P1_age": p.get("P1", ""), "P2_gender": p.get("P2", ""), "P3_subs": p.get("P3", ""), "P3_1_past_subs": p.get("P3_1", ""),
            "P4_cancels": p.get("P4", ""), "P5_discomfort": p.get("P5", ""),
            # P6은 2026-12-01부터 최종 설문 마지막에 묻는다(final.P6). 그 전 기록은 사전 설문(pre.P6)에 있다.
            "P6_seen": "|".join(f.get("P6") or p.get("P6") or []),
            "P6_asked": "after" if f.get("P6") else ("before" if p.get("P6") else ""),
            "screen_no_experience": int(bool(scr.get("no_subscription_experience"))) if scr else "",
        }
        for k in N_SCREENS:
            x = f.get(k) or {}
            r[f"N1_{k}"], r[f"N2_{k}"], r[f"N3_{k}"] = x.get("N1", ""), x.get("N2", ""), x.get("N3", "")
        r["N4"] = f.get("N4", "")
        # 최종 인터뷰(진행자 메모)와 사후 설명, 기록 사용 철회(2026-12-02~)
        iv = s.get("interview") or {}
        r["interview_probe"] = iv.get("probe", "")
        for k in ("I1", "I2", "I3", "I4", "I5"):
            r[f"interview_{k}"] = iv.get(k, "")
        r["interview_at"] = s.get("interviewAt") or ""
        r["debriefed_at"] = s.get("debriefAt") or ""
        r["withdrawn"] = 1 if s.get("withdrawnAt") else 0
        out.append(r)
    return out


def event_rows(sessions):
    out = []
    for s in sessions:
        for t in s.get("trials", []):
            for e in t.get("events", []):
                rest = {k: v for k, v in e.items() if k not in ("t", "ts", "type", "screen", "overlay")}
                out.append({
                    "participant": s["code"], "sid": s.get("sid"), "trial": t["index"], "condition": f"C{t['condition']}",
                    "t_ms": e.get("t"), "ts": e.get("ts"), "type": e.get("type"), "screen": e.get("screen"),
                    "overlay": e.get("overlay"), "detail": json.dumps(rest, ensure_ascii=False, separators=(",", ":")),
                })
    return out


def write_csv(path, rows):
    cols = []
    for r in rows:
        for k in r:
            if k not in cols:
                cols.append(k)
    # utf-8-sig: Excel에서 한글이 깨지지 않도록 BOM을 넣는다(웹사이트 내보내기와 동일).
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore", lineterminator="\r\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: ("" if r.get(k) is None else r.get(k)) for k in cols})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="*", help="JSON 파일 또는 폴더 (기본: data/raw)")
    ap.add_argument("-o", "--out", default=str(ROOT / "data" / "merged"), help="출력 폴더 (기본: data/merged)")
    ap.add_argument("--include-pre-main", action="store_true", help="본실험 시작 전 시험 기록도 포함")
    args = ap.parse_args()
    start = None if args.include_pre_main else main_start()
    skipped = set()

    files = []
    for x in args.inputs or [str(ROOT / "data" / "raw")]:
        p = Path(x)
        files += sorted(p.glob("*.json")) if p.is_dir() else [p]
    if not files:
        sys.exit("JSON 파일을 찾지 못했어요. data/raw/에 넣거나 경로를 지정해 주세요.")

    by_sid = {}
    for f in files:
        for s in load_sessions(f):
            if s.get("preview"):
                continue
            if before_main(s.get("createdAt"), start):
                skipped.add(s.get("sid") or s.get("code"))
                continue
            k = s.get("sid") or ("code:" + str(s.get("code")))
            by_sid[k] = pick(by_sid[k], s) if k in by_sid else s
    if skipped:
        print(f"본실험 시작({start.isoformat()}) 전 시험 기록 {len(skipped)}개 세션을 건너뛰었어요(--include-pre-main으로 포함).")
    sessions = sorted(by_sid.values(), key=lambda s: (str(s.get("code")), s.get("createdAt") or ""))
    codes = {}
    for s in sessions:
        codes.setdefault(s.get("code"), []).append(s)
    for code, group in codes.items():
        if len(group) > 1:
            print(f"경고: 서로 다른 세션 {len(group)}개가 같은 코드 {code}를 써요. 둘 다 남겼어요(sid 열로 구분). sid: " + ", ".join(str(g.get('sid'))[:8] for g in group))
            print("      analyze_plan.py는 이 코드를 기본으로 분석에서 빼요. 어느 세션을 쓸지 정한 뒤 --exclude <sid 앞 8자리>로 하나를 빼거나 --allow-dup-codes를 쓰세요.")

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    trials = trial_rows(sessions)
    write_csv(out / "trials.csv", trials)
    write_csv(out / "participants.csv", participant_rows(sessions))
    write_csv(out / "events.csv", event_rows(sessions))

    print(f"참가자 {len(sessions)}명, 시행 {len(trials)}건 → {out}")
    for s in sessions:
        notes = []
        if s.get("status") != "completed":
            notes.append(f"미완료(status={s.get('status')})")
        done = sum(1 for t in s.get("trials", []) if t.get("metrics"))
        if done != len(s.get("orderSeq", [])):
            notes.append(f"완료 시행 {done}/{len(s.get('orderSeq', []))}")
        if any((t.get("restarts") or 0) > 0 for t in s.get("trials", [])):
            notes.append("재시작한 시행 있음")
        miss = [t["index"] for t in s.get("trials", []) if t.get("metrics") and t["metrics"].get("completed") == 0]
        if miss:
            notes.append("완료하지 못한 시행 " + ",".join(map(str, miss)))
        if s.get("screening", {}).get("no_subscription_experience"):
            notes.append("구독 경험 없음(제외 대상)")
        if notes:
            print(f"  확인 필요 {s['code']}: " + ", ".join(notes))


if __name__ == "__main__":
    main()
