// souls#6570: a person has one Souls home on a machine, the `.souls` beside the client file they ran (`~/.souls`).
// Any other home is an older one: it is left alone and keeps working. `doctor` names it (`home-elsewhere`, never a
// fault), and `import <folder>` moves its Souls into the person's home, on the owner's yes (`--yes`).
//
// An older home is found three ways: it is the home this command uses (a chat in its folder); a Soul's background
// process runs from it (the process table names each process's home); or a command ran in it since the person's home
// existed (`other-homes.json` in the person's home: folder names only, each written once).
//
// Each Soul moves by the proven path, one at a time: `exportSoul` from the older home into `<person's folder>/.moving/<id>`
// (which stops its background process first), then `importSoul` from there. Both verify every file and the credentials
// on both sides and remove the source only after the copy verifies, so a Soul is always whole in exactly one of three
// places: the older home, the transit folder, the person's home. A note beside each transit folder (`<id>.json`) names
// the home it came from; an interrupted move is finished by the same command again. Only folders are passed here, never
// what credentials.json holds.

import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { whileGoing } from './held.mjs';
import { CREDENTIALS, HOME_NAME, Refused, folderOf, isOneFolder, makeHome, soulsWithTokens } from './home.mjs';
import { exportSoul, importSoul, listSouls } from './commands.mjs';
import { processes } from './daemons.mjs';
import { readState } from '../away/state.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

export const OTHER_HOMES = 'other-homes.json';
export const MOVING = '.moving';
/** souls#8099: where the client and its home were before `~/.souls`: the home `~/souls/.souls`, named by doctor. */
export const EARLIER_HOME = ['souls', HOME_NAME];
/** `~/.souls`, the person's one home: never an older home, never moved out of. */
const isPersonHome = (h, person = homedir()) => same(h, join(person, HOME_NAME));
const ID = /^s_[A-Za-z0-9_-]+$/;

const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
const same = (a, b) => real(a) === real(b);
const inside = (parent, child) => { const rel = relative(real(parent), real(child)); return !rel || (!rel.startsWith('..') && !isAbsolute(rel)); };
const readJson = (file) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
function putJson(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}
/** A folder as a shell reads it: in single quotes when it holds anything a shell would read. */
const shellWord = (p) => (/^[\w./:@%+=,~-]+$/.test(p) ? p : `'${p.replaceAll("'", "'\\''")}'`);
// Written with `/` on every platform, as the loader writes the client's path (Git Bash reads `\` as an escape).
const words = (folder) => `import ${shellWord(folder.split(sep).join('/'))}`;
const named = (s) => s.name ?? s.id;

/**
 * The person's home: the client file's own home, read from the words that ran it (SOULS_COMMAND, which the loader sets
 * from the file it was started as, souls#6415): `node ~/.souls/soul.mjs` gives `~/.souls`, the folder it is in
 * (souls#8099); a home's own `.souls/bin/eden.mjs`, that home; any other file, the `.souls` beside it. Null when no
 * loader named one (a run from the repository).
 */
export function ownHome({ env = process.env, cwd = process.cwd(), home = homedir() } = {}) {
  const m = /^node (?:'((?:[^']|'\\'')*)'|(\S+))$/.exec(env.SOULS_COMMAND ?? '');
  if (!m) return null;
  let file = m[1] !== undefined ? m[1].replaceAll("'\\''", "'") : m[2];
  if (file.startsWith('~/')) file = join(home, file.slice(2));
  if (resolve(cwd, file) === resolve(home, HOME_NAME, 'soul.mjs')) return resolve(home, HOME_NAME); // a link too, as the loader reads it
  file = real(resolve(cwd, file));
  // the earlier copy, `~/souls/soul.mjs`, once `~/.souls` exists: the person's home is `~/.souls`, whatever it runs
  if (file === real(join(home, ...EARLIER_HOME.slice(0, 1), 'soul.mjs')) && existsSync(join(home, HOME_NAME))) return resolve(home, HOME_NAME);
  if (file.endsWith(`${sep}${join(HOME_NAME, 'bin', 'eden.mjs')}`)) return dirname(dirname(file));
  return basename(dirname(file)) === HOME_NAME ? dirname(file) : join(dirname(file), HOME_NAME);
}

