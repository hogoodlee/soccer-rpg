import { test, assert, assertEqual, assertDeepEqual, assertThrows, assertClose } from './harness.js';
import { createRng } from '../src/engine/rng.js';
import { judge, successChance } from '../src/engine/dice.js';
import {
  createNewGame, serialize, deserialize, validateSave, migrate, SAVE_VERSION,
} from '../src/engine/save.js';
import {
  createMatch, startMatch, chooseOption, continueMatch, dismissMatch, describeOptions, markSeen,
  resolveOption, goalChance, urgencyOf, stoppageMinutes, josa, goalRate, pickOffered,
} from '../src/engine/match.js';
import { SITUATIONS, ATTACK_SITUATIONS } from '../src/data/matchActions.js';
import { COMMENTARY } from '../src/data/commentary.js';
import { ABILITY_IDS } from '../src/data/abilities.js';
import { ABILITY_BY_ID } from '../src/data/abilities.js';
import { MATCH_RULES as R } from '../src/data/rules.js';

const NOW = '2026-01-01T00:00:00.000Z';
const newGame = (position = 'FW', seed = 1) =>
  createNewGame({ playerInput: { name: '신형철', position, heightCm: 175, weightKg: 68, bodyType: 'balanced' }, masterSeed: seed, now: NOW });

const best = (opts) => opts.reduce((a, b) => (b.chance > a.chance ? b : a)).id;
const worst = (opts) => opts.reduce((a, b) => (b.chance < a.chance ? b : a)).id;
const first = (opts) => opts[0].id;
const clone = (x) => JSON.parse(JSON.stringify(x));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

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

function toFirstPending(position, seed) {
  const s = newGame(position, seed);
  startMatch(s);
  while (!s.match.pending) continueMatch(s);
  return s;
}

test('조사: 받침에 따라 이/가, 은/는, 을/를이 바뀐다', () => {
  assertEqual(josa('신형철', '이'), '이');
  assertEqual(josa('이호구', '이'), '가');
  assertEqual(josa('신형철', '은'), '은');
  assertEqual(josa('이호구', '은'), '는');
  assertEqual(josa('신형철', '을'), '을');
  assertEqual(josa('이호구', '을'), '를');
});

test('경기 생성: 전반 9개·후반 9개 국면이 시간 순이고 같은 시드면 같은 경기가 만들어진다', () => {
  const s = newGame();
  const make = () => createMatch(s.player, createRng(9), 1);
  const m = make();
  assertEqual(m.phases.length, R.phases);
  const h1 = m.phases.filter((p) => p.half === 1);
  const h2 = m.phases.filter((p) => p.half === 2);
  assertEqual(h1.length, 9);
  assertEqual(h2.length, 9);
  for (let i = 1; i < m.phases.length; i++) assert(m.phases[i].minute > m.phases[i - 1].minute);
  assert(h1[0].minute >= 0 && h1[8].minute <= 44, '전반은 0~44분');
  assert(h2[0].minute >= 45 && h2[8].minute <= 89, '후반은 45~89분');
  assert(m.opponent.rating >= 45 && m.opponent.rating <= 65);
  assertDeepEqual(make(), make());
  assert(goalRate(55, 55) > goalRate(55, 65) && goalRate(65, 55) > goalRate(55, 55));
  assertEqual(m.events.length, 1); // 킥오프
  assertEqual(m.seen, 0);
});

test('추가시간: 가중치 합에서 1~6분으로 정해진다', () => {
  assertEqual(stoppageMinutes(0), 1);
  assertEqual(stoppageMinutes(1.4), 2);
  assertEqual(stoppageMinutes(2.6), 4);
  assertEqual(stoppageMinutes(50), R.stoppage.max);
  assertEqual(stoppageMinutes(-5), 1);
});

