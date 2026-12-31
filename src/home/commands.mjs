// R17b (#3561): the six commands over the owner's v2 home. Tokens stay in credentials.json; moving a Soul keeps
// its memory and daemon cursor/sequence bytes, and removes the source only after the destination verifies.
// Through the served eden.mjs: list; default <id|name>; export <id|name> --out <new folder>; import <folder>;
// adopt <id|grant> [world URL] [--force]; doctor. Adoption prints W2's owner approval link before waiting.
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CREDENTIALS, Refused, idToday, runtimeOf, seatIsPrivate, soulRows, soulRowsOf, soulsWithTokens } from './home.mjs';
import { putPrivate } from './held.mjs';
import { byItself } from './lock.mjs';
import { cleanName, saidWords } from '../soul/clean.mjs';
import { released, RELEASE_WITHIN, request } from '../daemon/client.mjs';
import { localId, pair } from '../pair/pair.mjs';
import { pairAddress } from '../pair/address.mjs';
import { accountCommand, accountList, accountPair, connectedAccounts, hasAccount, soulProfile, soulRetire, soulRetireWait, soulRevoke } from '../account/account.mjs';
import { readAwayReview, cancelIntention } from './away-review.mjs';
import { daemons, reap, reapable, reaps } from './daemons.mjs';
import { proxySettings } from './fetch.mjs';
import { feedSites, newsCommand, unread } from './news.mjs';
import { doctorCommand } from './doctor.mjs';
import { bornHere, clientHolds, holding } from './holder.mjs';
import { skillCommand } from './stub.mjs';

/** What these two take, in their own refusal and in `<command> --help`. */
export const HOME_USAGES = { retire: 'retire <name|id> [--as alias] | retire wait', revoke: 'revoke <name|id> [--as alias]' };
export const HOME_COMMANDS = [
  'accounts',
  'adopt',
  'cast',
  'daemons',
  'dashboard',
  'default',
  'doctor',
  'export',
  'import',
  'list',
  'login',
  'logout',
  'moments',
  'news',
  'profile',
  'reap',
  'recordings',
  'retire',
  'revoke',
  'skill',
];
const ID = /^s_[A-Za-z0-9_-]+$/;
const GRANT = /^soul-[0-9a-f]{32}-\d+$/;
/** The form every Soul's own id has, here (`s_`) and in the account's list (`soul-`). */
const SOUL_ID = /^(?:s_|soul-)[0-9a-f]{32}-\d+$/i;
const VOLATILE = new Set(['.lock', 'runtime/daemon.lock', 'runtime/daemon.sock', 'runtime/daemon.log', 'runtime/daemon.1.log']);
const read = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw new Refused('home-unreadable', `${file.endsWith(CREDENTIALS) ? CREDENTIALS : 'home metadata'} cannot be read`);
  }
};
function put(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  putPrivate(file, value);
}
const configOf = (home) => read(join(home, 'config.json'));
/** `fn` changes config.json as it is now, and it is written back (`byItself`). */
const changeConfig = (home, fn) => byItself(home, () => { const config = configOf(home); fn(config); put(join(home, 'config.json'), config); });
const credsOf = (home) => ({ souls: {}, ...read(join(home, CREDENTIALS)) });
const aliasesOf = (home) => read(join(home, 'aliases.json')).ids ?? {};
const folded = (word) => String(word).toLowerCase();
/** A word of a refusal as a reader may be shown it, and not whole when it is long. */
const shown = (word) => saidWords(cleanName(String(word).slice(0, 200), 41));
const soulDir = (home, id) => join(home, 'souls', id);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const alive = (pid) => {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
};

/**
 * The home's Souls (`all`, listSouls's rows) and how a word is read here. A word is an id (`isId`) when it has a Soul id's
 * own form, or is an id or an earlier id this home knows, whether that Soul is here or not. Such a word never means a name.
 */
