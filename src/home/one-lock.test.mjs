// Several processes of one home take its locks at once: a memory's log, the home's own files, a named lock of the home. On Windows a
// lock that is just being removed refuses with EPERM or EBUSY where another system says EEXIST or makes it: that is
// "somebody has it" too (`lockMet`, held.mjs), so nobody ends on it and nothing written is lost. Here every process is
// also told so by a stand-in, whatever the system: a part of its tries at a lock are refused with one of the two codes.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { lockMet, whileGoing } from './held.mjs';
import { takeHomeLock } from './lock.mjs';
import { rememberIn, soulDirOf } from '../memory/memory.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const at = (p) => JSON.stringify(new URL(p, import.meta.url).href), root = fileURLToPath(new URL('../..', import.meta.url));
const SOUL = 's_lock', EACH = 12, MANY = 4;

test('a lock that is there or being removed is somebody\'s; any other refusal is not', () => {
  const met = (code, on) => lockMet(Object.assign(new Error(code), { code }), on);
  assert.deepEqual(['EEXIST', 'EPERM', 'EBUSY', 'EACCES', 'ENOENT', 'ENOSPC'].map((c) => met(c, 'win32')), ['there', 'going', 'going', 'going', null, null]);
  assert.deepEqual(['EEXIST', 'EPERM', 'EBUSY', 'EACCES', 'ENOENT', 'ENOSPC'].map((c) => met(c, 'linux')), ['there', null, null, null, null, null], 'elsewhere those codes say the folder cannot be written');
});

/** What each process does first: be Windows for the client's code, and refuse `share` of the tries at making a lock. */
const standIn = (share) => `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
  Object.defineProperty(process, 'platform', { value: 'win32' });
  let n = 0; globalThis.refused = 0;
  const isLock = (p) => /(\\.memory\\.lock|[\\\\/]\\.lock|[\\\\/]count\\.lock)$/.test(String(p));
  const going = (p) => { if (!isLock(p) || (n++ * 7 + process.pid) % 10 >= ${share * 10}) return; refused++; const code = ['EPERM', 'EBUSY'][n % 2]; throw Object.assign(new Error(code + ': stand-in'), { code, syscall: 'open', path: String(p) }); };
  const open = fs.openSync, make = fs.mkdirSync, link = fs.linkSync;
  fs.linkSync = (from, p) => { going(p); return link(from, p); };
  fs.openSync = (p, flags, ...r) => { if (flags === 'wx') going(p); return open(p, flags, ...r); };
  fs.mkdirSync = (p, ...r) => { going(p); return make(p, ...r); };
  syncBuiltinESMExports();`;

