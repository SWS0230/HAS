#!/usr/bin/env python3
"""최종 연구 계획안 9장의 분석을 그대로 돌리는 스크립트.

입력: merge_sessions.py가 만든 data/merged/trials.csv, participants.csv
출력: data/analysis/ 아래 CSV와 요약 보고서(report.md)

  descriptives.csv  지표 × 조건 기술통계(n, 평균, 표준편차, 중앙값, 사분위, 최소·최대)
  omnibus.csv       4조건 전체 검정. 연속·순서형 = Friedman(+ Kendall's W), 이분형 = Cochran Q
                    p_holm: 수용도(A1)는 H1 주 검정이라 단독, 나머지 지표는 하나의 비교군으로 Holm 보정(계획안 9.2)
  pairwise.csv      6개 쌍 비교. 연속·순서형 = Wilcoxon 부호순위, 이분형 = McNemar(정확 검정)
                    p_holm: 지표마다 6개 쌍 p값에 Holm 보정. 효과 크기 = 대응 순위이연 상관 r_rb
                    ci_low·ci_high: 평균 차이(이분형은 비율 차이)의 95% 부트스트랩 구간(참가자 재추출 5000회, 백분위수,
                    결과가 매번 같도록 시드 고정). 표본이 작으면 실제보다 좁게 나올 수 있어 참고용으로 쓴다(계획안 9.2 '가능한 경우')
  duplicates.csv    코드 중복(같은 코드, 다른 세션) 목록과 처리 결과
  drops.csv         9.3 두드러진 감소 구간(인접 조건, 수용도·만족도) + 만족도 집중 탐색 분석
  discomfort.csv    9.4 조건별 가장 불편했던 화면(D1) 빈도·비율, 화면별 통합 비율(노출 횟수 분모)
  necessity.csv     9.5 화면별 필요성(N1) 빈도·비율과 잠정 판정(필요성 높음/낮음)
  distribution.csv  9.1 응답 분포: 수용도·만족도·SEQ(1~7점), 이해도(0~2점)의 조건별 점수별 응답 수·비율
  screen_specific.csv 9.1 일부 조건에만 있는 화면의 체류 시간·대안 선택·재확인 취소·사유 변경(그 화면이 있는 조건만, 기술통계)
  missing.csv       9.3 결측·미완료: 조건별 기록·완료·미완료 수와 미완료 이유, 지표별로 네 조건이 다 없어 빠진 참가자
  linkage.csv       9.6 정량·정성 연결: 6개 쌍마다 참가자별 수용도 변화 방향(감소·유지·상승)과 그 참가자의
                    불편 화면·이유(D1·D2), 두 조건 사이에 추가된 화면의 필요성 응답(N1·N2), 인터뷰 메모
  report.md         위 결과 요약

분석 원칙(계획안 9.1~9.3)
  - 지표마다 네 조건 값이 모두 있는 참가자만 쓴다(유효 대응 자료, 계획안 9.3). 전체 검정, 6개 쌍 비교, 9.3 감소 구간,
    기술통계 모두 같은 참가자 집합으로 계산한다. 유효 표본 수(n)와 결측으로 빠진 참가자 수(n_all - n)를 모든 표에 적는다.
  - 참가자 단위는 세션 ID(sid)다. 같은 참가자 코드를 서로 다른 세션이 쓰면(코드 중복) 응답이 섞이지 않도록 기본으로 그 코드를
    분석에서 빼고 duplicates.csv에 적는다. 어느 세션을 쓸지 정한 뒤 --exclude <sid 앞 8자리>로 하나를 빼거나,
    둘 다 다른 참가자가 맞으면 --allow-dup-codes로 둘 다 쓴다.
  - 완료 시간(total_time_ms, flow_time_ms)은 완료한 시행(completed = 1)만 쓴다. 미완료율은 completed로 따로 본다.
  - 조건 번호(C1~C4)로 짝을 짓는다. 과업 순번으로 짝짓지 않는다.
  - 차이는 '앞 조건 - 뒤 조건'이다(예: C1-C2의 차이가 양수면 C2에서 낮아짐).
  - Wilcoxon: 차이가 0인 참가자는 빼고(Wilcox 방식), 남은 표본이 50명 이하이면 동점을 반영한 정확 분포로 p값을 구한다.
    50명을 넘으면 동점 보정 정규 근사를 쓴다.
  - 유의하지 않다는 결과는 차이가 없다는 증거가 아니다. 보조 지표는 탐색적으로 해석한다.

사용법:
  python3 analysis/analyze_plan.py                        # data/merged → data/analysis
  python3 analysis/analyze_plan.py -i 폴더 -o 폴더 --exclude P01,P02
  python3 analysis/analyze_plan.py --self-test           # 통계 함수 자체 점검

참가자 제외: screen_no_experience = 1(구독 경험 없음), withdrawn = 1(사후 설명에서 기록 사용 철회),
created_at이 본실험 시작(docs/config.js MAIN_START) 전인 시험 기록은 자동으로 뺀다. 예비실험 참가자 등은 --exclude로 뺀다
(참가자 코드 또는 세션 ID 앞부분, 쉼표로 구분).
표준 라이브러리만 쓴다(Python 3.8 이상).
"""
import argparse
import csv
import math
import random
import statistics
import sys
import zlib
from collections import Counter, OrderedDict
from itertools import combinations
from pathlib import Path
from datetime import datetime
import re

ROOT = Path(__file__).resolve().parent.parent
CONDS = ["C1", "C2", "C3", "C4"]
PAIRS = list(combinations(CONDS, 2))  # 6개 쌍
ADJ = [("C1", "C2"), ("C2", "C3"), ("C3", "C4")]

