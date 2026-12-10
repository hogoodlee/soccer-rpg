// 팀 내 역할 계산 (순수 함수): 선수의 핵심 능력치 평균과 팀 요구 수준을 비교한다.

import { CAREER_RULES as C } from '../data/rules.js';
import { POSITIONS } from '../data/positions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 선수의 포지션 주요·핵심 능력치 평균 */
export function overallOf(player) {
  const pos = POSITIONS[player.position];
  const ids = [...new Set([...pos.primaryAbilities, ...pos.coreAbilities])];
  return ids.reduce((s, id) => s + player.abilities[id], 0) / ids.length;
}

/** 팀 전력 → 요구하는 핵심 능력치 평균 (유소년 팀은 더 낮다) */
export function teamNeedFor(rating, youth) {
  return C.need.base + (rating - C.need.baseRating) * C.need.perRating + (youth ? C.need.youthDelta : 0);
}

/** 출전 확률 {diff, start, bench}: start 선발, bench 후보(교체 투입), 나머지는 명단 제외 */
export function roleChances(player, rating, youth) {
  const diff = overallOf(player) - teamNeedFor(rating, youth);
  const start = clamp(0.5 + diff * C.role.startSlope, 0, 1);
  const bench = clamp(C.role.benchBase + (diff + 1.5) * C.role.benchSlope, C.role.benchMin, C.role.benchMax);
  return { diff, start, bench: (1 - start) * bench };
}
