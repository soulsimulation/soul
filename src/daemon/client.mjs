// Talking to a Soul's daemon (Engine v2 R6, #2700), and starting it on the first command. The daemon is spawned
// detached, in its own session, with its output going to its log, so it outlives the command and the chat that ran
// it. It is given the home, the Soul's id and the library's folder; never the token, and an environment with none
// of the caller's variables but PATH.
//
//   node v2/client/src/daemon/client.mjs <op> [--soul <id>] [--verb <verb>]      prints the daemon's answer, as JSON
//     [--for <message id>] (an act serving an owner's message) [--seconds <n>] (wait's, R13: a harness's reader)
//   The home is SOULS_HOME, else the nearest .souls; the library is SOULS_REPLICA_PKG, else v2/target/wasm-load/pkg.

import { isMain } from '../../tools/lib/is-main.mjs';
import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createConnection } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { taggedRequest } from '../away/owner.mjs';
import { EXIT_KEPT_FROM, KEPT_FROM, Refused, atSocket, clientOf, findHome, outdated, runtimeOf, soulRowsOf, soulsWithTokens } from '../home/home.mjs';
import { clientHolds } from '../home/holder.mjs';
import { takeHomeLock } from '../home/lock.mjs';
import { ASK_AGAIN_MS, takenAnswer, takenFrom } from '../home/taken.mjs';
import { proxySettings } from '../home/fetch.mjs';
import { askOf } from '../soul/clean.mjs';
import { allowAsk } from './allow-ask.mjs';
import { sayWhy, whyEnded } from './why-ended.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PKG = resolve(here, '../../kit/lib');

/** soulsimulation/soulsimulation#8391: a new name for one command, `asked`: a daemon that answers it late keeps what
 *  became of it under that name, for `receipt <asked>`. */
export const askedId = () => `a-${randomBytes(4).toString('hex')}`;
/** `req` with a new `asked` name, unless it has one or reads a receipt itself. */
export const named = (req) => (req && typeof req === 'object' && req.asked === undefined && req.op !== 'receipt' ? { ...req, asked: askedId() } : req);
/** A request the daemon did not answer within `ms`: its loop was held (a busy machine). A command it was given may still
 *  be carried out, so the refusal says how to read what became of it (`receipt <asked>`), never only that it timed out. */
