// 능력치 화면: 분야 탭 없이 27개 전부를 한 화면에 보여 준다.
// 한 줄 = 이름 · 점선 · 색 숫자 · 성장량(+N). 숫자 색은 수준을 뜻하고, 위쪽 범례에서 확인한다.

import { el } from './dom.js';
import { abilityGroups, TIERS, formatSigned } from './format.js';

function rowEl(r) {
  const deltaClass = r.delta > 0 ? 'ab-d up' : r.delta < 0 ? 'ab-d down' : 'ab-d';
  return el('li', { class: `ab t-${r.tier.id}` },
    el('span', { class: 'ab-name' }, r.name),
    el('span', { class: 'ab-dots', 'aria-hidden': 'true' }),
    el('b', { class: 'ab-val' }, String(r.value)),
    el('span', { class: 'vh' }, r.tier.label),
    el('small', { class: deltaClass }, r.delta === 0 ? '' : formatSigned(r.delta)));
}

export function createAbilityView(player) {
  const legend = el('ul', { class: 'legend', 'aria-label': '숫자 색상 안내' },
    TIERS.map((t) => el('li', { class: `t-${t.id}` }, el('i'), `${t.label} ${t.min}~${t.max}`)),
    el('li', { class: 'legend-gain' }, el('b', {}, '+3'), '등록 이후 성장'));

  const groups = abilityGroups(player).map((g) =>
    el('section', { class: 'ag' },
      el('h2', {}, g.label),
      el('ol', {}, g.rows.map(rowEl))));

  return el('div', { class: 'ability-view' }, legend, el('div', { class: 'groups' }, groups));
}
