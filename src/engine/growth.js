// 능력치 성장 기본 도구 (6단계에서 훈련·경기 성장이 이 위에 얹힌다)

import { ABILITY_IDS } from '../data/abilities.js';

/** 등록 당시보다 늘거나 줄어든 양 (화면의 +N 표시) */
export function growthOf(player, id) {
  return player.abilities[id] - (player.initialAbilities?.[id] ?? player.abilities[id]);
}

/** 아직 잠재력과 20 미만이라 더 오를 수 있는 능력치 */
export function growableAbilities(player) {
  return ABILITY_IDS.filter((id) => player.abilities[id] < Math.min(20, player.potentials[id]));
}

/**
 * 능력치를 amount만큼 바꾼다. 오를 때는 잠재력과 20을, 내릴 때는 1을 넘지 않는다.
 * 실제로 바뀐 양을 돌려준다.
 */
export function applyGrowth(player, id, amount) {
  if (!ABILITY_IDS.includes(id)) throw new Error(`알 수 없는 능력치: ${id}`);
  if (!Number.isInteger(amount)) throw new Error('성장량은 정수여야 합니다.');
  const before = player.abilities[id];
  const after = amount >= 0
    ? Math.min(before + amount, Math.min(20, player.potentials[id]))
    : Math.max(before + amount, 1);
  const applied = Math.max(after, amount >= 0 ? before : 1) - before;
  player.abilities[id] = before + applied;
  return applied;
}