function notAnswering(req, ms) {
  const s = Math.round(ms / 1000), named = typeof req?.asked === 'string';
  return Object.assign(new Error(`the Soul's daemon did not answer in ${s} s (its machine is busy), and may still carry it out${named ? `: \`receipt ${req.asked}\` says what became of it` : ''}`),
    { code: 'daemon-not-answering', ...(named ? { asked: req.asked, try: `receipt ${req.asked}` } : {}) });
}

/** The refusal when this computer's rules keep a command from the daemon's socket, or the daemon from making it
 *  (`KEPT_FROM`), in at most 200 characters: commands cut a detail there. It never tells an agent a way round; from
 *  `call` it carries `ask`, the one question for the owner, filled in (allow-ask.mjs). */
export const blocked = (rule, ask) => Object.assign(new Error(`this computer's rules (a chat app's sandbox) keep this command from the Souls client (${rule}). Nothing was sent. `
  + (ask ? 'Unless your owner said yes to `ask` in this chat, put it to them as it stands, and wait' : 'Whether to allow it is your owner\'s to decide: ask, and wait')), { code: 'client-blocked', rule, ...(ask ? { ask } : {}) });

/** Its process ended with the request unanswered: the system says that as an end, a reset or a broken pipe. */
const CUT = ['ECONNRESET', 'EPIPE'];
const closed = () => Object.assign(new Error('the Soul\'s program ended before it answered; look whether it was done before you give it again'), { code: 'daemon-closed' });

/** One request to the daemon at `socket`; its answer. Rejects if no daemon listens there, `client-blocked` if it may not be asked. */
export function request(socket, req, ms = 5000) {
  return new Promise((ok, fail) => {
    const c = atSocket(socket, (path) => createConnection(path));
    let buf = '', late = null, reached = false, whole = false;
    // soulsimulation/soulsimulation#8638: when this process was itself held past `ms` (a stalled disk, its own work),
    // the loop runs its due timers before it reads what came meanwhile: an answer already here would be thrown away and
    // the daemon said not to answer. So the time's end gives the loop one turn to read it, and only then fails.
    const timer = setTimeout(() => { late = setImmediate(() => { c.destroy(); fail(notAnswering(req, ms)); }); }, ms);
    const settle = () => { clearTimeout(timer); clearImmediate(late); };
    c.on('connect', () => { reached = true; c.write(JSON.stringify(req) + '\n'); });
    // The end is looked for in what just came, not in all of it again: a whole world's copy comes in sixty pieces, and
    // looking through them all each time took as long as the daemon's own work. As text, so that a letter cut in two between pieces stays one.
    c.setEncoding('utf8');
    c.on('data', (d) => {
      if (whole) return; // nothing after the answer's end is of it
      const k = d.indexOf('\n'), at = buf.length + k;
      buf += d;
      if (k >= 0) { whole = true; settle(); c.end(); ok(JSON.parse(buf.slice(0, at))); }
    });
    // Reset while it still stood in line (Linux): it was never let in, so nothing was sent, as where nobody listens.
    c.on('error', (e) => { settle(); fail(KEPT_FROM.includes(e.code) ? blocked(e.code) : !CUT.includes(e.code) ? e : reached ? closed() : Object.assign(e, { code: 'ECONNREFUSED' })); });
    // K25: a daemon that ended mid-request (quit, a crash) closes the socket with no answer: said now, not at the timeout.
    c.on('close', () => { settle(); fail(closed()); });
  });
}

/** How long a daemon just started may take to listen: its library loaded and its state read, on a machine under load. */
/** How long a stopped Soul's folder may stay held after its process has ended before `stop` says so (souls#7567). */
export const RELEASE_WITHIN = 10_000;

/**
 * Whether `folder` can be moved now: Windows refuses the move while a file in it is held, one to its own name too. So it
 * never has another name, wherever the computer stops (soulsimulation/soulsimulation#10009: files left in `<id>.free-<pid>`).
 */
export function movable(folder, { rename = renameSync } = {}) {
  try { rename(folder, folder); } catch (e) {
    if (e.code === 'ENOENT') return true;
    if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return false;
    throw e;
  }
  return true;
}

/**
 * souls#7567: waits until a stopped Soul's `folder` is free, as removing or moving it needs. On Windows a file its ended
 * process wrote can stay held for a moment after the process is gone. Gives the folder if it is still held after
 * `within` ms, else null.
 */
export async function released(folder, { within = RELEASE_WITHIN, probe = movable } = {}) {
  for (const until = Date.now() + within; !probe(folder);) {
    if (Date.now() >= until) return folder;
    await new Promise((r) => setTimeout(r, 25));
  }
  return null;
}

/**
 * Stops Soul `soul`'s background process in `home` and returns once its folder is free (souls#7567): the stop answered
 * (after its last write), the process ended, and its files released. A folder still held is refused `home-held`, by
 * name, never a return as if it were free.
 */
export async function stopSoul(home, soul, { within = RELEASE_WITHIN, probe = movable, ask = request, isAlive = alive } = {}) {
  const rt = runtimeOf(home, soul);
  const pid = (await ask(rt.socket, { op: 'status', peek: true }, 1000).catch(() => null))?.pid ?? null;
  const said = await ask(rt.socket, { op: 'stop' });
  if (said?.ok !== true) throw new Refused('daemon-not-stopped', `the Soul has not stopped: ${JSON.stringify(said)}`);
  for (const until = Date.now() + 5000; pid !== null && isAlive(pid);) {
    if (Date.now() >= until) throw new Refused('daemon-not-stopped', 'the Soul has not stopped');
    await new Promise((r) => setTimeout(r, 5));
  }
  const held = await released(join(home, 'souls', soul), { within, probe });
  if (held) throw new Refused('home-held', `${held} is still held ${within / 1000} s after its process ended; nothing of this client's holds it`);
  return said;
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

export const READY_WITHIN = 60_000;

// SOULS_ARCHIVED_ASK_MS, SOULS_ARCHIVED_EVERY_MS: a test's shorter waits about an archived world (`archived.mjs`);
// SOULS_REPLACED_RETRY_MS: a test's shorter wait between a replaced daemon's asks whether the Soul is free;
// SOULS_CLIENT_CHECK_MS: a test's shorter wait between a running client's checks for a newer one (#6436);
// SOULS_APPLY_ENTRIES=0: the copy follows by hash after each entry, not by applying them (soulsimulation/soulsimulation#7239).
// MALLOC_ARENA_MAX: on Linux glibc gives each of V8's threads a heap of its own and keeps what each freed, 60 MB a Soul on
// Eden (soulsimulation/soulsimulation#8107); an owner's own setting stands. Other systems do not read it.
const daemonEnv = (more = {}) => ({ PATH: process.env.PATH ?? '', MALLOC_ARENA_MAX: process.env.MALLOC_ARENA_MAX ?? '1', ...proxySettings(), ...more,
  ...Object.fromEntries(['SOULS_REPLACED_RETRY_MS', 'SOULS_ARCHIVED_ASK_MS', 'SOULS_ARCHIVED_EVERY_MS', 'SOULS_CLIENT_CHECK_MS', 'SOULS_APPLY_ENTRIES', 'SOULS_APPLY_AUDIT'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])) });