/**
 * Keeps the folder of the home this command uses in the person's home's `other-homes.json`, when that home is another
 * and the person's exists: folder names only, each once, written then renamed, mode 600. Never fails a command.
 */
export function noteHome(home, own = ownHome()) {
  try {
    if (!own || !existsSync(own) || !existsSync(home) || same(home, own)) return;
    const file = join(own, OTHER_HOMES), kept = readJson(file), folders = Array.isArray(kept.folders) ? kept.folders : [];
    const folder = real(folderOf(home));
    if (folders.includes(folder)) return;
    putJson(file, { folders: [...folders, folder] });
  } catch { /* a home that cannot be written keeps the list it has */ }
}

/** The home `folder` holds, or null: the folder itself when it is a `.souls`, else a `.souls` inside it. */
export function homeIn(folder) {
  if (!folder) return null;
  const f = resolve(folder);
  if (basename(f) === HOME_NAME && existsSync(f) && lstatSync(f).isDirectory()) return f;
  const inner = join(f, HOME_NAME);
  return existsSync(inner) && lstatSync(inner).isDirectory() ? inner : null;
}

const soulsOf = (home) => { try { return listSouls(home); } catch { return []; } };
// souls#8099: the one home `~/.souls` holds no transit folder (a Soul's copy is never inside the home it moves into):
// `~/.souls-moving`, there only while a move needs it.
const transitRoot = (own) => (isOneFolder(own) ? join(dirname(own), `${HOME_NAME}${MOVING.replace('.', '-')}`) : join(dirname(own), MOVING));

/** souls#8099: the transit folder of the earlier layout, `~/souls/.moving`, where an import into `~/souls/.souls` left
 *  its Souls part-way: read beside the person's own, so a Soul there is named, finished and never left behind. */
const earlierTransit = (own) => (isPersonHome(own) ? join(dirname(own), EARLIER_HOME[0], MOVING) : null);

/** Each Soul part-way into a home: `{id, name, folder, from, root, to}` (`from`, the older home it left, when known;
 *  `root`, its transit folder; `to`, the home it was moving into: the person's, or `~/souls/.souls` from the earlier one). */
export function inTransit(own) {
  const earlier = earlierTransit(own);
  return [[transitRoot(own), own], ...(earlier ? [[earlier, join(dirname(earlier), HOME_NAME)]] : [])].flatMap(([root, to]) => {
    let entries = [];
    try { entries = readdirSync(root, { withFileTypes: true }); } catch { return []; }
    return entries.filter((e) => e.isDirectory() && ID.test(e.name)).map((e) => {
      const folder = join(root, e.name), meta = readJson(join(folder, 'soul.json')), note = readJson(join(root, `${e.name}.json`));
      const from = typeof note.from === 'string' ? note.from : null;
      // A copy cut short has no soul.json: its name is the one the home it came from gives it.
      const name = [meta.name, from && readJson(join(from, 'config.json')).souls?.[e.name]?.name].find((n) => typeof n === 'string' && n) ?? null;
      return { id: e.name, name, folder, from, root, to };
    });
  });
}

/** The login entry a home holds for Soul `id`, when it holds a token there; read to compare, never printed. */
function loginOf(home, id) {
  const entry = readJson(join(home, CREDENTIALS)).souls?.[id];
  return entry && Object.values(entry).some((w) => typeof w?.token === 'string') ? entry : null;
}
const alive = (pid) => { if (!Number.isSafeInteger(pid) || pid <= 0) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const MOVE_LOCK = '.move.lock';
/**
 * A lock file holding `{pid}` (commands.mjs `guardMove`, and this file's run lock): `held` while its process runs (or
 * while one without a process id is under 10 s old, being written), else removed, as `takeHomeLock` takes over a lock
 * whose holder ended: `none`.
 */
function lockState(file) {
  let text, mtime;
  try { text = readFileSync(file, 'utf8'); mtime = lstatSync(file).mtimeMs; } catch { return 'none'; }
  let pid; try { pid = JSON.parse(text).pid; } catch { /* being written */ }
  if (Number.isSafeInteger(pid) ? alive(pid) : Date.now() - mtime < 10_000) return 'held';
  try { if (readFileSync(file, 'utf8') === text) rmSync(file, { force: true }); } catch { /* gone meanwhile */ }
  return existsSync(file) ? 'held' : 'none';
}
/** One `import <folder> --yes` at a time on a machine's souls folder: `<folder>/.moving/.lock`, refused `move-busy`. */
function takeRunLock(root) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const file = join(root, '.lock');
  for (let tries = 0; tries < 2; tries++) {
    try {
      whileGoing(() => writeFileSync(file, JSON.stringify({ pid: process.pid }), { flag: 'wx', mode: 0o600 }));
      return () => { if (readJson(file).pid === process.pid) rmSync(file, { force: true }); };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (lockState(file) === 'held') break;
    }
  }
  throw new Refused('move-busy', 'another import is moving Souls into your souls folder: try again when it ends');
}
/** A Soul folder's files but `runtime/`, as `[path, bytes]`, in order: what two copies of one Soul must share. */
function lasting(dir, prefix = '') {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (rel === 'runtime') return [];
    return e.isDirectory() ? lasting(join(dir, e.name), rel) : e.isFile() ? [[rel, readFileSync(join(dir, e.name)).toString('base64')]] : [[rel, null]];
  });
}
const sameLogin = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