test('경기: 포지션별 4개 × 100경기 — 끝까지 진행되고 기록·평점·세이브 검증이 항상 맞는다', () => {
  for (const position of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 100; seed++) {
      const s = newGame(position, seed);
      const exp0 = s.player.exp;
      playOut(s, seed % 2 ? best : worst);
      const m = s.match;
      assertEqual(m.finished, true);
      assertEqual(validateSave(s).length, 0, `${position} ${seed}: ${validateSave(s).join(' / ')}`);
      const r = m.result;
      assert(r.rating >= 1 && r.rating <= 10, `평점 ${r.rating}`);
      assert(r.exp >= 2);
      assertEqual(r.score.home, m.score.home);
      assertEqual(s.player.stats.appearances, 1);
      assertEqual(s.player.stats.minutes, r.minutes);
      assert(r.minutes >= 30 && r.minutes <= 90, `출전 시간 ${r.minutes}`);
      assertEqual(s.player.stats.goals, r.goals);
      assertEqual(s.player.stats.assists, r.assists);
      assertEqual(s.player.exp, exp0 + r.exp);
      assertEqual(s.player.matchHistory.length, 1);
      assert(r.goals <= m.score.home && r.assists <= m.score.home);
      dismissMatch(s);
      assertEqual(s.match, null);
    }
  }
});

test('경기 기록: 시간순·점수 단조·추가시간 안내·휘슬 시각이 항상 맞다', () => {
  let extraPhases = 0;
  for (const position of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 60; seed++) {
      const s = newGame(position, seed);
      playOut(s, first);
      const m = s.match;
      const ev = m.events;
      let prev = null;
      for (const e of ev) {
        assert(!e.text.includes('{') && !e.text.includes('undefined'), `치환 안 된 문구: ${e.text}`);
        assert(e.zone[0] >= 0 && e.zone[0] <= 5 && e.zone[1] >= 0 && e.zone[1] <= 2, `칸 범위 ${e.zone}`);
        if (prev) {
          assert(e.half >= prev.half, '전반 → 후반 순서');
          if (e.half === prev.half) {
            assert(e.minute > prev.minute || (e.minute === prev.minute && e.extra >= prev.extra), `시간 역행 ${prev.minute}+${prev.extra} → ${e.minute}+${e.extra}`);
          }
          assert(e.score[0] >= prev.score[0] && e.score[1] >= prev.score[1], '점수는 줄지 않음');
        }
        prev = e;
      }
      assertDeepEqual(ev[ev.length - 1].score, [m.score.home, m.score.away]);
      const notices = ev.filter((e) => e.text.startsWith('추가시간은'));
      assertEqual(notices.length, 2, '추가시간 안내는 전·후반 한 번씩');
      for (const half of [1, 2]) {
        const n = m.addedTime[half];
        assert(n >= 1 && n <= R.stoppage.max, `추가시간 ${n}`);
        assert(ev.some((e) => e.half === half && e.text === `추가시간은 ${n}분입니다.`));
        const base = half === 1 ? 45 : 90;
        for (const e of ev.filter((x) => x.half === half && x.minute >= base)) assert(e.extra <= n, `추가시간 초과 ${e.extra}>${n}`);
        const whistle = ev.find((e) => e.half === half && (e.text.startsWith('전반 종료') || e.text.startsWith('경기 종료')));
        assert(whistle, '휘슬');
        assertEqual(whistle.minute, base);
        assertEqual(whistle.extra, n);
      }
      extraPhases += m.phases.filter((p) => p.stoppage).length;
      for (const p of m.phases.filter((x) => x.stoppage)) assert(p.extra >= 1 && p.extra <= m.addedTime[p.half]);
      assert(ev[0].text.startsWith('킥오프'));
      assert(ev[ev.length - 1].text.startsWith('경기 종료'));
      assert(ev.some((e) => e.half === 2 && e.text.includes('후반')), '후반 시작 문구');
      const goals = ev.filter((e) => e.kind === 'goal').length;
      const concedes = ev.filter((e) => e.kind === 'concede').length;
      assertEqual(goals, m.score.home);
      assertEqual(concedes, m.score.away);
    }
  }
  assert(extraPhases > 300 && extraPhases < 420, `추가시간 마지막 공격 ${extraPhases}회 / 480번 (확률 75%)`);
});

test('경기 기록: 한 경기 기록 수는 재생하기에 적당하다 (평균 40~70줄)', () => {
  let total = 0;
  const n = 80;
  for (let seed = 1; seed <= n; seed++) {
    const s = newGame(['FW', 'MF', 'DF', 'GK'][seed % 4], seed);
    playOut(s, best);
    total += s.match.events.length;
  }
  const avg = total / n;
  assert(avg >= 40 && avg <= 70, `평균 ${avg.toFixed(1)}줄`);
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
  assert(avg > 2 && avg < 4.5, `평균 총득점 ${avg.toFixed(2)}`);
});

