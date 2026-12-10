// 선수 생성 규칙 수치 — 밸런싱할 때 이 파일만 고치면 된다.

/** 초기 능력치 규칙 (기획서 5장) */
export const INITIAL_RULES = {
  totalSum: 140, // 첫 시작 능력치 총합
  skilledCount: [2, 3], // 숙련됨 주요 능력치 개수 (신인: 2~3개)
  skilledRange: [11, 13], // 숙련됨 (신인이므로 초기 상한 13, 14는 성장으로 도달)
  averageRange: [7, 10], // 평균적임 (주요 능력치 정확히 1개)
  baseRange: [3, 6], // 기초적임 (나머지 능력치)
  mismatchRange: [1, 3], // 포지션과 맞지 않는 능력치
  poorRange: [1, 2], // 형편없음 (맞지 않는 능력치 중 일부는 반드시 이 범위)
  minPoorCount: 2, // 형편없음으로 고정할 능력치 최소 개수
  coreWeight: 1.5, // 보조 능력치의 배분 가중치
  mismatchWeight: 0.5, // 맞지 않는 능력치의 배분 가중치
};

/** 체형·키·몸무게에 따른 배분 가중치 (기획서 5-2) */
export const BODY_RULES = {
  tallCm: 182, // 이 이상이면 장신
  shortCm: 170, // 이 이하이면 단신
  heightWeights: {
    tall: { heading: 1.8, jumping: 1.6, strength: 1.3, aerial: 1.6, agility: 0.7, acceleration: 0.7 },
    short: { agility: 1.6, acceleration: 1.6, balance: 1.4, heading: 0.6, jumping: 0.8, aerial: 0.6 },
  },
  bodyTypes: {
    lean: { label: '마른 체형', weights: { pace: 1.3, stamina: 1.2, agility: 1.2, strength: 0.7 } },
    balanced: { label: '보통 체형', weights: {} },
    sturdy: { label: '탄탄한 체형', weights: { strength: 1.6, balance: 1.2, pace: 0.8, acceleration: 0.8 } },
  },
};

/** 잠재력 규칙 (기획서 7장) — 구체 수치는 차후 조정 필요 */
export const POTENTIAL_RULES = {
  tiers: [
    { id: 'low', weight: 15, range: [9, 13] },
    { id: 'average', weight: 45, range: [12, 16] },
    { id: 'high', weight: 30, range: [14, 18] },
    { id: 'elite', weight: 10, range: [16, 20] },
  ],
  mismatchRange: [4, 8], // 포지션과 맞지 않는 능력치의 잠재력 (7-6)
  primaryBonus: 2, // 선택된 주요 능력치(숙련됨/평균적임)의 잠재력 가산
};

/** 입력값 허용 범위 (유소년 시작 기준, 임시 값) */
export const INPUT_RULES = {
  age: { min: 14, max: 18, default: 16 },
  heightCm: { min: 150, max: 205 },
  weightKg: { min: 40, max: 110 },
  feet: ['left', 'right'],
  nameMaxLength: 20,
};

/** 경기 규칙 (기획서 8장) — 수치는 모두 밸런싱 대상 */
export const MATCH_RULES = {
  phases: 18, // 경기당 공격 국면 수 (전·후반 9번씩, 약 5분 간격)
  baseGoalRate: 0.17, // 전력이 같을 때 한 국면이 득점으로 끝날 확률
  goalRateRange: [0.06, 0.4],
  chanceRate: 0.55, // 상대 공격이 슈팅까지 이어질 확률 (골키퍼 상황용)
  homeRating: 55, // 우리 팀 전력
  opponentRating: [45, 65], // 상대 팀 전력 범위
  dcPerRatingGap: 8, // 상대 전력이 8 높을 때마다 판정 보정 -1
  fitBonus: { good: 2, neutral: 0, bad: -2 }, // 포지션 적합성 고정 보정 (0으로 바꾸면 포지션 보정이 사라진다)
  offerCount: 4, // 한 상황에서 제시하는 선택지 수 (풀은 상황마다 6개)
  secondaryCap: 1, // 보조 능력치 보정의 최대 폭(±)
  // 경기 흐름에 따른 긴장 구간: 해당 시각 이후 평점 변동이 커진다
  urgency: { chaseMinute: 70, protectMinute: 75, ratingMul: 1.5 },
  interruptChance: 0.3, // 국면 앞에 경기 중단(반칙·부상·교체 등)이 끼어들 확률
  // 추가시간 = clamp(base + round(경기 중단 가중치 합), 1, max)
  stoppage: { goal: 0.7, base: 1, max: 6, extraPhaseChance: 0.75 },
  baseRating: 6.0, // 경기 평점 기본값
  ratingScale: 0.6, // 선택지별 평점 가감에 곱하는 배율 (신인 평점이 과하게 높아지지 않게)
  ratingRange: [1, 10],
  winBonus: 0.3,
  lossPenalty: -0.2,
  // 극단 규칙: 기획서 4-2에서 "추후 결정"이던 부분의 임시안
  criticalSuccess: 20, // 자연 주사위가 이 값이면 무조건 성공
  criticalFail: 1, // 자연 주사위가 이 값이면 무조건 실패
  criticalRatingBonus: 0.3, // 대성공/대실패 때 평점 가감
  historyLimit: 40, // 저장해 둘 최근 경기 수
  subIn: [55, 78], // 후보로 나선 경기에서 교체 투입되는 시각(분) 범위
  // 감독 교체: 행동이 계속 실패해 평점이 일정 이하로 떨어지면 교체 아웃된다.
  benching: { minActions: 3, ratingDelta: -0.7, failStreak: 4, chance: 0.85, minMinute: 30 },
};

