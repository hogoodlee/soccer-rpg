import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import { createRng, deriveSeed } from '../src/engine/rng.js';
import { createPlayer, validateInitialPlayer, categoryTotals, isGoalkeeper } from '../src/engine/player.js';
import { ABILITIES, ABILITY_IDS, abilityIdsOf, CATEGORIES } from '../src/data/abilities.js';
import { POSITIONS, POSITION_IDS } from '../src/data/positions.js';
import { INITIAL_RULES } from '../src/data/rules.js';

const baseInput = {
  name: '테스트',
  position: 'FW',
  heightCm: 175,
  weightKg: 68,
  bodyType: 'balanced',
};

const sumOf = (valuesById) => ABILITY_IDS.reduce((s, id) => s + valuesById[id], 0);

function make(overrides, seed) {
  return createPlayer({ ...baseInput, ...overrides }, createRng(seed));
}

test('데이터: 능력치는 신체7·기술10·정신4·골키퍼6 = 27개이고 id가 겹치지 않는다', () => {
  assertEqual(ABILITIES.length, 27);
  assertEqual(abilityIdsOf('physical').length, 7);
  assertEqual(abilityIdsOf('technical').length, 10);
  assertEqual(abilityIdsOf('mental').length, 4);
  assertEqual(abilityIdsOf('goalkeeper').length, 6);
  assertEqual(new Set(ABILITY_IDS).size, 27);
});

test('데이터: 포지션 정의가 올바르다 (존재하는 능력치만 참조, 주요/맞지 않는 능력치가 겹치지 않음)', () => {
  const valid = new Set(ABILITY_IDS);
  for (const pid of POSITION_IDS) {
    const pos = POSITIONS[pid];
    for (const key of ['primaryAbilities', 'coreAbilities', 'mismatchAbilities']) {
      for (const id of pos[key]) assert(valid.has(id), `${pid}.${key}: 알 수 없는 능력치 ${id}`);
    }
    assert(pos.primaryAbilities.length >= 2, `${pid}: 주요 능력치 후보는 2개 이상`);
    for (const id of pos.mismatchAbilities) {
      assert(!pos.primaryAbilities.includes(id), `${pid}: ${id}가 주요/맞지 않는 능력치에 동시에 있음`);
      assert(!pos.coreAbilities.includes(id), `${pid}: ${id}가 보조/맞지 않는 능력치에 동시에 있음`);
    }
  }
  assertEqual(isGoalkeeper({ position: 'GK' }), true);
  assertEqual(isGoalkeeper({ position: 'FW' }), false);
});

test('생성: 27개 능력치가 모두 1~20 정수이고 JSON으로 저장 가능하다', () => {
  const p = make({}, 1);
  assertEqual(Object.keys(p.abilities).length, 27);
  assertEqual(Object.keys(p.potentials).length, 27);
  for (const id of ABILITY_IDS) {
    assert(Number.isInteger(p.abilities[id]) && p.abilities[id] >= 1 && p.abilities[id] <= 20);
  }
  assertDeepEqual(JSON.parse(JSON.stringify(p)), p);
});

test('생성: 4개 포지션 × 각 1,000명 — 총합 140과 모든 규칙을 지킨다', () => {
  for (const position of POSITION_IDS) {
    for (let seed = 1; seed <= 1000; seed++) {
      const bodyType = ['lean', 'balanced', 'sturdy'][seed % 3];
      const heightCm = 160 + (seed % 35);
      const p = make({ position, bodyType, heightCm }, seed);
      assertEqual(sumOf(p.abilities), 140, `${position} seed=${seed}: 총합 ${sumOf(p.abilities)}`);
      const errors = validateInitialPlayer(p);
      assertEqual(errors.length, 0, `${position} seed=${seed}: ${errors.join(' / ')}`);
    }
  }
});

test('생성: 주요 능력치 후보 중 숙련됨 2~3개 + 평균적임 1개가 있다', () => {
  for (const position of POSITION_IDS) {
    const counts = new Set();
    for (let seed = 1; seed <= 300; seed++) {
      const p = make({ position }, seed);
      const vals = POSITIONS[position].primaryAbilities.map((id) => p.abilities[id]);
      const skilled = vals.filter((v) => v >= 11 && v <= 14).length;
      counts.add(skilled);
      assert(skilled >= 2 && skilled <= 3, `${position} seed=${seed}: 숙련됨 ${skilled}개`);
      assertEqual(vals.filter((v) => v >= 7 && v <= 10).length, 1);
    }
    assertEqual(counts.size, 2, `${position}: 숙련됨 2개와 3개가 모두 나와야 함`);
  }
});

test('신인: 어떤 능력치도 초기 상한(13)을 넘지 않고, 일반 능력치가 6에 몰리지 않는다', () => {
  for (const position of POSITION_IDS) {
    const mism = new Set(POSITIONS[position].mismatchAbilities);
    let six = 0;
    let base = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const p = make({ position }, seed);
      for (const id of ABILITY_IDS) {
        const v = p.abilities[id];
        assert(v <= INITIAL_RULES.skilledRange[1], `${position} ${id}=${v}`);
        if (!mism.has(id) && v <= 6) {
          base++;
          if (v === 6) six++;
        }
      }
    }
    assert(six / base < 0.6, `${position}: 6의 비율 ${(six / base).toFixed(2)}`);
  }
});

