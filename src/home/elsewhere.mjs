// souls#6570: a person has one Souls home on a machine, the `.souls` beside the client file they ran (`~/souls/.souls`).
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

import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { CREDENTIALS, HOME_NAME, Refused, folderOf, makeHome, soulsWithTokens } from './home.mjs';
import { exportSoul, importSoul, listSouls } from './commands.mjs';
import { processes } from './daemons.mjs';
import { readState } from '../away/state.mjs';
import { commandPrefix } from '../cli/help-text.mjs';

export const OTHER_HOMES = 'other-homes.json';
export const MOVING = '.moving';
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
const words = (folder) => `import ${shellWord(folder)}`;
const named = (s) => s.name ?? s.id;

/**
 * The person's home: the `.souls` beside the client file they ran, read from the words that ran it (SOULS_COMMAND,
 * which the loader sets from the file it was started as, souls#6415): `node ~/souls/soul.mjs` gives `~/souls/.souls`;
 * a home's own `.souls/bin/eden.mjs`, that home. Null when no loader named one (a run from the repository).
 */
export function ownHome({ env = process.env, cwd = process.cwd(), home = homedir() } = {}) {
  const m = /^node (?:'((?:[^']|'\\'')*)'|(\S+))$/.exec(env.SOULS_COMMAND ?? '');
  if (!m) return null;
  let file = m[1] !== undefined ? m[1].replaceAll("'\\''", "'") : m[2];
  if (file.startsWith('~/')) file = join(home, file.slice(2));
  file = real(resolve(cwd, file));
  return file.endsWith(`${sep}${join(HOME_NAME, 'bin', 'eden.mjs')}`) ? dirname(dirname(file)) : join(dirname(file), HOME_NAME);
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
const transitRoot = (own) => join(dirname(own), MOVING);

/** Each Soul part-way into the person's home: `{id, name, folder, from}` (`from`, the older home it left, when known). */
export function inTransit(own) {
  const root = transitRoot(own);
  let entries = [];
  try { entries = readdirSync(root, { withFileTypes: true }); } catch { return []; }
  return entries.filter((e) => e.isDirectory() && ID.test(e.name)).map((e) => {
    const folder = join(root, e.name), meta = readJson(join(folder, 'soul.json')), note = readJson(join(root, `${e.name}.json`));
    return { id: e.name, name: typeof meta.name === 'string' ? meta.name : null, folder, from: typeof note.from === 'string' ? note.from : null };
  });
}

/**
 * The older homes to name: `[{case: 'home-elsewhere', folder, home, souls, found, say, try}]`, each with at least one
 * Soul, and each Soul left in the transit folder. `found` is `in-use`, `running` or `ran-here`. Nothing when the person's
 * home is not known. Reads only.
 */
