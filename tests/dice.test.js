import { test, assert, assertEqual, assertDeepEqual, assertClose, assertThrows } from './harness.js';
import { createRng, restoreRng } from '../src/engine/rng.js';
import {
  abilityModifier,
  abilityLevelName,
  conditionModifier,
  rollD20,
  check,
  judge,
  successChance,
} from '../src/engine/dice.js';

/** 정해 둔 값을 차례로 돌려주는 가짜 RNG (테스트용) */
function fakeRng(values) {
  let i = 0;
  return { int: () => values[i++] };
}

function average(n = 20000) {
  const rng = createRng(777);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += rollD20(rng).natural;
  return sum / n;
}

test('능력치 보정치: 구간 경계값이 기획서 4-1과 일치한다', () => {
  const table = [
    [1, -2], [2, -2],
    [3, -1], [6, -1],
    [7, 0], [10, 0],
    [11, 1], [14, 1],
    [15, 2], [18, 2],
    [19, 3], [20, 3],
  ];
  for (const [value, mod] of table) {
    assertEqual(abilityModifier(value), mod, `${value} → ${mod}`);
  }
});

test('능력치 보정치: 범위 밖이나 정수가 아닌 값은 거부한다', () => {
  assertThrows(() => abilityModifier(0));
  assertThrows(() => abilityModifier(21));
  assertThrows(() => abilityModifier(10.5));
  assertThrows(() => abilityModifier('10'));
});

test('능력치 수준 이름이 기획서와 일치한다', () => {
  assertEqual(abilityLevelName(2), '형편없음');
  assertEqual(abilityLevelName(5), '기초적임');
  assertEqual(abilityLevelName(9), '평균적임');
  assertEqual(abilityLevelName(12), '숙련됨');
  assertEqual(abilityLevelName(16), '수준급');
  assertEqual(abilityLevelName(20), '세계적');
});

test('컨디션 보정이 기획서 12-2와 일치한다', () => {
  assertEqual(conditionModifier('veryGood'), 1);
  assertEqual(conditionModifier('good'), 0);
  assertEqual(conditionModifier('normal'), 0);
  assertEqual(conditionModifier('bad'), -1);
  assertEqual(conditionModifier('veryBad'), -2);
  assertThrows(() => conditionModifier('???'));
});

test('D20: 결과는 항상 1~20이고 난수를 1회만 쓴다', () => {
  const rng = createRng(31337);
  for (let i = 0; i < 3000; i++) {
    const v = rollD20(rng).natural;
    assert(v >= 1 && v <= 20, `범위 밖 값 ${v}`);
  }
  let calls = 0;
  rollD20({ int: () => { calls++; return 5; } });
  assertEqual(calls, 1);
});

test('D20: 평균값이 이론치 10.5와 맞는다', () => {
  assertClose(average(), 10.5, 0.2);
});

test('판정: 총합 = 주사위 + 능력치 + 컨디션 + 상황 보정', () => {
  // 주사위 10, 능력치 15(+2), 컨디션 나쁨(-1), 상황 +3 → 14
  const r = check({
    rng: fakeRng([10]),
    ability: 15,
    dc: 14,
    condition: 'bad',
    situation: 3,
  });
  assertEqual(r.natural, 10);
  assertEqual(r.abilityMod, 2);
  assertEqual(r.conditionMod, -1);
  assertEqual(r.situationMod, 3);
  assertEqual(r.total, 14);
});

test('판정: 최종값이 DC 이상이면 성공, 미만이면 실패', () => {
  // 주사위 10 + 능력치 10(+0) = 10
  assertEqual(check({ rng: fakeRng([10]), ability: 10, dc: 10 }).success, true); // 같으면 성공
  assertEqual(check({ rng: fakeRng([10]), ability: 10, dc: 11 }).success, false);
  assertEqual(check({ rng: fakeRng([10]), ability: 10, dc: 9 }).success, true);
});

test('판정: dc가 없거나 능력치가 잘못되면 거부한다', () => {
  assertThrows(() => check({ rng: fakeRng([10]), ability: 10 }));
  assertThrows(() => check({ rng: fakeRng([10]), ability: 99, dc: 10 }));
});

