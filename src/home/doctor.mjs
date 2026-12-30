// #6073 (K22): `doctor` finds what is wrong with a home in one plain sentence each, and `doctor --fix` repairs what
// cannot lose data. The cases seen in practice:
//
//   settings-damaged   config.json does not read; --fix puts back the last good copy (`config.last-good.json`)
//   stale-world        a world in the settings that no Soul here uses and that does not answer; dropped by
//                      `--fix --drop <world>` only, once the owner says yes
//   no-route           a Soul holds a login for a world the settings cannot reach; --fix puts the world back from the
//                      last good copy when it is there, else names the step (`upgrade`, or pairing again)
//   client-missing,    the folder's `soul.mjs` (the file the guide names) or the home's `bin/eden.mjs` is missing, or
//   client-old         one is an older copy than the other; --fix copies the newer over
//   dead-lock          a Soul's `runtime/daemon.lock` whose process ended (or whose process id now belongs to another
//                      program, holder.mjs); --fix removes it
//   move-lock          soulsimulation/soulsimulation#9910: the lock of an `export` or `import` that was cut short (`.move.lock`, in
//                      the home and in the folder the Soul moved through), which stops every later move; said with where
//                      the Soul is whole. --fix removes it; a move never does, so that no login ends up in two places
//   state-damaged      a Soul's `runtime/daemon.json` that does not read as an object (cut short by a crash or a
//                      power cut, souls#6348); --fix keeps it and removes it, and the Soul's client starts from an
//                      empty state (the daemon sets such a file aside itself too, at its start)
//   memory-cut         soulsimulation/soulsimulation#9898: the last line of a Soul's memory log was cut off as it was
//                      written (a power cut, a full disk). Nothing to repair: the Soul's client sets the line aside
//                      beside the log the next time it reads or writes its memory
//   memory-damaged     a line before the last does not read, or the log cannot be opened: the client refuses the whole
//                      memory and changes nothing. The owner's to mend; doctor names the line and the steps
//   client-not-starting  after --fix repaired a Soul's dead lock or damaged state, its client was started (`status`)
//                      and did not start; the log's last line says why. `healthy` is false while it is so
//   no-history         a world a Soul here uses whose settings name no `history` (souls#6346: a Soul paired before
//                      pairing read the world's bootstrap); --fix asks the world (`historyOf`) and writes what it names.
//                      A world that publishes none is a note, not a problem. `upgrade` does the same fill.
//   credentials-refused  soulsimulation/soulsimulation#9556: the file a Soul's login is kept in (`credentials.json`, or
//                      its lock `locks/credentials.lock`) cannot be written: a computer's rules (a sandbox, an agent
//                      app's file rules) may keep the client from those names. Pairing then stops after the owner's
//                      approval. The owner's to decide; doctor tries each write and leaves nothing behind
//   client-blocked     this computer's rules (a chat app's sandbox) keep the command that ran doctor from a Soul's client:
//                      its socket may not be asked, or, with no client running, none may be made. Every command but a few
//                      then ends `client-blocked`. The owner's to decide; doctor tries both and leaves nothing behind
//   home-elsewhere     souls#6570, never a fault (beside the problems, in `also`; `healthy` and --fix do not see it): an
//                      older home than the one beside the client that was run, by its folder, its Souls' names and the
//                      one command that moves them (`import <folder>`, elsewhere.mjs); and a Soul left part-way in a move
//   owner-notes        souls#7207, never a fault (in `also`): a line of the owner's notes, `~/.souls/owner.md`, that runs
//                      a command this client no longer answers
//   memory-line-kept   soulsimulation/soulsimulation#9898, never a fault (in `also`): lines a Soul's client set aside from
//                      its memory log, and where
//   skill-earlier      souls#8099, never a fault (in `also`): an agent app's Souls skill that still runs `~/souls/soul.mjs`,
//                      and `skill install`, which writes the current one over it
//
// Everything a repair replaces or removes is kept first under `doctor/<when>/`. A Soul's folder, its memory and every
// login stay as they are: `credentials.json` is never read for more than which Soul holds a login where.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { isAbsolute, join } from 'node:path';
import { byItself } from './lock.mjs';
import { CREDENTIALS, KEPT_FROM, atSocket, folderOf, runtimeOf, seatIsPrivate, soulRowsOf } from './home.mjs';
import { slugOf } from './world-key.mjs';
import { loginFaults } from './keeps.mjs';
import { processes, reachOf, reapable, reaps } from './daemons.mjs';
import { holding } from './holder.mjs';
import { sharedTable } from '../away/process.mjs';
import { historyOf } from '../pair/address.mjs';
import { call, request } from '../daemon/client.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { commandPath, commandWord } from '../cli/command-names.mjs';
import { clientVersions, keptStanding } from '../upgrade/served.mjs';
import { notStartedSinceBoot, startupOf } from './startup.mjs';
import { OWNER_NOTES, ownerNotes, staleNoteLines } from '../help/pages.mjs';
import { earlierStubs } from './stub.mjs';
import { fetchFresh } from './fetch.mjs';
import { homedir as personFolder } from 'node:os';
import { CUT_PIECE, openMemoryFolder } from '../soul/memory-folder.mjs';

export const LAST_GOOD = 'config.last-good.json';
const CONFIG = 'config.json';
const KEPT = 'doctor';
const MOVE_LOCK = '.move.lock';
const SOUL_ID = /^[sc]_[A-Za-z0-9_-]+$/;
// A token of this client: `soul-<scope>-<n>.<secret>` or a creator's. Only its shape is read, never printed.
const V2_TOKEN = /^(soul|creator)-[0-9a-f]{32}-\d+\.[0-9a-f]{64}$/;
const CLI = commandPrefix();
/** The folder's client file, the one the guide names (K37 #6088); the home's own stays `bin/eden.mjs` (frozen). */
const NAME = 'soul.mjs';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Why settings text is damaged, or null when it is good: it must be a JSON object whose `worlds` and `souls` are objects. */
export function damageOf(text) {
  let c;
  try { c = JSON.parse(text); } catch { return 'it is not readable JSON'; }
  if (!isObject(c)) return 'it is not a settings object';
  for (const k of ['worlds', 'souls']) if (k in c && !isObject(c[k])) return `its "${k}" is not a list by name`;
  return null;
}

