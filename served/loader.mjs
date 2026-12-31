// The served client's loader (Engine v2 R17, #2818): the tail of soul.mjs. build.mjs writes VERSION, LINE, NODE (the oldest
// Node it runs on), ENTRY (the thin command's path), DIGEST and FILES (the client's modules by repo-relative path, in a
// comment inside it) above it; not run on its own.
//
// - soulsimulation#8100: an older Node is refused first, before anything is read, written or fetched: one line, the
//   start page's sentence and the version found, exit 1. Nobody presses Approve and then fails.
// - The home, one order for every command, the adding ones too (souls#6415, ending 0.133 Q2): `--home <path>`, else
//   SOULS_HOME, else the nearest .souls folder that exists upward from the working folder to the user's home folder,
//   else this copy's own home: the folder it is in when that is a `.souls` (souls#8099: `~/.souls/soul.mjs` is the client
//   and `~/.souls` its home, one folder), a home's `.souls/bin/eden.mjs`, that home, else the `.souls` beside it. The
//   command it runs, or the copy it hands off to, is given that home as SOULS_HOME. A new home, or the client's own folder
//   the first time (`curl --create-dirs` made it), gets a `.gitignore` of everything and mode 700. A new home beside this
//   copy in a folder named `souls` in any case that is the person's own (another name on the disk, or anything in it but
//   the client) is refused `home-folder-taken` (souls#7061).
// - SOULS_COMMAND is the words the agent typed before a command, and every command the client prints starts with them:
//   `node ~/.souls/soul.mjs` for the copy at `~/.souls/soul.mjs`, else `node <its path from the working folder>` when it is
//   inside it, else `node <its full path>` (souls#6415). Set by the first copy that runs and kept by what it hands off to.
// - The first `pair` in a home checks this copy against the world's `/v1/config`: the same version with another SHA-256
//   is refused `client-hash-differs` before anything is installed (a cut or changed download).
// - A copy that is not the home's `.souls/bin/eden.mjs` hands off to that one, its arguments unchanged, unless this
//   copy is newer (docs/architecture/api.md, "Soul client upgrade", frozen). An installed client of the earlier line
//   (2.36.x, no `const FILES = ` line) is older whatever its number: nothing is handed to it, and `upgrade` replaces it.
//   So every name of the folder's copy (soul.mjs, and eden.mjs or souls.mjs before K37) runs the one client in use. A copy
//   that is that client byte for byte runs the command itself (soulsimulation#11473).
// - A folder that has its client only under an earlier name gets `soul.mjs`, the name every message gives (K37).
// - The modules are unpacked once into `.souls/bin/client/<version>-<digest>/`, so the daemon and the pairing start from files,
//   as they do in the repository. The command has their names and the text this file carries (`own`).
// - souls#7088: `pair <world url>` run by a copy newer than the home's client (the start page's line run again, its
//   fetch a later client) first upgrades the home in place, as `upgrade` does, then runs in the home's client: it never
//   runs the copy downloaded or installs a second client; an upgrade that fails stops the command with why.
// - `pair <world url>` (the url anywhere after `pair`) in a home with no client first installs it (`../src/upgrade/served.mjs`): the world's address
//   becomes the home's one trusted site, and the client, the skill and the daemon's library are fetched from it, each
//   checked by length and hash before anything is written. A command whose version has no library yet fetches it.
//   `cast up` installs the same way from its world (`--world`, else the cast file's), souls#6841.
// - `upgrade`: a newer client from that site (served.mjs), then R18's `main` (`../src/upgrade/upgrade.mjs`), which
//   brings the home's Souls of the former client across. Run by a copy over a home whose client is of another line
//   (0.15x), it does not hand off: it moves the home to what its site serves (souls#6898); `upgrade --rollback`: R18's `main`, then the daemons hand over.
//   `ok` is the client step's: a Soul that could not cross is reported on its own, under `home.souls`.
//   `upgrade --from [<folder>]`: a `soul` release unpacked on this machine (this copy's folder when none is named),
//   checked and installed into a home that has a client already, before a world serves it (served.mjs installFrom).
// - `god <verb> ...` runs the creator's command (`../src/creator/souls-god.mjs`); `god pair <world url> --creator
//   <grant>` in a home with no client first installs it, as `pair` does.
// - `version` prints this copy's version and, with no daemon, served.mjs `versionReport`: `{local, served, skill,
//   copies, latest, behind}` from what the site serves now (asked afresh) and the skill's copies beside the home.

