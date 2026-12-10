// 레벨과 경험치 (기획서 6장)

import { CAREER_RULES as C } from '../data/rules.js';

export const MAX_LEVEL = 20;

/** 해당 레벨에 도달하는 데 필요한 누적 경험치 (레벨 1은 0) */
export function expForLevel(level) {
  if (level <= 1) return 0;
  return Math.round(C.exp.levelBase * Math.pow(level - 1, C.exp.levelPow));
}

/** 경험치를 더하고 레벨업을 처리한다. 올라간 레벨 목록과 새로 얻은 자유 포인트를 돌려준다. */
export function addExp(player, amount) {
  player.exp += Math.max(0, Math.round(amount));
  const gained = [];
  let points = 0;
  while (player.level < MAX_LEVEL && player.exp >= expForLevel(player.level + 1)) {
    player.level++;
    gained.push(player.level);
    if (C.exp.freePointLevels.includes(player.level)) {
      player.freePoints++;
      points++;
    }
  }
  return { levels: gained, points };
}

/** 다음 레벨까지의 진행도 {current, need, ratio}. 만렙이면 ratio 1 */
export function levelProgress(player) {
  if (player.level >= MAX_LEVEL) return { current: 0, need: 0, ratio: 1 };
  const base = expForLevel(player.level);
  const next = expForLevel(player.level + 1);
  return { current: player.exp - base, need: next - base, ratio: (player.exp - base) / (next - base) };
}

/** 자유 포인트로 능력치를 1 올린다. 잠재력과 20을 넘을 수 없다. */
export function spendFreePoint(player, abilityId) {
  if (!(abilityId in player.abilities)) throw new Error(`알 수 없는 능력치: ${abilityId}`);
  if (player.freePoints <= 0) throw new Error('자유 포인트가 없습니다.');
  if (player.abilities[abilityId] >= Math.min(20, player.potentials[abilityId])) throw new Error('이 능력치는 더 올릴 수 없습니다.');
  player.abilities[abilityId]++;
  player.freePoints--;
}
