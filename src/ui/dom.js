// 아주 작은 DOM 도우미. 사용자 입력은 항상 텍스트 노드(append 문자열)로만 넣는다.

/**
 * el('button', { class: 'btn', onclick: fn }, '텍스트', 자식요소...)
 * - html 속성은 코드 안의 고정 문자열(SVG)에만 사용한다.
 * - 입력 요소는 type, min, max, step 을 value 보다 먼저 적는다. (적은 순서대로 적용됨)
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'style') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sk.startsWith('--')) node.style.setProperty(sk, sv);
        else node.style[sk] = sv;
      }
    } else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k.startsWith('aria-') || k.startsWith('data-') || k === 'role' || k === 'for') node.setAttribute(k, v);
    else node[k] = v;
  }
  for (const c of children.flat()) {
    if (c !== null && c !== undefined && c !== false) node.append(c);
  }
  return node;
}

/** 이름 — 점선 — 값 한 줄 (프로필, 경기 전 기록 등에서 공용) */
export function kvRow(label, value) {
  return el('li', { class: 'kv' },
    el('span', { class: 'k' }, label),
    el('span', { class: 'dots', 'aria-hidden': 'true' }),
    el('span', { class: 'v' }, value));
}