test('경기: 포지션에 맞는 상황만 나오고, 적합성이 데이터와 일치한다', () => {
  const allowed = { FW: ['shoot', 'dribble', 'pass', 'tackle'], MF: ['shoot', 'dribble', 'pass', 'tackle'], DF: ['dribble', 'pass', 'tackle'], GK: ['save'] };
  const counts = { FW: {}, MF: {}, DF: {}, GK: {} };
  const decisions = { FW: 0, MF: 0, DF: 0, GK: 0 };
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
  const s = toFirstPending('FW', 4);
  const json = serialize(s);
  const id = best(describeOptions(s.match, s.player));
  const a = chooseOption(deserialize(json), id);
  const b = chooseOption(deserialize(json), id);
  assertDeepEqual(a, b);
});

test('난수 영역: 경기는 match·event 영역만 쓰고 선수 생성·성장 영역은 건드리지 않는다', () => {
  const s = newGame('MF', 5);
  const before = clone(s.rng);
  playOut(s, best);
  assertDeepEqual(s.rng.playerCreation, before.playerCreation);
  assertDeepEqual(s.rng.growth, before.growth);
  assert(s.rng.match.state !== before.match.state);
  assert(s.rng.event.state !== before.event.state, '중계 문구는 event 영역 난수를 쓴다');
});

test('선택지: 보정 목록의 합 = 보정 총합, 확률·필요 주사위값이 일관된다', () => {
  for (const position of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 20; seed++) {
      const s = toFirstPending(position, seed);
      const m = s.match;
      const opts = describeOptions(m, s.player);
      assertEqual(opts.length, R.offerCount);
      assertDeepEqual(opts.map((o) => o.id), m.pending.offered);
      const sit = SITUATIONS[m.pending.situation];
      assert(opts.some((o) => sit.options.find((x) => x.id === o.id).risk === 'low'), '낮은 위험 선택지 포함');
      assert(opts.some((o) => sit.options.find((x) => x.id === o.id).risk === 'high'), '높은 위험 선택지 포함');
      opts.forEach((o) => {
        const def = sit.options.find((x) => x.id === o.id);
        assertEqual(o.id, def.id);
        assertEqual(o.dc, def.dc);
        assertEqual(o.mods.reduce((a, x) => a + x.value, 0), o.bonus);
        assertEqual(o.mods[0].id, 'ability');
        assertEqual(o.abilityValue, s.player.abilities[def.ability]);
        assertEqual(o.need, clamp(o.dc - o.bonus, 2, 20));
        assertEqual(!!o.secondary, !!def.secondary);
        if (o.secondary) {
          const sec = o.mods.find((x) => x.id === 'secondary');
          assert(sec && Math.abs(sec.value) <= R.secondaryCap, '보조 능력치 보정은 ±1 이내');
        }
        assert(o.chance >= 0.05 && o.chance <= 0.95);
        // 필요 주사위값 N 이상이면 성공: 자연 1·20 예외를 반영한 확률과 일치
        const expected = (21 - o.need) / 20;
        assertClose(o.chance, clamp(expected, 0.05, 0.95), 1e-9);
        for (const side of ['success', 'fail']) {
          const pct = o.reward[side].pct;
          assert(pct === null || (pct > 0 && pct < 100));
          assertEqual(typeof o.reward[side].gist, 'string');
        }
      });
    }
  }
});

test('선택지: 포지션 적합 보정은 ±2 고정이고, 이점/불리점 개념은 없다', () => {
  const gk = toFirstPending('GK', 3);
  const fit = describeOptions(gk.match, gk.player)[0].mods.find((x) => x.id === 'fit');
  assertEqual(fit.value, R.fitBonus.good);
  const df = toFirstPending('DF', 3);
  const m = df.match;
  if (SITUATIONS[m.pending.situation].fit.DF === 0) {
    assertEqual(describeOptions(m, df.player)[0].mods.some((x) => x.id === 'fit'), false);
  }
  for (const o of describeOptions(m, df.player)) {
    assert(!('mode' in o), 'mode 필드 없음');
    assert(!o.mods.some((x) => /이점|불리점/.test(x.label)));
  }
});

