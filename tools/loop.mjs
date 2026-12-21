// Trial only: `doctor --fix` and `status`, again and again, five at once: each that ends without its answer is printed whole.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { TEST_HOME } from '../test/home.mjs';
const CLI = join(import.meta.dirname, '../src/cli/souls.mjs'), A = `s_${'ab'.repeat(16)}-1`, B = `s_${'ab'.repeat(16)}-2`;
const json = (f, v) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v), { mode: 0o600 }); };
const run = (home, args) => new Promise((ok) => {
  const t = Date.now(), c = spawn(process.execPath, [CLI, ...args], { cwd: dirname(home), env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home } });
  let out = '', err = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
  c.on('close', (code, signal) => ok({ args, code, signal, ms: Date.now() - t, out, err }));
});
let n = 0, bad = 0; const until = Date.now() + 9 * 60_000, times = [];
async function lane() {
  while (Date.now() < until) {
    const dir = mkdtempSync(join(tmpdir(), 'loop-')), home = join(dir, '.souls'), lock = join(home, 'souls', A, 'runtime', 'daemon.lock');
    json(join(home, 'config.json'), { worlds: {}, souls: { [A]: { name: 'Mira', world: 'eden' }, [B]: { name: 'Say', world: 'eden' } } });
    json(join(home, 'credentials.json'), { souls: { [A]: { eden: { token: `soul-${A.slice(2)}.${'cd'.repeat(32)}` } }, [B]: { eden: { token: `soul-${B.slice(2)}.${'cd'.repeat(32)}` } } } });
    json(join(home, 'souls', B, 'runtime', 'daemon.json'), {}); json(join(home, 'souls', A, 'runtime', 'daemon.json'), {});
    json(lock, { pid: 2 ** 30 });
    const s = await run(home, ['status']), d = await run(home, ['doctor', '--fix']);
    n++; times.push(d.ms);
    if (!s.out.includes('which-soul')) { bad++; console.log('STATUS', JSON.stringify(s)); }
    if (!d.out.includes('"dead-lock"') || existsSync(lock)) { bad++; console.log('DOCTOR', existsSync(lock), JSON.stringify(d)); }
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* left */ }
  }
}
await Promise.all(Array.from({ length: 5 }, lane));
times.sort((a, b) => a - b);
console.log(`loop: ${n} rounds, ${bad} without an answer; doctor ms: least ${times[0]}, middle ${times[times.length >> 1]}, most ${times.at(-1)}`);