/** `work` (it has \`home\`, \`me\`, \`EACH\`) in MANY processes that begin together. → [code, stderr, the tries refused] of each */
async function together(dir, home, name, work, share = 0.4) {
  const go = join(dir, `go-${name}`);
  const code = `${standIn(share)}
    const { existsSync } = fs, home = ${JSON.stringify(home)}, me = process.argv[1], EACH = ${EACH};
    ${work.ready}
    console.log('ready'); while (!existsSync(${JSON.stringify(go)}));
    ${work.does}
    console.log('refused ' + refused);`;
  const runs = Array.from({ length: MANY }, (_, i) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, String(i)], { cwd: root, env: { ...process.env, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
    let out = '', err = '';
    child.stderr.on('data', (d) => { err += d; });
    return { ready: new Promise((ok) => { child.stdout.on('data', (d) => { out += d; ok(); }); child.once('close', ok); }), done: new Promise((ok) => child.on('close', (c) => ok([c, err, Number(/refused (\d+)/.exec(out)?.[1] ?? 0)]))) };
  });
  await Promise.all(runs.map((r) => r.ready));
  writeFileSync(go, '');
  return Promise.all(runs.map((r) => r.done));
}
const ended = (runs, some = true) => { for (const [code, err] of runs) assert.deepEqual([code, err], [0, '']); if (some) assert.ok(runs.reduce((n, r) => n + r[2], 0) > 0, 'some tries were refused'); };
function homeAt(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-one-lock-'))), home = join(dir, '.souls'); t.after(() => removeDir(dir));
  mkdirSync(join(soulDirOf(home, SOUL), 'worlds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: {}, souls: { [SOUL]: { name: 'Wren' } } }));
  writeFileSync(join(soulDirOf(home, SOUL), 'worlds', 'eden.json'), '{}'); // the world it was last seen in
  return { dir, home };
}

test('a memory\'s lock: several processes write at once, and every memory is kept', async (t) => {
  const { dir, home } = homeAt(t);
  rememberIn(home, SOUL, ['--self', 'Before.']);
  ended(await together(dir, home, 'memory', { ready: `const { rememberIn } = await import(${at('../memory/memory.mjs')});`,
    does: `for (let i = 0; i < EACH; i++) rememberIn(home, '${SOUL}', ['--self', 'From ' + me + '-' + i + '.']);` }));
  const log = readFileSync(join(soulDirOf(home, SOUL), 'memory', 'log', 'memory-events.jsonl'), 'utf8');
  for (let p = 0; p < MANY; p++) for (let i = 0; i < EACH; i++) assert.ok(log.includes(`From ${p}-${i}.`), `${p}-${i}`);
});

test('the lock on config.json: several processes change it at once, and every change is kept', async (t) => {
  const { dir, home } = homeAt(t);
  ended(await together(dir, home, 'config', { ready: `const { openHome } = await import(${at('../soul/home.mjs')}); const h = openHome(home);`,
    does: `for (let i = 0; i < EACH; i++) h.ensureWorld('https://' + me + '-' + i + '.example');` }));
  assert.equal(Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds).length, MANY * EACH);
});

test('a named lock of the home: one process at a time, null while another has it, never an error', async (t) => {
  const { dir, home } = homeAt(t), count = join(dir, 'count');
  writeFileSync(count, '0');
  ended(await together(dir, home, 'named', { ready: `const { withHomeLock } = await import(${at('./lock.mjs')});`,
    does: `for (let i = 0; i < EACH; i++) { let done = null; while (done === null) done = withHomeLock(home, 'count', () => { fs.writeFileSync(${JSON.stringify(count)}, String(Number(fs.readFileSync(${JSON.stringify(count)}, 'utf8')) + 1)); return true; }); }` }));
  assert.equal(readFileSync(count, 'utf8'), String(MANY * EACH));
});

test('a lock that never goes ends in its own error, not in a wait without end', async (t) => {
  const { dir, home } = homeAt(t);
  const runs = await together(dir, home, 'never', { ready: `const { openHome } = await import(${at('../soul/home.mjs')}), { rememberIn } = await import(${at('../memory/memory.mjs')}); const h = openHome(home);`,
    does: `for (const f of [() => h.ensureWorld('https://a.example'), () => rememberIn(home, '${SOUL}', ['--self', 'Never.'])]) { let code = null; try { f(); } catch (e) { code = e.code ?? e.message; } if (!['EPERM', 'EBUSY'].includes(code)) throw new Error('ended with ' + code); }` }, 1);
  ended(runs);
});

/** `code` in one process that takes itself for `platform`; `refuse(p)` names the files whose making and removing are refused with EPERM. → [exit code, what it printed] */
function alone(platform, refuse, code) {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
    Object.defineProperty(process, 'platform', { value: '${platform}' });
    const refused = ${refuse}, no = (f) => (p, ...r) => { if (refused(String(p))) throw Object.assign(new Error('EPERM: stand-in'), { code: 'EPERM' }); return f(p, ...r); };
    for (const f of ['unlinkSync', 'rmSync']) fs[f] = no(fs[f]);
    if (${platform === 'win32'}) { const open = fs.openSync, link = fs.linkSync; fs.linkSync = (from, p) => no(() => link(from, p))(p); fs.mkdirSync = no(fs.mkdirSync); fs.openSync = (p, flags, ...r) => (flags === 'wx' ? no(open) : open)(p, flags, ...r); }
    syncBuiltinESMExports();
    const said = async (f) => { try { return JSON.stringify(await f()); } catch (e) { return [e.code, e.message].join(' '); } };
    ${code}`], { cwd: root, env: { ...process.env, HOME: TEST_HOME, BRAIN_MODE: 'fake' }, encoding: 'utf8', timeout: 30_000 });
  return [r.status, `${r.stdout}${r.stderr}`];
}

test('a lock left behind that cannot be removed is said, on every system, and not waited for without end', (t) => {
  const { home } = homeAt(t);
  writeFileSync(join(home, '.lock'), '');
  for (const platform of ['linux', 'win32']) {
    const [code, said] = alone(platform, '(p) => /[\\\\/]\\.lock$/.test(p)', `const { openHome } = await import(${at('../soul/home.mjs')}); console.log(await said(() => openHome(${JSON.stringify(home)}).ensureWorld('https://a.example')));`);
    assert.deepEqual([code, said.slice(0, 5)], [0, 'EPERM'], `${platform}: ${said}`);
  }
});

test('a lock left by a process that ended is taken over while others are refused for a moment, and every change is kept', async (t) => {
  const { dir, home } = homeAt(t);
  writeFileSync(join(home, '.lock'), '');
  ended(await together(dir, home, 'left', { ready: `const { openHome } = await import(${at('../soul/home.mjs')}); const h = openHome(home);`,
    does: `for (let i = 0; i < EACH; i++) h.ensureWorld('https://' + me + '-' + i + '.example');` }, 0.8));
  assert.equal(Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds).length, MANY * EACH);
});

test('several processes that waited for the same left lock: one passes it over, and none removes the lock another has taken since', async (t) => {
  for (let round = 0; round < 4; round++) { // none refused, so that they all meet the left lock's end at one moment
    const { dir, home } = homeAt(t);
    writeFileSync(join(home, '.lock'), '');
    ended(await together(dir, home, 'passed', { ready: `const { openHome } = await import(${at('../soul/home.mjs')}); const h = openHome(home);`,
      does: `for (let i = 0; i < EACH; i++) h.ensureWorld('https://' + me + '-' + i + '.example');` }, 0), false);
    assert.equal(Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds).length, MANY * EACH, `round ${round}`);
    assert.deepEqual(readdirSync(home).filter((f) => f.startsWith('.lock')), [], 'no lock is left');
  }
});

/** What a slow process does first: `step` (a function of `fs`) waits `ms` where `at` holds of its file, once. */
const slowAt = (step, ms, at) => `const quick = fs.${step}; let slept = false;
  fs.${step} = (p, ...r) => { if (!slept && (${at})(String(p))) { slept = true; console.log('slow'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${ms}); } return quick(p, ...r); };
  syncBuiltinESMExports();`;
/** One process that runs `code` (it has \`home\`), told of when it prints \`slow\`. */
function started(home, code) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const home = ${JSON.stringify(home)}; ${code}`], { cwd: root, env: { ...process.env, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  let said = '';
  const slow = new Promise((ok) => { for (const o of [child.stdout, child.stderr]) o.on('data', (d) => { said += d; if (/slow/.test(said)) ok(); }); child.once('close', ok); });
  return { child, slow, done: new Promise((ok) => child.once('close', (c, signal) => ok([c ?? signal, said]))) };
}
const world = (name) => `const { openHome } = await import(${at('../soul/home.mjs')}); openHome(home).ensureWorld('https://${name}.example');`;
const worldsOf = (home) => Object.values(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).worlds).map((w) => new URL(w.url).hostname.split('.')[0]).sort();

test('a holder that is slow and runs keeps the lock on config.json: who waits comes after it, and both changes are kept', async (t) => {
  const { home } = homeAt(t);
  const slow = started(home, slowAt('writeFileSync', 5000, '(p) => /config\\.json\\.\\d+\\.tmp$/.test(p)') + world('slow'));
  await slow.slow;
  const next = started(home, world('next'));
  assert.deepEqual((await Promise.all([slow.done, next.done])).map(([code]) => code), [0, 0]);
  assert.deepEqual(worldsOf(home), ['next', 'slow']);
  assert.deepEqual(readdirSync(home).filter((f) => f.startsWith('.lock')), [], 'no lock is left');
});

test('one that is slow while it passes over a left lock removes no other\'s: every change is kept', async (t) => {
  const { home } = homeAt(t);
  writeFileSync(join(home, '.lock'), '');
  const slow = started(home, slowAt('unlinkSync', 5000, '(p) => /[\\\\/]\\.lock$/.test(p)') + world('slow'));
  await slow.slow;
  const next = started(home, slowAt('writeFileSync', 4000, '(p) => /config\\.json\\.\\d+\\.tmp$/.test(p)') + world('next')), third = started(home, world('third'));
  assert.deepEqual((await Promise.all([slow.done, next.done, third.done])).map(([code]) => code), [0, 0, 0]);
  assert.deepEqual(worldsOf(home), ['next', 'slow', 'third']);
});

test('a holder that was ended leaves its lock, and the next one passes it over', async (t) => {
  const { home } = homeAt(t);
  const cut = started(home, slowAt('writeFileSync', 30_000, '(p) => /config\\.json\\.\\d+\\.tmp$/.test(p)') + world('cut'));
  await cut.slow;
  cut.child.kill('SIGKILL');
  await cut.done;
  assert.ok(existsSync(join(home, '.lock')), 'its lock is there');
  assert.equal((await started(home, world('next')).done)[0], 0);
  assert.deepEqual(worldsOf(home), ['next']);
  assert.ok(!existsSync(join(home, '.lock')));
});

test('a named lock is not taken from a holder that runs, however long it has had it; from one that ended, or a number used again, it is', async (t) => {
  const { home } = homeAt(t), dir = join(home, 'locks', 'count.lock'), long = new Date(Date.now() - 60_000), file = join(dir, 'holder.json');
  const other = started(home, `const { takeHomeLock } = await import(${at('./lock.mjs')}); takeHomeLock(home, 'count'); console.log('slow'); setTimeout(() => {}, 60_000);`);
  t.after(() => other.child.kill('SIGKILL'));
  await other.slow;
  utimesSync(dir, long, long);
  assert.equal(takeHomeLock(home, 'count'), null, 'it runs, and has held it for a minute');
  const slot = takeHomeLock(home, 'count', { staleMs: 30_000 });
  assert.ok(slot, 'a slot is given on after its time');
  slot();
  mkdirSync(dir);
  writeFileSync(file, JSON.stringify({ pid: other.child.pid, token: 'before' }));
  for (const f of [file, dir]) utimesSync(f, long, long);
  const release = takeHomeLock(home, 'count');
  assert.ok(release, 'the process of that number started after the lock was written');
  release();
  assert.deepEqual(readdirSync(join(home, 'locks')), []);
});

test('the clock set on or back changes nothing for a holder that runs, nor for one whose number another program has now', async (t) => {
  const { home } = homeAt(t), dir = join(home, 'locks', 'count.lock'), file = join(dir, 'holder.json'), HOUR = 3_600_000;
  const other = started(home, `const { takeHomeLock } = await import(${at('./lock.mjs')}); takeHomeLock(home, 'count'); console.log('slow'); setTimeout(() => {}, 60_000);`);
  t.after(() => other.child.kill('SIGKILL'));
  await other.slow;
  const set = (ms) => { for (const f of [file, dir]) utimesSync(f, new Date(Date.now() + ms), new Date(Date.now() + ms)); };
  for (const ms of [-HOUR, HOUR]) { set(ms); assert.equal(takeHomeLock(home, 'count'), null, `it runs: ${ms}`); await sleep(2100); }
  // the same number, from a process that started before or after it: seconds before for a client's, hours for a stranger's
  const { pid, born } = JSON.parse(readFileSync(file, 'utf8')), stranger = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { stdio: 'ignore' });
  t.after(() => stranger.kill('SIGKILL'));
  assert.match(born, process.platform === 'linux' ? /^l\d+-[0-9a-f]+$/ : /^t\d+$/);
  const was = (ms) => (born[0] === 'l' ? born.replace(/^l\d+/, 'l1') : `t${Number(born.slice(1)) + ms}`);
  for (const [number, ms] of [[pid, -5000], [stranger.pid, HOUR]]) {
    writeFileSync(file, JSON.stringify({ pid: number, token: `before-${number}`, born: was(ms) }));
    set(ms < 0 ? -11_000 : HOUR);
    const release = takeHomeLock(home, 'count');
    assert.ok(release, `left by an earlier process of that number: ${ms}`);
    release();
    mkdirSync(dir);
    writeFileSync(join(home, '.lock'), `${number}:0123456789ab:${was(ms)}`);
    assert.deepEqual(await started(home, world(ms < 0 ? 'soon' : 'ahead')).done, [0, ''], 'and the lock on config.json');
  }
  assert.deepEqual(worldsOf(home), ['ahead', 'soon']);
});