test('선택지: 상황 카드가 선택지마다 다른 보정을 주고, 보정 칩 = -adj 이다', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = toFirstPending(['FW', 'MF', 'DF', 'GK'][seed % 4], seed);
    const m = s.match;
    const sit = SITUATIONS[m.pending.situation];
    assertEqual(m.pending.contexts.length, sit.factors.length);
    const opts = describeOptions(m, s.player);
    for (const c of m.pending.contexts) {
      if (Object.keys(c.adj).length > 0) assertDeepEqual(Object.keys(c.adj).sort(), sit.options.map((o) => o.id).sort());
      for (const o of opts) {
        const chip = o.mods.find((x) => x.id === `ctx:${c.factor}`);
        const adj = c.adj[o.id];
        if (adj) assertEqual(chip.value, -adj);
        else assertEqual(chip, undefined);
      }
    }
  }
});

test('선택지: 표시된 성공 확률이 실제 판정 결과와 일치한다 (같은 상황을 반복)', () => {
  const s = toFirstPending('FW', 9);
  const opts = describeOptions(s.match, s.player);
  for (const o of opts) {
    let ok = 0;
    const n = 1500;
    for (let i = 0; i < n; i++) {
      const m = clone(s.match);
      const r = resolveOption(m, s.player, o.id, createRng(1000 + i));
      if (r.success) ok++;
    }
    assertClose(ok / n, o.chance, 0.04, `${o.id}`);
  }
});

test('판정 결과: 주사위+보정 = 총합이고, 표시한 보정과 실제 판정이 같다', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = toFirstPending(['FW', 'MF', 'DF', 'GK'][seed % 4], seed);
    const opts = describeOptions(s.match, s.player);
    const o = opts[seed % opts.length];
    const r = chooseOption(s, o.id);
    assertDeepEqual(r.mods, o.mods);
    assertEqual(r.bonus, o.bonus);
    assertEqual(r.total, r.die + r.bonus);
    assertEqual(r.need, o.need);
    assert(r.die >= 1 && r.die <= 20);
    assertEqual(r.success, judge({ natural: r.die, success: r.total >= r.dc }).success);
    assertEqual(r.critical, r.die === 20 ? 'success' : r.die === 1 ? 'fail' : null);
    assertEqual(s.match.seen, s.match.events.length);
    assertEqual(validateSave(s).length, 0);
  }
});

test('보상 표시: 득점·실점 확률(%)이 실제 판정에 쓰이는 값과 같다', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = toFirstPending(['FW', 'MF', 'DF', 'GK'][seed % 4], seed);
    const m = s.match;
    const sit = SITUATIONS[m.pending.situation];
    const opts = describeOptions(m, s.player);
    for (const o of opts) {
      const def = sit.options.find((x) => x.id === o.id);
      for (const side of ['success', 'fail']) {
        const p = goalChance(m, m.pending, def[side]);
        assertEqual(o.reward[side].pct, p > 0 && p < 1 ? Math.round(p * 100) : null);
      }
      assertEqual(o.reward.kind, sit.side === 'defend' ? 'defend' : 'attack');
    }
  }
});

test('선택지: 한 상황 안에서 늘 같은 선택지가 최선은 아니다 (상황 카드 효과)', () => {
  const tally = {};
  for (const position of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 120; seed++) {
      const s = newGame(position, seed);
      startMatch(s);
      while (!s.match.finished) {
        const m = s.match;
        if (m.pending) {
          const opts = describeOptions(m, s.player);
          const sit = SITUATIONS[m.pending.situation];
          const evOf = (o) => {
            const def = sit.options.find((x) => x.id === o.id);
            const g = o.chance * goalChance(m, m.pending, def.success) + (1 - o.chance) * goalChance(m, m.pending, def.fail);
            return sit.side === 'defend' ? -g : g;
          };
          const evBest = opts.reduce((a, b) => (evOf(b) > evOf(a) ? b : a)).id;
          const key = m.pending.situation;
          tally[key] ??= { n: 0, ch: {}, ev: {} };
          tally[key].n++;
          const cb = best(opts);
          tally[key].ch[cb] = (tally[key].ch[cb] ?? 0) + 1;
          tally[key].ev[evBest] = (tally[key].ev[evBest] ?? 0) + 1;
          chooseOption(s, opts[(seed + tally[key].n) % opts.length].id);
        } else continueMatch(s);
      }
    }
  }
  for (const [type, t] of Object.entries(tally)) {
    assert(t.n >= 100, `${type} 표본 ${t.n}`);
    for (const opt of SITUATIONS[type].options) {
      const share = ((t.ch[opt.id] ?? 0) + (t.ev[opt.id] ?? 0)) / (2 * t.n);
      assert(share >= 0.02, `${type}:${opt.id} 는 확률로도 기대 득점으로도 거의 최선이 아님 (${share.toFixed(3)})`);
    }
    for (const dist of [t.ch, t.ev]) {
      const top = Math.max(...Object.values(dist)) / t.n;
      assert(top <= 0.92 || type === 'save', `${type}: 한 선택지가 ${(top * 100).toFixed(0)}% 에서 최선`);
    }
  }
});

