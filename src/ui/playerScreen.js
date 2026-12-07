// 선수 화면: 머리말 + 하단 메뉴(능력치/프로필/저장)

import { el } from './dom.js';
import { POSITIONS } from '../data/positions.js';
import { ABILITIES } from '../data/abilities.js';
import { BODY_RULES } from '../data/rules.js';
import { pitchSvg } from './createScreen.js';
import { createAbilityView } from './abilityView.js';
import { playerSummary, starGrade, formatSavedAt, FOOT_LABEL, NATION_LABEL } from './format.js';

const TABS = [['abilities', '능력치'], ['profile', '프로필'], ['settings', '저장']];

function kvRow(label, value) {
  return el('li', { class: 'kv' },
    el('span', { class: 'k' }, label),
    el('span', { class: 'dots', 'aria-hidden': 'true' }),
    el('span', { class: 'v' }, value));
}

function profileView(p) {
  return el('ul', { class: 'kvs' },
    kvRow('포지션', POSITIONS[p.position].name),
    kvRow('나이', `${p.age}세`),
    kvRow('키', `${p.heightCm}cm`),
    kvRow('몸무게', `${p.weightKg}kg`),
    kvRow('체형', BODY_RULES.bodyTypes[p.bodyType].label),
    kvRow('주발', FOOT_LABEL[p.preferredFoot] ?? p.preferredFoot),
    kvRow('국적', NATION_LABEL[p.nationality] ?? p.nationality),
    kvRow('소속팀', p.team ?? '무소속'),
    kvRow('레벨', String(p.level)),
    kvRow('경험치', String(p.exp)),
    kvRow('스타성', `${p.starPower}, ${starGrade(p.starPower)}`),
    kvRow('계약', p.contract ? '있음' : '없음'));
}

/**
 * @param {{ state:object, ui:{tab:string, abilityCat:string, log:string[]}, actions:object }} args
 * actions: openNewGame, exportSave, importFile(file), clearAutosave, rollDice(abilityId, dc, advantage), storageInfo
 */
export function createPlayerScreen({ state, ui, actions }) {
  const p = state.player;
  const content = el('section', { class: 'content' });
  const navButtons = new Map();

  function settingsView() {
    const info = actions.storageInfo();
    const status = !info.available
      ? el('p', { class: 'note warn' }, '이 브라우저에서는 자동 저장을 쓸 수 없습니다. 내보내기로 직접 보관하세요.')
      : el('p', { class: 'note' }, info.exists
        ? `자동 저장이 켜져 있습니다. 마지막 저장은 ${formatSavedAt(state.meta.updatedAt)}입니다.`
        : '자동 저장된 데이터가 없습니다. 다음 행동 때 다시 저장됩니다.');

    const file = el('input', {
      class: 'sr', type: 'file', accept: '.json,application/json',
      onchange: () => {
        const f = file.files && file.files[0];
        if (f) actions.importFile(f).finally(() => { file.value = ''; });
      },
    });

    // 개발용 판정 도구 (5단계 경기 화면이 생기면 제거)
    const ability = el('select', { class: 'line' }, ABILITIES.map((a) => el('option', { value: a.id, textContent: a.name })));
    ability.value = 'shooting';
    const dc = el('input', { class: 'line', type: 'number', min: 1, max: 40, value: 12 });
    const adv = el('input', { type: 'checkbox' });
    const results = el('ol', { class: 'results' }, ui.log.map((l) => el('li', {}, l)));

    return el('div', { class: 'panel' },
      el('h2', {}, '저장'),
      status,
      el('div', { class: 'btns' },
        el('button', { type: 'button', class: 'btn', onclick: actions.exportSave }, '내보내기'),
        el('label', { class: 'btn' }, '파일 불러오기', file),
        el('button', { type: 'button', class: 'btn warn', onclick: actions.clearAutosave }, '자동 저장 삭제')),
      el('div', { class: 'btns' },
        el('button', { type: 'button', class: 'btn primary', onclick: actions.openNewGame }, '새 선수 등록')),
      el('details', { class: 'dev' },
        el('summary', {}, '개발용 판정 도구'),
        el('p', { class: 'hint' }, '내보내기, 굴리기, 그 파일 불러오기, 굴리기 순서로 눌러 같은 결과가 나오면 정상입니다.'),
        el('label', { class: 'field' }, el('span', { class: 'fname' }, '능력치'), ability),
        el('label', { class: 'field' }, el('span', { class: 'fname' }, '난이도'), dc),
        el('label', { class: 'check' }, adv, '이점 굴림'),
        el('div', { class: 'btns' },
          el('button', {
            type: 'button', class: 'btn',
            onclick: () => {
              ui.log = [actions.rollDice(ability.value, Number(dc.value), adv.checked), ...ui.log].slice(0, 6);
              showTab('settings');
            },
          }, '굴리기')),
        results));
  }

  function showTab(id) {
    ui.tab = id;
    for (const [tid, b] of navButtons) {
      if (tid === id) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    content.replaceChildren(
      id === 'abilities' ? createAbilityView(p, ui.abilityCat, (c) => { ui.abilityCat = c; })
        : id === 'profile' ? profileView(p)
          : settingsView());
  }

  const nav = el('nav', { class: 'nav', 'aria-label': '메뉴' });
  for (const [id, label] of TABS) {
    const b = el('button', { type: 'button', onclick: () => showTab(id) }, label);
    navButtons.set(id, b);
    nav.append(b);
  }

  const head = el('header', { class: 'phead' },
    el('div', { class: 'phead-top' },
      el('h1', { class: 'pname' }, p.name),
      el('p', { class: 'plv' }, el('span', {}, 'Lv'), el('b', {}, String(p.level)))),
    el('p', { class: 'ptag' },
      el('span', { class: 'ptag-pitch', html: pitchSvg(p.position) }),
      el('span', {}, POSITIONS[p.position].name)),
    el('p', { class: 'pmeta' }, playerSummary(p)));

  showTab(ui.tab);
  return el('main', { class: 'player' }, head, nav, content);
}