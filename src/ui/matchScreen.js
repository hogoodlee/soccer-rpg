// 경기 화면: 경기 전(기록·시작) → 중계 재생 → 선택 상황 → 판정 결과 → 경기 종료
// 엔진이 쌓아 둔 경기 기록(events)을 화면이 시간순으로 재생한다. 재생은 화면에만 있고 결과에는 영향이 없다.

import { el, kvRow } from './dom.js';
import { describeOptions } from '../engine/match.js';
import { createScheduleView } from './scheduleScreen.js';
import {
  tierOf, formatSigned, formatRatingChange, averageRating, outcomeLabel, formatPercent,
  formatClock, halfLabel, timelinePos, TIMELINE_MAX,
} from './format.js';

const BASE_MS = 950; // 한 줄이 나오기까지 기본 간격 (1배속)
const DELAY_MUL = { info: 1.1, play: 0.95, chance: 1.1, goal: 1.9, concede: 1.9, action: 1.2 };

const clockText = (e) => `${halfLabel(e.half)} ${formatClock(e.minute, e.extra)}`;
const scoreOf = (m) => [m.score.home, m.score.away];

// ---------- 공용 조각 ----------

const ROLE_BADGE = {
  starter: ['starter', '선발 출전'],
  bench: ['bench', '후보 · 교체 대기'],
  sub: ['sub', '교체 출전'],
  off: ['off', '감독 교체 아웃'],
};

/** 지금까지 보여 준 기록으로 선수의 출전 상태를 정한다. */
function roleState(m, shownEvents) {
  const off = shownEvents.some((e) => e.tag === 'subOff');
  if (off) return 'off';
  if (m.role === 'starter') return 'starter';
  return shownEvents.some((e) => e.tag === 'subIn') ? 'sub' : 'bench';
}

function createBoard(m, score, clock, shownEvents = m.events) {
  const scoreEl = el('p', { class: 'score' });
  const clockEl = el('p', { class: 'clock' });
  const badge = el('p', { class: 'role-badge' });
  const node = el('div', { class: 'board' },
    el('p', { class: 'team' }, m.home.name), scoreEl, el('p', { class: 'team away' }, m.opponent.name), clockEl, badge);
  const setRole = (events) => {
    const [kind, text] = ROLE_BADGE[roleState(m, events)];
    badge.className = `role-badge ${kind}`;
    badge.textContent = text;
  };
  setRole(shownEvents);
  const set = (sc, text, flash = false) => {
    scoreEl.textContent = `${sc[0]} : ${sc[1]}`;
    scoreEl.setAttribute('aria-label', `${sc[0]} 대 ${sc[1]}`);
    clockEl.textContent = text;
    if (flash) {
      scoreEl.classList.remove('flash');
      void scoreEl.offsetWidth; // 애니메이션 다시 시작
      scoreEl.classList.add('flash');
    }
  };
  set(score, clock);
  return { node, set, setRole };
}

/** 타임 바: 경기 시간이 흐르고, 득점·실점 지점에 표시가 남는다. */
function createTimeline({ flag = null } = {}) {
  const fill = el('i', { class: 'tl-fill' });
  const head = el('b', { class: 'tl-head' });
  const bar = el('div', { class: `tl-bar${flag ? ' alert' : ''}` }, fill, head);
  const pct = (pos) => `${Math.min(100, (pos / TIMELINE_MAX) * 100)}%`;
  const node = el('div', { class: `tl${flag ? ' alert' : ''}` },
    flag ? el('span', { class: 'tl-flag' }, flag) : null,
    bar,
    el('div', { class: 'tl-scale', 'aria-hidden': 'true' },
      el('span', {}, "0'"), el('span', {}, "45'"), el('span', {}, "90'")));
  return {
    node,
    setPos(pos, ms = 0) {
      const t = ms > 0 ? `${ms}ms linear` : 'none';
      fill.style.transition = `width ${t}`;
      head.style.transition = `left ${t}`;
      fill.style.width = pct(pos);
      head.style.left = pct(pos);
    },
    addMarker(e) {
      bar.append(el('i', { class: `tl-mk ${e.kind}`, style: { left: pct(timelinePos(e.half, e.minute, e.extra)) }, title: `${formatClock(e.minute, e.extra)} ${e.score[0]}:${e.score[1]}` }));
    },
  };
}

