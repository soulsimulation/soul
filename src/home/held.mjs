// A home's small files (pairing.json, config.json, credentials.json) are written whole beside and renamed in, so one
// process may read them while another writes. On Windows a file another program has open refuses for that moment: a
// read while it is being replaced, a rename or a removal while it is being read (EPERM, EACCES, EBUSY; measured in
// soulsimulation/soulsimulation#8782). That is not "no such file", which would make this home look unpaired or empty.
// So each step is tried again for about a second, then fails with its own error, for the caller to name.

import { readFileSync, renameSync, rmSync } from 'node:fs';

const HELD = ['EPERM', 'EACCES', 'EBUSY'], TRIES = 15;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Whether `e` is the refusal of a file that is there and that another program holds just now. */
export const isHeld = (e) => HELD.includes(e?.code);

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
/** What a refusal adds for a file that is held: why, and that the same command does. Empty for any other failure. */
export const heldNote = (e) => (isHeld(e) ? ` just now (${e.code}: another program has it open, or it is not yours to open): run the same command again` : '');
