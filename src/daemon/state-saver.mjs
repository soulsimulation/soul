// soulsimulation/soulsimulation#8391: daemon.json written by a thread of its own, so a slow disk never holds the loop
// that answers commands. Measured on a busy machine: one fsync of daemon.json took 2 to 9 s, and each was made inside
// the command or the beat that saved, so every command waited behind it.
//
// The loop turns the state into JSON (its share, a few ms) and hands it over. The thread writes it beside, flushes
// it and renames it in (souls#6348: a power cut leaves the old file or the new one), with soul#328's retries of a
// rename another program holds. Its limit: one write under way and one waiting; a newer state handed over meanwhile
// takes the waiting one's place (`coalesced`), as the next save writes all of it anyway. Its gauge (`snapshot`, in
// `status`'s `busy.saver`): the longest write this minute and the last, writes, and how many waited. A write of
// SLOW_WRITE_MS or more is logged.
//
// A save is handed over before the intent it numbers goes out, and written after: a daemon that ends in between
// numbers after the world's newest sequence at its next sign-in (#4978's `numberAfter`), so nothing goes twice under
// one number. A stop waits for a write under way and then writes the newest state itself, at once (`stopSync`).

import { closeSync, fsyncSync, openSync, renameSync, writeSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

export const SLOW_WRITE_MS = 1000;
/** The thread's state, shared: idle, a write under way, or closed by a stop (nothing more is written). */
export const IDLE = 0, WRITING = 1, CLOSED = 2;
const RENAME_HELD = ['EPERM', 'EACCES', 'EBUSY'], RENAME_WAITS_MS = [10, 20, 40, 80, 160];
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Writes `json` to `file` beside (`tmp`), flushed, and renames it in; the rename tries held, or throws with `tries`. */
export function writeFlushed(file, json, tmp = `${file}.tmp`) {
  const fd = openSync(tmp, 'w', 0o600);
  try { writeSync(fd, json); fsyncSync(fd); } finally { closeSync(fd); }
  for (let tries = 0; ; tries++) {
    try { renameSync(tmp, file); return tries; } catch (e) {
      if (!RENAME_HELD.includes(e.code) || tries >= RENAME_WAITS_MS.length) throw Object.assign(e, { tries: tries + 1 });
      pause(RENAME_WAITS_MS[tries]);
    }
  }
}

/**
 * The saver of `file`. `done({ ms, tries, error })` is called on the loop after each write; `log` for slow ones.
 */
export function makeSaver(file, { done = () => {}, log = () => {}, slow = SLOW_WRITE_MS, clock = Date.now } = {}) {
  const writing = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(new URL('./state-saver-thread.mjs', import.meta.url), { workerData: { file, writing } });
  worker.unref();
  let busy = false, waiting = null, stopped = false, dead = false;
  let minute = { worstMs: 0, writes: 0, coalesced: 0 }, last = { worstMs: 0, writes: 0, coalesced: 0 }, since = clock();
  const roll = () => { if (clock() - since >= 60_000) { last = minute; minute = { worstMs: 0, writes: 0, coalesced: 0 }; since = clock(); } };
  let startedAt = null;
  worker.on('message', (m) => {
    busy = false; startedAt = null;
    roll();
    minute.worstMs = Math.max(minute.worstMs, m.ms); minute.writes++;
    if (m.ms >= slow) log(`save: daemon.json took ${m.ms} ms to write, off the command path`);
    if (!stopped) done(m);
    if (waiting !== null && !stopped) { const j = waiting; waiting = null; post(j); }
  });
  worker.on('error', (e) => { busy = false; dead = true; log(`save-failed: the saver thread ended (${e.message ?? e}); saves are made on the loop`); });
  function post(json) { busy = true; startedAt = performance.now(); worker.postMessage(json); }
  return {
    /** Hands `json` over to be written; a newer one replaces any waiting. False once the thread is gone (write it here). */
    save(json) {
      if (stopped || dead) return false;
      if (busy) { if (waiting !== null) { roll(); minute.coalesced++; } waiting = json; } else post(json);
      return true;
    },
    /** At a stop: waits for a write under way (at most `within` ms), then writes `json` here, at once. */
    stopSync(json, within = 10_000) {
      stopped = true; waiting = null;
      // Closed (2) once idle, so a state handed over and not yet begun is never written after this one.
      for (const until = Date.now() + within; ;) {
        if (Atomics.compareExchange(writing, 0, IDLE, CLOSED) !== WRITING) break;
        if (Date.now() >= until) { Atomics.store(writing, 0, CLOSED); break; }
        Atomics.wait(writing, 0, WRITING, 100);
      }
      const tries = writeFlushed(file, json, `${file}.stop.tmp`);
      worker.terminate().catch(() => {});
      return tries;
    },
    snapshot() {
      roll();
      return { worstMs: minute.worstMs, lastWorstMs: last.worstMs, writes: minute.writes, coalesced: minute.coalesced,
        ...(startedAt !== null ? { writingMs: Math.round(performance.now() - startedAt) } : {}), ...(waiting !== null ? { waiting: true } : {}) };
    },
  };
}
