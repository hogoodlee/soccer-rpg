// 화면 전환, 저장, 알림을 맡는 컨트롤러

import { createNewGame, serialize, deserialize } from '../engine/save.js';
import { createStorage } from '../engine/storage.js';
import { chooseOption, continueMatch, markSeen } from '../engine/match.js';
import { playMonth, finishManualMatch, autoSeason, setTraining, startNextSeason, retire, respondOffer, ackSummary } from '../engine/career.js';
import { spendFreePoint } from '../engine/level.js';
import { el } from './dom.js';
import { createCreateScreen } from './createScreen.js';
import { createPlayerScreen } from './playerScreen.js';
import { downloadText, readFileAsText } from './files.js';

export function mountApp(root) {
  const storage = createStorage();
  // ui: 화면에만 있는 임시 상태 (저장하지 않는다). shown/shownFor는 경기 재생 위치, stopPlayback은 재생 중단 함수
  const ui = { tab: 'abilities', animateResult: false, speed: 1, shown: 0, shownFor: null, stopPlayback: null };
  let state = null;
  let mode = 'create';

  const screen = el('div', { class: 'screen' });
  const toastEl = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  root.replaceChildren(screen, toastEl);

  let toastTimer = null;
  function toast(message, kind = 'ok') {
    toastEl.textContent = message;
    toastEl.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.className = 'toast'; }, kind === 'warn' ? 6000 : 2600);
  }

  function autosave() {
    if (!state) return;
    const r = storage.save(state);
    if (!r.ok) toast(`자동 저장에 실패했습니다. ${r.error} 내보내기로 직접 보관하세요.`, 'warn');
  }

  function render() {
    if (ui.stopPlayback) ui.stopPlayback();
    screen.replaceChildren(mode === 'player' && state ? playerScreen() : createScreen());
    if (typeof globalThis.scrollTo === 'function') globalThis.scrollTo(0, 0);
  }

  function createScreen() {
    return createCreateScreen({
      replacing: !!state,
      onCancel: state ? () => { mode = 'player'; render(); } : null,
      onSubmit(input) {
        try {
          state = createNewGame({ playerInput: input });
        } catch (e) {
          return e.message;
        }
        mode = 'player';
        ui.tab = 'abilities';
        ui.animateResult = false;
        ui.shownFor = null;
        autosave();
        render();
        toast('선수를 등록했습니다.');
        return null;
      },
    });
  }

  /** 경기 동작 공통 처리: 실행 → 자동 저장. 실패하면 알림을 띄우고 false를 돌려준다. */
  function matchAction(fn) {
    try {
      fn(state);
    } catch (e) {
      toast(e.message, 'warn');
      return false;
    }
    autosave();
    return true;
  }

  const actions = {
    openNewGame() { mode = 'create'; render(); },
    exportSave() {
      downloadText(`soccer-rpg-save-${new Date().toISOString().slice(0, 10)}.json`, serialize(state));
      toast('저장 파일을 내보냈습니다.');
    },
    async importFile(file) {
      try {
        state = deserialize(await readFileAsText(file));
      } catch (e) {
        toast(`불러오지 못했습니다. ${e.message}`, 'warn');
        return;
      }
      mode = 'player';
      ui.animateResult = false;
      ui.shownFor = null;
      autosave();
      render();
      toast('파일을 불러왔습니다.');
    },
    clearAutosave() {
      if (!confirm('브라우저의 자동 저장을 삭제합니다. 지금 화면의 선수는 유지됩니다.')) return;
      storage.clear();
      toast('자동 저장을 삭제했습니다.');
      render();
    },
    storageInfo() { return { available: storage.available(), exists: storage.exists() }; },
    chooseOption: (id) => matchAction((s) => chooseOption(s, id)),
    continueMatch: () => matchAction((s) => continueMatch(s)),
    markSeen: () => matchAction((s) => markSeen(s)),
    finishMatch: () => matchAction((s) => finishManualMatch(s)),
    playMonth: (manual) => matchAction((s) => playMonth(s, { manual })),
    autoSeason: () => matchAction((s) => autoSeason(s)),
    setTraining: (opts) => matchAction((s) => setTraining(s, opts)),
    nextSeason: () => matchAction((s) => startNextSeason(s)),
    retire: () => matchAction((s) => retire(s, '선택')),
    respondOffer: (i) => matchAction((s) => respondOffer(s, i)),
    ackSummary: () => matchAction((s) => ackSummary(s)),
    spendPoint: (id) => matchAction((s) => spendFreePoint(s.player, id)),
  };

  function playerScreen() {
    return createPlayerScreen({ state, ui, actions });
  }

  // 시작: 자동 저장이 있으면 이어서 시작한다.
  if (!storage.available()) {
    toast('이 브라우저에서는 자동 저장을 쓸 수 없습니다. 내보내기로 직접 보관하세요.', 'warn');
  } else {
    const r = storage.load();
    if (r.state) {
      state = r.state;
      mode = 'player';
      if (r.source === 'backup') toast('저장본이 손상되어 직전 백업에서 불러왔습니다.', 'warn');
      else toast('이어서 시작합니다.');
    } else if (r.error) {
      toast(`저장 데이터를 읽지 못했습니다. ${r.error}`, 'warn');
    }
  }
  render();
}