function eventLine(e, { fresh = false } = {}) {
  const withScore = e.kind === 'goal' || e.kind === 'concede';
  return el('li', { class: `ev ${e.kind}${fresh ? ' fresh-line' : ''}` },
    el('span', { class: 'ev-min' }, formatClock(e.minute, e.extra)),
    el('span', { class: 'ev-text' }, e.text),
    withScore ? el('b', { class: 'ev-score' }, `${e.score[0]}:${e.score[1]}`) : null);
}

function eventLog(events, { newestFirst, limit }) {
  const list = newestFirst ? events.slice().reverse() : events.slice();
  return el('ol', { class: 'evlog', 'aria-label': '경기 기록' }, list.slice(0, limit).map((e) => eventLine(e)));
}

/** 전체 기록을 최신순으로 보여 주는 스크롤 상자 */
function scrollLog(events) {
  return el('div', { class: 'logbox', tabindex: 0, role: 'region', 'aria-label': '경기 기록 (스크롤)' },
    eventLog(events, { newestFirst: true, limit: events.length }));
}

function markersFor(tl, events) {
  for (const e of events) if (e.kind === 'goal' || e.kind === 'concede') tl.addMarker(e);
}

const lastEvent = (m) => m.events[m.events.length - 1];

// ---------- 경기 전 ----------

// ---------- 중계 재생 ----------

function watchView(state, actions, ui, rerender) {
  const m = state.match;
  const ev = m.events;
  if (ui.shownFor !== m.number) {
    ui.shownFor = m.number;
    ui.shown = m.seen;
  }
  ui.shown = Math.min(ev.length, Math.max(ui.shown, m.seen));

  const first = ev[0];
  const board = createBoard(m, [0, 0], clockText(first), ev.slice(0, ui.shown));
  const tl = createTimeline();
  const feed = el('ol', { class: 'evlog live', role: 'log', 'aria-label': '경기 중계' });
  const speedBtn = el('button', { type: 'button', class: 'btn ctl' });
  const skipBtn = el('button', { type: 'button', class: 'btn ctl' }, '건너뛰기');

  // 이미 재생한 부분을 먼저 그려 둔다.
  const done = ev.slice(0, ui.shown);
  for (const e of done) feed.prepend(eventLine(e));
  markersFor(tl, done);
  if (done.length > 0) {
    const e = done[done.length - 1];
    board.set(e.score, clockText(e));
    tl.setPos(timelinePos(e.half, e.minute, e.extra));
  } else {
    tl.setPos(0);
  }

  let timer = null;
  let alive = true;
  const stop = () => {
    alive = false;
    clearTimeout(timer);
    if (ui.stopPlayback === stop) ui.stopPlayback = null;
  };
  ui.stopPlayback = stop;

  const updateSpeed = () => { speedBtn.textContent = `${ui.speed}배속`; };
  updateSpeed();
  speedBtn.onclick = () => { ui.speed = ui.speed === 1 ? 2 : 1; updateSpeed(); };
  skipBtn.onclick = () => {
    stop();
    ui.shown = ev.length;
    if (actions.markSeen()) rerender();
  };

  function step() {
    if (!alive) return;
    if (ui.shown >= ev.length) {
      timer = setTimeout(() => {
        if (!alive) return;
        stop();
        if (actions.markSeen()) rerender();
      }, 650 / ui.speed);
      return;
    }
    const e = ev[ui.shown];
    const ms = Math.round((BASE_MS * (DELAY_MUL[e.kind] ?? 1)) / ui.speed);
    tl.setPos(timelinePos(e.half, e.minute, e.extra), ms); // 바가 먼저 차오르고
    timer = setTimeout(() => { // 도착하면 줄이 나온다
      if (!alive) return;
      feed.prepend(eventLine(e, { fresh: true }));
      board.setRole(ev.slice(0, ui.shown + 1));
      board.set(e.score, clockText(e), e.kind === 'goal' || e.kind === 'concede');
      if (e.kind === 'goal' || e.kind === 'concede') tl.addMarker(e);
      ui.shown++;
      step();
    }, ms);
  }
  step();

  return el('div', { class: 'match watch' }, board.node, tl.node,
    el('div', { class: 'ctls' }, speedBtn, skipBtn), el('div', { class: 'logbox live-box' }, feed));
}