test('생성: 필드 선수는 골키퍼 능력치가 낮고, 골키퍼는 골키퍼 능력치 중에서 주요 능력치가 나온다', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const field = make({ position: 'MF' }, seed);
    for (const id of abilityIdsOf('goalkeeper')) assert(field.abilities[id] <= 3, `필드 선수 ${id}=${field.abilities[id]}`);
    const gk = make({ position: 'GK' }, seed);
    const gkVals = abilityIdsOf('goalkeeper').map((id) => gk.abilities[id]);
    assert(Math.max(...gkVals) >= 11, '골키퍼는 골키퍼 능력치 중 숙련됨이 있어야 함');
    for (const id of POSITIONS.GK.mismatchAbilities) assert(gk.abilities[id] <= 3, `골키퍼 ${id}=${gk.abilities[id]}`);
  }
});

test('생성: 형편없음(1~2) 능력치가 최소 개수 이상 있다', () => {
  for (const position of POSITION_IDS) {
    for (let seed = 1; seed <= 200; seed++) {
      const p = make({ position }, seed);
      const poor = ABILITY_IDS.filter((id) => p.abilities[id] <= 2).length;
      assert(poor >= INITIAL_RULES.minPoorCount, `${position} seed=${seed}: 형편없음 ${poor}개`);
    }
  }
});

test('생성: 같은 시드·같은 입력이면 완전히 같은 선수가 만들어진다', () => {
  assertDeepEqual(make({}, 777), make({}, 777));
  assert(JSON.stringify(make({}, 1)) !== JSON.stringify(make({}, 2)));
});

test('생성: 영역별 시드(deriveSeed)로 만들어도 재현된다', () => {
  const build = () => createPlayer(baseInput, createRng(deriveSeed(2024, 'playerCreation')));
  assertDeepEqual(build(), build());
});

test('체형: 장신은 헤딩·점프력이, 단신은 민첩성·가속력이 평균적으로 더 높다', () => {
  const avg = (heightCm, id) => {
    let s = 0;
    const n = 1500;
    for (let seed = 1; seed <= n; seed++) s += make({ position: 'MF', heightCm }, seed).abilities[id];
    return s / n;
  };
  assert(avg(192, 'heading') > avg(162, 'heading'), '헤딩');
  assert(avg(192, 'jumping') > avg(162, 'jumping'), '점프력');
  assert(avg(162, 'agility') > avg(192, 'agility'), '민첩성');
  assert(avg(162, 'acceleration') > avg(192, 'acceleration'), '가속력');
});

test('체형: 탄탄한 체형은 힘이, 마른 체형은 스피드가 평균적으로 더 높다', () => {
  const avg = (bodyType, id) => {
    let s = 0;
    const n = 1500;
    for (let seed = 1; seed <= n; seed++) s += make({ position: 'MF', bodyType }, seed).abilities[id];
    return s / n;
  };
  assert(avg('sturdy', 'strength') > avg('lean', 'strength'), '힘');
  assert(avg('lean', 'pace') > avg('sturdy', 'pace'), '스피드');
});

test('잠재력: 항상 현재 능력치 이상이고 20 이하이다', () => {
  for (const position of POSITION_IDS) {
    for (let seed = 1; seed <= 300; seed++) {
      const p = make({ position }, seed);
      for (const id of ABILITY_IDS) {
        assert(p.potentials[id] >= p.abilities[id] && p.potentials[id] <= 20, `${id}`);
      }
    }
  }
});

test('잠재력: 포지션과 맞지 않는 능력치는 잠재력이 낮고, 맞는 능력치보다 평균이 낮다', () => {
  for (const position of POSITION_IDS) {
    const mismatch = POSITIONS[position].mismatchAbilities;
    const match = ABILITY_IDS.filter((id) => !mismatch.includes(id));
    let mSum = 0;
    let oSum = 0;
    const n = 300;
    for (let seed = 1; seed <= n; seed++) {
      const p = make({ position }, seed);
      for (const id of mismatch) {
        assert(p.potentials[id] <= 8, `${position} ${id} 잠재력 ${p.potentials[id]}`);
        mSum += p.potentials[id];
      }
      for (const id of match) oSum += p.potentials[id];
    }
    assert(mSum / (n * mismatch.length) < oSum / (n * match.length) - 4, `${position}: 평균 차이가 작음`);
  }
});

test('잠재력: 분야별 합계는 이론상 최대치(140/200/80/120)를 넘지 않는다', () => {
  const max = { physical: 140, technical: 200, mental: 80, goalkeeper: 120 };
  for (let seed = 1; seed <= 300; seed++) {
    const totals = categoryTotals(make({ position: 'DF' }, seed).potentials);
    for (const c of Object.keys(CATEGORIES)) assert(totals[c] <= max[c], `${c}: ${totals[c]}`);
  }
});

test('입력 검증: 잘못된 입력은 거부한다', () => {
  const rng = () => createRng(1);
  assertThrows(() => createPlayer({ ...baseInput, name: '' }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, name: 'ㅁ'.repeat(21) }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, position: 'ST' }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, bodyType: 'huge' }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, heightCm: 100 }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, weightKg: 'abc' }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, age: 30 }, rng()));
  assertThrows(() => createPlayer({ ...baseInput, preferredFoot: 'none' }, rng()));
});

test('검증기: 총합이 140이 아니거나 규칙을 어긴 선수를 잡아낸다', () => {
  const p = make({}, 5);
  assertEqual(validateInitialPlayer(p).length, 0);
  const broken = JSON.parse(JSON.stringify(p));
  broken.abilities.passing += 1;
  assert(validateInitialPlayer(broken).some((e) => e.includes('총합')));
  const broken2 = JSON.parse(JSON.stringify(p));
  broken2.potentials.pace = 1;
  assert(validateInitialPlayer(broken2).length > 0);
});
