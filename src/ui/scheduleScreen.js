// 일정 화면: 월 단위 진행(훈련 계획·이번 달 경기), 순위표·개인 기록, 이적·계약 제안, 시즌 평가, 은퇴 결산
// 화면은 career 상태를 보여 주고 버튼으로 engine/career.js 의 동작을 부를 뿐이다.

import { el } from './dom.js';
import {
  roleChances, likelyRole, ROLE_LABEL, retireRule, careerSummary, leagueTable, formatSalary,
} from '../engine/career.js';
import { roleAt } from '../engine/contract.js';
import { teamName, teamRating, leagueName, isYouth } from '../engine/careerInit.js';
import { CAREER_RULES as C } from '../data/rules.js';
import { CLUB_BY_ID, LEAGUES } from '../data/leagues.js';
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
  light: '피로가 잘 풀리고 성장은 느립니다. 컨디션을 회복하고 싶을 때 쓰세요.',
  normal: '무난한 훈련입니다. 피로가 크게 쌓이지 않습니다.',
  hard: '성장이 빠르지만 피로가 쌓입니다. 피로가 높으면 성장도 둔해지고 경기 컨디션이 나빠집니다.',
};
const OFFER_TITLE = {
  pro: '프로 계약 제안', expired: '계약 만료 · 새 계약', renewal: '재계약 제안', summer: '다른 구단의 관심', winter: '겨울 이적시장',
};
const OFFER_HINT = {
  pro: '유소년 과정을 마치고 프로 첫 계약을 맺습니다. 하나를 골라야 합니다.',
  expired: '계약이 끝났습니다. 재계약하거나 다른 구단으로 옮겨야 합니다.',
  renewal: '계약이 1시즌 남았습니다. 지금 새 조건으로 계약할 수 있습니다. (거절해도 됩니다)',
  summer: '다른 구단이 관심을 보입니다. 이적하려면 수락하세요. (거절해도 됩니다)',
  winter: '시즌 도중 이적 제안이 왔습니다. 수락하면 새 팀에서 남은 시즌을 보냅니다. (거절해도 됩니다)',
};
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

function reportList(report, title = '지난 달 소식') {
  if (!report.length) return null;
  return section(title, el('ul', { class: 'report' }, report.map((t) => el('li', {}, t))));
}

/** 현재 리그 순위표 (진행 경기 수에 맞춰 계산). 내 팀 줄은 강조한다. */
function standingsView(state) {
  const rows = leagueTable(state);
  const games = rows[0].played;
  return section(`${leagueName(state.career.clubId, isYouth(state.player.age))} 순위`,
    el('p', { class: 'hint' }, games ? `${games}경기 진행` : '아직 경기가 없습니다.'),
    el('ol', { class: 'table' }, rows.map((t) =>
      el('li', { class: t.us ? 'us' : '' },
        el('span', { class: 'tn' }, String(t.rank)), el('span', { class: 'tt' }, t.name),
        el('span', { class: 'tg' }, `${t.gd >= 0 ? '+' : ''}${t.gd}`), el('b', {}, String(t.points))))));
}

/** 이번 시즌 개인 기록 */
function personalView(c) {
  const sp = c.season.player;
  const t = c.season.team;
  return section('이번 시즌 기록',
    el('ul', { class: 'rows' },
      statLine('팀 성적', `${t.w}승 ${t.d}무 ${t.l}패`),
      statLine('출전', `${sp.apps}경기 (선발 ${sp.starts})`),
      statLine('출전 시간', `${sp.minutes}분`),
      statLine('득점 / 도움', `${sp.goals}골 / ${sp.assists}개`),
      statLine('평균 평점', sp.apps ? (sp.ratingSum / sp.apps).toFixed(1) : '-')));
}

/** 이적·계약 제안 카드 */
function offersView(state, actions, rerender) {
  const o = state.career.offers;
  if (!o) return null;
  const p = state.player;
  const cur = CLUB_BY_ID[state.career.clubId];
  const respond = (i) => () => { if (actions.respondOffer(i)) rerender(); };
  return el('section', { class: 'sched-sec offers' },
    el('h2', {}, OFFER_TITLE[o.kind]),
    el('p', { class: 'hint' }, OFFER_HINT[o.kind]),
    el('ul', { class: 'offer-list' }, o.list.map((x, i) => {
      const club = CLUB_BY_ID[x.clubId];
      const role = roleAt(p, x.clubId);
      const same = x.clubId === cur.id;
      return el('li', { class: 'offer' },
        el('div', { class: 'offer-head' },
          el('b', { class: 'offer-club' }, club.name),
          el('span', { class: 'offer-lg' }, `${LEAGUES[club.league].name}${same ? ' · 현재 팀' : ''}`)),
        el('ul', { class: 'offer-facts' },
          el('li', {}, el('span', {}, '연봉'), el('b', {}, formatSalary(x.salary))),
          el('li', {}, el('span', {}, '기간'), el('b', {}, `${x.years}시즌`)),
          el('li', {}, el('span', {}, '예상 역할'), el('b', { class: `role-${role}` }, ROLE_LABEL[role])),
          el('li', {}, el('span', {}, '팀 전력'), el('b', {}, String(club.rating)))),
        el('button', { type: 'button', class: 'btn primary wide', onclick: respond(i) }, same ? '이 조건으로 계약' : '이 구단으로 이적'));
    })),
    o.mandatory ? null : el('button', { type: 'button', class: 'btn wide', onclick: respond(null) }, '모두 거절하고 현재 팀에 남는다'));
}

