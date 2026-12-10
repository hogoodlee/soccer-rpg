// 커리어 진행: 월 단위 시간 흐름, 훈련·성장·피로도, 출전 역할, 시즌 평가, 은퇴 (기획서 6·10·11·12장)
//
// 흐름: 월 계획(훈련) → 한 달 진행(4주: 훈련 4번, 2주차·4주차에 경기) → … → 5월 후 시즌 평가 → 프리시즌 → 다음 시즌
// 직접 플레이하는 경기는 keyMonths 의 첫 경기뿐이고, 나머지 경기는 최고 성공 확률 선택으로 자동 진행한다.
// 모든 난수는 withRng 를 거친다. (성장·훈련: 'growth' / 경기·역할·순위: 'match')

import { withRng } from './save.js';
import { createRng, deriveSeed } from './rng.js';
import { overallOf as _overallOf, roleChances as _roleChances, teamNeedFor } from './roles.js';
import { makeOffers, bestOffer, starPowerDelta, marketSalary } from './contract.js';
import { startMatch, chooseOption, continueMatch, dismissMatch, describeOptions } from './match.js';
import { addExp } from './level.js';
import { applyGrowth } from './growth.js';
import { emptySeason, isYouth, teamName, teamRating, leagueName, leagueClubs, FOCUSES, INTENSITIES } from './careerInit.js';
import { CAREER_RULES as C } from '../data/rules.js';
import { CLUB_BY_ID } from '../data/leagues.js';
import { POSITIONS } from '../data/positions.js';
import { CONTRACT_RULES as K } from '../data/rules.js';
import { ABILITY_IDS, ABILITY_BY_ID } from '../data/abilities.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;
const MONTH_ORDER = C.seasonMonths;

// ---------- 순수 계산 ----------

export const overallOf = _overallOf;
export const teamNeed = (rating, youth = false) => teamNeedFor(rating, youth);
export const roleChances = (player, rating, youth = false) => _roleChances(player, rating, youth);

/** 지금 상태에서 가장 가능성이 높은 역할 이름 (화면 표시용) */
export function likelyRole(player, rating, youth = false) {
  const r = roleChances(player, rating, youth);
  if (r.start >= 0.6) return 'starter';
  if (r.start + r.bench >= 0.5) return r.start >= 0.35 ? 'rotation' : 'bench';
  return 'reserve';
}
export const ROLE_LABEL = { starter: '주전', rotation: '로테이션', bench: '후보', reserve: '명단 제외권' };

/** 한 주가 지난 뒤의 피로: 훈련으로 쌓이고, 기본 회복 + 피로에 비례한 회복으로 줄어든다. */
export function weeklyFatigue(fatigue, intensity) {
  const F = C.fatigue;
  return clamp(fatigue + F.trainCost[intensity] - F.weeklyRecovery - fatigue * F.recoveryRate, 0, F.max);
}

export function conditionFromFatigue(fatigue) {
  const [a, b, c, d] = C.fatigue.conditionAt;
  return fatigue < a ? 'veryGood' : fatigue < b ? 'good' : fatigue < c ? 'normal' : fatigue < d ? 'bad' : 'veryBad';
}

export function fatigueGrowthMul(fatigue) {
  for (const [below, mul] of C.fatigue.growthMulAt) if (fatigue < below) return mul;
  return C.fatigue.growthMulAt[C.fatigue.growthMulAt.length - 1][1];
}

/** 나이별 성장 배율 (직선 보간) */
export function ageGrowthMul(age) {
  const curve = C.growth.ageCurve;
  if (age <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (age <= curve[i][0]) {
      const [a0, v0] = curve[i - 1];
      const [a1, v1] = curve[i];
      return v0 + ((v1 - v0) * (age - a0)) / (a1 - a0);
    }
  }
  return curve[curve.length - 1][1];
}

/** 주당 하락 시도 횟수 (분야별). 나이가 많을수록 늘어난다. */
export function declineRates(age, isGoalkeeper) {
  const rate = (r, shift = 0) => clamp((age - (r.from + shift)) * r.perYear, 0, r.max);
  const D = C.decline;
  return {
    physical: rate(D.physical, isGoalkeeper ? 2 : 0),
    technical: rate(D.technical, isGoalkeeper ? 2 : 0),
    mental: rate(D.mental),
    goalkeeper: rate(D.goalkeeper),
  };
}

