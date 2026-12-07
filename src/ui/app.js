// 화면 전환, 저장, 알림을 맡는 컨트롤러

import { createNewGame, withRng, serialize, deserialize } from '../engine/save.js';
import { createStorage } from '../engine/storage.js';
import { check } from '../engine/dice.js';
import { ABILITIES } from '../data/abilities.js';
import { el } from './dom.js';
import { createCreateScreen } from './createScreen.js';
import { createPlayerScreen } from './playerScreen.js';
import { downloadText, readFileAsText } from './files.js';

const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);

export function mountApp(root) {
  const storage = createStorage();
  const ui = { tab: 'abilities', abilityCat: 'physical', log: [] };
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
    screen.replaceChildren(mode === 'player' && state ? playerScreen() : createScreen());
    if (typeof globalThis.scrollTo === 'function') globalThis.scrollTo(0, 0);
  }

  function createScreen() {
    return createCreateScreen({
      replacing: !!state,
      onCancel: state ? () => { mode = 'player'; render(); } : null,
      onSubmit(input, seedText) {
        try {
          state = createNewGame({
            playerInput: input,
            masterSeed: seedText === '' ? undefined : /^\d+$/.test(seedText) ? Number(seedText) : seedText,
          });
        } catch (e) {
          return e.message;
        }
        mode = 'player';
        ui.tab = 'abilities';
        ui.abilityCat = 'physical';
        ui.log = [];
        autosave();
        render();
        toast('선수를 등록했습니다.');
        return null;
      },
    });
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
      ui.log = [];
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
    rollDice(abilityId, dc, advantage) {
      const r = withRng(state, 'match', (rng) =>
        check({ rng, ability: state.player.abilities[abilityId], dc, advantage }));
      autosave();
      const name = ABILITIES.find((a) => a.id === abilityId).name;
      return `${name}: 주사위 ${r.rolls.join(', ')}에서 ${r.natural}, 보정 ${sign(r.abilityMod)}, 합계 ${r.total} (난이도 ${r.dc}) ${r.success ? '성공' : '실패'}`;
    },
    storageInfo() { return { available: storage.available(), exists: storage.exists() }; },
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