function launch(home, soul, pkg, ready) {
  const rt = runtimeOf(home, soul);
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [join(here, 'daemon.mjs'), '--home', home, '--soul', soul, '--pkg', pkg, ...(ready ? ['--ready-fd', '3'] : [])], {
    detached: true,
    cwd: rt.dir,
    stdio: ['ignore', out, out, ...(ready ? ['pipe'] : [])],
    env: daemonEnv(),
  });
  // The child has its own copy of the log; this one, kept open, would hold the runtime folder (EBUSY on Windows).
  closeSync(out);
  child.unref();
  return child;
}

/** Starts the Soul's daemon, detached; gives its pid. A daemon already running refuses this one by name. */
export function start(home, soul, pkg = DEFAULT_PKG) {
  return launch(home, soul, pkg, false).pid;
}

/**
 * Starts the Soul's daemon and waits for its word that it listens (#4700: a fixed wait of 5 s was too short for a
 * first command on a loaded machine, which then failed `connect ENOENT`): `{ready: true}`, `{exited: code}` when it
 * ended first (3: another daemon of this Soul runs, or is starting), or `{}` after `within` with no word.
 */
export function startReady(home, soul, pkg = DEFAULT_PKG, within = READY_WITHIN) {
  const child = launch(home, soul, pkg, true), pipe = child.stdio[3];
  return new Promise((ok) => {
    let said = '';
    const done = (v) => { clearTimeout(timer); child.removeListener('exit', ended); pipe?.destroy(); ok(v); };
    const ended = (code) => done({ exited: code });
    const timer = setTimeout(() => done({}), within);
    pipe.on('data', (d) => { said += d; if (said.includes('ready\n')) done({ ready: true }); });
    pipe.on('error', () => {});
    child.on('exit', ended);
    child.on('error', () => done({ exited: -1 }));
  });
}

/**
 * #6436: a command that started before its home's client was replaced (a waiting `next`, a long session) runs the
 * client it started with. A Soul's process it finds stopped (a hand-over) is started by the home's client, never by
 * this older one, so the Soul does not go back to the client its home left.
 */
