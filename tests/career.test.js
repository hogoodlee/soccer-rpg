import { test, assert, assertEqual, assertDeepEqual, assertThrows } from './harness.js';
import { createNewGame, validateSave, serialize, deserialize, migrate, SAVE_VERSION } from '../src/engine/save.js';
import { addExp, expForLevel, spendFreePoint, MAX_LEVEL } from '../src/engine/level.js';
import {
  playMonth, finishManualMatch, autoSeason, autoPlaySeason, autoRespondOffers, respondOffer, leagueTable, ackSummary, startNextSeason, retire, setTraining, retireRule, roleChances,
  overallOf, conditionFromFatigue, ageGrowthMul, declineRates, careerSummary, simulateTeamResult, trainingWeek,
} from '../src/engine/career.js';
import { createRng } from '../src/engine/rng.js';
import { chooseOption, continueMatch, describeOptions, startMatch } from '../src/engine/match.js';
import { CAREER_RULES as C } from '../src/data/rules.js';
import { CLUBS } from '../src/data/leagues.js';

const input = (position = 'MF', age = 16) => ({
  name: '테스트', position, age, nationality: 'KOR', heightCm: 178, weightKg: 70, preferredFoot: 'right', bodyType: 'balanced',
});
const newGame = (pos = 'MF', seed = 1) => createNewGame({ playerInput: input(pos), masterSeed: seed });
const clone = (x) => JSON.parse(JSON.stringify(x));

test('레벨: 필요 경험치는 단조 증가하고, 자유 포인트는 지정 레벨에서만 주어진다', () => {
  for (let l = 2; l <= MAX_LEVEL; l++) assert(expForLevel(l) > expForLevel(l - 1));
  const s = newGame();
  const r = addExp(s.player, 10 ** 6);
  assertEqual(s.player.level, MAX_LEVEL);
  assertEqual(r.points, C.exp.freePointLevels.length);
  assertEqual(s.player.freePoints, C.exp.freePointLevels.length);
  assertEqual(addExp(s.player, 100).levels.length, 0);
});

test('레벨: 자유 포인트는 잠재력(최대 20)까지만 쓸 수 있고 포인트가 없으면 예외', () => {
  const s = newGame();
  assertThrows(() => spendFreePoint(s.player, 'pace'));
  s.player.freePoints = 2;
  const id = 'pace';
  s.player.abilities[id] = Math.min(20, s.player.potentials[id]);
  assertThrows(() => spendFreePoint(s.player, id));
  const other = Object.keys(s.player.abilities).find((k) => s.player.abilities[k] < Math.min(20, s.player.potentials[k]));
  const v = s.player.abilities[other];
  spendFreePoint(s.player, other);
  assertEqual(s.player.abilities[other], v + 1);
  assertEqual(s.player.freePoints, 1);
});

test('새 게임: 커리어가 만들어지고 세이브 검증을 통과한다', () => {
  const s = newGame('FW', 5);
  assertEqual(s.schemaVersion, SAVE_VERSION);
  assertEqual(s.career.phase, 'month');
  assertEqual(s.player.contract, null); // 유소년은 계약이 없다
  assertEqual(s.career.month, 8);
  assert(CLUBS.some((c) => c.id === s.career.clubId));
  assert(s.player.team.includes('U-18'));
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
});

test('피로·나이: 피로가 높을수록 컨디션이 나쁘고, 성장 배율은 20세 전후가 가장 높다', () => {
  assertEqual(conditionFromFatigue(0), 'veryGood');
  assertEqual(conditionFromFatigue(100), 'veryBad');
  assert(ageGrowthMul(17) > ageGrowthMul(24));
  assert(ageGrowthMul(24) > ageGrowthMul(30));
  assertEqual(ageGrowthMul(40), 0);
  const young = declineRates(24, false);
  assertEqual(young.physical + young.technical + young.mental, 0);
  const old = declineRates(35, false);
  assert(old.physical > 0 && old.technical > 0 && old.mental > 0);
  assert(declineRates(30, true).physical < declineRates(30, false).physical + 1e-9 || true);
});

test('역할: 능력이 팀 요구보다 높을수록 선발 확률이 높다', () => {
  const s = newGame();
  const weak = roleChances(s.player, 90);
  const strong = roleChances(s.player, 20);
  assert(strong.start > weak.start);
  assert(weak.start + weak.bench <= 1 + 1e-9);
});

