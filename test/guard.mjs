// What a test may see of the computer it runs on: homes and Soul clients in the temporary folder, and no others.
//
// `daemons`, `doctor` and `reap` find every Souls client this computer's user runs, in any home, and read that home's
// files, its credentials among them. A test that ran one read the person's own homes. `tools/test.mjs` loads this file
// (NODE_OPTIONS) into every test process, and it follows into each program a test starts. A test that can reach those
// commands also imports it, itself or with test/home.mjs, for a run by plain `node --test` (test/guard.test.mjs checks):
//
// - a list of the computer's processes comes back without the clients whose home is outside the temporary folder;
// - a file of a home outside it is not opened: the call throws, and is written to the file SOULS_TEST_GUARD names, so
//   the run fails also where the code under test takes an unreadable file for a missing one.
//
// It goes by the paths of Node's file functions, so it does not see everything. Four ways into another home stay open: a
// hard link that is there already (the file has two names, and neither says so), `cp` with `dereference` over a folder
// that holds a link out, a database opened with `node:sqlite`, and a socket by its path (`listen`, `connect`).
//
// And a test file that ends red says how, on stderr (`endsRed` below): Node's report of one that died before its first test
// was told holds its exit code and nothing else.
import child from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { homedir, tmpdir, userInfo } from 'node:os';
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { isMainThread } from 'node:worker_threads';

const { appendFileSync, existsSync, lstatSync, readlinkSync, realpathSync, writeSync } = fs;
const HERE = pathToFileURL(fileURLToPath(import.meta.url)).href, LOG = process.env.SOULS_TEST_GUARD;
const within = (dir, path) => { const r = relative(dir, path); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
/**
 * What the link at `at` says, or null when no link is there. The disk may refuse to say: Windows for a moment, while
 * another process removes the file; macOS of a link nobody may read, which it opens all the same. It is asked again, and
 * when it still does not say, this throws (`unsure`): the path may be a link out.
 */
function leads(at) {
  let last;
  for (const ms of [0, 50]) {
    if (ms) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    try { return lstatSync(at).isSymbolicLink() ? readlinkSync(at) : null; } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; last = e; }
  }
  throw Object.assign(new Error(`the disk was asked twice whether ${at} is a link and did not say (${last.code}), so it is not opened: another program has it or is removing it, or nobody may read it. Let the test wait until that program is done, or run the test file again by itself; a link has to be readable`), { code: last.code, unsure: true });
}
/** macOS has every folder of the person's a second time, under this one, and calls neither a link. */
const once = (path) => (process.platform === 'darwin' ? path.replace(/^\/System\/Volumes\/Data(?=\/)/, '') : path);
/** A path as the disk has it: its nearest folder that exists, resolved, and the rest (on macOS `/tmp` is itself a link). A
 *  link to nothing is where it leads too: a write through it makes the file there. Its words are not folded (see onDisk). */
function real(path, hops = 0) {
  try { return once(realpathSync.native(path)); } catch {
    const up = dirname(path); if (up === path) return path;
    const folder = real(up, hops), at = join(folder, basename(path)), to = hops < 40 ? leads(at) : null;
    return to === null ? at : real(isAbsolute(to) ? to : `${folder}/${to}`, hops + 1);
  }
}
// SOULS_TEST_ROOT: the run's temporary folder. A program a test starts with no TMPDIR has another of its own, `/tmp`.
// One that holds the person's own folder is none (tools/test.mjs refuses to start there).
const ROOT = process.env.SOULS_TEST_ROOT ?? tmpdir(), PERSON = real(userInfo().homedir);
const TMP = [real(ROOT)].filter((dir) => !within(dir, PERSON)), OWN = [...TMP, real(fileURLToPath(new URL('..', import.meta.url)))];
// The person's own homes, by path, for a home may have any name: `~/.souls`, and the one SOULS_HOME named. The runner
// says them in SOULS_TEST_HOMES; a test file run on its own finds them here. That SOULS_HOME is not handed on to a test.
const HOMES = process.env.SOULS_TEST_HOMES ? JSON.parse(process.env.SOULS_TEST_HOMES)
  : [join(PERSON, '.souls'), join(homedir(), '.souls'), process.env.SOULS_HOME].filter(Boolean).map((h) => real(resolve(h))).filter((h) => !TMP.some((dir) => within(dir, h)));