// ---------- 선택 상황 ----------

/** 보정 정렬: + 가 먼저(큰 순), 그다음 - (절댓값 큰 순). 0 은 맨 뒤. */
const byBonus = (a, b) => {
  const rank = (v) => (v > 0 ? 0 : v < 0 ? 1 : 2);
  return rank(a.value) - rank(b.value) || Math.abs(b.value) - Math.abs(a.value);
};

function chip(mod) {
  return el('span', { class: `chip ${mod.value > 0 ? 'up' : mod.value < 0 ? 'down' : 'zero'}` }, `${mod.label} ${formatSigned(mod.value)}`);
}

function rewardLine(label, info, kind, good) {
  const pctText = info.pct === null ? null : `${kind === 'attack' ? '득점' : '실점'} ${info.pct}%`;
  return el('span', { class: `rw ${good ? 'ok' : 'no'}` },
    el('i', {}, label), el('span', { class: 'rw-gist' }, info.gist), pctText ? el('em', {}, pctText) : null);
}

function breakdown(o) {
  const rows = o.mods.slice().sort(byBonus).map((x) => {
    let label = x.label;
    if (x.id === 'ability') label = `${x.label} ${o.abilityValue}`;
    else if (x.id === 'secondary') label = `${x.label} ${o.secondary.value} (보조)`;
    return el('li', { class: x.value > 0 ? 'up' : x.value < 0 ? 'down' : 'zero' },
      el('span', {}, label), el('b', {}, formatSigned(x.value)));
  });
  return el('span', { class: 'o-bd' },
    el('ul', {}, rows),
    el('span', { class: 'bd-sum' },
      `보정 합계 ${formatSigned(o.bonus)} · 난이도 ${o.dc} → 주사위 `, el('b', {}, String(o.need)), ' 이상'));
}

const RISK_LABEL = { low: '안전', mid: '보통', high: '모험' };

/** 선택지 카드: 평소에는 이름·확률·한 줄 설명만, 고르면 보상과 보정 내역이 펼쳐진다. */
function optionCard(o, onPick) {
  const input = el('input', { class: 'sr', type: 'radio', name: 'opt', value: o.id, onchange: () => onPick(o) });
  const chips = o.mods.filter((x) => x.id !== 'ability' && x.value !== 0).sort(byBonus).slice(0, 3);
  const urgent = o.ratingMul > 1 ? el('span', { class: 'o-urg' }, `평점 ×${o.ratingMul}`) : null;
  const abil = `${o.abilityName} ${o.abilityValue}${o.secondary ? ` + ${o.secondary.name} ${o.secondary.value}` : ''}`;
  const face = el('span', { class: 'face' },
    el('span', { class: 'o-head' },
      el('b', {}, o.label),
      el('span', { class: `o-risk r-${o.risk}` }, RISK_LABEL[o.risk] ?? ''),
      el('span', { class: 'o-chance', 'aria-label': `성공 확률 ${formatPercent(o.chance)}` }, formatPercent(o.chance))),
    el('small', { class: 'o-hint' }, o.hint),
    el('span', { class: 'o-meta' },
      el('span', { class: `o-abil t-${tierOf(o.abilityValue).id}` }, abil),
      el('span', { class: 'o-need' }, '주사위 ', el('b', {}, String(o.need)), ' 이상')),
    el('span', { class: 'o-more' },
      el('span', { class: 'o-reward' },
        rewardLine('성공', o.reward.success, o.reward.kind, true),
        rewardLine('실패', o.reward.fail, o.reward.kind, false)),
      el('span', { class: 'o-chips' }, chips.map(chip), urgent),
      breakdown(o)));
  return { input, node: el('label', { class: 'opt' }, input, face) };
}