# (열, 이름, 종류, 완료 시행만)
METRICS = [
    ("A1", "사용자 수용도", "ordinal", False),
    ("S1", "절차 만족도", "ordinal", False),
    ("S2", "지각된 난이도(SEQ, 높을수록 쉬움)", "ordinal", False),
    ("U_score", "이해도(0~2)", "ordinal", False),
    ("flow_time_ms", "해지 흐름 시간(ms, 구독 해지하기~완료)", "continuous", True),
    ("total_time_ms", "전체 완료 시간(ms, 홈~완료)", "continuous", True),
    ("clicks_total", "클릭 수", "continuous", False),
    ("back_total", "되돌아가기 수", "continuous", False),
    ("completed", "완료 여부", "binary", False),
    ("U1_correct", "U1 정답(이용 가능 기간)", "binary", False),
    ("U2_correct", "U2 정답(다음 결제 여부)", "binary", False),
]
PRIMARY = "A1"
D1_LABEL = {"find": "해지 메뉴 찾기", "reason": "해지 사유 선택", "offers": "유지 대안 제시", "summary": "해지 결과 요약", "confirm": "재확인 팝업", "none": "불편했던 화면 없음"}
N_SCREENS = [("reason", "해지 사유 선택"), ("offers", "유지 대안 제시"), ("confirm", "재확인 팝업")]


# ───────────────────────── 통계 함수 ─────────────────────────

def _gammq(a, x):
    """정규화 상부 불완전 감마 Q(a, x) (Numerical Recipes 방식)."""
    if x <= 0:
        return 1.0
    gln = math.lgamma(a)
    if x < a + 1:  # 급수
        ap, s, d = a, 1.0 / a, 1.0 / a
        for _ in range(1000):
            ap += 1
            d *= x / ap
            s += d
            if abs(d) < abs(s) * 1e-15:
                break
        return max(0.0, 1.0 - s * math.exp(-x + a * math.log(x) - gln))
    b = x + 1 - a  # 연분수
    c, d = 1e300, 1.0 / b
    h = d
    for i in range(1, 1000):
        an = -i * (i - a)
        b += 2
        d = an * d + b
        d = 1e-300 if abs(d) < 1e-300 else d
        c = b + an / c
        c = 1e-300 if abs(c) < 1e-300 else c
        d = 1.0 / d
        de = d * c
        h *= de
        if abs(de - 1) < 1e-15:
            break
    return math.exp(-x + a * math.log(x) - gln) * h


def chi2_sf(x, df):
    return _gammq(df / 2.0, x / 2.0)


def norm_sf(z):
    return 0.5 * math.erfc(z / math.sqrt(2))