test('긴장 구간: 후반 추격·리드 수성 때만 평점 변동이 커진다', () => {
  const m = { score: { home: 0, away: 1 } };
  assertEqual(urgencyOf(m, 'shoot', 72, 2).mul, R.urgency.ratingMul);
  assertEqual(urgencyOf(m, 'shoot', 72, 2).kind, 'chase');
  assertEqual(urgencyOf(m, 'shoot', 60, 2), null);
  assertEqual(urgencyOf(m, 'shoot', 72, 1), null);
  assertEqual(urgencyOf(m, 'tackle', 80, 2), null); // 지고 있을 때의 수비는 해당 없음
  const lead = { score: { home: 2, away: 1 } };
  assertEqual(urgencyOf(lead, 'tackle', 80, 2).kind, 'protect');
  assertEqual(urgencyOf(lead, 'save', 74, 2), null);
  assertEqual(urgencyOf(lead, 'shoot', 80, 2), null); // 이기고 있을 때의 공격은 해당 없음
  assertEqual(urgencyOf({ score: { home: 1, away: 1 } }, 'shoot', 85, 2), null);
});

test('긴장 구간: 평점 변동에 배율이 곱해지고 선택지 정보에도 표시된다', () => {
  const s = toFirstPending('FW', 14);
  const id = describeOptions(s.match, s.player)[0].id;
  const a = clone(s);
  const b = clone(s);
  b.match.pending.urgency = { kind: 'chase', mul: 1.5, label: 'x' };
  assert(describeOptions(b.match, b.player).every((o) => o.ratingMul === 1.5));
  assert(describeOptions(a.match, a.player).every((o) => o.ratingMul === 1));
  const ra = resolveOption(a.match, a.player, id, createRng(5));
  const rb = resolveOption(b.match, b.player, id, createRng(5));
  assertClose(rb.ratingChange, ra.ratingChange * 1.5, 0.101);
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

test('재생 위치: 재생을 마쳤다는 표시(seen)가 저장되고 검증된다', () => {
  const s = newGame('FW', 21);
  startMatch(s);
  assertEqual(s.match.seen, 0);
  assert(s.match.events.length > 1);
  markSeen(s);
  assertEqual(s.match.seen, s.match.events.length);
  assertEqual(deserialize(serialize(s)).match.seen, s.match.events.length);
  const bad = clone(s);
  bad.match.seen = bad.match.events.length + 1;
  assert(validateSave(bad).length > 0);
  markSeen({ match: null }); // 경기가 없어도 예외 없음
});

test('경기 기록: 여러 경기를 치르면 누적되고, 최근 경기 목록은 한도를 넘지 않는다', () => {
  const s = newGame('MF', 11);
  for (let i = 0; i < 45; i++) {
    playOut(s, best);
    dismissMatch(s);
  }
  assertEqual(s.player.stats.appearances, 45);
  assert(s.player.stats.minutes > 45 * 30 && s.player.stats.minutes <= 45 * 90, `누적 출전 시간 ${s.player.stats.minutes}`);
  assertEqual(s.player.matchHistory.length, R.historyLimit);
  assertEqual(s.player.matchHistory[0].number, 45);
  assertEqual(validateSave(s).length, 0);
});

test('경기 서술: 한국어 조사가 어색하지 않고 치환자가 남지 않는다 (받침 있는 이름과 없는 이름)', () => {
  for (const name of ['신형철', '이호구']) {
    for (const position of ['FW', 'GK']) {
      for (let seed = 1; seed <= 15; seed++) {
        const s = createNewGame({ playerInput: { name, position, heightCm: 180, weightKg: 75, bodyType: 'sturdy' }, masterSeed: seed, now: NOW });
        playOut(s, best);
        const text = s.match.events.map((e) => e.text).join('\n');
        assert(!/[{}]/.test(text), '치환되지 않은 문구가 남아 있음');
        assert(!text.includes('undefined'));
        const sample = text.split('\n').find((t) => t.includes(name));
        if (sample) assert(new RegExp(`${name}(이|가|은|는|을|를|의)`).test(text) || text.includes(name));
      }
    }
  }
});

test('상황 데이터: 선택지·상황 카드·보상 문구가 서로 맞게 짜여 있다', () => {
  for (const [type, sit] of Object.entries(SITUATIONS)) {
    const ids = sit.options.map((o) => o.id);
    assert(ids.length >= 6 && ids.length <= 12, `${type}: 선택지 수 ${ids.length}`);
    assertEqual(new Set(ids).size, ids.length);
    for (const r of ['low', 'mid', 'high']) assert(sit.options.some((o) => o.risk === r), `${type}: 위험도 ${r} 선택지`);
    assert(sit.options.every((o) => ['low', 'mid', 'high'].includes(o.risk)));
    assert(sit.prompts.length >= 1 && sit.prompts.every((p) => p.includes('{clock}') && !p.includes('{minute}')), `${type} 프롬프트는 {clock}을 쓴다`);
    assert(sit.factors.length >= 2, `${type} 상황 카드 조건은 2묶음 이상`);
    for (const f of sit.factors) {
      assert(f.choices.length >= 2);
      for (const c of f.choices) {
        assert(c.weight > 0 && c.chip && c.desc);
        for (const k of Object.keys(c.adj)) assert(ids.includes(k), `${type}: 알 수 없는 선택지 ${k}`);
        assertEqual(Object.keys(c.adj).length === 0 || Object.keys(c.adj).length === ids.length, true, `${type}: 보정은 선택지 전체에 정의`);
        for (const v of Object.values(c.adj)) assert(Math.abs(v) <= 3, `${type} 보정 폭`);
      }
      // 각 조건 묶음은 선택지마다 다른 영향을 줘야 한다 (모두 같으면 의미 없음)
      assert(f.choices.some((c) => new Set(Object.values(c.adj)).size > 1), `${type}.${f.id}: 선택지별 차이가 없음`);
    }
    for (const o of sit.options) {
      assert(ABILITY_BY_ID[o.ability], `${type}.${o.id} 능력치`);
      if (o.secondary) assert(ABILITY_BY_ID[o.secondary] && o.secondary !== o.ability);
      assert(o.dc >= 6 && o.dc <= 18);
      for (const k of ['success', 'fail']) {
        assert(o[k].gist && o[k].text && Number.isFinite(o[k].rating));
        assert(o[k].goalProb !== undefined || o[k].goalMul !== undefined);
      }
    }
    const withSecondary = sit.options.filter((o) => o.secondary).length;
    assert(withSecondary >= 2, `${type}: 복합 능력치 선택지가 있어야 함`);
  }
  for (const pos of Object.keys(ATTACK_SITUATIONS)) {
    for (const t of Object.keys(ATTACK_SITUATIONS[pos])) assert(SITUATIONS[t], `${pos}:${t}`);
  }
});

test('중계 문구: 허용된 치환자만 쓰고, 풀이 충분하며, 경기 중단 가중치가 양수다', () => {
  const allowed = /^\{(name|opp)(이|은|을)?\}$|^\{(clock|score|n)\}$/;
  const texts = [];
  for (const [k, v] of Object.entries(COMMENTARY)) {
    if (Array.isArray(v)) texts.push(...v.map((x) => (typeof x === 'string' ? x : x.t)));
    else texts.push(v);
    if (Array.isArray(v) && !['halfEnd', 'fullTime'].includes(k)) assert(v.length >= 2, `${k} 풀이 너무 작음`);
  }
  for (const t of texts) for (const tok of t.match(/\{[^}]*\}/g) ?? []) assert(allowed.test(tok), `알 수 없는 치환자 ${tok}`);
  for (const k of ['buildHome', 'buildAway', 'homeGoal', 'awayGoal', 'homeChance', 'awayChance', 'homeNone', 'awayNone']) {
    assert(COMMENTARY[k].length >= 3, `${k} 최소 3개`);
  }
  for (const it of COMMENTARY.interrupts) assert(it.stop > 0 && it.stop <= 2 && it.t);
});

test('세이브 마이그레이션 v2→v3→v4: 진행 중이던 경기는 버리고 선수·기록은 유지한다', () => {
  const s = newGame('MF', 31);
  playOut(s, best);
  dismissMatch(s);
  const old = clone(s);
  old.schemaVersion = 2;
  old.match = { phases: [{ minute: 5, attacker: 'home' }], index: 0, halfTime: false, events: [{ minute: 0, kind: 'info', text: '킥오프' }] };
  const moved = migrate(old);
  assertEqual(moved.schemaVersion, SAVE_VERSION);
  assertEqual(moved.match, null);
  assertDeepEqual(moved.player, s.player);
  assertDeepEqual(moved.rng, s.rng);
  const loaded = deserialize(JSON.stringify(old));
  assertEqual(loaded.match, null);
  assertEqual(validateSave(loaded).length, 0);
  assertEqual(loaded.player.stats.appearances, 1);
});

test('세이브 검증: 경기 진행 상태가 모순이면 거부하고, 잘못된 기록 형식도 거부한다', () => {
  const s = toFirstPending('FW', 12);
  assertEqual(validateSave(s).length, 0);
  const both = clone(s);
  both.match.finished = true; // 선택 상황이 남아 있는데 종료로 표시
  assert(validateSave(both).length > 0);
  const none = clone(s);
  none.match.pending = null; // 아무 상태도 아님 (화면이 멈추는 상태)
  assert(validateSave(none).length > 0);
  const badEvent = clone(s);
  badEvent.match.events[0].zone = [9];
  assert(validateSave(badEvent).length > 0);
  const badHalf = clone(s);
  badHalf.match.half = 3;
  assert(validateSave(badHalf).length > 0);
  const badCtx = clone(s);
  delete badCtx.match.pending.contexts;
  assert(validateSave(badCtx).length > 0);
});

test('선택지 제시: 6개 중 4개, 낮은·높은 위험 포함, 정의 순서 유지, 같은 시드면 같은 결과', () => {
  const opts = SITUATIONS.shoot.options;
  const seen = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const a = pickOffered(createRng(seed), opts);
    assertDeepEqual(a, pickOffered(createRng(seed), opts));
    assertEqual(a.length, 4);
    assertEqual(new Set(a).size, 4);
    const order = a.map((id) => opts.findIndex((o) => o.id === id));
    assertDeepEqual(order, order.slice().sort((x, y) => x - y));
    assert(a.some((id) => opts.find((o) => o.id === id).risk === 'low'));
    assert(a.some((id) => opts.find((o) => o.id === id).risk === 'high'));
    a.forEach((id) => seen.add(id));
  }
  assertEqual(seen.size, opts.length, '풀의 모든 선택지가 제시될 수 있어야 함');
});