const readText = (file) => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
function putFile(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

/** The worlds a Soul here holds a login for that `a` gives a connection address and `b` no longer does. */
function routesLost(home, a, b) {
  const has = (c, k) => typeof c?.worlds?.[k]?.gateway === 'string';
  return Object.values(logins(home).held).flat().filter((k) => has(a, k) && !has(b, k));
}

/**
 * Keeps `config.last-good.json`, a copy of the settings as they last read whole: now, and again when this process
 * ends, so each command that writes the settings leaves its good copy behind it. A damaged file is never copied, nor
 * one that took away the address of a world a Soul here holds a login for: that copy is what `doctor --fix` puts back.
 */
export function keepGoodSettings(home) {
  const keep = () => {
    try {
      const text = readText(join(home, CONFIG)), kept = readText(join(home, LAST_GOOD));
      if (text === null || damageOf(text) || kept === text) return;
      if (kept !== null && !damageOf(kept) && routesLost(home, JSON.parse(kept), JSON.parse(text)).length) return;
      putFile(join(home, LAST_GOOD), text);
    } catch { /* a home that cannot be written keeps the copy it has */ }
  };
  keep();
  process.once('exit', keep);
}

// Errors whose cause is one of the five cases: the failing answer names `doctor`.
const HOME_CODES = new Set(['home-unreadable', 'no-gateway', 'token-not-a-soul-token', 'pair-world-routing', 'former-world-missing',
  'former-world-invalid', 'directory-not-answering', 'which-world']);
const DAEMON_CODES = new Set(['daemon-not-started', 'daemon-not-answering', 'ENOENT', 'ECONNREFUSED']);
export const DOCTOR_LINE = `\`${CLI} doctor\` says what is wrong with this home in plain words, and \`${CLI} doctor --fix\` repairs what is safe to.`;

/** A failing answer, with `doctor` named when its code is one of the five cases (a daemon's only when a lock is dead). */
export function withDoctor(answer, home) {
  const code = answer?.code;
  if (answer?.ok !== false || !code) return answer;
  if (code === 'home-unreadable' && /credentials/.test(answer.detail ?? '')) return answer;
  // A daemon that would not start says why in its detail (`not started: no-gateway`), or a dead lock stopped it.
  const said = String(answer.detail ?? '').match(/\b[a-z]+(?:-[a-z]+)+\b/g) ?? [];
  const daemon = DAEMON_CODES.has(code) && (said.some((c) => HOME_CODES.has(c)) || (home && deadLocks(home).length));
  return HOME_CODES.has(code) || daemon ? { ...answer, doctor: DOCTOR_LINE } : answer;
}

/**
 * What the lock `file` holds when nobody holds it any more: `{...what it says, why}`, `why` being `ended`, `other` (its
 * process number is another program's now) or `empty`. Null for no lock or a held one.
 */
function deadLock(file, options) {
  const text = readText(file);
  if (text === null) return null;
  let held = null; try { held = JSON.parse(text); } catch { /* a lock being written, or broken */ }
  if (!Number.isSafeInteger(held?.pid)) {
    // A lock just made is written a moment later (daemon.mjs `takeLock`): only an old empty one is dead.
    try { return Date.now() - statSync(file).mtimeMs > 10_000 ? { pid: null, why: 'empty' } : null; } catch { return null; }
  }
  const why = holding(file, held.pid, { born: held.born ?? '', ...options });
  return why === 'held' ? null : { ...held, why };
}

/**
 * Each Soul folder's `daemon.lock` whose process has ended: `{soul, pid, why}`. A live holder is never taken for dead,
 * whether a client or a move, which holds the lock with its own command's process (commands.mjs `holdMove`).
 */
export function deadLocks(home, options) {
  let ids = [];
  try { ids = readdirSync(join(home, 'souls')).filter((id) => SOUL_ID.test(id)); } catch { return []; }
  const out = [];
  for (const soul of ids) {
    const dead = deadLock(join(home, 'souls', soul, 'runtime', 'daemon.lock'), options);
    if (dead) out.push({ soul, pid: dead.pid, why: dead.why });
  }
  return out;
}

/**
 * soulsimulation/soulsimulation#9910: the move that was cut short and left its lock in `home` (commands.mjs `guardMove`): `{move, soul,
 * folder, files, here, there}`: its lock files, and whether the home and the folder it moved through hold the Soul's
 * login. A lock of an earlier client names no Soul and no folder. Null while a move runs, or none was cut.
 */
export function deadMove(home, options) {
  const lock = join(home, MOVE_LOCK), dead = deadLock(lock, options);
  if (!dead) return null;
  const folder = typeof dead.folder === 'string' && isAbsolute(dead.folder) ? dead.folder : null, soul = SOUL_ID.test(dead.soul ?? '') ? dead.soul : null;
  const files = [lock, ...(folder && deadLock(join(folder, MOVE_LOCK), options) ? [join(folder, MOVE_LOCK)] : [])];
  const holds = (at) => !!at && !!soul && !!logins(at).held[soul];
  return { move: ['export', 'import'].includes(dead.move) ? dead.move : null, soul, folder, files, here: holds(home), there: holds(folder) };
}
/** What doctor says of it, and what is left to do once its lock is gone. */
function moveSaid(home, config, m) {
  const who = m.soul ? (config ? nameOf(config, m.soul) : m.soul) : 'a Soul', left = m.soul && existsSync(join(home, 'souls', m.soul));
  const where = m.here ? `The Soul is whole here${m.there ? `; ${m.folder} holds a copy with the same login` : ''}.`
    : m.there ? `The Soul is whole in ${m.folder}${left ? `; .souls/souls/${m.soul} here is ${m.move === 'import' ? 'an unfinished copy' : 'what is left of it'}` : ''}.`
      : 'Its lock does not say where that Soul is whole: look before you move it again.';
  const then = m.here && m.there ? ` Bring that copy into no other home: delete ${m.folder} once the Soul runs here.`
    : m.there && m.move === 'import' ? ` Then ${left ? `rename .souls/souls/${m.soul} and ` : ''}run \`${CLI} import ${commandPath(m.folder)}\` again.` : '';
  return { say: `${m.move === 'export' ? `The export of ${who}` : m.move === 'import' ? `The import of ${who}` : 'A move of a Soul'} was cut short and left its lock, .souls/${MOVE_LOCK}, so no Soul can move. ${where}`,
    fix: `\`${CLI} doctor --fix\` removes the lock (a copy is kept).${then}` };
}

/** Each Soul folder's `runtime/daemon.json` that does not read as an object (souls#6348): `[soul]`. */
export function damagedStates(home) {
  let ids = [];
  try { ids = readdirSync(join(home, 'souls')).filter((id) => SOUL_ID.test(id)); } catch { return []; }
  return ids.filter((soul) => {
    const text = readText(join(home, 'souls', soul, 'runtime', 'daemon.json'));
    if (text === null) return false;
    try { return !isObject(JSON.parse(text)); } catch { return true; }
  });
}

// What the memory log's reader says of a line of a newer client: another version, or this version with an event type or a
// field that was added to it since (`correction` and its `closes` were).
const NEWER = /unsupported machine log|unknown public event type|unknown record field/;

/**
 * soulsimulation/soulsimulation#9898: each Soul folder's memory log as its client would find it, read only:
 * `[{soul, state, line, why, kept}]`. `state` is `whole`, `cut` or `damaged` (`line`: which, when it is one line; `why`:
 * `newer` for a line of a form this client does not know, else what refused); `kept`: the cut-off lines set aside.
 */
export function memoryLogs(home) {
  let ids = [];
  try { ids = readdirSync(join(home, 'souls')).filter((id) => SOUL_ID.test(id)); } catch { return []; }
  return ids.flatMap((soul) => {
    const dir = join(home, 'souls', soul), logs = join('memory', 'log');
    let kept = [];
    try { kept = readdirSync(join(dir, logs)).filter((n) => CUT_PIECE.test(n)); } catch { return []; }
    try {
      const { state } = openMemoryFolder(dir, { logs, look: true });
      return state === 'none' ? [] : [{ soul, state, kept }];
    } catch (e) {
      return [{ soul, state: 'damaged', line: e.line ?? null, why: NEWER.test(e.message) ? 'newer' : e.code ?? e.message, kept }];
    }
  });
}

/** The version of a client file: `{version, served}` (served: false for a client of the earlier line), or null. */
export function clientIn(file) {
  const t = readText(file);
  if (t === null) return null;
  return { version: /^const VERSION = "(\d+\.\d+\.\d+)";$/m.exec(t)?.[1] ?? null, served: /^const FILES = /m.test(t), line: /^const LINE = "([a-z][a-z0-9-]*)";$/m.exec(t)?.[1] ?? null };
}
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };

