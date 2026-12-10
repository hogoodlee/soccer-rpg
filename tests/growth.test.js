import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import { createRng } from '../src/engine/rng.js';
import { createPlayer, emptyStats } from '../src/engine/player.js';
import { applyGrowth, growthOf, growableAbilities } from '../src/engine/growth.js';
import { createNewGame, serialize, deserialize, migrate, validateSave, SAVE_VERSION } from '../src/engine/save.js';
import { ABILITY_IDS } from '../src/data/abilities.js';
import { abilityGroups, formatSigned, formatRatingChange, averageRating } from '../src/ui/format.js';

const input = { name: '테스트', position: 'FW', heightCm: 175, weightKg: 68, bodyType: 'balanced' };
const make = (seed = 1) => createPlayer(input, createRng(seed));

/** 키 순서와 무관하게 비교하기 위한 정렬 (마이그레이션으로 만든 객체는 키 순서가 다를 수 있다) */
const canon = (v) => (Array.isArray(v) ? v.map(canon)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);

test('성장: 등록 직후 선수는 초기 능력치가 현재 능력치와 같고 누적 기록이 비어 있다', () => {
  const p = make();
  assertDeepEqual(p.initialAbilities, p.abilities);
  assertDeepEqual(p.stats, emptyStats());
  assertDeepEqual(p.matchHistory, []);
  for (const id of ABILITY_IDS) assertEqual(growthOf(p, id), 0);
});

test('성장: 오르면 +N, 내리면 -N으로 계산되고 초기 능력치는 변하지 않는다', () => {
  const p = make();
  const before = { ...p.initialAbilities };
  const id = growableAbilities(p)[0];
  assertEqual(applyGrowth(p, id, 2), 2);
  assertEqual(growthOf(p, id), 2);
  assertEqual(applyGrowth(p, id, -3), -3);
  assertEqual(growthOf(p, id), -1);
  assertDeepEqual(p.initialAbilities, before);
});

test('성장: 잠재력과 20을 넘지 않고, 1 아래로 내려가지 않는다', () => {
  const p = make(3);
  const id = ABILITY_IDS[0];
  const room = Math.min(20, p.potentials[id]) - p.abilities[id];
  assertEqual(applyGrowth(p, id, 99), room);
  assertEqual(p.abilities[id], Math.min(20, p.potentials[id]));
  assertEqual(applyGrowth(p, id, 5), 0);
  applyGrowth(p, id, -99);
  assertEqual(p.abilities[id], 1);
  assertThrows(() => applyGrowth(p, 'nope', 1));
  assertThrows(() => applyGrowth(p, id, 1.5));
});

test('성장: 잠재력이 낮은 능력치(필드 선수의 골키퍼 능력치)는 한계가 낮다', () => {
  const p = make(5);
  applyGrowth(p, 'diving', 99);
  assert(p.abilities.diving <= 8, `diving=${p.abilities.diving}`);
});

test('표시: 능력치 행에 성장량이 들어가고, 부호 문구가 맞다', () => {
  const p = make(7);
  applyGrowth(p, 'pace', 1);
  const row = abilityGroups(p).flatMap((g) => g.rows).find((r) => r.id === 'pace');
  assertEqual(row.delta, 1);
  assertEqual(formatSigned(3), '+3');
  assertEqual(formatSigned(-2), '-2');
  assertEqual(formatRatingChange(1.2), '+1.2');
  assertEqual(formatRatingChange(-0.4), '-0.4');
  assertEqual(averageRating({ appearances: 0, ratingSum: 0 }), '기록 없음');
  assertEqual(averageRating({ appearances: 2, ratingSum: 13.5 }), '6.8');
});

test('마이그레이션: 3~4단계에서 만든 v1 세이브가 v2로 변환되고 그대로 이어서 쓸 수 있다', () => {
  const cur = createNewGame({ playerInput: input, masterSeed: 5, now: '2026-01-01T00:00:00.000Z' });
  const v1 = JSON.parse(serialize(cur));
  v1.schemaVersion = 1;
  delete v1.match;
  delete v1.player.initialAbilities;
  delete v1.player.stats;
  delete v1.player.matchHistory;
  v1.player.schemaVersion = 1;
  assert(validateSave(v1).length > 0, 'v1 형태는 그대로는 현재 검증을 통과하면 안 됨');

  const loaded = deserialize(JSON.stringify(v1));
  assertEqual(loaded.schemaVersion, SAVE_VERSION);
  assertEqual(loaded.match, null);
  assertDeepEqual(loaded.player.initialAbilities, loaded.player.abilities);
  assertDeepEqual(loaded.player.stats, emptyStats());
  assertDeepEqual(loaded.player.matchHistory, []);
  assertEqual(validateSave(loaded).length, 0);
  assertDeepEqual(canon(loaded), canon(cur));
});

test('마이그레이션: 손상된 v1 세이브는 변환 단계에서 오류 없이 지나가고, 불러올 때 검증 오류로 거부된다', () => {
  const broken = { schemaVersion: 1, masterSeed: 1, player: null };
  migrate(broken); // TypeError 없이 변환되어야 한다
  assertThrows(() => deserialize(JSON.stringify(broken)));
  assertThrows(() => deserialize(JSON.stringify({ schemaVersion: 1, player: 5 })));
});
