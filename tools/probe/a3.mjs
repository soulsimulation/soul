// a3.mjs <seconds>: each A3 search's wall time, and the CPU time the process spent in it
import { spawnSync } from 'node:child_process';
const until = Date.now() + Number(process.argv[2]) * 1000, rows = [];
let pass = 0, fail = 0;
while (Date.now() < until) {
  const r = spawnSync(process.execPath, ['--test', '--test-name-pattern=A3', 'src/memory/commands.test.mjs'], { encoding: 'utf8', env: { ...process.env, R19_REPORT: '1' } });
  if (r.status) fail++; else pass++;
  rows.push(/A3 in-process.*|error: '\w+: [\d.]+ ms/.exec(r.stdout)?.[0] ?? r.stdout.slice(-300));
}
console.log(`A3 file runs: ${pass} pass, ${fail} fail\n${rows.join('\n')}`);
