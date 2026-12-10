// 경기 화면: 경기 전(기록·시작) → 선택 상황 → 판정 결과 → 경기 종료

import { el, kvRow } from './dom.js';
import { describeOptions, matchMinute } from '../engine/match.js';
import {
  tierOf, formatSigned, formatRatingChange, averageRating, outcomeLabel, formatPercent, modeLabel,
} from './format.js';

const EVENT_CLASS = { goal: 'ev goal', concede: 'ev concede', info: 'ev info', action: 'ev' };

function board(m) {
  return el('div', { class: 'board' },
    el('p', { class: 'team' }, m.home.name),
    el('p', { class: 'score', 'aria-label': `${m.score.home} 대 ${m.score.away}` }, `${m.score.home} : ${m.score.away}`),
    el('p', { class: 'team away' }, m.opponent.name),
    el('p', { class: 'clock' }, m.finished ? '경기 종료' : `${matchMinute(m)}분`));
}

function eventLog(m, { newestFirst, limit }) {
  const list = newestFirst ? m.events.slice().reverse() : m.events.slice();
  return el('ol', { class: 'evlog', 'aria-label': '경기 기록' },
    list.slice(0, limit).map((e) =>
      el('li', { class: EVENT_CLASS[e.kind] ?? 'ev' }, el('span', { class: 'ev-min' }, `${e.minute}'`), el('span', {}, e.text))));
}

function idleView(state, actions, rerender) {
  const p = state.player;
  const s = p.stats;
  const history = p.matchHistory.slice(0, 6);
  return el('div', { class: 'match' },
    el('section', { class: 'next' },
      el('h2', {}, '다음 경기'),
      el('p', { class: 'hint' }, '경기는 자동으로 진행되고, 선수가 관여하는 순간에만 멈춰서 행동을 고릅니다.'),
      el('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (actions.startMatch()) rerender(); } }, '경기 시작')),
    el('section', {},
      el('h2', {}, '누적 기록'),
      el('ul', { class: 'kvs' },
        kvRow('출장', `${s.appearances}경기`),
        kvRow('득점', `${s.goals}골`),
        kvRow('도움', `${s.assists}개`),
        kvRow('평균 평점', averageRating(s)))),
    history.length === 0 ? null : el('section', {},
      el('h2', {}, '최근 경기'),
      el('ol', { class: 'hist' }, history.map((h) =>
        el('li', {},
          el('span', { class: 'h-no' }, `${h.number}경기`),
          el('span', { class: 'h-opp' }, h.opponent),
          el('span', { class: `h-sc o-${h.outcome}` }, `${h.score.home}:${h.score.away} ${outcomeLabel(h.outcome)}`),
          el('b', { class: 'h-rt' }, h.rating.toFixed(1)))))));
}

function situationView(state, actions, ui, rerender) {
  const m = state.match;
  const pending = m.pending;
  const options = describeOptions(m, state.player);
  const fitNote = pending.fit > 0 ? '내 포지션에 맞는 상황이라 이점 굴림입니다.'
    : pending.fit < 0 ? '내 포지션과 거리가 먼 상황이라 불리점 굴림입니다.' : null;

  return el('div', { class: 'match' },
    board(m),
    el('section', { class: 'sit' },
      el('h2', {}, pending.title),
      el('p', { class: 'prompt' }, pending.prompt),
      fitNote ? el('p', { class: `fit ${pending.fit > 0 ? 'up' : 'down'}` }, fitNote) : null,
      el('ul', { class: 'opts' }, options.map((o) =>
        el('li', {},
          el('button', {
            type: 'button', class: 'opt',
            onclick: () => { if (actions.chooseOption(o.id)) { ui.animateResult = true; rerender(); } },
          },
          el('b', {}, o.label),
          el('small', {}, o.hint),
          el('span', { class: `meta t-${tierOf(o.abilityValue).id}` },
            el('span', { class: 'an' }, o.abilityName),
            el('span', { class: 'val' }, String(o.abilityValue)),
            el('span', { class: 'dc' }, `난이도 ${o.dc}`),
            el('span', { class: 'chance' }, `성공 ${formatPercent(o.chance)}`),
            modeLabel(o.mode) ? el('span', { class: `mode ${o.mode}` }, modeLabel(o.mode)) : null)))))),
    el('section', {}, el('h2', {}, '지금까지'), eventLog(m, { newestFirst: true, limit: 6 })));
}

function resultView(state, actions, ui, rerender) {
  const m = state.match;
  const r = m.lastResult;
  const animate = ui.animateResult;
  ui.animateResult = false;
  const verdict = r.critical === 'success' ? '대성공 (자연 20)' : r.critical === 'fail' ? '대실패 (자연 1)' : r.success ? '성공' : '실패';
  const calc = [`주사위 ${r.natural}`, `${r.abilityName} 보정 ${formatSigned(r.abilityMod)}`];
  if (r.conditionMod !== 0) calc.push(`컨디션 ${formatSigned(r.conditionMod)}`);

  return el('div', { class: `match ${animate ? 'fresh' : ''}` },
    board(m),
    el('section', { class: 'result' },
      el('h2', {}, `${r.title}: ${r.optionLabel}`),
      el('div', { class: 'dice', 'aria-label': `주사위 ${r.rolls.join(', ')}` },
        r.rolls.map((v, i) => el('span', { class: `die ${r.rolls.length > 1 && i !== r.keptIndex ? 'dropped' : ''}` }, String(v))),
        r.rolls.length > 1 ? el('small', {}, r.mode === 'advantage' ? '이점: 높은 값 사용' : '불리점: 낮은 값 사용') : null),
      el('div', { class: 'reveal' },
        el('p', { class: 'calc' }, `${calc.join(', ')}, 합계 `, el('b', {}, String(r.total)), ` / 난이도 ${r.dc}`),
        el('p', { class: `verdict ${r.success ? 'ok' : 'no'}` }, verdict),
        el('p', { class: 'story' }, r.text),
        el('p', { class: 'rate' }, `평점 ${formatRatingChange(r.ratingChange)}`),
        el('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (actions.continueMatch()) rerender(); } }, '계속'))));
}

function finishedView(state, actions, rerender) {
  const m = state.match;
  const r = m.result;
  return el('div', { class: 'match' },
    board(m),
    el('section', { class: 'final' },
      el('h2', {}, `${outcomeLabel(r.outcome)}, ${m.opponent.name}전`),
      el('ul', { class: 'kvs' },
        kvRow('경기 평점', r.rating.toFixed(1)),
        kvRow('득점', `${r.goals}골`),
        kvRow('도움', `${r.assists}개`),
        kvRow('획득 경험치', `+${r.exp}`)),
      el('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (actions.finishMatch()) rerender(); } }, '경기 마치기')),
    el('section', {}, el('h2', {}, '경기 기록'), eventLog(m, { newestFirst: false, limit: 60 })));
}

export function createMatchScreen({ state, ui, actions, rerender }) {
  const m = state.match;
  if (!m) return idleView(state, actions, rerender);
  if (m.pending) return situationView(state, actions, ui, rerender);
  if (m.lastResult) return resultView(state, actions, ui, rerender);
  return finishedView(state, actions, rerender);
}