/** 커리어(시간 진행·훈련·성장·시즌) 규칙 — 수치는 모두 밸런싱 대상 */
export const CAREER_RULES = {
  startYear: 2026,
  seasonMonths: [8, 9, 10, 11, 12, 1, 2, 3, 4, 5], // 정규시즌 (6~7월은 프리시즌 및 시즌 평가)
  fixturesPerMonth: 2, // 한 달에 치르는 리그 경기 (훈련 4주 중 2주차·4주차)
  keyMonths: [8, 10, 12, 2, 4, 5], // 이 달의 첫 경기는 직접 플레이할 수 있다. (나머지는 자동 진행)
  youthUntilAge: 18, // 이 나이까지 유소년 팀, 다음 시즌부터 프로
  youthRatingOffset: -10, // 유소년 팀 전력 = 구단 전력 + 이 값
  retire: { askFrom: 33, forcedField: 38, forcedGK: 40 },
  // 팀이 요구하는 핵심 능력치 평균 = needBase + (팀 전력 - needBaseRating) * needPerRating
  need: { base: 11.3, perRating: 0.3, baseRating: 58 },
  // 출전 역할: 선발 확률 = clamp(0.5 + 차이 * startSlope), 아니면 후보 확률 = clamp(benchBase + (차이 + 1.5) * benchSlope)
  role: { startSlope: 0.3, benchBase: 0.55, benchSlope: 0.3, benchMin: 0.05, benchMax: 0.85 },
  fatigue: {
    trainCost: { light: 6, normal: 12, hard: 20 }, // 주간 훈련으로 쌓이는 피로
    weeklyRecovery: 18, // 주간 회복
    matchLoad: 18, // 90분 출전 시 피로 (출전 시간에 비례)
    max: 100,
    conditionAt: [15, 40, 65, 85], // 이 값 미만이면 매우 좋음 / 좋음 / 보통 / 나쁨, 그 이상은 매우 나쁨
    growthMulAt: [[40, 1], [65, 0.8], [85, 0.5], [101, 0.25]], // 피로가 이 값 미만일 때의 성장 배율
  },
  intensity: { light: 0.65, normal: 1, hard: 1.35 }, // 훈련 강도별 성장 시도 배율
  growth: {
    attemptsPerWeek: 0.34, // 나이 배율 1.0일 때 주당 성장 시도 횟수
    // 나이별 성장 배율 (사이 값은 직선으로 이음)
    ageCurve: [[14, 1.1], [16, 1.5], [18, 1.5], [20, 1.25], [22, 1.0], [24, 0.7], [26, 0.45], [28, 0.25], [30, 0.1], [33, 0]],
    gapHalf: 3, // 성공 확률 = 차이 / (차이 + gapHalf)
    focusWeight: 3, // 집중 분야 능력치를 고를 가중치 배율
    relevantWeight: 1.8, // 포지션 주요·핵심 능력치 가중치 배율
    mismatchWeight: 0.25, // 포지션과 맞지 않는 능력치 가중치 배율
    matchBonus: 0.04, // 경기 출전 시간(90분 기준)당 추가 성장 시도 (주당)
    preseasonMul: 1.15,
    moodRange: [0.65, 1.35], // 시즌마다 정해지는 성장 컨디션(숨김 값)
  },
  decline: {
    // 나이가 이 값을 넘으면 매주 (나이 - from) * perYear 번 하락 시도 (최대 max)
    physical: { from: 28, perYear: 0.04, max: 0.4 },
    technical: { from: 31, perYear: 0.025, max: 0.25 },
    mental: { from: 34, perYear: 0.02, max: 0.15 },
    goalkeeper: { from: 33, perYear: 0.03, max: 0.25 },
    successChance: 0.6,
  },
  exp: {
    levelBase: 45, // 레벨 L에 필요한 누적 경험치 = levelBase * (L - 1) ^ levelPow
    levelPow: 1.75,
    weeklyTraining: { light: 2, normal: 3, hard: 4 },
    freePointLevels: [3, 5, 8, 12, 16, 20],
  },
  table: { ppgBase: 1.35, ppgPerRating: 0.05, baseRating: 58, noise: 0.18 }, // 다른 팀의 시즌 승점 시뮬레이션
};