def rankdata(vals):
    """평균 순위(동점은 순위 평균)."""
    order = sorted(range(len(vals)), key=lambda i: vals[i])
    ranks = [0.0] * len(vals)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and vals[order[j + 1]] == vals[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2.0 + 1
        i = j + 1
    return ranks


def friedman(rows):
    """rows: 참가자별 [C1, C2, C3, C4] 값. 동점 보정 Friedman 카이제곱(scipy.stats.friedmanchisquare와 같음)."""
    n, k = len(rows), len(rows[0])
    if n < 2:
        return None
    rsum = [0.0] * k
    ties = 0.0
    for r in rows:
        rk = rankdata(r)
        for j in range(k):
            rsum[j] += rk[j]
        for t in Counter(r).values():
            ties += t ** 3 - t
    chi = 12.0 / (n * k * (k + 1)) * sum(s * s for s in rsum) - 3.0 * n * (k + 1)
    corr = 1 - ties / (n * k * (k * k - 1))
    if corr <= 0:
        return {"stat": float("nan"), "df": k - 1, "p": float("nan"), "W": float("nan"), "note": "모든 참가자가 네 조건에 같은 값"}
    chi /= corr
    return {"stat": chi, "df": k - 1, "p": chi2_sf(chi, k - 1), "W": chi / (n * (k - 1)), "note": ""}


def wilcoxon(x, y, exact_max=50, method="auto"):
    """대응 표본 Wilcoxon 부호순위 검정(양측). 차이 = x - y. 0 차이는 제외(Wilcox).
    정확 분포: 동점 순위를 2배 정수로 바꿔 부호 배치의 모든 경우를 동적 계획법으로 센다(조건부 정확 검정)."""
    d = [a - b for a, b in zip(x, y)]
    nz = [v for v in d if v != 0]
    n = len(nz)
    out = {"n_pairs": len(d), "n_nonzero": n, "n_dec": sum(1 for v in d if v > 0), "n_inc": sum(1 for v in d if v < 0), "n_tie": len(d) - n}
    if n == 0:
        out.update({"W_plus": 0.0, "W_minus": 0.0, "T": 0.0, "p": 1.0, "r_rb": 0.0, "method": "차이 없음"})
        return out
    rk = rankdata([abs(v) for v in nz])
    wp = sum(r for r, v in zip(rk, nz) if v > 0)
    wm = sum(r for r, v in zip(rk, nz) if v < 0)
    T = min(wp, wm)
    use_exact = method == "exact" or (method == "auto" and n <= exact_max)
    if use_exact:
        ir = [int(round(2 * r)) for r in rk]  # 평균 순위는 0.5 단위라 2배 하면 정수
        total = sum(ir)
        dist = {0: 1}
        for r in ir:
            nd = dict(dist)
            for s, c in dist.items():
                nd[s + r] = nd.get(s + r, 0) + c
            dist = nd
        t2 = int(round(2 * T))
        tail = sum(c for s, c in dist.items() if s <= t2)
        p = min(1.0, 2.0 * tail / (2 ** n))
        meth = "정확(동점 반영)"
    else:
        mean = n * (n + 1) / 4.0
        tie = sum(t ** 3 - t for t in Counter(rk).values())
        var = n * (n + 1) * (2 * n + 1) / 24.0 - tie / 48.0
        z = (T - mean) / math.sqrt(var) if var > 0 else 0.0
        p = min(1.0, 2.0 * norm_sf(abs(z)))
        meth = "정규 근사(동점 보정)"
    out.update({"W_plus": wp, "W_minus": wm, "T": T, "p": p, "r_rb": (wp - wm) / (wp + wm), "method": meth})
    return out


def cochran_q(rows):
    """rows: 참가자별 [0/1 × 4]."""
    k = len(rows[0])
    C = [sum(r[j] for r in rows) for j in range(k)]
    R = [sum(r) for r in rows]
    N = sum(R)
    den = k * N - sum(x * x for x in R)
    if den == 0:
        return {"stat": float("nan"), "df": k - 1, "p": float("nan"), "note": "모든 참가자가 네 조건에서 같은 결과"}
    Q = (k - 1) * (k * sum(c * c for c in C) - N * N) / den
    return {"stat": Q, "df": k - 1, "p": chi2_sf(Q, k - 1), "note": ""}


def mcnemar_exact(x, y):
    b = sum(1 for a, c in zip(x, y) if a == 1 and c == 0)  # 앞 조건만 1
    c = sum(1 for a, cc in zip(x, y) if a == 0 and cc == 1)  # 뒤 조건만 1
    m = b + c
    if m == 0:
        return {"b": b, "c": c, "p": 1.0}
    tail = sum(math.comb(m, i) for i in range(0, min(b, c) + 1)) / 2 ** m
    return {"b": b, "c": c, "p": min(1.0, 2 * tail)}


def bootstrap_ci(x, y, seed_text, reps=5000, level=0.95):
    """대응 자료의 평균 차이(x - y) 95% 부트스트랩 백분위수 구간. 참가자 단위로 다시 뽑는다. 시드는 지표·쌍 이름으로 고정."""
    d = [a - b for a, b in zip(x, y)]
    n = len(d)
    if n < 2:
        return None, None
    rng = random.Random(zlib.crc32(seed_text.encode("utf-8")))
    means = sorted(sum(d[rng.randrange(n)] for _ in range(n)) / n for _ in range(reps))
    lo = means[int(math.floor((1 - level) / 2 * reps))]
    hi = means[int(math.ceil((1 + level) / 2 * reps)) - 1]
    return lo, hi


def holm(ps):
    """Holm 단계적 보정. NaN은 그대로 두고 나머지만 보정한다."""
    idx = [i for i, p in enumerate(ps) if p == p]
    m = len(idx)
    adj = list(ps)
    run = 0.0
    for rank, i in enumerate(sorted(idx, key=lambda i: ps[i])):
        run = max(run, min(1.0, (m - rank) * ps[i]))
        adj[i] = run
    return adj


def quantile(v, q):
    """선형 보간 분위수(numpy 기본값과 같음)."""
    s = sorted(v)
    if not s:
        return float("nan")
    pos = (len(s) - 1) * q
    lo = int(math.floor(pos))
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


# ───────────────────────── 데이터 ─────────────────────────

def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def unit(r):
    """참가자 단위 키: 세션 ID가 있으면 sid, 없으면(예전 CSV) 참가자 코드."""
    return r.get("sid") or r["participant"]


def main_start():
    """docs/config.js의 MAIN_START(본실험 시작 = 시트 초기화 시각). 이보다 먼저 만든 기록은 시험 기록이다."""
    m = re.search(r"MAIN_START:\s*'([^']+)'", (ROOT / "docs" / "config.js").read_text(encoding="utf-8"))
    return datetime.fromisoformat(m.group(1)) if m else None


def before_main(created_at, start):
    """created_at(ISO, 끝이 Z일 수 있음)이 본실험 시작 전이면 True. 시각이 없으면 판단하지 않는다(False)."""
    if not start or not created_at:
        return False
    try:
        return datetime.fromisoformat(str(created_at).replace("Z", "+00:00")) < start
    except ValueError:
        return False


def label(r):
    return f"{r['participant']}({str(r.get('sid') or '')[:8]})" if r.get("sid") else r["participant"]


def load(indir, exclude, allow_dup=False):
    trials = list(csv.DictReader(open(indir / "trials.csv", encoding="utf-8-sig")))
    parts_path = indir / "participants.csv"
    parts = list(csv.DictReader(open(parts_path, encoding="utf-8-sig"))) if parts_path.exists() else []
    rows = trials + parts

    def hit(r):  # --exclude: 코드가 같거나 sid가 그 문자열로 시작
        return any(x == r["participant"] or (len(x) >= 6 and str(r.get("sid") or "").startswith(x)) for x in exclude)

    drop, why = set(), {}
    for r in rows:
        if hit(r):
            drop.add(unit(r)); why[unit(r)] = (label(r), "--exclude")
    start = main_start()
    for p in parts:
        if before_main(p.get("created_at"), start):
            drop.add(unit(p)); why[unit(p)] = (label(p), "본실험 시작 전 기록")
            continue
        if p.get("screen_no_experience") == "1":
            drop.add(unit(p)); why[unit(p)] = (label(p), "구독 경험 없음")
        if p.get("withdrawn") == "1":
            drop.add(unit(p)); why[unit(p)] = (label(p), "기록 사용 철회")
    # 코드 중복: 같은 참가자 코드에 서로 다른 sid
    sids = {}
    for r in rows:
        sids.setdefault(r["participant"], set()).add(unit(r))
    dups = []
    for code, ss in sorted(sids.items()):
        live = sorted(x for x in ss if x not in drop)
        if len(ss) > 1:
            act = "둘 다 분석(--allow-dup-codes)" if allow_dup else ("해결됨(하나만 남음)" if len(live) <= 1 else "분석에서 뺌(확인 필요)")
            dups.append({"participant": code, "sids": ", ".join(sorted(ss)), "remaining": ", ".join(live), "action": act})
            if not allow_dup and len(live) > 1:
                for x in live:
                    drop.add(x); why[x] = (f"{code}({x[:8]})", "코드 중복")
    # 한 세션 안에서 같은 조건이 두 번 이상 나오면 알린다(보통 생기지 않음)
    seen = Counter((unit(t), t["condition"]) for t in trials)
    for (u, c), n in seen.items():
        if n > 1:
            print(f"  경고: {u[:8]} 세션에 {c} 행이 {n}개 있어요. 마지막 행을 써요.")
    trials = [t for t in trials if unit(t) not in drop]
    parts = [p for p in parts if unit(p) not in drop]
    return trials, parts, [f"{v[0]}: {v[1]}" for k, v in sorted(why.items(), key=lambda kv: kv[1][0])], dups


def wide(trials, col, only_completed):
    """참가자 → {조건: 값}. 같은 참가자·조건이 둘 이상이면 마지막 행을 쓴다."""
    by = OrderedDict()
    for t in trials:
        v = num(t.get(col))
        if only_completed and t.get("completed", "1") not in ("1", "1.0"):
            v = None
        by.setdefault(unit(t), {})[t["condition"]] = v
    return by


def complete_cases(by, conds):
    return [(p, [d[c] for c in conds]) for p, d in by.items() if all(d.get(c) is not None for c in conds)]


def fmt(v, nd=3):
    if v is None or (isinstance(v, float) and v != v):
        return ""
    if isinstance(v, float):
        return f"{v:.{nd}f}"
    return str(v)


def fmtp(v):
    """보고서용 p값 표기: 0.001 미만은 '<0.001'."""
    if v is None or v != v:
        return ""
    return "<0.001" if v < 0.001 else f"{v:.3f}"


def write_csv(path, rows):
    if not rows:
        path.write_text("﻿", encoding="utf-8")
        return
    cols = []
    for r in rows:  # 행마다 열이 다를 수 있다(예: drops.csv의 집중 분석 행). 모든 열을 처음 나온 순서대로 모은다.
        for k in r:
            if k not in cols:
                cols.append(k)
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, lineterminator="\r\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: fmt(r.get(k)) if isinstance(r.get(k), float) else r.get(k, "") for k in cols})


# ───────────────────────── 분석 ─────────────────────────

SCALE = {"A1": range(1, 8), "S1": range(1, 8), "S2": range(1, 8), "U_score": range(0, 3)}


def analyze(trials, parts):
    desc, omni, pair, drops, dist, miss = [], [], [], [], [], []
    for col, name, kind, only_done in METRICS:
        if not any(col in t for t in trials):
            continue
        by = wide(trials, col, only_done)
        n_all = len(by)
        # 계획안 9.3: 전체 검정과 쌍별 비교 모두 '지표별 네 조건의 유효 대응 자료'로 분석한다. 아래 모든 계산이 이 집합을 쓴다.
        cc = complete_cases(by, CONDS)
        rows = [r for _, r in cc]
        lost = [p for p, d in by.items() if not all(d.get(c) is not None for c in CONDS)]
        if lost:
            miss.append({"kind": "지표별 결측", "metric": col, "name": name, "n_all": n_all, "n_missing": len(lost),
                         "detail": ", ".join(f"{str(p)[:8]}(없음: {'·'.join(c for c in CONDS if by[p].get(c) is None)})" for p in lost)})
        if col in SCALE:  # 9.1 응답 분포(기술통계와 같은 참가자 집합)
            for j, c in enumerate(CONDS):
                cnt = Counter(int(r[j]) for r in rows)
                for v in SCALE[col]:
                    dist.append({"metric": col, "name": name, "condition": c, "value": v, "count": cnt.get(v, 0),
                                 "share": cnt.get(v, 0) / len(rows) if rows else None, "n": len(rows)})
        for j, c in enumerate(CONDS):
            v = [r[j] for r in rows]
            n_avail = sum(1 for d in by.values() if d.get(c) is not None)
            desc.append({"metric": col, "name": name, "condition": c, "n": len(v), "n_available": n_avail, "n_all": n_all,
                         "mean": statistics.mean(v) if v else None, "sd": statistics.stdev(v) if len(v) > 1 else None,
                         "median": statistics.median(v) if v else None, "q1": quantile(v, 0.25) if v else None,
                         "q3": quantile(v, 0.75) if v else None, "min": min(v) if v else None, "max": max(v) if v else None})
        if kind == "binary":
            res = cochran_q([[int(x) for x in r] for r in rows]) if len(rows) >= 2 else None
            test = "Cochran Q"
        else:
            res = friedman(rows) if len(rows) >= 2 else None
            test = "Friedman"
        omni.append({"metric": col, "name": name, "test": test, "n": len(rows), "n_all": n_all, "n_missing": n_all - len(rows),
                     "stat": res["stat"] if res else None, "df": res["df"] if res else None,
                     "p": res["p"] if res else None, "kendall_W": (res or {}).get("W"),
                     "note": (res or {}).get("note", "표본 부족")})
        prs = []
        for a, b in PAIRS:
            ia, ib = CONDS.index(a), CONDS.index(b)
            x, y = [r[ia] for r in rows], [r[ib] for r in rows]
            row = {"metric": col, "name": name, "pair": f"{a}-{b}", "n": len(x)}
            if kind == "binary":
                m = mcnemar_exact([int(v) for v in x], [int(v) for v in y]) if x else {"b": 0, "c": 0, "p": None}
                lo, hi = bootstrap_ci(x, y, f"{col}|{a}-{b}") if x else (None, None)
                row.update({"test": "McNemar(정확)", "rate_first": statistics.mean(x) if x else None, "rate_second": statistics.mean(y) if y else None,
                            "rate_diff": statistics.mean(x) - statistics.mean(y) if x else None, "ci_low": lo, "ci_high": hi,
                            "only_first": m["b"], "only_second": m["c"], "p": m["p"]})
            else:
                dd = [p - q for p, q in zip(x, y)]
                w = wilcoxon(x, y) if x else None
                row.update({"test": "Wilcoxon 부호순위", "median_first": statistics.median(x) if x else None, "median_second": statistics.median(y) if y else None,
                            "mean_diff": statistics.mean(dd) if dd else None, "median_diff": statistics.median(dd) if dd else None,
                            "n_decrease": w["n_dec"] if w else 0, "n_increase": w["n_inc"] if w else 0, "n_same": w["n_tie"] if w else 0,
                            "T": w["T"] if w else None, "p": w["p"] if w else None, "r_rb": w["r_rb"] if w else None, "p_method": w["method"] if w else ""})
                lo, hi = bootstrap_ci(x, y, f"{col}|{a}-{b}") if x else (None, None)
                row.update({"ci_low": lo, "ci_high": hi})
            prs.append(row)
        adj = holm([r["p"] if r["p"] is not None else float("nan") for r in prs])
        for r, q in zip(prs, adj):
            r["p_holm"] = q
        pair += prs
        # 9.3 두드러진 감소 구간: 수용도·만족도
        if col in ("A1", "S1"):
            for a, b in ADJ:
                d = [r[CONDS.index(a)] - r[CONDS.index(b)] for r in rows]
                if not d:
                    continue
                med, share = statistics.median(d), sum(1 for v in d if v > 0) / len(d)
                drops.append({"metric": col, "name": name, "segment": f"{a}→{b}", "n": len(d), "median_decrease": med,
                              "mean_decrease": statistics.mean(d), "share_decreased": share,
                              "notable_drop": "예" if med >= 1 and share >= 0.5 else "아니오"})
            # 만족도 집중 탐색 분석(계획안 9.3 둘째 단락). 수용도에도 같은 방식으로 참고 계산한다.
            cc4 = cc
            if cc4:
                tot = [r[0] - r[3] for _, r in cc4]
                seg = {f"{a}→{b}": statistics.mean([r[CONDS.index(a)] - r[CONDS.index(b)] for _, r in cc4]) for a, b in ADJ}
                cond_ok = statistics.median(tot) >= 1 and statistics.mean(tot) > 0 and all(v >= 0 for v in seg.values())
                row = {"metric": col, "name": name, "segment": "집중 분석(C1→C4)", "n": len(tot), "median_decrease": statistics.median(tot),
                       "mean_decrease": statistics.mean(tot), "share_decreased": sum(1 for v in tot if v > 0) / len(tot),
                       "notable_drop": "조건 충족" if cond_ok else "조건 불충족(방향·크기만 보고)"}
                for k, v in seg.items():
                    row["share_of_total_" + k] = (v / statistics.mean(tot)) if cond_ok else None
                row["concentrated_segment"] = ", ".join(k for k, v in seg.items() if cond_ok and v / statistics.mean(tot) >= 0.5)
                drops.append(row)
    # 보정: 주 검정(A1)은 단독, 나머지 전체 검정은 하나의 비교군
    sec = [r for r in omni if r["metric"] != PRIMARY]
    for r, q in zip(sec, holm([r["p"] if r["p"] is not None else float("nan") for r in sec])):
        r["p_holm"] = q
        r["family"] = "보조 지표(탐색)"
    for r in omni:
        if r["metric"] == PRIMARY:
            r["p_holm"] = r["p"]
            r["family"] = "H1 주 검정"
    return desc, omni, pair, drops, dist, miss


# 9.1: 모든 조건에 있지 않은 화면의 지표. (열, 이름, 해당 조건, 완료 시행만)
SCREEN_SPECIFIC = [
    ("dwell_reason_ms", "해지 사유 선택 체류 시간(ms)", ["C2", "C3", "C4"], True),
    ("reason_changes", "사유 선택을 바꾼 횟수", ["C2", "C3", "C4"], False),
    ("dwell_offers_ms", "유지 대안 제시 체류 시간(ms)", ["C3", "C4"], True),
    ("dwell_popup_pause_ms", "일시정지 안내 팝업 체류 시간(ms)", ["C3", "C4"], True),
    ("dwell_popup_plan_ms", "요금제 변경 안내 팝업 체류 시간(ms)", ["C3", "C4"], True),
    ("alt_open_pause", "대안 선택: 일시정지 알아보기 클릭 수", ["C3", "C4"], False),
    ("alt_open_plan", "대안 선택: 요금제 변경 알아보기 클릭 수", ["C3", "C4"], False),
    ("dwell_confirm_ms", "재확인 팝업 체류 시간(ms)", ["C4"], True),
    ("confirm_cancel", "재확인 취소 수", ["C4"], False),
]


def screen_specific(trials):
    """해당 화면이 있는 조건에서만 기술통계(검정 안 함). 분석 대상 참가자의 시행을 조건별로 모두 쓴다."""
    out = []
    for col, name, conds, only_done in SCREEN_SPECIFIC:
        for c in conds:
            v = [num(t.get(col)) for t in trials if t["condition"] == c and (not only_done or t.get("completed", "1") in ("1", "1.0"))]
            v = [x for x in v if x is not None]
            out.append({"metric": col, "name": name, "condition": c, "n": len(v),
                        "mean": statistics.mean(v) if v else None, "sd": statistics.stdev(v) if len(v) > 1 else None,
                        "median": statistics.median(v) if v else None, "q1": quantile(v, 0.25) if v else None, "q3": quantile(v, 0.75) if v else None,
                        "min": min(v) if v else None, "max": max(v) if v else None,
                        "n_any": sum(1 for x in v if x > 0), "share_any": sum(1 for x in v if x > 0) / len(v) if v else None})
    return out


def incomplete(trials, parts):
    """9.3: 조건별 기록·완료·미완료 수와 이유. 미완료율은 기록된 모든 시행을 분모로 한다."""
    units = {unit(p) for p in parts} | {unit(t) for t in trials}
    out = []
    for c in CONDS:
        ts = [t for t in trials if t["condition"] == c]
        inc = [t for t in ts if t.get("completed") in ("0", "0.0")]
        why = Counter((t.get("incomplete_reason") or "이유 없음").strip() for t in inc)
        out.append({"kind": "조건별 미완료", "condition": c, "n_units": len(units), "n_trials": len(ts),
                    "n_not_recorded": len(units) - len({unit(t) for t in ts}),
                    "n_completed": len(ts) - len(inc), "n_incomplete": len(inc), "incomplete_rate": len(inc) / len(ts) if ts else None,
                    "n_no_survey": sum(1 for t in ts if t.get("A1") in (None, "")),
                    "detail": "; ".join(f"{k} ({v})" for k, v in why.most_common())})
    return out


# 9.6: 두 조건 사이에 추가되는 화면(누적 구성)
ADDED = {"C1": [], "C2": ["reason"], "C3": ["reason", "offers"], "C4": ["reason", "offers", "confirm"]}


def linkage(trials, parts):
    """6개 쌍마다 참가자별 수용도 변화 방향과 그 참가자의 정성 응답을 한 줄로 묶는다(통계 검정 없음, 사례 해석용)."""
    by_t = {}
    for t in trials:
        by_t.setdefault(unit(t), {})[t["condition"]] = t
    by_p = {unit(p): p for p in parts}
    out = []
    for a, b in PAIRS:
        added = [k for k in ADDED[b] if k not in ADDED[a]]
        for u, d in by_t.items():
            ta, tb = d.get(a), d.get(b)
            xa, xb = num((ta or {}).get("A1")), num((tb or {}).get("A1"))
            if xa is None or xb is None:
                continue
            diff = xa - xb
            p = by_p.get(u, {})
            row = {"pair": f"{a}-{b}", "participant": (ta or tb)["participant"], "sid8": str(u)[:8],
                   "direction": "감소" if diff > 0 else "상승" if diff < 0 else "유지",
                   "A1_first": xa, "A1_second": xb, "A1_diff": diff,
                   "S1_first": num(ta.get("S1")), "S1_second": num(tb.get("S1")),
                   "trial_first": ta.get("trial"), "trial_second": tb.get("trial"),
                   "D1_first": D1_LABEL.get(ta.get("D1"), ta.get("D1") or ""), "D2_first": ta.get("D2") or "",
                   "D1_second": D1_LABEL.get(tb.get("D1"), tb.get("D1") or ""), "D2_second": tb.get("D2") or "",
                   "added_screens": ", ".join(dict(N_SCREENS)[k] for k in added)}
            for k, _ in N_SCREENS:  # 두 조건 사이에 추가된 화면만 채운다(필요성 응답 / 이유 / 개선 의견)
                row[f"N_{k}"] = " / ".join(x for x in (p.get(f"N1_{k}", ""), p.get(f"N2_{k}", ""), p.get(f"N3_{k}", "")) if x) if k in added else ""
            row["interview_probe"] = p.get("interview_probe", "")
            row["interview_I2"] = p.get("interview_I2", "")
            row["interview_I1"] = p.get("interview_I1", "")
            out.append(row)
    order = {"감소": 0, "유지": 1, "상승": 2}
    out.sort(key=lambda r: ([f"{a}-{b}" for a, b in PAIRS].index(r["pair"]), order[r["direction"]], -r["A1_diff"] if r["direction"] == "감소" else r["A1_diff"]))
    return out


def discomfort(trials):
    rows, expo, pick = [], Counter(), Counter()
    for c in CONDS:
        ts = [t for t in trials if t["condition"] == c and t.get("D1")]
        cnt = Counter(t["D1"] for t in ts)
        opts = []
        for t in ts:
            for o in (t.get("D1_options") or "").split("|") + ["none"]:
                if o and o not in opts:
                    opts.append(o)
        for o in opts:
            rows.append({"condition": c, "screen": o, "label": D1_LABEL.get(o, o), "n_trials": len(ts), "chosen": cnt.get(o, 0),
                         "share": cnt.get(o, 0) / len(ts) if ts else None})
        for t in ts:
            for o in (t.get("D1_options") or "").split("|"):
                if o:
                    expo[o] += 1
            pick[t["D1"]] += 1
    for o in ["find", "reason", "offers", "summary", "confirm"]:
        if expo[o]:
            rows.append({"condition": "전체(노출 대비)", "screen": o, "label": D1_LABEL[o], "n_trials": expo[o], "chosen": pick[o], "share": pick[o] / expo[o]})
    return rows


def necessity(parts):
    rows = []
    for k, label in N_SCREENS:
        v = [p.get(f"N1_{k}") for p in parts if p.get(f"N1_{k}")]
        n = len(v)
        c = Counter(v)
        need, rev, un = c.get("need", 0), c.get("revise", 0), c.get("unnecessary", 0)
        high = n and (need + rev) / n > 0.5
        low = n and un / n >= 0.5
        rows.append({"screen": k, "label": label, "n": n, "need": need, "revise": rev, "unnecessary": un,
                     "share_need": need / n if n else None, "share_revise": rev / n if n else None, "share_unnecessary": un / n if n else None,
                     "provisional": "필요성 높음" if high else "필요성 낮음" if low else "판정 보류" if n else ""})
    return rows


def report(out, desc, omni, pair, drops, disc, nec, n_part, dropped, dups, inc=(), miss=(), link=()):
    L = ["# 최종 연구 계획안 9장 분석 결과", "", f"- 분석 참가자: {n_part}명(세션 기준)" + (f" · 제외 {len(dropped)}명: {'; '.join(dropped)}" if dropped else ""),
         "- 모든 검정·비교·기술통계는 지표마다 네 조건 값이 모두 있는 참가자(유효 대응 자료)로 계산했다. 표의 n이 그 수다(계획안 9.3).",
         "- 차이 = 앞 조건 - 뒤 조건. 양수면 뒤 조건에서 낮아짐. r_rb = 대응 순위이연 상관(-1~1).",
         "- 유의하지 않음은 차이가 없다는 뜻이 아니다. 보조 지표는 탐색적으로 해석한다.", "", "## 4조건 전체 검정", "",
         "| 지표 | 검정 | n (결측 제외) | 통계량 | p | p(Holm) | 비교군 | Kendall's W |", "|---|---|---|---|---|---|---|---|"]
    for r in omni:
        mtxt = f" ({r['n_missing']}명 제외)" if r.get("n_missing") else ""
        L.append(f"| {r['name']} | {r['test']} | {r['n']}{mtxt} | {fmt(r['stat'], 2)} | {fmtp(r['p'])} | {fmtp(r.get('p_holm'))} | {r.get('family', '')} | {fmt(r.get('kendall_W'))} |")
    L += ["", "## 조건별 중앙값 (평균)", "", "| 지표 | " + " | ".join(CONDS) + " |", "|---|" + "---|" * 4]
    by = OrderedDict()
    for d in desc:
        by.setdefault(d["name"], {})[d["condition"]] = d
    for name, d in by.items():
        L.append(f"| {name} | " + " | ".join(f"{fmt(d[c]['median'], 2)} ({fmt(d[c]['mean'], 2)}, n={d[c]['n']})" if c in d else "" for c in CONDS) + " |")
    L += ["", "## 6개 쌍 비교 (수용도)", "", "| 쌍 | n | 중앙값 차이 | 평균 차이 [95% 부트스트랩] | 감소/증가/같음 | p | p(Holm) | r_rb |", "|---|---|---|---|---|---|---|---|"]
    for r in pair:
        if r["metric"] == PRIMARY:
            ci = f" [{fmt(r.get('ci_low'), 2)}, {fmt(r.get('ci_high'), 2)}]" if r.get("ci_low") is not None else ""
            L.append(f"| {r['pair']} | {r['n']} | {fmt(r.get('median_diff'), 2)} | {fmt(r.get('mean_diff'), 2)}{ci} | {r.get('n_decrease')}/{r.get('n_increase')}/{r.get('n_same')} | {fmtp(r['p'])} | {fmtp(r['p_holm'])} | {fmt(r.get('r_rb'), 2)} |")
    L += ["", "다른 지표의 쌍별 결과는 `pairwise.csv`에 있다. 점수별 응답 분포는 `distribution.csv`에 있다.",
          "수용도가 감소·유지·상승한 참가자별 불편 이유·필요성 응답·인터뷰 메모는 `linkage.csv`에 쌍별로 정리했다(9.6, 사례 해석용·검정 안 함)."]
    L += ["", "## 결측·미완료 (9.3)", "", "| 조건 | 기록된 시행 | 기록 없음 | 완료 | 미완료 | 미완료율 | 미완료 이유 |", "|---|---|---|---|---|---|---|"]
    for r in inc:
        L.append(f"| {r['condition']} | {r['n_trials']} | {r['n_not_recorded']} | {r['n_completed']} | {r['n_incomplete']} | {fmt(r['incomplete_rate'], 2)} | {r['detail'] or '-'} |")
    if miss:
        L += ["", "지표별로 네 조건 값이 다 있지 않아 빠진 참가자:", ""]
        for r in miss:
            L.append(f"- {r['name']}: {r['n_missing']}명 ({r['detail']})")
    L += ["", "일부 조건에만 있는 화면의 체류 시간·대안 선택·재확인 취소는 `screen_specific.csv`에 해당 조건만 기술통계로 정리했다(9.1, 검정 안 함).",
          "", "## 두드러진 감소 구간 (9.3)", "",
          "| 지표 | 구간 | n | 감소량 중앙값 | 감소한 비율 | 판정 |", "|---|---|---|---|---|---|"]
    for r in drops:
        L.append(f"| {r['name']} | {r['segment']} | {r['n']} | {fmt(r['median_decrease'], 2)} | {fmt(r['share_decreased'], 2)} | {r['notable_drop']}{(' · 집중: ' + r['concentrated_segment']) if r.get('concentrated_segment') else ''} |")
    L += ["", "## 화면별 필요성 (9.5, 잠정 기준)", "", "| 화면 | n | 필요 | 수정하면 필요 | 불필요 | 잠정 판정 |", "|---|---|---|---|---|---|"]
    for r in nec:
        L.append(f"| {r['label']} | {r['n']} | {fmt(r['share_need'], 2)} | {fmt(r['share_revise'], 2)} | {fmt(r['share_unnecessary'], 2)} | {r['provisional']} |")
    L += ["", "## 가장 불편했던 화면 (9.4, 노출 대비)", "", "| 화면 | 노출 시행 | 선택 | 비율 |", "|---|---|---|---|"]
    for r in disc:
        if r["condition"] == "전체(노출 대비)":
            L.append(f"| {r['label']} | {r['n_trials']} | {r['chosen']} | {fmt(r['share'], 2)} |")
    L += ["", "조건별 빈도는 `discomfort.csv`에 있다. 자유응답(D2, N2·N3)의 유형 분류는 사람이 한다(9.4·9.6)."]
    if dups:
        L += ["", "## 코드 중복 (같은 코드, 다른 세션)", "", "| 코드 | 세션 | 처리 |", "|---|---|---|"]
        for d in dups:
            L.append(f"| {d['participant']} | {d['sids']} | {d['action']} |")
    (out / "report.md").write_text("\n".join(L) + "\n", encoding="utf-8")


def self_test():
    import random
    random.seed(1)
    # Holm
    assert [round(v, 6) for v in holm([0.01, 0.04, 0.03, 0.2])] == [0.04, 0.09, 0.09, 0.2]
    # Wilcoxon 정확 분포 = 부호 전수 조사 (동점 포함)
    from itertools import product
    for _ in range(30):
        n = random.randint(3, 10)
        x = [random.randint(1, 7) for _ in range(n)]
        y = [random.randint(1, 7) for _ in range(n)]
        w = wilcoxon(x, y, method="exact")
        nz = [a - b for a, b in zip(x, y) if a != b]
        if not nz:
            continue
        rk = rankdata([abs(v) for v in nz])
        T = min(sum(r for r, v in zip(rk, nz) if v > 0), sum(r for r, v in zip(rk, nz) if v < 0))
        cnt = sum(1 for s in product([0, 1], repeat=len(nz)) if sum(r for r, b in zip(rk, s) if b) <= T + 1e-9)
        assert abs(w["p"] - min(1.0, 2 * cnt / 2 ** len(nz))) < 1e-12
    # Cochran Q (k=2)는 연속성 보정 없는 McNemar 카이제곱과 같다
    rows = [[1, 0]] * 7 + [[0, 1]] * 2 + [[1, 1]] * 5 + [[0, 0]] * 3
    q = cochran_q(rows)
    assert abs(q["stat"] - (7 - 2) ** 2 / 9) < 1e-12
    # 카이제곱 꼬리 확률 df=3 닫힌 식
    for x in [0.5, 2.0, 7.81, 15.0]:
        ref = math.erfc(math.sqrt(x / 2)) + math.sqrt(2 * x / math.pi) * math.exp(-x / 2)
        assert abs(chi2_sf(x, 3) - ref) < 1e-10, (x, chi2_sf(x, 3), ref)
    # 부트스트랩 구간: 차이가 모두 같으면 구간도 그 값, 같은 입력이면 같은 결과(시드 고정), 평균을 포함
    assert bootstrap_ci([3, 4, 5], [1, 2, 3], "t") == (2.0, 2.0)
    xs, ys = [random.randint(1, 7) for _ in range(20)], [random.randint(1, 7) for _ in range(20)]
    lo, hi = bootstrap_ci(xs, ys, "t2")
    md = statistics.mean(a - b for a, b in zip(xs, ys))
    assert lo <= md <= hi and (lo, hi) == bootstrap_ci(xs, ys, "t2")
    print("self-test OK")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-i", "--input", default=str(ROOT / "data" / "merged"), help="trials.csv·participants.csv 폴더 (기본: data/merged)")
    ap.add_argument("-o", "--out", default=str(ROOT / "data" / "analysis"), help="출력 폴더 (기본: data/analysis)")
    ap.add_argument("--exclude", default="", help="분석에서 뺄 참가자 코드 또는 세션 ID 앞부분(6자 이상), 쉼표로 구분")
    ap.add_argument("--allow-dup-codes", action="store_true", help="같은 코드의 다른 세션을 서로 다른 참가자로 보고 모두 분석")
    ap.add_argument("--self-test", action="store_true", help="통계 함수 자체 점검만 실행")
    a = ap.parse_args()
    if a.self_test:
        self_test()
        return
    indir = Path(a.input)
    if not (indir / "trials.csv").exists():
        sys.exit(f"{indir / 'trials.csv'}가 없어요. 먼저 python3 analysis/merge_sessions.py를 실행해 주세요.")
    trials, parts, dropped, dups = load(indir, [x.strip() for x in a.exclude.split(",") if x.strip()], a.allow_dup_codes)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    desc, omni, pair, drops, dist, miss = analyze(trials, parts)
    disc, nec = discomfort(trials), necessity(parts)
    inc, spec, link = incomplete(trials, parts), screen_specific(trials), linkage(trials, parts)
    for name, rows in [("descriptives", desc), ("omnibus", omni), ("pairwise", pair), ("drops", drops), ("discomfort", disc), ("necessity", nec),
                       ("duplicates", dups), ("distribution", dist), ("screen_specific", spec), ("missing", inc + miss), ("linkage", link)]:
        write_csv(out / f"{name}.csv", rows)
    n_part = len({unit(t) for t in trials})
    report(out, desc, omni, pair, drops, disc, nec, n_part, dropped, dups, inc, miss, link)
    print(f"참가자 {n_part}명 분석 → {out} (report.md 먼저 보기)")
    for d in dups:
        print(f"  코드 중복 {d['participant']}: {d['sids']} → {d['action']}")
    for r in omni:
        if r["n"] < n_part:
            print(f"  참고: {r['name']}는 네 조건 값이 모두 있는 {r['n']}명만 분석(전체 검정·쌍별 비교·기술통계 공통)")


if __name__ == "__main__":
    main()