function situationView(state, actions, ui, rerender) {
  const m = state.match;
  const pending = m.pending;
  const options = describeOptions(m, state.player);
  const defend = pending.situation === 'tackle' || pending.situation === 'save';

  const board = createBoard(m, scoreOf(m), clockText(pending));
  const tl = createTimeline({ flag: defend ? '위기!' : '기회!' });
  tl.setPos(timelinePos(pending.half, pending.minute, pending.extra));
  markersFor(tl, m.events);

  const confirm = el('button', { type: 'button', class: 'btn primary wide', disabled: true }, '행동을 고르세요');
  let chosen = null;
  confirm.onclick = () => {
    if (!chosen) return;
    if (actions.chooseOption(chosen)) {
      ui.animateResult = true;
      rerender();
    }
  };
  const cards = options.map((o) => optionCard(o, (picked) => {
    chosen = picked.id;
    confirm.disabled = false;
    confirm.textContent = `「${picked.label}」 실행`;
  }));

  return el('div', { class: 'match' },
    board.node, tl.node,
    el('section', { class: 'sit' },
      el('h2', {}, pending.title),
      el('p', { class: 'prompt' }, pending.prompt),
      el('ul', { class: 'ctx' }, pending.contexts.map((c) => el('li', {}, c.desc))),
      pending.urgency ? el('p', { class: 'urgent' }, pending.urgency.label) : null,
      el('div', { class: 'opts', role: 'radiogroup', 'aria-label': '행동 선택' }, cards.map((c) => c.node)),
      el('div', { class: 'confirm-bar' }, confirm)),
    el('section', {}, el('h2', {}, '지금까지'), scrollLog(m.events)));
}

// ---------- 판정 결과 ----------

const d20Svg = '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false"><g stroke-linejoin="round" stroke-linecap="round">'
  + '<polygon class="d-body" points="50,4 91,27 91,73 50,96 9,73 9,27"/>'
  + '<path class="d-edge" d="M50 4 L50 30 M9 27 L30 62 M91 27 L70 62 M30 62 L70 62 M50 30 L30 62 M50 30 L70 62 M30 62 L9 73 M70 62 L91 73 M30 62 L50 96 M70 62 L50 96"/>'
  + '</g></svg>';

