// What test/guard.mjs lets a test see: its own homes and clients, and no others, here and in a program it starts.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir, userInfo } from 'node:os';
import test, { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const GUARD = fileURLToPath(new URL('./guard.mjs', import.meta.url));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-guard-test-')));
after(() => rmSync(dir, { recursive: true, force: true }));
// Two made homes. The program below has `mine` as its temporary folder, so `theirs` stands for a person's home.
const mine = join(dir, 'mine'), theirs = join(dir, 'theirs'), caught = join(dir, 'caught');
for (const at of [mine, theirs]) { mkdirSync(join(at, '.souls'), { recursive: true }); writeFileSync(join(at, '.souls', 'credentials.json'), '{"souls":{}}'); }
const { NODE_OPTIONS: _, ...rest } = process.env;
const env = { ...rest, TMPDIR: mine, TEMP: mine, TMP: mine, SOULS_TEST_ROOT: mine, SOULS_TEST_GUARD: caught };
const run = (code) => { rmSync(caught, { force: true }); return JSON.parse(execFileSync(process.execPath, [`--import=${pathToFileURL(GUARD).href}`, '--input-type=module', '-e', code], { env, encoding: 'utf8' })); };
const said = () => { try { return readFileSync(caught, 'utf8'); } catch { return ''; } };
const READ = `import { readFileSync } from 'node:fs'; import { readFile } from 'node:fs/promises';
  const got = []; for (const f of FILES) { try { readFileSync(f); got.push('read'); } catch (e) { got.push(e.code); } try { await readFile(f); got.push('read'); } catch (e) { got.push(e.code); } }`;
const files = `const FILES = ${JSON.stringify([join(mine, '.souls', 'credentials.json'), join(theirs, '.souls', 'credentials.json'), join(dir, 'nowhere', '.souls', 'credentials.json')])};`;

test('a home outside the temporary folder is not opened, and the run is told, though the test hears only an error', () => {
  assert.deepEqual(run(`${READ.replace('const got', `${files} const got`)} console.log(JSON.stringify(got));`), ['read', 'read', 'EACCES', 'EACCES', 'ENOENT', 'ENOENT']);
  assert.match(said(), /readFileSync .*theirs/);
  assert.doesNotMatch(said(), /mine/);
});

test('a program a test starts with an environment of its own, no TMPDIR in it, is held the same way', () => {
  const child = `${files}${READ}console.log(JSON.stringify(got));`;
  assert.deepEqual(run(`import { execFileSync } from 'node:child_process';
    process.stdout.write(execFileSync(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(child)}], { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } }));`),
  ['read', 'read', 'EACCES', 'EACCES', 'ENOENT', 'ENOENT']);
  assert.match(said(), /theirs/);
});

test('a process list leaves out the clients of other homes, as ps and as the Windows table write them', () => {
  const line = (home) => `  71 9000 01:00 node /c/daemon.mjs --home ${home} --soul s_a-0 --pkg /p`, table = (home) => `71\t1\t5\t9\t"C:\\n\\node.exe" "C:\\c\\daemon.mjs" --home "${home}" --soul s_a-0`;
  const rows = [line(join(mine, '.souls')), line(join(theirs, '.souls')), table(join(mine, '.souls')), table(join(theirs, '.souls')), '  72 10 01:00 vim daemon.mjs'];
  assert.deepEqual(run(`import { ownRows } from ${JSON.stringify(pathToFileURL(GUARD).href)}; console.log(JSON.stringify(ownRows(${JSON.stringify(rows.join('\n'))}).split('\\n')));`), [rows[0], rows[2], rows[4]]);
});

test('a test that names a command listing clients or homes loads the guard itself, for a run by plain `node --test`', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)), NAMES = /'(?:doctor|daemons|reap)'|\b(?:doctorCommand|homeCommand|olderHomes|processes|reap|reapable)\(/;
  const files = ['served', 'src', 'tools', 'test'].flatMap((d) => readdirSync(join(root, d), { recursive: true }).map((f) => join(root, d, f))).filter((f) => /\.test\.(?:mjs|ts)$/.test(f));
  const naming = files.map((f) => [f, readFileSync(f, 'utf8')]).filter(([, text]) => NAMES.test(text));
  assert.ok(naming.length > 10, `${naming.length} found`);
  assert.deepEqual(naming.filter(([, text]) => !/test\/(?:home|guard)\.mjs'|'\.\/guard\.mjs'/.test(text)).map(([f]) => f.slice(root.length)), []);
});

// soulsimulation/soul#525's Windows job: a test's own `upgrade/auto.lock`, which two clients make and remove in turn, was
// taken for a file outside, once. A file that is no link is in its folder, whatever the disk says of it at that moment.
test('a file the disk names elsewhere for one call is where its folder is; a link still counts as where it leads', () => {
  const lock = join(mine, '.souls', 'auto.lock'), link = join(mine, '.souls', 'led-out.json');
  try { symlinkSync(join(theirs, '.souls', 'credentials.json'), link); } catch { /* Windows without the right to make one */ }
  assert.deepEqual(run(`import fs from 'node:fs'; const was = fs.realpathSync.native, got = [];
    fs.realpathSync.native = (p) => (String(p).endsWith('auto.lock') ? ${JSON.stringify(join(theirs, 'removed'))} : was(p));
    for (const f of [() => fs.writeFileSync(${JSON.stringify(lock)}, '1', { flag: 'wx' }), () => fs.readFileSync(${JSON.stringify(existsSync(link) ? link : join(theirs, '.souls', 'credentials.json'))})]) try { f(); got.push('done'); } catch (e) { got.push(e.code); }
    console.log(JSON.stringify(got));`), ['done', 'EACCES']);
  assert.ok(!said().includes('auto.lock'), said());
  for (const f of [lock, link]) rmSync(f, { force: true });
});

// soulsimulation/soul#621's Windows job: two clients took the home's lock in turn, and the lock's folder was removed with the file in it.
test('a file whose folder is removed at that moment is where the folder was; one of a home outside, and a link, are still refused', () => {
  const lock = join(mine, '.souls', 'locks', 'turns.lock'), holder = join(lock, 'holder.json'), away = join(theirs, '.souls', 'turns.lock'), led = join(mine, '.souls', 'led.lock'), gone = join(theirs, '$Extend', '$Deleted', '000F00');
  mkdirSync(lock, { recursive: true }); mkdirSync(gone, { recursive: true }); writeFileSync(holder, '1');
  try { symlinkSync(join(theirs, '.souls'), led); } catch { /* Windows without the right to make one */ }
  const paths = [holder, join(away, 'credentials.json'), join(existsSync(led) ? led : away, 'credentials.json')];
  assert.deepEqual(run(`import fs from 'node:fs'; const was = fs.realpathSync.native, got = [];
    fs.realpathSync.native = (p) => (/turns\\.lock|led\\.lock/.test(String(p)) ? ${JSON.stringify(gone)} : was(p));
    for (const p of ${JSON.stringify(paths)}) try { fs.readFileSync(p); got.push('done'); } catch (e) { got.push(e.code); }
    console.log(JSON.stringify(got));`), ['done', 'EACCES', 'EACCES']);
  assert.ok(!said().includes('holder.json'), said());
  rmSync(join(theirs, '$Extend'), { recursive: true, force: true }); rmSync(dirname(lock), { recursive: true, force: true }); rmSync(led, { force: true });
});

test('what leads out of the temporary folder is still refused: a link, one with a slash at its end, one to nothing, and a file under a linked folder', { skip: process.platform === 'win32' && 'making a link needs a right that a Windows user may not have' }, () => {
  const home = join(mine, '.souls'), out = join(theirs, '.souls'), at = (n) => join(home, n);
  symlinkSync(join(out, 'credentials.json'), at('file')); symlinkSync(out, at('folder')); symlinkSync(join(out, 'not-there'), at('dangling'));
  symlinkSync('folder/../made', at('up')); // up from where `folder` leads: `made` beside the other home
  const paths = [join(out, 'credentials.json'), at('file'), at('dangling'), at('up'), join(at('folder'), 'credentials.json')], folders = [out, at('folder'), `${at('folder')}/`, `${at('folder')}/.`];
  try {
    assert.deepEqual(run(`import fs from 'node:fs'; const got = [], of = (f) => { try { f(); got.push('done'); } catch (e) { got.push(e.code); } };
      for (const p of ${JSON.stringify(paths)}) of(() => fs.writeFileSync(p, 'x')); for (const p of ${JSON.stringify(folders)}) of(() => fs.readdirSync(p));
      console.log(JSON.stringify(got));`), [...paths, ...folders].map(() => 'EACCES'));
    assert.ok(!existsSync(join(out, 'not-there')) && !existsSync(join(theirs, 'made')));
  } finally { for (const n of ['file', 'folder', 'dangling', 'up']) rmSync(at(n), { force: true }); }
});

// Windows' answers, played here: the disk will not say what a path is while another process removes it (EBUSY, EPERM).
test('a path the disk will not say of is asked twice: then it is opened if it is no link, else refused with what to do', () => {
  const home = join(mine, '.souls'), theirFile = join(theirs, '.souls', 'credentials.json'), play = join(dir, 'play.mjs');
  const lock = join(home, 'going.lock'), kept = join(home, 'kept.json'), plain = join(mine, 'kept-plain');
  for (const link of [kept, plain]) try { symlinkSync(theirFile, link); } catch { writeFileSync(link, 'x'); } // Windows without the right to make one: refused all the same
  writeFileSync(play, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
    Object.defineProperty(process, 'platform', { value: 'win32' }); globalThis.asked = {};
    const no = (code) => { throw Object.assign(new Error(code), { code }); }, lstat = fs.lstatSync, native = fs.realpathSync.native, played = /going\\.lock$|kept/;
    fs.realpathSync.native = (p) => (played.test(p) ? no('EPERM') : native(p));
    fs.lstatSync = (p, ...more) => { if (!played.test(p)) return lstat(p, ...more); const n = asked[p] = (asked[p] ?? 0) + 1; return /lock$/.test(p) && n > 1 ? lstat(p, ...more) : no(/lock$/.test(p) ? 'EBUSY' : 'EPERM'); };
    syncBuiltinESMExports();`);
  env.NODE_OPTIONS = `--import=${pathToFileURL(play).href} --import=${pathToFileURL(GUARD).href}`; // the answers first, then the guard that asks
  try {
    const [codes, asked, words] = run(`import fs from 'node:fs'; const codes = [], words = [], of = (f) => { try { f(); codes.push('done'); } catch (e) { codes.push(e.code); words.push(e.message); } };
      of(() => fs.writeFileSync(${JSON.stringify(lock)}, '1', { flag: 'wx' })); of(() => fs.readFileSync(${JSON.stringify(kept)})); of(() => fs.readFileSync(${JSON.stringify(plain)}));
      console.log(JSON.stringify([codes, Object.values(asked), words]));`);
    assert.deepEqual(codes, ['done', 'EACCES', 'EPERM']); // the last has no home's name: the disk's own error, not opened, and the run is not red for it
    assert.ok(asked[0] >= 2, String(asked)); assert.deepEqual(asked.slice(1), [2, 2]); // the write asks again as it opens its file
    assert.match(words[0], /kept\.json.*asked twice.*did not say \(EPERM\).*Let the test wait/s);
    assert.ok(said().includes('kept.json') && !/going\.lock|kept-plain/.test(said()), said());
  } finally { delete env.NODE_OPTIONS; for (const f of [lock, kept, plain]) rmSync(f, { force: true }); }
});

test('such an error comes the way the call gives its own: a rejected promise, a callback, a stream, a throw', () => {
  const plain = join(mine, 'silent'), play = join(dir, 'play-silent.mjs'); writeFileSync(plain, 'x');
  writeFileSync(play, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
    const no = () => { throw Object.assign(new Error('EPERM'), { code: 'EPERM' }); }, lstat = fs.lstatSync, native = fs.realpathSync.native;
    fs.realpathSync.native = (p) => (p.endsWith('silent') ? no() : native(p)); fs.lstatSync = (p, ...more) => (p.endsWith('silent') ? no() : lstat(p, ...more)); syncBuiltinESMExports();`);
  env.NODE_OPTIONS = `--import=${pathToFileURL(play).href} --import=${pathToFileURL(GUARD).href}`;
  try {
    assert.deepEqual(run(`import fs from 'node:fs'; const p = ${JSON.stringify(plain)}, code = (e) => e?.code ?? 'done', got = [];
      got.push(await fs.promises.readFile(p).catch(code), await fs.openAsBlob(p).catch(code), await new Promise((r) => fs.readFile(p, 'utf8', (e) => r(code(e)))));
      for (const make of ['createReadStream', 'createWriteStream']) got.push(await new Promise((r) => fs[make](p).on('error', (e) => r(code(e)))));
      try { fs.readFileSync(p); } catch (e) { got.push(code(e)); } console.log(JSON.stringify(got));`), Array(6).fill('EPERM'));
    assert.equal(said(), '');
  } finally { delete env.NODE_OPTIONS; rmSync(plain, { force: true }); }
});

test('a link nobody may read, which macOS opens all the same, and a path given as bytes are refused', { skip: process.platform === 'win32' && 'neither is a Windows case' }, () => {
  const link = join(mine, '.souls', 'shut.json'), theirFile = join(theirs, '.souls', 'credentials.json');
  symlinkSync(theirFile, link); if (process.platform === 'darwin') execFileSync('chmod', ['-h', '000', link]);
  try { assert.deepEqual(run(`${TRY} of(() => fs.readFileSync(${JSON.stringify(link)})); for (const p of ${JSON.stringify([link, theirFile])}) of(() => fs.readFileSync(new TextEncoder().encode(p))); console.log(JSON.stringify(got));`), [REFUSED, REFUSED, REFUSED]); } finally { if (process.platform === 'darwin') execFileSync('chmod', ['-h', '755', link]); rmSync(link, { force: true }); }
  assert.match(said(), /credentials\.json/);
});

test('macOS shows every folder a second time under /System/Volumes/Data: a home is refused there too', { skip: process.platform !== 'darwin' && 'only macOS has it' }, () => {
  const before = { ...env }, twice = join('/System/Volumes/Data', other, 'config.json');
  Object.assign(env, { SOULS_TEST_HOMES: '', SOULS_HOME: other });
  try { assert.ok(existsSync(twice)); assert.deepEqual(run(`${TRY} of(() => fs.readFileSync(${JSON.stringify(twice)})); console.log(JSON.stringify(got));`), [REFUSED]); } finally { delete env.SOULS_HOME; Object.assign(env, before); }
});

test('with no runner to tell, a refused home fails the test file itself', () => {
  const alone = { ...env, SOULS_TEST_GUARD: '' }; // empty, or the guard over this test gives its own
  assert.throws(() => execFileSync(process.execPath, [`--import=${pathToFileURL(GUARD).href}`, '--input-type=module', '-e',
    `import { readFileSync } from 'node:fs'; try { readFileSync(${JSON.stringify(join(theirs, '.souls', 'credentials.json'))}); } catch { /* swallowed */ }`], { env: alone, stdio: 'ignore' }), { status: 1 });
});

test('a test file that ends red says how: its code, and who called process.exit; a green one says nothing', () => {
  const words = (name, code) => {
    const at = join(mine, `${name}.test.mjs`);
    writeFileSync(at, code);
    const { NODE_TEST_CONTEXT: _c, ...alone } = env;
    return spawnSync(process.execPath, [`--import=${pathToFileURL(GUARD).href}`, at], { env: alone, encoding: 'utf8' }).stderr;
  };
  assert.match(words('leaves', `function leave() { process.exit(3); } leave();`), /leaves\.test\.mjs ended with code 3 after \d+ ms; .*process\.exit was called[^]*at leave /);
  assert.match(words('fails', `import test from 'node:test'; test('a', () => { throw new Error('no'); });`), /fails\.test\.mjs ended with code 1 .*nobody called process\.exit/);
  assert.equal(words('passes', `import test from 'node:test'; test('a', () => {});`), '');
});

test('a file that could only wait is ended and says why: a port refused, a program not there; and one whose runner is gone, with what it started', { skip: process.platform === 'win32' && 'no process there is told that its runner is gone' }, async () => {
  const { NODE_TEST_CONTEXT: _c, ...alone } = env, node = [`--import=${pathToFileURL(GUARD).href}`];
  const at = (name, code) => { const f = join(mine, `${name}.test.mjs`); writeFileSync(f, code); return f; };
  const waiting = (name, before) => spawnSync(process.execPath, [...node, at(name, `import { before, test } from 'node:test'; import { createServer } from 'node:net'; import { spawn } from 'node:child_process';
    setInterval(() => {}, 1000); before(async () => { ${before} }); test('a', () => {});`)], { env: alone, encoding: 'utf8', timeout: 20_000 });
  const port = waiting('port', `const s = createServer(); s.listen = () => setImmediate(() => s.emit('error', Object.assign(new Error('listen EPERM: 127.0.0.1'), { code: 'EPERM', syscall: 'listen' }))); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));`);
  assert.equal(port.status, 1); assert.match(port.stderr, /port\.test\.mjs: listen EPERM: 127\.0\.0\.1, so the file is ended/);
  const none = waiting('none', `const p = spawn(${JSON.stringify(join(mine, 'worldd'))}); await new Promise((ok) => p.stdout.once('data', ok));`);
  assert.equal(none.status, 1); assert.match(none.stderr, /none\.test\.mjs: spawn .*worldd ENOENT, so the file is ended/);
  // The rows that need no port are told all the same, and a file that can end by itself is not kept.
  const told = spawnSync(process.execPath, [...node, '--test-reporter=spec', at('told', `import { test } from 'node:test'; import { createServer } from 'node:net';
    test('needs a port', async () => { const s = createServer(); setImmediate(() => s.emit('error', Object.assign(new Error('listen EPERM: 127.0.0.1'), { code: 'EPERM', syscall: 'listen' }))); await new Promise((ok) => setTimeout(ok, 50)); });
    test('needs none', () => {});`)], { env: alone, encoding: 'utf8', timeout: 20_000 });
  assert.equal(told.status, 1); assert.match(told.stdout, /✖ needs a port/); assert.match(told.stdout, /✔ needs none/); assert.doesNotMatch(told.stderr, /is ended/);
  // The runner is ended the hard way; the file it ran and that file's own program write their numbers first. The second file has a
  // word for its runner once that is gone.
  for (const [n, then] of ['', `while (process.ppid === runner) await new Promise((ok) => setTimeout(ok, 5)); await t.test('b', () => {});`].entries()) {
    const ids = join(mine, `ids${n}`), f = at(`orphan${n}`, `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs'; import { test } from 'node:test'; const runner = process.ppid;
      test('a', async (t) => { const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); writeFileSync(${JSON.stringify(ids)}, process.pid + ' ' + p.pid); ${then} await new Promise(() => setInterval(() => {}, 1000)); });`);
    const runner = spawn(process.execPath, ['--test', f], { env: { ...alone, NODE_OPTIONS: node[0] }, stdio: 'ignore' }), until = Date.now() + 20_000, wait = () => new Promise((ok) => setTimeout(ok, 50));
    const read = () => { try { return readFileSync(ids, 'utf8').split(' ').map(Number); } catch { return []; } }, goes = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    while (read().length < 2 && Date.now() < until) await wait();
    runner.kill('SIGKILL');
    const both = read();
    while (both.some(goes) && Date.now() < until) await wait();
    const still = both.filter(goes); for (const pid of still) process.kill(pid, 'SIGKILL');
    assert.deepEqual([n, both.length, still], [n, 2, []]);
  }
});

// A home of another name, as SOULS_HOME may give it: nothing in its path says it is one.
const other = join(dir, 'my-people'), REFUSED = 'EACCES';
mkdirSync(other); writeFileSync(join(other, 'config.json'), '{}');
const TRY = `import fs from 'node:fs'; const got = [], of = (f) => { try { f(); got.push('done'); } catch (e) { got.push(e.code); } };`;

test('the home SOULS_HOME named is refused whatever its name: read, replaced by a file and a rename, copied; and is not handed on', () => {
  const before = { ...env };
  Object.assign(env, { SOULS_TEST_HOMES: '', SOULS_HOME: other }); // empty: found by the guard, as in a run with no runner
  try {
    const at = (home, name) => JSON.stringify(join(home, name));
    assert.deepEqual(run(`${TRY} of(() => fs.readFileSync(${at(other, 'config.json')})); of(() => fs.writeFileSync(${at(other, 'config.json.tmp')}, 'x'));
      fs.writeFileSync(${at(mine, 'x.tmp')}, 'x'); of(() => fs.renameSync(${at(mine, 'x.tmp')}, ${at(other, 'config.json')})); of(() => fs.copyFileSync(${at(mine, 'x.tmp')}, ${at(other, 'y')}));
      of(() => fs.cpSync(${JSON.stringify(other)}, ${at(mine, 'copy')}, { recursive: true })); of(() => fs.mkdirSync(${at(other, 'souls')}));
      got.push(process.env.SOULS_HOME ?? 'dropped'); console.log(JSON.stringify(got));`), [REFUSED, REFUSED, REFUSED, REFUSED, REFUSED, REFUSED, 'dropped']);
  } finally { delete env.SOULS_HOME; delete env.SOULS_TEST_HOMES; Object.assign(env, before); }
  assert.deepEqual(readdirSync(other), ['config.json']); assert.equal(readFileSync(join(other, 'config.json'), 'utf8'), '{}');
});

test('a link in the temporary folder is judged by where it leads, and `..` after it goes up from there', () => {
  const kind = process.platform === 'win32' ? 'junction' : 'dir'; // a junction needs no right of its own on Windows
  symlinkSync(join(theirs, '.souls'), join(mine, 'out'), kind); symlinkSync(join(mine, '.souls'), join(mine, 'in'), kind);
  assert.deepEqual(run(`${TRY} of(() => fs.readFileSync(${JSON.stringify(join(mine, 'out', 'credentials.json'))})); of(() => fs.readdirSync(${JSON.stringify(join(mine, 'out'))}));
    of(() => fs.readFileSync(${JSON.stringify(join(mine, 'in', 'credentials.json'))})); console.log(JSON.stringify(got));`), [REFUSED, REFUSED, 'done']);
  // Not joined: `join` would fold `out/..` away. Windows folds it itself, so there the file is this folder's own.
  const up = `${mine}/out/../.souls/credentials.json`, then = process.platform === 'win32' ? 'done' : REFUSED;
  assert.deepEqual(run(`${TRY} of(() => fs.readFileSync(${JSON.stringify(up)})); process.chdir(${JSON.stringify(mine)}); of(() => fs.readFileSync('out/../.souls/credentials.json'));
    console.log(JSON.stringify(got));`), [then, then]);
});

// An install of the client made `bin/client/<version>.tmp/content/ground` in a home above the temporary folder: none of its
// parents were there yet, and the guard took that for a home that is not there.
test('nothing is made in another home, however deep and whatever of it is there yet', () => {
  const fresh = join(dir, 'fresh'), deep = ['bin', 'client', '1.tmp', 'content', 'ground'], at = (...p) => JSON.stringify(join(...p));
  const before = readdirSync(join(theirs, '.souls'));
  assert.deepEqual(run(`${TRY} import { mkdir, cp } from 'node:fs/promises'; const later = async (f) => { try { await f(); got.push('done'); } catch (e) { got.push(e.code); } };
    fs.mkdirSync(${at(mine, 'src')}, { recursive: true }); fs.writeFileSync(${at(mine, 'src', 'f')}, 'x');
    of(() => fs.mkdirSync(${at(theirs, '.souls', ...deep)}, { recursive: true })); await later(() => mkdir(${at(theirs, '.souls', ...deep)}, { recursive: true }));
    of(() => fs.cpSync(${at(mine, 'src')}, ${at(theirs, '.souls', ...deep)}, { recursive: true })); await later(() => cp(${at(mine, 'src')}, ${at(theirs, '.souls', ...deep)}, { recursive: true }));
    of(() => fs.mkdirSync(${at(fresh, '.souls', 'bin')}, { recursive: true }));
    of(() => fs.symlinkSync(${at(mine, 'src')}, ${at(theirs, '.souls', 'link')}, 'junction')); of(() => fs.linkSync(${at(mine, 'src', 'f')}, ${at(theirs, '.souls', 'hard')}));
    of(() => fs.mkdtempSync(${at(theirs, '.souls', 'x-')})); of(() => fs.truncateSync(${at(theirs, '.souls', 'credentials.json')}));
    of(() => fs.utimesSync(${at(theirs, '.souls', 'credentials.json')}, 1, 1)); of(() => fs.chmodSync(${at(theirs, '.souls', 'credentials.json')}, 0o600)); of(() => fs.rmdirSync(${at(theirs, '.souls')}));
    of(() => fs.mkdirSync(${at(mine, '.souls', ...deep)}, { recursive: true })); of(() => fs.symlinkSync(${at(theirs, '.souls')}, ${at(mine, 'led')}, 'junction')); of(() => fs.mkdirSync(${at(mine, 'led', ...deep)}, { recursive: true }));
    console.log(JSON.stringify(got));`), [...Array(12).fill(REFUSED), 'done', 'done', REFUSED]);
  assert.deepEqual(readdirSync(join(theirs, '.souls')), before); assert.ok(!existsSync(fresh));
  assert.match(said(), /mkdirSync .*ground/);
});

test('a file of another home is not opened as a blob nor given another owner, and no throwaway folder is made there', () => {
  const file = JSON.stringify(join(theirs, '.souls', 'credentials.json')), prefix = JSON.stringify(join(theirs, '.souls', 'y-')), before = readdirSync(join(theirs, '.souls'));
  const got = run(`import fs from 'node:fs'; const got = {}, of = async (name, f) => { try { await f(); got[name] = 'done'; } catch (e) { got[name] = e.code; } }, p = fs.promises, me = process.getuid?.() ?? 0, us = process.getgid?.() ?? 0;
    await of('openAsBlob', () => fs.openAsBlob(${file}));
    for (const n of ['chownSync', 'lchownSync']) await of(n, () => fs[n](${file}, me, us));
    for (const n of ['chown', 'lchown']) await of(n, () => p[n](${file}, me, us));
    if (fs.mkdtempDisposableSync) await of('mkdtempDisposableSync', () => fs.mkdtempDisposableSync(${prefix})); // Node 24 and later
    if (p.mkdtempDisposable) await of('mkdtempDisposable', () => p.mkdtempDisposable(${prefix}));
    console.log(JSON.stringify(got));`);
  assert.ok(Object.keys(got).length >= 5); assert.deepEqual(got, Object.fromEntries(Object.keys(got).map((n) => [n, REFUSED])));
  assert.deepEqual(readdirSync(join(theirs, '.souls')), before);
});

const RUNNER = fileURLToPath(new URL('../tools/test.mjs', import.meta.url));
test('the runner refuses a temporary folder that holds the person\'s own, and says what to set', () => {
  const above = dirname(userInfo().homedir), r = spawnSync(process.execPath, [RUNNER, '--list'], { encoding: 'utf8', env: { ...process.env, TMPDIR: above, TEMP: above, TMP: above } });
  assert.equal(r.status, 1); assert.equal(r.stdout, ''); assert.match(r.stderr, /holds your home folder.*set it to a new empty folder/);
});

// soulsimulation/soulsimulation#8641: a newcomer's rehearsal folder stood in the folder of the chat that held their Soul's home.
test('the runner refuses a temporary folder under a Souls home\'s own folder, names that home, and says where to go', () => {
  const chat = mkdtempSync(join(tmpdir(), 'souls-chat-')), tmp = join(chat, 'r', 'tmp');
  try {
    mkdirSync(join(chat, '.souls')); mkdirSync(tmp, { recursive: true });
    const go = () => spawnSync(process.execPath, [RUNNER, '--list'], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
    const r = go();
    assert.equal(r.status, 1); assert.equal(r.stdout, '');
    assert.ok(r.stderr.includes(join(realpathSync.native(chat), '.souls'))); assert.match(r.stderr, /`develop folder` makes a rehearsal folder elsewhere/);
    rmSync(join(chat, '.souls'), { recursive: true });
    assert.equal(go().status, 0, 'no home above it: as before');
  } finally { rmSync(chat, { recursive: true, force: true }); }
});

// The person here is a made one: a module loaded before the runner has the system name this test's folder as their home.
test('the runner refuses a temporary folder under the person\'s own home folder too, when it holds a .souls; on Windows, where it always lies there, it does not', () => {
  const person = realpathSync.native(mkdtempSync(join(tmpdir(), 'souls-person-'))), tmp = join(person, 'r', 'tmp'), as = join(person, 'as.mjs');
  try {
    mkdirSync(join(person, '.souls')); mkdirSync(tmp, { recursive: true });
    const go = (platform) => {
      writeFileSync(as, `import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; const was = os.userInfo; os.userInfo = (...a) => ({ ...was(...a), homedir: ${JSON.stringify(person)} }); syncBuiltinESMExports(); Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)} });`);
      return spawnSync(process.execPath, [`--import=${pathToFileURL(as).href}`, RUNNER, '--list'], { encoding: 'utf8', env: { ...process.env, HOME: person, USERPROFILE: person, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
    };
    const r = go('linux');
    assert.equal(r.status, 1, r.stdout.slice(0, 200)); assert.equal(r.stdout, ''); assert.equal(r.stderr.trim().split('\n').length, 1);
    assert.ok(r.stderr.includes(join(person, '.souls'))); assert.match(r.stderr, /`develop folder` makes a rehearsal folder elsewhere/);
    const w = go('win32'); assert.equal(w.status, 0, w.stderr);
  } finally { rmSync(person, { recursive: true, force: true }); }
});

test('the runner hands no home of the person\'s on: SOULS_HOME is dropped, and HOME is an empty folder of the run\'s', () => {
  const probe = join(dir, 'probe.test.mjs'), told = join(dir, 'told.json');
  writeFileSync(probe, `import { readdirSync, writeFileSync } from 'node:fs'; import { homedir } from 'node:os';
    writeFileSync(${JSON.stringify(told)}, JSON.stringify({ home: homedir(), holds: readdirSync(homedir()), souls: process.env.SOULS_HOME ?? null, persons: JSON.parse(process.env.SOULS_TEST_HOMES) }));`);
  const { NODE_TEST_CONTEXT: _, ...plain } = process.env, r = spawnSync(process.execPath, [RUNNER, probe], { encoding: 'utf8', env: { ...plain, SOULS_HOME: other } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const got = JSON.parse(readFileSync(told, 'utf8'));
  assert.deepEqual([got.holds, got.souls], [[], null]); assert.match(got.home, /souls-guard-/); assert.ok(got.persons.includes(realpathSync.native(other)));
});