// ---------- 월 진행 ----------

function monthView(state, actions, rerender) {
  const c = state.career;
  const p = state.player;
  const youth = isYouth(p.age);
  const rating = teamRating(c.clubId, youth);
  const chances = roleChances(p, rating, youth);
  const role = likelyRole(p, rating, youth);
  const inSeason = C.seasonMonths.includes(c.month);
  const key = C.keyMonths.includes(c.month);
  const done = c.season.team.w + c.season.team.d + c.season.team.l;
  const total = C.seasonMonths.length * C.fixturesPerMonth;
  const run = (fn) => () => { if (fn()) rerender(); };
  const blocked = !!c.offers;

  const head = el('header', { class: 'sched-head' },
    el('p', { class: 'sched-date' }, monthLabel(c)),
    el('p', { class: 'sched-sub' }, `${c.seasonNo}시즌째 · 시즌 ${done} / ${total}경기`));

  const actionSec = section('이번 달',
    el('p', { class: 'hint' }, `예상 역할 ${ROLE_LABEL[role]} (선발 ${formatPercent(chances.start)} · 교체 ${formatPercent(chances.bench)})`),
    el('p', { class: 'hint' }, blocked ? '제안을 먼저 확인해야 시간을 진행할 수 있습니다.'
      : inSeason
        ? `경기 ${C.fixturesPerMonth}번.${key ? ' 첫 경기는 직접 플레이할 수 있는 주요 경기입니다.' : ' 이번 달은 자동으로 진행됩니다.'}`
        : '경기가 없는 달입니다.'),
    el('div', { class: 'btns stack' },
      el('button', { type: 'button', class: 'btn primary wide', disabled: blocked, onclick: run(() => actions.playMonth(true)) },
        key ? '이번 달 진행 (주요 경기 직접 플레이)' : '이번 달 진행'),
      key ? el('button', { type: 'button', class: 'btn wide', disabled: blocked, onclick: run(() => actions.playMonth(false)) }, '이번 달 자동') : null,
      el('button', { type: 'button', class: 'btn wide', disabled: blocked, onclick: run(() => actions.autoSeason()) }, '시즌 끝까지 자동 (제안이 오면 멈춤)')));

  const trainSec = section('훈련 계획',
    el('p', { class: 'lbl' }, '분야'),
    choice('훈련 분야', Object.entries(FOCUS_LABEL).filter(([id]) => id !== 'goalkeeper' || p.position === 'GK'), c.training.focus,
      (id) => { if (actions.setTraining({ focus: id })) rerender(); }),
    el('p', { class: 'hint' }, FOCUS_HINT[c.training.focus]),
    el('p', { class: 'lbl' }, '강도'),
    choice('훈련 강도', Object.entries(INTENSITY_LABEL), c.training.intensity,
      (id) => { if (actions.setTraining({ intensity: id })) rerender(); }),
    el('p', { class: 'hint' }, INTENSITY_HINT[c.training.intensity]));

  return el('div', { class: 'sched' },
    head,
    offersView(state, actions, rerender),
    el('div', { class: 'sched-grid' },
      el('div', { class: 'col' }, actionSec, trainSec, reportList(c.report)),
      el('div', { class: 'col' }, standingsView(state), personalView(c))));
}

// ---------- 시즌 평가 ----------

