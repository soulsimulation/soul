// trial only: the test ten times, as its job runs it, quiet and under load; then the measuring script. node run.mjs
import { spawnSync, spawn } from 'node:child_process';
const node = (...a) => spawnSync(process.execPath, a, { encoding: 'utf8' });
for (const load of [false, true]) {
  if (load) { spawn(process.execPath, ['trial/load.mjs', '480'], { stdio: 'ignore', detached: true }).unref(); }
  const tests = process.env.TESTS.split(' ');
  for (const f of tests) { let ok = 0; const bad = []; for (let i = 0; i < 10; i++) { const r = node('tools/test.mjs', f), t = r.stdout + r.stderr; if (r.status === 0) ok++; else bad.push([...t.matchAll(/not ok \d+ - (.*)[\s\S]*?error: (.*(?:\r?\n.*){4})/g)].map((m) => `${m[1].trim().slice(0, 70)}: ${m[2].replace(/\s+/g, ' ').slice(0, 120)}`).slice(0, 3)); } console.log(`TEN load=${load} ${f}: ${ok} of 10 pass ${JSON.stringify(bad)}`); }
  for (const [n, e, g] of [[8, 12, 0], [8, 12, 0], [8, 12, 0], [8, 1, 0], [8, 1, 0], [8, 1, 0], [3, 40, 0]]) for (const m of process.env.MODS.split(' ')) { const r = node('trial/probe.mjs', `src/home/${m}.mjs`, n, e, g); console.log(`PROBE load=${load} ${r.stdout.trim() || r.stderr.slice(0, 400)}`); }
}