import { createHash } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import nodeModule from 'node:module'; // whole: an older Node has no `registerHooks`, and is told so below
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const say = (v) => process.stdout.write(JSON.stringify(v) + '\n');

// soulsimulation#8100: the oldest Node is package.json's `engines` (NODE); said whole before the exit (a pipe on macOS is
// written later).
const older = (have, least) => { const [a, b] = have.split('.').map(Number), [x, y] = least.split('.').map(Number); return a < x || (a === x && b < y); };
if (older(process.versions.node, NODE)) {
  const line = { ok: false, code: 'node-too-old', say: `Needs Node ${NODE} or newer (nodejs.org). This computer has Node ${process.versions.node}.` };
  await new Promise((done) => process.stdout.write(JSON.stringify(line) + '\n', done));
  process.exit(1);
}
/** The files this copy carries, from the text of FILES as Node read it: only a first command of a version needs them. Never
 *  from the disk: an upgrade may have put another client there since, whose files would then stand under this one's name. */
function carried() {
  const text = String(FILES);
  return text.slice(text.indexOf('/*') + 2, text.lastIndexOf('*/'));
}
const packed = () => JSON.parse(carried());
const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

// souls#6415: one order for every command. Past the nearest `.souls` upward (every home that exists keeps working), this
// copy's own home: `~/.souls/soul.mjs` finds `~/.souls` from any folder (souls#8099); a home's own client, that home.
const self = fileURLToPath(import.meta.url);
function besideHome() {
  const here = real(self);
  if (here.endsWith(`${sep}${join('.souls', 'bin', 'eden.mjs')}`)) return dirname(dirname(here));
  // `~/.souls` a link to another folder: still that one folder, as the walk up from the person's folders finds it
  if (here === real(join(homedir(), '.souls', 'soul.mjs'))) return join(homedir(), '.souls');
  // the earlier copy `~/souls/soul.mjs` once its home has moved: the person's one home, never a new one beside it
  if (here === real(join(homedir(), 'souls', 'soul.mjs')) && !existsSync(join(homedir(), 'souls', '.souls')) && existsSync(join(homedir(), '.souls'))) return join(homedir(), '.souls');
  return basename(dirname(here)) === '.souls' ? dirname(here) : join(dirname(here), '.souls');
}
function findHome(argv) {
  const k = argv.indexOf('--home');
  if (k >= 0 && argv[k + 1]) return resolve(argv[k + 1]);
  if (process.env.SOULS_HOME) return resolve(process.env.SOULS_HOME);
  found = true;
  const start = real(process.cwd()), stop = real(homedir());
  // the nearest `.souls` that exists, a home or one still pairing: never past it to a parent folder's
  for (let dir = start; ; dir = dirname(dir)) {
    const h = join(dir, '.souls');
    if (existsSync(h)) return h;
    if (dir === stop || dirname(dir) === dir) { beside = true; return besideHome(); }
  }
}
let beside = false, found = false; // `found`: by the walk or beside this copy, not named by --home or SOULS_HOME

