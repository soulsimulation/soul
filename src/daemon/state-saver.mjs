// soulsimulation/soulsimulation#8391: daemon.json written by a thread of its own, so a slow disk never holds the loop
// that answers commands. Measured on a busy machine: one fsync of daemon.json took 2 to 9 s, and each was made inside
// the command or the beat that saved, so every command waited behind it.
//
// The loop turns the state into JSON (its share, a few ms) and hands it over. The thread writes it beside, flushes
// it and renames it in (souls#6348: a power cut leaves the old file or the new one), with soul#328's retries of a
// rename another program holds. Its limit: one write under way and one waiting; a newer state handed over meanwhile
// takes the waiting one's place (`coalesced`), as the next save writes all of it anyway. Its gauge (`snapshot`, in
// `status`'s `busy.saver`): the longest write this minute and the last, writes, and how many waited. A write of
// SLOW_WRITE_MS or more is logged when it ends; one still under way at STUCK_WRITE_MS is logged then, once.
//
// So an answer no longer means its state is on disk. `save` gives a promise of the write that holds it: a command
// whose answer is read back from daemon.json by another process (a wake or reflex rule added or removed, which `rule`
// lists from the file) answers only once that write is made. A save is handed over before the intent it numbers goes
// out, and written after: a daemon that ends in between numbers after the world's newest sequence at its next sign-in
// (#4978's `numberAfter`), so nothing goes twice under one number.
//
// A stop waits for a write under way (at most `within`), closes the thread, and writes the newest state itself, last
// (`stopSync`). A write the stop did not wait out never renames over it: the thread renames only while it holds the
// shared state (WRITING to RENAMING), and a closed one removes its file beside instead. A thread that ends (an error,
// an exit) leaves the saves to the loop, which writes at once what was under way or waiting.

