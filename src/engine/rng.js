// 시드 기반 난수 생성기 (mulberry32)
// 게임 로직의 모든 난수는 이 모듈로만 만든다. (Math.random 사용 금지)

/** 문자열을 32비트 정수 해시로 바꾼다. (xmur3) */
function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 숫자 또는 문자열 시드를 32비트 양의 정수로 정규화한다. */
export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0;
  }
  if (typeof seed === 'string') {
    return hashString(seed);
  }
  throw new Error('시드는 숫자 또는 문자열이어야 합니다.');
}

/**
 * 새 게임용 시드를 만든다. (게임 시작 시 단 한 번만 사용)
 * 이 함수만 예외적으로 시스템 난수를 쓴다.
 */
export function generateSeed() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    return c.getRandomValues(new Uint32Array(1))[0];
  }
  return Date.now() >>> 0;
}

/**
 * 마스터 시드에서 영역별 시드를 파생한다.
 * 예: deriveSeed(master, 'match'), deriveSeed(master, 'growth')
 */
export function deriveSeed(masterSeed, label) {
  return hashString(`${normalizeSeed(masterSeed)}:${label}`);
}

/**
 * 난수 생성기를 만든다.
 * @param {number|string} seed 시드
 * @param {number} [state] 저장해 둔 진행 상태 (불러오기용)
 */
export function createRng(seed, state) {
  const seedNum = normalizeSeed(seed);
  let s = state === undefined ? seedNum : state >>> 0;

  const rng = {
    /** 0 이상 1 미만의 실수 */
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },

    /** min 이상 max 이하의 정수 (양 끝 포함) */
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
        throw new Error(`잘못된 정수 범위: ${min}~${max}`);
      }
      return Math.floor(rng.next() * (max - min + 1)) + min;
    },

    /** 배열에서 하나를 고른다. */
    pick(arr) {
      if (!Array.isArray(arr) || arr.length === 0) {
        throw new Error('비어 있지 않은 배열이 필요합니다.');
      }
      return arr[rng.int(0, arr.length - 1)];
    },

    /** 배열을 섞은 새 배열을 돌려준다. (원본 유지) */
    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = rng.int(0, i);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },

    /** 세이브 데이터에 넣을 현재 상태 */
    getState() {
      return { seed: seedNum, state: s };
    },
  };

  return rng;
}

/** 저장된 상태에서 난수 생성기를 복원한다. */
export function restoreRng(saved) {
  if (!saved || typeof saved.seed !== 'number' || typeof saved.state !== 'number') {
    throw new Error('잘못된 난수 상태 데이터입니다.');
  }
  return createRng(saved.seed, saved.state);
}