export function retireRule(player) {
  const forced = POSITIONS[player.position].isGoalkeeper ? C.retire.forcedGK : C.retire.forcedField;
  return { canAsk: player.age >= C.retire.askFrom, forced: player.age >= forced, forcedAge: forced };
}

const intRolls = (rng, x) => Math.floor(x) + (rng.next() < x - Math.floor(x) ? 1 : 0);

function weightedAbility(rng, player, focus, relevant, mismatch) {
  const items = [];
  for (const id of ABILITY_IDS) {
    const gap = Math.min(20, player.potentials[id]) - player.abilities[id];
    if (gap <= 0) continue;
    let w = 1;
    if (focus !== 'balanced' && ABILITY_BY_ID[id].category === focus) w *= C.growth.focusWeight;
    if (relevant.has(id)) w *= C.growth.relevantWeight;
    if (mismatch.has(id)) w *= C.growth.mismatchWeight;
    items.push({ id, gap, w });
  }
  if (items.length === 0) return null;
  let r = rng.next() * items.reduce((s, x) => s + x.w, 0);
  for (const it of items) {
    r -= it.w;
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

/** 훈련 한 주의 성장·하락 판정. 바뀐 능력치 {id: 변화량}을 돌려준다. */
export function trainingWeek(player, career, rng, { minutesShare = 0, preseason = false } = {}) {
  const changes = {};
  const pos = POSITIONS[player.position];
  const relevant = new Set([...pos.primaryAbilities, ...pos.coreAbilities]);
  const mismatch = new Set(pos.mismatchAbilities);
  const G = C.growth;
  let attempts = G.attemptsPerWeek * ageGrowthMul(player.age) * C.intensity[career.training.intensity]
    * fatigueGrowthMul(career.fatigue) * career.mood * (preseason ? G.preseasonMul : 1);
  attempts += G.matchBonus * minutesShare * ageGrowthMul(player.age);
  for (let i = intRolls(rng, attempts); i > 0; i--) {
    const pick = weightedAbility(rng, player, career.training.focus, relevant, mismatch);
    if (!pick) break;
    if (rng.next() < pick.gap / (pick.gap + G.gapHalf)) {
      const d = applyGrowth(player, pick.id, 1);
      if (d) changes[pick.id] = (changes[pick.id] ?? 0) + d;
    }
  }
  const rates = declineRates(player.age, pos.isGoalkeeper);
  for (const [category, rate] of Object.entries(rates)) {
    if (rate <= 0) continue;
    const ids = ABILITY_IDS.filter((id) => ABILITY_BY_ID[id].category === category && player.abilities[id] > 1);
    if (ids.length === 0) continue;
    for (let i = intRolls(rng, rate); i > 0; i--) {
      if (rng.next() < C.decline.successChance) {
        const id = rng.pick(ids);
        const d = applyGrowth(player, id, -1);
        if (d) changes[id] = (changes[id] ?? 0) + d;
      }
    }
  }
  return changes;
}

/** 우리 팀 전력과 상대 전력으로 경기 결과를 간단히 시뮬레이션한다. (선수가 뛰지 않은 경기용) */
export function simulateTeamResult(ourRating, oppRating, rng) {
  const poisson = (lambda) => {
    const limit = Math.exp(-lambda);
    let k = 0;
    let p = rng.next();
    while (p > limit && k < 8) { k++; p *= rng.next(); }
    return k;
  };
  const ratio = ourRating / oppRating;
  return [poisson(1.3 * Math.pow(ratio, 1.2)), poisson(1.3 * Math.pow(1 / ratio, 1.2))];
}

// ---------- 상태 보조 ----------

const ctxOf = (state) => {
  const c = state.career;
  const youth = isYouth(state.player.age);
  return { youth, home: { name: teamName(c.clubId, youth), rating: teamRating(c.clubId, youth) } };
};

function addReport(c, line) {
  c.report.push(line);
}

function recordPlayerMatch(c, m) {
  const sp = c.season.player;
  const r = m.result;
  sp.apps++;
  if (r.role === 'starter') sp.starts++;
  sp.minutes += r.minutes;
  sp.goals += r.goals;
  sp.assists += r.assists;
  sp.ratingSum = round1(sp.ratingSum + r.rating);
}

function recordTeamResult(c, ours, theirs) {
  const t = c.season.team;
  t.gf += ours;
  t.ga += theirs;
  if (ours > theirs) t.w++;
  else if (ours < theirs) t.l++;
  else t.d++;
}

function createPlan(state, rng, manual) {
  const c = state.career;
  const playing = MONTH_ORDER.includes(c.month);
  const fixtures = [];
  if (playing) {
    const others = leagueClubs(c.clubId, isYouth(state.player.age)).filter((x) => x.id !== c.clubId);
    const pool = rng.shuffle(others);
    for (let i = 0; i < C.fixturesPerMonth; i++) {
      fixtures.push({
        opp: pool[i].id,
        key: i === 0 && C.keyMonths.includes(c.month),
        status: 'todo', // todo / playing / done / skipped
        role: null,
        score: null,
        rating: null,
      });
    }
  }
  return { manual, step: 0, trained: false, fixtures, gains: {}, minutes: 0, levels: [], points: 0 };
}

function decideRole(state, rng) {
  const youth = isYouth(state.player.age);
  const r = roleChances(state.player, teamRating(state.career.clubId, youth), youth);
  const x = rng.next();
  return x < r.start ? 'starter' : x < r.start + r.bench ? 'bench' : 'reserve';
}

function matchContext(state, fixture) {
  const { youth, home } = ctxOf(state);
  const opp = CLUB_BY_ID[fixture.opp];
  return { home, opponent: { name: teamName(opp.id, youth), rating: teamRating(opp.id, youth) }, role: fixture.role };
}

/** 한 경기를 끝까지 자동으로 진행한다. (매 상황에서 성공 확률이 가장 높은 선택) */
function autoPlay(state, ctx) {
  startMatch(state, ctx);
  let guard = 0;
  while (!state.match.finished) {
    if (++guard > 300) throw new Error('경기가 끝나지 않습니다.');
    const m = state.match;
    if (m.pending) {
      const opts = describeOptions(m, state.player);
      chooseOption(state, opts.reduce((a, b) => (b.chance > a.chance ? b : a)).id);
    } else {
      continueMatch(state);
    }
  }
}

/** 끝난 경기를 기록에 반영하고 닫는다. */
function settleMatch(state, fixture) {
  const c = state.career;
  const m = state.match;
  const r = m.result;
  fixture.status = 'done';
  fixture.score = [m.score.home, m.score.away];
  fixture.rating = r.rating;
  fixture.minutes = r.minutes;
  fixture.subbedOff = r.subbedOff;
  recordPlayerMatch(c, m);
  recordTeamResult(c, m.score.home, m.score.away);
  c.season.results.push({ month: c.month, opp: fixture.opp, score: fixture.score, played: true, rating: r.rating, role: r.role });
  c.fatigue = clamp(c.fatigue + (C.fatigue.matchLoad * r.minutes) / 90, 0, C.fatigue.max);
  c.plan.minutes += r.minutes;
  const opp = CLUB_BY_ID[fixture.opp].short;
  const res = r.outcome === 'win' ? '승' : r.outcome === 'loss' ? '패' : '무';
  let line = `${c.month}월 ${opp}전 ${m.score.home}:${m.score.away} ${res} · ${r.role === 'bench' ? '교체 출전' : '선발'} ${r.minutes}분 · 평점 ${r.rating.toFixed(1)}`;
  if (r.goals) line += ` · ${r.goals}골`;
  if (r.assists) line += ` · ${r.assists}도움`;
  if (r.subbedOff) line += ' · 감독 교체';
  addReport(c, line);
  if (r.levels.length) {
    c.plan.levels.push(...r.levels);
    c.plan.points += r.points;
    addReport(c, `레벨 업! Lv ${r.levels[r.levels.length - 1]}${r.points ? ` (자유 포인트 +${r.points})` : ''}`);
  }
  dismissMatch(state);
}

function skipFixture(state, fixture, rng) {
  const c = state.career;
  const { youth, home } = ctxOf(state);
  const opp = CLUB_BY_ID[fixture.opp];
  const score = simulateTeamResult(home.rating, teamRating(opp.id, youth), rng);
  fixture.status = 'skipped';
  fixture.score = score;
  recordTeamResult(c, score[0], score[1]);
  c.season.results.push({ month: c.month, opp: fixture.opp, score, played: false });
  addReport(c, `${c.month}월 ${opp.short}전 ${score[0]}:${score[1]} · 출전 명단 제외`);
}

function doTraining(state) {
  const c = state.career;
  const p = state.player;
  const F = C.fatigue;
  c.fatigue = weeklyFatigue(c.fatigue, c.training.intensity);
  p.condition = conditionFromFatigue(c.fatigue);
  const share = c.plan.minutes / 90 / 4; // 이번 달 출전 시간이 주당 성장에 더하는 몫
  const changes = withRng(state, 'growth', (rng) => trainingWeek(p, c, rng, { minutesShare: share }));
  for (const [id, d] of Object.entries(changes)) c.plan.gains[id] = (c.plan.gains[id] ?? 0) + d;
  return addExp(p, C.exp.weeklyTraining[c.training.intensity]);
}

function gainsText(gains) {
  const list = Object.entries(gains).filter(([, d]) => d !== 0).sort((a, b) => b[1] - a[1]);
  return list.map(([id, d]) => `${ABILITY_BY_ID[id].name} ${d > 0 ? '+' : ''}${d}`).join(', ');
}

function finishMonth(state) {
  const c = state.career;
  const p = state.player;
  const plan = c.plan;
  const g = gainsText(plan.gains);
  addReport(c, g ? `훈련 성과: ${g}` : '훈련 성과: 이번 달 뚜렷한 변화는 없었습니다.');
  if (p.contract) c.earnings += Math.round(p.contract.salary / 12);
  p.condition = conditionFromFatigue(c.fatigue);
  // 월말 결산: 화면에서 확인할 때까지 보관한다.
  c.summary = {
    year: c.year,
    month: c.month,
    gains: Object.entries(plan.gains).filter(([, d]) => d !== 0).map(([id, d]) => ({ id, delta: d })),
    matches: plan.fixtures.filter((f) => f.status === 'done' || f.status === 'skipped').map((f) => ({
      opp: f.opp, score: f.score, played: f.status === 'done', role: f.role, rating: f.rating ?? null, minutes: f.minutes ?? 0, subbedOff: !!f.subbedOff,
    })),
    levels: plan.levels,
    points: plan.points,
    fatigue: Math.round(c.fatigue),
    condition: p.condition,
    salary: p.contract ? Math.round(p.contract.salary / 12) : 0,
  };
  c.plan = null;
  const idx = MONTH_ORDER.indexOf(c.month);
  if (idx === MONTH_ORDER.length - 1) {
    c.phase = 'review';
    c.review = buildReview(state);
    openReviewOffers(state);
  } else {
    c.month = MONTH_ORDER[idx + 1];
    if (c.month === 1) c.year++;
    if (c.month === 1) openWinterOffers(state);
  }
}

// ---------- 월 진행 ----------

/**
 * 한 달을 진행한다. manual 이 true 이고 이번 달 첫 경기가 직접 경기 대상이면, 그 경기를 열어 두고 멈춘다.
 * 돌려주는 값: 'match' 직접 경기 대기 / 'month' 달 진행 완료(다음 달 대기) / 'review' 시즌 평가 / 'idle'
 */
export function playMonth(state, { manual = false } = {}) {
  const c = state.career;
  if (!c || c.phase !== 'month') throw new Error('지금은 월 진행을 할 수 없습니다.');
  if (c.offers) throw new Error('이적·계약 제안을 먼저 확인하세요.');
  if (state.match) throw new Error('진행 중인 경기를 먼저 끝내세요.');
  if (!c.plan) {
    c.report = [];
    c.plan = withRng(state, 'match', (rng) => createPlan(state, rng, manual));
  }
  return continueMonth(state);
}

function continueMonth(state) {
  const c = state.career;
  const plan = c.plan;
  while (plan.step < 4) {
    if (!plan.trained) {
      const lv = doTraining(state);
      plan.trained = true;
      if (lv.levels.length) {
        plan.levels.push(...lv.levels);
        plan.points += lv.points;
        addReport(c, `레벨 업! Lv ${lv.levels[lv.levels.length - 1]}${lv.points ? ` (자유 포인트 +${lv.points})` : ''}`);
      }
    }
    const fixture = plan.fixtures[plan.step === 1 ? 0 : plan.step === 3 ? 1 : -1];
    if (fixture && fixture.status === 'todo') {
      fixture.role = withRng(state, 'match', (rng) => decideRole(state, rng));
      if (fixture.role === 'reserve') {
        withRng(state, 'match', (rng) => skipFixture(state, fixture, rng));
      } else {
        state.player.condition = conditionFromFatigue(c.fatigue);
        const ctx = matchContext(state, fixture);
        if (plan.manual && fixture.key) {
          startMatch(state, ctx);
          fixture.status = 'playing';
          return 'match';
        }
        autoPlay(state, ctx);
        settleMatch(state, fixture);
      }
    }
    plan.step++;
    plan.trained = false;
  }
  finishMonth(state);
  return c.phase === 'review' ? 'review' : 'month';
}

/** 직접 플레이한 경기를 마치고 이어서 이번 달을 진행한다. */
export function finishManualMatch(state) {
  const c = state.career;
  if (!state.match || !state.match.finished) throw new Error('아직 끝나지 않은 경기입니다.');
  const fixture = c.plan.fixtures.find((f) => f.status === 'playing');
  if (!fixture) throw new Error('진행 중인 경기 일정이 없습니다.');
  settleMatch(state, fixture);
  const plan = c.plan;
  plan.step++;
  plan.trained = false;
  return continueMonth(state);
}

/**
 * 시즌 평가까지 자동으로 진행한다. 직접 경기는 하지 않는다.
 * 이적·계약 제안이 오면 거기서 멈추고 'offers' 를 돌려준다. (제안을 처리한 뒤 다시 호출)
 */
export function autoSeason(state) {
  const c = state.career;
  let status = 'month';
  let guard = 0;
  let ran = 0;
  while (c.phase === 'month' && status !== 'review') {
    if (c.offers) return 'offers';
    if (++guard > 20) throw new Error('시즌이 끝나지 않습니다.');
    status = playMonth(state, { manual: false });
    ran++;
  }
  if (status === 'review' && ran > 1) c.summary = null; // 시즌 평가 화면이 대신 보여 준다
  return status;
}

/** 시즌 평가 단계까지 자동 진행하고 제안도 자동으로 처리한다. (시뮬레이션·테스트용) */
export function autoPlaySeason(state) {
  let status;
  let guard = 0;
  do {
    if (++guard > 40) throw new Error('시즌이 끝나지 않습니다.');
    status = autoSeason(state);
    if (status === 'offers') autoRespondOffers(state);
  } while (status !== 'review');
  autoRespondOffers(state);
  return status;
}

/** 월말 결산 창을 닫는다. */
export function ackSummary(state) {
  state.career.summary = null;
}

// ---------- 훈련 계획 ----------

export function setTraining(state, { focus, intensity }) {
  const c = state.career;
  if (focus !== undefined) {
    if (!FOCUSES.includes(focus)) throw new Error(`알 수 없는 훈련 분야: ${focus}`);
    c.training.focus = focus;
  }
  if (intensity !== undefined) {
    if (!INTENSITIES.includes(intensity)) throw new Error(`알 수 없는 훈련 강도: ${intensity}`);
    c.training.intensity = intensity;
  }
}

// ---------- 시즌 평가·다음 시즌·은퇴 ----------

/**
 * 현재 리그 순위표. 다른 팀은 전력으로 정해진 시즌 승점 페이스(구단·시즌별로 고정된 변동 포함)에 진행 경기 수를 곱하고,
 * 우리 팀은 실제 기록이다. 난수 상태를 쓰지 않으므로 언제 호출해도 같은 결과다.
 */
export function leagueTable(state) {
  const c = state.career;
  const p = state.player;
  const youth = isYouth(p.age);
  const t = c.season.team;
  const games = t.w + t.d + t.l;
  const T = C.table;
  const clubs = leagueClubs(c.clubId, youth);
  const mean = clubs.reduce((sum, x) => sum + teamRating(x.id, youth), 0) / clubs.length; // 리그 평균 전력 기준 승점 페이스
  const rows = clubs.filter((x) => x.id !== c.clubId).map((club) => {
    const rng = createRng(deriveSeed(state.masterSeed, `table:${c.seasonNo}:${club.id}`));
    const ppg = clamp(T.ppgBase + (teamRating(club.id, youth) - mean) * T.ppgPerRating + (rng.next() + rng.next() - 1) * T.noise * 2, 0.4, 2.6);
    return { id: club.id, name: teamName(club.id, youth), played: games, points: Math.round(ppg * games), gd: Math.round((ppg - 1.2) * games * 0.7), us: false };
  });
  rows.push({ id: c.clubId, name: teamName(c.clubId, youth), played: games, points: t.w * 3 + t.d, gd: t.gf - t.ga, us: true });
  rows.sort((a, b) => b.points - a.points || b.gd - a.gd || (b.us ? 1 : 0) - (a.us ? 1 : 0));
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

/** 시즌 평가: 리그 순위와 선수 성적을 모으고 스타성·계약 연수를 갱신한다. */
function buildReview(state) {
  const c = state.career;
  const p = state.player;
  const youth = isYouth(p.age);
  const t = c.season.team;
  const table = leagueTable(state);
  const us = table.find((x) => x.us);
  const sp = c.season.player;
  const avgRating = sp.apps > 0 ? round1(sp.ratingSum / sp.apps) : null;
  const gains = ABILITY_IDS.reduce((s, id) => s + (p.abilities[id] - c.season.startAbilities[id]), 0);
  const starDelta = starPowerDelta({ apps: sp.apps, avgRating, goals: sp.goals, assists: sp.assists, rank: us.rank });
  const starBefore = p.starPower;
  p.starPower = clamp(p.starPower + starDelta, 0, 100);
  if (p.contract) p.contract.years -= 1;
  return {
    seasonNo: c.seasonNo,
    year: c.year,
    age: p.age,
    league: leagueName(c.clubId, youth),
    team: us.name,
    clubId: c.clubId,
    rank: us.rank,
    points: us.points,
    record: { ...t },
    table: table.map((x) => ({ name: x.name, points: x.points, us: x.us })),
    apps: sp.apps,
    starts: sp.starts,
    minutes: sp.minutes,
    goals: sp.goals,
    assists: sp.assists,
    avgRating,
    abilityGain: gains,
    level: p.level,
    levelStart: c.season.startLevel,
    starPower: p.starPower,
    starDelta: p.starPower - starBefore,
    contractLeft: p.contract ? p.contract.years : null,
    salary: p.contract ? p.contract.salary : 0,
  };
}

// ---------- 계약·이적 제안 ----------

function avgRatingNow(c) {
  const sp = c.season.player;
  return sp.apps >= 3 ? sp.ratingSum / sp.apps : null;
}

function openOffers(state, kind) {
  const c = state.career;
  const p = state.player;
  const offers = withRng(state, 'event', (rng) => makeOffers(p, { kind, clubId: c.clubId, avgRating: avgRatingNow(c), rng }));
  c.offers = offers.list.length ? offers : null;
}

/** 시즌 평가 때 열리는 제안: 첫 프로 계약 / 계약 만료 / 재계약 / 타 구단 관심 */
function openReviewOffers(state) {
  const c = state.career;
  const p = state.player;
  if (isYouth(p.age) && !isYouth(p.age + 1)) return openOffers(state, 'pro');
  if (isYouth(p.age)) return; // 유소년은 계약·이적이 없다
  if (retireRule(p).forced) return;
  if (!p.contract || p.contract.years <= 0) return openOffers(state, 'expired');
  if (p.contract.years === 1) return openOffers(state, 'renewal');
  if (withRng(state, 'event', (rng) => rng.next()) < K.summerChance) return openOffers(state, 'summer');
}

/** 1월 겨울 이적시장 */
function openWinterOffers(state) {
  const p = state.player;
  if (isYouth(p.age)) return;
  if (withRng(state, 'event', (rng) => rng.next()) < K.winterChance) openOffers(state, 'winter');
}

/** 제안에 응답한다. index = 수락할 제안 번호, null = 모두 거절(선택 제안일 때만) */
export function respondOffer(state, index) {
  const c = state.career;
  const p = state.player;
  const o = c.offers;
  if (!o) throw new Error('받은 제안이 없습니다.');
  if (index === null) {
    if (o.mandatory) throw new Error('이 제안 중 하나를 선택해야 합니다.');
    c.offers = null;
    return 'declined';
  }
  const offer = o.list[index];
  if (!offer) throw new Error('없는 제안입니다.');
  const from = c.clubId;
  p.contract = { clubId: offer.clubId, years: offer.years, salary: offer.salary };
  p.salary = offer.salary;
  const club = CLUB_BY_ID[offer.clubId];
  if (offer.clubId !== from) {
    p.transfers.push({ year: c.year, month: c.month, from, to: offer.clubId, kind: o.kind, salary: offer.salary });
    c.clubId = offer.clubId;
    if (o.kind === 'winter') {
      // 시즌 도중 이적: 새 팀의 성적부터 다시 센다. 개인 기록은 이어진다.
      c.season.team = { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
      c.season.clubIds.push(offer.clubId);
      p.team = teamName(offer.clubId, false);
    }
    addReport(c, `${club.name}으로 이적했습니다. (${offer.years}년, 연봉 ${formatSalary(offer.salary)})`);
  } else {
    addReport(c, `${club.name}과 ${offer.years}년 계약했습니다. (연봉 ${formatSalary(offer.salary)})`);
  }
  c.offers = null;
  return 'accepted';
}

export function formatSalary(man) {
  if (man >= 10000) {
    const eok = man / 10000;
    return `${Number.isInteger(eok) ? eok : eok.toFixed(1)}억 원`;
  }
  return `${man.toLocaleString('ko-KR')}만 원`;
}

/** 자동 진행용: 제안 중 가장 좋은 것을 받아들인다. (선택 제안이면 출전 가능성이 현재보다 좋을 때만) */
export function autoRespondOffers(state) {
  const c = state.career;
  if (!c.offers) return null;
  const idx = bestOffer(state.player, c.offers);
  if (c.offers.mandatory) return respondOffer(state, idx);
  const best = c.offers.list[idx];
  const cur = roleChances(state.player, CLUB_BY_ID[c.clubId].rating, false);
  const nxt = roleChances(state.player, CLUB_BY_ID[best.clubId].rating, false);
  return nxt.start > cur.start + 0.15 && best.clubId !== c.clubId ? respondOffer(state, idx) : respondOffer(state, null);
}

function appendHistory(c) {
  const r = c.review;
  c.history.push({
    seasonNo: r.seasonNo, year: r.year, age: r.age, league: r.league, team: r.team, clubId: r.clubId, rank: r.rank, points: r.points,
    salary: r.salary, starPower: r.starPower,
    apps: r.apps, starts: r.starts, minutes: r.minutes, goals: r.goals, assists: r.assists, avgRating: r.avgRating,
    abilityGain: r.abilityGain, level: r.level,
  });
}

/** 프리시즌(6~7월)을 진행하고 다음 시즌을 연다. 강제 은퇴 나이이면 은퇴한다. */
export function startNextSeason(state) {
  const c = state.career;
  const p = state.player;
  if (c.phase !== 'review') throw new Error('시즌 평가 단계가 아닙니다.');
  if (state.match) throw new Error('진행 중인 경기를 먼저 끝내세요.');
  if (c.offers) throw new Error('이적·계약 제안을 먼저 확인하세요.');
  appendHistory(c);
  c.report = [];
  if (retireRule(p).forced) return retire(state, '강제');

  const before = { ...p.abilities };
  withRng(state, 'growth', (rng) => {
    for (let w = 0; w < 8; w++) {
      c.fatigue = weeklyFatigue(c.fatigue, c.training.intensity);
      trainingWeek(p, c, rng, { preseason: true });
    }
  });
  const lv = addExp(p, C.exp.weeklyTraining[c.training.intensity] * 8);
  if (lv.levels.length) addReport(c, `레벨 업! Lv ${p.level}${lv.points ? ` (자유 포인트 +${lv.points})` : ''}`);
  const g = {};
  for (const id of ABILITY_IDS) if (p.abilities[id] !== before[id]) g[id] = p.abilities[id] - before[id];
  addReport(c, `프리시즌(6~7월) 훈련: ${gainsText(g) || '뚜렷한 변화 없음'}`);

  p.age++;
  c.seasonNo++; // 연도는 1월에 이미 올랐다 (시즌 8월~5월, 프리시즌 6~7월은 같은 해)
  c.month = MONTH_ORDER[0];
  c.fatigue = Math.min(c.fatigue, 20);
  c.phase = 'month';
  c.review = null;
  c.plan = null;
  c.mood = withRng(state, 'growth', (rng) => C.growth.moodRange[0] + (C.growth.moodRange[1] - C.growth.moodRange[0]) * ((rng.next() + rng.next()) / 2));
  c.season = emptySeason(p, c.seasonNo);
  c.season.clubIds.push(c.clubId);
  c.summary = null;
  p.team = teamName(c.clubId, isYouth(p.age));
  if (isYouth(p.age - 1) && !isYouth(p.age)) addReport(c, `${p.age}세: 유소년을 졸업하고 ${p.team}에서 프로 생활을 시작합니다.`);
  p.condition = conditionFromFatigue(c.fatigue);
  return 'month';
}

/** 은퇴한다. reason: '선택' | '강제' */
export function retire(state, reason = '선택') {
  const c = state.career;
  const p = state.player;
  if (c.phase !== 'review' && c.phase !== 'month') throw new Error('이미 은퇴했습니다.');
  if (!retireRule(p).canAsk && reason === '선택') throw new Error(`은퇴는 ${C.retire.askFrom}세부터 선택할 수 있습니다.`);
  if (c.phase === 'review' && !c.history.some((h) => h.seasonNo === c.seasonNo)) appendHistory(c);
  c.phase = 'retired';
  c.plan = null;
  c.offers = null;
  c.summary = null;
  c.retired = { age: p.age, year: c.year, reason };
  return 'retired';
}

/** 은퇴 후 커리어 결산 */
export function careerSummary(state) {
  const p = state.player;
  const c = state.career;
  const h = c.history;
  const total = (k) => h.reduce((s, x) => s + x[k], 0);
  const rated = h.filter((x) => x.avgRating !== null);
  const peak = ABILITY_IDS.map((id) => ({ id, name: ABILITY_BY_ID[id].name, value: p.abilities[id], potential: p.potentials[id] }))
    .sort((a, b) => b.value - a.value).slice(0, 5);
  return {
    seasons: h.length,
    startAge: h.length ? h[0].age : p.age,
    endAge: p.age,
    apps: p.stats.appearances,
    starts: p.stats.starts ?? 0,
    minutes: p.stats.minutes,
    goals: p.stats.goals,
    assists: p.stats.assists,
    avgRating: p.stats.appearances ? round1(p.stats.ratingSum / p.stats.appearances) : null,
    bestSeason: rated.length ? rated.reduce((a, b) => (b.avgRating > a.avgRating ? b : a)) : null,
    titles: h.filter((x) => x.rank === 1).length,
    level: p.level,
    earnings: c.earnings,
    peakSalary: h.reduce((m, x) => Math.max(m, x.salary ?? 0), 0),
    transfers: p.transfers,
    starPower: p.starPower,
    peak,
    total,
  };
}
