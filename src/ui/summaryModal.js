// 월말 결산 창: 한 달이 끝나면 능력치 변화·경기 결과·상태를 보여 주고 확인을 받는다.

import { el } from './dom.js';
import { ABILITY_BY_ID } from '../data/abilities.js';
import { CLUB_BY_ID } from '../data/leagues.js';
import { COND_LABEL } from './statusPanel.js';
import { formatSigned } from './format.js';

export function createSummaryModal(summary, onClose) {
  const s = summary;
  const gains = s.gains.slice().sort((a, b) => b.delta - a.delta);
  const ok = el('button', { type: 'button', class: 'btn primary wide', onclick: onClose }, '확인');

  const matchLine = (m) => {
    const opp = CLUB_BY_ID[m.opp].short;
    if (!m.played) return `${opp}전 ${m.score[0]}:${m.score[1]} · 명단 제외`;
    const how = m.role === 'bench' ? `교체 ${m.minutes}분` : `선발 ${m.minutes}분`;
    return `${opp}전 ${m.score[0]}:${m.score[1]} · ${how} · 평점 ${m.rating.toFixed(1)}${m.subbedOff ? ' · 감독 교체' : ''}`;
  };

  const box = el('div', { class: 'modal-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${s.month}월 결산` },
    el('h2', {}, `${s.month}월 결산`),
    el('section', {},
      el('h3', {}, '능력치 변화'),
      gains.length
        ? el('ul', { class: 'gain-list' }, gains.map((g) =>
          el('li', { class: g.delta > 0 ? 'up' : 'down' }, el('span', {}, ABILITY_BY_ID[g.id].name), el('b', {}, formatSigned(g.delta)))))
        : el('p', { class: 'hint' }, '이번 달은 뚜렷한 변화가 없었습니다.')),
    s.matches.length ? el('section', {},
      el('h3', {}, '경기'),
      el('ul', { class: 'mm-list' }, s.matches.map((m) => el('li', {}, matchLine(m))))) : null,
    el('section', {},
      el('h3', {}, '상태'),
      el('ul', { class: 'mm-list' },
        s.levels.length ? el('li', {}, `레벨 업! Lv ${s.levels[s.levels.length - 1]}${s.points ? ` · 자유 포인트 +${s.points}` : ''}`) : null,
        el('li', {}, `피로 ${s.fatigue} · 컨디션 ${COND_LABEL[s.condition]}`),
        s.salary ? el('li', {}, `이번 달 급여 ${s.salary.toLocaleString('ko-KR')}만 원`) : null)),
    ok);

  const overlay = el('div', { class: 'modal' }, box);
  setTimeout(() => ok.focus(), 0);
  return overlay;
}