// souls#7061: on a disk that ignores case (macOS's by default) `~/souls` is any folder of that name the person keeps
// (`Souls`, a game library, a checkout). A new home beside this copy is made only in a `souls` folder that is the
// client's: one named `souls` exactly, holding nothing but the client under its names and the check file the world
// serves beside each (`soul.mjs.sha256`, souls#8052). Any other is refused, before anything is written, with the folder
// as the person sees it. A folder with a `.souls` already is a home and is kept.
const CLIENT_FILES = /^(?:soul|eden|souls)\.mjs(?:\.sha256)?$|^\.soul\.mjs\.\d+\.tmp$|^\.DS_Store$/;
function theirFolder(folder) {
  const name = basename(folder);
  if (name.toLowerCase() !== 'souls') return null;
  let names, inside;
  try { names = readdirSync(dirname(folder)); inside = readdirSync(folder); } catch { return null; }
  // its name on the disk: the entry its parent lists, `souls` itself when there is one
  const onDisk = names.includes(name) ? name : names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? name;
  if (onDisk === 'souls' && inside.every((n) => CLIENT_FILES.test(n))) return null;
  const shown = (n) => dirname(folder) === real(homedir()) ? ['~', n].join('/') : join(dirname(folder), n);
  return { code: 'home-folder-taken', detail: `${shown(onDisk)} is a folder of your own, not the Soul client's, so it writes nothing in it: move soul.mjs out of it into ${shown('.souls')}, and run it from there.` };
}

const num = (v) => v.split('.').map(Number);
const newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/** The lines a client says itself with. They stand before its files: all 9 MB are read only of one that has none in its first lines. */
function top(file) {
  const fd = openSync(file, 'r');
  try {
    const b = Buffer.alloc(2048), text = b.toString('utf8', 0, readSync(fd, b, 0, b.length, 0));
    return /^const FILES = /m.test(text) ? text : readFileSync(file, 'utf8');
  } finally { closeSync(fd); }
}
// The version of an installed served client; none for a client of the earlier line, which no served copy hands off to.
const versionIn = (file) => { try { const t = top(file); return /^const FILES = /m.test(t) ? /^const VERSION = "(\d+\.\d+\.\d+)";$/m.exec(t)?.[1] : undefined; } catch { return undefined; } };

const home = findHome(process.argv.slice(2));
// `--home <path>` is taken here: what runs next is given the home as SOULS_HOME, its words without it (0.133 Q2)
const at = process.argv.indexOf('--home', 2);
if (at >= 0 && process.argv[at + 1]) process.argv.splice(at, 2);
const args = process.argv.slice(2);
process.env.SOULS_HOME = home;
const taken = beside && !existsSync(home) && theirFolder(dirname(home));
if (taken) {
  // said whole before the exit: a pipe on macOS is written later
  await new Promise((done) => process.stdout.write(JSON.stringify({ ok: false, ...taken }) + '\n', done));
  process.exit(1);
}
// soulsimulation#10892: a home this computer refuses to write: one line and exit 1, never Node's bare error. In a folder that is
// this user's own to write it is an app's sandbox: the question itself is in files this copy has yet to unpack, so the start
// page is named, and no word is said of rights. Not on Windows, whose codes mean a file held as well.
async function noFolder(e) {
  if (process.platform === 'win32' || !['EPERM', 'EACCES', 'EROFS'].includes(e.code)) throw e;
  let ours = false;
  try {
    let folder = home;
    while (!existsSync(folder) && dirname(folder) !== folder) folder = dirname(folder);
    const s = statSync(folder);
    ours = s.isDirectory() && s.uid === process.getuid() && (s.mode & 0o300) === 0o300;
  } catch { /* not known: the folder's own fault, as before */ }
  const why = `the Soul client cannot write in its folder, ${home} (${e.code}). Nothing was sent. `;
  // a world's builder has no such question on its page
  const ask = args[0] === 'god' ? 'ask your owner whether `soul.mjs` may run outside it, to build in the world they named, where your app no longer limits what it can read, change or reach on this computer, with a background part that stays when this chat is closed, until they say "quit"' : 'put the world\'s start page\'s question for it to your owner';
  const line = ours ? { ok: false, code: 'client-blocked', detail: `${why}Your app's sandbox does that: ${ask}, and wait` }
    : { ok: false, code: 'home-unreadable', detail: `${why}Make that folder one you can write to, then run the same command again` };
  await new Promise((done) => process.stdout.write(JSON.stringify(line) + '\n', done));
  process.exit(1);
}
// souls#8099: the folder this copy was fetched into is its home (`~/.souls`), made by the fetch with the shell's mode:
// found, not named (--home, SOULS_HOME), and holding nothing yet but the client. Any other folder is kept as it is.
const ownFolder = found && existsSync(home) && real(dirname(self)) === real(home) && !existsSync(join(home, '.gitignore'))
  && readdirSync(home).every((n) => CLIENT_FILES.test(n));
