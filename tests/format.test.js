import { test, assert, assertEqual, assertThrows } from './harness.js';
import { createRng } from '../src/engine/rng.js';
import { createPlayer } from '../src/engine/player.js';
import { abilityLevelName } from '../src/engine/dice.js';
import { ABILITIES } from '../src/data/abilities.js';
import { POSITION_IDS } from '../src/data/positions.js';
import {
  tierOf, TIERS, abilityGroups, heightHint, starGrade, playerSummary, formatSavedAt, positionAbilityNames,
} from '../src/ui/format.js';

const input = { name: '테스트', position: 'MF', heightCm: 175, weightKg: 68, bodyType: 'balanced' };
const make = (seed = 1) => createPlayer(input, createRng(seed));

test('표시: 능력치 수준 이름이 엔진(dice.js)의 이름과 모든 값에서 일치한다', () => {
  for (let v = 1; v <= 20; v++) assertEqual(tierOf(v).label, abilityLevelName(v), `값 ${v}`);
});

test('표시: 수준 구간이 1~20을 빈틈·겹침 없이 덮는다', () => {
  assertEqual(TIERS[0].min, 1);
  assertEqual(TIERS[TIERS.length - 1].max, 20);
  for (let i = 1; i < TIERS.length; i++) assertEqual(TIERS[i].min, TIERS[i - 1].max + 1);
});

test('표시: 범위 밖 능력치는 거부한다', () => {
  assertThrows(() => tierOf(0));
  assertThrows(() => tierOf(21));
  assertThrows(() => tierOf(7.5));
});

test('표시: 능력치 목록은 신체7·기술10·정신4·골키퍼6 순서이고 합계가 총합 140이다', () => {
  const groups = abilityGroups(make());
  assertEqual(groups.map((g) => g.rows.length).join(','), '7,10,4,6');
  assertEqual(groups.map((g) => g.id).join(','), 'physical,technical,mental,goalkeeper');
  assertEqual(groups.reduce((s, g) => s + g.total, 0), 140);
  assertEqual(groups.flatMap((g) => g.rows).length, ABILITIES.length);
});

test('표시: 각 행의 이름·값·수준이 선수 데이터와 정확히 대응한다', () => {
  const p = make(7);
  for (const g of abilityGroups(p)) {
    for (const r of g.rows) {
      assertEqual(r.value, p.abilities[r.id]);
      assertEqual(r.tier.label, abilityLevelName(p.abilities[r.id]));
      assertEqual(r.name, ABILITIES.find((a) => a.id === r.id).name);
    }
  }
});

test('표시: 키 안내와 스타성 등급 경계값', () => {
  assert(heightHint(190).includes('장신'));
  assert(heightHint(165).includes('단신'));
  assert(heightHint(175).includes('평균'));
  assertEqual(starGrade(0), '인지도 낮음');
  assertEqual(starGrade(19), '인지도 낮음');
  assertEqual(starGrade(20), '팀 내 인지도');
  assertEqual(starGrade(60), '유명 선수');
  assertEqual(starGrade(100), '시대를 대표하는 슈퍼스타');
});

test('표시: 선수 요약 문장과 포지션 카드 문구, 저장 시각', () => {
  assertEqual(playerSummary({ age: 16, heightCm: 175, weightKg: 68, preferredFoot: 'right' }), '16세, 175cm, 68kg, 오른발');
  for (const id of POSITION_IDS) assert(positionAbilityNames(id).split(', ').length === 6);
  assertEqual(formatSavedAt('쓰레기'), '알 수 없음');
  assert(formatSavedAt('2026-02-01T10:30:00.000Z').length > 0);
});

test('표시: 경기 결과·확률·굴림 방식 문구', async () => {
  const { outcomeLabel, formatPercent, modeLabel } = await import('../src/ui/format.js');
  assertEqual(outcomeLabel('win'), '승');
  assertEqual(outcomeLabel('draw'), '무');
  assertEqual(outcomeLabel('loss'), '패');
  assertEqual(formatPercent(0.4166), '42%');
  assertEqual(formatPercent(0.05), '5%');
  assertEqual(modeLabel('advantage'), '이점');
  assertEqual(modeLabel('disadvantage'), '불리점');
  assertEqual(modeLabel('normal'), '');
});