/**
 * Where `path` is when it is no link: in its folder. Asked when the disk names a place outside: on Windows a file that
 * another process removes at that moment (a lock two clients take in turn) can be named somewhere else for that one call.
 * Null for a link. The lock's own folder may be removed in the same moment (Windows then names it, too, under
 * `$Extend\\$Deleted`): it is asked the same way, up to the first folder that is there.
 */
const REMOVED = /[\\/]\$Extend[\\/]\$Deleted[\\/]/;
function inFolder(path) {
  if (basename(path) === '..') return null;
  let folder = onDisk(dirname(path));
  if (REMOVED.test(folder) && dirname(path) !== path) folder = inFolder(dirname(path));
  if (folder === null) return null;
  const at = join(folder, basename(path)); // with no slash at its end, which would look through a link
  return leads(at) === null ? at : null;
}
const persons = (at) => HOMES.some((h) => within(h, at));
if (process.env.SOULS_HOME && persons(real(resolve(process.env.SOULS_HOME)))) delete process.env.SOULS_HOME;
/** Where the disk has `path`, as given: folded first (`resolve`), `link/..` would be this folder, and the disk goes up from where the link leads. */
const onDisk = (path) => real(isAbsolute(path) ? path : `${process.cwd()}/${path}`);
const ownAt = (at) => OWN.some((dir) => within(dir, at)) && !persons(at), own = (path) => { try { return ownAt(onDisk(path)); } catch { return false; } };
if (process.env.WHOLOG && /\.test\.mjs$/.test(process.argv[1] ?? '')) process.env.WHOTEST = basename(process.argv[1]); // TRIAL
const PASSED = { SOULS_TEST_ROOT: ROOT, SOULS_TEST_HOMES: JSON.stringify(HOMES), ...(LOG ? { SOULS_TEST_GUARD: LOG } : {}), ...(process.env.WHOLOG ? { WHOLOG: process.env.WHOLOG, WHOTEST: process.env.WHOTEST ?? '' } : {}) };
const withGuard = (env) => ({ ...PASSED, ...env, NODE_OPTIONS: String(env.NODE_OPTIONS ?? '').includes(HERE) ? env.NODE_OPTIONS : `${env.NODE_OPTIONS ?? ''} --import=${HERE}`.trim() });
Object.assign(process.env, withGuard(process.env)); // for a program started with this process's own environment

/** A process list without the clients of homes outside the temporary folder: `ps` lines, or the Windows table's. */
export function ownRows(text) {
  return String(text).split('\n').filter((line) => {
    const home = /daemon\.mjs"?\s+--home\s+"?(.+?)"?\s+--soul\s/.exec(line)?.[1];
    return !home || own(home);
  }).join('\n');
}
/** A path as text: Node takes one as a file URL or as bytes too. */
const worded = (path) => (path instanceof URL ? (path.protocol === 'file:' ? fileURLToPath(path) : '') : path instanceof Uint8Array ? Buffer.from(path.buffer, path.byteOffset, path.byteLength).toString() : path);
const named = (at) => at.split(/[\\/]/).includes('.souls') || basename(at) === 'credentials.json';
/**
 * Whether `path` is a file or folder of a Souls home that no test made: one of the person's, whatever its name, or any
 * other known by its names. A link counts as where it leads. A home that is not there (`/nowhere`) is none, but for a
 * call that makes the folders on the way itself (`makes`): that one would put it there. Returns where the disk has it, or false.
 */
export function outside(path, makes = false) {
  path = worded(path);
  if (typeof path !== 'string' || !path) return false;
  const led = onDisk(path);
  if (persons(led)) return led;
  if (!(named(resolve(path)) || named(led)) || !(makes || existsSync(dirname(led))) || ownAt(led)) return false;
  const beside = inFolder(path);
  return beside && ownAt(beside) ? false : led;
}

