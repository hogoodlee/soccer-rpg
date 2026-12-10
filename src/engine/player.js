// 선수 생성 (기획서 2장, 5장, 7장)

import { ABILITY_IDS, CATEGORIES, ABILITY_BY_ID } from '../data/abilities.js';
import { POSITIONS } from '../data/positions.js';
import { INITIAL_RULES, BODY_RULES, POTENTIAL_RULES, INPUT_RULES } from '../data/rules.js';
import { allocateToTarget } from './allocate.js';

export const PLAYER_SCHEMA_VERSION = 2;

/** 경기 누적 기록 (기획서 8-5) */
export function emptyStats() {
  return { appearances: 0, starts: 0, minutes: 0, goals: 0, assists: 0, ratingSum: 0 };
}

/** 골키퍼 여부는 별도 저장 없이 포지션에서 암묵적으로 정해진다. (기획서 5-1) */
export function isGoalkeeper(player) {
  return POSITIONS[player.position].isGoalkeeper;
}

/** 키·체형에 따른 능력치별 배분 가중치 (기획서 5-2) */
export function bodyWeight(abilityId, heightCm, bodyType) {
  let w = 1;
  if (heightCm >= BODY_RULES.tallCm) w *= BODY_RULES.heightWeights.tall[abilityId] ?? 1;
  if (heightCm <= BODY_RULES.shortCm) w *= BODY_RULES.heightWeights.short[abilityId] ?? 1;
  w *= BODY_RULES.bodyTypes[bodyType].weights[abilityId] ?? 1;
  return w;
}

function normalizeInput(input) {
  const errors = [];
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > INPUT_RULES.nameMaxLength) {
    errors.push(`이름은 1~${INPUT_RULES.nameMaxLength}자여야 합니다.`);
  }
  if (!(input.position in POSITIONS)) errors.push('알 수 없는 포지션입니다.');
  if (!(input.bodyType in BODY_RULES.bodyTypes)) errors.push('알 수 없는 체형입니다.');
  const { heightCm, weightKg } = input;
  if (!Number.isFinite(heightCm) || heightCm < INPUT_RULES.heightCm.min || heightCm > INPUT_RULES.heightCm.max) {
    errors.push('키가 허용 범위를 벗어났습니다.');
  }
  if (!Number.isFinite(weightKg) || weightKg < INPUT_RULES.weightKg.min || weightKg > INPUT_RULES.weightKg.max) {
    errors.push('몸무게가 허용 범위를 벗어났습니다.');
  }
  const age = input.age ?? INPUT_RULES.age.default;
  if (!Number.isInteger(age) || age < INPUT_RULES.age.min || age > INPUT_RULES.age.max) {
    errors.push('나이가 허용 범위를 벗어났습니다.');
  }
  const preferredFoot = input.preferredFoot ?? 'right';
  if (!INPUT_RULES.feet.includes(preferredFoot)) errors.push('주발은 left 또는 right여야 합니다.');

  if (errors.length > 0) throw new Error(errors.join(' '));
  return {
    name,
    position: input.position,
    bodyType: input.bodyType,
    heightCm,
    weightKg,
    age,
    preferredFoot,
    nationality: input.nationality ?? 'KOR',
  };
}

function pickTier(rng) {
  const tiers = POTENTIAL_RULES.tiers;
  const total = tiers.reduce((sum, t) => sum + t.weight, 0);
  let r = rng.next() * total;
  for (const t of tiers) {
    r -= t.weight;
    if (r < 0) return t;
  }
  return tiers[tiers.length - 1];
}

/**
 * 선수를 생성한다. 모든 랜덤은 전달받은 rng(시드 기반)로만 처리한다.
 * 권장: createRng(deriveSeed(masterSeed, 'playerCreation'))
 */
