// repeat.mjs <minutes> <test file> [name pattern]: the file again and again (at most 20 times); each failure's own words
import { spawnSync } from 'node:child_process';
const [minutes, file, pattern] = process.argv.slice(2), until = Date.now() + Number(minutes) * 60000; let pass = 0, fail = 0;
while (Date.now() < until && pass + fail < 20) {
  const t0 = Date.now(), r = spawnSync(process.execPath, ['tools/test.mjs', ...(pattern ? [] : []), file], { encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, ...(pattern ? { NODE_OPTIONS: `--test-name-pattern=${pattern}` } : {}) } });
  if (r.status) fail++; else pass++;
  console.log(`run ${pass + fail}: exit ${r.status} in ${Date.now() - t0} ms`);
  for (const l of r.stdout.split('\n')) if (/PROBE ask/.test(l)) console.log(l);
  if (r.status) console.log(r.stdout.slice(-14000), r.stderr.slice(-1500));
}
console.log(`${file}: ${pass} pass, ${fail} fail`);