function readConfig(home) {
  const text = readText(join(home, CONFIG));
  if (text === null) return { config: {}, damage: null };
  const damage = damageOf(text);
  return { config: damage ? null : JSON.parse(text), damage };
}
function lastGood(home) {
  const text = readText(join(home, LAST_GOOD));
  return text !== null && !damageOf(text) ? JSON.parse(text) : null;
}

/** Which Soul holds a login in which world, by the home's keys: `{soul: [world]}`. No token leaves this function. */
function logins(home) {
  let creds = {};
  try { creds = JSON.parse(readFileSync(join(home, CREDENTIALS), 'utf8')); } catch { return { held: {}, earlier: {} }; }
  const held = {}, earlier = {};
  for (const [soul, worlds] of Object.entries(isObject(creds.souls) ? creds.souls : {})) {
    for (const [world, entry] of Object.entries(isObject(worlds) ? worlds : {})) {
      if (typeof entry?.token !== 'string') continue;
      (held[soul] ??= []).push(world);
      if (!V2_TOKEN.test(entry.token)) (earlier[soul] ??= []).push(world);
    }
  }
  return { held, earlier };
}

const where = (w) => { try { return new URL(w?.url ?? w?.gateway).host; } catch { return 'no address'; } };
const nameOf = (config, soul) => (typeof config.souls?.[soul]?.name === 'string' && config.souls[soul].name.trim() ? `${config.souls[soul].name.trim()} (${soul})` : soul);

/** Whether a world answers at all, at its connection address else its page; any answer below 500 counts. */
async function answers(w, get, within) {
  try {
    const at = new URL(w?.gateway ?? w?.url);
    if (at.protocol === 'ws:') at.protocol = 'http:';
    if (at.protocol === 'wss:') at.protocol = 'https:';
    const r = await get(at.href, { signal: AbortSignal.timeout(within), redirect: 'manual' });
    await r.body?.cancel?.();
    return r.status < 500;
  } catch { return false; }
}

/**
 * What is wrong with `home`: `{problems: [{case, subject, say, fix, repair}], worlds}`. `repair` is `fix` (doctor --fix
 * does it), `owner` (it waits for the owner's yes or their step) or `none`. Reads only; asks each world's address once.
 */
