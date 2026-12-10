// 상태 패널: 소속 팀·리그, 레벨·경험치, 계약, 컨디션 등 항상 보여야 하는 정보
// 모바일에서는 위쪽 띠, 넓은 화면에서는 왼쪽 고정 패널이 된다.

import { el } from './dom.js';
import { POSITIONS } from '../data/positions.js';
import { CLUB_BY_ID } from '../data/leagues.js';
import { pitchSvg } from './createScreen.js';
import { levelProgress, MAX_LEVEL } from '../engine/level.js';
import { likelyRole, ROLE_LABEL, conditionFromFatigue, formatSalary } from '../engine/career.js';
import { teamRating, leagueName, isYouth } from '../engine/careerInit.js';
import { starGrade } from './format.js';

export const COND_LABEL = { veryGood: '아주 좋음', good: '좋음', normal: '보통', bad: '나쁨', veryBad: '아주 나쁨' };

function stat(label, value, cls = '') {
  return el('div', { class: `sp-stat ${cls}` }, el('span', {}, label), el('b', {}, value));
}

export function createStatusPanel(state, { compact = false } = {}) {
  const p = state.player;
  const c = state.career;
  const youth = isYouth(p.age);
  const retired = c.phase === 'retired';
  const prog = levelProgress(p);
  const cond = conditionFromFatigue(c.fatigue);
  const role = retired ? '은퇴' : ROLE_LABEL[likelyRole(p, teamRating(c.clubId, youth), youth)];
  const contract = p.contract
    ? `${formatSalary(p.contract.salary)} · ${p.contract.years}시즌`
    : youth ? '유소년' : '없음';
  const club = CLUB_BY_ID[c.clubId];

  return el('header', { class: `phead${compact ? ' compact' : ''}` },
    el('div', { class: 'sp-top' },
      el('div', { class: 'sp-team' },
        el('h1', { class: 'sp-club' }, p.team ?? '무소속'),
        el('p', { class: 'sp-league' }, `${leagueName(c.clubId, youth)}${youth ? '' : ` · 전력 ${club.rating}`}`),
        el('p', { class: 'sp-who' }, `${p.name} · ${POSITIONS[p.position].name} · ${p.age}세`)),
      el('p', { class: 'plv' }, el('span', {}, 'Lv'), el('b', {}, String(p.level)))),
    el('div', { class: 'lvbar sp-lv' },
      el('div', { class: 'lvbar-track', role: 'img', 'aria-label': `경험치 ${Math.round(prog.ratio * 100)}%` },
        el('i', { style: { width: `${Math.round(prog.ratio * 100)}%` } })),
      el('p', { class: 'lvbar-txt' },
        p.level >= MAX_LEVEL ? '최고 레벨' : `경험치 ${prog.current} / ${prog.need}`,
        p.freePoints > 0 ? el('span', { class: 'sp-fp' }, `자유 포인트 ${p.freePoints}`) : null)),
    el('div', { class: 'sp-id' },
      el('span', { class: 'ptag-pitch', html: pitchSvg(p.position) }),
      el('div', {},
        el('p', { class: 'pname' }, p.name),
        el('p', { class: 'pmeta' }, `${POSITIONS[p.position].name} · ${p.age}세 · ${p.heightCm}cm`))),
    el('div', { class: 'sp-grid' },
      stat('역할', role),
      stat('계약', contract),
      stat('컨디션', COND_LABEL[cond], `c-${cond}`),
      stat('피로', String(Math.round(c.fatigue))),
      stat('스타성', `${p.starPower} · ${starGrade(p.starPower)}`, 'wide')));
}
