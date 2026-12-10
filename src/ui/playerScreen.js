// 선수 화면: 머리말 + 하단 메뉴(능력치/경기/프로필/저장)

import { el } from './dom.js';
import { POSITIONS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { pitchSvg } from './createScreen.js';
import { likelyRole, ROLE_LABEL, conditionFromFatigue } from '../engine/career.js';
import { teamRating, leagueName, isYouth } from '../engine/careerInit.js';
import { MAX_LEVEL } from '../engine/level.js';
import { COND_LABEL } from './scheduleScreen.js';
import { createAbilityView } from './abilityView.js';
import { createMatchScreen } from './matchScreen.js';
import { playerSummary, starGrade, formatSavedAt, averageRating, FOOT_LABEL, NATION_LABEL } from './format.js';

const TABS = [['abilities', '능력치'], ['match', '일정'], ['profile', '프로필'], ['settings', '저장']];

function pRow(label, value) {
  return el('li', { class: 'ab' },
    el('span', { class: 'ab-name' }, label),
    el('span', { class: 'ab-dots', 'aria-hidden': 'true' }),
    el('b', { class: 'ab-txt' }, value));
}

/** 프로필: 능력치 화면과 같은 모양(분류 제목 + 이름·점선·값)으로 보여 준다. */
function profileView(state) {
  const p = state.player;
  const c = state.career;
  const s = p.stats;
  const youth = isYouth(p.age);
  const rating = teamRating(c.clubId, youth);
  const groups = [
    ['기본 정보', [
      ['포지션', POSITIONS[p.position].name], ['나이', `${p.age}세`], ['키', `${p.heightCm}cm`], ['몸무게', `${p.weightKg}kg`],
      ['체형', BODY_RULES.bodyTypes[p.bodyType].label], ['주발', FOOT_LABEL[p.preferredFoot] ?? p.preferredFoot],
      ['국적', NATION_LABEL[p.nationality] ?? p.nationality]]],
    ['소속', [
      ['소속팀', p.team ?? '무소속'], ['리그', leagueName(youth)], ['팀 전력', String(rating)],
      ['예상 역할', c.phase === 'retired' ? '은퇴' : ROLE_LABEL[likelyRole(p, rating)]], ['계약', p.contract ? '있음' : '없음']]],
    ['성장 상태', [
      ['레벨', `Lv ${p.level}${p.level >= MAX_LEVEL ? ' (최고)' : ''}`], ['자유 포인트', `${p.freePoints}개`],
      ['피로도', String(Math.round(c.fatigue))], ['컨디션', COND_LABEL[conditionFromFatigue(c.fatigue)]],
      ['스타성', `${p.starPower} · ${starGrade(p.starPower)}`]]],
    ['통산 기록', [
      ['시즌', `${c.history.length + (c.phase === 'retired' ? 0 : 1)}시즌째`], ['출장', `${s.appearances}경기 (선발 ${s.starts ?? 0})`],
      ['출전 시간', `${s.minutes}분`], ['득점', `${s.goals}골`], ['도움', `${s.assists}개`], ['평균 평점', averageRating(s)]]],
  ];
  return el('div', { class: 'ability-view profile-view' },
    el('div', { class: 'groups' }, groups.map(([title, rows]) =>
      el('section', { class: 'ag' }, el('h2', {}, title), el('ol', {}, rows.map(([k, v]) => pRow(k, v)))))));
}

/**
 * @param {{ state:object, ui:{tab:string, animateResult:boolean}, actions:object }} args
 * actions: openNewGame, exportSave, importFile(file), clearAutosave, storageInfo,
 *          chooseOption(id), continueMatch, markSeen, finishMatch, playMonth(manual), autoSeason,
 *          setTraining(opts), nextSeason, retire, spendPoint(id)   (동작은 성공하면 true)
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
    fillHead(); // 레벨·나이는 진행에 따라 바뀐다
    for (const [tid, b] of navButtons) {
      if (tid === id) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
      if (tid === 'match') b.className = state.match ? 'live' : ''; // 경기가 열려 있으면 점 표시
    }
    content.replaceChildren(
      id === 'abilities' ? createAbilityView(p, { spend: (aid) => { if (actions.spendPoint(aid)) showTab('abilities'); } })
        : id === 'match' ? createMatchScreen({ state, ui, actions, rerender: () => showTab('match') })
          : id === 'profile' ? profileView(state)
            : settingsView());
  }

  const nav = el('nav', { class: 'nav', 'aria-label': '메뉴' });
  for (const [id, label] of TABS) {
    const b = el('button', { type: 'button', onclick: () => showTab(id) }, label);
    navButtons.set(id, b);
    nav.append(b);
  }

  const head = el('header', { class: 'phead' });
  function fillHead() {
    head.replaceChildren(
      el('div', { class: 'phead-top' },
        el('h1', { class: 'pname' }, p.name),
        el('p', { class: 'plv' }, el('span', {}, 'Lv'), el('b', {}, String(p.level)))),
      el('p', { class: 'ptag' },
        el('span', { class: 'ptag-pitch', html: pitchSvg(p.position) }),
        el('span', {}, POSITIONS[p.position].name)),
      el('p', { class: 'pmeta' }, playerSummary(p)));
  }

  showTab(ui.tab);
  return el('main', { class: 'player' }, head, nav, content);
}