function roster(home) {
  const config = configOf(home), aliases = aliasesOf(home), creds = credsOf(home), tokens = soulsWithTokens(home), kept = soulRows(config, aliases);
  const dirs = existsSync(join(home, 'souls')) ? readdirSync(join(home, 'souls'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];
  const ids = [...new Set([...tokens, ...dirs])].filter((id) => ID.test(id));
  const known = new Set([...ids, ...Object.keys(config.souls ?? {}), ...Object.entries(aliases).flat()].map(folded));
  const isId = (word) => SOUL_ID.test(word) || known.has(folded(word));
  const all = ids.map((id) => {
    const meta = kept[id] ?? {}, name = typeof meta.name === 'string' ? meta.name : null;
    const world = Object.keys(creds.souls[id] ?? {}).find((k) => typeof creds.souls[id][k]?.token === 'string') ?? meta.world ?? null;
    return { id, world, ...(name !== null && isId(name) ? { name: null, nameReadsAsId: name } : { name }), default: idToday(config.default, aliases) === id };
  });
  const retired = new Set(Object.keys(kept).filter((id) => kept[id].retiredAt && !tokens.includes(id)));
  return { all, config, aliases, tokens, isId, retired };
}

/**
 * Resident ids come from tokens or actual Soul folders; an earlier id's row only supplies what today's lacks (`soulRows`). A name that reads
 * as an id is no name a command can use: `name` is null, so the Soul goes by its own id everywhere, and `nameReadsAsId`
 * tells the name.
 */
export const listSouls = (home) => roster(home).all;

/** The id a word names among all of the home's Souls, those not paired now too, or null. Two of one name is a refusal, also while only one of them is paired. */
function idOf({ all, aliases, isId, retired }, word) {
  if (isId(word)) return idToday(word, aliases);
  const named = all.filter((s) => s.name && folded(s.name) === folded(word)), living = named.filter((s) => !retired.has(s.id));
  const matches = living.length ? living : named; // a retired Soul's folder stays, and its name is free again
  if (matches.length > 1) {
    throw Object.assign(new Refused('which-soul', `several Souls of this computer are called ${shown(word)}: name yours by its id, ${matches.map((s) => s.id).join(' or ')}`), { souls: matches.map((s) => s.id) });
  }
  return matches[0]?.id ?? null;
}

/** An explicit id/name, then the home's default, then its sole eligible Soul. Ambiguity is always a refusal, and a Soul that cannot be used now is never replaced by another. */
export const chooseSoul = (home, named, eligible) => chooseFrom(roster(home), named, eligible);

function chooseFrom(here, named, eligible) {
  const { all, config, aliases, tokens } = here, rows = all.filter((s) => !eligible || eligible.includes(s.id));
  // the default is an id (`default`, a pairing), and stays one when its Soul is gone
  const id = named != null ? idOf(here, named) : config.default ? idToday(config.default, aliases) : undefined;
  if (id !== undefined) {
    if (rows.some((s) => s.id === id)) return id;
    const row = all.find((s) => s.id === id), who = shown(row?.name ?? named ?? id);
    throw new Refused('no-such-soul', `${named == null ? `this computer's default Soul, ${who},` : who} ${!row ? 'is no Soul of this computer'
      : tokens.includes(id) ? 'has nothing here yet that this command could use' : 'is not paired on this computer now'}: nothing was done, for it or for another Soul. Choose a Soul from \`list\``);
  }
  if (rows.length === 1) return rows[0].id;
  // souls#6438: the refusal carries the Souls' names for its `try`. souls#6418: never a guess. soulsimulation#8102: a
  // pairing that makes a second Soul makes the first the default, so this is a home of several that has none.
  throw Object.assign(new Refused('which-soul', rows.length ? `this computer has several Souls: add \`--soul <name>\` for the one this chat runs: ${rows.map((s) => s.name ?? s.id).join(', ')}` : 'none lives here'),
    { souls: rows.map((s) => (s.name && all.filter((r) => r.name?.toLowerCase() === s.name.toLowerCase()).length === 1 ? s.name : s.id)) });
}

/** A command can use a token-backed Soul or an answering resident daemon whose token has been removed. */
export async function chooseCommandSoul(home, named) {
  const here = roster(home), tokens = new Set(here.tokens);
  const eligible = await Promise.all(here.all.map(async ({ id }) => {
    if (tokens.has(id)) return id;
    try {
      const status = await request(runtimeOf(home, id).socket, { op: 'status', peek: true });
      return status.ok && status.soul === id ? id : null;
    } catch { return null; }
  }));
  const soul = chooseFrom(here, named, eligible.filter(Boolean));
  // Direct reuse prevents a disappearing tokenless daemon from starting a replacement without credentials.
  return { soul, resident: !tokens.has(soul) };
}

function setDefault(home, named) {
  if (!named) throw new Refused('usage', 'default <Soul id or name> | default none');
  if (named === 'none') {
    // soulsimulation#8102: no default, so a command with no name in a home of several is refused `which-soul` again
    changeConfig(home, (config) => { delete config.default; });
    return { ok: true, default: null };
  }
  const soul = chooseSoul(home, named);
  changeConfig(home, (config) => { config.default = soul; });
  return { ok: true, default: listSouls(home).find((s) => s.id === soul) };
}

const DEAD_LOCK = 'the Soul\'s client ended and left its lock: run doctor --fix, then this command again';
/** Stop an existing daemon without starting one just to stop it; wait for its final save and lock release. Gives what it could not save (`unsaved`), or null. */
async function stopForMove(home, soul) {
  const rt = runtimeOf(home, soul), lock = () => read(rt.lock);
  // Its pid is read before the stop: it releases its lock before it answers, and until its process ends it still works
  // in its runtime folder, which Windows cannot move or remove.
  const was = lock(), held = was.pid;
  if (Number.isSafeInteger(held) && clientHolds(rt.lock, was) === 'other') throw new Refused('home-busy', DEAD_LOCK);
  let said = null;
  if (process.platform === 'win32' || existsSync(rt.socket)) {   // a Windows pipe has no file
    try { said = await request(rt.socket, { op: 'stop' }); } catch (e) {
      if (e.code === 'client-blocked') throw e;
      if (!['ENOENT', 'ECONNREFUSED'].includes(e.code)) throw new Refused('daemon-not-stopped', 'the Soul has not stopped');
    }
  }
  for (const until = Date.now() + 5000; alive(lock().pid) || (held !== process.pid && alive(held));) {
    if (Date.now() >= until) throw new Refused('daemon-not-stopped', 'the Soul has not stopped');
    await new Promise((r) => setTimeout(r, 20));
  }
  // souls#7567: and its files released, which Windows can hold a moment after the process ended.
  const still = await released(join(home, 'souls', soul));
  if (still) throw new Refused('home-held', `${still} is still held ${RELEASE_WITHIN / 1000} s after its process ended`);
  return said?.unsaved ?? null;
}