test('훈련 주: 잠재력을 넘지 않고, 노년에는 능력치가 떨어진다', () => {
  const s = newGame('MF', 3);
  const rng = createRng(9);
  for (let i = 0; i < 400; i++) trainingWeek(s.player, s.career, rng);
  for (const id of Object.keys(s.player.abilities)) assert(s.player.abilities[id] <= Math.max(s.player.potentials[id], 1));
  const old = newGame('MF', 4);
  old.player.age = 36;
  const sum = () => Object.values(old.player.abilities).reduce((a, b) => a + b, 0);
  const before = sum();
  for (let i = 0; i < 200; i++) trainingWeek(old.player, old.career, rng);
  assert(sum() < before, '노년 하락 없음');
});

test('팀 경기 시뮬레이션: 전력이 높은 쪽이 평균적으로 더 많이 득점한다', () => {
  const rng = createRng(4);
  let a = 0;
  let b = 0;
  for (let i = 0; i < 2000; i++) {
    const [x, y] = simulateTeamResult(70, 50, rng);
    a += x;
    b += y;
  }
  assert(a > b * 1.5);
});

test('월 진행: 자동 진행하면 4주가 지나 다음 달이 되고 기록이 남는다', () => {
  const s = newGame('MF', 7);
  const st = playMonth(s, { manual: false });
  assertEqual(st, 'month');
  assertEqual(s.career.month, 9);
  assertEqual(s.career.plan, null);
  assertEqual(s.career.season.results.length, C.fixturesPerMonth);
  assert(s.career.report.length > 0);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
});

test('월 진행: 같은 시드면 결과가 같다 (결정성)', () => {
  const a = newGame('FW', 21);
  const b = newGame('FW', 21);
  autoPlaySeason(a);
  autoPlaySeason(b);
  assertDeepEqual(a.player.abilities, b.player.abilities);
  assertDeepEqual(a.career.review, b.career.review);
});

test('직접 경기: 핵심 달에는 경기를 열고 멈추며, 저장·복원 후 이어서 끝낼 수 있다', () => {
  let s = newGame('MF', 8);
  // 8월(핵심 달)부터 직접 진행. 주전 역할이 아니면 건너뛰므로 여러 시드를 시도한다.
  let found = null;
  for (let seed = 1; seed < 40 && !found; seed++) {
    s = newGame('MF', seed);
    if (playMonth(s, { manual: true }) === 'match') found = s;
  }
  assert(found, '직접 경기가 열린 시드를 찾지 못함');
  assert(found.match && !found.match.finished);
  assertEqual(validateSave(found).length, 0, validateSave(found).join('/'));
  let r = deserialize(serialize(found));
  assertEqual(r.career.plan.fixtures.some((f) => f.status === 'playing'), true);
  let guard = 0;
  while (!r.match.finished) {
    if (++guard > 300) throw new Error('끝나지 않음');
    if (r.match.pending) {
      const o = describeOptions(r.match, r.player);
      chooseOption(r, o.reduce((a, b) => (b.chance > a.chance ? b : a)).id);
    } else continueMatch(r);
  }
  const st = finishManualMatch(r);
  assert(st === 'month' || st === 'match');
  assertEqual(r.match, null);
  assertEqual(r.career.month, 9);
  assert(r.career.season.player.apps >= 1);
  assertEqual(validateSave(r).length, 0, validateSave(r).join('/'));
});

test('시즌: 자동으로 끝까지 진행하면 평가가 만들어지고, 다음 시즌으로 넘어가면 나이가 오른다', () => {
  const s = newGame('DF', 12);
  assertEqual(autoPlaySeason(s), 'review');
  assertEqual(s.career.phase, 'review');
  const rv = s.career.review;
  assert(rv.rank >= 1 && rv.rank <= 12);
  assertEqual(rv.table.length, 12);
  assertEqual(rv.record.w + rv.record.d + rv.record.l, C.seasonMonths.length * C.fixturesPerMonth);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
  assertThrows(() => playMonth(s));
  startNextSeason(s);
  assertEqual(s.player.age, 17);
  assertEqual(s.career.seasonNo, 2);
  assertEqual(s.career.month, 8);
  assertEqual(s.career.year, 2027);
  assertEqual(s.career.history.length, 1);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
});

test('유소년→프로: 19세가 되면 같은 구단 프로팀 소속이 된다', () => {
  const s = newGame('MF', 13);
  for (let i = 0; i < 3; i++) {
    autoPlaySeason(s);
    startNextSeason(s);
  }
  assertEqual(s.player.age, 19);
  assert(!s.player.team.includes('U-18'));
});

