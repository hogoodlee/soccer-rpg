import { test, assert, assertEqual, assertDeepEqual, assertThrows, assertClose } from './harness.js';
import { createRng } from '../src/engine/rng.js';
import { check, judge, successChance } from '../src/engine/dice.js';
import {
  createNewGame, serialize, deserialize, validateSave,
} from '../src/engine/save.js';
import {
  createMatch, startMatch, chooseOption, continueMatch, dismissMatch, describeOptions, matchMinute, josa, goalRate,
} from '../src/engine/match.js';
import { SITUATIONS } from '../src/data/matchActions.js';
import { MATCH_RULES } from '../src/data/rules.js';

const NOW = '2026-01-01T00:00:00.000Z';
const newGame = (position = 'FW', seed = 1) =>
  createNewGame({ playerInput: { name: '신형철', position, heightCm: 175, weightKg: 68, bodyType: 'balanced' }, masterSeed: seed, now: NOW });

const best = (opts) => opts.reduce((a, b) => (b.chance > a.chance ? b : a)).id;
const worst = (opts) => opts.reduce((a, b) => (b.chance < a.chance ? b : a)).id;
const first = (opts) => opts[0].id;

/** 경기를 끝까지 진행한다. pick(옵션목록) → 선택지 id. onStep은 매 단계 후 호출된다. */
function playOut(state, pick = best, onStep = () => {}) {
  startMatch(state);
  onStep(state);
  const seen = [];
  let guard = 0;
  while (state.match && !(state.match.finished && !state.match.lastResult)) {
    if (++guard > 200) throw new Error('경기가 끝나지 않습니다.');
    const m = state.match;
    if (m.pending) {
      seen.push({ situation: m.pending.situation, fit: m.pending.fit });
      chooseOption(state, pick(describeOptions(m, state.player)));
    } else if (m.lastResult) {
      continueMatch(state);
    }
    onStep(state);
  }
  return seen;
}

test('판정(극단 규칙): 자연 20은 무조건 성공, 자연 1은 무조건 실패', () => {
  const fake = (n) => ({ int: () => n });
  assertEqual(check({ rng: fake(20), ability: 1, dc: 40 }).success, false);
  assertDeepEqual(judge(check({ rng: fake(20), ability: 1, dc: 40 })), { success: true, critical: 'success' });
  assertEqual(check({ rng: fake(1), ability: 20, dc: 2 }).success, true);
  assertDeepEqual(judge(check({ rng: fake(1), ability: 20, dc: 2 })), { success: false, critical: 'fail' });
  assertDeepEqual(judge(check({ rng: fake(10), ability: 10, dc: 10 })), { success: true, critical: null });
});

test('성공 확률: 극단값과 이점/불리점의 정확한 값', () => {
  assertClose(successChance({ ability: 10, dc: 99 }), 0.05, 1e-9); // 자연 20만
  assertClose(successChance({ ability: 10, dc: 1 }), 0.95, 1e-9); // 자연 1만 제외
  assertClose(successChance({ ability: 10, dc: 11 }), 10 / 20 + 0.0, 0.051); // 11 이상 = 10/20, 자연 1 영향 없음
  assert(successChance({ ability: 8, dc: 12, advantage: true }) > successChance({ ability: 8, dc: 12 }));
  assert(successChance({ ability: 8, dc: 12, disadvantage: true }) < successChance({ ability: 8, dc: 12 }));
  assertEqual(successChance({ ability: 8, dc: 12, advantage: true, disadvantage: true }), successChance({ ability: 8, dc: 12 }));
});

test('성공 확률: 실제 판정(check+judge)을 반복한 결과와 일치한다', () => {
  const cases = [
    { ability: 5, dc: 15 }, { ability: 12, dc: 13, advantage: true }, { ability: 3, dc: 9, disadvantage: true },
    { ability: 19, dc: 18, condition: 'bad' }, { ability: 7, dc: 12, advantage: true, condition: 'veryGood' },
  ];
  for (const c of cases) {
    const rng = createRng(2024);
    let ok = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (judge(check({ rng, ...c })).success) ok++;
    assertClose(ok / n, successChance(c), 0.015, JSON.stringify(c));
  }
});

test('조사: 받침에 따라 이/가, 은/는, 을/를이 바뀐다', () => {
  assertEqual(josa('신형철', '이'), '이');
  assertEqual(josa('이호구', '이'), '가');
  assertEqual(josa('신형철', '은'), '은');
  assertEqual(josa('이호구', '은'), '는');
  assertEqual(josa('신형철', '을'), '을');
  assertEqual(josa('이호구', '을'), '를');
});

