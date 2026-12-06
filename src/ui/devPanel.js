// 개발용 임시 화면 — 저장/불러오기와 시드 재현성을 눈으로 확인하는 용도.
// 4단계에서 실제 화면으로 교체된다. 사용자 입력은 항상 textContent로만 출력한다.

import { createNewGame, withRng, serialize, deserialize } from '../engine/save.js';
import { createStorage } from '../engine/storage.js';
import { check, abilityLevelName } from '../engine/dice.js';
import { ABILITIES, CATEGORIES } from '../data/abilities.js';
import { POSITIONS, POSITION_IDS } from '../data/positions.js';
import { BODY_RULES } from '../data/rules.js';
import { downloadText, readFileAsText } from './files.js';

const CSS = `
body { font-family: system-ui, sans-serif; margin: 0; background: #f4f5f7; color: #1b1f24; }
#app { max-width: 640px; margin: 0 auto; padding: 12px; }
h1 { font-size: 20px; margin: 8px 0 0; }
h2 { font-size: 16px; margin: 0 0 8px; }
.dim { color: #6a737d; font-size: 13px; margin: 2px 0 8px; }
.card { background: #fff; border-radius: 10px; padding: 12px; margin: 10px 0; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.status { padding: 8px 10px; border-radius: 8px; background: #e6f4ea; font-size: 14px; }
.status.bad { background: #fde7e9; }
label { display: block; font-size: 13px; margin: 8px 0 2px; color: #444; }
input, select { width: 100%; box-sizing: border-box; font-size: 16px; min-height: 44px; padding: 6px 8px; }
input[type=checkbox] { width: auto; min-height: 0; margin-right: 6px; }
button { font-size: 16px; min-height: 44px; padding: 0 14px; margin: 8px 8px 0 0; border: 0; border-radius: 8px; background: #1f6feb; color: #fff; }
button.sub { background: #57606a; }
button.danger { background: #cf222e; }
summary { padding: 10px 0; font-weight: 600; }
.row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid #eee; font-size: 14px; }
.result { font-family: ui-monospace, monospace; font-size: 13px; padding: 4px 0; }
`;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node[k] = v;
  }
  for (const c of children.flat()) node.append(c);
  return node;
}

const field = (label, input) => [el('label', {}, label), input];
const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);

