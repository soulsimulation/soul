// soulsimulation/soulsimulation#8664: where local sockets are refused (a sandbox an agent runs in), the check says so
// at once with the next step, and `--no-socket` names the tests that open none. A fresh contributor's agent met the
// old behaviour: no word for four minutes, then failures that did not say why.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (args, env = {}) => spawnSync(process.execPath, [join(root, 'tools/test.mjs'), ...args], { encoding: 'utf8', cwd: root, env: { ...process.env, CI: '', ...env }, timeout: 60_000 });

test('refused sockets are said at once, with three ways on, and nothing is run', () => {
  const started = Date.now();
  const r = run(['--no-world'], { SOULS_TEST_SOCKETS: 'refused' });
  assert.equal(r.status, 1);
  assert.ok(Date.now() - started < 10_000, 'at once');
  assert.match(r.stderr, /This machine refuses local sockets \(listening on 127\.0\.0\.1: EPERM/);
  // The order: the partial run, then the pull request's own jobs, and last the owner's decision, never the agent's.
  const at = (re) => r.stderr.search(re);
  assert.match(r.stderr, /1\. node tools\/test\.mjs --no-socket {4}a partial run, not the check: the \d+ test files that open none/);
  assert.ok(at(/1\. node tools/) < at(/2\. open the pull request and say in it exactly which of these you ran/) && at(/2\. open/) < at(/3\. only if the whole check is needed here: ask your owner/));
  assert.ok(!/outside the sandbox|run the same command/.test(r.stderr), 'it does not send an agent out of its sandbox');
  assert.match(r.stderr, /your owner's decision, not yours/);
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

// soulsimulation/soulsimulation#10208: `--no-socket` fetched the 25 MB kit without a word, or stopped at it.
test('without the kit a partial run leaves out the tests that read it, says what and where it is, and fetches nothing', () => {
  const none = { SOULS_TEST_SOCKETS: 'refused', SOULS_TEST_KIT: 'none' }, listed = run(['--list', '--no-socket'], none).stdout.split('\n');
  const left = listed.filter((l) => l.startsWith('run ')).map((l) => l.slice(4).trim());
  const kit = listed.filter((l) => l.endsWith(': reads the world kit, which is not here')).map((l) => l.slice(6).split(':')[0]);
  assert.ok(left.length > 40 && kit.length > 10, `${left.length} chosen, ${kit.length} read the kit`);
  for (const f of left) assert.ok(!/['"`/]kit\//.test(readFileSync(join(root, f), 'utf8').replace(/^[ \t]*(?:\/\/|\/?\*).*$/gm, '')), `${f} reads the kit`);
  assert.ok(kit.includes('src/creator/named.test.mjs'), 'one that reads it through a module it imports');
  const said = run(['--no-world'], none).stderr;
  assert.match(said, new RegExp(`the ${left.length} test files that open none, a few seconds; ${kit.length} more need the world kit [\\d.]+ \\(about \\d+ MB, from .*https://github\\.com/.*are left out: nothing is downloaded`));
});

test('refused sockets: a file named by hand that cannot run here is named, and the ones that can get their command', () => {
  const said = run(['tools/test-sockets.test.mjs', 'src/help/ladders.test.mjs'], { SOULS_TEST_SOCKETS: 'refused' }).stderr;
  assert.match(said, /Of the files you named, tools\/test-sockets\.test\.mjs cannot run here \(the pull request's jobs run it\); the rest can: node tools\/test\.mjs src\/help\/ladders\.test\.mjs\./);
  assert.ok(!run(['--no-world'], { SOULS_TEST_SOCKETS: 'refused' }).stderr.includes('files you named'));
});

test('a partial run says so before and after its results, with both counts, and a job cannot use it', () => {
  // One named file would be a named run; the whole partial run is too long for a test, so the sentence is read from
  // the runner's own source: printed before the run and again after `process.exitCode` is set.
  const source = readFileSync(join(root, 'tools/test.mjs'), 'utf8');
  assert.match(source, /const partial = noSocket && !named\.length \? `--no-socket is a partial run, not the check: \$\{files\.length\} test files run,[^`]*\$\{all\.length - files\.length\} set aside/);
  assert.ok(source.indexOf('if (partial) console.log(partial);') < source.indexOf('spawnSync(process.execPath, [\'--test\'') && source.indexOf('spawnSync(process.execPath, [\'--test\'') < source.indexOf('if (partial) console.log(`\\n${partial}`)'));
  const job = run(['--no-socket'], { CI: 'true' });
  assert.equal(job.status, 1);
  assert.match(job.stderr, /a job runs the check itself/);
  assert.ok(!/^[✔✖]/m.test(job.stdout));
});

// soulsimulation/soulsimulation#8641: `node tools/test.mjs <file>` on a machine the kit has no world programs for (a Mac)
// said "Error: timed out" eighteen times and not why.
test('a file named by hand that cannot pass here is said, with why, before the run and after it', () => {
  const file = 'src/hatch/hatch.test.mjs', { NODE_TEST_CONTEXT: _, ...env } = process.env; // set aside everywhere, by the runner's own list
  const r = spawnSync(process.execPath, [join(root, 'tools/test.mjs'), file, '--no-socket'], { encoding: 'utf8', cwd: root, env: { ...env, CI: '' }, timeout: 120_000 });
  const said = r.stdout.split(`${file} is set aside when it is not named, and may fail here whatever you changed: `);
  assert.equal(said.length, 3, r.stdout.slice(0, 400) + r.stderr.slice(0, 400));
  assert.match(said[0], /^[^✔✖]*$/, 'before the first result');
});

// soulsimulation/soul#525: a Windows job ended red with 0 failed tests, its reason some 200 lines above the end.
test('a run that ends red with no failed test says why in its last line, with the results', () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-red-')), { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const red = (name, text) => {
    const file = join(dir, `${name}.test.mjs`);
    writeFileSync(file, `import { test } from 'node:test'; import { appendFileSync } from 'node:fs'; test('fine', () => { ${text} });`);
    return spawnSync(process.execPath, [join(root, 'tools/test.mjs'), file, '--no-socket'], { encoding: 'utf8', cwd: root, env: { ...env, CI: '' }, timeout: 60_000 });
  };
  try {
    const last = (r) => r.stdout.trimEnd().split('\n').at(-1);
    const caught = red('caught', "appendFileSync(process.env.SOULS_TEST_GUARD, 'x: readFile there\\n');");
    assert.equal(caught.status, 1); assert.match(caught.stdout, /fail 0/);
    assert.equal(last(caught), 'This run is red: a test opened a Souls home outside its temporary folder.');
    if (process.platform !== 'win32') {
      const ended = red('ended', "process.kill(process.ppid, 'SIGKILL');");
      assert.equal(ended.status, 1);
      assert.match(last(ended), /^This run is red: node --test ended with signal SIGKILL; .*no test failed and the run itself did\.$/);
    }
    const fine = red('fine', '');
    assert.equal(fine.status, 0, fine.stdout); assert.ok(!fine.stdout.includes('This run is red'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
