// 경기 시뮬레이션 (기획서 8장)
// 경기는 자동으로 진행되고, 선수가 관여하는 국면에서만 멈춰 선택지를 낸다.
// 엔진은 경기 기록(events)을 시간순으로 쌓기만 하고, 화면이 그것을 재생한다.
//
// 난수는 두 갈래로 나눠 쓴다.
//   rng  경기 결과(득점·판정·상황 카드)    → 세이브의 'match' 영역
//   narr 중계 문구 고르기·공 위치·경기 중단 → 세이브의 'event' 영역
// 앞쪽은 난수 생성기를 직접 받는 순수 로직, 뒤쪽(startMatch 등)은 세이브 상태에 연결하는 얇은 함수다.

import { check, judge, successChance, abilityModifier, conditionModifier } from './dice.js';
import { withRng } from './save.js';
import { formatClock } from './clock.js';
import { addExp } from './level.js';
import { MATCH_RULES as R } from '../data/rules.js';
import { SITUATIONS, INVOLVEMENT, ATTACK_SITUATIONS, OPPONENT_NAMES } from '../data/matchActions.js';
import { COMMENTARY as C } from '../data/commentary.js';
import { ABILITY_BY_ID } from '../data/abilities.js';
import { POSITIONS } from '../data/positions.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;

/** 이름 끝소리에 맞는 조사. kind: '이'(이/가), '은'(은/는), '을'(을/를) */
export function josa(name, kind) {
  const code = name.trim().slice(-1).charCodeAt(0) - 0xac00;
  const batchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  if (kind === '이') return batchim ? '이' : '가';
  if (kind === '은') return batchim ? '은' : '는';
  if (kind === '을') return batchim ? '을' : '를';
  return '';
}

function fill(template, vars) {
  return template
    .replace(/\{(name|opp)(이|은|을)?\}/g, (_, who, k) => {
      const nm = who === 'name' ? vars.name : vars.opp;
      return nm + (k ? josa(nm, k) : '');
    })
    .replace(/\{clock\}/g, () => vars.clock ?? '')
    .replace(/\{score\}/g, () => vars.score ?? '')
    .replace(/\{n\}/g, () => String(vars.n ?? ''));
}

/** 공격 팀이 한 국면을 득점으로 끝낼 기본 확률 */
export function goalRate(att, def) {
  return clamp(R.baseGoalRate * Math.pow(att / def, 1.5), R.goalRateRange[0], R.goalRateRange[1]);
}

/** 추가시간(분): 경기 중단 가중치 합에서 정한다. */
export function stoppageMinutes(sum) {
  return clamp(R.stoppage.base + Math.round(sum), 1, R.stoppage.max);
}

function weighted(rng, items, weightOf) {
  const total = items.reduce((s, it) => s + weightOf(it), 0);
  let r = rng.next() * total;
  for (const it of items) {
    r -= weightOf(it);
    if (r < 0) return it;
  }
  return items[items.length - 1];
}

const scoreText = (m) => `${m.score.home}:${m.score.away}`;
const timeOf = (phase) => ({ minute: phase.minute, extra: phase.extra || 0, half: phase.half });
const vars = (m, player, extra = {}) => ({ name: player.name, opp: m.opponent.name, score: scoreText(m), ...extra });

/** 공 위치(5×3 칸). 홈은 오른쪽(x=5) 골문을 향해, 원정은 왼쪽(x=0)을 향해 공격한다. */
function zoneOf(side, stage, narr) {
  const depth = stage === 'build' ? narr.int(1, 3) : narr.int(4, 5);
  return [side === 'home' ? depth : 5 - depth, narr.int(0, 2)];
}

function emit(m, kind, text, at, zone, tag = null) {
  const last = m.events[m.events.length - 1];
  m.events.push({
    minute: at.minute,
    extra: at.extra || 0,
    half: at.half,
    kind,
    text,
    score: [m.score.home, m.score.away],
    zone: zone || (last ? last.zone : [2, 1]),
    ...(tag ? { tag } : {}), // 'subIn' 교체 투입 / 'subOff' 감독 교체 (화면의 출전 표시용)
  });
}