/**
 * Where a Soul in transit is whole, decided only while no move holds its folders:
 * - `source`: the home it left still holds a login for it and its folder, and the transit copy holds no login or the
 *   same one: the copy is a spare (`exportSoul` writes and checks the copy's login before it takes anything from the source);
 * - `arrived`: the person's home holds the copy's login and the same files: an import cut short after it took the login;
 * - `transit`: no home holds it: the transit copy is the one whole copy, and is imported;
 * - `conflict`: the home it left holds another login for it, as after the Soul was paired again: both are kept;
 * - `busy`, or `unknown` (no note of where it came from).
 */
function settle(t, own) {
  if (!t.from) return 'unknown';
  if ([join(t.from, MOVE_LOCK), join(t.folder, MOVE_LOCK), join(own, MOVE_LOCK)].some((f) => lockState(f) === 'held')) return 'busy';
  const source = existsSync(t.from) ? loginOf(t.from, t.id) : null, copy = loginOf(t.folder, t.id);
  if (source) return (!copy || sameLogin(source, copy)) && existsSync(join(t.from, 'souls', t.id)) ? 'source' : 'conflict';
  const to = t.to ?? own; // the home its move was into: an earlier import's arrived in `~/souls/.souls`, and moves on from there
  if (copy && sameLogin(loginOf(to, t.id), copy) && JSON.stringify(lasting(join(to, 'souls', t.id))) === JSON.stringify(lasting(join(t.folder, 'souls', t.id)))) return 'arrived';
  return 'transit';
}


/**
 * The older homes to name: `[{case: 'home-elsewhere', folder, home, souls, found, say, try}]`, each with at least one
 * Soul, and each Soul left in the transit folder. `found` is `in-use`, `running`, `ran-here` or `earlier` (the home of
 * the client's earlier folder, `~/souls/.souls`, souls#8099). Nothing when the person's home is not known. Reads only.
 */
