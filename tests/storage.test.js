import { test, assert, assertEqual, assertDeepEqual } from './harness.js';
import { createStorage } from '../src/engine/storage.js';
import { createNewGame, withRng } from '../src/engine/save.js';
import { check } from '../src/engine/dice.js';

/** 테스트용 가짜 localStorage */
class FakeBackend {
  constructor() {
    this.data = new Map();
    this.failOnSet = false;
  }
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) {
    if (this.failOnSet) throw new Error('QuotaExceededError');
    this.data.set(k, String(v));
  }
  removeItem(k) { this.data.delete(k); }
}

const input = { name: '테스트', position: 'MF', heightCm: 178, weightKg: 70, bodyType: 'lean' };
const newGame = () => createNewGame({ playerInput: input, masterSeed: 42, now: '2026-01-01T00:00:00.000Z' });
const roll = (s) => withRng(s, 'match', (rng) => check({ rng, ability: 10, dc: 10 }));
const T1 = '2026-02-01T00:00:00.000Z';
const T2 = '2026-02-02T00:00:00.000Z';

test('저장소: 저장 후 불러오면 같은 상태이고 저장 시각이 기록된다', () => {
  const st = createStorage(new FakeBackend());
  const s = newGame();
  assertEqual(st.save(s, 'auto', T1).ok, true);
  const { state, source } = st.load();
  assertEqual(source, 'main');
  assertEqual(state.meta.updatedAt, T1);
  assertDeepEqual(state, s);
});

test('저장소: 저장된 게임이 없으면 state가 null이고 오류는 없다', () => {
  const st = createStorage(new FakeBackend());
  const r = st.load();
  assertEqual(r.state, null);
  assertEqual(r.error, undefined);
  assertEqual(st.exists(), false);
});

test('저장소: 현재 저장본이 손상되면 직전 백업으로 복구한다', () => {
  const be = new FakeBackend();
  const st = createStorage(be);
  const s = newGame();
  st.save(s, 'auto', T1); // 1차 저장
  roll(s);
  st.save(s, 'auto', T2); // 2차 저장 (1차가 백업으로 이동)
  be.setItem('soccerRpg:save:auto', '{깨진 데이터');
  const r = st.load();
  assertEqual(r.source, 'backup');
  assertEqual(r.state.meta.updatedAt, T1);
});

test('저장소: 저장본과 백업이 모두 손상되면 오류를 알려준다', () => {
  const be = new FakeBackend();
  const st = createStorage(be);
  st.save(newGame(), 'auto', T1);
  st.save(newGame(), 'auto', T2);
  be.setItem('soccerRpg:save:auto', 'x');
  be.setItem('soccerRpg:save:auto:backup', 'y');
  const r = st.load();
  assertEqual(r.state, null);
  assert(typeof r.error === 'string' && r.error.length > 0);
});

test('저장소: 용량 초과 등으로 저장이 실패해도 예외 없이 ok:false를 돌려준다', () => {
  const be = new FakeBackend();
  const st = createStorage(be);
  be.failOnSet = true;
  const r = st.save(newGame());
  assertEqual(r.ok, false);
  assert(r.error.includes('Quota'));
});

test('저장소: 사용할 수 없는 환경(backend 없음/쓰기 불가)을 감지한다', () => {
  assertEqual(createStorage(null).available(), false);
  assertEqual(createStorage(null).save(newGame()).ok, false);
  assertEqual(createStorage(null).load().state, null);
  const be = new FakeBackend();
  assertEqual(createStorage(be).available(), true);
  be.failOnSet = true;
  assertEqual(createStorage(be).available(), false);
});

test('저장소: 슬롯은 서로 독립이고, 삭제하면 백업까지 지워진다', () => {
  const st = createStorage(new FakeBackend());
  const a = newGame();
  const b = newGame();
  b.player.name = '다른 선수';
  st.save(a, 'auto', T1);
  st.save(b, 'slot1', T1);
  assertEqual(st.load('auto').state.player.name, '테스트');
  assertEqual(st.load('slot1').state.player.name, '다른 선수');
  st.save(a, 'auto', T2); // 백업 생성
  st.clear('auto');
  assertEqual(st.exists('auto'), false);
  assertEqual(st.load('auto').state, null);
  assertEqual(st.exists('slot1'), true);
});

test('저장소: 잘못된 상태는 저장하지 않고, 기존 저장본을 건드리지 않는다', () => {
  const st = createStorage(new FakeBackend());
  const s = newGame();
  st.save(s, 'auto', T1);
  const broken = newGame();
  broken.player.abilities.pace = 99;
  assertEqual(st.save(broken, 'auto', T2).ok, false);
  assertEqual(st.load().state.meta.updatedAt, T1);
});

test('저장소: 자동 저장 후 불러와도 세이브 스컴이 불가능하다 (같은 행동 = 같은 결과)', () => {
  const st = createStorage(new FakeBackend());
  const s = newGame();
  st.save(s, 'auto', T1);
  const first = roll(st.load().state); // 저장 후 행동만 해 보고 저장은 안 함(창을 닫는 상황)
  const second = roll(st.load().state); // 다시 불러와 같은 행동
  assertDeepEqual(first, second);
});