/** 새 경기를 만든다. 국면(공격 팀과 시각)을 미리 정해 둔다. */
export function createMatch(player, rng, number = 1, ctx = {}) {
  const home = ctx.home ?? { name: '우리 팀', rating: R.homeRating };
  const opponent = ctx.opponent ?? { name: rng.pick(OPPONENT_NAMES), rating: rng.int(R.opponentRating[0], R.opponentRating[1]) };
  const role = ctx.role === 'bench' ? 'bench' : 'starter';
  const perHalf = R.phases / 2;
  const spacing = Math.floor(45 / perHalf);
  const homeShare = home.rating / (home.rating + opponent.rating);
  const phases = [];
  for (let half = 1; half <= 2; half++) {
    for (let i = 0; i < perHalf; i++) {
      phases.push({
        minute: (half - 1) * 45 + i * spacing + rng.int(0, spacing - 1),
        half,
        attacker: rng.next() < homeShare ? 'home' : 'away',
      });
    }
  }
  const m = {
    number,
    home,
    opponent,
    phases,
    index: 0,
    half: 1,
    halfState: 'open', // 'open' 정규 시간 진행 중 / 'announced' 추가시간 안내 후
    stopSum: { 1: 0, 2: 0 }, // 경기 중단·득점으로 쌓인 추가시간 가중치
    addedTime: { 1: 0, 2: 0 }, // 안내된 추가시간(분)
    score: { home: 0, away: 0 },
    events: [],
    role, // 'starter' 선발 / 'bench' 후보(교체 투입)
    entered: role === 'starter', // 선수가 그라운드에 있는지(투입됨)
    subIn: role === 'starter' ? 0 : rng.int(R.subIn[0], R.subIn[1]), // 후보의 투입 목표 시각
    subOff: null, // 감독 교체로 물러난 시각 {minute, extra, half}
    seen: 0, // 화면에서 이미 재생한 기록 수
    pending: null,
    lastResult: null,
    stats: { goals: 0, assists: 0, actions: 0, successes: 0, ratingDelta: 0, failStreak: 0 },
    finished: false,
    result: null,
  };
  const kickoff = `킥오프. ${home.name} 대 ${opponent.name}. ` + (role === 'starter'
    ? `${player.name}${josa(player.name, '이')} ${POSITIONS[player.position].name}로 선발 출전합니다.`
    : fill(C.benchStart, { name: player.name }));
  emit(m, 'info', kickoff, { minute: 0, extra: 0, half: 1 }, [2, 1]);
  return m;
}

function teamGoal(m, player, side, at, narr) {
  m.score[side]++;
  m.stopSum[at.half] += R.stoppage.goal;
  const pool = side === 'home' ? C.homeGoal : C.awayGoal;
  emit(m, side === 'home' ? 'goal' : 'concede', fill(narr.pick(pool), vars(m, player)), at, zoneOf(side, 'chance', narr).map((v, i) => (i === 0 ? (side === 'home' ? 5 : 0) : v)));
}

function noGoal(m, player, side, at, narr) {
  if (narr.next() < 0.55) {
    emit(m, 'chance', fill(narr.pick(side === 'home' ? C.homeChance : C.awayChance), vars(m, player)), at, zoneOf(side, 'chance', narr));
  } else {
    emit(m, 'play', fill(narr.pick(side === 'home' ? C.homeNone : C.awayNone), vars(m, player)), at, zoneOf(side, 'build', narr));
  }
}

/** 점수·시간에 따른 긴장 구간. 해당하면 평점 변동 배율을 돌려준다. */
export function urgencyOf(m, situationType, minute, half) {
  const U = R.urgency;
  if (half !== 2) return null;
  const diff = m.score.home - m.score.away;
  if (SITUATIONS[situationType].side !== 'defend') {
    if (diff < 0 && minute >= U.chaseMinute) return { kind: 'chase', mul: U.ratingMul, label: `추격 중 · 평점 변동 ×${U.ratingMul}` };
  } else if (diff > 0 && minute >= U.protectMinute) {
    return { kind: 'protect', mul: U.ratingMul, label: `리드 수성 · 평점 변동 ×${U.ratingMul}` };
  }
  return null;
}

/** 선택지 풀에서 offerCount개를 뽑는다. 위험이 낮은 것과 높은 것은 하나씩 반드시 포함하고, 정의 순서를 유지한다. */
export function pickOffered(rng, options, count = R.offerCount) {
  const idx = options.map((_, i) => i);
  const take = (list) => list.splice(rng.int(0, list.length - 1), 1)[0];
  const chosen = [];
  for (const risk of ['low', 'high']) {
    const pool = idx.filter((i) => options[i].risk === risk && !chosen.includes(i));
    if (pool.length > 0) chosen.push(take(pool));
  }
  const rest = idx.filter((i) => !chosen.includes(i));
  while (chosen.length < Math.min(count, options.length)) chosen.push(take(rest));
  return chosen.sort((a, b) => a - b).map((i) => options[i].id);
}

