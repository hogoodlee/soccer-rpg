import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import { createRng } from '../src/engine/rng.js';
import { allocateToTarget } from '../src/engine/allocate.js';

const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

function makeSlots() {
  return [
    { key: 'a', min: 3, max: 6 },
    { key: 'b', min: 3, max: 6 },
    { key: 'c', min: 1, max: 3 },
    { key: 'd', min: 1, max: 2 },
    { key: 'e', min: 3, max: 6 },
  ];
}

test('배분: 합계가 항상 목표와 정확히 같고 범위를 지킨다', () => {
  const rng = createRng(1);
  const slots = makeSlots();
  for (let i = 0; i < 500; i++) {
    const target = rng.int(11, 23);
    const out = allocateToTarget(slots, target, rng);
    assertEqual(sum(out), target);
    for (const s of slots) {
      assert(out[s.key] >= s.min && out[s.key] <= s.max, `${s.key}=${out[s.key]} 범위 위반`);
    }
  }
});

test('배분: 최소합이면 전부 최솟값, 최대합이면 전부 최댓값', () => {
  const rng = createRng(2);
  const slots = makeSlots();
  assertDeepEqual(allocateToTarget(slots, 11, rng), { a: 3, b: 3, c: 1, d: 1, e: 3 });
  assertDeepEqual(allocateToTarget(slots, 23, rng), { a: 6, b: 6, c: 3, d: 2, e: 6 });
});

test('배분: 만들 수 없는 목표 합계는 거부한다', () => {
  const rng = createRng(3);
  assertThrows(() => allocateToTarget(makeSlots(), 10, rng));
  assertThrows(() => allocateToTarget(makeSlots(), 24, rng));
  assertThrows(() => allocateToTarget([], 5, rng));
  assertThrows(() => allocateToTarget([{ key: 'x', min: 5, max: 2 }], 5, rng));
  assertThrows(() => allocateToTarget([{ key: 'x', min: 1, max: 5, weight: 0 }], 3, rng));
});

test('배분: 가중치가 큰 슬롯이 더 높은 값을 받는다', () => {
  const rng = createRng(4);
  const slots = [
    { key: 'heavy', min: 1, max: 10, weight: 5 },
    { key: 'light', min: 1, max: 10, weight: 1 },
  ];
  let heavy = 0;
  let light = 0;
  for (let i = 0; i < 1000; i++) {
    const out = allocateToTarget(slots, 10, rng);
    heavy += out.heavy;
    light += out.light;
  }
  assert(heavy > light * 1.5, `heavy=${heavy}, light=${light}`);
});

test('배분: 같은 시드면 같은 결과가 나온다', () => {
  const a = allocateToTarget(makeSlots(), 17, createRng(99));
  const b = allocateToTarget(makeSlots(), 17, createRng(99));
  assertDeepEqual(a, b);
});
