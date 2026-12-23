// soulsimulation/soulsimulation#8664: where local sockets are refused (a sandbox an agent runs in), the check says so
// at once with the next step, and `--no-socket` names the tests that open none. A fresh contributor's agent met the
// old behaviour: no word for four minutes, then failures that did not say why.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, env = {}) => spawnSync(process.execPath, [join(root, 'tools/test.mjs'), ...args], { encoding: 'utf8', cwd: root, env: { ...process.env, ...env }, timeout: 60_000 });

test('refused sockets are said at once, with three ways on, and nothing is run', () => {
  const started = Date.now();
  const r = run(['--no-world'], { SOULS_TEST_SOCKETS: 'refused' });
  assert.equal(r.status, 1);
  assert.ok(Date.now() - started < 10_000, 'at once');
  assert.match(r.stderr, /This machine refuses local sockets \(listening on 127\.0\.0\.1: EPERM/);
  assert.match(r.stderr, /outside the sandbox/);
  assert.match(r.stderr, /node tools\/test\.mjs --no-socket {4}a partial run, not the check: the \d+ test files that open none/);
  assert.match(r.stderr, /say in it exactly which of these you ran/);
  assert.ok(!/^[✔✖]/m.test(r.stdout), 'no test ran');
});

test('--no-socket chooses only tests that name no socket, server or program, and says how many it leaves', () => {
  const lines = run(['--list', '--no-socket'], { SOULS_TEST_SOCKETS: 'refused' }).stdout.trim().split('\n');
  const chosen = lines.filter((l) => l.startsWith('run ')).map((l) => l.slice(4).trim()), aside = lines.filter((l) => l.startsWith('aside '));
  assert.ok(chosen.length > 50 && aside.length > 100, `${chosen.length} chosen, ${aside.length} aside`);
  for (const f of chosen) assert.ok(!f.endsWith('.world.test.mjs') && !/createServer|\.listen\(|node:(?:net|http|child_process)|spawnSync\(/.test(readFileSync(join(root, f), 'utf8')), f);
  assert.ok(aside.some((l) => /^aside src\/home\/dashboard\.test\.mjs: opens a local socket or starts a program/.test(l)));
  assert.ok(aside.some((l) => /: starts a world program/.test(l)));
  assert.ok(!chosen.includes('tools/test-sockets.test.mjs'), 'this test starts a program');
  // None lists this computer's processes or homes: the command table's test runs `daemons` and `doctor`.
  assert.ok(!chosen.includes('src/cli/commands.test.mjs'));
  for (const f of chosen) assert.ok(!/\bdoctor\b|\bdaemons\b|\breap\b|homeCommand|homedir\(/.test(readFileSync(join(root, f), 'utf8')), `${f} names a command that lists processes or homes`);
});