test('판정: 같은 시드면 판정 결과 전체가 똑같이 재현된다', () => {
  const run = () => {
    const rng = createRng(4242);
    const out = [];
    for (let i = 0; i < 100; i++) {
      out.push(check({ rng, ability: 12, dc: 13, situation: i % 3 }));
    }
    return out;
  };
  assertDeepEqual(run(), run());
});

test('판정: 저장/불러오기 후에도 같은 판정 결과가 나온다 (세이브 스컴 방지)', () => {
  const rng = createRng(8080);
  for (let i = 0; i < 25; i++) check({ rng, ability: 10, dc: 12 }); // 진행
  const saved = JSON.parse(JSON.stringify(rng.getState()));

  const first = check({ rng, ability: 14, dc: 12 });
  const reloaded = restoreRng(saved);
  const second = check({ rng: reloaded, ability: 14, dc: 12 });
  assertDeepEqual(first, second);
});

test('판정: 능력치가 높을수록 성공률이 올라간다', () => {
  const rate = (ability) => {
    const rng = createRng(1);
    let ok = 0;
    const n = 10000;
    for (let i = 0; i < n; i++) if (check({ rng, ability, dc: 12 }).success) ok++;
    return ok / n;
  };
  const low = rate(2); // 보정 -2 → 14 이상 필요 → 35%
  const mid = rate(8); // 보정 0 → 12 이상 필요 → 45%
  const high = rate(20); // 보정 +3 → 9 이상 필요 → 60%
  assert(low < mid && mid < high, `${low} < ${mid} < ${high}`);
  assertClose(low, 0.35, 0.03);
  assertClose(mid, 0.45, 0.03);
  assertClose(high, 0.6, 0.03);
});

test('판정(극단 규칙): 자연 20은 무조건 성공, 자연 1은 무조건 실패', () => {
  assertEqual(check({ rng: fakeRng([20]), ability: 1, dc: 40 }).success, false);
  assertDeepEqual(judge(check({ rng: fakeRng([20]), ability: 1, dc: 40 })), { success: true, critical: 'success' });
  assertEqual(check({ rng: fakeRng([1]), ability: 20, dc: 2 }).success, true);
  assertDeepEqual(judge(check({ rng: fakeRng([1]), ability: 20, dc: 2 })), { success: false, critical: 'fail' });
  assertDeepEqual(judge(check({ rng: fakeRng([10]), ability: 10, dc: 10 })), { success: true, critical: null });
});

test('성공 확률: 극단값과 중간값의 정확한 값', () => {
  assertClose(successChance({ ability: 10, dc: 99 }), 0.05, 1e-9); // 자연 20만
  assertClose(successChance({ ability: 10, dc: 1 }), 0.95, 1e-9); // 자연 1만 제외
  assertClose(successChance({ ability: 10, dc: 11 }), 0.5, 1e-9); // 11 이상 10개
  assertClose(successChance({ ability: 15, dc: 13, situation: 2 }), 0.6, 1e-9); // 보정 +4 → 9 이상 12개
  assert(successChance({ ability: 8, dc: 12, situation: 2 }) > successChance({ ability: 8, dc: 12 }));
  assert(successChance({ ability: 8, dc: 12, condition: 'bad' }) < successChance({ ability: 8, dc: 12 }));
});

test('성공 확률: 실제 판정(check+judge)을 반복한 결과와 일치한다', () => {
  const cases = [
    { ability: 5, dc: 15 }, { ability: 12, dc: 13, situation: 2 }, { ability: 3, dc: 9, situation: -2 },
    { ability: 19, dc: 18, condition: 'bad' }, { ability: 7, dc: 12, situation: 3, condition: 'veryGood' },
  ];
  for (const c of cases) {
    const rng = createRng(2024);
    let ok = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (judge(check({ rng, ...c })).success) ok++;
    assertClose(ok / n, successChance(c), 0.015, JSON.stringify(c));
  }
});

test('이점/불리점은 더 이상 존재하지 않는다 (호출해도 판정에 영향 없음)', () => {
  const a = check({ rng: fakeRng([7]), ability: 10, dc: 12, advantage: true });
  assertEqual(a.total, 7);
  assertEqual('mode' in a, false);
});