function makePending(m, player, rng, narr, type, side, base) {
  const sit = SITUATIONS[type];
  const phase = m.phases[m.index];
  const contexts = sit.factors.map((f) => {
    const c = weighted(rng, f.choices, (x) => x.weight);
    return { factor: f.id, id: c.id, chip: c.chip, desc: c.desc, adj: { ...c.adj } };
  });
  const offered = pickOffered(rng, sit.options);
  const at = timeOf(phase);
  return {
    situation: type,
    offered,
    title: sit.title,
    phaseIndex: m.index,
    ...at,
    attacker: side,
    fit: sit.fit[player.position] ?? 0,
    base,
    contexts,
    urgency: urgencyOf(m, type, phase.minute, phase.half),
    prompt: fill(narr.pick(sit.prompts), vars(m, player, { clock: formatClock(at.minute, at.extra) })),
  };
}

/** 경기 중단(반칙·부상·교체 등)이 끼어들면 기록하고 추가시간 가중치를 쌓는다. */
function maybeInterrupt(m, player, phase, narr) {
  if (narr.next() >= R.interruptChance) return;
  const it = narr.pick(C.interrupts);
  m.stopSum[phase.half] += it.stop;
  emit(m, 'info', fill(it.t, vars(m, player)), timeOf(phase));
}

/** 국면 하나를 진행한다. 선수가 관여하면 pending을 돌려주고, 아니면 자동으로 끝내고 null을 돌려준다. */
function playPhase(m, player, rng, narr) {
  const phase = m.phases[m.index];
  const at = timeOf(phase);
  const side = phase.attacker;
  const att = side === 'home' ? m.home.rating : m.opponent.rating;
  const def = side === 'home' ? m.opponent.rating : m.home.rating;
  const g = goalRate(att, def);
  const pos = player.position;
  const on = m.entered && !m.subOff; // 선수가 그라운드에 있을 때만 개입 상황이 생긴다

  const lead = phase.stoppage
    ? (side === 'home' ? C.stoppageHome : C.stoppageAway)
    : (side === 'home' ? C.buildHome : C.buildAway);
  emit(m, 'play', fill(narr.pick(lead), vars(m, player)), at, zoneOf(side, 'build', narr));

  const finishAuto = (scored) => (scored ? teamGoal(m, player, side, at, narr) : noGoal(m, player, side, at, narr));

  if (side === 'home') {
    if (on && rng.next() < INVOLVEMENT.attack[pos]) {
      const type = weighted(rng, Object.entries(ATTACK_SITUATIONS[pos]), (e) => e[1])[0];
      return makePending(m, player, rng, narr, type, side, g);
    }
    finishAuto(rng.next() < g);
  } else if (pos === 'GK') {
    if (rng.next() >= R.chanceRate) {
      emit(m, 'play', fill(narr.pick(C.awayNone), vars(m, player)), at, zoneOf(side, 'build', narr)); // 슈팅까지 이어지지 않음
      return null;
    }
    if (on && rng.next() < INVOLVEMENT.defend.GK) return makePending(m, player, rng, narr, 'save', side, g);
    finishAuto(rng.next() < Math.min(0.95, g / R.chanceRate));
  } else {
    if (on && rng.next() < INVOLVEMENT.defend[pos]) return makePending(m, player, rng, narr, 'tackle', side, g);
    finishAuto(rng.next() < g);
  }
  return null;
}

/** 정규 시간이 끝난 반의 추가시간을 안내하고, 확률적으로 마지막 공격 국면을 끼워 넣는다. */
function announceStoppage(m, player, rng) {
  const half = m.half;
  const n = stoppageMinutes(m.stopSum[half]);
  const base = half === 1 ? 45 : 90;
  m.addedTime[half] = n;
  m.halfState = 'announced';
  emit(m, 'info', fill(C.stoppageNotice, vars(m, player, { n })), { minute: base, extra: 0, half });
  if (rng.next() < R.stoppage.extraPhaseChance) {
    const diff = m.score.home - m.score.away;
    const homeP = diff < 0 ? 0.75 : diff > 0 ? 0.35 : m.home.rating / (m.home.rating + m.opponent.rating);
    const attacker = rng.next() < homeP ? 'home' : 'away';
    m.phases.splice(m.index, 0, { minute: base, extra: rng.int(1, n), half, attacker, stoppage: true });
  }
}

