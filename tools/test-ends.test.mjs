// soulsimulation/soulsimulation#8449: a test file that needs a world program waited for ever on a machine that has none,
// and one ended by hand left its programs running. The runner (tools/test.mjs) says the first in one line and ends the rest.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { HOST } from './kit.mjs';
import { overdue } from './lib/overdue.mjs';
import { removeDir } from './lib/remove.mjs';
import { NAMES_ONLY, startsWorldIn } from './lib/starts-world.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = mkdtempSync(join(tmpdir(), 'souls-ends-'));
after(() => removeDir(dir));
const { NODE_TEST_CONTEXT: _, ...clean } = process.env;
delete clean.WORLDD; // this file starts none: it is on the runner's list of those that only name one (lib/starts-world.mjs)
/** The runner on `files`: its whole output, how it ended and the seconds it took; `during` gets the running program. */
const run = (files, env = {}, during = () => {}) => new Promise((ok) => {
  const from = Date.now(), p = spawn(process.execPath, [join(root, 'tools/test.mjs'), ...files], { cwd: root, env: { ...clean, CI: '', ...env } });
  let said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { said += d; });
  p.on('close', (status) => ok({ said, status, seconds: (Date.now() - from) / 1000 }));
  during(p);
});
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (is) => { for (let i = 0; i < 200 && !is(); i++) await new Promise((ok) => setTimeout(ok, 100)); assert.ok(is(), String(is)); };
/** A test file that starts a program of its own group, as a client starts its background process, and never ends. */
function hanging(name, wait = 'await new Promise(() => setInterval(() => {}, 1000))') {
  const file = join(dir, `${name}.test.mjs`), pid = join(dir, `${name}.pid`);
  writeFileSync(file, `import { spawn } from 'node:child_process'; import { writeFileSync, renameSync } from 'node:fs'; import { test } from 'node:test';
test('waits', async () => {
  const p = spawn(process.execPath, ['-e', "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)"], { detached: true, stdio: 'ignore', env: { PATH: process.env.PATH } });
  writeFileSync(${JSON.stringify(pid)} + '.new', String(p.pid)); renameSync(${JSON.stringify(pid)} + '.new', ${JSON.stringify(pid)});
  ${wait};
});`);
  return { file, started: () => existsSync(pid), pid: () => Number(readFileSync(pid, 'utf8')) };
}

test('a named file that starts a world program is not run where the kit has none, and one line says so', { skip: existsSync(join(root, 'kit/bin', HOST)) && 'this machine has the programs' }, async () => {
  const file = 'src/home/profile.test.mjs', r = await run([file]);
  assert.equal(r.status, 1, r.said);
  assert.match(r.said, /^not run: src\/home\/profile\.test\.mjs starts a world program, and kit [\d.]+ has no world programs for \S+, this machine/m);
  assert.ok(!/^(?:[✔✖ℹ]|TAP|ok|not ok)/m.test(r.said), 'nothing ran');
  const both = await run([file, 'src/help/ladders.test.mjs']);
  assert.match(both.said, /^[ℹ#] pass [1-9]/m, 'the other file runs');
  assert.equal(both.status, 1);
  assert.match(both.said.trimEnd().split('\n').at(-1), /^This run is red: not run: src\/home\/profile\.test\.mjs starts a world program/);
});

test('a file on the list of those that only name a world program is caught when it starts one', () => {
  const lines = readFileSync(join(root, 'test/fixtures/starts-world.txt'), 'utf8').trim().split('\n');
  for (const f of Object.keys(NAMES_ONLY)) {
    const own = readFileSync(join(root, f), 'utf8');
    assert.equal(startsWorldIn(f, own), false, `${f} starts none`);
    assert.equal(startsWorldIn('src/other.test.mjs', own), true, 'the same text in a file not on the list goes by the name');
    for (const line of lines) assert.equal(startsWorldIn(f, `${own}\n${line}`), true, line);
  }
});

test('a file over its time is ended, with the programs it started', async () => {
  const f = hanging('slow'), r = await run([f.file], { SOULS_TEST_MINUTES: '0.1' });
  try {
    assert.equal(r.status, 1, r.said);
    assert.ok(r.seconds < 60, `${r.seconds} s`);
    assert.match(r.said, /slow\.test\.mjs took longer than 0\.1 minutes and is ended/);
    if (process.platform === 'win32') return; // no program's environment is shown there: what it started stays
    assert.match(r.said, /1 program the tests had left running was ended/);
    assert.ok(!alive(f.pid()), 'the program is gone');
  } finally { if (f.started() && alive(f.pid())) process.kill(f.pid(), 'SIGKILL'); }
});

test('a file that waits in a call that lets nothing else run is ended too', { skip: process.platform === 'win32' && 'only its own clock ends a file there' }, async () => {
  const f = hanging('blocked', 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0)'), r = await run([f.file], { SOULS_TEST_MINUTES: '0.05' });
  assert.equal(r.status, 1, r.said);
  assert.ok(r.seconds < 60, `${r.seconds} s`);
  assert.ok(!alive(f.pid()), 'the program is gone');
});

test('a file that ended is off the list of those with a limit: its number may be another program\'s', async () => {
  assert.deepEqual(overdue('7 1000\n8 1000\n7 ended\n', 500, 2000), [8]);
  assert.deepEqual(overdue('7 1000\n7 ended\n7 1900\n', 500, 2000), [], 'a later file of that number has its own time');
  const first = join(dir, 'a-first.test.mjs'), second = join(dir, 'b-second.test.mjs'), out = join(dir, 'list');
  writeFileSync(first, "import { test } from 'node:test'; test('ends', () => {});");
  writeFileSync(second, `import { copyFileSync } from 'node:fs'; import { test } from 'node:test'; test('reads', () => copyFileSync(process.env.SOULS_TEST_GUARD + '.files', ${JSON.stringify(out)}));`);
  const r = await run([first, second], { TEST_CONCURRENCY: '1' });
  assert.equal(r.status, 0, r.said);
  const list = readFileSync(out, 'utf8'), pids = [...list.matchAll(/^(\d+) \d+$/gm)].map((m) => Number(m[1]));
  assert.equal(pids.length, 2, list);
  assert.deepEqual(overdue(list, -60_000), [pids[1]], 'only the one that still runs');
});

test('a run ended by hand ends what it started', { skip: process.platform === 'win32' && 'no signal is sent there' }, async () => {
  const f = hanging('byhand'), other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  try {
    const r = await run([f.file], {}, async (p) => { await until(f.started); p.kill('SIGINT'); });
    assert.equal(r.status, 1, r.said);
    assert.match(r.said, /This run is red: node --test ended with signal SIGINT/);
    assert.ok(!alive(f.pid()), 'the program is gone');
    assert.ok(alive(other.pid), 'a program of another run is left alone');
  } finally { other.kill('SIGKILL'); if (f.started() && alive(f.pid())) process.kill(f.pid(), 'SIGKILL'); }
});
