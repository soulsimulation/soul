// Trial only: the first test of served/forward.test.mjs, two side by side, ROUNDS times.
import { spawn } from 'node:child_process';
const rounds = Number(process.argv[2]), side = Number(process.argv[3]);
let red = 0, all = 0;
const one = (n) => new Promise((ok) => {
  const p = spawn(process.execPath, ['tools/test.mjs', 'served/forward.test.mjs'], { env: process.env });
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => { all++; if (code) red++;
    console.log(`RUN ${n} exit ${code}`);
    for (const l of out.split('\n')) if (/LOCKS|LOG|doctor says nothing new|^not ok|^\s*error:/.test(l)) console.log(`${n} ${l.slice(0, 700)}`);
    if (code && !/LOCKS DIFFER/.test(out)) console.log(out.slice(-6000));
    ok(); });
});
for (let r = 0; r < rounds; r++) await Promise.all(Array.from({ length: side }, (_, k) => one(`${r}.${k}`)));
console.log(`TOTAL ${red} red of ${all}`);
