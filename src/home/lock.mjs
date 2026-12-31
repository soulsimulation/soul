// #6349: a lock of the home, shared by every Soul's background process and Away's dispatcher. A lock is a folder,
// `<home>/locks/<name>.lock`, made by an exclusive mkdir, with its holder's process id inside. Only the lock of a holder that ended
// is taken over; one that runs keeps it, however slow it is. Synchronous: what it guards is a read and a write of a few files.
// The lock on config.json and credentials.json (`holdFile`) is a file with the same in it, and keeps the same rule.

import { accessSync, closeSync, constants, fstatSync, linkSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { alive, isHeld, lockMet, removeHeld, whileGoing } from './held.mjs';
import { bornHere, holding } from './holder.mjs';
import { Refused } from './home.mjs';

/** After how long a lock with no process in it was left, how often a slow holder is looked at, and the longest a lock file is tried for. */
const LOOK_MS = 2000, MOST_MS = 15_000;
/** The tokens of the locks this process holds: one with its number and none of these was left by an earlier process of that number. */
const mine = new Set();
/** Whether the process that wrote `file` runs no more. Its number may be another program's since, or another client's; `born`, its own start, tells
 *  them apart. A lock without it is an earlier client's: there the lock's time has to do. */
const gone = (file, { pid, born }) => holding(file, pid, { oursLaterMs: 60_000, born: typeof born === 'string' ? born : '' }) !== 'held';

/** What stands at the lock `file`: `{key, pid, born, at}`, no `pid` in an earlier client's, `{}` while Windows refuses to say, null when nothing does. */
function standing(file) {
  let fd;
  try { fd = openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return null; if (lockMet(e)) return {}; throw e; }
  try {
    const at = fstatSync(fd).mtimeMs, m = /^(\d+):([0-9a-f]{12}):([\w-]+)$/.exec(readFileSync(fd, 'utf8'));
    return m ? { key: m[2], pid: Number(m[1]), born: m[3], at } : { key: `at-${Math.trunc(at)}`, at };
  } finally { closeSync(fd); }
}
/** Makes the lock `file`, its holder in it from the first moment (a link to a file written before): its release. Throws as `openSync(file, 'wx')` does. */
function make(file) {
  const key = randomBytes(6).toString('hex'), text = `${process.pid}:${key}:${bornHere()}`, own = `${file}.${process.pid}.tmp`;
  removeHeld(own);
  writeFileSync(own, text, { mode: 0o600 });
  try { linkSync(own, file); } catch (e) {
    if (lockMet(e)) throw e;
    writeFileSync(file, text, { flag: 'wx', mode: 0o600 }); // a disk without links
  } finally { removeHeld(own); }
  mine.add(key);
  return () => {
    mine.delete(key);
    try {
      const now = standing(file);
      if (!now || (now.key && now.key !== key)) return;
      if (!removeHeld(file)) writeFileSync(file, ''); // nobody's from here on: passed over by its age
    } catch { /* it is passed over once this process ended */ }
  };
}
/** Removes the lock `file` if its holder ended. Looking and removing are two steps, and another may do both and take the lock between them: so
 *  who removes it first makes a lock for this one holder's lock, named by its key, and looks again. That one is passed over in the same way. */
function passOver(file) {
  const met = standing(file);
  if (!met?.key || !(met.pid === process.pid ? !mine.has(met.key) : met.pid ? gone(file, met) : Math.abs(Date.now() - met.at) > LOOK_MS)) return;
  const release = alone(`${file}.${met.key}`);
  if (!release) return;
  try { if (standing(file)?.key === met.key) whileGoing(() => unlinkSync(file)); } catch (e) { if (e.code !== 'ENOENT') throw e; } finally { release(); }
}
/** The lock `file`, tried once: its release, or null when somebody has it; one that was left is passed over for the next try. */
function alone(file) {
  try { return make(file); } catch (e) { if (!lockMet(e)) throw e; passOver(file); return null; }
}
/** Takes the lock `file`, waiting for who has it: its release. Refused `home-busy` when a process that runs has it all the while. */
export function holdFile(file, { sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } = {}) {
  // Not the clock, which may be set; and a step that took long counts as a short one: a computer that slept has not waited.
  for (let from = performance.now(), last = from, waited = 0, there = false; ;) {
    try { return make(file); } catch (e) {
      const met = lockMet(e), now = performance.now();
      there ||= met === 'there';
      waited += Math.min(now - last, LOOK_MS); last = now;
      if (!met || (!there && now - from > LOOK_MS)) throw e;
      if (waited > MOST_MS) throw met === 'there' ? new Refused('home-busy', 'another command is writing this home\'s files: run the same command again when it has ended') : e;
      if (met === 'going' || now - from <= LOOK_MS) { sleepMs(20); continue; }
      passOver(file);
      from = performance.now(); there = false;
    }
  }
}

/** The folders this process has for itself now. */
const forItself = new Set();
/** Runs `fn`, which reads files of the folder `dir` and writes them back whole, while no other command and no client does so there
 *  (`<dir>/.lock`): of two at once the later would write back what it read before, and the earlier one's change were gone. So `fn`
 *  reads them itself, waits for nothing and ends at once. One inside another goes on under the first one's lock. Where a lock cannot
 *  be made at all, `fn` runs: the folder is one nobody can write either, and its own write says so; or it is not there yet and has
 *  nothing to lose (never made here: a new home gets its `.gitignore` from who makes it). `anyway`: it runs too
 *  where another has the lock all the while (refused `home-busy` otherwise), for what is handed over once, as a token is. `must`: never without the lock; what the
 *  system says of one that cannot be made or removed is thrown. */
export function byItself(dir, fn, { anyway = false, must = false, ...options } = {}) {
  if (forItself.has(dir)) return fn();
  let release = null;
  try { release = holdFile(join(dir, '.lock'), options); } catch (e) { if (must || (e instanceof Refused && !anyway)) throw e; }
  forItself.add(dir);
  try { return fn(); } finally { forItself.delete(dir); release?.(); }
}

const holderOf = (dir) => { try { return JSON.parse(readFileSync(join(dir, 'holder.json'), 'utf8')); } catch { return null; } };
// Windows (souls#6700): a folder another process is reading in (its holder.json open) is not removed until it closes
// the file (EPERM, EBUSY, ENOTEMPTY), and a folder still being removed refuses a new one of its name (EPERM, EACCES).
// Removing tries a few times; a folder that will not go is left, and is taken over as any stale lock is.
const remove = (dir) => {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 10 }); } catch (e) {
    if (!['EPERM', 'EACCES', 'EBUSY', 'ENOTEMPTY'].includes(e.code)) throw e;
  }
};

