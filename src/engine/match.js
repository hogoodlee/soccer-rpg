// 경기 시뮬레이션 (기획서 8장)
// 경기는 자동으로 진행되고, 선수가 관여하는 국면에서만 멈춰 선택지를 낸다.
// 앞쪽은 난수 생성기를 직접 받는 순수 로직, 뒤쪽(startMatch 등)은 세이브 상태에 연결하는 얇은 함수다.

import { check, judge, successChance, resolveRollMode } from './dice.js';
import { withRng } from './save.js';
import { MATCH_RULES as R } from '../data/rules.js';
import { SITUATIONS, INVOLVEMENT, ATTACK_SITUATIONS, OPPONENT_NAMES, SHOT_QUALITY } from '../data/matchActions.js';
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
    .replace(/\{name(이|은|을)?\}/g, (_, k) => vars.name + (k ? josa(vars.name, k) : ''))
    .replace(/\{minute\}/g, () => String(vars.minute ?? ''));
}

/** 공격 팀이 한 국면을 득점으로 끝낼 기본 확률 */
export function goalRate(att, def) {
  return clamp(R.baseGoalRate * Math.pow(att / def, 1.5), R.goalRateRange[0], R.goalRateRange[1]);
}

function weightedPick(rng, weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng.next() * total;
  for (const [key, w] of entries) {
    r -= w;
    if (r < 0) return key;
  }
  return entries[entries.length - 1][0];
}

const pushEvent = (m, minute, kind, text) => m.events.push({ minute, kind, text });
const scoreText = (m) => `${m.score.home}:${m.score.away}`;

/** 새 경기를 만든다. 국면(공격 팀과 시각)을 미리 정해 둔다. */
export function createMatch(player, rng, number = 1) {
  const home = { name: '우리 팀', rating: R.homeRating };
  const opponent = { name: rng.pick(OPPONENT_NAMES), rating: rng.int(R.opponentRating[0], R.opponentRating[1]) };
  const spacing = Math.floor(90 / R.phases);
  const homeShare = home.rating / (home.rating + opponent.rating);
  const phases = [];
  for (let i = 0; i < R.phases; i++) {
    phases.push({ minute: i * spacing + rng.int(0, spacing - 1), attacker: rng.next() < homeShare ? 'home' : 'away' });
  }
  const m = {
    number,
    home,
    opponent,
    phases,
    index: 0,
    score: { home: 0, away: 0 },
    events: [],
    pending: null,
    lastResult: null,
    stats: { goals: 0, assists: 0, actions: 0, successes: 0, ratingDelta: 0 },
    halfTime: false,
    finished: false,
    result: null,
  };
  pushEvent(m, 0, 'info', `킥오프. ${home.name} 대 ${opponent.name}. ${player.name}${josa(player.name, '이')} ${POSITIONS[player.position].name}로 선발 출전합니다.`);
  return m;
}

/** 지금 표시할 경기 시각(분) */
export function matchMinute(m) {
  if (m.finished) return 90;
  if (m.pending) return m.pending.minute;
  if (m.lastResult) return m.lastResult.minute;
  return m.phases[Math.min(m.index, m.phases.length - 1)].minute;
}

function teamGoal(m, side, minute) {
  m.score[side]++;
  if (side === 'home') pushEvent(m, minute, 'goal', `우리 팀의 득점. (${scoreText(m)})`);
  else pushEvent(m, minute, 'concede', `${m.opponent.name}의 득점. (${scoreText(m)})`);
}

function makePending(m, player, rng, type, side, base) {
  const sit = SITUATIONS[type];
  const phase = m.phases[m.index];
  let quality = null;
  let dcAdj = 0;
  let templates = sit.prompts;
  if (type === 'save') {
    quality = rng.pick(Object.keys(SHOT_QUALITY));
    dcAdj = SHOT_QUALITY[quality].dcAdj;
    templates = sit.prompts[quality];
  }
  return {
    situation: type,
    title: sit.title,
    phaseIndex: m.index,
    minute: phase.minute,
    attacker: side,
    fit: sit.fit[player.position] ?? 0,
    base,
    dcAdj,
    quality,
    prompt: fill(rng.pick(templates), { name: player.name, minute: phase.minute }),
  };
}