/** 다음에 멈출 곳(선수의 선택 상황)이나 경기 종료까지 진행한다. */
export function advance(m, player, rng, narr = rng) {
  if (m.finished || m.pending || m.lastResult) return;
  for (;;) {
    const phase = m.phases[m.index];
    if (phase && phase.half === m.half) {
      if (!m.entered && phase.minute >= m.subIn) {
        m.entered = true;
        m.subIn = phase.minute;
        emit(m, 'info', fill(narr.pick(C.subIn), vars(m, player)), timeOf(phase), null, 'subIn');
      }
      if (!phase.stoppage) maybeInterrupt(m, player, phase, narr);
      const pending = playPhase(m, player, rng, narr);
      if (pending) {
        m.pending = pending;
        return;
      }
      m.index++;
      continue;
    }
    if (m.halfState === 'open') {
      announceStoppage(m, player, rng);
      continue;
    }
    const base = m.half === 1 ? 45 : 90;
    const at = { minute: base, extra: m.addedTime[m.half], half: m.half };
    if (m.half === 1) {
      emit(m, 'info', fill(C.halfEnd, vars(m, player)), at);
      m.half = 2;
      m.halfState = 'open';
      emit(m, 'info', fill(narr.pick(C.secondHalf), vars(m, player)), { minute: 45, extra: 0, half: 2 });
      continue;
    }
    emit(m, 'info', fill(C.fullTime, vars(m, player)), at);
    finishMatch(m, player);
    return;
  }
}

/** 한 선택지의 판정 보정 목록. 화면의 보정 칩과 실제 판정이 같은 목록을 쓴다. */
export function optionMods(m, player, pending, opt) {
  const mods = [];
  mods.push({ id: 'ability', label: ABILITY_BY_ID[opt.ability].name, value: abilityModifier(player.abilities[opt.ability]) });
  if (opt.secondary) {
    const v = clamp(abilityModifier(player.abilities[opt.secondary]), -R.secondaryCap, R.secondaryCap);
    mods.push({ id: 'secondary', label: ABILITY_BY_ID[opt.secondary].name, value: v });
  }
  const fit = R.fitBonus[pending.fit > 0 ? 'good' : pending.fit < 0 ? 'bad' : 'neutral'];
  if (fit) mods.push({ id: 'fit', label: fit > 0 ? '포지션 적합' : '포지션 부적합', value: fit });
  const cond = conditionModifier(player.condition);
  if (cond) mods.push({ id: 'condition', label: '컨디션', value: cond });
  const opp = -Math.round((m.opponent.rating - m.home.rating) / R.dcPerRatingGap) || 0;
  if (opp) mods.push({ id: 'opp', label: opp > 0 ? '약한 상대' : '강한 상대', value: opp });
  for (const c of pending.contexts) {
    const adj = c.adj[opt.id] ?? 0;
    if (adj) mods.push({ id: `ctx:${c.factor}`, label: c.chip, value: -adj });
  }
  return mods;
}

const sumMods = (mods) => mods.reduce((s, x) => s + x.value, 0);

/** 판정 함수에 넘길 값: 주 능력치, 컨디션, 나머지 보정의 합 */
function checkInputs(player, opt, mods) {
  const rest = mods.filter((x) => x.id !== 'ability' && x.id !== 'condition');
  return { ability: player.abilities[opt.ability], condition: player.condition, situation: sumMods(rest) };
}

/** 선택한 결과가 득점으로 이어질 확률. 화면 표시와 실제 판정이 같은 값을 쓴다. */
export function goalChance(m, pending, outcome) {
  let p = outcome.goalProb ?? clamp(pending.base * outcome.goalMul, 0, 0.95);
  if (p > 0 && p < 1 && pending.attacker === 'home') p = clamp(p * clamp(m.home.rating / m.opponent.rating, 0.75, 1.25), 0, 0.95);
  return p;
}