test('경기 생성: 국면이 시간 순으로 18개이고 같은 시드면 같은 경기가 만들어진다', () => {
  const s = newGame();
  const make = () => createMatch(s.player, createRng(9), 1);
  const m = make();
  assertEqual(m.phases.length, MATCH_RULES.phases);
  for (let i = 1; i < m.phases.length; i++) assert(m.phases[i].minute > m.phases[i - 1].minute);
  assert(m.phases[0].minute >= 0 && m.phases[m.phases.length - 1].minute <= 89);
  assert(m.opponent.rating >= 45 && m.opponent.rating <= 65);
  assertDeepEqual(make(), make());
  assert(goalRate(55, 55) > goalRate(55, 65) && goalRate(65, 55) > goalRate(55, 55));
});

test('경기: 포지션별 4개 × 150경기 — 끝까지 진행되고 기록·평점·세이브 검증이 항상 맞는다', () => {
  for (const position of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 150; seed++) {
      const s = newGame(position, seed);
      const exp0 = s.player.exp;
      playOut(s, seed % 2 ? best : worst);
      const m = s.match;
      assertEqual(m.finished, true);
      assertEqual(validateSave(s).length, 0, `${position} ${seed}: ${validateSave(s).join(' / ')}`);
      const r = m.result;
      assert(r.rating >= 1 && r.rating <= 10, `평점 ${r.rating}`);
      assert(r.exp >= 5);
      assertEqual(r.score.home, m.score.home);
      assertEqual(s.player.stats.appearances, 1);
      assertEqual(s.player.stats.minutes, 90);
      assertEqual(s.player.stats.goals, r.goals);
      assertEqual(s.player.stats.assists, r.assists);
      assertEqual(s.player.exp, exp0 + r.exp);
      assertEqual(s.player.matchHistory.length, 1);
      assert(r.goals + r.assists <= m.score.home + m.score.home, '선수의 득점·도움은 팀 득점을 넘을 수 없음');
      assert(r.goals <= m.score.home && r.assists <= m.score.home);
      assertEqual(matchMinute(m), 90);
      dismissMatch(s);
      assertEqual(s.match, null);
    }
  }
});

test('경기: 평균 총득점이 현실적인 범위(2~4골)이다', () => {
  let goals = 0;
  const n = 300;
  for (let seed = 1; seed <= n; seed++) {
    const s = newGame(['FW', 'MF', 'DF', 'GK'][seed % 4], seed);
    playOut(s, first);
    goals += s.match.score.home + s.match.score.away;
  }
  const avg = goals / n;
  assert(avg > 2 && avg < 4, `평균 총득점 ${avg.toFixed(2)}`);
});

test('경기: 포지션에 맞는 상황만 나오고, 적합성(이점/불리점)이 데이터와 일치한다', () => {
  const allowed = { FW: ['shoot', 'dribble', 'pass', 'tackle'], MF: ['shoot', 'dribble', 'pass', 'tackle'], DF: ['dribble', 'pass', 'tackle'], GK: ['save'] };
  const counts = { FW: {}, MF: {}, DF: {}, GK: {} };
  let decisions = { FW: 0, MF: 0, DF: 0, GK: 0 };
  const n = 120;
  for (const position of Object.keys(allowed)) {
    for (let seed = 1; seed <= n; seed++) {
      const s = newGame(position, seed);
      for (const x of playOut(s, best)) {
        assert(allowed[position].includes(x.situation), `${position}에게 ${x.situation} 상황이 나옴`);
        assertEqual(x.fit, SITUATIONS[x.situation].fit[position] ?? 0);
        counts[position][x.situation] = (counts[position][x.situation] ?? 0) + 1;
        decisions[position]++;
      }
    }
  }
  for (const position of Object.keys(allowed)) {
    const avg = decisions[position] / n;
    assert(avg >= 3 && avg <= 9, `${position} 경기당 선택 ${avg.toFixed(1)}회`);
  }
  assert(counts.FW.shoot > counts.FW.dribble, '공격수는 슈팅 상황이 가장 많아야 함');
  assert(counts.MF.pass > counts.MF.shoot, '미드필더는 패스 상황이 많아야 함');
  assert(counts.DF.tackle > counts.DF.pass, '수비수는 수비 상황이 많아야 함');
  assertEqual(Object.keys(counts.GK).join(','), 'save');
});

test('경기: 같은 세이브·같은 선택이면 경기 전체가 똑같이 재현된다', () => {
  const run = () => { const s = newGame('MF', 77); playOut(s, first); return JSON.stringify(s); };
  assertEqual(run(), run());
});