import { closeSync, fsyncSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

export const SLOW_WRITE_MS = 1000, STUCK_WRITE_MS = 30_000;
/** The thread's state, shared: idle, a write under way, its rename under way, or closed by a stop. */
export const IDLE = 0, WRITING = 1, CLOSED = 2, RENAMING = 3;
const RENAME_HELD = ['EPERM', 'EACCES', 'EBUSY'], RENAME_WAITS_MS = [10, 20, 40, 80, 160];
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Writes `json` to `file` beside (`tmp`), flushed, and renames it in; the rename tries held, or throws with `tries`.
 * `mayRename()`, asked once before the rename: false removes the file beside and renames nothing (`skipped`).
 */
export function writeFlushed(file, json, tmp = `${file}.tmp`, mayRename = () => true) {
  const fd = openSync(tmp, 'w', 0o600);
  try { writeSync(fd, json); fsyncSync(fd); } finally { closeSync(fd); }
  if (!mayRename()) { rmSync(tmp, { force: true }); return { tries: 0, skipped: true }; }
  for (let tries = 0; ; tries++) {
    try { renameSync(tmp, file); return { tries, skipped: false }; } catch (e) {
      if (!RENAME_HELD.includes(e.code) || tries >= RENAME_WAITS_MS.length) throw Object.assign(e, { tries: tries + 1 });
      pause(RENAME_WAITS_MS[tries]);
    }
  }
}

/**
 * The saver of `file`. `done({ ms, tries, error })` is called on the loop after each write; `log` for slow ones.
 */
export function makeSaver(file, { done = () => {}, log = () => {}, slow = SLOW_WRITE_MS, stuck = STUCK_WRITE_MS, clock = Date.now } = {}) {
  // What a stop or a crash left beside.
  for (const f of [`${file}.tmp`, `${file}.stop.tmp`]) rmSync(f, { force: true });
  const writing = new Int32Array(new SharedArrayBuffer(4));
  const lean = process.env.SOULS_TRIAL_LEAN === '1';
  const worker = lean ? { unref() {}, on() {}, postMessage() {}, terminate: async () => {} } : new Worker(new URL('./state-saver-thread.mjs', import.meta.url), { workerData: { file, writing } });
  worker.unref();
  // `under`: the write under way, `waiting`: the one after it, each { json, settle: [promise resolvers] }
  let under = null, waiting = null, stopped = false, dead = lean, stuckTimer = null;
  let minute = { worstMs: 0, writes: 0, coalesced: 0 }, last = { worstMs: 0, writes: 0, coalesced: 0 }, since = clock();
  const roll = () => { if (clock() - since >= 60_000) { last = minute; minute = { worstMs: 0, writes: 0, coalesced: 0 }; since = clock(); } };
  let startedAt = null;
  const settle = (job, result) => { for (const ok of job?.settle ?? []) ok(result); };
  function post(job) {
    under = job; startedAt = performance.now();
    clearTimeout(stuckTimer);
    stuckTimer = setTimeout(() => { if (under === job) log(`save: daemon.json still being written after ${Math.round(stuck / 1000)} s, off the command path`); }, stuck);
    stuckTimer.unref?.();
    worker.postMessage(job.json);
  }
  const tried = (json, tmp) => {
    try { return { ms: 0, tries: writeFlushed(file, json, tmp).tries, error: null }; } catch (e) { return { ms: 0, tries: 0, error: { code: e.code ?? null, message: String(e.message ?? e).slice(0, 200), tries: e.tries ?? null } }; }
  };
  /** On the loop, at once: what the thread can no longer write. */
  function hereNow(job) {
    if (!job) return;
    const result = tried(job.json);
    done(result); settle(job, result);
  }
  worker.on('message', (m) => {
    const job = under;
    under = null; startedAt = null; clearTimeout(stuckTimer);
    roll();
    minute.worstMs = Math.max(minute.worstMs, m.ms); minute.writes++;
    if (m.ms >= slow) log(`save: daemon.json took ${m.ms} ms to write, off the command path`);
    if (!stopped) done(m);
    settle(job, m);
    if (waiting !== null && !stopped) { const j = waiting; waiting = null; post(j); }
  });
  const ended = (why) => {
    if (dead || stopped) return;
    dead = true; clearTimeout(stuckTimer);
    log(`save-failed: the saver thread ended (${why}); saves are made on the loop`);
    // The newest state written here: the waiting one holds all the one under way held.
    const job = waiting ?? under;
    if (job && waiting && under) job.settle.push(...under.settle);
    under = null; waiting = null;
    hereNow(job);
  };
  worker.on('error', (e) => ended(String(e?.message ?? e).slice(0, 120)));
  worker.on('exit', (code) => ended(`exit ${code}`));
  return {
    /** Hands `json` over to be written; a newer one replaces any waiting. → a promise of the write that holds it, or
     *  null once the thread is gone or stopped (write it here). */
    save(json) {
      if (stopped || dead) return null;
      return new Promise((ok) => {
        if (under) {
          if (waiting !== null) { roll(); minute.coalesced++; waiting.json = json; waiting.settle.push(ok); } else waiting = { json, settle: [ok] };
        } else post({ json, settle: [ok] });
      });
    },
    /** At a stop: waits for a write under way (at most `within` ms), then writes `json` here, at once, last. → what `done`
     *  is given; whoever waits is told the same, a failed write too (soulsimulation/soulsimulation#10027). */
    stopSync(json, within = 10_000) {
      stopped = true; clearTimeout(stuckTimer);
      const left = [under, waiting]; under = null; waiting = null;
      for (const until = Date.now() + within; ;) {
        const was = Atomics.compareExchange(writing, 0, IDLE, CLOSED);
        if (was === IDLE || was === CLOSED) break;
        // Past the wait, a write still flushing is closed: it removes its file and renames nothing. A rename under
        // way is a moment: it is waited for.
        if (was === WRITING && Date.now() >= until && Atomics.compareExchange(writing, 0, WRITING, CLOSED) === WRITING) break;
        Atomics.wait(writing, 0, was, 100);
      }
      const result = tried(json, `${file}.stop.tmp`);
      for (const job of left) settle(job, result);
      if (result.error) try { rmSync(`${file}.stop.tmp`, { force: true }); } catch { /* the next start removes it */ }
      worker.terminate().catch(() => {});
      return result;
    },
    snapshot() {
      roll();
      return { worstMs: minute.worstMs, lastWorstMs: last.worstMs, writes: minute.writes, coalesced: minute.coalesced,
        ...(startedAt !== null ? { writingMs: Math.round(performance.now() - startedAt) } : {}), ...(waiting !== null ? { waiting: true } : {}) };
    },
  };
}
