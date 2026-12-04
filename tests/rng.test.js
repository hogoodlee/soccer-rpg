import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import { createRng, restoreRng, deriveSeed, generateSeed, normalizeSeed } from '../src/engine/rng.js';

function sequence(rng, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng.next());
  return out;
}

test('RNG: 같은 시드는 같은 순서의 값을 만든다', () => {
  assertDeepEqual(sequence(createRng(12345), 50), sequence(createRng(12345), 50));
});

test('RNG: 다른 시드는 다른 값을 만든다', () => {
  const a = sequence(createRng(1), 10);
  const b = sequence(createRng(2), 10);
  assert(JSON.stringify(a) !== JSON.stringify(b));
});

test('RNG: 문자열 시드도 항상 같은 결과를 낸다', () => {
  assertDeepEqual(sequence(createRng('hello'), 20), sequence(createRng('hello'), 20));
  assert(normalizeSeed('hello') !== normalizeSeed('hellO'));
});

test('RNG: next()는 0 이상 1 미만이다', () => {
  const rng = createRng(7);
  for (let i = 0; i < 10000; i++) {
    const v = rng.next();
    assert(v >= 0 && v < 1, `범위 밖 값: ${v}`);
  }
});

test('RNG: int(min,max)는 양 끝을 포함한 범위의 정수만 만든다', () => {
  const rng = createRng(99);
  const seen = new Set();
  for (let i = 0; i < 5000; i++) {
    const v = rng.int(1, 20);
    assert(Number.isInteger(v) && v >= 1 && v <= 20, `범위 밖 값: ${v}`);
    seen.add(v);
  }
  assertEqual(seen.size, 20, '1~20이 모두 나와야 합니다.');
});

test('RNG: int는 잘못된 범위를 거부한다', () => {
  const rng = createRng(1);
  assertThrows(() => rng.int(5, 1));
  assertThrows(() => rng.int(1.5, 3));
});

test('RNG: 저장한 상태를 복원하면 이어서 같은 값이 나온다', () => {
  const rng = createRng(2024);
  sequence(rng, 37); // 중간까지 진행
  const saved = JSON.parse(JSON.stringify(rng.getState())); // 세이브 데이터 흉내
  const expected = sequence(rng, 30);
  const restored = restoreRng(saved);
  assertDeepEqual(sequence(restored, 30), expected);
});

test('RNG: 잘못된 저장 데이터는 거부한다', () => {
  assertThrows(() => restoreRng(null));
  assertThrows(() => restoreRng({ seed: 'x' }));
});

test('RNG: deriveSeed는 같은 입력에 같은 값, 다른 영역에 다른 값을 낸다', () => {
  assertEqual(deriveSeed(100, 'match'), deriveSeed(100, 'match'));
  assert(deriveSeed(100, 'match') !== deriveSeed(100, 'growth'));
  assert(deriveSeed(100, 'match') !== deriveSeed(101, 'match'));
});

test('RNG: 한 영역의 난수 소비가 다른 영역에 영향을 주지 않는다', () => {
  const master = 555;
  const growthA = createRng(deriveSeed(master, 'growth'));
  const matchA = createRng(deriveSeed(master, 'match'));
  sequence(matchA, 1000); // 경기 쪽에서 난수를 많이 소비
  const growthB = createRng(deriveSeed(master, 'growth'));
  assertDeepEqual(sequence(growthA, 10), sequence(growthB, 10));
});

test('RNG: shuffle은 원본을 유지하고 같은 원소를 가진다', () => {
  const rng = createRng(3);
  const src = [1, 2, 3, 4, 5, 6, 7, 8];
  const out = rng.shuffle(src);
  assertDeepEqual(src, [1, 2, 3, 4, 5, 6, 7, 8]);
  assertDeepEqual(out.slice().sort((a, b) => a - b), src);
});

test('RNG: generateSeed는 32비트 정수를 만든다', () => {
  const s = generateSeed();
  assert(Number.isInteger(s) && s >= 0 && s <= 4294967295);
});