function outdatedHere(home) {
  try { return outdated(clientOf(here + sep), JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).client); } catch { return false; }
}
function startHomes(home, soul, within) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [join(home, 'bin', 'eden.mjs'), 'status', '--soul', soul],
      { stdio: 'ignore', env: daemonEnv({ SOULS_HOME: home }) });
    const timer = setTimeout(() => { child.kill(); ok({}); }, within);
    child.on('exit', () => { clearTimeout(timer); ok({}); });
    child.on('error', () => { clearTimeout(timer); ok({}); });
  });
}

/** souls#6437: how many of a home's processes start at once. Ten loading the same world at once starved each other
 *  (K58: 4 of 20 starts unanswered); the gate is in the home, `<home>/locks/start-<k>.lock`, so commands share it. */
export const START_SLOTS = 3;
/** A slot whose holder neither answered nor ended is taken over after this (the home lock's own stale rule). */
export const SLOT_STALE_MS = 90_000;
/** A slot is given back when its process has answered its first request, or after this, whichever comes first. */
export const SLOT_HELD_MOST_MS = 30_000;
/** How many times a start that did not answer is tried before the command says which Soul is down and why. */
export const START_TRIES = 3;
/** The least a process just started is given to listen, however long its command waited for a slot. */
export const LISTEN_LEAST_MS = 10_000;

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A start slot of the home: its release, or null if none came free by `until` (never a failure by itself). */
export async function startSlot(home, until) {
  for (;;) {
    for (let k = 0; k < START_SLOTS; k++) {
      const release = takeHomeLock(home, `start-${k}`, { staleMs: SLOT_STALE_MS });
      if (release) return release;
    }
    if (Date.now() >= until) return null;
    await sleep(50);
  }
}

function soulName(home, soul) {
  try { return soulRowsOf(home)[soul]?.name ?? null; } catch { return null; }
}

const NOT_LISTENING = ['ENOENT', 'ECONNREFUSED'];

/**
 * Sends `req` to the Soul's daemon, starting it first if none answers and waiting until it listens. The library is
 * the served client's (the loader's SOULS_REPLICA_PKG) unless named, so Away's restarts start a served daemon too.
 * souls#6437: a start takes one of the home's START_SLOTS first (the wait counts inside `within`) and gives it back
 * once its process has answered; one that did not answer is tried again, START_TRIES in all, and then the error names
 * the Soul and the log's last line. A request asked again is the same one (`asked`): the process carries it out once.
 * A command that started one also wakes the home's other Souls that have rules
 * (`wakeRest`; null where the caller asks each itself). `startReady` is for tests.
 */
export async function call(home, soul, req, how) {
  try { return await started(home, soul, req, how); } catch (e) {
    const rule = e.code === 'client-blocked' ? e.rule : homeShut(home, e);
    throw rule ? blocked(rule, allowAsk(home, soul)) : e;
  }
}
/** The code by which this computer's rules keep a command from writing in the home, though its folders are this user's to
 *  write: a sandbox that lets a chat write in its own folder only, met before the socket. Null for a folder whose own
 *  rights are shut, which no yes to a sandbox opens, and on Windows, whose codes mean a file held as well. */