export function olderHomes({ home, own = ownHome(), list = processes, person = homedir(), ...options } = {}) {
  if (!own) return [];
  const found = new Map();
  const add = (h, how) => {
    if (!h || !existsSync(h) || same(h, own) || isPersonHome(h, person) || found.has(real(h))) return;
    const souls = soulsOf(h);
    if (souls.length) found.set(real(h), { home: h, how, souls });
  };
  if (home && !same(home, own)) add(home, 'in-use');
  let rows = []; try { rows = list(options); } catch { /* no process table: the other two ways still hold */ }
  for (const r of rows) add(r.home, 'running');
  const kept = readJson(join(own, OTHER_HOMES)).folders;
  for (const f of Array.isArray(kept) ? kept : []) if (typeof f === 'string') add(join(f, HOME_NAME), 'ran-here');
  add(join(person, ...EARLIER_HOME), 'earlier');
  const CLI = commandPrefix();
  const out = [...found.values()].map(({ home: h, how, souls }) => {
    const folder = folderOf(h), names = souls.map(named);
    const where = how === 'in-use' ? 'This command uses an older home' : how === 'running' ? 'A Soul\'s background process runs from an older home'
      : how === 'earlier' ? 'The Soul client\'s earlier folder (~/souls/, before ~/.souls) holds an older home' : 'An older home, used here before,';
    return { case: 'home-elsewhere', folder, home: h, souls: names, found: how,
      say: `${where} in ${folder}, not your souls folder (${folderOf(own)}): ${names.join(', ')} live${names.length === 1 ? 's' : ''} there, so chats in other folders do not see ${names.length === 1 ? 'it' : 'them'}. \`${CLI} ${words(folder)}\` says what would move into your souls folder; nothing moves without your owner's yes.`,
      try: words(folder) };
  });
  for (const t of inTransit(own)) {
    const from = t.from ? folderOf(t.from) : null, who = t.name ?? t.id, then = from ? ` \`${CLI} ${words(from)} --yes\` settles it.` : '';
    out.push({ case: 'home-elsewhere', folder: t.folder, souls: [who], found: 'moving', ...(from ? { from } : {}),
      say: t.from && loginOf(t.from, t.id) ? `${who} still lives in ${from}; a copy from a move that did not end waits in ${t.folder}.${then}`
        : `${who} is part-way into your souls folder: it is whole in ${t.folder}, and its client cannot start until the move ends.${then}`,
      ...(from ? { try: `${words(from)} --yes` } : {}) });
  }
  return out;
}

const STAYS = 'the older home keeps its settings and records (the turn budget, the automation settings, the installed client, doctor\'s kept files, the logs); your souls folder keeps its own';

/** What the older home holds that is not a Soul with a token: creator seats and account logins. While it does, it is not renamed. */
function otherLogins(older) {
  let seats = [], accounts = [];
  try { seats = soulsWithTokens(older).filter((id) => !ID.test(id)); } catch { /* unreadable: none counted */ }
  const a = readJson(join(older, CREDENTIALS)).accounts;
  if (a && typeof a === 'object') accounts = Object.keys(a).filter((k) => typeof a[k]?.token === 'string');
  return [...(seats.length ? [`${seats.length} creator seat${seats.length === 1 ? '' : 's'}`] : []), ...(accounts.length ? [`${accounts.length} account login${accounts.length === 1 ? '' : 's'}`] : [])];
}

/** The date in a moved home's name. */
const today = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * `import <folder>` on a folder that holds a home: every Soul of `older` into `own`. Without `yes`, nothing moves and
 * the answer says what would; with it, each Soul moves (a refusal stops that Soul only), Souls left in transit are
 * finished first, and when no Soul and no other seat is left, `older` is renamed `.souls.moved-<date>` (kept).
 * `steps` stands in for `exportSoul` and `importSoul` in a test.
 */
