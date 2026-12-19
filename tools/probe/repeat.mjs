// repeat.mjs <minutes> <name pattern or -> <files, or folders ending in />...: again and again, at most 20 times; failures in their own words
import { spawnSync } from 'node:child_process';
const [minutes, pattern, ...named] = process.argv.slice(2), until = Date.now() + Number(minutes) * 60000;
const run = (args, env = {}) => spawnSync(process.execPath, ['tools/test.mjs', ...args], { encoding: 'utf8', maxBuffer: 256 << 20, env: { ...process.env, ...env } });
const all = run(['--no-world', '--list']).stdout.split(/\r?\n/).filter((l) => l.startsWith('run ')).map((l) => l.slice(6).trim());
const files = named.flatMap((n) => (n.endsWith('/') ? all.filter((f) => f.startsWith(n)) : [n]));
console.log(`${files.length} files`);
let pass = 0, fail = 0; const failed = {};
while (Date.now() < until && pass + fail < 20) {
  const t0 = Date.now(), r = run(named[0] === 'all' ? ['--no-world'] : files, { R19_REPORT: '1', ...(pattern === '-' ? {} : { NODE_OPTIONS: `--test-name-pattern=${pattern}` }) });
  if (r.status) fail++; else pass++;
  console.log(`run ${pass + fail}: exit ${r.status} in ${Date.now() - t0} ms`);
  let show = 0, block = false;
  for (const l of r.stdout.split(/\r?\n/)) {
    const bad = /^\s*(not ok \d+ - |✖ )(.*)/.exec(l);
    if (bad) { failed[bad[2]] = (failed[bad[2]] ?? 0) + 1; show = 24; }
    if (/PROBE SILENT/.test(l)) block = true;
    if (show-- > 0 || block || /PROBE (ask|start)|A3 in-process/.test(l)) console.log(l.slice(0, 3000));
    if (/PROBE END/.test(l)) block = false;
  }
  if (r.status && !r.stdout.includes('not ok')) console.log(r.stderr.slice(-1500));
}
console.log(`TOTAL ${named.join(' ')} ${pattern}: ${pass} pass, ${fail} fail ${JSON.stringify(failed)}`);