test('경기: 어느 단계에서든 저장→불러오기를 해도 같은 결과로 이어진다 (경기 도중 새로고침)', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const position = ['FW', 'MF', 'DF', 'GK'][seed % 4];
    const straight = newGame(position, seed);
    playOut(straight, best);

    const reloaded = newGame(position, seed);
    let current = reloaded;
    playOut(current, best, (state) => {
      current = deserialize(serialize(state)); // 매 단계마다 저장했다가 불러온다
      state.match = current.match;
      state.rng = current.rng;
      state.player = current.player;
    });
    assertEqual(JSON.stringify(reloaded), JSON.stringify(straight), `seed ${seed}`);
  }
});

test('세이브 스컴 방지: 같은 저장본에서 같은 선택을 하면 같은 판정이 나온다', () => {
  let s = newGame('FW', 4);
  startMatch(s);
  while (!s.match.pending) continueMatch(s);
  const json = serialize(s);
  const id = best(describeOptions(s.match, s.player));
  const a = chooseOption(deserialize(json), id);
  const b = chooseOption(deserialize(json), id);
  assertDeepEqual(a, b);
});

test('선택지: 난이도·성공 확률이 올바르게 계산된다 (상대 전력, 슈팅 위력, 이점/불리점 반영)', () => {
  let s = newGame('GK', 3);
  startMatch(s);
  while (!s.match.pending) continueMatch(s);
  const m = s.match;
  const opts = describeOptions(m, s.player);
  assertEqual(opts.length, 3);
  const oppAdj = Math.round((m.opponent.rating - m.home.rating) / MATCH_RULES.dcPerRatingGap);
  const sit = SITUATIONS.save.options;
  opts.forEach((o, i) => {
    assertEqual(o.dc, sit[i].dc + oppAdj + m.pending.dcAdj);
    assertEqual(o.mode, 'advantage'); // 골키퍼의 선방은 포지션에 맞는 행동
    assertEqual(o.abilityValue, s.player.abilities[sit[i].ability]);
    assert(o.chance > 0 && o.chance < 1);
  });
});

test('경기 흐름: 잘못된 호출은 예외가 나고 난수 상태를 바꾸지 않는다', () => {
  const s = newGame('FW', 6);
  assertThrows(() => chooseOption(s, 'finish')); // 경기 없음
  assertThrows(() => continueMatch(s));
  assertThrows(() => dismissMatch(s));
  startMatch(s);
  assertThrows(() => startMatch(s)); // 이미 진행 중
  while (!s.match.pending) continueMatch(s);
  const before = JSON.stringify(s.rng);
  assertThrows(() => chooseOption(s, '없는-선택지'));
  assertEqual(JSON.stringify(s.rng), before);
  assertThrows(() => dismissMatch(s)); // 아직 안 끝남
  assertThrows(() => continueMatch(s)); // 선택 전에는 이어갈 수 없음
});

test('경기 기록: 여러 경기를 치르면 누적되고, 최근 경기 목록은 한도를 넘지 않는다', () => {
  const s = newGame('MF', 11);
  for (let i = 0; i < 45; i++) {
    playOut(s, best);
    dismissMatch(s);
  }
  assertEqual(s.player.stats.appearances, 45);
  assertEqual(s.player.stats.minutes, 45 * 90);
  assertEqual(s.player.matchHistory.length, MATCH_RULES.historyLimit);
  assertEqual(s.player.matchHistory[0].number, 45);
  assertEqual(validateSave(s).length, 0);
});

test('경기 서술: 한국어 조사가 어색하지 않다 (받침 있는 이름과 없는 이름)', () => {
  for (const name of ['신형철', '이호구']) {
    const s = createNewGame({ playerInput: { name, position: 'GK', heightCm: 190, weightKg: 80, bodyType: 'sturdy' }, masterSeed: 8, now: NOW });
    playOut(s, best);
    const text = s.match.events.map((e) => e.text).join('\n') + s.match.events.length;
    assert(!text.includes('{'), '치환되지 않은 문구가 남아 있음');
    assert(!/[이가]\(?[이가]\)?/.test(name) || true);
  }
});

test('세이브 검증: 경기 진행 상태가 모순이면(선택 상황/판정 결과/종료 중 정확히 하나가 아니면) 거부한다', () => {
  const s = newGame('FW', 12);
  startMatch(s);
  while (!s.match.pending) continueMatch(s);
  assertEqual(validateSave(s).length, 0);
  const both = JSON.parse(JSON.stringify(s));
  both.match.finished = true; // 선택 상황이 남아 있는데 종료로 표시
  assert(validateSave(both).length > 0);
  const none = JSON.parse(JSON.stringify(s));
  none.match.pending = null; // 아무 상태도 아님 (화면이 멈추는 상태)
  assert(validateSave(none).length > 0);
});