export function createPlayer(input, rng) {
  const spec = normalizeInput(input);
  const pos = POSITIONS[spec.position];
  const R = INITIAL_RULES;

  // 1) 주요 능력치를 뽑아 일부는 숙련됨(2~3개), 하나는 평균적임으로 (5-1)
  const skilledCount = rng.int(R.skilledCount[0], R.skilledCount[1]);
  const picked = rng.shuffle(pos.primaryAbilities).slice(0, skilledCount + 1);
  const fixed = {};
  for (const id of picked.slice(0, skilledCount)) fixed[id] = rng.int(R.skilledRange[0], R.skilledRange[1]);
  fixed[picked[skilledCount]] = rng.int(R.averageRange[0], R.averageRange[1]);

  // 2) 맞지 않는 능력치 중 일부는 형편없음 범위로 고정
  const poorIds = new Set(rng.shuffle(pos.mismatchAbilities).slice(0, R.minPoorCount));
  const mismatch = new Set(pos.mismatchAbilities);
  const core = new Set(pos.coreAbilities);

  // 3) 나머지 25개 능력치를 합계 140에 맞춰 배분 (체형·키 가중치 반영)
  const slots = [];
  for (const id of ABILITY_IDS) {
    if (id in fixed) continue;
    let range;
    let weight = bodyWeight(id, spec.heightCm, spec.bodyType);
    if (mismatch.has(id)) {
      range = poorIds.has(id) ? R.poorRange : R.mismatchRange;
      weight *= R.mismatchWeight;
    } else {
      range = R.baseRange;
      if (core.has(id)) weight *= R.coreWeight;
    }
    slots.push({ key: id, min: range[0], max: range[1], weight });
  }
  const target = R.totalSum - Object.values(fixed).reduce((a, b) => a + b, 0);
  const rest = allocateToTarget(slots, target, rng);

  const abilities = {};
  for (const id of ABILITY_IDS) abilities[id] = id in fixed ? fixed[id] : rest[id];

  // 4) 잠재력 (포지션과 맞지 않는 능력치는 낮게, 7-6)
  const tier = pickTier(rng);
  const potentials = {};
  for (const id of ABILITY_IDS) {
    let value;
    if (mismatch.has(id)) {
      value = rng.int(POTENTIAL_RULES.mismatchRange[0], POTENTIAL_RULES.mismatchRange[1]);
    } else {
      value = rng.int(tier.range[0], tier.range[1]);
      if (id in fixed) value += POTENTIAL_RULES.primaryBonus;
    }
    potentials[id] = Math.min(20, Math.max(abilities[id], value));
  }

  return {
    schemaVersion: PLAYER_SCHEMA_VERSION,
    // 기본 정보
    name: spec.name,
    age: spec.age,
    nationality: spec.nationality,
    team: null,
    heightCm: spec.heightCm,
    weightKg: spec.weightKg,
    preferredFoot: spec.preferredFoot,
    bodyType: spec.bodyType,
    position: spec.position,
    // 능력 및 성장
    abilities,
    potentials, // 숨김 값: 화면에 직접 표시하지 않는다. (7-1)
    potentialTier: tier.id, // 숨김 값
    initialAbilities: { ...abilities }, // 성장량(+N) 표시의 기준
    level: 1,
    exp: 0,
    freePoints: 0,
    // 상태 (범위는 추후 확정 — 임시 초기값)
    morale: 50,
    confidence: 50,
    starPower: 0,
    condition: 'normal',
    // 커리어 기록
    contract: null,
    salary: 0,
    awards: [],
    transfers: [],
    stats: emptyStats(),
    matchHistory: [],
  };
}

/** 분야별 능력치 합계 */
export function categoryTotals(valuesById) {
  const totals = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, 0]));
  for (const id of ABILITY_IDS) totals[ABILITY_BY_ID[id].category] += valuesById[id];
  return totals;
}

/** 초기 선수가 기획서 규칙을 지키는지 검사한다. 위반 내용을 문자열 배열로 돌려준다. */
export function validateInitialPlayer(player) {
  const errors = [];
  const R = INITIAL_RULES;
  const pos = POSITIONS[player.position];
  if (!pos) return ['알 수 없는 포지션'];

  const inRange = (v, [lo, hi]) => v >= lo && v <= hi;
  let sum = 0;
  for (const id of ABILITY_IDS) {
    const v = player.abilities?.[id];
    const p = player.potentials?.[id];
    if (!Number.isInteger(v) || v < 1 || v > 20) errors.push(`능력치 ${id} 값 오류: ${v}`);
    if (!Number.isInteger(p) || p < 1 || p > 20) errors.push(`잠재력 ${id} 값 오류: ${p}`);
    else if (p < v) errors.push(`잠재력 ${id}(${p})가 능력치(${v})보다 낮음`);
    sum += v ?? 0;
  }
  if (sum !== R.totalSum) errors.push(`능력치 총합 ${sum} (필요 ${R.totalSum})`);

  const primarySet = new Set(pos.primaryAbilities);
  const mismatchSet = new Set(pos.mismatchAbilities);
  let skilled = 0;
  let average = 0;
  let poor = 0;
  for (const id of ABILITY_IDS) {
    const v = player.abilities[id];
    if (mismatchSet.has(id)) {
      if (!inRange(v, R.mismatchRange)) errors.push(`맞지 않는 능력치 ${id}=${v} 범위 위반`);
      if (inRange(v, R.poorRange)) poor++;
    } else if (primarySet.has(id)) {
      if (inRange(v, R.skilledRange)) skilled++;
      else if (inRange(v, R.averageRange)) average++;
      else if (!inRange(v, R.baseRange)) errors.push(`주요 능력치 ${id}=${v} 범위 위반`);
    } else if (!inRange(v, R.baseRange)) {
      errors.push(`일반 능력치 ${id}=${v} 범위 위반`);
    }
  }
  if (skilled < R.skilledCount[0] || skilled > R.skilledCount[1]) {
    errors.push(`숙련됨 주요 능력치가 ${skilled}개 (필요 ${R.skilledCount[0]}~${R.skilledCount[1]}개)`);
  }
  if (average !== 1) errors.push(`평균적임 주요 능력치가 ${average}개 (필요 1개)`);
  if (poor < R.minPoorCount) errors.push(`형편없음 능력치가 ${poor}개 (최소 ${R.minPoorCount}개)`);

  for (const id of mismatchSet) {
    if (player.potentials[id] > POTENTIAL_RULES.mismatchRange[1]) {
      errors.push(`맞지 않는 능력치 ${id}의 잠재력 ${player.potentials[id]}이(가) 너무 높음`);
    }
  }
  return errors;
}