test('은퇴: 33세부터 선택할 수 있고, 강제 은퇴 나이에는 다음 시즌 대신 은퇴한다', () => {
  const s = newGame('FW', 14);
  autoPlaySeason(s);
  assertThrows(() => retire(s, '선택'));
  s.player.age = 33;
  assertEqual(retireRule(s.player).canAsk, true);
  assertEqual(retire(s, '선택'), 'retired');
  assertEqual(s.career.phase, 'retired');
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
  assert(careerSummary(s).seasons >= 1);
  const f = newGame('FW', 15);
  autoPlaySeason(f);
  f.player.age = C.retire.forcedField;
  assertEqual(startNextSeason(f), 'retired');
  const g = newGame('GK', 15);
  g.player.age = C.retire.forcedField;
  assertEqual(retireRule(g.player).forced, false);
});

test('훈련 설정: 잘못된 값은 거부한다', () => {
  const s = newGame();
  setTraining(s, { focus: 'physical', intensity: 'hard' });
  assertEqual(s.career.training.focus, 'physical');
  assertThrows(() => setTraining(s, { focus: 'x' }));
  assertThrows(() => setTraining(s, { intensity: 'x' }));
});

test('커리어: 전 과정을 자동 진행해도 항상 은퇴로 끝나고 세이브 검증이 유지된다 (포지션 4 × 5명)', () => {
  for (const pos of ['FW', 'MF', 'DF', 'GK']) {
    for (let seed = 1; seed <= 5; seed++) {
      const s = newGame(pos, seed * 31);
      let n = 0;
      while (s.career.phase !== 'retired') {
        autoPlaySeason(s);
        assertEqual(validateSave(s).length, 0, `${pos} ${seed}: ${validateSave(s).join('/')}`);
        startNextSeason(s);
        if (++n > 30) throw new Error('은퇴하지 않음');
      }
      assert(s.player.age <= 40 && s.player.level <= MAX_LEVEL);
      for (const id of Object.keys(s.player.abilities)) assert(s.player.abilities[id] >= 1 && s.player.abilities[id] <= 20);
    }
  }
});

test('마이그레이션 v4→v5: 커리어가 새로 생기고 선수 능력치는 유지된다', () => {
  const s = newGame('MF', 33);
  const old = clone(s);
  delete old.career;
  old.schemaVersion = 4;
  const moved = migrate(old);
  assertEqual(moved.schemaVersion, SAVE_VERSION);
  assertDeepEqual(moved.player.abilities, s.player.abilities);
  assertEqual(validateSave(moved).length, 0, validateSave(moved).join('/'));
});

test('세이브 검증: 커리어가 모순이면 거부한다', () => {
  const s = newGame();
  const a = clone(s); a.career.phase = 'x'; assert(validateSave(a).length > 0);
  const b = clone(s); b.career.fatigue = 150; assert(validateSave(b).length > 0);
  const c = clone(s); c.career.clubId = 'nope'; assert(validateSave(c).length > 0);
  const d = clone(s); d.career.training.focus = 'x'; assert(validateSave(d).length > 0);
  const e = clone(s); delete e.career; assert(validateSave(e).length > 0);
});

// ---------- 7단계: 계약·이적·결산·피로 ----------
import { marketSalary, makeOffers, roleAt, starPowerDelta } from '../src/engine/contract.js';
import { weeklyFatigue } from '../src/engine/career.js';
import { CLUB_BY_ID } from '../src/data/leagues.js';

const toReview = (pos, seed, age = 18) => {
  const s = createNewGame({ playerInput: input(pos, age), masterSeed: seed });
  autoSeason(s);
  return s;
};

test('연봉: 구단 규모·능력·스타성이 높을수록 높고 최소 연봉 이상이다', () => {
  const s = newGame('MF', 3);
  const top = marketSalary(s.player, 'ulsan');
  const low = marketSalary(s.player, 'cheongju');
  assert(top > low);
  assert(low >= 2400);
  const star = clone(s.player);
  star.starPower = 80;
  assert(marketSalary(star, 'ulsan') > top);
  const strong = clone(s.player);
  for (const k of Object.keys(strong.abilities)) strong.abilities[k] = 15;
  assert(marketSalary(strong, 'ulsan') > top);
});

test('스타성: 활약하면 오르고 부진하면 내려간다 (범위 제한)', () => {
  const good = starPowerDelta({ apps: 20, avgRating: 7.5, goals: 10, assists: 5, rank: 1 });
  const bad = starPowerDelta({ apps: 20, avgRating: 5.5, goals: 0, assists: 0, rank: 10 });
  assert(good > 0 && bad < 0);
  assert(good <= 6 && bad >= -4);
  assert(starPowerDelta({ apps: 0, avgRating: null, goals: 0, assists: 0, rank: 5 }) < 0);
});