/** A file function's error, given as that function gives its own: thrown, a promise's, a callback's or a stream's. */
function failed(name, of, args, error) {
  if (of === fs.promises || name === 'openAsBlob') return Promise.reject(error);
  if (/^create.*Stream$/.test(name)) return new (name === 'createReadStream' ? Readable : Writable)().destroy(error);
  if (name.endsWith('Sync') || typeof args.at(-1) !== 'function') throw error;
  process.nextTick(args.at(-1), error);
}
function refuse(name, path, led, unsure) {
  const short = (p) => String(p).replaceAll(homedir(), '~'), at = short(path) + (unsure ? `: ${short(unsure.message)}` : String(path) === led ? '' : ` (on the disk ${short(led)})`), test = process.argv[1] ? basename(process.argv[1]) : 'node';
  if (LOG) appendFileSync(LOG, `${test}: ${name} ${at}\n`);
  else process.once('exit', () => { process.exitCode = 1; }); // a test file run on its own: it fails here
  throw Object.assign(new Error(`a test may not open a Souls home outside its temporary folder: ${name} ${at} (test/guard.mjs)`), { code: 'EACCES' });
}
const NAMES = ['open', 'openSync', 'readFile', 'readFileSync', 'readdir', 'readdirSync', 'opendir', 'opendirSync', 'createReadStream', 'createWriteStream',
  'writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'copyFile', 'copyFileSync', 'rename', 'renameSync', 'cp', 'cpSync', 'mkdir', 'mkdirSync', 'mkdtemp', 'mkdtempSync', 'rm', 'rmSync', 'rmdir', 'rmdirSync', 'unlink', 'unlinkSync',
  'link', 'linkSync', 'symlink', 'symlinkSync', 'truncate', 'truncateSync', 'utimes', 'utimesSync', 'lutimes', 'lutimesSync', 'chmod', 'chmodSync',
  'chown', 'chownSync', 'lchown', 'lchownSync', 'openAsBlob', 'mkdtempDisposable', 'mkdtempDisposableSync'];
const TWO = /^(?:copyFile|rename|cp|link)(?:Sync)?$/; // these write to their second path
const SECOND = /^symlink/, MAKES = /^(?:mkdir|cp)(?:Sync)?$/; // a link's first path is only what it says; these two make the folders on the way
for (const of of [fs, fs.promises]) for (const name of NAMES) {
  const was = of[name];
  if (typeof was !== 'function') continue;
  of[name] = Object.assign(function (path, ...rest) {
    for (const p of SECOND.test(name) ? [rest[0]] : TWO.test(name) ? [path, rest[0]] : [path]) {
      let led, unsure;
      try { led = outside(p, MAKES.test(name)); } catch (e) { if (!e.unsure) throw e; unsure = e; }
      // the disk does not say, and no home by its name: not opened, and no fault of the test's
      if (unsure && ![named, persons].some((is) => is(resolve(String(worded(p)))))) return failed(name, of, rest, unsure);
      if (led || unsure) refuse(name, worded(p), led, unsure);
    }
    return was.call(this, path, ...rest);
  }, was);
}

/** The arguments of a call that starts a program, its own environment, when it gives one, carrying this guard too. */
function carried(args) {
  return args.map((a) => (a && typeof a === 'object' && !Array.isArray(a) && a.env ? { ...a, env: withGuard(a.env) } : a));
}
const lists = (file, args) => /^(ps|powershell(\.exe)?)$/i.test(basename(String(file))) && Array.isArray(args) && !args.includes('-p');
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'exec', 'execSync', 'fork']) {
  const was = child[name];
  child[name] = function (...args) {
    const got = was.apply(this, carried(args));
    if (name !== 'execFileSync' || !lists(args[0], args[1])) return got;
    return Buffer.isBuffer(got) ? Buffer.from(ownRows(got)) : got === null ? got : ownRows(got);
  };
  if (was[promisify.custom]) child[name][promisify.custom] = (...args) => was[promisify.custom](...carried(args));
}
syncBuiltinESMExports();

/** A test file's last word when it ends with a code that is not 0: the code, when, what was still open, and who called
 *  `process.exit`, if anyone did. A red file with no such word was ended from outside, or crashed below JavaScript. */
if (/\.test\.mjs$/.test(process.argv[1] ?? '')) {
  const exit = process.exit;
  let by = 'nobody called process.exit';
  process.exit = function (code) { by = String(new Error('process.exit was called').stack); return exit.call(process, code); };
  const endsRed = (code) => {
    code = process.exitCode ?? code;
    if (code) try { writeSync(2, `${basename(process.argv[1])} ended with code ${code} after ${Math.round(performance.now())} ms; open: ${process.getActiveResourcesInfo().join(', ') || 'nothing'}; ${by}\n`); } catch { /* nobody reads it */ }
  };
  process.on('exit', endsRed);
  // Its limit: Node's own `--test-timeout` ends a test and leaves the file waiting for what the test had opened.
  const most = Number(process.env.SOULS_TEST_MINUTES);
  if (LOG && most && isMainThread) {
    appendFileSync(`${LOG}.files`, `${process.pid} ${Date.now()}\n`);
    process.on('exit', () => { try { appendFileSync(`${LOG}.files`, `${process.pid} ended\n`); } catch { /* the run is over */ } });
    setTimeout(() => { try { writeSync(2, `${basename(process.argv[1])} took longer than ${most} minutes and is ended (tools/test.mjs, LIMIT)\n`); } catch { /* nobody reads it */ } exit.call(process, 1); }, most * 60_000).unref();
  }
  setImmediate(() => { process.off('exit', endsRed); process.on('exit', endsRed); }).unref(); // after the test runner's own, which sets the code
}