function homeShut(home, e) {
  const code = e.lock ?? e.code, locks = join(home, 'locks');
  if (process.platform === 'win32' || ![...KEPT_FROM, 'EROFS'].includes(code)) return null;
  try { const s = statSync(existsSync(locks) ? locks : home); return s.isDirectory() && s.uid === process.getuid() && (s.mode & 0o300) === 0o300 ? code : null; } catch { return null; }
}
async function started(home, soul, req, { pkg = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, within = READY_WITHIN, ms = 5000, startReady: launchReady = startReady, wakeRest = wakeTheRest } = {}) {
  const rt = runtimeOf(home, soul);
  // soulsimulation/soulsimulation#11063: its owner took this Soul from this computer; asked again of the world now and then
  const taken = req?.op === 'stop' ? null : takenFrom(home, soul);
  if (taken && Date.now() - taken.at < ASK_AGAIN_MS) return takenAnswer(home, soul);
  let why = null;
  // soulsimulation/soulsimulation#9267: named, so that the process knows a request asked again and carries it out once
  req = named(req);
  for (let tries = 0; tries < START_TRIES; tries++) {
    try {
      // A process an earlier try started that answers only now (it listened, then was slow to answer its first
      // request) was still started by this command: said so, as `Started`, not `Already running`.
      const said = await request(rt.socket, req, ms);
      return why ? { ...said, started: true } : said;
    } catch (e) {
      // A process already running that answers late is said as it is; one this command started counts as a try.
      if (tries > 0 && e.code === 'daemon-not-answering') { why = e; continue; }
      // soul#786: a `status` cut off by the program's end asks nothing twice, so it goes on to a program that runs; one
      // cut off by the owner's quit (soul#776, its mark) starts nothing: a listener asks `status` too
      if (!NOT_LISTENING.includes(e.code) && !(e.code === 'daemon-closed' && req?.op === 'status' && !existsSync(rt.quit))) throw e;
      // soulsimulation/soulsimulation#8261: a quit (`stop`) with nothing running starts nothing to answer it. The
      // owner's quit is kept (its marker), so nothing that restarts homes starts this one.
      if (req?.op === 'stop') return alreadyStopped(home, soul, rt, req);
      // #9267: one that took this request, did not answer and is gone may have carried it out: no other is given it
      if (why?.code === 'daemon-not-answering' && req?.op !== 'status') throw why;
    }
    try {
      const said = await startOnce(home, soul, req, { pkg, within, ms, launchReady, rt });
      await wakeRest?.(home, soul, pkg);
      return said;
    } catch (e) {
      if (!['start-silent', 'start-ended', 'daemon-not-answering'].includes(e.code)) throw e;
      why = e;
    }
  }
  // One that listens and only answers late runs: said as not answering, never as down.
  if (why.code === 'daemon-not-answering') throw why;
  const name = soulName(home, soul), ended = whyEnded(rt.log), say = sayWhy(ended, { name: name ?? soul, log: rt.log, silent: why.code === 'start-silent' });
  throw Object.assign(new Error(`${name ? `${name} (${soul})` : soul} is down after ${START_TRIES} starts (${why.message}): ${ended.line}`),
    { code: 'daemon-not-started', soul, ...(say ? { say } : {}) });
}

/** The home's other Souls that have work of their own and no process: `automation startup run` starts them. One its owner
 *  quit is left alone. */
export async function restToWake(home, soul) {
  const { startupSouls } = await import('../home/startup.mjs');
  return startupSouls(home, soulsWithTokens(home).filter((s) => s !== soul && !lockHeld(runtimeOf(home, s))));
}
/** Wakes them in a process of its own, so that the command that started this one answers at once. Never its failure. */
async function wakeTheRest(home, soul, pkg) {
  try {
    if (!(await restToWake(home, soul)).length) return;
    const child = spawn(process.execPath, [join(here, '../cli/souls.mjs'), 'automation', 'startup', 'run'], { detached: true, cwd: home, stdio: 'ignore', env: daemonEnv({ SOULS_HOME: home, SOULS_REPLICA_PKG: pkg }) });
    child.on('error', () => {});
    child.unref();
  } catch { /* the next command that starts one tries again */ }
}

/** The answer to a quit when this Soul's background process is not running: nothing stopped, nothing started. */
function alreadyStopped(home, soul, rt, req) {
  if (req.quit === true) {
    mkdirSync(dirname(rt.quit), { recursive: true });
    writeFileSync(rt.quit, JSON.stringify({ quitAt: new Date().toISOString() }) + '\n', { mode: 0o600 });
  }
  const name = soulName(home, soul);
  return { ok: true, soul, stopped: false, already: 'stopped', detail: `${name ?? soul} is already stopped: nothing was running, and nothing was started` };
}

/** One start: a slot, the process, its first answer. Throws `start-silent` (no word in time), `start-ended` (it ended,
 *  not because another of this Soul's runs) or its first request's error. */
