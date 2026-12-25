// The save test over and over, four side by side; a red one prints its error, with the end of the process's log.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'src/daemon/save.test.mjs', was = readFileSync(file, 'utf8'), a = '    assert.equal(ended(), null);\n';
if (was.split(a).length !== 3) throw new Error('the two lines are not there');
writeFileSync(file, was.replaceAll(a, "    assert.equal(ended(), null, `the daemon ended (${ended()}): ${readFileSync(rt.log, 'utf8').slice(-3000)}`);\n"));
const most = Number(process.env.TIMES ?? 64), until = Date.now() + 15 * 60_000;
let begun = 0, green = 0, red = 0;
const one = () => new Promise((ok) => {
  const p = spawn(process.execPath, ['tools/test.mjs', file], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
  p.on('close', (code) => ok({ code, out }));
});
await Promise.all([0, 1, 2, 3].map(async () => {
  while (begun < most && Date.now() < until) {
    const n = ++begun, t = Date.now(), { code, out } = await one();
    if (code === 0) green++; else { red++; console.log(`SAVE RED ${n}\n${out.slice(0, 12_000)}\nSAVE RED END ${n}`); }
    console.log(`SAVE ${n}: ${code === 0 ? 'green' : 'red'} in ${Math.round((Date.now() - t) / 1000)} s; ${green} green, ${red} red`);
  }
}));
console.log(`SAVE ALL: ${green} green, ${red} red`);