export async function diagnose(home, options = {}) {
  const { get = fetchFresh, within = 1500, platform } = options;
  const problems = [], notes = unchecked(home, platform);
  const { config: asKept, damage } = readConfig(home), config = asKept && { ...asKept, souls: soulRowsOf(home, asKept) };
  if (damage) {
    const good = lastGood(home);
    problems.push({ case: 'settings-damaged', subject: CONFIG, repair: good ? 'fix' : 'none',
      say: `The home's settings file, .souls/${CONFIG}, is damaged: ${damage}.`,
      fix: good ? `\`${CLI} doctor --fix\` puts back the last good copy and keeps the damaged one in .souls/${KEPT}/.`
        : 'No good copy of it is kept here, so doctor changes nothing: your owner can put back the file from a backup.' });
  }
  for (const d of deadLocks(home, options)) {
    problems.push({ case: 'dead-lock', subject: d.soul, repair: 'fix',
      say: `${config ? nameOf(config, d.soul) : d.soul}'s background process ended but left its lock${d.why === 'empty' ? ', empty' : d.why === 'other' ? ', and another program has its process number now' : ''}.`,
      fix: `\`${CLI} doctor --fix\` removes the lock (a copy is kept); the next command starts the Soul's client again.` });
  }
  const cut = deadMove(home, options);
  if (cut) problems.push({ case: 'move-lock', subject: MOVE_LOCK, repair: 'fix', ...moveSaid(home, config, cut) });
  for (const soul of damagedStates(home)) {
    problems.push({ case: 'state-damaged', subject: soul, repair: 'fix',
      say: `${config ? nameOf(config, soul) : soul}'s saved client state (runtime/daemon.json) is damaged, so its client cannot start from it.`,
      fix: `\`${CLI} doctor --fix\` keeps it and removes it; the Soul's client starts from an empty state and syncs again from the world (its wake rules and queue are lost).` });
  }
  const memories = memoryLogs(home);
  for (const m of memories.filter((x) => x.state !== 'whole')) problems.push(memoryProblem(m, config ? nameOf(config, m.soul) : m.soul));
  problems.push(...clientProblems(home), ...credentialsRefused(home));
  const also = [...await elsewhere(home, options), ...ownerNoteLines(home, options.commands), ...earlierStubLines(options), ...keptLines(memories, config)];
  if (!config) return { problems, worlds: [], also, ...(notes.length ? { notes } : {}) };

  const { held, earlier } = logins(home), worlds = isObject(config.worlds) ? config.worlds : {}, good = lastGood(home);
  for (const [soul, keys] of Object.entries(held)) {
    if (!SOUL_ID.test(soul) || config.souls?.[soul]?.retiredAt) continue;
    const routed = keys.find((k) => typeof worlds[k]?.gateway === 'string');
    if (routed) continue;
    const key = keys[0], back = keys.find((k) => typeof good?.worlds?.[k]?.gateway === 'string');
    const who = nameOf(config, soul);
    if (earlier[soul]?.includes(key)) {
      problems.push({ case: 'no-route', subject: soul, world: key, repair: 'owner',
        say: `${who} is a Soul of the earlier client: its login for world ${key} does not reach this client's worlds.`,
        fix: `\`${CLI} upgrade\` brings it across; your owner approves the link it gives. Doctor does not do this step.` });
    } else if (back) {
      problems.push({ case: 'no-route', subject: soul, world: back, repair: 'fix',
        say: `${who} has a login for world ${back}, but the settings ${worlds[back] ? 'have no address for its connection' : 'no longer name that world'}.`,
        fix: `\`${CLI} doctor --fix\` puts world ${back} back from the last good copy of the settings.` });
    } else {
      problems.push({ case: 'no-route', subject: soul, world: key, repair: 'owner',
        say: `${who} has a login for world ${key}, but the settings ${worlds[key] ? 'have no address for its connection' : 'no longer name that world'}, and no good copy has it.`,
        fix: `Pair it again with \`${CLI} pair <its world's address>\`; your owner approves. Its folder and memory stay as they are.` });
    }
  }

  problems.push(...await clientsKept(home, Object.keys(held).filter((s) => SOUL_ID.test(s) && !config.souls?.[s]?.retiredAt), config));

  const used = usedWorlds(asKept, held); // every row counts here: a world that any of them names is no stale one
  const [checked, histories] = await Promise.all([
    Promise.all(Object.entries(worlds).map(async ([world, w]) => ({ world, at: where(w), answers: await answers(w, get, within), used: used.has(world) }))),
    historyProblems(config, used, get),
  ]);
  problems.push(...histories.problems);
  const stale = checked.filter((w) => !w.used && !w.answers);
  for (const w of stale) {
    problems.push({ case: 'stale-world', subject: w.world, repair: 'owner',
      say: `World ${w.world} (${w.at}) is in the settings, but no Soul here uses it and it does not answer.`,
      fix: `Once your owner says yes, \`${CLI} doctor --fix --drop ${commandWord(w.world)}\` takes it out of the settings (a copy is kept).` });
  }
  notes.push(...histories.notes);
  // souls#7216: a repeating rule whose client has not run since the computer started does not run until something
  // starts it: a chat's next command, or the start entry (on the owner's yes).
  for (const n of notStartedSinceBoot(home, Object.keys(held), options.boot ?? {})) {
    const yes = startupOf(home)?.answer === 'yes';
    problems.push({ case: 'routine-not-started', subject: n.soul, repair: 'owner', rules: n.rules, lastRan: n.lastRan,
      say: `${nameOf(config, n.soul)}'s client has not run since this computer started, so its repeating ${n.rules.length === 1 ? 'rule' : 'rules'} (${n.rules.join(', ')}) ${n.rules.length === 1 ? 'does' : 'do'} not run.`,
      fix: `\`${CLI} status\` starts it now. ${yes ? 'The start entry should have started it: `automation` shows whether the computer holds it; `automation startup yes` writes it again.' : 'For it to start with the computer, ask your owner once: `automation startup yes` on their yes.'}` });
  }
  return { problems, worlds: checked, also, ...(notes.length ? { notes } : {}) };
}

