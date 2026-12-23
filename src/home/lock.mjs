// #6349: a lock of the home, shared by every Soul's background process and Away's dispatcher. A lock is a folder,
// `<home>/locks/<name>.lock`, made by an exclusive mkdir, with its holder's process id inside. A holder that ended, or
// a folder older than `staleMs`, is taken over. Synchronous: what it guards is a read and a write of a few files.

import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Refused } from './home.mjs';

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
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
const shut = (home, e) => Object.assign(new Refused('home-unreadable', `this home's folder \`locks\` cannot be written (${e.code}): make ${join(home, 'locks')} a folder you can write to, then run the same command again`), { lock: e.code });

/** Takes `<home>/locks/<name>.lock` once: a release function, or null when another process holds it. A home whose
 *  `locks` cannot be written is refused `home-unreadable`. */
export function takeHomeLock(home, name, { staleMs = 10_000 } = {}) {
  const dir = join(home, 'locks', `${name}.lock`);
  try { mkdirSync(join(home, 'locks'), { recursive: true, mode: 0o700 }); } catch (e) { throw shut(home, e); }
  for (let tries = 0; tries < 2; tries++) {
    try { mkdirSync(dir, { mode: 0o700 }); } catch (e) {
      if (process.platform === 'win32' && (e.code === 'EPERM' || e.code === 'EACCES')) return null; // being removed: held
      if (e.code !== 'EEXIST') throw shut(home, e);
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
    try { writeFileSync(join(dir, 'holder.json'), JSON.stringify({ pid: process.pid, token }) + '\n', { mode: 0o600 }); } catch (e) { remove(dir); throw shut(home, e); }
    return () => { if (holderOf(dir)?.token === token) remove(dir); };
  }
  return null;
}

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