/** 지금 선택 상황의 선택지와, 각 선택지의 보정·난이도·성공 확률·보상 */
export function describeOptions(m, player) {
  const pending = m.pending;
  if (!pending) return [];
  const sit = SITUATIONS[pending.situation];
  const kind = sit.side === 'defend' ? 'defend' : 'attack';
  const info = (o) => {
    const p = goalChance(m, pending, o);
    return { gist: o.gist, pct: p > 0 && p < 1 ? Math.round(p * 100) : null };
  };
  return sit.options.filter((o) => pending.offered.includes(o.id)).map((opt) => {
    const mods = optionMods(m, player, pending, opt);
    const bonus = sumMods(mods);
    return {
      id: opt.id,
      label: opt.label,
      hint: opt.hint,
      risk: opt.risk,
      abilityId: opt.ability,
      abilityName: ABILITY_BY_ID[opt.ability].name,
      abilityValue: player.abilities[opt.ability],
      secondary: opt.secondary ? { id: opt.secondary, name: ABILITY_BY_ID[opt.secondary].name, value: player.abilities[opt.secondary] } : null,
      dc: opt.dc,
      mods,
      bonus,
      need: clamp(opt.dc - bonus, 2, 20),
      chance: successChance({ dc: opt.dc, ...checkInputs(player, opt, mods) }),
      reward: { kind, success: info(opt.success), fail: info(opt.fail) },
      ratingMul: pending.urgency ? pending.urgency.mul : 1,
    };
  });
}

/** 선택지를 실행한다: D20 판정 → 득점 여부 → 기록과 평점 반영. 결과를 돌려준다. */
export function resolveOption(m, player, optionId, rng, narr = rng) {
  const pending = m.pending;
  if (!pending) throw new Error('선택할 상황이 없습니다.');
  const opt = SITUATIONS[pending.situation].options.find((o) => o.id === optionId && pending.offered.includes(o.id));
  if (!opt) throw new Error(`알 수 없는 선택지: ${optionId}`);

  const mods = optionMods(m, player, pending, opt);
  const roll = check({ rng, dc: opt.dc, ...checkInputs(player, opt, mods) });
  const verdict = judge(roll);
  const outcome = verdict.success ? opt.success : opt.fail;
  const at = { minute: pending.minute, extra: pending.extra, half: pending.half };

  const p = goalChance(m, pending, outcome);
  const scored = p >= 1 ? true : p <= 0 ? false : rng.next() < p;

  let text = fill(outcome.text, vars(m, player));
  if (p > 0 && p < 1) {
    if (pending.attacker === 'home') text += scored ? ' 골입니다!' : ' 하지만 골문을 열지 못합니다.';
    else text += scored ? ' 상대가 득점합니다.' : ' 하지만 위기를 넘깁니다.';
  }
  if (scored) {
    m.score[pending.attacker]++;
    m.stopSum[pending.half] += R.stoppage.goal;
    if (pending.attacker === 'home') {
      if (outcome.credit === 'goal') m.stats.goals++;
      if (outcome.credit === 'assist') m.stats.assists++;
    }
  }
  const kind = scored ? (pending.attacker === 'home' ? 'goal' : 'concede') : 'action';
  const zone = zoneOf(pending.attacker, 'chance', narr);
  if (scored) zone[0] = pending.attacker === 'home' ? 5 : 0;
  emit(m, kind, text, at, zone);

  const critBonus = verdict.critical === 'success' ? R.criticalRatingBonus : verdict.critical === 'fail' ? -R.criticalRatingBonus : 0;
  const ratingMul = pending.urgency ? pending.urgency.mul : 1;
  const ratingChange = round1((outcome.rating + critBonus) * R.ratingScale * ratingMul);
  m.stats.ratingDelta += ratingChange;
  m.stats.actions++;
  if (verdict.success) m.stats.successes++;
  m.stats.failStreak = verdict.success ? 0 : m.stats.failStreak + 1;
  const B = R.benching;
  const benched = !m.subOff && at.half >= 1 && at.minute >= B.minMinute
    && ((m.stats.actions >= B.minActions && m.stats.ratingDelta <= B.ratingDelta) || m.stats.failStreak >= B.failStreak)
    && rng.next() < B.chance;
  if (benched) {
    m.subOff = { ...at };
    emit(m, 'info', fill(narr.pick(C.benchOff), vars(m, player)), at, null, 'subOff');
  }

  const bonus = sumMods(mods);
  const result = {
    ...at,
    title: pending.title,
    optionId: opt.id,
    optionLabel: opt.label,
    abilityName: ABILITY_BY_ID[opt.ability].name,
    die: roll.natural,
    mods,
    bonus,
    total: roll.total,
    dc: roll.dc,
    need: clamp(roll.dc - bonus, 2, 20),
    success: verdict.success,
    critical: verdict.critical,
    scored,
    attacker: pending.attacker,
    gist: outcome.gist,
    text,
    ratingChange,
    urgency: pending.urgency,
    benched,
  };
  m.lastResult = result;
  m.pending = null;
  m.index = pending.phaseIndex + 1;
  m.seen = m.events.length;
  return result;
}

