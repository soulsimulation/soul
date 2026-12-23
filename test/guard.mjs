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
import child from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const { appendFileSync, existsSync, realpathSync } = fs;
// SOULS_TEST_ROOT: the run's temporary folder. A program a test starts with no TMPDIR has another of its own, `/tmp`.
const HERE = pathToFileURL(fileURLToPath(import.meta.url)).href, LOG = process.env.SOULS_TEST_GUARD, ROOT = process.env.SOULS_TEST_ROOT ?? tmpdir();
const within = (dir, path) => { const r = relative(dir, path); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
/** A path as the disk has it: its nearest folder that exists, resolved, and the rest (on macOS `/tmp` is itself a link). */
function real(path) { try { return realpathSync.native(path); } catch { const up = dirname(path); return up === path ? path : join(real(up), basename(path)); } }
const OWN = [ROOT, fileURLToPath(new URL('..', import.meta.url))].map(real);
const own = (path) => { const at = real(resolve(path)); return OWN.some((dir) => within(dir, at)); };

/** A process list without the clients of homes outside the temporary folder: `ps` lines, or the Windows table's. */
export function ownRows(text) {
  return String(text).split('\n').filter((line) => {
    const home = /daemon\.mjs"?\s+--home\s+"?(.+?)"?\s+--soul\s/.exec(line)?.[1];
    return !home || own(home);
  }).join('\n');
}
/** Whether `path` is a file or folder of a Souls home that no test made. A home that is not there (`/nowhere`) is none. */
export function outside(path) {
  if (path instanceof URL) path = path.protocol === 'file:' ? fileURLToPath(path) : '';
  if (Buffer.isBuffer(path)) path = String(path);
  if (typeof path !== 'string' || !path) return false;
  const at = resolve(path);
  return (at.split(/[\\/]/).includes('.souls') || basename(at) === 'credentials.json') && existsSync(dirname(at)) && !own(at);
}

function refuse(name, path) {
  const at = String(path).replace(homedir(), '~'), test = process.argv[1] ? basename(process.argv[1]) : 'node';
  if (LOG) appendFileSync(LOG, `${test}: ${name} ${at}\n`);
  else process.once('exit', () => { process.exitCode = 1; }); // a test file run on its own: it fails here
  throw Object.assign(new Error(`a test may not open a Souls home outside its temporary folder: ${name} ${at} (test/guard.mjs)`), { code: 'EACCES' });
}
const NAMES = ['open', 'openSync', 'readFile', 'readFileSync', 'readdir', 'readdirSync', 'opendir', 'opendirSync', 'createReadStream', 'createWriteStream',
  'writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'copyFile', 'copyFileSync', 'rename', 'renameSync', 'rm', 'rmSync', 'unlink', 'unlinkSync'];
for (const of of [fs, fs.promises]) for (const name of NAMES) {
  const was = of[name];
  if (typeof was !== 'function') continue;
  of[name] = Object.assign(function (path, ...rest) { if (outside(path)) refuse(name, path); return was.call(this, path, ...rest); }, was);
}

/** The arguments of a call that starts a program, its own environment, when it gives one, carrying this guard too. */
function carried(args) {
  return args.map((a) => {
    if (!a || typeof a !== 'object' || Array.isArray(a) || !a.env || String(a.env.NODE_OPTIONS ?? '').includes(HERE)) return a;
    return { ...a, env: { ...a.env, NODE_OPTIONS: `${a.env.NODE_OPTIONS ?? ''} --import=${HERE}`.trim(), SOULS_TEST_ROOT: a.env.SOULS_TEST_ROOT ?? ROOT, ...(LOG && !a.env.SOULS_TEST_GUARD ? { SOULS_TEST_GUARD: LOG } : {}) } };
  });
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