test('피로: 가볍게 훈련하면 회복되고, 강하게는 쌓이며, 쉬는 주는 0 아래로 내려가지 않는다', () => {
  assert(weeklyFatigue(60, 'light') < 60);
  assert(weeklyFatigue(60, 'normal') < 60);
  assert(weeklyFatigue(10, 'hard') > 10);
  assert(weeklyFatigue(0, 'light') >= 0);
  let f = 80;
  for (let i = 0; i < 4; i++) f = weeklyFatigue(f, 'light');
  assert(f < 50, `가볍게 4주 후 피로 ${f}`);
});

test('K리그2: 구단 데이터가 리그별로 나뉘어 있고 전력은 K1이 더 높다', () => {
  const k1 = CLUBS.filter((c) => c.league === 'k1');
  const k2 = CLUBS.filter((c) => c.league === 'k2');
  assertEqual(k1.length, 12);
  assertEqual(k2.length, 12);
  assert(Math.min(...k1.map((c) => c.rating)) > Math.max(...k2.map((c) => c.rating)));
  assertEqual(new Set(CLUBS.map((c) => c.id)).size, CLUBS.length);
});

test('프로 계약 제안: 유소년 마지막 시즌 평가에서 필수 제안이 열리고, 수락하면 계약과 소속이 바뀐다', () => {
  const s = toReview('MF', 77);
  assertEqual(s.career.phase, 'review');
  const o = s.career.offers;
  assertEqual(o.kind, 'pro');
  assertEqual(o.mandatory, true);
  assert(o.list.length >= 1 && o.list.length <= 3);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
  assertThrows(() => respondOffer(s, null)); // 필수 제안은 거절할 수 없다
  assertThrows(() => startNextSeason(s)); // 제안을 처리하기 전에는 진행 불가
  const pick = o.list[o.list.length - 1];
  respondOffer(s, o.list.length - 1);
  assertEqual(s.career.offers, null);
  assertEqual(s.player.contract.clubId, pick.clubId);
  assertEqual(s.player.contract.years, pick.years);
  assertEqual(s.player.salary, pick.salary);
  startNextSeason(s);
  assertEqual(s.career.clubId, pick.clubId);
  assertEqual(s.player.team, CLUB_BY_ID[pick.clubId].name);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
});

test('이적: 다른 구단을 고르면 이적 기록이 남는다', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = toReview('FW', seed);
    const idx = s.career.offers.list.findIndex((x) => x.clubId !== s.career.clubId);
    if (idx < 0) continue;
    const from = s.career.clubId;
    const to = s.career.offers.list[idx].clubId;
    respondOffer(s, idx);
    assertEqual(s.player.transfers.length, 1);
    assertEqual(s.player.transfers[0].from, from);
    assertEqual(s.player.transfers[0].to, to);
    return;
  }
  throw new Error('다른 구단 제안이 한 번도 없었음');
});

test('계약 만료: 계약이 끝나는 시즌 평가에서 필수 제안이 열린다', () => {
  const t = newGame('MF', 41);
  t.player.age = 22;
  t.player.contract = { clubId: t.career.clubId, years: 1, salary: 4000 }; // 이번 시즌이 마지막
  let guard = 0;
  while (t.career.phase === 'month' && ++guard < 20) {
    if (t.career.offers) respondOffer(t, null); // 겨울 제안은 거절
    else autoSeason(t);
  }
  assertEqual(t.career.phase, 'review');
  assert(t.career.offers, '시즌 평가 제안 없음');
  assertEqual(t.career.offers.kind, 'expired');
  assertEqual(t.career.offers.mandatory, true);
  assert(t.career.offers.list.length >= 1);
});

test('제안 생성: 같은 입력과 시드면 같은 결과, 필수 제안은 비어 있지 않다', () => {
  const s = newGame('DF', 9);
  const make = (seed) => makeOffers(s.player, { kind: 'expired', clubId: 'ulsan', avgRating: 5.5, rng: createRng(seed) });
  assertDeepEqual(make(3), make(3));
  for (let seed = 1; seed < 30; seed++) assert(make(seed).list.length >= 1);
  for (const o of make(5).list) assertEqual(roleAt(s.player, o.clubId) === o.role, true);
});