test('a holder that was ended and that nobody has waited for yet still has its number: its lock is passed over', { skip: process.platform === 'win32' && 'no such state' }, async (t) => {
  const { home } = homeAt(t);
  const code = `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; const home = ${JSON.stringify(home)}; ${slowAt('writeFileSync', 30_000, '(p) => /config\\.json\\.\\d+\\.tmp$/.test(p)')} ${world('cut')}`;
  const parent = spawn('sh', ['-c', '"$0" --input-type=module -e "$1" & echo "pid $!"; exec sleep 60', process.execPath, code], { cwd: root, env: { ...process.env, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  t.after(() => parent.kill('SIGKILL'));
  let said = '';
  await new Promise((ok) => { parent.stdout.on('data', (d) => { said += d; if (/pid \d+/.test(said) && /slow/.test(said)) ok(); }); parent.once('close', ok); });
  const pid = Number(/pid (\d+)/.exec(said)[1]);
  process.kill(pid, 'SIGKILL');
  await sleep(200);
  assert.ok(process.kill(pid, 0), 'its number is still its own');
  assert.equal((await started(home, world('next')).done)[0], 0);
  assert.deepEqual(worldsOf(home), ['next']);
});

test('a memory folder that cannot be written is said as that, never as a pass that is running', (t) => {
  const { home } = homeAt(t), soulDir = soulDirOf(home, SOUL);
  rememberIn(home, SOUL, ['--self', 'Before.']);
  const [code, said] = alone('win32', '(p) => /consolidate/.test(p)', `const { consolidate } = await import(${at('../soul/consolidate.mjs')}); console.log(await said(() => consolidate(${JSON.stringify(soulDir)}, { force: true })));`);
  assert.deepEqual([code, said.slice(0, 5)], [0, 'EPERM'], said);
});

test('a named lock in a folder that cannot be written is refused by name, on Windows too', (t) => {
  const { home } = homeAt(t);
  const [code, said] = alone('win32', '(p) => /locks[\\\\/]./.test(p)', `const { withHomeLock } = await import(${at('./lock.mjs')}); console.log(await said(() => withHomeLock(${JSON.stringify(home)}, 'count', () => 1, { waitMs: 200 })));`);
  assert.equal(code, 0, said);
  assert.match(said, /^home-unreadable /);
});

test('only Windows waits for a lock that is being removed: elsewhere the refusal is a real one, thrown at its first try', () => {
  const tries = (platform) => { let n = 0; assert.throws(() => whileGoing(() => { n++; throw Object.assign(new Error('no'), { code: 'EPERM' }); }, platform), { code: 'EPERM' }); return n; };
  assert.deepEqual([tries('linux'), tries('darwin'), tries('win32')], [1, 1, 15]);
});