const MOVE_LOCK = '.move.lock';
/** The refusal for `folder`'s move lock: another move runs, or one was cut short; `isHome` tells a home from a transit folder. */
function moveHeld(folder, isHome) {
  const lock = join(folder, MOVE_LOCK);
  let pid; try { ({ pid } = JSON.parse(readFileSync(lock, 'utf8'))); } catch { /* being written, or gone */ }
  if (!Number.isSafeInteger(pid) || holding(lock, pid) === 'held') return new Refused('home-busy', 'another move holds this folder: try again when it ends; `doctor` says if its lock was left behind');
  return new Refused('home-busy', isHome ? 'a move that was cut short left its lock, .souls/.move.lock: run doctor --fix, then this command again'
    : 'a move that was cut short left .move.lock in that folder: if no other home holds this Soul, delete that file, then run this again');
}
// The whole move is exclusive before its first await. This lock is never reclaimed by another mover: an
// interrupted move needs inspection rather than risking a second copy of its private token. `doctor` does that: the lock
// says which move it is (`{move, soul, folder}`), and `doctor --fix` removes it (soulsimulation/soulsimulation#9910).
function guardMove(folder, move = {}) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const lock = join(folder, MOVE_LOCK);
  try { writeFileSync(lock, JSON.stringify({ pid: process.pid, ...move }), { flag: 'wx', mode: 0o600 }); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    throw moveHeld(folder, !!move.move);
  }
  return () => { if (read(lock).pid === process.pid) rmSync(lock, { force: true }); };
}

// Keep another command from starting the daemon between its stop and the completed move.
function holdMove(home, soul) {
  const rt = runtimeOf(home, soul);
  const was = read(rt.lock), why = Number.isSafeInteger(was.pid) ? clientHolds(rt.lock, was) : null;
  if (why === 'other') throw new Refused('home-busy', DEAD_LOCK);
  if (why === 'held') throw new Refused('daemon-not-stopped', 'a daemon started before the move');
  // Never unlink a stale observation: a daemon may have acquired that path since we read it.
  try { writeFileSync(rt.lock, JSON.stringify({ pid: process.pid, soul, born: bornHere() }), { flag: 'wx', mode: 0o600 }); }
  catch {
    // A lock whose process ended (it crashed, or the computer stopped) is no start and no move: said with its repair.
    let pid; try { ({ pid } = read(rt.lock)); } catch { /* being written: a start */ }
    if (Number.isSafeInteger(pid) && !alive(pid)) throw new Refused('home-busy', DEAD_LOCK);
    throw new Refused('home-busy', 'the Soul is already being started or moved');
  }
  return () => { if (read(rt.lock).pid === process.pid) rmSync(rt.lock, { force: true }); };
}

/** Only regular durable files are movable: never follow a symlink or copy a running socket. */
function filesIn(dir, prefix = '') {
  const out = new Map();
  if (!existsSync(dir)) return out;
  if (!lstatSync(dir).isDirectory()) throw new Refused('unsupported-home-file', 'a Soul folder must be a directory');
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (VOLATILE.has(rel)) continue;
    if (e.isDirectory()) for (const [name, bytes] of filesIn(join(dir, e.name), rel)) out.set(name, bytes);
    else if (e.isFile()) out.set(rel, readFileSync(join(dir, e.name)));
    else throw new Refused('unsupported-home-file', 'only regular durable Soul files can move');
  }
  return out;
}
function copyFiles(files, to) {
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const [rel, bytes] of files) {
    const file = join(to, rel);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
  }
}
function verifyFiles(files, dir) {
  const got = filesIn(dir);
  if (files.size !== got.size || [...files].some(([name, bytes]) => !got.get(name)?.equals(bytes))) throw new Refused('copy-not-verified', 'the source is kept; the copied bytes differ');
}
function verifyCredentials(dir, expected) {
  if (!seatIsPrivate(join(dir, CREDENTIALS)).ok || !equal(credsOf(dir), expected)) throw new Refused('copy-not-verified', 'the source is kept; private credentials did not verify');
}
const contains = (parent, child) => { const rel = relative(parent, child); return !rel || (!rel.startsWith('..') && !rel.startsWith('/')); };
function separate(home, other) {
  if (contains(resolve(home), other) || contains(other, resolve(home))) throw new Refused('move-overlap', 'the transit folder and home must be separate');
}

