// D20 판정 모듈 (기획서 4장, 9-2, 12-2 기준)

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

/**
 * 이점/불리점을 하나의 굴림 방식으로 정리한다. (기획서 9-2)
 * 원인이 여러 개여도 주사위는 최대 2개, 이점과 불리점이 같이 있으면 상쇄.
 */
export function resolveRollMode(advantage, disadvantage) {
  if (advantage && !disadvantage) return 'advantage';
  if (disadvantage && !advantage) return 'disadvantage';
  return 'normal';
}

/**
 * D20을 굴린다.
 * 보통은 1개, 이점/불리점은 항상 2개를 굴려 난수 소비량을 일정하게 유지한다.
 */
export function rollD20(rng, mode = 'normal') {
  if (mode === 'normal') {
    const roll = rng.int(1, 20);
    return { mode, rolls: [roll], natural: roll };
  }
  const a = rng.int(1, 20);
  const b = rng.int(1, 20);
  const natural = mode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
  return { mode, rolls: [a, b], natural };
}

/**
 * D20 판정 (기획서 4-2)
 * 최종 판정값 = D20 + 능력치 보정 + 컨디션 보정 + 상황 보정
 * 최종 판정값 >= 난이도(DC) 이면 성공
 *
 * @param {object} p
 * @param {object} p.rng 난수 생성기
 * @param {number} p.ability 판정에 쓰는 능력치 수치 (1~20)
 * @param {number} p.dc 난이도
 * @param {boolean} [p.advantage] 이점 여부
 * @param {boolean} [p.disadvantage] 불리점 여부
 * @param {string} [p.condition] 컨디션 ('veryGood' | 'good' | 'normal' | 'bad' | 'veryBad')
 * @param {number} [p.situation] 기타 상황 보정치
 */
export function check({
  rng,
  ability,
  dc,
  advantage = false,
  disadvantage = false,
  condition = 'normal',
  situation = 0,
}) {
  if (!Number.isFinite(dc)) throw new Error('난이도(dc)가 필요합니다.');
  const mode = resolveRollMode(advantage, disadvantage);
  const dice = rollD20(rng, mode);
  const abilityMod = abilityModifier(ability);
  const conditionMod = conditionModifier(condition);
  const total = dice.natural + abilityMod + conditionMod + situation;

  return {
    mode,
    rolls: dice.rolls,
    natural: dice.natural,
    abilityMod,
    conditionMod,
    situationMod: situation,
    total,
    dc,
    success: total >= dc,
  };
}