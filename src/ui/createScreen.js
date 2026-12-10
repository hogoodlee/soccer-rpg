// 선수 등록 화면

import { el } from './dom.js';
import { POSITION_IDS, POSITIONS } from '../data/positions.js';
import { BODY_RULES, INPUT_RULES } from '../data/rules.js';
import { bodyTypeHint, heightHint, positionAbilityNames, FOOT_LABEL } from './format.js';

const PITCH_X = { GK: 9, DF: 25, MF: 45, FW: 67 };

/** 포지션의 대략적 위치를 표시한 미니 구장 (코드 안의 고정 문자열만 사용) */
export function pitchSvg(positionId) {
  const x = PITCH_X[positionId] ?? 45;
  return `<svg viewBox="0 0 90 60" aria-hidden="true" focusable="false">` +
    `<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">` +
    `<rect x="2" y="2" width="86" height="56"/><path d="M45 2v56"/><circle cx="45" cy="30" r="8"/>` +
    `<rect x="2" y="17" width="13" height="26"/><rect x="75" y="17" width="13" height="26"/></g>` +
    `<ellipse cx="${x}" cy="30" rx="12" ry="19" fill="currentColor" opacity=".2"/>` +
    `<circle cx="${x}" cy="30" r="4.2" fill="currentColor"/></svg>`;
}

function choice(name, value, checked, face) {
  const input = el('input', { class: 'sr', type: 'radio', name, value, checked });
  return { input, node: el('label', { class: 'choice' }, input, face) };
}

const selected = (list) => list.find((c) => c.input.checked).input.value;

/**
 * @param {{ replacing:boolean, onSubmit:(input:object, seedText:string)=>string|null, onCancel:(()=>void)|null }} opts
 */
export function createCreateScreen({ replacing, onSubmit, onCancel }) {
  const name = el('input', { class: 'line', type: 'text', maxLength: INPUT_RULES.nameMaxLength, value: '', placeholder: '선수 이름', autocomplete: 'off' });

  const positions = POSITION_IDS.map((id, i) =>
    choice('position', id, i === 0, el('span', { class: 'face pos' },
      el('span', { class: 'pitch', html: pitchSvg(id) }),
      el('b', {}, POSITIONS[id].name),
      el('small', {}, positionAbilityNames(id)))));

  const bodyKeys = Object.keys(BODY_RULES.bodyTypes);
  const bodyHint = el('p', { class: 'hint' }, bodyTypeHint('balanced'));
  const bodies = bodyKeys.map((id) => {
    const c = choice('body', id, id === 'balanced', el('span', { class: 'face' }, BODY_RULES.bodyTypes[id].label));
    c.input.addEventListener('change', () => { bodyHint.textContent = bodyTypeHint(id); });
    return c;
  });

  const heightOut = el('b', {}, '175');
  const heightHintEl = el('p', { class: 'hint' }, heightHint(175));
  const height = el('input', { type: 'range', min: INPUT_RULES.heightCm.min, max: INPUT_RULES.heightCm.max, step: 1, value: 175 });
  height.addEventListener('input', () => {
    heightOut.textContent = height.value;
    heightHintEl.textContent = heightHint(Number(height.value));
  });

  const weightOut = el('b', {}, '68');
  const weight = el('input', { type: 'range', min: INPUT_RULES.weightKg.min, max: INPUT_RULES.weightKg.max, step: 1, value: 68 });
  weight.addEventListener('input', () => { weightOut.textContent = weight.value; });

  const feet = INPUT_RULES.feet.map((id) =>
    choice('foot', id, id === 'right', el('span', { class: 'face' }, FOOT_LABEL[id])));

  const seed = el('input', { class: 'line', type: 'text', placeholder: '비워두면 무작위', autocomplete: 'off' });
  const error = el('p', { class: 'error', role: 'alert' });

  const form = el('form', {
    noValidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      if (name.value.trim() === '') {
        error.textContent = '이름을 입력하세요.';
        name.focus();
        return;
      }
      const message = onSubmit({
        name: name.value,
        position: selected(positions),
        bodyType: selected(bodies),
        heightCm: Number(height.value),
        weightKg: Number(weight.value),
        preferredFoot: selected(feet),
      }, seed.value.trim());
      error.textContent = message || '';
    },
  },
    el('label', { class: 'field' }, el('span', { class: 'fname' }, '이름'), name),
    el('fieldset', { class: 'field' }, el('legend', {}, '포지션'),
      el('div', { class: 'positions' }, positions.map((c) => c.node))),
    el('fieldset', { class: 'field' }, el('legend', {}, '체형'),
      el('div', { class: 'seg' }, bodies.map((c) => c.node)), bodyHint),
    el('label', { class: 'field' },
      el('span', { class: 'fhead' }, el('span', { class: 'fname' }, '키'), heightOut, el('i', {}, 'cm')),
      height, heightHintEl),
    el('label', { class: 'field' },
      el('span', { class: 'fhead' }, el('span', { class: 'fname' }, '몸무게'), weightOut, el('i', {}, 'kg')),
      weight),
    el('fieldset', { class: 'field' }, el('legend', {}, '주발'),
      el('div', { class: 'seg' }, feet.map((c) => c.node))),
    el('details', { class: 'adv' },
      el('summary', {}, '시드 지정 (선택)'),
      seed,
      el('p', { class: 'hint' }, '같은 시드와 같은 입력으로 등록하면 항상 같은 선수가 만들어집니다.')),
    error,
    el('div', { class: 'actions' },
      el('button', { type: 'submit', class: 'btn primary' }, '선수 등록'),
      onCancel ? el('button', { type: 'button', class: 'btn', onclick: onCancel }, '돌아가기') : null),
    replacing ? el('p', { class: 'hint' }, '등록하면 현재 선수와 자동 저장이 새 선수로 바뀝니다. 현재 선수를 남기려면 먼저 내보내기를 하세요.') : null);

  return el('main', { class: 'create' },
    el('header', { class: 'masthead' },
      el('h1', {}, '신인 등록'),
      el('p', {}, '유소년 선수 한 명을 만듭니다. 포지션과 체격이 시작 능력치의 방향을 정합니다.')),
    form);
}