/** 경기를 끝내고 평점·경험치를 계산해 선수 기록에 반영한다. */
function finishMatch(m, player) {
  m.finished = true;
  const diff = m.score.home - m.score.away;
  const outcome = diff > 0 ? 'win' : diff < 0 ? 'loss' : 'draw';
  const bonus = outcome === 'win' ? R.winBonus : outcome === 'loss' ? R.lossPenalty : 0;
  const rating = round1(clamp(R.baseRating + m.stats.ratingDelta + bonus, R.ratingRange[0], R.ratingRange[1]));
  const minutes = Math.max(1, (m.subOff ? m.subOff.minute : 90) - (m.role === 'bench' ? m.subIn : 0));
  const fullExp = Math.max(5, 20 + Math.round((rating - 6) * 10) + (outcome === 'win' ? 10 : outcome === 'draw' ? 5 : 0));
  const exp = Math.max(2, Math.round((fullExp * minutes) / 90));
  m.result = {
    opponent: m.opponent.name,
    score: { home: m.score.home, away: m.score.away },
    outcome,
    rating,
    goals: m.stats.goals,
    assists: m.stats.assists,
    exp,
    minutes,
    role: m.role,
    subbedOff: !!m.subOff,
  };

  const lv = addExp(player, exp);
  m.result.levels = lv.levels;
  m.result.points = lv.points;
  player.stats.appearances++;
  player.stats.minutes += minutes;
  if (m.role === 'starter') player.stats.starts = (player.stats.starts ?? 0) + 1;
  player.stats.goals += m.stats.goals;
  player.stats.assists += m.stats.assists;
  player.stats.ratingSum = round1(player.stats.ratingSum + rating);
  player.matchHistory.unshift({
    number: m.number,
    opponent: m.opponent.name,
    score: { home: m.score.home, away: m.score.away },
    outcome,
    rating,
    goals: m.stats.goals,
    assists: m.stats.assists,
    minutes,
    role: m.role,
  });
  player.matchHistory.length = Math.min(player.matchHistory.length, R.historyLimit);
}

// ---------- 세이브 상태에 연결하는 함수 (난수는 반드시 withRng를 거친다) ----------

const withMatchRng = (state, fn) => withRng(state, 'match', (rng) => withRng(state, 'event', (narr) => fn(rng, narr)));

/** 새 경기를 시작하고 첫 선택 상황(또는 경기 종료)까지 진행한다. */
export function startMatch(state, ctx = {}) {
  if (state.match) throw new Error('이미 진행 중인 경기가 있습니다.');
  withMatchRng(state, (rng, narr) => {
    const m = createMatch(state.player, rng, state.player.stats.appearances + 1, ctx);
    advance(m, state.player, rng, narr);
    state.match = m;
  });
}

/** 선택지를 고른다. 판정 결과(lastResult)를 돌려준다. */
export function chooseOption(state, optionId) {
  const m = state.match;
  if (!m || !m.pending) throw new Error('선택할 상황이 없습니다.');
  return withMatchRng(state, (rng, narr) => resolveOption(m, state.player, optionId, rng, narr));
}

/** 판정 결과를 확인하고 다음 선택 상황(또는 경기 종료)까지 진행한다. */
export function continueMatch(state) {
  const m = state.match;
  if (!m || !m.lastResult) throw new Error('이어갈 경기 진행이 없습니다.');
  withMatchRng(state, (rng, narr) => {
    m.lastResult = null;
    advance(m, state.player, rng, narr);
  });
}

/** 화면이 기록을 끝까지 재생했음을 저장한다. (다시 불러왔을 때 같은 기록을 반복 재생하지 않게) */
export function markSeen(state) {
  if (state.match) state.match.seen = state.match.events.length;
}

/** 끝난 경기를 닫는다. (기록은 경기가 끝날 때 이미 반영되어 있다.) */
export function dismissMatch(state) {
  if (!state.match || !state.match.finished) throw new Error('아직 끝나지 않은 경기입니다.');
  state.match = null;
}
