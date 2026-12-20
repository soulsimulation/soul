// A reader can briefly hold a client file across a replacement on Windows (soulsimulation/soulsimulation#7832).
// Retry the atomic rename itself; never unlink the installed file or expose a partially written replacement.
//
// soulsimulation/soulsimulation#8782, measured on Windows (Node 22): a rename over a file that is open anywhere is
// refused (EPERM), also when a plain reader of ours has it open; a file open in a program that does not share it can
// be neither moved, removed nor (mostly) written (EBUSY). A file a reader of ours has open can be moved aside.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const pause = new Int32Array(new SharedArrayBuffer(4));
const HELD = ['EPERM', 'EACCES', 'EBUSY'];
const held = (e, platform = process.platform) => platform === 'win32' && HELD.includes(e?.code);

function retried(step, platform, sleep) {
  for (let attempt = 1; ; attempt++) {
    try { return step(); } catch (e) {
      // Match the existing kinds writer's bounded sharing-error retry (pair.mjs).
      if (!held(e, platform) || attempt === 20) throw e;
      sleep(10 * attempt);
    }
  }
}

/**
 * `from` renamed over `to`. `aside` (the client and its skill only): when `to` stays open for longer than the retries,
 * it is moved out of the way and `from` takes the free name, as an install does; no file of that name is there for that
 * moment, so never for a file whose absence means something (config.json).
 */
export function replaceFile(from, to, {
  platform = process.platform,
  rename = renameSync,
  sleep = (ms) => Atomics.wait(pause, 0, 0, ms),
  aside = false,
} = {}) {
  const move = (a, b) => retried(() => rename(a, b), platform, sleep);
  try { return move(from, to); } catch (e) {
    if (!aside || !held(e, platform)) throw e;
    const old = `${to}.${process.pid}.old.tmp`;
    try { rename(to, old); } catch { throw e; } // it cannot be moved either: both files are as they were
    try { rename(from, to); } catch { move(old, to); throw e; }
    try { rmSync(old, { force: true }); } catch { /* still open: a spare copy of the client left */ }
  }
}

/**
 * Every file as `was` has it (its bytes, or null where there was none), after a step that failed. First those that were
 * there, then what was added is removed, each on its own: one that is held never keeps another from being put back.
 * Returns the paths it could not put back (`broken`) and the added ones it could not remove (`left`).
 */
export function putFilesBack(was, write = writeFileSync) {
  const sleep = (ms) => Atomics.wait(pause, 0, 0, ms), broken = [], left = [];
  const each = (list, f, step) => { try { retried(step, process.platform, sleep); } catch { list.push(f); } };
  for (const [f, b] of was) if (b !== null) each(broken, f, () => { if (!existsSync(f) || !readFileSync(f).equals(b)) write(f, b); });
  for (const [f, b] of was) if (b === null) each(left, f, () => rmSync(f, { force: true }));
  return { broken, left };
}

/** What to do about a step that failed with `e`, for the end of its message; '' when no other program is the likely cause. */
export const heldSay = (e) => (held(e) ? '. A file of the client was open in another program: run the same command again in a minute' : '');
