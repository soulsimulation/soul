// A trial, not a check: six commands started together on a new home, many rounds, and what each start ended with.
//   node tools/try/unpack-many.mjs <built soul.mjs> <rounds> <homes at a time>
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [file, rounds, beside] = [resolve(process.argv[2]), Number(process.argv[3]), Number(process.argv[4])];
const dir = mkdtempSync(join(tmpdir(), 'unpack-many-'));
const start = (cwd) => new Promise((ok) => {
  const at = Date.now(), p = spawn(process.execPath, [file, 'help', 'find'], { cwd, env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, SOULS_HOME: join(cwd, '.souls') }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '', signal = null;
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('exit', (_, s) => { signal = s; });
  p.on('close', (code) => ok({ pid: p.pid, code, signal, out: out.length, err: err.slice(0, 1200), ms: Date.now() - at }));
});
let bad = 0, starts = 0, slowest = 0;
async function one(name) {
  const cwd = join(dir, name);
  mkdirSync(cwd);
  const all = await Promise.all(Array.from({ length: 6 }, () => start(cwd)));
  starts += all.length; slowest = Math.max(slowest, ...all.map((r) => r.ms));
  const folder = join(cwd, '.souls', 'bin', 'client'), left = existsSync(folder) ? readdirSync(folder) : [];
  if (all.some((r) => r.code !== 0 || r.err || r.out !== all[0].out) || left.length !== 1) { bad++; console.log(JSON.stringify({ round: name, left, all })); }
  try { rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a scanner has it */ }
}
await Promise.all(Array.from({ length: beside }, async (_, b) => { for (let n = 0; n < rounds; n++) await one(`${b}-${n}`); }));
console.log(`${bad} of ${rounds * beside} rounds were not right, ${starts} starts, the slowest took ${slowest} ms, Node ${process.version}`);
process.exitCode = 0;
