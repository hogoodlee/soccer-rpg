// 화면 표시용 순수 함수 (DOM과 무관, 테스트 가능)

import { ABILITIES, CATEGORIES } from '../data/abilities.js';
import { POSITIONS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { categoryTotals } from '../engine/player.js';
import { growthOf } from '../engine/growth.js';

/** 능력치 수준 (기획서 4-1). id는 CSS 클래스(t-*)와 연결된다. */
export const TIERS = [
  { id: 'terrible', label: '형편없음', min: 1, max: 2 },
  { id: 'basic', label: '기초적임', min: 3, max: 6 },
  { id: 'average', label: '평균적임', min: 7, max: 10 },
  { id: 'skilled', label: '숙련됨', min: 11, max: 14 },
  { id: 'high', label: '수준급', min: 15, max: 18 },
  { id: 'world', label: '세계적', min: 19, max: 20 },
];

export function tierOf(value) {
  const tier = Number.isInteger(value) ? TIERS.find((t) => value >= t.min && value <= t.max) : undefined;
  if (!tier) throw new Error(`능력치는 1~20 정수여야 합니다: ${value}`);
  return tier;
}

/** 분야별로 묶은 능력치 목록 (표시 순서는 data/abilities.js의 정의 순서) */
export function abilityGroups(player) {
  const totals = categoryTotals(player.abilities);
  return Object.entries(CATEGORIES).map(([id, label]) => ({
    id,
    label,
    total: totals[id],
    rows: ABILITIES.filter((a) => a.category === id).map((a) => ({
      id: a.id,
      name: a.name,
      value: player.abilities[a.id],
      tier: tierOf(player.abilities[a.id]),
      delta: growthOf(player, a.id), // 등록 이후 성장량
    })),
  }));
}

/** +3, -2 처럼 부호를 붙인 정수 */
export function formatSigned(n) {
  return n >= 0 ? `+${n}` : `${n}`;
}

/** 평점 가감: +1.2, -0.4 */
export function formatRatingChange(x) {
  return `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(1)}`;
}

/** 평균 평점 문구 */
export function averageRating(stats) {
  return stats.appearances > 0 ? (stats.ratingSum / stats.appearances).toFixed(1) : '기록 없음';
}

export const FOOT_LABEL = { left: '왼발', right: '오른발' };
export const NATION_LABEL = { KOR: '대한민국' };

export function playerSummary(p) {
  return `${p.age}세, ${p.heightCm}cm, ${p.weightKg}kg, ${FOOT_LABEL[p.preferredFoot] ?? p.preferredFoot}`;
}

export function heightHint(cm) {
  if (cm >= BODY_RULES.tallCm) return '장신입니다. 헤딩과 점프력이 높아지기 쉽고 민첩성은 낮아지기 쉽습니다.';
  if (cm <= BODY_RULES.shortCm) return '단신입니다. 민첩성과 가속력이 높아지기 쉽고 헤딩은 낮아지기 쉽습니다.';
  return '평균 체격입니다. 특별한 쏠림이 없습니다.';
}

const BODY_HINTS = {
  lean: '스피드, 체력, 민첩성이 높아지기 쉽고 힘은 낮아지기 쉽습니다.',
  balanced: '특별한 쏠림이 없습니다.',
  sturdy: '힘과 밸런스가 높아지기 쉽고 스피드, 가속력은 낮아지기 쉽습니다.',
};
export function bodyTypeHint(id) {
  return BODY_HINTS[id] ?? '';
}

/** 포지션 카드에 보여줄 주요 능력치 후보 이름 */
export function positionAbilityNames(positionId) {
  const byId = Object.fromEntries(ABILITIES.map((a) => [a.id, a.name]));
  return POSITIONS[positionId].primaryAbilities.map((id) => byId[id]).join(', ');
}

/** 스타성 등급 (기획서 13-2) */
export function starGrade(star) {
  if (star >= 100) return '시대를 대표하는 슈퍼스타';
  if (star >= 80) return '세계적인 스타';
  if (star >= 60) return '유명 선수';
  if (star >= 40) return '리그 내 주목받는 선수';
  if (star >= 20) return '팀 내 인지도';
  return '인지도 낮음';
}

export function formatSavedAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '알 수 없음';
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const OUTCOME_LABEL = { win: '승', draw: '무', loss: '패' };
export function outcomeLabel(outcome) {
  return OUTCOME_LABEL[outcome] ?? '';
}

/** 0~1 확률을 42% 처럼 표시 */
export function formatPercent(chance) {
  return `${Math.round(chance * 100)}%`;
}

export { formatClock, timelinePos, TIMELINE_MAX } from '../engine/clock.js';

export const halfLabel = (half) => (half === 1 ? '전반' : '후반');
