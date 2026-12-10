// 커리어 상태의 생성과 팀 정보 도우미 (순수 함수, 세이브 모듈이 가져다 쓴다)

import { CLUB_BY_ID, CLUBS, LEAGUE } from '../data/leagues.js';
import { CAREER_RULES as C } from '../data/rules.js';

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

export const leagueName = (youth) => (youth ? LEAGUE.youthName : LEAGUE.name);

export function emptySeason(player, seasonNo) {
  return {
    number: seasonNo,
    startAbilities: { ...player.abilities },
    startLevel: player.level,
    team: { w: 0, d: 0, l: 0, gf: 0, ga: 0 },
    player: { apps: 0, starts: 0, minutes: 0, goals: 0, assists: 0, ratingSum: 0 },
    results: [], // {month, opp, score:[우리,상대], played, rating?}
  };
}

/** 새 커리어: 구단은 난수로 배정한다. rng는 pick/next를 가진 난수 생성기. */
export function createCareer(player, rng) {
  const club = rng.pick(CLUBS);
  player.team = teamName(club.id, isYouth(player.age));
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
    season: emptySeason(player, 1),
    review: null, // 시즌 평가 결과
    history: [], // 지난 시즌 요약
    report: [], // 직전 진행 결과 문구
    retired: null,
  };
}