/** A home whose `locks` cannot be written, refused by name; `lock` is the system's code, by which a caller knows it. */
const shut = (home, name, e) => Object.assign(new Refused('home-unreadable', unwritable(home, join(home, 'locks'), `${name}.lock`, e)), { lock: e.code });

/** Whether another folder can be made in `locks` now: a name that refuses while others can be made is one just being removed. */
function writes(locks) {
  const trial = join(locks, `${randomUUID()}.try`);
  try { mkdirSync(trial, { mode: 0o700 }); } catch { return false; }
  remove(trial);
  return true;
}
const FULL = ['ENOSPC', 'EDQUOT'];
/** What to do about `name`, refused with `e` in `folder` (the home or its `locks`): the folder's own fault, or, in one that
 *  can be written, a file held for a moment or kept from the client by this computer's rules (a sandbox, an agent's file
 *  rules), which only the owner can change. What to do comes first, and no path: a command prints 200 characters. */
export function unwritable(home, folder, name, e, verb = 'written') {
  let open = false;
  try { open = statSync(folder).isDirectory(); accessSync(folder, constants.W_OK | constants.X_OK); } catch { open = false; }
  if (!open) return `make this home's folder${folder === home ? '' : ' `locks`'} one you can write to, then run the same command again: it cannot be written (${e.code})`;
  if (FULL.includes(e.code)) return `make room on this disk, then run the same command again: ${name} cannot be ${verb} (${e.code})`;
  return isHeld(e) ? `run the same command again: ${name} could not be ${verb} (${e.code}). Refused again: this computer's rules likely block it; tell your owner`
    : `mend what stops it, then run the same command again: ${name} cannot be ${verb} (${e.code})`;
}