/** 국면 하나를 진행한다. 선수가 관여하면 pending을 돌려주고, 아니면 자동으로 끝내고 null을 돌려준다. */
function playPhase(m, player, rng) {
  const phase = m.phases[m.index];
  const side = phase.attacker;
  const att = side === 'home' ? m.home.rating : m.opponent.rating;
  const def = side === 'home' ? m.opponent.rating : m.home.rating;
  const g = goalRate(att, def);
  const pos = player.position;

  if (side === 'home') {
    if (rng.next() < INVOLVEMENT.attack[pos]) {
      return makePending(m, player, rng, weightedPick(rng, ATTACK_SITUATIONS[pos]), side, g);
    }
  } else if (pos === 'GK') {
    if (rng.next() >= R.chanceRate) return null; // 슈팅까지 이어지지 않음
    if (rng.next() < INVOLVEMENT.defend.GK) return makePending(m, player, rng, 'save', side, g);
    if (rng.next() < Math.min(0.95, g / R.chanceRate)) teamGoal(m, side, phase.minute);
    return null;
  } else if (rng.next() < INVOLVEMENT.defend[pos]) {
    return makePending(m, player, rng, 'tackle', side, g);
  }
  if (rng.next() < g) teamGoal(m, side, phase.minute);
  return null;
}

/** 다음에 멈출 곳(선수의 선택 상황)이나 경기 종료까지 진행한다. */
export function advance(m, player, rng) {
  if (m.finished || m.pending || m.lastResult) return;
  while (m.index < m.phases.length) {
    const phase = m.phases[m.index];
    if (!m.halfTime && phase.minute >= 45) {
      m.halfTime = true;
      pushEvent(m, 45, 'info', `전반 종료. (${scoreText(m)})`);
    }
    const pending = playPhase(m, player, rng);
    if (pending) {
      m.pending = pending;
      return;
    }
    m.index++;
  }
  finishMatch(m, player);
}

function optionNumbers(m, player, pending, opt) {
  const oppAdj = Math.round((m.opponent.rating - m.home.rating) / R.dcPerRatingGap);
  return {
    abilityValue: player.abilities[opt.ability],
    dc: opt.dc + oppAdj + pending.dcAdj,
    advantage: pending.fit > 0,
    disadvantage: pending.fit < 0,
  };
}

/** 지금 선택 상황의 선택지와, 각 선택지의 난이도·성공 확률 */
export function describeOptions(m, player) {
  const pending = m.pending;
  if (!pending) return [];
  return SITUATIONS[pending.situation].options.map((opt) => {
    const n = optionNumbers(m, player, pending, opt);
    return {
      id: opt.id,
      label: opt.label,
      hint: opt.hint,
      abilityId: opt.ability,
      abilityName: ABILITY_BY_ID[opt.ability].name,
      abilityValue: n.abilityValue,
      dc: n.dc,
      mode: resolveRollMode(n.advantage, n.disadvantage),
      chance: successChance({
        ability: n.abilityValue, dc: n.dc, advantage: n.advantage, disadvantage: n.disadvantage, condition: player.condition,
      }),
    };
  });
}

