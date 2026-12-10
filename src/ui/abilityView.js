// 능력치 화면: 분야 탭 없이 27개 전부를 한 화면에 보여 준다.
// 한 줄 = 이름 · 점선 · 색 숫자 · 성장량(+N). 숫자 색은 수준을 뜻하고, 위쪽 범례에서 확인한다.
// 자유 포인트가 있으면 줄마다 + 버튼이 나타난다.

import { el } from './dom.js';
import { abilityGroups, TIERS, formatSigned } from './format.js';
import { levelProgress, MAX_LEVEL } from '../engine/level.js';

function rowEl(r, spend) {
  const deltaClass = r.delta > 0 ? 'ab-d up' : r.delta < 0 ? 'ab-d down' : 'ab-d';
  return el('li', { class: `ab t-${r.tier.id}` },
    el('span', { class: 'ab-name' }, r.name),
    el('span', { class: 'ab-dots', 'aria-hidden': 'true' }),
    el('b', { class: 'ab-val' }, String(r.value)),
    el('span', { class: 'vh' }, r.tier.label),
    spend
      ? el('button', { type: 'button', class: 'ab-plus', 'aria-label': `${r.name} 1 올리기`, onclick: () => spend(r.id) }, '+')
      : el('small', { class: deltaClass }, r.delta === 0 ? '' : formatSigned(r.delta)));
}

export function createAbilityView(player, { spend = null } = {}) {
  const prog = levelProgress(player);
  const canSpend = spend && player.freePoints > 0;
  const level = el('div', { class: 'lvbar' },
    el('p', { class: 'lvbar-txt' },
      el('b', {}, `Lv ${player.level}`),
      player.level >= MAX_LEVEL ? ' 최고 레벨' : ` · 경험치 ${prog.current} / ${prog.need}`),
    el('div', { class: 'lvbar-track', role: 'img', 'aria-label': `다음 레벨까지 ${Math.round(prog.ratio * 100)}%` },
      el('i', { style: { width: `${Math.round(prog.ratio * 100)}%` } })),
    player.freePoints > 0
      ? el('p', { class: 'fp' }, `자유 포인트 ${player.freePoints}개 — 올리고 싶은 능력치의 + 를 누르세요.`)
      : null);

  const legend = el('ul', { class: 'legend', 'aria-label': '숫자 색상 안내' },
    TIERS.map((t) => el('li', { class: `t-${t.id}` }, el('i'), `${t.label} ${t.min}~${t.max}`)),
    el('li', { class: 'legend-gain' }, el('b', {}, '+3'), '등록 이후 성장'));

  const groups = abilityGroups(player).map((g) =>
    el('section', { class: 'ag' },
      el('h2', {}, g.label),
      el('ol', {}, g.rows.map((r) => rowEl(r, canSpend ? spend : null)))));

  return el('div', { class: 'ability-view' }, level, legend, el('div', { class: 'groups' }, groups));
}
