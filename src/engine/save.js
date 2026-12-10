// 세이브 데이터 생성·직렬화·검증·마이그레이션 (화면/브라우저와 무관한 순수 로직)

import { restoreRng, createRng, deriveSeed, generateSeed, normalizeSeed } from './rng.js';
import { createPlayer, emptyStats } from './player.js';
import { ABILITY_IDS } from '../data/abilities.js';
import { POSITIONS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { SITUATIONS } from '../data/matchActions.js';

export const SAVE_VERSION = 4;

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
  };
  state.player = withRng(state, 'playerCreation', (r) => createPlayer(playerInput, r));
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
