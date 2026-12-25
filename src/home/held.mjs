// A home's small files (pairing.json, config.json, credentials.json) are written whole beside and renamed in, so one
// process may read them while another writes. On Windows a file another program has open refuses for that moment: a
// read while it is being replaced, a rename or a removal while it is being read (EPERM, EACCES, EBUSY; measured in
// soulsimulation/soulsimulation#8782). That is not "no such file", which would make this home look unpaired or empty.
// So each step is tried again for about a second, then fails with its own error, for the caller to name.

import { chmodSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const HELD = ['EPERM', 'EACCES', 'EBUSY'], TRIES = 15;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Whether `e` is the refusal of a file that is there and that another program holds just now. */
export const isHeld = (e) => HELD.includes(e?.code);

/**
 * How a lock (a file made with `wx`, a folder made with mkdir) was met, by the error `e` of making it: 'there', another
 * process has it (EEXIST); 'going', on Windows one that is just being removed, or that another process has open: its name
 * refuses a new one until it is gone (EPERM, EACCES, EBUSY). Both mean that somebody has it: wait and try again. Null: any other error,
 * and the same codes elsewhere, where they say that the folder cannot be written. On Windows a folder that cannot be
 * written answers 'going' each time, so who waits stops after its own tries and then gives `e`.
 */
export const lockMet = (e, platform = process.platform) => (e?.code === 'EEXIST' ? 'there' : platform === 'win32' && isHeld(e) ? 'going' : null);

/** `step()`, which makes or removes a lock, tried again while that is 'going' (`lockMet`): about a second, on Windows alone; elsewhere the refusal
 *  is a real one and is thrown at once. */
export function whileGoing(step, platform = process.platform) {
  for (let tries = 1; ; tries++) {
    try { return step(); } catch (e) {
      if (lockMet(e, platform) !== 'going' || tries === TRIES) throw e;
      pause(10 * tries);
    }
  }
}

/** `step()`, tried again while the file is held: 15 times, 10 to 140 ms apart. */
export function whileHeld(step) {
  for (let tries = 1; ; tries++) {
    try { return step(); } catch (e) {
      if (!isHeld(e) || tries === TRIES) throw e;
      pause(10 * tries);
    }
  }
}

/** The text of `file`. */
export const readHeld = (file) => whileHeld(() => readFileSync(file, 'utf8'));
/** `from` renamed over `to`. */
export const moveHeld = (from, to) => whileHeld(() => renameSync(from, to));
/** `file` removed: true, or false when it is still held and stays. */
export function removeHeld(file) {
  try { whileHeld(() => rmSync(file, { force: true })); return true; } catch (e) { if (isHeld(e)) return false; throw e; }
}
/** Whether the process `pid` runs, someone else's too. */
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

const LEFT_MS = 60_000;
/** Removes the copies of `file` that a write which never ended left beside it, a token in them: `<file>.<pid>.tmp` of a
 *  process that is gone, and the `<file>.tmp` of earlier clients, each a minute old (a write takes far less). One that will
 *  not go is left for the next write. */
function clearLeft(file, now = Date.now()) {
  const name = basename(file);
  let there = [];
  try { there = readdirSync(dirname(file)); } catch { return; }
  for (const f of there) {
    if (!f.startsWith(`${name}.`)) continue;
    const m = /^(?:\.(\d+))?\.tmp$/.exec(f.slice(name.length)), at = join(dirname(file), f);
    if (!m || (m[1] && alive(Number(m[1])))) continue;
    try { if (now - statSync(at).mtimeMs > LEFT_MS) rmSync(at, { force: true }); } catch { /* the next write tries again */ }
  }
}
/** `value` as `file`'s JSON, mode 600: written whole beside it and renamed over it. Refused at any step, no copy stays. */
export function putPrivate(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  clearLeft(file);
  try {
    writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    chmodSync(tmp, 0o600);
    moveHeld(tmp, file);
  } catch (e) {
    try { removeHeld(tmp); } catch { /* the refusal of the write is what is told */ }
    throw e;
  }
}
/** What a refusal adds for a file that is held: why, and that the same command does. Empty for any other failure. */
export const heldNote = (e) => (isHeld(e) ? ` just now (${e.code}: another program has it open, or it is not yours to open): run the same command again` : '');