if (!existsSync(home) || ownFolder) try {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (ownFolder) try { chmodSync(home, 0o700); } catch { /* a folder the person keeps another way */ }
  writeFileSync(join(home, '.gitignore'), "# A Souls home: its credentials and its Souls' own files. Never committed.\n*\n");
} catch (e) { await noFolder(e); }
const installed = join(home, 'bin', 'eden.mjs');

// souls#6415: the words that run this client, as the agent typed them; the home's own client, run by a copy of an earlier
// client that set none, names the copy beside the home when there is one.
// A path is written with `/` on every platform (Node takes it on Windows; Git Bash reads `\` as an escape), and in single
// quotes when it holds anything a shell would read.
function commandFor(file) {
  const f = real(file);
  if (f === real(join(homedir(), '.souls', 'soul.mjs'))) return 'node ~/.souls/soul.mjs';
  const rel = relative(real(process.cwd()), f);
  const p = (rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : f).split(sep).join('/');
  return `node ${/^[\w./:@%+=,-][\w./:@%+=,~-]*$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`}`;
}
if (real(self) !== real(installed)) process.env.SOULS_COMMAND = commandFor(self);
else if (!process.env.SOULS_COMMAND) {
  // the copy in the home's own folder (`~/.souls/soul.mjs`), else the one beside it (a home of an earlier layout)
  const copy = [join(home, 'soul.mjs'), home.endsWith(`${sep}.souls`) && join(dirname(home), 'soul.mjs')].find((f) => f && existsSync(f));
  process.env.SOULS_COMMAND = commandFor(copy ?? self);
}

const theirs = real(self) !== real(installed) && versionIn(installed);
// 5 Dec: numbers are compared within a line (LINE, build.mjs): an installed client of another line is the home's
// choice and this copy hands off to it. `upgrade --from` installs this copy's release whatever the numbers say.
const lineIn = (file) => { try { return /^const LINE = "([a-z][a-z0-9-]*)";$/m.exec(top(file))?.[1] ?? null; } catch { return null; } };
// souls#6898: and `upgrade` run by this copy over a home whose client is of another line (a souls-tree build, 0.15x; the
// 2.36 client is never handed to) moves the home to what its site serves: the old client's own `upgrade` compares
// numbers and never takes a lower one. Its rollback is the home's client's, as before.
const crossLine = args[0] === 'upgrade' && !args.includes('--rollback') && lineIn(installed) !== LINE;
const explicit = args[0] === 'upgrade' && (args.includes('--from') || crossLine);
// souls#6423: the hand-off runs the home's client in this process, with the words it would have been started with, so a
// stop sent to the command reaches the command. What it does decides the exit; nothing of this copy runs after it.
// A home's client that is this very file, byte for byte, its modules unpacked, would do what this copy does: Node reads the 9 MB
// once. `upgrade` is the home's client's all the same: it writes over the copy that runs it.
const root = join(home, 'bin', 'client', `${VERSION}-${DIGEST}`);
const whole = () => existsSync(join(root, '.whole'));
const same = () => { try { return theirs === VERSION && args[0] !== 'upgrade' && whole() && readFileSync(installed).equals(readFileSync(self)); } catch { return false; } };
const handOff = theirs && !explicit && (lineIn(installed) !== LINE || !newer(VERSION, theirs)) && !same();
async function handTo(file) {
  process.argv.splice(1, Infinity, file, ...args);
  try { await import(pathToFileURL(file).href); } catch (e) { await refused(e); }
}

// K37 (#6088): the client's name is soul.mjs, and what it says to run names that file. A folder that holds its home's
// client only under an earlier name (eden.mjs, souls.mjs), as every released client left it, gets soul.mjs beside it
// once: this copy, written whole. The earlier file is left as it is; it hands off to the home's client as before.
const isClient = (file) => { try { return /^const VERSION = "\d+\.\d+\.\d+";$/m.test(readFileSync(file, 'utf8')); } catch { return false; } };
const folder = home.endsWith(`${sep}.souls`) ? dirname(home) : null;
if (!handOff && folder && !existsSync(join(folder, 'soul.mjs')) && ['eden.mjs', 'souls.mjs'].some((n) => isClient(join(folder, n)))) {
  const tmp = join(folder, `.soul.mjs.${process.pid}.tmp`);
  try { writeFileSync(tmp, readFileSync(self), { mode: 0o755 }); renameSync(tmp, join(folder, 'soul.mjs')); } catch { rmSync(tmp, { force: true }); }
}

// Unpacked once per version; a half-written folder is never used. #6344: commands started together each unpack into
// their own folder and rename it in; a tree with its `.whole` is never removed, so the loser drops its own copy and
// uses the winner's. A folder there without `.whole` (damaged by hand: this code renames only whole trees in) is
// moved aside by a rename, the new tree renamed in, then the one moved aside removed.
if (!handOff && !whole()) try {
  const tmp = `${root}.${process.pid}.tmp`, bad = `${root}.${process.pid}.bad`;
  rmSync(tmp, { recursive: true, force: true });
  for (const [f, text] of Object.entries(packed())) {
    mkdirSync(dirname(join(tmp, f)), { recursive: true, mode: 0o700 });
    writeFileSync(join(tmp, f), text);
  }
  writeFileSync(join(tmp, '.whole'), '');
  try { renameSync(tmp, root); } catch {
    if (!whole()) {
      try {
        renameSync(root, bad);
        // Another command put its whole tree in between the look and the move: it goes back, untouched.
        renameSync(existsSync(join(bad, '.whole')) ? bad : tmp, root);
      } catch (again) { if (!whole()) { rmSync(tmp, { recursive: true, force: true }); throw again; } }
    }
    rmSync(tmp, { recursive: true, force: true });
    rmSync(bad, { recursive: true, force: true });
  }
} catch (e) { await noFolder(e); }

// What Node makes of the modules is kept beside them, so that a command need not make it again: Node takes it only for the same
// text and the same Node, and it goes with its version's folder. Its owner alone may write there, as in the modules' own folders.
// Where nothing can be kept, a command takes longer, nothing else.
if (!handOff) {
  const kept = join(root, '.compiled');
  try { mkdirSync(kept, { mode: 0o700 }); } catch { /* there already, or nothing can be kept */ }
  nodeModule.enableCompileCache?.(kept);
  own(pathToFileURL(real(root)).href + '/');
}

/** A command is about 200 modules, and Node asks the disk several times where each is, then opens it. `./x.mjs` in an unpacked
 *  tree, whole and without links, is where its import says; and the text of each module is in this file (AT), which Node has
 *  read already: a command runs what its own file carries. Every other import as before. */
function own(tree) {
  const text = carried(), at = (url) => (url.startsWith(tree) ? AT[url.slice(tree.length).split('?')[0]] : undefined);
  nodeModule.registerHooks?.({
    resolve(name, context, next) {
      if (name.endsWith('.mjs') && name.startsWith('.') && context.parentURL?.startsWith(tree)) {
        const { href: url } = new URL(name, context.parentURL);
        if (at(url)) return { url, format: 'module', shortCircuit: true };
      }
      return next(name, context);
    },
    load(url, context, next) {
      const k = context.format === 'module' && at(url);
      return k ? { format: 'module', source: JSON.parse(text.slice(k[0], k[0] + k[1])), shortCircuit: true } : next(url, context);
    },
  });
}

/** `cast up`'s world (souls#6841): `--world <url>`, else the cast file's `world` (a file that is not there or not a cast
 *  names none; the command itself says what is wrong with it). */
function castWorld(words) {
  const url = (w) => (typeof w === 'string' && /^https?:\/\//.test(w) ? w : undefined);
  const k = words.indexOf('--world');
  if (k >= 0) return url(words[k + 1]);
  const file = words.find((w, i) => !w.startsWith('--') && !(i > 0 && words[i - 1].startsWith('--')));
  try { return url(JSON.parse(readFileSync(resolve(file), 'utf8')).world); } catch { return undefined; }
}
/** The owner's question for `cast up`'s file, or an example; a Soul's own where it is no cast. */
async function castQuestion(words, from) {
  try {
    const { castAsk, castUpArgs, readCast } = await from('src/home/cast-up.mjs'), { file, world } = castUpArgs(words);
    const cast = readCast(existsSync(file) ? readFileSync(file, 'utf8') : file, { world });
    return { ask: () => castAsk(home, cast) };
  } catch { return {}; }
}

const served = () => import(pathToFileURL(join(root, 'src/upgrade/served.mjs')).href);
const crossing = () => import(pathToFileURL(join(root, 'src/upgrade/upgrade.mjs')).href);
// #6073: a failure that `doctor` can explain names it.
const hinted = async (v) => { try { return (await import(pathToFileURL(join(root, 'src/home/doctor.mjs')).href)).withDoctor(v, home); } catch { return v; } };
const refused = async (e) => { say(await hinted({ ok: false, code: e.code ?? 'failed', detail: String(e.message ?? e).slice(0, 300), ...(typeof e.ask === 'string' ? { ask: e.ask } : {}) })); process.exitCode = 1; };
const env = { ...process.env, SOULS_HOME: home };

if (handOff) await handTo(installed);
else if (args[0] === 'version') {
  let report = {};
  try { report = await (await served()).versionReport({ home, version: VERSION }); } catch { /* the version alone */ }
  say({ ok: true, version: VERSION, ...report });
}
else if (args[0] === 'upgrade') {
  try {
    const u = await served(), { main } = await crossing();
    if (args.includes('--rollback')) say(await u.rollback({ home, main, running: self }));
    else if (args.includes('--from')) {
      // A `soul` release unpacked here, installed before any world serves it; the folder is the one named, else this copy's.
      const k = args.indexOf('--from'), dir = args[k + 1] && !args[k + 1].startsWith('--') ? resolve(args[k + 1]) : dirname(self);
      say({ ok: true, ...await u.installFrom({ home, dir }) });
    } else {
      // The newer client from the home's site, then R18's step: the Souls of the former client come across.
      // The client step decides `ok`; the Souls' step answers for itself, each Soul that could not cross on its own.
      const bundle = await u.upgradeBundle({ home, version: VERSION });
      const across = await main([], { env }).catch((e) => hinted({ ok: false, code: e.code ?? 'failed', detail: String(e.message ?? e).slice(0, 300) }));
      say({ ok: true, ...bundle, home: across });
    }
  } catch (e) { await refused(e); }
} else {
  // `god <verb> ...`: the creator's command (souls-god.mjs, G7) from the same files, for a world's creator.
  const god = args[0] === 'god', rest = god ? args.slice(1) : args;
  let ready = true;
  // The world's address is the word after `pair` that is a url: `pair --wait` (N13) names none and installs nothing.
  // souls#6841: `cast up` names its world too, so it installs as `pair` does (else its Souls' clients had no library).
  const site = rest[0] === 'pair' ? rest.slice(1).find((w) => /^https?:\/\//.test(w)) : rest[0] === 'cast' && rest[1] === 'up' ? castWorld(rest.slice(2)) : undefined;
  if (site) {
    let got = null;
    // souls#6415: this copy is checked against what the world serves before anything is installed.
    const mine = { version: VERSION, sha256: createHash('sha256').update(readFileSync(self)).digest('hex') };
    try { got = await (await served()).firstInstall({ home, url: site, mine }); } catch (e) {
      // soulsimulation#10892: kept by an app's sandbox, it answers with the owner's question, not "check your connection"
      const n = rest.indexOf('--name'), from = (f) => import(pathToFileURL(join(root, f)).href);
      const who = god ? { builds: true } : rest[0] === 'cast' ? await castQuestion(rest.slice(2), from) : n > 0 ? { name: rest[n + 1] } : {};
      await refused(await (await from('src/pair/kept-out.mjs')).keptOut(e, { home, url: site, ...who }));
      ready = false;
    }
    // souls#7088: the start page's line run again on a home that has a client (this copy, just fetched, is newer than
    // the home's): an upgrade in place, the one `upgrade` makes (checked against the home's world), before the command;
    // never a second install. The command then runs in the home's client, the one checked, never this downloaded copy:
    // a failed upgrade stops here, saying why, the home on its client and no Soul's process started by this copy.
    if (ready && got === null && theirs && lineIn(installed) === LINE && newer(VERSION, theirs)) {
      try { await (await served()).upgradeBundle({ home, version: theirs }); } catch (e) {
        // souls#7103: and this copy, never checked against the world, is put back with the home's checked client (what
        // `doctor --fix` does), so no later command runs it: a newer copy never hands off.
        const tmp = join(dirname(self), `.${basename(self)}.${process.pid}.tmp`);
        try { writeFileSync(tmp, readFileSync(installed), { mode: 0o755 }); renameSync(tmp, self); } catch { rmSync(tmp, { force: true }); }
        await refused({ code: 'upgrade-failed', message: `this copy of the client is ${VERSION}, newer than the home's ${theirs}; the home and this copy stay on ${theirs} and nothing was started: run the command again later. Installing ${VERSION} failed: ${String(e.message ?? e).startsWith(e.code ?? '\0') ? '' : `${e.code ?? 'failed'}: `}${String(e.message ?? e).slice(0, 240)}` });
        ready = false;
      }
      if (ready && !readFileSync(installed).equals(readFileSync(self))) { await handTo(installed); ready = false; }
    }
    // #6304: a first install of another version than this copy removes this copy's unpacked files: the home's new
    // client, the world's, runs the command instead.
    if (got && got.client !== VERSION && existsSync(installed)) { await handTo(installed); ready = false; }
  }
  if (ready) {
    // The daemon's library for this version: kept, else fetched by hash from the home's site.
    const lib = await (await served()).libFor(home, VERSION).catch(() => null);
    if (lib && !process.env.SOULS_REPLICA_PKG) process.env.SOULS_REPLICA_PKG = join(home, 'bin', 'lib', lib);
    // The command runs when it is the script named; a module's own path has its symlinks resolved (/tmp, /var).
    process.argv[1] = real(join(root, god ? 'src/creator/souls-god.mjs' : ENTRY));
    if (god) process.argv.splice(2, 1);
    // souls#7088: a listener that moves to another client imports this file with a query of its own; the command takes
    // it too, so a client this process ran before (a rollback, a revert) runs afresh, not from Node's module cache.
    await import(pathToFileURL(process.argv[1]).href + new URL(import.meta.url).search);
  }
}
