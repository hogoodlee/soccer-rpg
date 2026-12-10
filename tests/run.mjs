import './all.js';
import { runAll } from './harness.js';

const { pass, fail, lines } = await runAll();
for (const l of lines) {
  console.log(`${l.ok ? '✔' : '✘'} ${l.name}${l.error ? ' — ' + l.error : ''}`);
}
console.log(`\n통과 ${pass} / 실패 ${fail}`);
process.exit(fail > 0 ? 1 : 0);