async function startOnce(home, soul, req, { pkg, within, ms, launchReady, rt }) {
  const t0 = Date.now();
  // #6436: the home's client starts it (its own command takes the slot), never this older one.
  if (outdatedHere(home)) { await startHomes(home, soul, within); return firstAnswer(rt, req, ms, t0 + within); }
  const release = await startSlot(home, t0 + within);
  const held = setTimeout(() => release?.(), SLOT_HELD_MOST_MS);
  try {
    const launched = await launchReady(home, soul, pkg, Math.max(LISTEN_LEAST_MS, t0 + within - Date.now()));
    if (launched.exited === undefined && !launched.ready) {
      // No word in time: its socket is asked once more (it may listen by now), else this try is over.
      return await firstAnswer(rt, req, ms, 0).catch((e) => {
        throw NOT_LISTENING.includes(e.code) ? Object.assign(new Error('it said nothing in time'), { code: 'start-silent' }) : e;
      });
    }
    if (launched.exited === EXIT_KEPT_FROM) throw blocked('EPERM');
    // 3: another daemon of this Soul runs, or is starting; 5: one listens on the socket already. Either is asked.
    if (launched.exited !== undefined && launched.exited !== 3 && launched.exited !== 5) {
      throw Object.assign(new Error(`the daemon ended as it started (${launched.exited})`), { code: 'start-ended' });
    }
    return await firstAnswer(rt, req, ms, launched.ready ? Date.now() + 1000 : t0 + within, launched.ready ? null : () => !lockHeld(rt));
  } finally {
    clearTimeout(held);
    release?.();
  }
}

/** Whether a process that runs holds the Soul's lock; one just made names nobody for a moment, and counts as held. */
function lockHeld(rt) {
  try { const held = JSON.parse(readFileSync(rt.lock, 'utf8')); return held.pid === undefined || clientHolds(rt.lock, held) === 'held'; } catch (e) { return e.code !== 'ENOENT'; }
}

/**
 * The first answer of a process just started: its socket is asked until it answers, or `until` has passed. soul#786:
 * with `gone`, another process was there first; it may have been ending, so once it is gone (twice in a row: a lock
 * being taken over is away for a moment) this is `start-ended`, and the caller starts one of its own.
 */
async function firstAnswer(rt, req, ms, until, gone = null) {
  for (let away = 0; ;) {
    try {
      return { ...(await request(rt.socket, req, ms)), started: true };
    } catch (e) {
      if (!NOT_LISTENING.includes(e.code) || Date.now() > until) throw e;
      away = gone?.() ? away + 1 : 0;
      if (away > 1) throw Object.assign(new Error('the one that ran has ended'), { code: 'start-ended' });
      await sleep(25);
    }
  }
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n) => { const k = args.indexOf(n); return k >= 0 ? args[k + 1] : undefined; };
  const home = findHome({ cwd: process.cwd(), env: process.env, homedir: homedir() });
  const souls = soulsWithTokens(home);
  const soul = opt('--soul') ?? (souls.length === 1 ? souls[0] : undefined);
  try {
    if (!soul) throw Object.assign(new Error(`name a Soul with --soul: ${souls.join(', ') || 'none has a token'}`), { code: 'which-soul' });
    const req = { op: args[0] ?? 'status', ...(opt('--verb') ? { verb: opt('--verb') } : {}),
      ...(opt('--for') ? { for: opt('--for') } : {}), ...(opt('--seconds') ? { seconds: Number(opt('--seconds')) } : {}) };
    const ms = 5000 + (req.op === 'wait' ? 1000 * Math.min(Number(req.seconds ?? 30), 600) : 0);
    // It wakes no other Soul: what that needs imports this file, which waits here for its own end, so it never answered.
    console.log(JSON.stringify(await call(home, soul, taggedRequest(req), { pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, ms, wakeRest: null })));
  } catch (e) {
    console.log(JSON.stringify({ ok: false, code: e.code ?? 'failed', detail: String(e.message ?? e).slice(0, 200), ...askOf(e) }));
    process.exitCode = 1;
  }
}