function resultView(state, actions, ui, rerender) {
  const m = state.match;
  const r = m.lastResult;
  const animate = ui.animateResult;
  ui.animateResult = false;

  const board = createBoard(m, scoreOf(m), clockText(r));
  const tl = createTimeline();
  tl.setPos(timelinePos(r.half, r.minute, r.extra));
  markersFor(tl, m.events);

  const verdict = r.critical === 'success' ? '대성공! (자연 20)' : r.critical === 'fail' ? '대실패 (자연 1)' : r.success ? '성공' : '실패';
  const num = el('span', { class: 'd-num' }, '?');
  const die = el('div', { class: 'd20', role: 'img', 'aria-label': `주사위 ${r.die}`, tabindex: 0 }, el('span', { class: 'd-shape', html: d20Svg }), num);
  const tapHint = el('small', { class: 'd-hint' }, '탭하면 건너뜁니다');
  const reveal = el('div', { class: 'reveal' },
    el('p', { class: 'calc' },
      '주사위 ', el('b', {}, String(r.die)), ` ${formatSigned(r.bonus)} = `, el('b', {}, String(r.total)),
      ` / 필요 ${r.need} 이상 (난이도 ${r.dc})`),
    el('p', { class: 'chips' }, r.mods.filter((x) => x.value !== 0).sort(byBonus).map(chip)),
    el('p', { class: `verdict ${r.success ? 'ok' : 'no'}` }, verdict),
    el('p', { class: 'story' }, r.text),
    r.benched ? el('p', { class: 'bench-note' }, '감독이 부진을 이유로 교체를 결정했습니다. 이후 경기는 벤치에서 지켜봅니다.') : null,
    el('p', { class: 'rate' }, `평점 ${formatRatingChange(r.ratingChange)}`, r.urgency ? ` (${r.urgency.label})` : ''),
    el('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (actions.continueMatch()) rerender(); } }, '계속'));

  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let finished = false;
  let timer = null;
  const stop = () => {
    finished = true;
    clearTimeout(timer);
    if (ui.stopPlayback === stop) ui.stopPlayback = null;
  };
  const land = () => {
    if (finished) return;
    stop();
    num.textContent = String(r.die);
    die.classList.remove('rolling');
    die.classList.add('landed', r.critical ? `crit-${r.critical}` : r.success ? 'is-ok' : 'is-no');
    reveal.classList.add('show');
    tapHint.hidden = true;
    try { if (animate && navigator.vibrate) navigator.vibrate(r.success ? 25 : [20, 40, 20]); } catch { /* 진동을 지원하지 않는 기기 */ }
  };

  if (animate && !reduce) {
    ui.stopPlayback = stop;
    die.classList.add('rolling');
    let shownNum = 0;
    let wait = 28;
    let elapsed = 0;
    const tick = () => {
      if (finished) return;
      let v;
      do { v = 1 + Math.floor(Math.random() * 20); } while (v === shownNum); // 화면 효과일 뿐, 실제 판정과 무관
      shownNum = v;
      num.textContent = String(v);
      elapsed += wait;
      if (elapsed >= 560) { land(); return; }
      wait = Math.round(wait * 1.12 + 3);
      timer = setTimeout(tick, wait);
    };
    tick();
    die.addEventListener('click', land);
    die.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); land(); } });
  } else {
    land();
  }

  return el('div', { class: 'match result-view' },
    board.node, tl.node,
    el('section', { class: 'result' },
      el('h2', {}, `${r.title}: ${r.optionLabel}`),
      el('div', { class: 'stage' }, die, tapHint),
      reveal),
    el('section', {}, el('h2', {}, '지금까지'), scrollLog(m.events)));
}

// ---------- 경기 종료 ----------

function finishedView(state, actions, rerender) {
  const m = state.match;
  const r = m.result;
  const last = lastEvent(m);
  const board = createBoard(m, scoreOf(m), '경기 종료');
  const tl = createTimeline();
  tl.setPos(timelinePos(last.half, last.minute, last.extra));
  markersFor(tl, m.events);
  return el('div', { class: 'match' },
    board.node, tl.node,
    el('section', { class: 'final' },
      el('h2', {}, `${outcomeLabel(r.outcome)}, ${m.opponent.name}전`),
      el('ul', { class: 'kvs' },
        kvRow('출전', `${r.role === 'bench' ? '교체 투입' : '선발'} · ${r.minutes}분${r.subbedOff ? ' (감독 교체)' : ''}`),
        kvRow('경기 평점', r.rating.toFixed(1)),
        kvRow('득점', `${r.goals}골`),
        kvRow('도움', `${r.assists}개`),
        kvRow('획득 경험치', `+${r.exp}`),
        r.levels && r.levels.length ? kvRow('레벨 업', `Lv ${r.levels[r.levels.length - 1]}${r.points ? ` · 자유 포인트 +${r.points}` : ''}`) : null),
      el('button', { type: 'button', class: 'btn primary wide', onclick: () => { if (actions.finishMatch()) rerender(); } }, '경기 마치기')),
    el('section', {}, el('h2', {}, '경기 기록'), scrollLog(m.events)));
}

export function createMatchScreen({ state, ui, actions, rerender }) {
  if (ui.stopPlayback) ui.stopPlayback();
  const m = state.match;
  if (!m) return createScheduleView({ state, actions, rerender });
  if (m.seen < m.events.length && ui.shownFor === m.number && ui.shown >= m.events.length) {
    // 재생을 마쳤는데 저장 표시만 남은 경우
    actions.markSeen();
  }
  if (m.seen < m.events.length) return watchView(state, actions, ui, rerender);
  if (m.pending) return situationView(state, actions, ui, rerender);
  if (m.lastResult) return resultView(state, actions, ui, rerender);
  return finishedView(state, actions, rerender);
}
