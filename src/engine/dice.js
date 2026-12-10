// D20 판정 모듈 (기획서 4장, 9-2, 12-2 기준)

import { MATCH_RULES } from '../data/rules.js';

/** 능력치 수치 → D20 보정치 (기획서 4-1) */
export function abilityModifier(value) {
  if (!Number.isInteger(value) || value < 1 || value > 20) {
    throw new Error(`능력치는 1~20 정수여야 합니다: ${value}`);
  }
  if (value <= 2) return -2; // 형편없음
  if (value <= 6) return -1; // 기초적임
  if (value <= 10) return 0; // 평균적임
  if (value <= 14) return 1; // 숙련됨
  if (value <= 18) return 2; // 수준급
  return 3; // 세계적
}

/** 능력치 수치 → 수준 이름 (기획서 4-1) */
export function abilityLevelName(value) {
  if (value <= 2) return '형편없음';
  if (value <= 6) return '기초적임';
  if (value <= 10) return '평균적임';
  if (value <= 14) return '숙련됨';
  if (value <= 18) return '수준급';
  return '세계적';
}

/** 컨디션 → 판정 보정 (기획서 12-2) */
export const CONDITION_MODIFIERS = {
  veryGood: 1, // 매우 좋음
  good: 0, // 좋음
  normal: 0, // 보통
  bad: -1, // 나쁨
  veryBad: -2, // 매우 나쁨
};

export function conditionModifier(condition) {
  if (!(condition in CONDITION_MODIFIERS)) {
    throw new Error(`알 수 없는 컨디션: ${condition}`);
  }
  return CONDITION_MODIFIERS[condition];
}

/** D20을 굴린다. (난수 1회 소비) */
export function rollD20(rng) {
  return { natural: rng.int(1, 20) };
}

/**
 * D20 판정 (기획서 4-2)
 * 최종 판정값 = D20 + 능력치 보정 + 컨디션 보정 + 상황 보정(보조 능력치·포지션·상대·상황 카드 등의 합)
 * 최종 판정값 >= 난이도(DC) 이면 성공
 */
export function check({ rng, ability, dc, condition = 'normal', situation = 0 }) {
  if (!Number.isFinite(dc)) throw new Error('난이도(dc)가 필요합니다.');
  const { natural } = rollD20(rng);
  const abilityMod = abilityModifier(ability);
  const conditionMod = conditionModifier(condition);
  const total = natural + abilityMod + conditionMod + situation;
  return { natural, abilityMod, conditionMod, situationMod: situation, total, dc, success: total >= dc };
}

/**
 * 극단 규칙(임시)을 적용한 최종 성공 여부.
 * 자연 주사위가 criticalSuccess면 무조건 성공, criticalFail이면 무조건 실패.
 */
export function judge(roll, rules = MATCH_RULES) {
  if (roll.natural === rules.criticalSuccess) return { success: true, critical: 'success' };
  if (roll.natural === rules.criticalFail) return { success: false, critical: 'fail' };
  return { success: roll.success, critical: null };
}

/** 주어진 조건에서 judge()가 성공을 돌려줄 정확한 확률 (0~1). 화면의 "성공 확률"에 쓴다. */
export function successChance({ ability, dc, condition = 'normal', situation = 0 }, rules = MATCH_RULES) {
  const bonus = abilityModifier(ability) + conditionModifier(condition) + situation;
  let ok = 0;
  for (let n = 1; n <= 20; n++) {
    if (n === rules.criticalSuccess || (n !== rules.criticalFail && n + bonus >= dc)) ok++;
  }
  return ok / 20;
}