/** soulsimulation/soulsimulation#9898: what is wrong with a Soul's memory log, and what to do. Doctor changes none of it. */
function memoryProblem({ soul, state, line, why }, who) {
  const file = `.souls/souls/${soul}/memory/log/memory-events.jsonl`;
  if (state === 'cut') {
    return { case: 'memory-cut', subject: soul, repair: 'none',
      say: `The last line of ${who}'s memory log (${file}) was cut off as it was written, as by a power cut or a full disk. Everything before it is whole.`,
      fix: `Nothing to do: the next time the Soul reads or writes its memory (\`${CLI} memory\`, \`look\`), its client keeps that line in a file beside the log and goes on.` };
  }
  const stops = 'so the Soul remembers nothing and nothing new is recorded';
  if (line === null) {
    return { case: 'memory-damaged', subject: soul, repair: 'owner', say: `${who}'s memory log (${file}) cannot be opened (${why}), ${stops}.`,
      fix: 'Doctor changes nothing here: your owner can see to what is named, or put the file back from a backup.' };
  }
  if (why === 'newer') {
    return { case: 'memory-damaged', subject: soul, repair: 'owner', line, say: `Line ${line} of ${who}'s memory log (${file}) is of a form this client does not know, ${stops}. A newer client may have written it.`,
      fix: `\`${CLI} upgrade\` brings the newest client. Doctor changes nothing here.` };
  }
  return { case: 'memory-damaged', subject: soul, repair: 'owner', line, say: `Line ${line} of ${who}'s memory log (${file}) is damaged, ${stops}. The file is as it was.`,
    fix: `Doctor changes nothing here. Your owner can put the file back from a backup; or stop the Soul's client (\`${CLI} quit\`), keep a copy of the file, take line ${line} out of it, and run doctor again: a later line that leans on it is named next.` };
}

/** soulsimulation/soulsimulation#9898: the cut-off lines kept beside a memory log, never a fault. */
const keptLines = (memories, config) => memories.filter((m) => m.kept.length).map(({ soul, kept }) => ({ case: 'memory-line-kept', soul, files: kept.map((n) => `souls/${soul}/memory/log/${n}`),
  say: `${kept.length === 1 ? 'A line' : `${kept.length} lines`} of ${config ? nameOf(config, soul) : soul}'s memory ${kept.length === 1 ? 'was' : 'were'} cut off while being written and ${kept.length === 1 ? 'is' : 'are'} kept in .souls/souls/${soul}/memory/log/ (${kept.join(', ')}); the memory goes on without ${kept.length === 1 ? 'it' : 'them'}.` }));

/** souls#6570: the older homes to name (`home-elsewhere`), read only; none when the client that ran names no home of its own. */
async function elsewhere(home, { own, list, platform } = {}) {
  try {
    const { olderHomes, ownHome } = await import('./elsewhere.mjs');
    return olderHomes({ home, own: own === undefined ? ownHome() : own, ...(list ? { list } : {}), ...(platform ? { platform } : {}) });
  } catch { return []; }
}

/**
 * souls#7207: a line of the owner's notes (`~/.souls/owner.md`, printed after the core by `help skill`) that runs a
 * command this client no longer answers: named beside the problems, never a fault; doctor never writes the file.
 */
function ownerNoteLines(home, commands) {
  const bytes = commands ? ownerNotes(home) : null;
  if (!bytes) return [];
  return staleNoteLines(bytes.toString('utf8'), commands).map(({ line, command }) => ({ case: 'owner-notes', line, command,
    say: `Line ${line} of your owner's notes (${OWNER_NOTES}) uses \`${command}\`, which this client no longer answers.` }));
}

/**
 * souls#8099: the agent apps' Souls skill written before the client moved to `~/.souls` runs `node ~/souls/soul.mjs`,
 * which the owner is told they may delete once its home has moved: named beside the problems, never a fault, with the
 * one command that writes the current skill over it (`skill install`, run by `~/.souls/soul.mjs`).
 */
function earlierStubLines({ homedir = personFolder(), env = process.env } = {}) {
  let files = [];
  try { files = earlierStubs({ homedir, env }); } catch { return []; }
  if (!files.length) return [];
  return [{ case: 'skill-earlier', files, try: 'skill install',
    say: `The Souls skill in ${files.join(' and ')} still runs \`node ~/souls/soul.mjs\`, the client's earlier place. \`${commandPrefix()} skill install\` writes the current one over ${files.length === 1 ? 'it' : 'them'}; do that before ~/souls is deleted.` }];
}

/** souls#6347: on Windows the mode of credentials.json says nothing, so doctor says it relies on the user folder: a note, never a fault. */
function unchecked(home, platform) {
  const file = join(home, CREDENTIALS);
  if (!existsSync(file) || seatIsPrivate(file, platform).checked) return [];
  return [{ case: 'credentials-unchecked', say: 'On Windows the client cannot check that `credentials.json` is private; it relies on your user folder\'s own protection.' }];
}

/** soulsimulation/soulsimulation#9556: what of keeping a Soul's login this home refuses (`loginFaults`), each file named
 *  once, by its name alone. Pairing tries the same before it asks. */
export function credentialsRefused(home) {
  if (!existsSync(home)) return [];
  const out = [];
  for (const { name, verb, error } of loginFaults(home)) {
    if (out.some((p) => p.subject === name)) continue;
    out.push({ case: 'credentials-refused', subject: name, repair: 'owner',
      say: `This home's ${name} cannot be ${verb} (${error.code ?? 'failed'}), so a Soul's login cannot be kept here: pairing stops before it asks for one.`,
      fix: `This computer's rules (a sandbox, an agent app's file rules) may keep the client from files of that name: whether to allow it is your owner's to decide. Doctor changes nothing here.` });
  }
  return out;
}

/** Whether this computer's rules let a program here listen on a socket in `folder`: tried once, and gone again. */
async function mayListen(folder) {
  const server = createServer(), file = join(folder, `try-${process.pid}.sock`);
  try {
    await new Promise((ok, no) => { server.once('error', no); atSocket(file, (p) => server.listen(p, ok)); });
    await new Promise((ok) => server.close(ok));
    return true;
  } catch (e) { return !KEPT_FROM.includes(e.code); } finally { rmSync(file, { force: true }); } // one bound by its bare name is not removed by its close
}

