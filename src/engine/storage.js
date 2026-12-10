// 브라우저 저장소(localStorage) 래퍼. backend를 바꿔 끼울 수 있어 테스트가 쉽다.
// 저장할 때마다 직전 저장본을 백업으로 남겨, 현재 저장본이 손상되면 백업에서 복구한다.

import { serialize, deserialize } from './save.js';

const PREFIX = 'soccerRpg:save:';

function defaultBackend() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // 접근 자체가 막힌 환경
  }
}

export function createStorage(backend = defaultBackend()) {
  const mainKey = (slot) => `${PREFIX}${slot}`;
  const backupKey = (slot) => `${PREFIX}${slot}:backup`;

  return {
    /** 저장소를 실제로 쓸 수 있는지 확인한다. */
    available() {
      if (!backend) return false;
      try {
        backend.setItem(`${PREFIX}__probe`, '1');
        backend.removeItem(`${PREFIX}__probe`);
        return true;
      } catch {
        return false;
      }
    },

    /** 저장한다. 실패해도 예외를 던지지 않고 { ok:false, error }를 돌려준다. */
    save(state, slot = 'auto', now = new Date().toISOString()) {
      if (!backend) return { ok: false, error: '브라우저 저장소를 사용할 수 없습니다.' };
      try {
        state.meta.updatedAt = now;
        const json = serialize(state);
        const prev = backend.getItem(mainKey(slot));
        if (prev !== null) backend.setItem(backupKey(slot), prev);
        backend.setItem(mainKey(slot), json);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    /** 불러온다. 현재 저장본이 손상되었으면 백업을 시도한다. */
    load(slot = 'auto') {
      if (!backend) return { state: null };
      let error = null;
      for (const [key, source] of [[mainKey(slot), 'main'], [backupKey(slot), 'backup']]) {
        const raw = backend.getItem(key);
        if (raw === null) continue;
        try {
          return { state: deserialize(raw), source };
        } catch (e) {
          error = e.message;
        }
      }
      return error ? { state: null, error } : { state: null };
    },

    exists(slot = 'auto') {
      return !!backend && (backend.getItem(mainKey(slot)) !== null || backend.getItem(backupKey(slot)) !== null);
    },

    clear(slot = 'auto') {
      if (!backend) return;
      backend.removeItem(mainKey(slot));
      backend.removeItem(backupKey(slot));
    },
  };
}