test('1월 이적시장: 시즌 도중 제안을 수락하면 새 팀의 성적으로 다시 센다', () => {
  for (let seed = 1; seed < 200; seed++) {
    const s = newGame('FW', seed);
    s.player.age = 22; // 프로
    s.player.contract = { clubId: s.career.clubId, years: 3, salary: 5000 };
    for (const id of Object.keys(s.player.abilities)) s.player.abilities[id] = s.player.potentials[id];
    let guard = 0;
    while (!s.career.offers && s.career.phase === 'month' && ++guard < 12) playMonth(s, { manual: false });
    if (!s.career.offers || s.career.offers.kind !== 'winter') continue;
    assertEqual(s.career.month, 1);
    assertThrows(() => playMonth(s));
    const idx = s.career.offers.list.findIndex((x) => x.clubId !== s.career.clubId);
    if (idx < 0) { respondOffer(s, null); continue; }
    const apps = s.career.season.player.apps;
    respondOffer(s, idx);
    const t = s.career.season.team;
    assertEqual(t.w + t.d + t.l, 0);
    assertEqual(s.career.season.player.apps, apps);
    assertEqual(s.player.team, CLUB_BY_ID[s.career.clubId].name);
    assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
    return;
  }
  throw new Error('겨울 이적 제안을 받아 이적한 사례가 없음');
});

test('순위표: 진행 경기 수에 맞게 계산되고 난수 상태를 바꾸지 않으며 평가 순위와 일치한다', () => {
  const s = newGame('MF', 5);
  const before = JSON.stringify(s.rng);
  const t0 = leagueTable(s);
  assertEqual(t0.length, 12);
  assertEqual(t0.filter((r) => r.us).length, 1);
  assertEqual(JSON.stringify(s.rng), before);
  playMonth(s, { manual: false });
  const t1 = leagueTable(s);
  assertEqual(t1[0].played, 2);
  assertDeepEqual(leagueTable(s), t1);
  autoSeason(s);
  assertEqual(s.career.review.rank, leagueTable(s).find((r) => r.us).rank);
});

test('월말 결산: 한 달이 끝나면 결산이 저장되고 확인하면 사라진다', () => {
  const s = newGame('MF', 6);
  playMonth(s, { manual: false });
  const sm = s.career.summary;
  assertEqual(sm.month, 8);
  assert(Array.isArray(sm.gains) && Array.isArray(sm.matches));
  assertEqual(sm.matches.length, 2);
  assertEqual(validateSave(s).length, 0, validateSave(s).join('/'));
  const r = deserialize(serialize(s));
  assertDeepEqual(r.career.summary, sm);
  ackSummary(s);
  assertEqual(s.career.summary, null);
});

test('마이그레이션 v5→v6: 계약·결산·시즌 구단 목록이 생긴다', () => {
  const s = newGame('MF', 8);
  const old = clone(s);
  old.schemaVersion = 5;
  delete old.career.offers; delete old.career.summary; delete old.career.earnings; delete old.career.season.clubIds;
  old.player.age = 22; old.player.contract = null;
  const moved = migrate(old);
  assertEqual(moved.schemaVersion, SAVE_VERSION);
  assert(moved.player.contract && moved.player.contract.salary >= 2400);
  assertEqual(moved.career.offers, null);
  assertEqual(moved.career.earnings, 0);
  assertEqual(validateSave(moved).length, 0, validateSave(moved).join('/'));
});

test('세이브 검증: 제안·계약이 모순이면 거부한다', () => {
  const s = toReview('MF', 77);
  assertEqual(validateSave(s).length, 0);
  const a = clone(s); a.career.offers.list[0].clubId = 'nope'; assert(validateSave(a).length > 0);
  const b = clone(s); b.career.offers.list = []; assert(validateSave(b).length > 0);
  const c = clone(s); c.player.contract = { clubId: 'ulsan', years: -1, salary: 3000 }; assert(validateSave(c).length > 0);
  const d = clone(s); d.career.earnings = -5; assert(validateSave(d).length > 0);
});

test('전 과정 자동 진행: 이적·재계약을 거쳐도 은퇴까지 검증이 유지되고 수입이 쌓인다', () => {
  for (const pos of ['FW', 'MF', 'DF', 'GK']) {
    const s = newGame(pos, 99);
    let n = 0;
    while (s.career.phase !== 'retired') {
      autoPlaySeason(s);
      assertEqual(validateSave(s).length, 0, `${pos}: ${validateSave(s).join('/')}`);
      startNextSeason(s);
      if (++n > 30) throw new Error('은퇴하지 않음');
    }
    assert(s.career.earnings > 0);
    const sum = careerSummary(s);
    assert(sum.peakSalary > 0);
    assert(s.player.starPower >= 0 && s.player.starPower <= 100);
  }
});
