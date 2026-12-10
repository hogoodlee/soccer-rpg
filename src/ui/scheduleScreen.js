// 일정 화면: 월 단위 진행(훈련 계획·피로도·이번 달 경기), 시즌 평가, 은퇴 결산
// 화면은 career 상태를 보여 주고 버튼으로 engine/career.js 의 동작을 부를 뿐이다.

import { el } from './dom.js';
import { roleChances, likelyRole, ROLE_LABEL, retireRule, careerSummary, conditionFromFatigue } from '../engine/career.js';
import { teamName, teamRating, leagueName, isYouth } from '../engine/careerInit.js';
import { CAREER_RULES as C } from '../data/rules.js';
import { CLUB_BY_ID } from '../data/leagues.js';
import { formatPercent } from './format.js';

const FOCUS_LABEL = { balanced: '균형', physical: '신체', technical: '기술', mental: '정신', goalkeeper: '골키퍼' };
const FOCUS_HINT = {
  balanced: '고르게 훈련합니다.',
  physical: '스피드·체력·힘 등 신체 능력을 집중해서 키웁니다.',
  technical: '드리블·패스·슈팅 등 기술 능력을 집중해서 키웁니다.',
  mental: '판단력·침착성 등 정신 능력을 집중해서 키웁니다.',
  goalkeeper: '골키퍼 전용 능력을 집중해서 키웁니다.',
};
const INTENSITY_LABEL = { light: '가볍게', normal: '보통', hard: '강하게' };
const INTENSITY_HINT = {
  light: '피로가 적게 쌓이고 성장은 느립니다.',
  normal: '무난한 훈련입니다.',
  hard: '성장이 빠르지만 피로가 많이 쌓입니다. 피로가 높으면 성장도 둔해지고 경기 컨디션이 나빠집니다.',
};
const COND_LABEL = { veryGood: '아주 좋음', good: '좋음', normal: '보통', bad: '나쁨', veryBad: '아주 나쁨' };
const monthLabel = (c) => `${c.year}년 ${c.month}월`;

function section(title, ...children) {
  return el('section', { class: 'sched-sec' }, el('h2', {}, title), ...children);
}

function statLine(label, value, cls = '') {
  return el('li', { class: 'ab' },
    el('span', { class: 'ab-name' }, label),
    el('span', { class: 'ab-dots', 'aria-hidden': 'true' }),
    el('b', { class: `ab-txt ${cls}` }, value));
}

function choice(name, items, current, onPick) {
  return el('div', { class: 'seg', role: 'radiogroup', 'aria-label': name },
    items.map(([id, label]) => el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(id === current), class: id === current ? 'on' : '',
      onclick: () => onPick(id),
    }, label)));
}

function fatigueBar(fatigue) {
  const cond = conditionFromFatigue(fatigue);
  return el('div', { class: 'fat' },
    el('div', { class: 'fat-bar', role: 'img', 'aria-label': `피로도 ${Math.round(fatigue)}` },
      el('i', { class: `c-${cond}`, style: { width: `${Math.min(100, fatigue)}%` } })),
    el('p', { class: 'fat-txt' }, `피로도 ${Math.round(fatigue)} · 컨디션 ${COND_LABEL[cond]}`));
}

function reportList(report) {
  if (!report.length) return null;
  return section('지난 달 소식', el('ul', { class: 'report' }, report.map((t) => el('li', {}, t))));
}

// ---------- 월 진행 ----------

function monthView(state, actions, rerender) {
  const c = state.career;
  const p = state.player;
  const youth = isYouth(p.age);
  const rating = teamRating(c.clubId, youth);
  const chances = roleChances(p, rating);
  const role = likelyRole(p, rating);
  const inSeason = C.seasonMonths.includes(c.month);
  const key = C.keyMonths.includes(c.month);
  const done = c.season.team.w + c.season.team.d + c.season.team.l;
  const total = C.seasonMonths.length * C.fixturesPerMonth;
  const run = (fn) => () => { if (fn()) rerender(); };

  const sp = c.season.player;
  return el('div', { class: 'sched' },
    el('header', { class: 'sched-head' },
      el('p', { class: 'sched-date' }, monthLabel(c)),
      el('p', { class: 'sched-sub' }, `${c.seasonNo}시즌째 · ${p.age}세 · ${teamName(c.clubId, youth)} (${leagueName(youth)})`)),
    section('내 상태',
      el('ul', { class: 'rows' },
        statLine('예상 역할', ROLE_LABEL[role]),
        statLine('선발 / 교체 확률', `${formatPercent(chances.start)} / ${formatPercent(chances.bench)}`),
        statLine('시즌 진행', `${done} / ${total}경기`),
        statLine('시즌 기록', `${sp.apps}경기 · ${sp.goals}골 ${sp.assists}도움`)),
      fatigueBar(c.fatigue)),
    section('훈련 계획',
      el('p', { class: 'lbl' }, '분야'),
      choice('훈련 분야', Object.entries(FOCUS_LABEL).filter(([id]) => id !== 'goalkeeper' || p.position === 'GK'), c.training.focus,
        (id) => { if (actions.setTraining({ focus: id })) rerender(); }),
      el('p', { class: 'hint' }, FOCUS_HINT[c.training.focus]),
      el('p', { class: 'lbl' }, '강도'),
      choice('훈련 강도', Object.entries(INTENSITY_LABEL), c.training.intensity,
        (id) => { if (actions.setTraining({ intensity: id })) rerender(); }),
      el('p', { class: 'hint' }, INTENSITY_HINT[c.training.intensity])),
    section('이번 달',
      el('p', { class: 'hint' }, inSeason
        ? `경기 ${C.fixturesPerMonth}번.${key ? ' 이번 달 첫 경기는 직접 플레이할 수 있는 주요 경기입니다.' : ' 이번 달은 자동으로 진행됩니다.'}`
        : '경기가 없는 달입니다.'),
      el('div', { class: 'btns stack' },
        el('button', { type: 'button', class: 'btn primary wide', onclick: run(() => actions.playMonth(true)) },
          key ? '이번 달 진행 (주요 경기 직접 플레이)' : '이번 달 진행'),
        key ? el('button', { type: 'button', class: 'btn wide', onclick: run(() => actions.playMonth(false)) }, '이번 달 자동') : null,
        el('button', { type: 'button', class: 'btn wide', onclick: run(() => actions.autoSeason()) }, '시즌 끝까지 자동'))),
    reportList(c.report));
}