export async function importHome(own, older, { yes = false, steps = {}, now = new Date(), person = homedir() } = {}) {
  const exp = steps.exportSoul ?? exportSoul, imp = steps.importSoul ?? importSoul, CLI = commandPrefix();
  if (!own) throw new Refused('no-own-home', 'this client was not run from a file beside a souls folder: run `node ~/.souls/soul.mjs import <folder>`');
  if (isPersonHome(older, person)) throw new Refused('move-backward', 'that folder is ~/.souls, your souls folder: Souls move into it, never out of it');
  if (inside(own, older) || inside(older, own)) throw new Refused('move-overlap', 'that folder is your souls folder, or holds it');
  if (!['config.json', CREDENTIALS, 'souls'].some((f) => existsSync(join(older, f)))) throw new Refused('not-a-home', 'that folder holds no Souls home');
  const from = folderOf(older), to = folderOf(own);
  if (readState(older).enabled) throw new Refused('away-on', `Away is on in ${from}, and its scheduled job points at that home: run \`away off\` in that folder first, then import again`);

  const rows = soulsOf(older), held = new Set(soulsWithTokens(older)), here = existsSync(own) ? soulsOf(own) : [];
  const ownCreds = readJson(join(own, CREDENTIALS)).souls ?? {}, ownWorlds = readJson(join(own, 'config.json')).worlds ?? {}, oldWorlds = readJson(join(older, 'config.json')).worlds ?? {};
  const skip = (s) => {
    if (!held.has(s.id)) return 'no-token';
    if (ownCreds[s.id] || existsSync(join(own, 'souls', s.id))) return 'already-here';
    const a = ownWorlds[s.world], b = oldWorlds[s.world];
    if (a && b && (a.url !== b.url || a.gateway !== b.gateway)) return 'world-conflict';
    return null;
  };
  const plan = rows.map((s) => ({ id: s.id, name: s.name, world: s.world, skip: skip(s) }));
  const moving = inTransit(own), going = plan.filter((p) => !p.skip);
  const twins = going.filter((p) => p.name && here.some((h) => h.name?.toLowerCase() === p.name.toLowerCase())).map((p) => p.name);
  const twinLine = twins.length ? ` ${twins.join(', ')} ${twins.length === 1 ? 'has' : 'have'} the name of a Soul already in your souls folder: both are kept, and each is then named by its id.` : '';
  const SKIPS = { 'home-busy': `its client or another move holds its lock; if that process has ended, \`${CLI} doctor --fix\` run in ${from} removes the client's dead lock (runtime/daemon.lock), and a move's (.move.lock) is cleared by the next import`, 'no-token': 'has no login to move', 'already-here': 'already lives in your souls folder', 'world-conflict': 'is of a world your souls folder knows at another address' };
  const skipLine = (list) => (list.length ? ` Skipped: ${list.map((p) => `${named(p)} (${p.code ?? p.skip}: ${SKIPS[p.code ?? p.skip] ?? 'refused'})`).join(', ')}.` : '');

  if (!yes) {
    const souls = plan.map((p) => ({ id: p.id, name: p.name, world: p.world, ...(p.skip ? { skip: p.skip } : { will: 'move' }) }));
    return { ok: true, moved: false, from, to, souls, ...(moving.length ? { finishes: moving.map((t) => t.name ?? t.id) } : {}),
      stays: `${STAYS}.`,
      say: `Nothing has moved. ${going.length ? `${going.length} Soul${going.length === 1 ? '' : 's'} would move from ${from} into your souls folder (${to}): ${going.map((p) => `${named(p)} (world ${p.world})`).join(', ')}.` : `No Soul of ${from} can move.`}` +
        `${moving.length ? ` ${moving.map((t) => t.name ?? t.id).join(', ')}, part-way already, would be finished.` : ''}${skipLine(plan.filter((p) => p.skip))}${twinLine}` +
        `${otherLogins(older).length ? ` ${from}/${HOME_NAME} keeps ${otherLogins(older).join(', ')}, so it stays and is not renamed.` : ''}` +
        ` Not moved: ${STAYS}. Show this to your owner; on their yes, \`${CLI} ${words(from)} --yes\` moves them.`,
      ...(going.length || moving.length ? { then: `${words(from)} --yes` } : {}) };
  }

  makeHome(own);
  const root = transitRoot(own), moved = [], skipped = [], left = [], release = takeRunLock(root);
  const note = (id, at = root) => join(at, `${id}.json`), drop = (t) => { rmSync(t.folder, { recursive: true, force: true }); rmSync(note(t.id, t.root), { force: true }); };
  const earlier = earlierTransit(own);
  let renamed = null, still, kept;
  try {
    // A move's lock whose process ended (a killed import or export) is cleared; one whose process runs refuses the run.
    for (const f of [own, older]) if (lockState(join(f, MOVE_LOCK)) === 'held') throw new Refused('home-busy', `another move holds ${folderOf(f)}: try again when it ends`);
    if (earlier && lockState(join(earlier, '.lock')) === 'held') throw new Refused('move-busy', `an import of the earlier client is moving Souls through ${earlier}: try again when it ends`);
    // First, each Soul left part-way by an earlier run, settled by where it is whole.
    for (const t of inTransit(own)) {
      const at = settle(t, own);
      if (at === 'source') { drop(t); continue; } // the export did not finish: the source is whole; the Soul moves below
      // its import took it: into the person's home, a move finished; into `~/souls/.souls` (an earlier import), it is
      // whole there, still to move, and doctor names it with that home
      if (at === 'arrived') { drop(t); if (!t.to || same(t.to, own)) moved.push({ soul: t.id, name: t.name, finished: true }); continue; }
      if (at !== 'transit') { left.push({ soul: t.id, name: t.name, code: `moving-${at}`, folder: t.folder }); continue; }
      try { imp(own, t.folder); rmSync(note(t.id, t.root), { force: true }); moved.push({ soul: t.id, name: t.name, finished: true }); }
      catch (e) { left.push({ soul: t.id, name: t.name, code: e.code ?? 'import-failed', folder: t.folder }); }
    }
    const heldNow = new Set(soulsWithTokens(older));
    for (const s of soulsOf(older)) {
      const transit = join(root, s.id);
      if (existsSync(transit)) continue; // named above, in `left`
      const code = heldNow.has(s.id) ? skip(s) : 'no-token';
      if (code) { skipped.push({ soul: s.id, name: s.name, code }); continue; }
      putJson(note(s.id), { from: older });
      try { await exp(older, s.id, transit); }
      catch (e) {
        const t = { id: s.id, from: older, folder: transit }, at = existsSync(transit) ? settle(t, own) : 'none';
        if (at === 'none' || at === 'source') { drop(t); skipped.push({ soul: s.id, name: s.name, code: e.code ?? 'export-failed' }); }
        else left.push({ soul: s.id, name: s.name, code: e.code ?? 'export-failed', folder: transit }); // part-way: the source gave it up
        continue;
      }
      try { imp(own, transit); rmSync(note(s.id), { force: true }); moved.push({ soul: s.id, name: s.name }); }
      catch (e) { left.push({ soul: s.id, name: s.name, code: e.code ?? 'import-failed', folder: transit }); }
    }
    still = soulsOf(older); kept = otherLogins(older);
    const pending = inTransit(own).filter((t) => t.from && same(t.from, older));
    if (!still.length && !kept.length && !pending.length) {
      let name = `${older}.moved-${today(now)}`;
      for (let n = 2; existsSync(name); n++) name = `${older}.moved-${today(now)}-${n}`;
      renameSync(older, name);
      renamed = name;
    }
  } finally {
    release();
    if (isOneFolder(own)) try { rmdirSync(root); } catch { /* a Soul still in transit */ }
    if (earlier) try { rmdirSync(earlier); } catch { /* none there, or a Soul still in it */ }
  }
  // A Soul still part-way in a transit folder inside the folder of the home that moved: that folder is not to be deleted.
  const waiting = inTransit(own).filter((t) => inside(from, t.folder));
  const said = moved.length ? `Moved ${moved.length} Soul${moved.length === 1 ? '' : 's'} into your souls folder (${to}): ${moved.map(named).join(', ')}.` : 'No Soul moved.';
  const LEFT = { 'moving-conflict': `${from} holds another login for it, so both copies are kept: your owner chooses which to keep`, 'moving-busy': 'another move holds it: try again when it ends',
    'moving-unknown': 'no note says where it came from' };
  const leftLine = left.length ? ` Not finished, kept in the transit folder: ${left.map((l) => `${l.name ?? l.soul} (${l.code}${LEFT[l.code] ? `: ${LEFT[l.code]}` : ''})`).join(', ')}; \`${CLI} ${words(from)} --yes\` again tries ${left.length === 1 ? 'it' : 'them'}.` : '';
  const end = renamed ? ` ${from}'s home is renamed ${basename(renamed)} and kept: chats in that folder now use your souls folder.${waiting.length
    ? ` Keep ${from}: ${waiting.map((t) => `${t.name ?? t.id} is still part-way in ${t.folder}`).join(', ')}; \`${CLI} ${words(from)} --yes\` again finishes ${waiting.length === 1 ? 'it' : 'them'}.`
    : ` Your owner may delete it, and the older ${join(from, 'soul.mjs')} beside it.`}`
    : still.length || kept.length ? ` ${from}/${HOME_NAME} keeps ${[...still.map(named), ...kept].join(', ')}, and stays as it is, so chats in that folder still use it.` : '';
  const twinsMoved = moved.filter((m) => m.name && here.some((h) => h.name?.toLowerCase() === m.name.toLowerCase())).map((m) => m.name);
  return { ok: true, moved, skipped, left, from, to, renamed, stays: `${STAYS}.`,
    say: `${said}${skipLine(skipped)}${leftLine}${twinsMoved.length ? ` ${twinsMoved.join(', ')}: a Soul of that name was already in your souls folder; both are kept, each named by its id.` : ''}${end} Not moved: ${STAYS}.` };
}
