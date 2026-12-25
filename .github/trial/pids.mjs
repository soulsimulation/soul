// Trial only, never merged (soul #694): can the runner end a program it did not start, or one of its own by an old number?
// node pids.mjs <checkout>
import { spawn, execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const root = process.argv[2], dir = mkdtempSync(join(tmpdir(), 'r7-pids-')), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
const { NODE_TEST_CONTEXT: _, ...env } = process.env, run = (files, more = {}, during = () => {}) => new Promise((ok) => { const p = spawn(process.execPath, [join(root, 'tools/test.mjs'), ...files], { cwd: root, env: { ...env, CI: '', ...more } }); let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d; }); p.on('close', (code) => ok({ code, said })); during(p); });
const file = (name, body) => { const f = join(dir, `${name}.test.mjs`); writeFileSync(f, `import { spawn, execFileSync } from 'node:child_process'; import { writeFileSync, readFileSync, existsSync } from 'node:fs'; import { test } from 'node:test'; import { setTimeout as sleep } from 'node:timers/promises';\ntest('${name}', async () => {\n${body}\n});\n`); return f; };
const hanging = (name) => { const pid = join(dir, `${name}.pid`); return { pid: () => Number(readFileSync(pid, 'utf8') || 0), up: () => existsSync(pid) && readFileSync(pid, 'utf8') !== '', file: file(name, `  const p = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { detached: true, stdio: 'ignore' }); writeFileSync(${JSON.stringify(pid)}, String(p.pid)); await new Promise(() => setInterval(() => {}, 1000));`) }; };
const until = async (is, ms = 30_000) => { for (const end = Date.now() + ms; !is() && Date.now() < end;) await sleep(100); return is(); };
// 1: two runs side by side, one ended by hand
{
  const a = hanging('one'), b = hanging('two'), idle = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); let second;
  const pb = run([b.file], {}, (p) => { second = p; }); await until(b.up);
  const ra = await run([a.file], {}, async (p) => { await until(a.up); p.kill('SIGINT'); });
  console.log('1 two runs side by side, the first ended by hand:', JSON.stringify({ itsOwnEnded: !alive(a.pid()), theOthersStill: alive(b.pid()), aProgramOfNoRunStill: alive(idle.pid), said: ra.said.split('\n').filter((l) => /ended$|red/.test(l)) }));
  second.kill('SIGTERM'); await pb; console.log('  the second ended too:', !alive(b.pid())); idle.kill('SIGKILL');
}
if (process.platform !== 'linux') process.exit(0);
// 2: the number of a finished test file is given to another program, of the run and of nobody
const NEXT = `const take = (want, make) => { for (let i = 0; i < 60; i++) { execFileSync('sudo', ['sh', '-c', 'echo ' + (want - 1) + ' > /proc/sys/kernel/ns_last_pid']); const p = make(); if (p.pid === want) return p; p.kill('SIGKILL'); } return null; };`;
for (const [what, how] of [['a program of the same run', `spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })`], ["somebody else's program", `spawn('/usr/bin/env', ['-i', '/usr/bin/sleep', '60'], { stdio: 'ignore', detached: true })`]]) {
  const first = join(dir, 'first'), out = join(dir, 'out'); writeFileSync(first, ''); writeFileSync(out, 'not reached');
  const a = file('a-first', `  writeFileSync(${JSON.stringify(first)}, process.pid + ' ' + Date.now());`), fill = Array.from({ length: 12 }, (_, i) => file(`fill-${i}`, '  await sleep(12_000);'));
  const z = file('z-last', `  ${NEXT}\n  const [pid, at] = readFileSync(${JSON.stringify(first)}, 'utf8').split(' ').map(Number); while (Date.now() - at < 42_000) await sleep(200);\n  const p = take(pid, () => ${how}); let gone = null; const from = Date.now(); p?.on('exit', (c, s) => { gone = [c, s, Date.now() - from]; });\n  await sleep(12_000); writeFileSync(${JSON.stringify(out)}, JSON.stringify({ numberOfTheFirstFile: pid, given: p?.pid ?? null, endedAfter12s: gone })); p?.unref();`);
  const r = await run([a, ...fill, z], { SOULS_TEST_MINUTES: '0.5', TEST_CONCURRENCY: '4' }); const o = JSON.parse(readFileSync(out, 'utf8').startsWith('{') ? readFileSync(out, 'utf8') : '{"not":"reached"}');
  console.log(`2 the first file's number given to ${what}:`, JSON.stringify({ ...o, stillThereAfterTheRun: o.given ? alive(o.given) : null, code: r.code, said: r.said.split('\n').filter((l) => /ended|red/.test(l)).slice(0, 4) })); if (o.given && alive(o.given)) process.kill(o.given, 'SIGKILL');
}
