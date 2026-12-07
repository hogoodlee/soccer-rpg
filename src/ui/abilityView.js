// 능력치 화면: 분야 탭 + 줄무늬 띠 위에 [번호표][이름][눈금 막대]가 한 줄로 붙어 있는 목록.
// 값(번호표)은 이름 바로 왼쪽에 붙고, 같은 줄무늬 띠 위에 있어 이름과 헷갈리지 않는다.

import { el } from './dom.js';
import { abilityGroups } from './format.js';

export function createAbilityView(player, initialCat, onCatChange) {
  const groups = abilityGroups(player);
  const tabs = el('div', { class: 'cats', role: 'tablist', 'aria-label': '능력치 분야' });
  const list = el('ol', { class: 'rows', role: 'tabpanel' });
  const buttons = new Map();

  function rowEl(r) {
    return el('li', { class: `row t-${r.tier.id}` },
      el('span', { class: 'num' }, String(r.value)),
      el('span', { class: 'nm' }, el('b', {}, r.name), el('small', {}, r.tier.label)),
      el('span', { class: 'bar', style: { '--v': String(r.value) } }, el('i')));
  }

  function show(id) {
    const g = groups.find((x) => x.id === id) ?? groups[0];
    for (const [gid, btn] of buttons) {
      const on = gid === g.id;
      btn.setAttribute('aria-selected', String(on));
      btn.className = on ? 'cat on' : 'cat';
    }
    list.replaceChildren(...g.rows.map(rowEl));
    if (onCatChange) onCatChange(g.id);
  }

  for (const g of groups) {
    const btn = el('button', { type: 'button', class: 'cat', role: 'tab', onclick: () => show(g.id) },
      el('span', {}, g.label), el('b', {}, String(g.total)));
    buttons.set(g.id, btn);
    tabs.append(btn);
  }
  show(initialCat);
  return el('div', { class: 'abilities' }, tabs, list);
}