#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): the collection `heap.mjs` asks for, 200 times beside a socket's traffic: that
// it never hangs, how long it holds the loop, and that a process ends at once after one, however it ends.
//   node collect-check.mjs <heap.mjs>
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const heap = pathToFileURL(process.argv[2]).href;
const one = (name, code) => new Promise((ok) => {
  const t0 = Date.now(), p = spawn(process.execPath, ['--input-type=module', '-e', `import { collector } from ${JSON.stringify(heap)}; const run = await collector();\n${code}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', hung = false; const t = setTimeout(() => { hung = true; p.kill('SIGKILL'); }, 90_000);
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('exit', (c, s) => { clearTimeout(t); console.log(JSON.stringify({ node: process.version, os: process.platform, name, hung, code: c, signal: s, ms: Date.now() - t0, out: out.trim().slice(-600) })); ok(!hung); });
});
const mess = 'const keep = Array.from({ length: 300000 }, (_, i) => ({ id: "x" + i, at: [i, i] })); const make = () => Array.from({ length: 5000 }, (_, i) => ({ id: "y" + i, at: [i] }));';
const all = [
  await one('200 times beside traffic', `${mess} import { createServer, connect } from 'node:net'; import { tmpdir } from 'node:os';
    const at = process.platform === 'win32' ? '\\\\\\\\.\\\\pipe\\\\collect-' + process.pid : tmpdir() + '/collect-' + process.pid + '.sock';
    const server = createServer((c) => c.on('data', (d) => { make(); c.write(d); })).listen(at); await new Promise((ok) => server.on('listening', ok));
    const c = connect(at); let got = 0, over = false; c.on('data', () => { got++; if (!over) c.write('x'); }); c.write('x');
    const took = []; for (let k = 0; k < 200; k++) { make(); const t = performance.now(); await run(); took.push(performance.now() - t); await new Promise((ok) => setTimeout(ok, 5)); }
    over = true; took.sort((a, b) => a - b); console.log(JSON.stringify({ midMs: Math.round(took[100]), worstMs: Math.round(took.at(-1)), answers: got, kept: keep.length })); process.exit(0);`),
  await one('ends right after asking', `${mess} run(); process.exit(0);`),
  await one('ends as it is answered', `${mess} await run(); process.exit(0);`),
  await one('ends by itself', `${mess} await run();`),
  await one('two asked at once', `${mess} await Promise.all([run(), run()]); console.log('both'); process.exit(0);`),
];
process.exitCode = all.every(Boolean) ? 0 : 1;
