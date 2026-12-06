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