import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import {
  createNewGame, withRng, serialize, deserialize, validateSave, migrate, RNG_DOMAINS, SAVE_VERSION,
} from '../src/engine/save.js';
import { check } from '../src/engine/dice.js';

const NOW = '2026-01-01T00:00:00.000Z';
const input = { name: '테스트', position: 'FW', heightCm: 175, weightKg: 68, bodyType: 'balanced' };
const newGame = (seed = 1234) => createNewGame({ playerInput: input, masterSeed: seed, now: NOW });
const roll = (state) => withRng(state, 'match', (rng) => check({ rng, ability: 12, dc: 12 }));

test('새 게임: 같은 마스터 시드면 같은 선수·같은 난수 상태가 만들어진다', () => {
  assertDeepEqual(newGame(777), newGame(777));
  assert(JSON.stringify(newGame(1).player) !== JSON.stringify(newGame(2).player));
});

test('새 게임: 문자열 시드도 정수 시드로 정규화되어 저장된다', () => {
  const s = createNewGame({ playerInput: input, masterSeed: 'hello', now: NOW });
  assert(Number.isInteger(s.masterSeed));
  assertEqual(validateSave(s).length, 0);
  assertDeepEqual(s, createNewGame({ playerInput: input, masterSeed: 'hello', now: NOW }));
});

test('새 게임: 시드를 생략하면 무작위 시드로 유효한 세이브가 만들어진다', () => {
  const s = createNewGame({ playerInput: input });
  assertEqual(validateSave(s).length, 0);
  assertEqual(s.schemaVersion, SAVE_VERSION);
});

test('직렬화: 저장했다가 읽으면 완전히 같은 상태이다', () => {
  const s = newGame();
  roll(s);
  assertDeepEqual(deserialize(serialize(s)), s);
});

test('난수: 영역마다 따로 저장되고, 한 영역을 쓰면 다른 영역은 그대로이다', () => {
  const s = newGame();
  const before = JSON.stringify(s.rng);
  roll(s);
  assert(s.rng.match.state !== JSON.parse(before).match.state, 'match 상태가 진행되어야 함');
  for (const d of RNG_DOMAINS.filter((x) => x !== 'match')) {
    assertDeepEqual(s.rng[d], JSON.parse(before)[d]);
  }
});

test('난수: 영역 안에서 예외가 나면 난수 상태가 바뀌지 않는다', () => {
  const s = newGame();
  const before = JSON.stringify(s.rng);
  assertThrows(() => withRng(s, 'match', (rng) => { rng.next(); throw new Error('x'); }));
  assertEqual(JSON.stringify(s.rng), before);
  assertThrows(() => withRng(s, 'nope', () => 1));
});

test('세이브 스컴 방지: 같은 저장본에서 불러와 같은 행동을 하면 항상 같은 결과가 나온다', () => {
  const s = newGame();
  const json = serialize(s);
  const results = [];
  for (let i = 0; i < 5; i++) results.push(roll(deserialize(json)));
  for (const r of results) assertDeepEqual(r, results[0]);
});

test('이어하기: 중간에 저장·불러오기를 해도 끊김 없이 같은 결과열이 이어진다', () => {
  const continuous = newGame();
  const expected = [];
  for (let i = 0; i < 12; i++) expected.push(roll(continuous));

  let s = newGame();
  const actual = [];
  for (let i = 0; i < 12; i++) {
    actual.push(roll(s));
    if (i % 3 === 2) s = deserialize(serialize(s)); // 중간중간 저장→불러오기
  }
  assertDeepEqual(actual, expected);
});

test('검증: 손상된 세이브를 거부한다', () => {
  const good = JSON.parse(serialize(newGame()));
  const bad = (mutate) => {
    const d = JSON.parse(JSON.stringify(good));
    mutate(d);
    return JSON.stringify(d);
  };
  assertThrows(() => deserialize('이건 JSON이 아님'));
  assertThrows(() => deserialize('null'));
  assertThrows(() => deserialize(bad((d) => { delete d.schemaVersion; })));
  assertThrows(() => deserialize(bad((d) => { d.masterSeed = -5; })));
  assertThrows(() => deserialize(bad((d) => { d.rng.match.state = 'x'; })));
  assertThrows(() => deserialize(bad((d) => { delete d.rng.growth; })));
  assertThrows(() => deserialize(bad((d) => { d.player.abilities.pace = 99; })));
  assertThrows(() => deserialize(bad((d) => { delete d.player.abilities.pace; })));
  assertThrows(() => deserialize(bad((d) => { d.player.potentials.pace = 1; d.player.abilities.pace = 5; })));
  assertThrows(() => deserialize(bad((d) => { d.player.position = 'XX'; })));
  assertThrows(() => deserialize(bad((d) => { d.player = null; })));
});

test('직렬화: 잘못된 상태는 저장 자체를 거부한다', () => {
  const s = newGame();
  s.player.level = 99;
  assertThrows(() => serialize(s));
});

test('마이그레이션: 옛 버전은 변환하고, 미래 버전·변환 불가·잘못된 변환은 거부한다', () => {
  const s = newGame();
  const prev = SAVE_VERSION - 1;
  const old = { ...JSON.parse(serialize(s)), schemaVersion: prev };
  const opts = { migrations: { [prev]: (d) => ({ ...d, schemaVersion: SAVE_VERSION }) }, currentVersion: SAVE_VERSION };
  assertEqual(migrate(old, opts).schemaVersion, SAVE_VERSION);
  assertDeepEqual(deserialize(JSON.stringify(old), opts), s);

  assertThrows(() => migrate({ ...old, schemaVersion: SAVE_VERSION + 1 }, opts)); // 미래 버전
  assertThrows(() => migrate(old, { migrations: {}, currentVersion: SAVE_VERSION })); // 변환 함수 없음
  assertThrows(() => migrate(old, { migrations: { [prev]: (d) => d }, currentVersion: SAVE_VERSION })); // 버전이 안 올라감
});
