// 능력치 정의 (기획서 3장) — 신체 7 + 기술 10 + 정신 4 + 골키퍼 6 = 27개

export const CATEGORIES = {
  physical: '신체',
  technical: '기술',
  mental: '정신',
  goalkeeper: '골키퍼',
};

export const ABILITIES = [
  // 신체 (7)
  { id: 'pace', name: '스피드', category: 'physical' },
  { id: 'acceleration', name: '가속력', category: 'physical' },
  { id: 'stamina', name: '체력', category: 'physical' },
  { id: 'strength', name: '힘', category: 'physical' },
  { id: 'jumping', name: '점프력', category: 'physical' },
  { id: 'agility', name: '민첩성', category: 'physical' },
  { id: 'balance', name: '밸런스', category: 'physical' },
  // 기술 (10)
  { id: 'dribbling', name: '드리블', category: 'technical' },
  { id: 'ballControl', name: '볼 컨트롤', category: 'technical' },
  { id: 'passing', name: '패스', category: 'technical' },
  { id: 'vision', name: '시야', category: 'technical' },
  { id: 'crossing', name: '크로스', category: 'technical' },
  { id: 'shooting', name: '슈팅', category: 'technical' },
  { id: 'shotPower', name: '슈팅 파워', category: 'technical' },
  { id: 'finishing', name: '골 결정력', category: 'technical' },
  { id: 'tackling', name: '태클', category: 'technical' },
  { id: 'heading', name: '헤딩', category: 'technical' },
  // 정신 (4)
  { id: 'positioning', name: '위치 선정', category: 'mental' },
  { id: 'decisions', name: '판단력', category: 'mental' },
  { id: 'composure', name: '침착성', category: 'mental' },
  { id: 'workRate', name: '활동량', category: 'mental' },
  // 골키퍼 (6)
  { id: 'reflexes', name: '반사 신경', category: 'goalkeeper' },
  { id: 'diving', name: '다이빙', category: 'goalkeeper' },
  { id: 'handling', name: '핸들링', category: 'goalkeeper' },
  { id: 'kicking', name: '골킥', category: 'goalkeeper' },
  { id: 'oneOnOne', name: '일대일 방어', category: 'goalkeeper' },
  { id: 'aerial', name: '공중볼 처리', category: 'goalkeeper' },
];

export const ABILITY_IDS = ABILITIES.map((a) => a.id);

export const ABILITY_BY_ID = Object.fromEntries(ABILITIES.map((a) => [a.id, a]));

export function abilityIdsOf(category) {
  return ABILITIES.filter((a) => a.category === category).map((a) => a.id);
}

export const GOALKEEPER_ABILITY_IDS = abilityIdsOf('goalkeeper');