export async function exportSoul(home, named, out) {
  if (!out) throw new Refused('usage', 'export <Soul id or name> --out <folder>');
  const soul = chooseSoul(home, named), to = resolve(out);
  separate(home, to);
  if (existsSync(to)) throw new Refused('destination-exists', 'choose a new transit folder');
  const releaseMove = guardMove(home, { move: 'export', soul, folder: to });
  try {
    const unsaved = await stopForMove(home, soul);
    const release = holdMove(home, soul);
    try {
      const creds = credsOf(home), entry = creds.souls[soul], config = configOf(home);
      const row = listSouls(home).find((s) => s.id === soul), world = row.world;
      if (!entry || !Object.values(entry).some((e) => typeof e?.token === 'string')) throw new Refused('no-token', 'this Soul has no token to move');
      if (!seatIsPrivate(join(home, CREDENTIALS)).ok) throw new Refused('credentials-too-open', 'run doctor before moving this Soul');
      const { url, gateway, history, slug } = config.worlds?.[world] ?? {};
      if (typeof url !== 'string' || typeof gateway !== 'string') throw new Refused('no-gateway', 'the Soul has no configured world');
      const files = filesIn(soulDir(home, soul));
      mkdirSync(to, { recursive: true, mode: 0o700 });
      copyFiles(files, soulDir(to, soul));
      const transit = { souls: { [soul]: entry } };
      put(join(to, CREDENTIALS), transit);
      const meta = { id: soul, world, url, gateway, ...(typeof history === 'string' ? { history } : {}), ...(typeof slug === 'string' ? { slug } : {}), name: row.name ?? row.nameReadsAsId ?? null };
      put(join(to, 'soul.json'), meta);
      verifyFiles(files, soulDir(to, soul));
      verifyFiles(files, soulDir(home, soul));
      verifyCredentials(to, transit);
      if (!equal(read(join(to, 'soul.json')), meta)) throw new Refused('copy-not-verified', 'the source is kept; metadata differs');
      byItself(home, () => {
        const current = credsOf(home);
        if (!equal(current.souls[soul], entry)) throw new Refused('source-changed', 'the source is kept; credentials changed during the move');
        delete current.souls[soul];
        put(join(home, CREDENTIALS), current);
        const aliases = aliasesOf(home);
        changeConfig(home, (latest) => {
          if (idToday(latest.default, aliases) === soul) delete latest.default;
          for (const id of Object.keys(latest.souls ?? {})) if (idToday(id, aliases) === soul) delete latest.souls[id];
        });
      });
      rmSync(soulDir(home, soul), { recursive: true, force: true });
      // soulsimulation/soulsimulation#10027: the process has ended, so the Soul moves with what was last saved, and the answer says what was not
      return { ok: true, exported: true, soul, ...(unsaved ? { unsaved } : {}) };
    } finally { release(); }
  } finally { releaseMove(); }
}

export function importSoul(home, folder) {
  if (!folder) throw new Refused('usage', 'import <transit folder>');
  const from = resolve(folder);
  separate(home, from);
  if (!existsSync(from) || !lstatSync(from).isDirectory()) throw new Refused('not-a-soul-export', 'name an existing transit folder');
  // A cut import leaves both locks: the home's names the folder, so it is the one to speak of.
  if (existsSync(join(home, MOVE_LOCK))) throw moveHeld(home, true);
  const releaseSource = guardMove(from);
  try {
    const meta = read(join(from, 'soul.json')), soul = meta.id;
    if (!ID.test(soul ?? '') || typeof meta.world !== 'string' || typeof meta.url !== 'string' || typeof meta.gateway !== 'string') throw new Refused('not-a-soul-export', 'the transit metadata is incomplete');
    const transit = credsOf(from), entry = transit.souls[soul];
    if (!entry || Object.keys(transit.souls).length !== 1 || typeof entry[meta.world]?.token !== 'string') throw new Refused('not-a-soul-export', 'the transit folder must hold exactly this Soul');
    verifyCredentials(from, { souls: { [soul]: entry } });
    const releaseHome = guardMove(home, { move: 'import', soul, folder: from });
    try {
      const config = configOf(home);
      if (credsOf(home).souls[soul] || existsSync(soulDir(home, soul))) throw new Refused('already-here', 'the Soul already lives here');
      const world = { url: meta.url, gateway: meta.gateway, ...(typeof meta.history === 'string' ? { history: meta.history } : {}), ...(typeof meta.slug === 'string' ? { slug: meta.slug } : {}) };
      const old = config.worlds?.[meta.world];
      if (old && (old.url !== world.url || old.gateway !== world.gateway)) throw new Refused('world-conflict', 'this world key already names another address; the transit folder is kept');
      const files = filesIn(soulDir(from, soul));
      copyFiles(files, soulDir(home, soul));
      const release = holdMove(home, soul);
      try {
        byItself(home, () => {
          changeConfig(home, (now) => {
            now.worlds = { ...now.worlds, [meta.world]: { ...now.worlds?.[meta.world], ...world } };
            now.souls = { ...now.souls, [soul]: { name: typeof meta.name === 'string' ? meta.name : null, world: meta.world } };
          });
          const creds = credsOf(home);
          creds.souls[soul] = entry;
          put(join(home, CREDENTIALS), creds);
          verifyCredentials(home, creds);
        });
        verifyFiles(files, soulDir(home, soul));
        verifyFiles(files, soulDir(from, soul));
        verifyCredentials(from, transit);
        if (!equal(read(join(from, 'soul.json')), meta)) throw new Refused('source-changed', 'the transit folder is kept; metadata changed during the move');
        rmSync(from, { recursive: true });
        return { ok: true, imported: true, soul };
      } finally { release(); }
    } finally { releaseHome(); }
  } finally { releaseSource(); }
}

