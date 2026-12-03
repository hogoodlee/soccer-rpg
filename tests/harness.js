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