/** 선택지를 실행한다: D20 판정 → 득점 여부 → 기록과 평점 반영. 결과를 돌려준다. */
export function resolveOption(m, player, optionId, rng) {
  const pending = m.pending;
  if (!pending) throw new Error('선택할 상황이 없습니다.');
  const opt = SITUATIONS[pending.situation].options.find((o) => o.id === optionId);
  if (!opt) throw new Error(`알 수 없는 선택지: ${optionId}`);

  const n = optionNumbers(m, player, pending, opt);
  const roll = check({
    rng, ability: n.abilityValue, dc: n.dc, advantage: n.advantage, disadvantage: n.disadvantage, condition: player.condition,
  });
  const verdict = judge(roll);
  const outcome = verdict.success ? opt.success : opt.fail;

  let p = outcome.goalProb ?? clamp(pending.base * outcome.goalMul, 0, 0.95);
  if (p > 0 && p < 1 && pending.attacker === 'home') p = clamp(p * clamp(m.home.rating / m.opponent.rating, 0.75, 1.25), 0, 0.95);
  const scored = p >= 1 ? true : p <= 0 ? false : rng.next() < p;

  let text = fill(outcome.text, { name: player.name });
  if (p > 0 && p < 1) {
    if (pending.attacker === 'home') text += scored ? ' 골입니다!' : ' 하지만 골문을 열지 못합니다.';
    else text += scored ? ' 상대가 득점합니다.' : ' 하지만 위기를 넘깁니다.';
  }
  if (scored) {
    m.score[pending.attacker]++;
    text += ` (${scoreText(m)})`;
    if (pending.attacker === 'home') {
      if (outcome.credit === 'goal') m.stats.goals++;
      if (outcome.credit === 'assist') m.stats.assists++;
    }
  }
  const kind = scored ? (pending.attacker === 'home' ? 'goal' : 'concede') : 'action';
  pushEvent(m, pending.minute, kind, text);

  const bonus = verdict.critical === 'success' ? R.criticalRatingBonus : verdict.critical === 'fail' ? -R.criticalRatingBonus : 0;
  const ratingChange = round1((outcome.rating + bonus) * R.ratingScale);
  m.stats.ratingDelta += ratingChange;
  m.stats.actions++;
  if (verdict.success) m.stats.successes++;

  const result = {
    minute: pending.minute,
    title: pending.title,
    optionId: opt.id,
    optionLabel: opt.label,
    abilityName: ABILITY_BY_ID[opt.ability].name,
    rolls: roll.rolls,
    keptIndex: roll.rolls.indexOf(roll.natural),
    mode: roll.mode,
    natural: roll.natural,
    abilityMod: roll.abilityMod,
    conditionMod: roll.conditionMod,
    total: roll.total,
    dc: roll.dc,
    success: verdict.success,
    critical: verdict.critical,
    scored,
    attacker: pending.attacker,
    text,
    ratingChange,
  };
  m.lastResult = result;
  m.pending = null;
  m.index = pending.phaseIndex + 1;
  return result;
}

/** 경기를 끝내고 평점·경험치를 계산해 선수 기록에 반영한다. */
function finishMatch(m, player) {
  m.finished = true;
  const diff = m.score.home - m.score.away;
  const outcome = diff > 0 ? 'win' : diff < 0 ? 'loss' : 'draw';
  const bonus = outcome === 'win' ? R.winBonus : outcome === 'loss' ? R.lossPenalty : 0;
  const rating = round1(clamp(R.baseRating + m.stats.ratingDelta + bonus, R.ratingRange[0], R.ratingRange[1]));
  const exp = Math.max(5, 20 + Math.round((rating - 6) * 10) + (outcome === 'win' ? 10 : outcome === 'draw' ? 5 : 0));
  pushEvent(m, 90, 'info', `경기 종료. (${scoreText(m)})`);
  m.result = {
    opponent: m.opponent.name,
    score: { home: m.score.home, away: m.score.away },
    outcome,
    rating,
    goals: m.stats.goals,
    assists: m.stats.assists,
    exp,
    minutes: 90,
  };

  player.exp += exp;
  player.stats.appearances++;
  player.stats.minutes += 90;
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
  });
  player.matchHistory.length = Math.min(player.matchHistory.length, R.historyLimit);
}

// ---------- 세이브 상태에 연결하는 함수 (난수는 반드시 withRng를 거친다) ----------

/** 새 경기를 시작하고 첫 선택 상황(또는 경기 종료)까지 진행한다. */
export function startMatch(state) {
  if (state.match) throw new Error('이미 진행 중인 경기가 있습니다.');
  withRng(state, 'match', (rng) => {
    const m = createMatch(state.player, rng, state.player.stats.appearances + 1);
    advance(m, state.player, rng);
    state.match = m;
  });
}

/** 선택지를 고른다. 판정 결과(lastResult)를 돌려준다. */
export function chooseOption(state, optionId) {
  const m = state.match;
  if (!m || !m.pending) throw new Error('선택할 상황이 없습니다.');
  return withRng(state, 'match', (rng) => resolveOption(m, state.player, optionId, rng));
}

/** 판정 결과를 확인하고 다음 선택 상황(또는 경기 종료)까지 진행한다. */
export function continueMatch(state) {
  const m = state.match;
  if (!m || !m.lastResult) throw new Error('이어갈 경기 진행이 없습니다.');
  withRng(state, 'match', (rng) => {
    m.lastResult = null;
    advance(m, state.player, rng);
  });
}

/** 끝난 경기를 닫는다. (기록은 경기가 끝날 때 이미 반영되어 있다.) */
export function dismissMatch(state) {
  if (!state.match || !state.match.finished) throw new Error('아직 끝나지 않은 경기입니다.');
  state.match = null;
}