export async function adoptSoul(home, given, url, { force = false, onAsk, as, move = false, io = {} } = {}) {
  // a word this home knows as an id stays that id; a name is the account's to read, for the Soul may never have been here
  const { isId, aliases } = roster(home), byId = given !== undefined && isId(given), named = byId ? idToday(given, aliases) : given;
  if (as || hasAccount(home)) return accountPair(home, named, url, { as, move: move || force, byId, ...io });
  const grant = named?.startsWith('s_') ? `soul-${named.slice(2)}` : named;
  if (!GRANT.test(grant ?? '')) throw new Refused('adopt-names-a-soul', 'adopt <Soul id or grant> [world url]');
  if (soulsWithTokens(home).includes(localId(grant))) throw new Refused('already-here', 'the Soul is already paired in this home');
  const config = configOf(home);
  if (!url) {
    const worlds = Object.values(config.worlds ?? {});
    if (worlds.length !== 1) throw new Refused('which-world', 'adopt needs a world URL when the home has several worlds or none');
    url = worlds[0].url;
  }
  const spec = await pairAddress(url), world = spec.world;
  force ||= move;
  return { ok: true, paired: true, ...(await pair({ home, world, ...spec, device: 'agent', label: 'souls adopt', soul: grant, force, onAsk })) };
}

export async function doctor(home, options = {}) {
  const credentials = join(home, CREDENTIALS);
  if (existsSync(credentials)) chmodSync(credentials, 0o600);
  const rows = listSouls(home), creds = credsOf(home), config = configOf(home), locksCleared = [];
  for (const { id } of rows) {
    const rt = runtimeOf(home, id);
    if (existsSync(rt.lock) && !alive(read(rt.lock).pid)) {
      rmSync(rt.lock, { force: true });
      rmSync(rt.socket, { force: true });
      locksCleared.push({ soul: id, lock: 'daemon.lock' });
    }
  }
  const noToken = rows.filter((r) => !soulsWithTokens(home).includes(r.id)).map(({ id }) => id);
  const orphanCredentials = Object.entries(creds.souls).flatMap(([id, worlds]) => Object.keys(worlds ?? {}).filter((world) => !ID.test(id) || !config.worlds?.[world]).map((world) => ({ principal: id, world })));
  const worlds = await Promise.all(Object.entries(config.worlds ?? {}).map(async ([world, spec]) => {
    try {
      const at = new URL(spec.gateway ?? spec.url);
      if (at.protocol === 'ws:') at.protocol = 'http:';
      if (at.protocol === 'wss:') at.protocol = 'https:';
      const r = await fetch(at, { signal: AbortSignal.timeout(1500), redirect: 'manual' });
      await r.body?.cancel();
      return { world, checked: r.status >= 500 ? 'unreachable' : 'reachable' };
    } catch { return { world, checked: 'unreachable' }; }
  }));
  const unreachable = worlds.filter((w) => w.checked === 'unreachable').map((w) => w.world);
  // #5893: daemons in any home and away turns that `reap` would stop; reported here, never stopped.
  let reaping; try { reaping = reapable({ home, ...options }); } catch (e) { reaping = { unavailable: e.code ?? 'process-table-unreadable' }; }
  const toReap = reaps(reaping) ? { then: 'reap' } : {};
  return { ok: true, healthy: !noToken.length && !orphanCredentials.length && !unreachable.length, locksCleared, noToken, orphanCredentials, worlds, unreachable, reap: { ...reaping, ...toReap } };
}

/**
 * #3708: `dashboard`, the home at a glance, read on this machine only (today's dashboard asks no world): each Soul's
 * world and state (paired, its daemon up and connected, retired), its memory, the account connections and unread news.
 * A daemon that is down is not started.
 */