export function olderHomes({ home, own = ownHome(), list = processes, ...options } = {}) {
  if (!own) return [];
  const found = new Map();
  const add = (h, how) => {
    if (!h || !existsSync(h) || same(h, own) || found.has(real(h))) return;
    const souls = soulsOf(h);
    if (souls.length) found.set(real(h), { home: h, how, souls });
  };
  if (home && !same(home, own)) add(home, 'in-use');
  let rows = []; try { rows = list(options); } catch { /* no process table: the other two ways still hold */ }
  for (const r of rows) add(r.home, 'running');
  const kept = readJson(join(own, OTHER_HOMES)).folders;
  for (const f of Array.isArray(kept) ? kept : []) if (typeof f === 'string') add(join(f, HOME_NAME), 'ran-here');
  const CLI = commandPrefix();
  const out = [...found.values()].map(({ home: h, how, souls }) => {
    const folder = folderOf(h), names = souls.map(named);
    const where = how === 'in-use' ? 'This command uses an older home' : how === 'running' ? 'A Soul\'s background process runs from an older home' : 'An older home, used here before,';
    return { case: 'home-elsewhere', folder, home: h, souls: names, found: how,
      say: `${where} in ${folder}, not your souls folder (${folderOf(own)}): ${names.join(', ')} live${names.length === 1 ? 's' : ''} there, so chats in other folders do not see ${names.length === 1 ? 'it' : 'them'}. \`${CLI} ${words(folder)}\` says what would move into your souls folder; nothing moves without your owner's yes.`,
      try: words(folder) };
  });
  for (const t of inTransit(own)) {
    const from = t.from ? folderOf(t.from) : null;
    out.push({ case: 'home-elsewhere', folder: t.folder, souls: [t.name ?? t.id], found: 'moving', ...(from ? { from } : {}),
      say: `${t.name ?? t.id} is part-way into your souls folder: it is whole in ${t.folder}, and works from nowhere until its move ends.${from ? ` \`${CLI} ${words(from)} --yes\` finishes it.` : ''}`,
      ...(from ? { try: `${words(from)} --yes` } : {}) });
  }
  return out;
}

const STAYS = 'the older home keeps its settings and records (the turn budget, the automation settings, the installed client, doctor\'s kept files, the logs); your souls folder keeps its own';

/** What the older home holds that is not a Soul with a token: a creator's seat, say. While it does, the home is not renamed. */
const otherTokens = (older) => { try { return soulsWithTokens(older).filter((id) => !ID.test(id)); } catch { return []; } };

/** The date in a moved home's name. */
const today = (now = new Date()) => now.toISOString().slice(0, 10);

/**
 * `import <folder>` on a folder that holds a home: every Soul of `older` into `own`. Without `yes`, nothing moves and
 * the answer says what would; with it, each Soul moves (a refusal stops that Soul only), Souls left in transit are
 * finished first, and when no Soul and no other seat is left, `older` is renamed `.souls.moved-<date>` (kept).
 * `steps` stands in for `exportSoul` and `importSoul` in a test.
 */
export async function importHome(own, older, { yes = false, steps = {}, now = new Date() } = {}) {
  const exp = steps.exportSoul ?? exportSoul, imp = steps.importSoul ?? importSoul, CLI = commandPrefix();
  if (!own) throw new Refused('no-own-home', 'this client was not run from a file beside a souls folder: run `node ~/souls/soul.mjs import <folder>`');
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
  const SKIPS = { 'no-token': 'has no login to move', 'already-here': 'already lives in your souls folder', 'world-conflict': 'is of a world your souls folder knows at another address' };
  const skipLine = (list) => (list.length ? ` Skipped: ${list.map((p) => `${named(p)} (${p.code ?? p.skip}: ${SKIPS[p.code ?? p.skip] ?? 'refused'})`).join(', ')}.` : '');

  if (!yes) {
    const souls = plan.map((p) => ({ id: p.id, name: p.name, world: p.world, ...(p.skip ? { skip: p.skip } : { will: 'move' }) }));
    return { ok: true, moved: false, from, to, souls, ...(moving.length ? { finishes: moving.map((t) => t.name ?? t.id) } : {}),
      stays: `${STAYS}.`,
      say: `Nothing has moved. ${going.length ? `${going.length} Soul${going.length === 1 ? '' : 's'} would move from ${from} into your souls folder (${to}): ${going.map((p) => `${named(p)} (world ${p.world})`).join(', ')}.` : `No Soul of ${from} can move.`}` +
        `${moving.length ? ` ${moving.map((t) => t.name ?? t.id).join(', ')}, part-way already, would be finished.` : ''}${skipLine(plan.filter((p) => p.skip))}${twinLine}` +
        ` Not moved: ${STAYS}. Show this to your owner; on their yes, \`${CLI} ${words(from)} --yes\` moves them.`,
      ...(going.length || moving.length ? { then: `${words(from)} --yes` } : {}) };
  }

  makeHome(own);
  const root = transitRoot(own), moved = [], skipped = [], left = [];
  const note = (id) => join(root, `${id}.json`);
  // First, any Soul left part-way by an earlier run: its transit copy is the one whole copy once its home holds no login for it.
  for (const t of moving) {
    if (!t.from) { left.push({ soul: t.id, name: t.name, code: 'moving-unknown', folder: t.folder }); continue; }
    if (existsSync(t.from) && soulsWithTokens(t.from).includes(t.id)) {
      // The export did not finish: the source is whole, and this copy goes; the Soul moves below with the rest.
      rmSync(t.folder, { recursive: true, force: true }); rmSync(note(t.id), { force: true });
      continue;
    }
    try { imp(own, t.folder); rmSync(note(t.id), { force: true }); moved.push({ soul: t.id, name: t.name, finished: true }); }
    catch (e) { left.push({ soul: t.id, name: t.name, code: e.code ?? 'import-failed', folder: t.folder }); }
  }
  const fresh = soulsOf(older), heldNow = new Set(soulsWithTokens(older));
  for (const s of fresh) {
    const code = heldNow.has(s.id) ? skip(s) : 'no-token';
    if (code) { skipped.push({ soul: s.id, name: s.name, code }); continue; }
    const transit = join(root, s.id);
    putJson(note(s.id), { from: older });
    try { await exp(older, s.id, transit); }
    catch (e) { if (!existsSync(transit)) rmSync(note(s.id), { force: true }); skipped.push({ soul: s.id, name: s.name, code: e.code ?? 'export-failed' }); continue; }
    try { imp(own, transit); rmSync(note(s.id), { force: true }); moved.push({ soul: s.id, name: s.name }); }
    catch (e) { left.push({ soul: s.id, name: s.name, code: e.code ?? 'import-failed', folder: transit }); }
  }

  let renamed = null;
  const still = soulsOf(older), seats = otherTokens(older), pending = inTransit(own).filter((t) => t.from && same(t.from, older));
  if (!still.length && !seats.length && !pending.length) {
    let name = `${older}.moved-${today(now)}`;
    for (let n = 2; existsSync(name); n++) name = `${older}.moved-${today(now)}-${n}`;
    renameSync(older, name);
    renamed = name;
  }
  const said = moved.length ? `Moved ${moved.length} Soul${moved.length === 1 ? '' : 's'} into your souls folder (${to}): ${moved.map(named).join(', ')}.` : 'No Soul moved.';
  const leftLine = left.length ? ` Part-way, whole in the transit folder: ${left.map((l) => `${l.name ?? l.soul} (${l.code})`).join(', ')}; \`${CLI} ${words(from)} --yes\` again finishes ${left.length === 1 ? 'it' : 'them'}.` : '';
  const end = renamed ? ` ${from}'s home is renamed ${basename(renamed)} and kept: chats in that folder now use your souls folder. Your owner may delete it, and the older ${join(from, 'soul.mjs')} beside it.`
    : still.length || seats.length ? ` ${from}/${HOME_NAME} keeps ${[...still.map(named), ...(seats.length ? [`${seats.length} creator seat${seats.length === 1 ? '' : 's'}`] : [])].join(', ')}, and stays as it is.` : '';
  const twinsMoved = moved.filter((m) => m.name && here.some((h) => h.name?.toLowerCase() === m.name.toLowerCase())).map((m) => m.name);
  return { ok: true, moved, skipped, left, from, to, renamed, stays: `${STAYS}.`,
    say: `${said}${skipLine(skipped)}${leftLine}${twinsMoved.length ? ` ${twinsMoved.join(', ')}: a Soul of that name was already in your souls folder; both are kept, each named by its id.` : ''}${end} Not moved: ${STAYS}.` };
}
