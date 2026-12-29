// One client per Soul: `runtime/daemon.lock` is made by nobody else while it is there, and names the process that holds it.
import { closeSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { whileGoing } from '../home/held.mjs';
import { bornHere, clientHolds } from '../home/holder.mjs';

/** What the lock says. One just created is written a moment later: read again before calling it a dead process's (#4700: two
 *  first commands at once started two daemons, and the second ended on the socket the first listened on). */
function said(lock) {
  let held = {};
  for (let k = 0; k < 20 && !Number.isSafeInteger(held.pid); k++) {
    try { held = JSON.parse(readFileSync(lock, 'utf8')); } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
  }
  return held;
}
const now = (lock) => { try { return JSON.parse(readFileSync(lock, 'utf8')); } catch { return {}; } };

/**
 * Takes the lock for this process: `{ left }`, `left` what the lock it took over named, for the log (null: there was none);
 * or `{ held }`, the process that holds it (null: it could not be taken). `holds` asks the system about that process, which
 * takes a while: another start of the same Soul may take the lock over meanwhile. So it is read again before it is
 * removed, and one that is another by then is asked about anew (soulsimulation/soulsimulation#11901).
 */
export function takeLock(lock, soul, { holds = clientHolds } = {}) {
  let left = null;
  for (let tries = 0; tries < 4; tries++) {
    try {
      const fd = whileGoing(() => openSync(lock, 'wx', 0o600)); // one just being removed (Windows) is waited for
      writeSync(fd, JSON.stringify({ pid: process.pid, soul, born: bornHere() }) + '\n');
      closeSync(fd);
      return { left };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      const held = said(lock), named = Number.isSafeInteger(held.pid);
      if (named && held.pid !== process.pid && holds(lock, held) === 'held') return { held: held.pid };
      const then = now(lock);
      if (then.pid !== held.pid || then.born !== held.born) continue;
      left = named ? `took over the lock left by process ${held.pid}, which has ended` : 'took over a lock that named no process';
      rmSync(lock, { force: true }); // left by a process that ended
    }
  }
  return { held: null };
}

/**
 * The process that took this one's lock over since `takeLock`, or null. Between the last look at a dead lock and its
 * removal another start may still slip in; so a client looks once more before it listens, and the one whose lock is gone ends.
 */
export const lostTo = (lock) => { const { pid } = now(lock); return Number.isSafeInteger(pid) && pid !== process.pid ? pid : null; };
