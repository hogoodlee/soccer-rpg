// 범위 제약이 있는 값들을 목표 합계에 정확히 맞춰 배분한다.

/**
 * 각 슬롯을 min에서 시작해, 남은 점수를 가중치 확률로 한 점씩 나눠 준다.
 * 결과의 합은 항상 target과 정확히 같다.
 *
 * @param {{key:string, min:number, max:number, weight?:number}[]} slots
 * @param {number} target 목표 합계
 * @param {{next:()=>number}} rng 난수 생성기
 * @returns {Object<string, number>} key → 값
 */
export function allocateToTarget(slots, target, rng) {
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new Error('배분할 슬롯이 없습니다.');
  }
  let minSum = 0;
  let maxSum = 0;
  for (const s of slots) {
    if (!Number.isInteger(s.min) || !Number.isInteger(s.max) || s.min > s.max) {
      throw new Error(`잘못된 슬롯 범위: ${s.key}`);
    }
    const w = s.weight ?? 1;
    if (!(w > 0)) throw new Error(`가중치는 0보다 커야 합니다: ${s.key}`);
    minSum += s.min;
    maxSum += s.max;
  }
  if (target < minSum || target > maxSum) {
    throw new Error(`목표 합계 ${target}을(를) 만들 수 없습니다. (가능 범위 ${minSum}~${maxSum})`);
  }

  const values = slots.map((s) => s.min);
  const weights = slots.map((s) => s.weight ?? 1);
  let remaining = target - minSum;

  while (remaining > 0) {
    let total = 0;
    for (let i = 0; i < slots.length; i++) {
      if (values[i] < slots[i].max) total += weights[i];
    }
    let r = rng.next() * total;
    let pick = -1;
    for (let i = 0; i < slots.length; i++) {
      if (values[i] >= slots[i].max) continue;
      pick = i; // 부동소수점 오차 대비: 마지막 후보를 기본값으로
      r -= weights[i];
      if (r < 0) break;
    }
    values[pick]++;
    remaining--;
  }

  const result = {};
  slots.forEach((s, i) => {
    result[s.key] = values[i];
  });
  return result;
}