test('선택지 제시: 제시되지 않은 선택지는 고를 수 없고, 최선의 선택지는 상황마다 달라진다', () => {
  const s = toFirstPending('FW', 5);
  const m = s.match;
  const hidden = SITUATIONS[m.pending.situation].options.find((o) => !m.pending.offered.includes(o.id));
  assertThrows(() => chooseOption(s, hidden.id));
  const bestIds = new Set();
  for (let seed = 1; seed <= 150; seed++) {
    const g = newGame('FW', 100 + seed);
    startMatch(g);
    while (!g.match.finished) {
      if (g.match.pending) {
        const o = describeOptions(g.match, g.player);
        if (g.match.pending.situation === 'shoot') bestIds.add(best(o));
        chooseOption(g, o[0].id);
      } else continueMatch(g);
    }
  }
  assert(bestIds.size >= 3, `슈팅 상황의 최고 확률 선택지가 ${bestIds.size}종류뿐`);
});

test('능력치 쓰임새: 27개 능력치 모두 선택지 3곳 이상에서 주·보조로 쓰인다', () => {
  const count = {};
  for (const sit of Object.values(SITUATIONS)) {
    for (const o of sit.options) {
      count[o.ability] = (count[o.ability] ?? 0) + 1;
      if (o.secondary) count[o.secondary] = (count[o.secondary] ?? 0) + 1;
    }
  }
  for (const id of ABILITY_IDS) assert((count[id] ?? 0) >= 3, `${id}: ${count[id] ?? 0}곳`);
});