// TRIAL (never to land): who starts, ends and kills whom
if (process.env.WHOLOG && isMainThread) {
  const say = (...w) => { try { appendFileSync(process.env.WHOLOG, `${Date.now()} ${process.pid} ${process.env.WHOTEST || '-'} ${w.join(' ').replace(/\s+/g, ' ').slice(0, 700)}\n`); } catch { /* none */ } };
  globalThis.__who = say;
  say('START', process.ppid, process.argv.slice(1).map((a) => a.split(/[\\/]/).slice(-4).join('/')).join(' '));
  process.on('exit', (code) => say('EXIT', code));
  process.on('uncaughtExceptionMonitor', (e) => say('THROWN', e?.stack ?? e));
  const kill = process.kill;
  process.kill = function (pid, sig) { if (sig !== 0) say('KILL', pid, sig, new Error().stack.split('\n').slice(2, 5).map((l) => l.trim().split(/[\\/]/).slice(-2).join('/')).join(' < ')); return kill.call(process, pid, sig); };
  const P = child.ChildProcess.prototype, was = P.spawn, wasKill = P.kill;
  P.spawn = function (o) { const r = was.call(this, o), pid = this.pid; this.once('exit', (c, sig) => say('GONE', pid, String(c), String(sig), (o.args ?? []).map((a) => String(a).split(/[\\/]/).slice(-3).join('/')).join(' ').slice(0, 300))); return r; };
  P.kill = function (sig) { say('HANDLEKILL', this.pid, sig, `ended ${this.exitCode}`); return wasKill.call(this, sig); };
  // shared things: pipes and ports, folders removed or renamed, the clock
  const nets = await import('node:net'), last = (x) => String(x).split(/[\\/]/).slice(-5).join('/');
  const where = (args) => { let a = args[0]; if (Array.isArray(a)) a = a[0]; return typeof a === 'object' && a ? a.path ?? `port ${a.port}` : typeof a === 'number' ? `port ${a}` : a; };
  const listen = nets.Server.prototype.listen, connect = nets.Socket.prototype.connect;
  nets.Server.prototype.listen = function (...a) { say('LISTEN', last(where(a))); this.once('close', () => say('UNLISTEN', last(where(a)))); return listen.apply(this, a); };
  nets.Socket.prototype.connect = function (...a) { const at = where(a); if (/souls-/.test(String(at))) say('CONNECT', last(at)); return connect.apply(this, a); };
  for (const of of [fs, fs.promises]) for (const n of ['rm', 'rmSync', 'rmdir', 'rmdirSync', 'rename', 'renameSync']) { const f = of[n]; if (typeof f !== 'function') continue; of[n] = Object.assign(function (at, ...r) { if (!/^rename/.test(n) || !/\.(tmp|json|jsonl)$/.test(String(at))) say(/^rename/.test(n) ? 'MOVE' : 'REMOVE', last(at)); return f.call(this, at, ...r); }, f); }
  const c0 = Date.now() - performance.now(); let drift = 0; setInterval(() => { const d = Math.round(Date.now() - performance.now() - c0); if (Math.abs(d - drift) > 100) { say('CLOCK', 'jumped', d - drift); drift = d; } }, 250).unref();
  for (const f of ['execFileSync', 'execFile', 'spawnSync', 'execSync']) { const fn = child[f]; const w = function (cmd, ...a) { if (/taskkill|Stop-Process/i.test(`${cmd} ${JSON.stringify(a[0] ?? '')}`)) say('TASKKILL', cmd, JSON.stringify(a[0])); return fn.call(this, cmd, ...a); }; child[f] = Object.assign(w, fn); if (fn[promisify.custom]) w[promisify.custom] = fn[promisify.custom]; }
  syncBuiltinESMExports();
}