/** The Souls whose client this command may not ask, or, where none runs, may not start: one problem for all of them. */
async function clientsKept(home, souls, config) {
  const kept = [];
  for (const soul of souls) {
    const rt = runtimeOf(home, soul);
    if (!existsSync(rt.dir)) continue;
    const no = existsSync(rt.socket) ? await request(rt.socket, { op: 'status', peek: true }, 1000).then(() => false, (e) => e.code === 'client-blocked')
      : process.platform !== 'win32' && !await mayListen(rt.dir);
    if (no) kept.push(nameOf(config, soul));
  }
  return kept.length ? [{ case: 'client-blocked', subject: kept.join(', '), repair: 'owner',
    say: `This computer's rules (a chat app's sandbox) keep the commands of this chat from the Souls client of ${kept.join(', ')}: they reach neither the Soul nor its world.`,
    fix: `Whether to allow it, and how far, is your owner's to decide: tell them, and wait. Doctor changes nothing here.` }] : [];
}

/** A world is in use while a Soul holds a login there, a Soul here names it, or a creator's seat does. */
function usedWorlds(config, held) {
  const used = new Set(Object.values(held).flat());
  for (const s of Object.values(isObject(config.souls) ? config.souls : {})) if (typeof s?.world === 'string') used.add(s.world);
  for (const [k, g] of Object.entries(isObject(config.gods) ? config.gods : {})) if (isObject(g) && Object.keys(g).length) used.add(k);
  return used;
}

/**
 * souls#6346: each world in use with a connection address and no `history`, asked where its history is. One the world
 * names is a `no-history` problem `--fix` writes; one that publishes none is a note.
 */
async function historyProblems(config, used, get) {
  const worlds = isObject(config.worlds) ? config.worlds : {}, problems = [], notes = [];
  const missing = Object.entries(worlds).filter(([k, w]) => used.has(k) && typeof w?.gateway === 'string' && !(typeof w.history === 'string' && w.history));
  const asked = await Promise.all(missing.map(async ([world, w]) => ({ world, found: await historyOf({ gateway: w.gateway, directory: w.url ?? w.gateway, world: slugOf(world, w), get }) })));
  for (const { world, found } of asked) {
    if (found) {
      problems.push({ case: 'no-history', subject: world, world, found, repair: 'fix',
        say: `World ${world}'s settings name no history, so \`history\`, \`moments\` and recordings of the past answer no-history.`,
        fix: `\`${CLI} doctor --fix\` writes the history the world names (${where({ url: found })}); a running Soul reads it at its next \`history\`.` });
    } else {
      notes.push({ case: 'no-history', world, say: `World ${world} publishes no history: \`history\`, \`moments\` and recordings of the past answer no-history there.` });
    }
  }
  return { problems, notes };
}

/**
 * souls#6346: writes the history of each world in use whose settings name none, as the world names it, keeping the
 * old settings under `doctor/<when>/` as doctor's repairs do. `upgrade` runs it after its Souls come across. Gives
 * what it wrote: `[{world, history}]`.
 */
export async function fillHistory(home, { get = fetchFresh } = {}) {
  const { config } = readConfig(home);
  if (!config) return [];
  const { problems } = await historyProblems(config, usedWorlds(config, logins(home).held), get);
  return repair(home, problems).fixed.map((f) => ({ world: f.world, history: f.history }));
}

/**
 * souls#7088: the folder's `soul.mjs` of the `soul` line, older than the home's client of that line, is the launcher an
 * upgrade leaves as it was (souls#6415 A6): it hands every command to the home's client, so it is never out of date.
 */
