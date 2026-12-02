/*
 * 구독 해지 실험 웹사이트 설정 (5조)
 * 실험 전에 이 파일만 수정하면 된다. 수정 후 브라우저를 새로고침한다.
 */
window.STUDY_CONFIG = {
  STUDY_ID: 'HAS5-cancel-2026',

  // 조건 순서: 4개 조건으로 만들 수 있는 24가지(4!) 순서 전부(교수님 피드백 2026-12-02).
  // 24가지는 균형 라틴방격 6개(묶음 A~F)로 정확히 나뉜다. 묶음 하나(4가지 순서) 안에서
  //   - 각 조건이 1~4번째 자리에 한 번씩 나오고
  //   - 모든 조건쌍이 앞뒤로 한 번씩 이어진다(이월 효과 균형).
  // 시트는 묶음 하나를 다 쓴 뒤 다음 묶음으로 넘어가며, 24명까지는 같은 순서를 두 번 배정하지 않는다.
  // 그래서 참가자가 4의 배수(20명, 24명 …)면 자리·이월 균형이 정확히 맞고, 24명이면 24가지 순서를 한 번씩 쓴다.
  // 묶음 A(A1~A4)는 기존 라틴방격 A~D와 같다. apps-script/Code.gs의 ORDER_BLOCKS와 이름이 같아야 한다.
  ORDERS: {
    A1: [1, 2, 4, 3], A2: [2, 3, 1, 4], A3: [3, 4, 2, 1], A4: [4, 1, 3, 2],
    B1: [1, 2, 3, 4], B2: [2, 4, 1, 3], B3: [3, 1, 4, 2], B4: [4, 3, 2, 1],
    C1: [1, 3, 2, 4], C2: [2, 1, 4, 3], C3: [3, 4, 1, 2], C4: [4, 2, 3, 1],
    D1: [1, 3, 4, 2], D2: [2, 4, 3, 1], D3: [3, 2, 1, 4], D4: [4, 1, 2, 3],
    E1: [1, 4, 2, 3], E2: [2, 1, 3, 4], E3: [3, 2, 4, 1], E4: [4, 3, 1, 2],
    F1: [1, 4, 3, 2], F2: [2, 3, 4, 1], F3: [3, 1, 2, 4], F4: [4, 2, 1, 3],
  },

  // 가상 서비스 표기값 (기획안 9.2)
  SERVICE: {
    name: 'StreamOn',
    plan: '스탠다드',
    price: 13500,
    card: '1234',
    adPlanName: '광고형 스탠다드',
    adPlanPrice: 7000,
    pauseMaxMonths: 3,
    // 이메일·회원 가입일은 수치 세트(NUMBER_SETS)마다 따로 정한다.
  },

  // 수치 세트: 시행 순번(1~4번째 과업)마다 다른 계정으로 진행해 이해도 문항의 정답을 외우지 못하게 한다.
  // 해지 규칙은 모든 세트에서 같다(결제 기간이 끝날 때까지 이용). 바뀌는 것은 계정 정보와 결제일뿐이다.
  // billingOffsetDays = 실험 당일로부터 다음 결제일까지의 일수(구독 기간 중간에 해지하는 상황). 마지막 이용일 = 다음 결제일 - 1일.
  // joinedYM = 회원 가입 연월. 가입일의 '일'은 결제일의 '일'과 맞춘다(매달 가입한 날짜에 결제되는 구조).
  NUMBER_SETS: [
    { id: 'N1', billingOffsetDays: 25, joinedYM: '2025-03', email: 'member01@streamon.example' },
    { id: 'N2', billingOffsetDays: 12, joinedYM: '2024-11', email: 'member02@streamon.example' },
    { id: 'N3', billingOffsetDays: 19, joinedYM: '2025-07', email: 'member03@streamon.example' },
    { id: 'N4', billingOffsetDays: 28, joinedYM: '2024-05', email: 'member04@streamon.example' },
  ],
  // 'by_trial' = 시행 순번별로 위 세트를 차례로 사용 (권장) / 'fixed' = 모든 시행에서 N1 사용
  NUMBER_SET_MODE: 'by_trial',
  // 날짜 기준일. null이면 실험 당일 날짜를 사용. 고정하려면 '2026-11-29' 형식으로 입력.
  BASE_DATE: null,

  // U1(이용 가능 기간) 문항 선택지 형식
  // 'date'     = 실제 날짜 선택지 (검토 의견 반영, 권장)
  // 'abstract' = 「설문 문항 최종」 원문 선택지 ("현재 결제 기간의 마지막 날까지" 등)
  // 두 형식 모두 저장 코드는 today / last_day / billing_day / plus_month / unknown 으로 같다.
  U1_FORMAT: 'date',
  // U1에 '다음 결제일 당일까지' 오답 보기를 넣을지(팀 확정 2026-12-01). 정답(결제일 전날)과 하루 차이라 화면을 읽어야 구분된다.
  // 예비실험에서 정답률이 절반 미만이면 false로 바꿔 원래 3개 날짜 보기로 돌아간다(HANDOFF 6.2-②).
  U1_BILLING_DAY: true,

  // 본 과업 전에 설문 조작 연습 화면을 보여줄지 여부
  PRACTICE: true,

  // 참가자 1명이 끝났을 때 데이터 파일(JSON + trials CSV) 내려받기
  // 'fallback' = 백업 폴더 저장이 안 됐을 때만 / true = 항상 / false = 내려받지 않음
  AUTO_DOWNLOAD_ON_FINISH: 'fallback',

  // Google 시트 자동 저장. 사이트를 연 모든 PC가 따로 설정하지 않아도 이 시트로 보낸다.
  // SHEETS_ENDPOINT = Apps Script 웹앱 주소(/exec). SHEETS_KEY = apps-script/Code.gs의 DEFAULT_STUDY_KEY와 같은 값.
  // 이 값들은 공개 사이트에 그대로 보인다. 시트는 데이터를 돌려주지 않고, 남의 기록을 덮어쓸 수 없게 되어 있다(Code.gs 참고).
  SHEETS_ENDPOINT: 'https://script.google.com/macros/s/AKfycbwxTtinoXl3kwSRHoRccfB62JJ2p0ZT7UmM-dISfp5p0cFu0mQHKqJd1Tf1uCIOXr0/exec',
  SHEETS_KEY: '13a7bf2477bbcf53',
  // false = 로컬 시험(file://, localhost)에서는 위 시트로 보내지 않음. 실제 시트에 시험 데이터가 섞이지 않게 한다.
  SHEETS_ON_LOCAL: false,
  // 본실험 시작 시각(시트 초기화 시각, 2026-12-02). 이보다 먼저 만든 기록은 개발·시험 기록으로 보고
  //   - 시트로 보내지 않고(자동 재전송·이어하기·다시 저장 모두 막음)
  //   - CSV 내보내기와 analysis/ 스크립트(합치기·분석)에서 뺀다. 전체 JSON에는 남는다.
  MAIN_START: '2026-12-02T13:26:20+09:00',

  // 참가자 코드 자동 생성 형식: P01, P02 ...
  CODE_PREFIX: 'P',
  CODE_DIGITS: 2,
};