function reviewView(state, actions, rerender) {
  const c = state.career;
  const p = state.player;
  const r = c.review;
  const rule = retireRule(p);
  const run = (fn) => () => { if (fn()) rerender(); };
  const blocked = !!c.offers;
  const contractText = r.contractLeft === null ? '없음' : r.contractLeft > 0 ? `${r.contractLeft}시즌 남음` : '만료';
  return el('div', { class: 'sched' },
    el('header', { class: 'sched-head' },
      el('p', { class: 'sched-date' }, `${r.seasonNo}시즌 평가`),
      el('p', { class: 'sched-sub' }, `${r.year}년 · ${r.age}세 · ${r.team} (${r.league})`)),
    offersView(state, actions, rerender),
    el('div', { class: 'sched-grid' },
      el('div', { class: 'col' },
        section('리그 순위',
          el('p', { class: 'rank' }, el('b', {}, String(r.rank)), '위'),
          el('p', { class: 'hint' }, `${r.record.w}승 ${r.record.d}무 ${r.record.l}패 · 승점 ${r.points}`),
          el('ol', { class: 'table' }, r.table.map((t, i) =>
            el('li', { class: t.us ? 'us' : '' },
              el('span', { class: 'tn' }, String(i + 1)), el('span', { class: 'tt' }, t.name), el('b', {}, String(t.points)))))),
        section(rule.forced ? '은퇴' : '다음 시즌',
          el('p', { class: 'hint' }, rule.forced
            ? `${p.age}세. 더는 선수 생활을 이어 갈 수 없습니다.`
            : blocked ? '위의 제안을 먼저 처리해야 다음 시즌으로 넘어갈 수 있습니다.' : '6~7월 프리시즌 훈련 후 새 시즌이 시작됩니다.'),
          el('div', { class: 'btns stack' },
            el('button', { type: 'button', class: 'btn primary wide', disabled: blocked, onclick: run(() => actions.nextSeason()) },
              rule.forced ? '은퇴하기' : '프리시즌 진행 → 다음 시즌'),
            !rule.forced && rule.canAsk
              ? el('button', { type: 'button', class: 'btn warn wide', onclick: () => { if (confirm('정말 은퇴할까요? 되돌릴 수 없습니다.') && actions.retire()) rerender(); } }, '은퇴하기')
              : null))),
      el('div', { class: 'col' },
        section('내 성적',
          el('ul', { class: 'rows' },
            statLine('출전', `${r.apps}경기 (선발 ${r.starts})`),
            statLine('출전 시간', `${r.minutes}분`),
            statLine('득점 / 도움', `${r.goals}골 / ${r.assists}개`),
            statLine('평균 평점', r.avgRating === null ? '-' : r.avgRating.toFixed(1)),
            statLine('능력치 성장', `${r.abilityGain >= 0 ? '+' : ''}${r.abilityGain}`, r.abilityGain > 0 ? 'up' : r.abilityGain < 0 ? 'down' : ''),
            statLine('레벨', `Lv ${r.levelStart} → Lv ${r.level}`),
            statLine('스타성', `${r.starPower} (${r.starDelta >= 0 ? '+' : ''}${r.starDelta})`, r.starDelta > 0 ? 'up' : r.starDelta < 0 ? 'down' : ''),
            statLine('연봉 / 계약', r.contractLeft === null ? '유소년 (계약 없음)' : `${formatSalary(r.salary)} · ${contractText}`))),
        reportList(c.report, '소식'))));
}

// ---------- 은퇴 결산 ----------

function retiredView(state, actions) {
  const c = state.career;
  const p = state.player;
  const s = careerSummary(state);
  const clubName = (id) => CLUB_BY_ID[id].name;
  return el('div', { class: 'sched' },
    el('header', { class: 'sched-head' },
      el('p', { class: 'sched-date' }, `${p.name} 은퇴`),
      el('p', { class: 'sched-sub' }, `${c.retired.age}세 · ${c.retired.reason === '강제' ? '나이 한계로 은퇴' : '스스로 은퇴'}`)),
    el('div', { class: 'sched-grid' },
      el('div', { class: 'col' },
        section('커리어 결산',
          el('ul', { class: 'rows' },
            statLine('활동', `${s.seasons}시즌 (${s.startAge}~${s.endAge}세)`),
            statLine('출전', `${s.apps}경기 (선발 ${s.starts})`),
            statLine('출전 시간', `${s.minutes.toLocaleString('ko-KR')}분`),
            statLine('득점 / 도움', `${s.goals}골 / ${s.assists}개`),
            statLine('평균 평점', s.avgRating === null ? '-' : s.avgRating.toFixed(1)),
            statLine('리그 우승', `${s.titles}회`),
            statLine('최종 레벨', `Lv ${s.level}`),
            statLine('스타성', `${s.starPower} · 최고 연봉 ${formatSalary(s.peakSalary)}`),
            statLine('누적 수입', formatSalary(s.earnings)),
            s.bestSeason ? statLine('최고 시즌', `${s.bestSeason.age}세 · 평점 ${s.bestSeason.avgRating.toFixed(1)}`) : null)),
        section('대표 능력치',
          el('ul', { class: 'rows' }, s.peak.map((a) => statLine(a.name, String(a.value)))))),
      el('div', { class: 'col' },
        section('이적 기록',
          s.transfers.length
            ? el('ol', { class: 'hist2' }, s.transfers.map((t) =>
              el('li', {}, el('span', {}, `${t.year}`), el('span', { class: 'hn' }, `${clubName(t.from)} → ${clubName(t.to)}`), el('span', {}, ''), el('b', {}, formatSalary(t.salary)))))
            : el('p', { class: 'hint' }, '이적 없이 한 팀에서 커리어를 마쳤습니다.')),
        section('시즌 기록',
          el('ol', { class: 'hist2' }, c.history.map((h) =>
            el('li', {}, el('span', {}, `${h.age}세`), el('span', { class: 'hn' }, h.team), el('span', {}, `${h.rank}위`),
              el('b', {}, h.avgRating === null ? '-' : h.avgRating.toFixed(1)))))))),
    el('div', { class: 'btns stack' },
      el('button', { type: 'button', class: 'btn primary wide', onclick: actions.openNewGame }, '새 선수 등록')));
}

export function createScheduleView({ state, actions, rerender }) {
  const c = state.career;
  if (c.phase === 'retired') return retiredView(state, actions);
  if (c.phase === 'review') return reviewView(state, actions, rerender);
  return monthView(state, actions, rerender);
}
export { FOCUS_LABEL, INTENSITY_LABEL };