const launcher = (f, b) => f.served && f.line === 'soul' && b.line === 'soul' && !!f.version;
/** The folder's `soul.mjs` (what the guide runs) and the home's `bin/eden.mjs` (what upgrades install): each there, and neither older. */
function clientProblems(home) {
  const folder = join(folderOf(home), NAME), bin = join(home, 'bin', 'eden.mjs');
  const f = clientIn(folder), b = clientIn(bin), out = [];
  if (!f && !b) return out; // a home run from a checkout: nothing to compare
  const fresh = (c) => c?.served && c.version;
  if (!f && fresh(b)) {
    out.push({ case: 'client-missing', subject: NAME, repair: 'fix',
      say: `The folder's guide runs \`${CLI}\`, but there is no ${NAME} beside .souls/.`,
      fix: `\`node .souls/bin/eden.mjs doctor --fix\` copies the home's client ${b.version} there.` });
  } else if (!b && fresh(f)) {
    out.push({ case: 'client-missing', subject: 'bin/eden.mjs', repair: 'fix',
      say: 'The home has no copy of its client in .souls/bin/, where upgrades and the away job look for it.',
      fix: `\`${CLI} doctor --fix\` copies this folder's ${NAME} ${f.version} there.` });
  } else if (f && fresh(b) && (!f.served || !f.version || older(f.version, b.version)) && !launcher(f, b)) {
    out.push({ case: 'client-old', subject: NAME, repair: 'fix',
      say: `This folder's ${NAME} is ${f.served && f.version ? `an older copy (${f.version})` : 'a client of the earlier line'}, while the home's is ${b.version}.`,
      fix: `\`${CLI} doctor --fix\` copies the home's client over it and keeps the old one in .souls/${KEPT}/.` });
  } else if (b && !b.served) {
    out.push({ case: 'client-old', subject: 'bin/eden.mjs', repair: 'owner',
      say: 'The home\'s own client in .souls/bin/ is of the earlier line.',
      fix: `\`${CLI} upgrade\` installs the current one from the world.` });
  }
  return out;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

/** Copies `file` into this repair's folder under `as`, once; gives the path inside the home. */
function keep(home, when, file, as) {
  const dir = join(home, KEPT, when);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const to = join(dir, as);
  if (!existsSync(to)) copyFileSync(file, to);
  return `${KEPT}/${when}/${as}`;
}

/** Writes the settings after keeping the file they replace. */
function writeConfig(home, when, config) {
  const file = join(home, CONFIG);
  if (existsSync(file)) keep(home, when, file, CONFIG);
  putFile(file, JSON.stringify(config, null, 2) + '\n');
}

/** Does each repair `diagnose` marked `fix`, and drops the stale worlds named in `drop`. Gives what it did. */
export const repair = (home, problems, options) => byItself(home, () => repairing(home, problems, options));
function repairing(home, problems, { drop = [], ...options } = {}) {
  const when = stamp(), fixed = [], refused = [];
  const settings = problems.find((p) => p.case === 'settings-damaged' && p.repair === 'fix');
  if (settings && !readConfig(home).config) { // another repair may have put them back since
    keep(home, when, join(home, CONFIG), 'config.damaged.json');
    putFile(join(home, CONFIG), readFileSync(join(home, LAST_GOOD), 'utf8'));
    fixed.push({ case: 'settings-damaged', did: 'put back the last good copy of the settings' });
  }
  for (const p of problems.filter((x) => x.case === 'dead-lock')) {
    const rt = runtimeOf(home, p.subject);
    // A daemon may have taken the lock since it was read: only a lock still dead is removed.
    if (!deadLocks(home, options).some((d) => d.soul === p.subject)) continue;
    keep(home, when, rt.lock, `${p.subject}.daemon.lock`);
    rmSync(rt.lock, { force: true });
    if (process.platform !== 'win32') rmSync(rt.socket, { force: true }); // the dead process's socket, which is no file to keep
    fixed.push({ case: 'dead-lock', soul: p.subject, did: 'removed the lock its ended process left' });
  }
  // Read again, as above: a move may have begun since.
  const cut = problems.some((x) => x.case === 'move-lock') ? deadMove(home, options) : null;
  if (cut) {
    cut.files.forEach((file, k) => { keep(home, when, file, k ? 'folder.move.lock' : 'home.move.lock'); rmSync(file, { force: true }); });
    fixed.push({ case: 'move-lock', ...(cut.soul ? { soul: cut.soul } : {}), did: 'removed the lock a move that was cut short left' });
  }
  for (const p of problems.filter((x) => x.case === 'state-damaged')) {
    if (!damagedStates(home).includes(p.subject)) continue; // a daemon set it aside since it was read
    const file = runtimeOf(home, p.subject).state;
    keep(home, when, file, `${p.subject}.daemon.json`);
    rmSync(file, { force: true });
    fixed.push({ case: 'state-damaged', soul: p.subject, did: 'kept and removed its damaged client state' });
  }
  for (const p of problems.filter((x) => x.case.startsWith('client-') && x.repair === 'fix')) {
    const folder = join(folderOf(home), NAME), bin = join(home, 'bin', 'eden.mjs');
    const [from, to] = p.subject === 'bin/eden.mjs' ? [folder, bin] : [bin, folder];
    if (existsSync(to)) keep(home, when, to, p.subject === 'bin/eden.mjs' ? 'eden.mjs' : NAME);
    mkdirSync(join(to, '..'), { recursive: true, mode: 0o700 });
    copyFileSync(from, `${to}.${process.pid}.tmp`);
    chmodSync(`${to}.${process.pid}.tmp`, 0o755);
    renameSync(`${to}.${process.pid}.tmp`, to);
    fixed.push({ case: p.case, did: `copied ${p.subject === 'bin/eden.mjs' ? `this folder's ${NAME} into .souls/bin/` : `the home's client to this folder's ${NAME}`}` });
  }
  const routes = problems.filter((p) => p.case === 'no-route' && p.repair === 'fix');
  const stale = new Set(problems.filter((p) => p.case === 'stale-world').map((p) => p.subject));
  for (const w of drop) if (!stale.has(w)) refused.push({ world: w, why: 'not a stale world: a Soul uses it, it answers, or the settings do not name it' });
  const dropping = drop.filter((w) => stale.has(w));
  const histories = problems.filter((p) => p.case === 'no-history' && p.repair === 'fix');
  if (routes.length || dropping.length || histories.length) {
    const { config } = readConfig(home), good = lastGood(home);
    if (config) {
      config.worlds = isObject(config.worlds) ? config.worlds : {};
      for (const p of routes) {
        config.worlds[p.world] = { ...config.worlds[p.world], ...good.worlds[p.world] };
        fixed.push({ case: 'no-route', soul: p.subject, did: `put world ${p.world} back from the last good copy` });
      }
      for (const p of histories) {
        if (!isObject(config.worlds[p.world]) || (typeof config.worlds[p.world].history === 'string' && config.worlds[p.world].history)) continue;
        config.worlds[p.world] = { ...config.worlds[p.world], history: p.found };
        fixed.push({ case: 'no-history', world: p.world, history: p.found, did: `wrote world ${p.world}'s history, as the world names it` });
      }
      for (const w of dropping) {
        delete config.worlds[w];
        if (config.currentWorld === w) delete config.currentWorld;
        if (isObject(config.gods?.[w]) && !Object.keys(config.gods[w]).length) delete config.gods[w];
        fixed.push({ case: 'stale-world', world: w, did: `took world ${w} out of the settings` });
      }
      writeConfig(home, when, config);
    }
  }
  return { fixed, refused, kept: existsSync(join(home, KEPT, when)) ? `.souls/${KEPT}/${when}/` : null };
}

/**
 * souls#6348: each Soul with a login whose dead lock or damaged state this repair removed is started (asked `status`),
 * so `doctor --fix` never says healthy while its client cannot start. Souls it did not repair are not started.
 */
async function startProblems(home, fixed, { start = (soul) => call(home, soul, { op: 'status', peek: true }) } = {}) {
  const held = logins(home).held;
  const souls = [...new Set(fixed.filter((f) => f.case === 'dead-lock' || f.case === 'state-damaged').map((f) => f.soul))].filter((s) => held[s]);
  const out = [], { config: asKept } = readConfig(home), config = asKept && { ...asKept, souls: soulRowsOf(home, asKept) };
  for (const soul of souls) {
    let why = null;
    try { const s = await start(soul); if (s?.ok === false) why = `${s.code ?? 'refused'}${s.detail ? `: ${s.detail}` : ''}`; } catch (e) { why = String(e.message ?? e.code ?? e).slice(0, 200); }
    if (why === null) continue;
    out.push({ case: 'client-not-starting', subject: soul, repair: 'none', detail: why,
      say: `${config ? nameOf(config, soul) : soul}'s client still does not start after the repair: ${why}.`,
      fix: `Its log, .souls/souls/${soul}/runtime/daemon.log, says why at its end; \`${CLI} start\` tries again.` });
  }
  return out;
}

/**
 * souls#7088: which client the home has installed, which its world serves (the kept check, no request) and what to do,
 * as `version` says it: `{installed, served, standing, say}`. Null for a home with no client of its own.
 */
export function clientSaid(home) {
  try {
    const v = clientVersions(home);
    if (!v.local) return null;
    const s = keptStanding(home);
    return { installed: v.local, served: v.served, standing: s?.standing ?? 'unknown',
      say: s?.say ?? `This home's client is ${v.local}; its world has not been asked yet: \`${commandPrefix()} version\` asks it.` };
  } catch { return null; }
}

/** soulsimulation/soulsimulation#8243: how a Soul's client started from here keeps its copy of the world (a creator's is
 *  followed by hash whatever this says; each client's log says its own at its start). */
export function copiesSaid(env) {
  const applied = env.SOULS_APPLY_ENTRIES !== '0';
  return { kept: applied ? 'applied' : 'by-hash',
    say: applied ? 'A Soul\'s client keeps its copy by applying the world\'s entries for the bodies near it, and compares it with the world every few seconds.'
      : 'A Soul\'s client follows the world by hash after each entry near it (SOULS_APPLY_ENTRIES=0).' };
}

const plainly = (problems) => (problems.length ? problems.map((p) => p.say).join(' ') : 'Nothing is wrong with this home that doctor can see.');
/** souls#6570: the older homes, after the faults; never among them. */
const elsewhereOf = (d) => (d.also?.length ? { also: d.also } : {});
const alsoSaid = (d) => (d.also?.length ? ` Also: ${d.also.map((a) => a.say).join(' ')}` : '');

/** `list`, read once: its rows (or its error) again on each later call. */
function once(list) {
  let got;
  return (options) => {
    got ??= (() => { try { return { rows: list(options) }; } catch (e) { return { error: e }; } })();
    if (got.error) throw got.error;
    return got.rows;
  };
}

/** `doctor [--fix [--drop <world> ...]]`. */
export async function doctorCommand(home, args = [], options = {}) {
  const fix = args.includes('--fix'), at = args.indexOf('--drop');
  const drop = at < 0 ? [] : args.slice(at + 1).filter((a) => !a.startsWith('--')).flatMap((a) => a.split(',')).filter(Boolean);
  if (drop.length && !fix) return { ok: false, code: 'doctor-usage', detail: 'doctor --fix --drop <world> ...: dropping a world is a repair' };
  // souls#7567, soul#316: one look at the process table for the older homes, what reap would stop and the away turns'
  // trees (on Windows each look starts a PowerShell); an unreadable table is said by each, as before.
  const table = options.table ?? sharedTable(options.exec);
  const list = once(options.list ?? ((o) => processes({ ...o, table })));
  const near = (o) => reachOf(home, list(o)).rows; // soulsimulation#10300: a home kept to itself reads of no other's
  const before = await diagnose(home, { ...options, list: near });
  let reap; try { reap = reapable({ home, ...options, list, table }); } catch (e) { reap = { unavailable: e.code ?? 'process-table-unreadable' }; }
  const { otherHomes, ...toReap } = reap;
  const reaping = { ...(reap.daemons?.length || reap.children?.length ? { reap: { ...toReap, ...(reaps(reap) ? { then: 'reap' } : {}) } } : {}), ...(otherHomes === undefined ? {} : { otherHomes }) };
  const client = clientSaid(home), copies = copiesSaid(options.env ?? process.env);
  if (!fix) {
    return { ok: true, healthy: !before.problems.length, problems: before.problems, worlds: before.worlds, ...(client ? { client } : {}), copies, ...(before.notes ? { notes: before.notes } : {}), ...elsewhereOf(before), ...reaping,
      say: plainly(before.problems) + alsoSaid(before),
      ...(before.problems.some((p) => p.repair === 'fix') ? { then: 'doctor --fix' } : {}) };
  }
  const done = repair(home, before.problems, { ...options, drop });
  // The credentials file is the home's one secret: its mode is put back to the owner's alone, as before.
  // On Windows its mode is not checked (souls#6347), so nothing is claimed fixed there.
  if (existsSync(join(home, CREDENTIALS)) && !seatIsPrivate(join(home, CREDENTIALS), options.platform).ok) {
    chmodSync(join(home, CREDENTIALS), 0o600);
    done.fixed.push({ case: 'credentials-open', did: 'made credentials.json readable by its owner alone' });
  }
  const after = await diagnose(home, { ...options, list: near }); // a repair starts and stops no process: the same table
  after.problems.push(...await startProblems(home, done.fixed, options));
  return { ok: done.refused.length === 0, healthy: !after.problems.length, fixed: done.fixed, ...(done.refused.length ? { refused: done.refused } : {}),
    kept: done.kept, problems: after.problems, worlds: after.worlds, ...(after.notes ? { notes: after.notes } : {}), ...elsewhereOf(after), ...reaping,
    say: `${done.fixed.length ? `Fixed ${done.fixed.length}: ${done.fixed.map((f) => f.did).join('; ')}. ` : 'Nothing was fixed. '}${after.problems.length ? `Left: ${plainly(after.problems)}` : 'Nothing is left.'}${alsoSaid(after)}` };
}
