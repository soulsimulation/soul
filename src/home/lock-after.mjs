// #6349: a lock of the home, shared by every Soul's background process and Away's dispatcher. A lock is a folder,
// `<home>/locks/<name>.lock`, made by an exclusive mkdir, with its holder's process id inside. A holder that ended, or
// a folder older than `staleMs`, is taken over. Synchronous: what it guards is a read and a write of a few files.

import { accessSync, constants, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { alive, isHeld } from './held.mjs';
import { Refused } from './home.mjs';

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

/** Takes `<home>/locks/<name>.lock` once: a release function, or null when another process holds it. A home whose
 *  `locks` cannot be written is refused `home-unreadable`. */
export function takeHomeLock(home, name, { staleMs = 10_000 } = {}) {
  const dir = join(home, 'locks', `${name}.lock`);
  try { mkdirSync(join(home, 'locks'), { recursive: true, mode: 0o700 }); } catch (e) { throw shut(home, name, e); }
  for (let tries = 0; tries < 2; tries++) {
    try { mkdirSync(dir, { mode: 0o700 }); } catch (e) {
      if (process.platform === 'win32' && (e.code === 'EPERM' || e.code === 'EACCES')) return null; // being removed: held
      if (e.code !== 'EEXIST') throw shut(home, name, e);
      // A folder just made has no holder written yet: only its age makes it stale then.
      const held = holderOf(dir);
      let age = 0;
      try { age = Date.now() - statSync(dir).mtimeMs; } catch { continue; } // released meanwhile: try again
      const ended = Number.isSafeInteger(held?.pid) && held.pid !== process.pid && !alive(held.pid);
      if (!ended && age <= staleMs) return null;
      // Taken over: moved aside first, so two takers cannot both remove it and both make it.
      const aside = `${dir}.${randomUUID()}.stale`;
      try { renameSync(dir, aside); } catch { continue; }
      remove(aside);
      continue;
    }
    const token = randomUUID();
    try { writeFileSync(join(dir, 'holder.json'), JSON.stringify({ pid: process.pid, token }) + '\n', { mode: 0o600 }); } catch (e) { remove(dir); throw shut(home, name, e); }
    return () => { if (holderOf(dir)?.token === token) remove(dir); };
  }
  return null;
}

const LOOK_MS = 5, letGo = new Map(); // `letGo`: when this process last let go of each lock, by its folder
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Runs `fn` holding the lock, trying every 5 ms for up to `waitMs`: `fn`'s value, or null when the lock was not had.
 *  Who waits only looks now and then, so a process that asked again right after letting go had the lock back each time and
 *  could keep another out for its whole wait: it lets the others look first. */
export function withHomeLock(home, name, fn, { waitMs = 2000, staleMs } = {}) {
  const until = Date.now() + waitMs, key = join(home, 'locks', name);
  if (performance.now() - (letGo.get(key) ?? -Infinity) < LOOK_MS) pause(LOOK_MS);
  for (;;) {
    const release = takeHomeLock(home, name, { staleMs });
    if (release) { try { return fn(); } finally { release(); letGo.set(key, performance.now()); } }
    if (Date.now() >= until) return null;
    pause(LOOK_MS);
  }
}