export function mountDevPanel(root) {
  const style = el('style');
  style.textContent = CSS;
  document.head.append(style);

  const storage = createStorage();
  let state = null;
  let log = [];

  const status = el('p', { class: 'status' });
  const view = el('div');
  root.replaceChildren(
    el('h1', {}, '축구 선수 커리어 RPG'),
    el('p', { class: 'dim' }, '개발용 임시 화면 (3단계: 저장/불러오기 확인)'),
    status,
    view,
  );

  function setStatus(msg, bad = false) {
    status.textContent = msg;
    status.className = bad ? 'status bad' : 'status';
  }

  function autosave() {
    if (!state) return;
    const r = storage.save(state);
    if (r.ok) setStatus(`자동 저장됨 · ${state.meta.updatedAt}`);
    else setStatus(`자동 저장 실패: ${r.error} — 내보내기로 백업하세요.`, true);
  }

  function renderNewGame() {
    const name = el('input', { type: 'text', value: '신인 선수', maxLength: 20 });
    const position = el('select', {}, POSITION_IDS.map((id) => el('option', { value: id, textContent: POSITIONS[id].name })));
    const body = el('select', {}, Object.entries(BODY_RULES.bodyTypes).map(([id, b]) => el('option', { value: id, textContent: b.label })));
    const height = el('input', { type: 'number', value: '175' });
    const weight = el('input', { type: 'number', value: '68' });
    const seed = el('input', { type: 'text', placeholder: '비워두면 무작위 (같은 시드 = 같은 선수)' });

    const start = el('button', {
      onclick: () => {
        try {
          const text = seed.value.trim();
          state = createNewGame({
            playerInput: {
              name: name.value,
              position: position.value,
              bodyType: body.value,
              heightCm: Number(height.value),
              weightKg: Number(weight.value),
            },
            masterSeed: text === '' ? undefined : /^\d+$/.test(text) ? Number(text) : text,
          });
          log = [];
          autosave();
          render();
        } catch (e) {
          setStatus(e.message, true);
        }
      },
    }, state ? '새 게임 시작 (현재 게임 덮어쓰기)' : '새 게임 시작');

    return el('div', { class: 'card' }, el('h2', {}, '새 게임'),
      field('이름', name), field('포지션', position), field('체형', body),
      field('키(cm)', height), field('몸무게(kg)', weight), field('시드(선택)', seed), start);
  }

  function renderPlayer() {
    const p = state.player;
    const groups = Object.entries(CATEGORIES).map(([cat, label]) =>
      el('details', { open: cat === 'physical' },
        el('summary', {}, label),
        ABILITIES.filter((a) => a.category === cat).map((a) =>
          el('div', { class: 'row' }, el('span', {}, a.name), el('span', {}, `${p.abilities[a.id]} · ${abilityLevelName(p.abilities[a.id])}`)))));
    return el('div', { class: 'card' },
      el('h2', {}, p.name),
      el('p', { class: 'dim' }, `${POSITIONS[p.position].name} · ${p.heightCm}cm / ${p.weightKg}kg · ${p.age}세 · Lv.${p.level} · 시드 ${state.masterSeed}`),
      groups);
  }

  function renderDice() {
    const ability = el('select', {}, ABILITIES.map((a) => el('option', { value: a.id, textContent: a.name })));
    ability.value = 'shooting';
    const dc = el('input', { type: 'number', value: '12' });
    const adv = el('input', { type: 'checkbox' });
    const out = el('div', {}, log.map((l) => el('div', { class: 'result' }, l)));
    const rngInfo = el('p', { class: 'dim' }, `match 난수 상태: ${state.rng.match.state}`);

    const roll = el('button', {
      onclick: () => {
        const abilityId = ability.value;
        const r = withRng(state, 'match', (rng) =>
          check({ rng, ability: state.player.abilities[abilityId], dc: Number(dc.value), advantage: adv.checked }));
        const name = ABILITIES.find((a) => a.id === abilityId).name;
        log = [`${name}: D20 [${r.rolls.join(', ')}] → ${r.natural} ${sign(r.abilityMod)} = ${r.total} (DC ${r.dc}) → ${r.success ? '성공' : '실패'}`, ...log].slice(0, 6);
        autosave();
        render();
      },
    }, '굴리기');

    return el('div', { class: 'card' }, el('h2', {}, '판정 테스트'),
      el('p', { class: 'dim' }, '확인법: 내보내기 → 굴리기 → 그 파일 불러오기 → 굴리기. 결과가 같으면 정상입니다.'),
      field('능력치', ability), field('난이도(DC)', dc),
      el('label', {}, adv, '이점 굴림'), roll, rngInfo, out);
  }

  function renderFiles() {
    const file = el('input', { type: 'file', accept: '.json,application/json' });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      try {
        state = deserialize(await readFileAsText(f));
        log = [];
        autosave();
        render();
        setStatus('파일에서 불러왔습니다.');
      } catch (e) {
        setStatus(`불러오기 실패: ${e.message}`, true);
      }
      file.value = '';
    });

    return el('div', { class: 'card' }, el('h2', {}, '저장 파일'),
      el('button', {
        onclick: () => downloadText(`soccer-rpg-save-${new Date().toISOString().slice(0, 10)}.json`, serialize(state)),
      }, '내보내기 (JSON)'),
      el('button', {
        class: 'danger',
        onclick: () => {
          if (confirm('브라우저의 자동 저장을 삭제합니다. 진행 중인 화면은 유지됩니다.')) {
            storage.clear();
            setStatus('자동 저장을 삭제했습니다.');
          }
        },
      }, '자동 저장 삭제'),
      el('label', {}, '파일 불러오기'), file);
  }

  function render() {
    view.replaceChildren(...(state ? [renderPlayer(), renderDice(), renderFiles()] : []), renderNewGame());
  }

  // 시작: 자동 저장 불러오기
  if (!storage.available()) {
    setStatus('브라우저 저장소를 쓸 수 없어 자동 저장이 꺼져 있습니다. 내보내기로 백업하세요.', true);
  } else {
    const r = storage.load();
    if (r.state) {
      state = r.state;
      setStatus(r.source === 'backup' ? '자동 저장이 손상되어 직전 백업에서 복구했습니다.' : '이어하기: 자동 저장을 불러왔습니다.');
    } else if (r.error) {
      setStatus(`저장 데이터를 읽지 못했습니다: ${r.error}`, true);
    } else {
      setStatus('저장된 게임이 없습니다. 새 게임을 시작하세요.');
    }
  }
  render();
}