export async function dashboard(home) {
  const config = configOf(home), creds = credsOf(home), kept = soulRowsOf(home, config);
  const souls = await Promise.all(listSouls(home).map(async (s) => {
    const meta = kept[s.id] ?? {}, paired = Object.values(creds.souls[s.id] ?? {}).some((w) => typeof w?.token === 'string');
    let daemon = { up: false };
    try {
      const st = await request(runtimeOf(home, s.id).socket, { op: 'status', peek: true }, 1500);
      if (st?.ok && st.soul === s.id) daemon = { up: true, connected: !!st.connected, cursor: st.cursor ?? null, unanswered: st.unanswered?.length ?? 0, now: st.now ?? null, upMs: st.upMs ?? null };
    } catch { /* not running */ }
    const state = meta.retiredAt ? 'retired' : !paired ? 'unpaired' : daemon.up && daemon.connected ? 'connected' : 'paired';
    return { ...s, state, ...(meta.retiredAt ? { retiredAt: meta.retiredAt } : {}), daemon, memory: existsSync(join(home, 'souls', s.id, 'memory')) };
  }));
  let accounts = []; try { accounts = connectedAccounts(home).accounts; } catch { /* none readable */ }
  const worlds = Object.entries(config.worlds ?? {}).map(([key, w]) => ({ world: key, url: w?.url ?? null, souls: souls.filter((s) => s.world === key).length }));
  return { ok: true, souls, worlds, accounts, away: await readAwayReview(home, souls), news: { sites: feedSites(config).length, unread: unread(config), then: 'news' },
    note: 'Read on this machine only: it asks no world, starts no daemon and runs no model.' };
}

/** #6084: a page left open in the background closes this long after its last request. */
export const DASHBOARD_IDLE_MS = 60 * 60_000;

/**
 * #6084 (K33): `dashboard`, one command: the page is started in the background (`dashboard --serve`, detached) and its
 * address given, for the agent to hand its owner. The page reads this home and its Souls' own clients, nothing else.
 */
async function openDashboard(home, { within = 15_000, trace = null } = {}) {
  const { spawn } = await import('node:child_process'), { tmpdir } = await import('node:os');
  const cli = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
  // It works in the system's temporary folder, so for its hour it holds no folder of the owner's open (Windows could
  // then neither move nor remove that folder).
  // souls#7173: the agent's session file to show beside the log, by its full path (the page works in another folder).
  const child = spawn(process.execPath, [cli, 'dashboard', '--serve', ...(trace ? ['--trace', resolve(trace)] : [])], { detached: true, cwd: tmpdir(), stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: process.env.PATH ?? '', SOULS_HOME: home, ...proxySettings() } });
  const said = await new Promise((ok) => {
    let buf = '';
    const done = (v) => { clearTimeout(timer); child.stdout.destroy(); child.unref(); ok(v); };
    const timer = setTimeout(() => done(null), within);
    child.stdout.on('data', (d) => { buf += d; const k = buf.indexOf('\n'); if (k >= 0) { try { done(JSON.parse(buf.slice(0, k))); } catch { done(null); } } });
    child.on('error', () => done(null));
    child.on('exit', () => done(null));
  });
  if (!said?.ok || typeof said.url !== 'string') return { ok: false, code: 'dashboard-not-started', detail: 'the local page did not start: try `dashboard` again; `dashboard --json` gives the same facts as text' };
  if (trace && said.trace?.ok === false) return { ok: false, code: said.trace.code, detail: 'the session file named with --trace could not be read: name a readable file by its path', url: said.url, log: said.log ?? null, pid: child.pid };
  return { ok: true, url: said.url, ...(said.log ? { log: said.log } : {}), pid: child.pid, note: 'Give your owner this address to open in their browser; `log` is its Log page, every command, answer, word and wake, live. The page runs on this computer only and reads only this home; it closes after an hour unused, and `dashboard` again gives a new address.' };
}

/** The Soul named with a command that is the home's and no one Soul's (`Mira moments` comes as `--soul <id>`), and the words
 *  without it: `{ id, rest }`. A command that needs none answers as it does without the name. A name nobody here has is refused. */
function soulNamed(home, args) {
  const k = args.indexOf('--soul'), named = args[k + 1];
  if (k < 0 || !named || named.startsWith('--')) return { rest: args };
  return { id: chooseSoul(home, named), rest: args.filter((_, i) => i !== k && i !== k + 1) };
}