/** When a holder that runs was last asked about, by its token: asking starts a program, and a lock is tried every few milliseconds. */
let asked = { token: null, at: 0 };
function another(file, held) {
  if (asked.token === held.token && performance.now() - asked.at < LOOK_MS) return false;
  asked = { token: held.token, at: performance.now() };
  return gone(file, held);
}

/** Takes `<home>/locks/<name>.lock` once: a release function, or null when another process holds it. A home whose
 *  `locks` cannot be written is refused `home-unreadable`. With `staleMs` it is a slot, not a lock: it is taken over
 *  after that long from a holder that runs too. */
export function takeHomeLock(home, name, { staleMs } = {}) {
  const dir = join(home, 'locks', `${name}.lock`), file = join(dir, 'holder.json');
  try { mkdirSync(join(home, 'locks'), { recursive: true, mode: 0o700 }); } catch (e) { throw shut(home, name, e); }
  for (let tries = 0; tries < 2; tries++) {
    try { mkdirSync(dir, { mode: 0o700 }); } catch (e) {
      const met = lockMet(e);
      if (met === 'going' && writes(join(home, 'locks'))) return null; // being removed: held
      if (met !== 'there') throw shut(home, name, e);
      const held = holderOf(dir), age = ageOf(dir);
      if (age === null) continue; // released meanwhile: try again
      const old = Math.abs(age) > (staleMs ?? 10_000), known = Number.isSafeInteger(held?.pid) && held.pid > 0;
      // A folder just made has no holder written yet: only its age makes it stale then.
      const left = !known || staleMs ? old || (known && held.pid !== process.pid && !alive(held.pid))
        : held.pid === process.pid ? old && !mine.has(held.token) : !alive(held.pid) || (old && another(file, held));
      if (!left) return null;
      // Taken over by one at a time, which looks again first; moved aside, so that a new one can be made at once.
      let release;
      try { release = alone(`${dir}.${/^[\w-]{1,64}$/.test(held?.token ?? '') ? held.token : 'none'}`); } catch (e2) { throw shut(home, name, e2); }
      if (!release) return null;
      try {
        if (holderOf(dir)?.token === held?.token && ageOf(dir) >= age) {
          const aside = `${dir}.${randomUUID()}.stale`;
          renameSync(dir, aside);
          remove(aside);
        }
      } catch { /* gone, or held for a moment: the next try */ } finally { release(); }
      continue;
    }
    const token = randomUUID();
    // `wx`: who was so slow here that the folder was taken over never writes over the next one's
    try { writeFileSync(file, JSON.stringify({ pid: process.pid, token, born: bornHere() }) + '\n', { mode: 0o600, flag: 'wx' }); } catch (e) {
      if (e.code === 'EEXIST') return null;
      if (e.code === 'ENOENT') continue;
      remove(dir); throw shut(home, name, e);
    }
    mine.add(token);
    return () => {
      mine.delete(token);
      if (holderOf(dir)?.token !== token) return;
      remove(dir);
      if (holderOf(dir)?.token === token) try { writeFileSync(file, '{}\n'); } catch { /* taken over once this process ended */ }
    };
  }
  return null;
}
const ageOf = (dir) => { try { return Date.now() - statSync(dir).mtimeMs; } catch { return null; } };

/** Runs `fn` holding the lock, trying every 5 ms for up to `waitMs`: `fn`'s value, or null when the lock was not had. */
export function withHomeLock(home, name, fn, { waitMs = 2000, staleMs } = {}) {
  const until = Date.now() + waitMs, pause = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    const release = takeHomeLock(home, name, { staleMs });
    if (release) { try { return fn(); } finally { release(); } }
    if (Date.now() >= until) return null;
    Atomics.wait(pause, 0, 0, 5);
  }
}
