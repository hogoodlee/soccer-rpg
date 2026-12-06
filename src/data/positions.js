// 포지션 정의 (처음에는 4종만 사용, 세분화는 추후)
//
// primaryAbilities : 주요 능력치 후보. 이 중 2개가 뽑혀 하나는 숙련됨, 하나는 평균적임이 된다. (5-1)
// coreAbilities    : 해당 포지션에서 자주 쓰는 보조 능력치. 초기 배분 때 조금 더 높아지기 쉽다.
// mismatchAbilities: 포지션과 맞지 않는 능력치. 초기값과 잠재력이 낮게 설정된다. (5-2, 7-6)

import { GOALKEEPER_ABILITY_IDS } from './abilities.js';

export const POSITIONS = {
  FW: {
    id: 'FW',
    name: '공격수',
    isGoalkeeper: false,
    primaryAbilities: ['finishing', 'shooting', 'pace', 'acceleration', 'dribbling', 'shotPower'],
    coreAbilities: ['ballControl', 'agility', 'positioning', 'composure', 'balance'],
    mismatchAbilities: GOALKEEPER_ABILITY_IDS,
  },
  MF: {
    id: 'MF',
    name: '미드필더',
    isGoalkeeper: false,
    primaryAbilities: ['passing', 'vision', 'ballControl', 'stamina', 'decisions', 'workRate'],
    coreAbilities: ['dribbling', 'tackling', 'positioning', 'composure', 'crossing'],
    mismatchAbilities: GOALKEEPER_ABILITY_IDS,
  },
  DF: {
    id: 'DF',
    name: '수비수',
    isGoalkeeper: false,
    primaryAbilities: ['tackling', 'positioning', 'strength', 'heading', 'jumping', 'decisions'],
    coreAbilities: ['stamina', 'balance', 'composure', 'workRate', 'pace'],
    mismatchAbilities: GOALKEEPER_ABILITY_IDS,
  },
  GK: {
    id: 'GK',
    name: '골키퍼',
    isGoalkeeper: true,
    primaryAbilities: ['reflexes', 'diving', 'handling', 'oneOnOne', 'aerial', 'kicking'],
    coreAbilities: ['positioning', 'composure', 'decisions', 'agility', 'jumping', 'balance'],
    mismatchAbilities: [
      'dribbling', 'crossing', 'shooting', 'shotPower', 'finishing', 'tackling', 'heading', 'pace',
    ],
  },
};

export const POSITION_IDS = Object.keys(POSITIONS);