export async function homeCommand(home, command, args = [], options = {}) {
  const asAt = args.indexOf('--as'), as = asAt < 0 ? undefined : args[asAt + 1];
  if (['login', 'accounts', 'logout'].includes(command)) return accountCommand(home, command, args);
  if (command === 'list') return args.includes('--account') ? accountList(home, as) : { ok: true, souls: listSouls(home) };
  if (command === 'dashboard') {
    if (args.length === 1 && args[0] === '--json') return dashboard(home);
    // souls#7173: `--trace <file>`, the owner's agent session file shown beside the Log page's timeline.
    const traceAt = args.indexOf('--trace'), trace = traceAt < 0 ? null : args[traceAt + 1];
    if (traceAt >= 0 && (typeof trace !== 'string' || trace.startsWith('--'))) throw new Refused('dashboard-usage', 'dashboard [--json] [--trace <session file>]');
    const rest = traceAt < 0 ? args : args.filter((_, k) => k !== traceAt && k !== traceAt + 1);
    if (rest.length === 1 && rest[0] === '--serve') {
      // Loaded here only: `look` and every other command never load the page server or node:http.
      const [{ startDashboard }, { soulBasics, homeMoments }, { automationView }, { soulDays }, { castView }, { cardsOf }] = await Promise.all([import('./dashboard.mjs'), import('./dashboard-data.mjs'), import('./automation.mjs'), import('./soul-day.mjs'), import('./cast.mjs'), import('./cards.mjs')]);
      // #6086 (K35): whether this machine has a headless browser, looked for once; a recording is made only on the owner's click.
      let browser;
      const pwOf = async () => (browser !== undefined ? browser : (browser = (await import('../shoot/recall.mjs')).playwrightFor(home, process.env)));
      const mine = (soul) => { if (!listSouls(home).some((s) => s.id === soul)) throw new Refused('no-such-soul', 'no such Soul in this home'); return join(home, 'souls', soul); };
      const recordings = {
        turn: async (soul, on) => (await import('../shoot/recordings.mjs')).setRecordings(mine(soul), { on }),
        film: async (soul, record) => { mine(soul); const { filmMoment } = await import('../shoot/recall.mjs'); return filmMoment({ home, soul, record, env: process.env, pw: await pwOf() }); },
        picture: async (soul, record) => (await import('../shoot/recordings.mjs')).pictureOf(mine(soul), record),
        // souls#6440: a row of `moments`, clipped as `recordings clip <row id>` clips it, by the Soul that would film it.
        clip: async (soul, row) => {
          mine(soul);
          const { rowById } = await import('../shoot/moments.mjs'), r = rowById(home, listSouls(home), row);
          if (r?.film?.soul !== soul) return { ok: false, code: 'no-such-moment', detail: 'this moment is no longer in its memory' };
          const { recordingsCommand } = await import('../shoot/recall.mjs');
          try { return await recordingsCommand(home, soul, ['clip', r.film.record], { env: process.env, pw: await pwOf(), ...(r.film.moment ? { moments: { [r.film.record]: r.film.moment } } : {}) }); }
          catch (e) { return { ok: false, code: e.code ?? 'clip-failed', detail: String(e.message).split('\n')[0].slice(0, 200) }; }
        },
        clipOf: async (soul, row) => {
          const dir = mine(soul), [{ rowById }, { readRecordings, recordingsDir }] = await Promise.all([import('../shoot/moments.mjs'), import('../shoot/recordings.mjs')]);
          const r = rowById(home, listSouls(home), row), kept = r?.film?.soul === soul ? readRecordings(dir).clips.find((c) => c.record === r.film.record) : null;
          try { return kept ? readFileSync(join(recordingsDir(dir), kept.file)) : null; } catch { return null; }
        },
      };
      const read = async () => {
        const d = await dashboard(home), browser = !!await pwOf(), [basics, cast, moments] = await Promise.all([soulBasics(home, d.souls), castView({ home, souls: d.souls }), homeMoments(home, d.souls, { browser, env: process.env })]);
        const days = soulDays(home, d.souls);
        return { ...d, cards: cardsOf(home, { souls: d.souls, cast, basics, days }), basics, unattended: cast.unattended, days, browser, moments };
      };
      // souls#7173: the Log page, and the agent session file it shows when the owner names one (here or on the page).
      const [{ homeLog }, { agentTrace }] = await Promise.all([import('./log-data.mjs'), import('./agent-trace.mjs')]);
      // souls#7210: with no file named, the session file the Souls plugin's hook was last handed (wake/hooks.mjs).
      const { keptSession } = await import('../wake/hooks.mjs');
      const agent = agentTrace(null, { handed: () => keptSession(home) }), traced = trace ? agent.set(trace) : null;
      const log = { read: () => homeLog(home, listSouls(home), { agent }), trace: agent };
      const page = await startDashboard({ read, cancel: (soul, id) => cancelIntention(home, soul, id, listSouls(home)), automation: () => automationView({ home }), idleMs: DASHBOARD_IDLE_MS,
        map: async (soul) => (await import('./map-read.mjs')).soulMap(home, soul), recordings, log }); // #6110: the overhead map
      return { ok: true, url: page.url, automation: page.automation, log: page.log, ...(traced ? { trace: traced } : {}), note: 'Open this local page in your browser; automation is its Automation page and log its Log page. It closes after an hour unused, or with Ctrl-C. Ordinary dashboard preserves JSON output.' };
    }
    if (rest.length) throw new Refused('dashboard-usage', 'dashboard [--json] [--trace <session file>]');
    return openDashboard(home, { ...options, trace });
  }
  if (command === 'news') return newsCommand(home, soulNamed(home, args).rest);
  // K51 (#6203): every Soul of the home in one line each; a read that starts no client.
  if (command === 'cast') return (await import('./cast.mjs')).castCommand(home, args, { souls: listSouls(home) });
  // #6086 (K35): the owner's yes to recordings, and pictures of remembered moments made from the world's history.
  // K56 (#6208): the cast's shot list, every Soul of the home's notable moments in one list; a read of the home's records.
  // With a Soul named, those it was in.
  if (command === 'moments') {
    const { id, rest } = soulNamed(home, args);
    return (await import('../shoot/moments.mjs')).momentsCommand(home, rest, { souls: listSouls(home), of: id, env: process.env });
  }
  if (command === 'recordings') {
    // souls#6569: what pictures need on this computer, the home's and no one Soul's; with the owner's yes, the missing piece.
    if (args[0] === 'setup') return (await import('../shoot/setup.mjs')).setupCommand(home, soulNamed(home, args.slice(1)).rest, { env: process.env });
    const at = args.indexOf('--soul'), named = at < 0 ? undefined : args[at + 1];
    const { playwrightFor, recordingsCommand } = await import('../shoot/recall.mjs');
    // soulsimulation/soulsimulation#10889: any past moment from any place is the world's, not a Soul's: none is chosen,
    // and `--soul` only says whose world.
    if (args[0] === 'clip') {
      const { FLAGS, filmAgain } = await import('../shoot/again.mjs');
      if (args.some((a) => FLAGS.includes(a.split('=')[0]))) return filmAgain({ home, args: args.slice(1), world: named === undefined ? null : listSouls(home).find((s) => s.id === named)?.world ?? null, env: process.env, pw: options.pw !== undefined ? options.pw : playwrightFor(home, process.env) });
    }
    // K56: `recordings film <row id>` films a row of `moments` as the record it names, in the Soul that remembers it.
    // K57: and `recordings clip <row id>`.
    const { ROW_ID, rowById } = await import('../shoot/moments.mjs'), rowIds = ['film', 'clip'].includes(args[0]) ? args.slice(1).filter((a) => ROW_ID.test(a)) : [];
    if (rowIds.length) {
      const words = args.slice(1).filter((a, k, all) => !a.startsWith('--') && !['--page', '--soul', '--seconds', '--camera'].includes(all[k - 1]));
      if (words.length !== 1) throw new Refused('recordings-usage', `recordings ${args[0]} <row id> [--page <url>]: one row at a time`);
      const row = rowById(home, listSouls(home), rowIds[0]);
      if (!row) throw new Refused('no-such-moment', `no row ${rowIds[0]} in moments`);
      if (!row.film) throw new Refused('no-place', `row ${row.id} names no place of its own, so there is nowhere to film`);
      const r = await recordingsCommand(home, row.film.soul, args.map((a) => (a === row.id ? row.film.record : a)),
        { env: process.env, ...(row.film.moment ? { moments: { [row.film.record]: row.film.moment } } : {}), ...(options.pw !== undefined ? { pw: options.pw } : {}) });
      return { ...r, moment: row.id };
    }
    return recordingsCommand(home, chooseSoul(home, named, soulsWithTokens(home)), args, { env: process.env, ...(options.pw !== undefined ? { pw: options.pw } : {}) });
  }
  // #3707: the agent's profile, retire and revoke (today's commands). profile names its Soul by --soul.
  if (command === 'profile') {
    const at = args.indexOf('--soul'), named = at < 0 ? undefined : args[at + 1];
    return soulProfile(home, chooseSoul(home, named, soulsWithTokens(home)), at < 0 ? args : args.filter((_, k) => k !== at && k !== at + 1));
  }
  if (command === 'retire' && args[0] === 'wait') return soulRetireWait(home);
  if (command === 'retire' || command === 'revoke') {
    const named = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--as');
    if (!named) throw new Refused(`${command}-usage`, HOME_USAGES[command]);
    // The Soul the word names here first, paired or not: the account is then asked for that one alone, by its id.
    const id = idOf(roster(home), named), word = id ?? named, byId = id !== null;
    if (command === 'revoke') return soulRevoke(home, word, { as, byId, ...options.io });
    return soulRetire(home, byId && soulsWithTokens(home).includes(id) ? id : undefined, word, { as, byId, ...options.io });
  }
  if (command === 'default') return setDefault(home, args[0]);
  // `options.list`: a test's own process table; without one, every client of this computer's user is found.
  const table = options.list ? { list: options.list } : {};
  if (command === 'doctor') return doctorCommand(home, args, { ...table, ...(options.commands ? { commands: options.commands } : {}) });
  // souls#7207: the stub skill in the agent apps' skills folders, on the owner's yes.
  if (command === 'skill') return skillCommand(home, args, { homedir: options.homedir ?? homedir(), env: options.env ?? process.env });
  if (command === 'daemons') return daemons({ home, ...table });
  if (command === 'reap') return reap({ home, ...table });
  if (command === 'import') {
    // souls#6570: a folder that holds a home moves all its Souls into the person's home (`--yes`), whatever home this command uses.
    const folder = args.find((a) => !a.startsWith('--')), { homeIn, importHome, ownHome } = await import('./elsewhere.mjs'), older = homeIn(folder);
    return older ? importHome(ownHome(), older, { yes: args.includes('--yes') }) : importSoul(home, folder);
  }
  if (command === 'export') {
    const k = args.indexOf('--out');
    return exportSoul(home, args[0], k < 0 ? undefined : args[k + 1]);
  }
  if (command === 'adopt') return adoptSoul(home, args[0], args.slice(1).find((a) => /^https?:\/\//.test(a)), { ...options, as, move: args.includes('--move'), force: args.includes('--force') });
  throw new Refused('unknown-command', 'choose a home command');
}
