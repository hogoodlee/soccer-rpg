// 세이브 데이터 생성·직렬화·검증·마이그레이션 (화면/브라우저와 무관한 순수 로직)

import { restoreRng, createRng, deriveSeed, generateSeed, normalizeSeed } from './rng.js';
import { createPlayer, emptyStats } from './player.js';
import { ABILITY_IDS } from '../data/abilities.js';
import { POSITIONS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { SITUATIONS } from '../data/matchActions.js';
import { createCareer, FOCUSES, INTENSITIES } from './careerInit.js';
import { CLUB_BY_ID } from '../data/leagues.js';
import { marketSalary } from './contract.js';

export const SAVE_VERSION = 6;

/** 난수 영역. 영역별로 상태를 따로 저장해, 한 영역의 소비가 다른 영역에 영향을 주지 않게 한다. */
export const RNG_DOMAINS = ['playerCreation', 'match', 'growth', 'event'];

const isUint32 = (n) => Number.isInteger(n) && n >= 0 && n <= 4294967295;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 옛 버전 세이브를 다음 버전으로 바꾸는 함수 모음: { 이전버전: (data) => 다음버전 data } */
export const MIGRATIONS = {
  // v1 → v2: 성장량 표시용 초기 능력치, 경기 기록, 진행 중 경기 칸 추가
  1: (d) => {
    const p = isObject(d.player) ? d.player : {};
    return {
      ...d,
      schemaVersion: 2,
      match: null,
      player: {
        ...p,
        schemaVersion: 2,
        initialAbilities: { ...p.abilities },
        stats: emptyStats(),
        matchHistory: [],
      },
    };
  },
  // v2 → v3: 경기 구조(전·후반, 추가시간, 중계 기록)가 바뀌어 진행 중이던 경기는 버린다. 선수와 기록은 그대로.
  2: (d) => ({ ...d, schemaVersion: 3, match: null }),
  // v3 → v4: 선택지가 상황마다 6개 풀에서 4개씩 제시되는 구조로 바뀌어 진행 중이던 경기는 버린다.
  3: (d) => ({ ...d, schemaVersion: 4, match: null }),
  // v4 → v5: 커리어(시즌·월 진행·훈련·피로도)가 생긴다. 진행 중이던 경기는 버리고, 선수의 기존 능력치는 유지한 채 새 소속팀에서 시작한다.
  4: (d) => {
    const player = { ...d.player, stats: { ...d.player.stats, starts: d.player.stats.starts ?? 0 }, freePoints: d.player.freePoints ?? 0 };
    const career = d.career ?? createCareer(player, createRng(deriveSeed(d.masterSeed, 'career')));
    return { ...d, schemaVersion: 5, match: null, player, career };
  },
  // v5 → v6: 계약·이적·월말 결산·K리그2 가 생긴다. 프로 나이인데 계약이 없으면 현재 구단과 2년 계약으로 맞춘다.
  5: (d) => {
    const c = d.career;
    const player = { ...d.player, transfers: d.player.transfers ?? [] };
    if (!player.contract && player.age >= 19 && c.phase !== 'retired' && player.abilities && POSITIONS[player.position]) {
      const salary = marketSalary(player, c.clubId);
      player.contract = { clubId: c.clubId, years: 2, salary };
      player.salary = salary;
    }
    const career = {
      ...c,
      offers: c.offers ?? null,
      summary: c.summary ?? null,
      earnings: c.earnings ?? 0,
      season: { ...c.season, clubIds: c.season.clubIds ?? [c.clubId] },
    };
    return { ...d, schemaVersion: 6, player, career };
  },
};

/**
 * 영역별 난수 생성기를 꺼내 fn을 실행하고, 진행된 난수 상태를 세이브 상태에 되돌려 쓴다.
 * 게임 로직의 모든 난수는 반드시 이 함수를 거쳐야 세이브 스컴이 방지된다.
 * fn이 예외를 던지면 난수 상태는 바뀌지 않는다.
 */
export function withRng(state, domain, fn) {
  if (!RNG_DOMAINS.includes(domain)) throw new Error(`알 수 없는 난수 영역: ${domain}`);
  const rng = restoreRng(state.rng[domain]);
  const result = fn(rng);
  state.rng[domain] = rng.getState();
  return result;
}

/** 새 게임 세이브 상태를 만든다. masterSeed를 생략하면 무작위로 정한다. */
export function createNewGame({ playerInput, masterSeed, now = new Date().toISOString() }) {
  const seed = masterSeed === undefined ? generateSeed() : normalizeSeed(masterSeed);
  const rng = {};
  for (const d of RNG_DOMAINS) rng[d] = createRng(deriveSeed(seed, d)).getState();
  const state = {
    schemaVersion: SAVE_VERSION,
    masterSeed: seed,
    meta: { createdAt: now, updatedAt: now },
    rng,
    player: null,
    match: null, // 진행 중인 경기 (없으면 null)
    career: null,
  };
  state.player = withRng(state, 'playerCreation', (r) => createPlayer(playerInput, r));
  state.career = withRng(state, 'event', (r) => createCareer(state.player, r));
  return state;
}

function abilityMapErrors(map, key) {
  if (!isObject(map)) return [`${key} 없음`];
  const errors = [];
  for (const id of ABILITY_IDS) {
    const v = map[id];
    if (!Number.isInteger(v) || v < 1 || v > 20) errors.push(`${key}.${id} 값 오류: ${v}`);
  }
  return errors;
}

function playerErrors(p) {
  if (!isObject(p)) return ['선수 데이터가 없습니다.'];
  const errors = [];
  if (typeof p.name !== 'string' || p.name === '') errors.push('선수 이름 오류');
  if (!(p.position in POSITIONS)) errors.push('선수 포지션 오류');
  if (!(p.bodyType in BODY_RULES.bodyTypes)) errors.push('선수 체형 오류');
  if (!Number.isInteger(p.level) || p.level < 1 || p.level > 20) errors.push('선수 레벨 오류');
  if (!Number.isInteger(p.exp) || p.exp < 0) errors.push('선수 경험치 오류');
  for (const key of ['abilities', 'potentials', 'initialAbilities']) errors.push(...abilityMapErrors(p[key], key));
  if (errors.length === 0) {
    for (const id of ABILITY_IDS) {
      if (p.potentials[id] < p.abilities[id]) errors.push(`잠재력 ${id}가 능력치보다 낮음`);
    }
  }
  const s = p.stats;
  if (!isObject(s) || !['appearances', 'minutes', 'goals', 'assists'].every((k) => Number.isInteger(s[k]) && s[k] >= 0)
    || !Number.isFinite(s.ratingSum) || s.ratingSum < 0) {
    errors.push('선수 누적 기록 오류');
  }
  if (!Array.isArray(p.matchHistory)) errors.push('경기 기록 오류');
  return errors;
}

const EVENT_KINDS = ['info', 'play', 'chance', 'goal', 'concede', 'action'];
const isInt = Number.isInteger;

function eventErrors(e) {
  return isObject(e) && isInt(e.minute) && isInt(e.extra) && e.extra >= 0 && (e.half === 1 || e.half === 2)
    && EVENT_KINDS.includes(e.kind) && typeof e.text === 'string'
    && Array.isArray(e.score) && e.score.length === 2 && e.score.every(isInt)
    && Array.isArray(e.zone) && e.zone.length === 2 && e.zone.every(isInt)
    ? [] : ['match.events 항목 오류'];
}

function matchErrors(m) {
  if (m === null) return [];
  if (!isObject(m)) return ['match 오류'];
  const errors = [];
  const phases = m.phases;
  if (!Array.isArray(phases) || phases.length === 0
    || !phases.every((p) => isObject(p) && isInt(p.minute) && (p.half === 1 || p.half === 2)
      && (p.attacker === 'home' || p.attacker === 'away') && (p.extra === undefined || (isInt(p.extra) && p.extra >= 1)))) {
    errors.push('match.phases 오류');
  }
  if (!isInt(m.index) || m.index < 0 || (Array.isArray(phases) && m.index > phases.length)) errors.push('match.index 오류');
  if (m.half !== 1 && m.half !== 2) errors.push('match.half 오류');
  if (m.halfState !== 'open' && m.halfState !== 'announced') errors.push('match.halfState 오류');
  for (const key of ['stopSum', 'addedTime']) {
    if (!isObject(m[key]) || !Number.isFinite(m[key][1]) || !Number.isFinite(m[key][2])) errors.push(`match.${key} 오류`);
  }
  if (!isObject(m.score) || !isInt(m.score.home) || !isInt(m.score.away)) errors.push('match.score 오류');
  if (!isObject(m.home) || !isObject(m.opponent) || typeof m.opponent.name !== 'string' || !Number.isFinite(m.opponent.rating)) {
    errors.push('match 팀 정보 오류');
  }
  if (!Array.isArray(m.events) || m.events.length === 0) {
    errors.push('match.events 오류');
  } else {
    for (const e of m.events) errors.push(...eventErrors(e));
    if (!isInt(m.seen) || m.seen < 0 || m.seen > m.events.length) errors.push('match.seen 오류');
  }
  if (!isObject(m.stats)) errors.push('match.stats 오류');
  if (m.role !== 'starter' && m.role !== 'bench') errors.push('match.role 오류');
  if (typeof m.entered !== 'boolean' || !isInt(m.subIn)) errors.push('match 출전 상태 오류');
  if (m.subOff !== null && !(isObject(m.subOff) && isInt(m.subOff.minute))) errors.push('match.subOff 오류');
  if (typeof m.finished !== 'boolean') errors.push('match.finished 오류');
  if (m.pending !== null && !(isObject(m.pending) && m.pending.situation in SITUATIONS && isInt(m.pending.phaseIndex)
    && Array.isArray(m.pending.contexts) && Array.isArray(m.pending.offered) && typeof m.pending.prompt === 'string')) {
    errors.push('match.pending 오류');
  }
  if (m.lastResult !== null && !isObject(m.lastResult)) errors.push('match.lastResult 오류');
  if (errors.length === 0 && [m.pending, m.lastResult, m.finished].filter(Boolean).length !== 1) {
    errors.push('match 진행 상태 오류');
  }
  return errors;
}

function careerErrors(c, s) {
  if (!isObject(c)) return ['career 없음'];
  const e = [];
  if (!['month', 'review', 'retired'].includes(c.phase)) e.push(`career.phase 오류: ${c.phase}`);
  if (!CLUB_BY_ID[c.clubId]) e.push(`career.clubId 오류: ${c.clubId}`);
  if (!Number.isInteger(c.year) || !Number.isInteger(c.month) || c.month < 1 || c.month > 12) e.push('career 날짜 오류');
  if (!Number.isInteger(c.seasonNo) || c.seasonNo < 1) e.push('career.seasonNo 오류');
  if (typeof c.fatigue !== 'number' || c.fatigue < 0 || c.fatigue > 100) e.push('career.fatigue 오류');
  if (typeof c.mood !== 'number') e.push('career.mood 오류');
  if (!isObject(c.training) || !FOCUSES.includes(c.training.focus) || !INTENSITIES.includes(c.training.intensity)) e.push('career.training 오류');
  if (!isObject(c.season)) e.push('career.season 오류');
  if (!Array.isArray(c.history)) e.push('career.history 오류');
  if (!Array.isArray(c.report)) e.push('career.report 오류');
  if (c.plan !== null) {
    if (!isObject(c.plan) || !Array.isArray(c.plan.fixtures) || !Number.isInteger(c.plan.step) || c.plan.step < 0 || c.plan.step > 4) e.push('career.plan 오류');
    else if (c.phase !== 'month') e.push('월 진행 계획은 month 단계에서만 가능');
  }
  if (c.phase === 'review' && !isObject(c.review)) e.push('career.review 없음');
  if (typeof c.earnings !== 'number' || c.earnings < 0) e.push('career.earnings 오류');
  if (c.summary !== null && !isObject(c.summary)) e.push('career.summary 오류');
  if (isObject(c.season) && !Array.isArray(c.season.clubIds)) e.push('career.season.clubIds 오류');
  if (c.offers !== null) {
    const o = c.offers;
    if (!isObject(o) || typeof o.mandatory !== 'boolean' || !Array.isArray(o.list) || o.list.length === 0) e.push('career.offers 오류');
    else {
      for (const x of o.list) {
        if (!isObject(x) || !CLUB_BY_ID[x.clubId] || !Number.isInteger(x.years) || x.years < 1 || !Number.isInteger(x.salary) || x.salary <= 0) e.push('제안 항목 오류');
      }
    }
  }
  const pc = s.player && s.player.contract;
  if (pc !== null && pc !== undefined) {
    if (!isObject(pc) || !CLUB_BY_ID[pc.clubId] || !Number.isInteger(pc.years) || pc.years < 0 || !Number.isInteger(pc.salary) || pc.salary < 0) e.push('계약 정보 오류');
  }
  if (s.player && !Array.isArray(s.player.transfers)) e.push('이적 기록 오류');
  if (c.phase === 'retired' && !isObject(c.retired)) e.push('career.retired 없음');
  const playing = isObject(c.plan) && Array.isArray(c.plan.fixtures) && c.plan.fixtures.some((f) => f.status === 'playing');
  if (s.match && c.phase !== 'month') e.push('월 단계가 아닌데 경기가 있습니다.');
  if (playing && !s.match) e.push('진행 중인 경기 일정인데 경기가 없습니다.');
  return e;
}

/** 세이브 구조를 검사해 오류 목록을 돌려준다. (비어 있으면 정상) */
export function validateSave(s) {
  if (!isObject(s)) return ['세이브 데이터가 객체가 아닙니다.'];
  const errors = [];
  if (!Number.isInteger(s.schemaVersion)) errors.push('schemaVersion 오류');
  if (!isUint32(s.masterSeed)) errors.push('masterSeed 오류');
  if (!isObject(s.meta) || typeof s.meta.createdAt !== 'string' || typeof s.meta.updatedAt !== 'string') {
    errors.push('meta 오류');
  }
  if (!isObject(s.rng)) {
    errors.push('rng 없음');
  } else {
    for (const d of RNG_DOMAINS) {
      const r = s.rng[d];
      if (!isObject(r) || !isUint32(r.seed) || !isUint32(r.state)) errors.push(`rng.${d} 오류`);
    }
  }
  errors.push(...playerErrors(s.player));
  errors.push(...matchErrors(s.match));
  errors.push(...careerErrors(s.career, s));
  return errors;
}

/** 옛 버전 세이브를 현재 버전으로 변환한다. */
export function migrate(data, { migrations = MIGRATIONS, currentVersion = SAVE_VERSION } = {}) {
  if (!isObject(data) || !Number.isInteger(data.schemaVersion)) {
    throw new Error('세이브 버전 정보가 없습니다.');
  }
  if (data.schemaVersion > currentVersion) {
    throw new Error('이 세이브는 더 최신 버전의 게임에서 만들어졌습니다.');
  }
  let d = data;
  while (d.schemaVersion < currentVersion) {
    const fn = migrations[d.schemaVersion];
    if (!fn) throw new Error(`버전 ${d.schemaVersion} 세이브를 변환할 수 없습니다.`);
    const before = d.schemaVersion;
    d = fn(d);
    if (!isObject(d) || d.schemaVersion <= before) throw new Error('세이브 변환 오류: 버전이 올라가지 않았습니다.');
  }
  return d;
}

/** 세이브 상태를 JSON 문자열로 만든다. 잘못된 상태는 저장하지 않는다. */
export function serialize(state) {
  const errors = validateSave(state);
  if (errors.length > 0) throw new Error(`저장할 수 없는 상태입니다: ${errors.slice(0, 3).join(' / ')}`);
  return JSON.stringify(state);
}

/** JSON 문자열을 읽어 변환·검증한 세이브 상태를 돌려준다. */
export function deserialize(json, options) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('세이브 파일이 올바른 JSON 형식이 아닙니다.');
  }
  const migrated = migrate(data, options);
  const errors = validateSave(migrated);
  if (errors.length > 0) throw new Error(`세이브 데이터가 올바르지 않습니다: ${errors.slice(0, 3).join(' / ')}`);
  return migrated;
}
