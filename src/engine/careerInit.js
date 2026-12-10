// 커리어 상태의 생성과 팀 정보 도우미 (순수 함수, 세이브 모듈이 가져다 쓴다)

import { CLUB_BY_ID, CLUBS, LEAGUES, clubsOfLeague } from '../data/leagues.js';
import { CAREER_RULES as C, CONTRACT_RULES as K } from '../data/rules.js';
import { marketSalary } from './contract.js';
import { POSITIONS } from '../data/positions.js';

export const FOCUSES = ['balanced', 'physical', 'technical', 'mental', 'goalkeeper'];
export const INTENSITIES = ['light', 'normal', 'hard'];

export const isYouth = (age) => age <= C.youthUntilAge;

/** 팀 이름: 유소년은 짧은 이름 + U-18 */
export function teamName(clubId, youth) {
  const club = CLUB_BY_ID[clubId];
  return youth ? `${club.short} U-18` : club.name;
}

/** 팀 전력: 유소년 팀은 구단 전력보다 낮다. */
export function teamRating(clubId, youth) {
  return CLUB_BY_ID[clubId].rating + (youth ? C.youthRatingOffset : 0);
}

/** 소속 리그 id: 유소년 팀은 항상 K리그1 구단의 U-18 리그 */
export const leagueIdOf = (clubId, youth) => (youth ? 'k1' : CLUB_BY_ID[clubId].league);
export const leagueName = (clubId, youth) => (youth ? LEAGUES.k1.youthName : LEAGUES[CLUB_BY_ID[clubId].league].name);
/** 같은 리그에서 경기하는 구단들 */
export const leagueClubs = (clubId, youth) => clubsOfLeague(leagueIdOf(clubId, youth));

export function emptySeason(player, seasonNo) {
  return {
    number: seasonNo,
    startAbilities: { ...player.abilities },
    startLevel: player.level,
    team: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
    player: { apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0, ratingSum: 0 },
    results: [], // {month, opp, score:[우리,상대], played, rating?}
    clubIds: [], // 이번 시즌 거친 구단 (이적하면 늘어난다)
  };
}

/** 새 커리어: 구단은 난수로 배정한다. rng는 pick/next를 가진 난수 생성기. */
export function createCareer(player, rng) {
  const club = rng.pick(clubsOfLeague('k1'));
  player.team = teamName(club.id, isYouth(player.age));
  if (player.age > C.youthUntilAge && POSITIONS[player.position] && player.abilities) {
    player.contract = { clubId: club.id, years: rng.int(K.firstContractYears[0], K.firstContractYears[1]), salary: 0 };
    player.contract.salary = marketSalary(player, club.id);
    player.salary = player.contract.salary;
  }
  const season = emptySeason(player, 1);
  season.clubIds.push(club.id);
  return {
    clubId: club.id,
    year: C.startYear,
    month: C.seasonMonths[0],
    seasonNo: 1,
    phase: 'month', // 'month' 월 진행 / 'review' 시즌 평가 / 'retired' 은퇴
    training: { focus: 'balanced', intensity: 'normal' },
    fatigue: 10,
    mood: 1, // 시즌 성장 컨디션 (숨김)
    plan: null, // 이번 달 진행 상태
    season,
    review: null, // 시즌 평가 결과
    history: [], // 지난 시즌 요약
    report: [], // 직전 진행 결과 문구
    retired: null,
    offers: null, // 대기 중인 이적·계약 제안 {kind, mandatory, list}
    summary: null, // 월말 결산 (확인할 때까지 보관)
    earnings: 0, // 지금까지 받은 연봉 합계 (만 원)
  };
}
