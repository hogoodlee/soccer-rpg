const registry = [];

export function test(name, fn) {
  registry.push({ name, fn });
}

export function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg);
}

export function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(msg ?? `expected ${expected}, got ${actual}`);
  }
}

export function assertDeepEqual(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new Error(msg ?? `expected ${e}, got ${a}`);
  }
}

export function assertClose(actual, expected, tolerance, msg) {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(msg ?? `expected ${expected} ±${tolerance}, got ${actual}`);
  }
}

export function assertThrows(fn, msg = '예외가 발생해야 합니다.') {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  if (!threw) throw new Error(msg);
}

export async function runAll() {
  const lines = [];
  let pass = 0;
  let fail = 0;
  for (const { name, fn } of registry) {
    try {
      await fn();
      pass++;
      lines.push({ ok: true, name });
    } catch (e) {
      fail++;
      lines.push({ ok: false, name, error: e.message });
    }
  }
  return { pass, fail, lines };
}
