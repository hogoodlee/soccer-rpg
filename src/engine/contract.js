// 계약·연봉·이적 제안 (기획서 16장). 순수 계산 + 난수는 호출하는 쪽이 준 rng 만 사용한다.
// 연봉 단위는 만 원. 제안(offer) = {clubId, years, salary, role}

import { CLUBS, CLUB_BY_ID } from '../data/leagues.js';
import { CONTRACT_RULES as K } from '../data/rules.js';
import { overallOf, roleChances, teamNeedFor } from './roles.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 시장 가치 기준 연봉: 구단 규모 × 능력 × 스타성 */
export function marketSalary(player, clubId) {
  const S = K.salary;
  const club = CLUB_BY_ID[clubId];
  const scale = S.clubBase * Math.pow(S.clubGrowth, club.rating - S.clubBaseRating);
  const ability = Math.max(S.floorMul, 1 + S.perOverall * (overallOf(player) - S.baseOverall));
  const star = 1 + (player.starPower ?? 0) / S.starDiv;
  return Math.max(S.min, Math.round((scale * ability * star) / S.step) * S.step);
}

/** 이 구단에서 맡을 수 있는 역할 (표시용) */
export function roleAt(player, clubId) {
  const r = roleChances(player, CLUB_BY_ID[clubId].rating, false);
  if (r.start >= 0.6) return 'starter';
  if (r.start + r.bench >= 0.5) return r.start >= 0.35 ? 'rotation' : 'bench';
  return 'reserve';
}

function makeOffer(player, clubId, rng, { yearsRange = K.years, salaryMul = 1 } = {}) {
  const years = rng.int(yearsRange[0], yearsRange[1]);
  const wobble = 0.93 + rng.next() * 0.17;
  const salary = Math.max(K.salary.min, Math.round((marketSalary(player, clubId) * wobble * salaryMul) / K.salary.step) * K.salary.step);
  return { clubId, years, salary, role: roleAt(player, clubId) };
}

/** 이 구단이 선수에게 관심을 가질 만한가 (현재 구단 rating 과 비교) */
function interested(player, club, currentRating, avgRating) {
  const diff = overallOf(player) - teamNeedFor(club.rating, false);
  if (diff < K.minStartDiff) return false;
  if (club.rating > currentRating) return diff >= K.upDiff && (avgRating === null || avgRating >= K.performanceMin);
  return true;
}

function pickClubs(player, rng, pool, count) {
  const list = rng.shuffle(pool);
  const out = [];
  for (const c of list) {
    if (out.length >= count) break;
    out.push(c);
  }
  return out;
}

/**
 * 제안 목록을 만든다.
 * kind: 'pro' 첫 프로 계약(필수) / 'expired' 계약 만료(필수) / 'renewal' 마지막 해 재계약(선택)
 *       'summer' 시즌 평가 때 타 구단 관심(선택) / 'winter' 1월 이적시장(선택)
 * 필수 제안이면 목록이 비는 일이 없다.
 */
export function makeOffers(player, { kind, clubId, avgRating, rng }) {
  const cur = CLUB_BY_ID[clubId];
  const mandatory = kind === 'pro' || kind === 'expired';
  const offers = [];
  const used = new Set();
  const add = (club, opts) => {
    if (used.has(club.id)) return;
    used.add(club.id);
    offers.push(makeOffer(player, club.id, rng, opts));
  };

  if (kind === 'pro') {
    add(cur, { yearsRange: K.firstContractYears }); // 소속 구단(유소년 모회사)의 프로 계약
    const others = CLUBS.filter((c) => c.id !== cur.id && interested(player, c, cur.rating, avgRating));
    for (const c of pickClubs(player, rng, others, K.maxOffers - 1)) add(c, { yearsRange: K.firstContractYears });
  } else if (kind === 'renewal' || kind === 'expired') {
    // 현재 구단의 재계약 안 (기간이 다른 두 가지: 짧고 비싼 안 / 길고 안정적인 안)
    const wants = overallOf(player) - teamNeedFor(cur.rating, false) >= -2.2;
    if (wants) {
      add(cur, { yearsRange: [1, 2], salaryMul: 1.08 });
      used.delete(cur.id);
      add(cur, { yearsRange: [3, 4], salaryMul: 0.94 });
    }
    const others = CLUBS.filter((c) => c.id !== cur.id && interested(player, c, cur.rating, avgRating));
    for (const c of pickClubs(player, rng, others, K.maxOffers - offers.length)) add(c);
  } else {
    const others = CLUBS.filter((c) => c.id !== cur.id && interested(player, c, cur.rating, avgRating));
    for (const c of pickClubs(player, rng, others, K.maxOffers)) add(c);
  }

  if (mandatory && offers.length === 0) {
    // 아무 구단도 관심이 없어도 선수 생활은 이어진다: 가장 약한 구단의 최소 조건
    const weakest = [...CLUBS].sort((a, b) => a.rating - b.rating)[0];
    add(weakest, { yearsRange: [1, 1], salaryMul: 0.8 });
  }
  return { kind, mandatory, list: offers };
}

/** 이 제안을 자동으로 고를 때의 정책: 출전 가능성이 높고 급여가 높은 쪽 */
export function bestOffer(player, offers) {
  let best = 0;
  let bestScore = -Infinity;
  offers.list.forEach((o, i) => {
    const r = roleChances(player, CLUB_BY_ID[o.clubId].rating, false);
    const score = (r.start * 3 + r.bench) * 10 + o.salary / 2000 + CLUB_BY_ID[o.clubId].rating / 20;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
}

/** 시즌 결과로 스타성 변화량 (정수) */
export function starPowerDelta({ apps, avgRating, goals, assists, rank }) {
  const S = K.starPower;
  if (apps < S.minApps || avgRating === null) return -S.decay;
  let d = (avgRating - S.base) * S.perRating + goals * S.goal + assists * S.assist - S.decay;
  if (rank <= 3) d += S.top3;
  return Math.round(clamp(d, S.min, S.max));
}