// ---------- 시즌 평가 ----------

function reviewView(state, actions, rerender) {
  const c = state.career;
  const p = state.player;
  const r = c.review;
  const rule = retireRule(p);
  const run = (fn) => () => { if (fn()) rerender(); };
  return el('div', { class: 'sched' },
    el('header', { class: 'sched-head' },
      el('p', { class: 'sched-date' }, `${r.seasonNo}시즌 평가`),
      el('p', { class: 'sched-sub' }, `${r.year}년 · ${r.age}세 · ${r.team} (${r.league})`)),
    section('리그 순위',
      el('p', { class: 'rank' }, el('b', {}, String(r.rank)), '위'),
      el('p', { class: 'hint' }, `${r.record.w}승 ${r.record.d}무 ${r.record.l}패 · 승점 ${r.points}`),
      el('ol', { class: 'table' }, r.table.map((t, i) =>
        el('li', { class: t.us ? 'us' : '' },
          el('span', { class: 'tn' }, String(i + 1)), el('span', { class: 'tt' }, t.name), el('b', {}, String(t.points)))))),
    section('내 성적',
      el('ul', { class: 'rows' },
        statLine('출전', `${r.apps}경기 (선발 ${r.starts})`),
        statLine('출전 시간', `${r.minutes}분`),
        statLine('득점 / 도움', `${r.goals}골 / ${r.assists}개`),
        statLine('평균 평점', r.avgRating === null ? '-' : r.avgRating.toFixed(1)),
        statLine('능력치 성장', `${r.abilityGain >= 0 ? '+' : ''}${r.abilityGain}`, r.abilityGain > 0 ? 'up' : r.abilityGain < 0 ? 'down' : ''),
        statLine('레벨', `Lv ${r.levelStart} → Lv ${r.level}`))),
    reportList(c.report),
    section(rule.forced ? '은퇴' : '다음 시즌',
      el('p', { class: 'hint' }, rule.forced
        ? `${p.age}세. 더는 선수 생활을 이어 갈 수 없습니다.`
        : '6~7월 프리시즌 훈련 후 새 시즌이 시작됩니다.'),
      el('div', { class: 'btns stack' },
        el('button', { type: 'button', class: 'btn primary wide', onclick: run(() => actions.nextSeason()) },
          rule.forced ? '은퇴하기' : '프리시즌 진행 → 다음 시즌'),
        !rule.forced && rule.canAsk
          ? el('button', { type: 'button', class: 'btn warn wide', onclick: () => { if (confirm('정말 은퇴할까요? 되돌릴 수 없습니다.') && actions.retire()) rerender(); } }, '은퇴하기')
          : null)));
}

// ---------- 은퇴 결산 ----------

function retiredView(state, actions) {
  const c = state.career;
  const p = state.player;
  const s = careerSummary(state);
  return el('div', { class: 'sched' },
    el('header', { class: 'sched-head' },
      el('p', { class: 'sched-date' }, `${p.name} 은퇴`),
      el('p', { class: 'sched-sub' }, `${c.retired.age}세 · ${c.retired.reason === '강제' ? '나이 한계로 은퇴' : '스스로 은퇴'}`)),
    section('커리어 결산',
      el('ul', { class: 'rows' },
        statLine('활동', `${s.seasons}시즌 (${s.startAge}~${s.endAge}세)`),
        statLine('출전', `${s.apps}경기 (선발 ${s.starts})`),
        statLine('득점 / 도움', `${s.goals}골 / ${s.assists}개`),
        statLine('평균 평점', s.avgRating === null ? '-' : s.avgRating.toFixed(1)),
        statLine('리그 우승', `${s.titles}회`),
        statLine('최종 레벨', `Lv ${s.level}`),
        s.bestSeason ? statLine('최고 시즌', `${s.bestSeason.age}세 · 평점 ${s.bestSeason.avgRating.toFixed(1)}`) : null)),
    section('대표 능력치',
      el('ul', { class: 'rows' }, s.peak.map((a) => statLine(a.name, String(a.value))))),
    section('시즌 기록',
      el('ol', { class: 'hist2' }, c.history.map((h) =>
        el('li', {},
          el('span', {}, `${h.age}세`), el('span', { class: 'hn' }, h.team), el('span', {}, `${h.rank}위`),
          el('b', {}, h.avgRating === null ? '-' : h.avgRating.toFixed(1)))))),
    el('div', { class: 'btns stack' },
      el('button', { type: 'button', class: 'btn primary wide', onclick: actions.openNewGame }, '새 선수 등록')));
}

export function createScheduleView({ state, actions, rerender }) {
  const c = state.career;
  if (c.phase === 'retired') return retiredView(state, actions);
  if (c.phase === 'review') return reviewView(state, actions, rerender);
  return monthView(state, actions, rerender);
}
export { FOCUS_LABEL, INTENSITY_LABEL, COND_LABEL, CLUB_BY_ID };
