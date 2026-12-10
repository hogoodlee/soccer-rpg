// 선수 화면: 머리말 + 하단 메뉴(능력치/경기/프로필/저장)

import { el, kvRow } from './dom.js';
import { POSITIONS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { pitchSvg } from './createScreen.js';
import { createAbilityView } from './abilityView.js';
import { createMatchScreen } from './matchScreen.js';
import { playerSummary, starGrade, formatSavedAt, averageRating, FOOT_LABEL, NATION_LABEL } from './format.js';

const TABS = [['abilities', '능력치'], ['match', '경기'], ['profile', '프로필'], ['settings', '저장']];

function profileView(p) {
  const s = p.stats;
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
    kvRow('출장', `${s.appearances}경기`),
    kvRow('득점', `${s.goals}골`),
    kvRow('도움', `${s.assists}개`),
    kvRow('평균 평점', averageRating(s)),
    kvRow('스타성', `${p.starPower}, ${starGrade(p.starPower)}`),
    kvRow('계약', p.contract ? '있음' : '없음'));
}

/**
 * @param {{ state:object, ui:{tab:string, animateResult:boolean}, actions:object }} args
 * actions: openNewGame, exportSave, importFile(file), clearAutosave, storageInfo,
 *          startMatch, chooseOption(id), continueMatch, markSeen, finishMatch   (경기 동작은 성공하면 true)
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

    return el('div', { class: 'panel' },
      el('h2', {}, '저장'),
      status,
      el('div', { class: 'btns' },
        el('button', { type: 'button', class: 'btn', onclick: actions.exportSave }, '내보내기'),
        el('label', { class: 'btn' }, '파일 불러오기', file),
        el('button', { type: 'button', class: 'btn warn', onclick: actions.clearAutosave }, '자동 저장 삭제')),
      el('div', { class: 'btns' },
        el('button', { type: 'button', class: 'btn primary', onclick: actions.openNewGame }, '새 선수 등록')));
  }

  function showTab(id) {
    if (ui.stopPlayback) ui.stopPlayback(); // 경기 중계 재생은 다른 화면으로 가면 멈춘다
    ui.tab = id;
    for (const [tid, b] of navButtons) {
      if (tid === id) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
      if (tid === 'match') b.className = state.match ? 'live' : ''; // 경기가 열려 있으면 점 표시
    }
    content.replaceChildren(
      id === 'abilities' ? createAbilityView(p)
        : id === 'match' ? createMatchScreen({ state, ui, actions, rerender: () => showTab('match') })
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
