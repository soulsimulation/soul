// soulsimulation/soulsimulation#8723: the daemon's own log (`daemon.log`) and trace (`trace.jsonl`) appended by a thread
// of their own, so a slow disk never holds the loop that beats and answers. Measured with each write held 1 s
// (`slow-storage-fixture.mjs`, #8668): the beat came 2 to 4 s apart, held by these appends, and a late beat logged that
// it was late, so the next was late too. The state file already had its thread (#8391, `state-saver.mjs`).
//
// The loop hands each line over (a string, at once) and goes on. The thread writes them in the order handed over,
// each file's lines together in one append; lines handed over while it writes wait and go in its next append, so a
// slow disk makes appends bigger, never fewer lines. Nothing is dropped or capped here: the log keeps its own cap
// and older file, the trace its rotation, applied by the thread where it writes (`writeLines`).
//
// `flushed()` is a promise that every line handed over so far is written (or null when none waits): the daemon gives
// a command's answer once the lines logged before it are written, so a reader of the log after an answer finds them.
// The loop is free meanwhile; only that answer waits.
//
// A stop (`stopSync`, also run as the process exits) waits for the append under way (at most `within`), then
// appends what is left itself, in order, on the loop; from then on each line is written where it is handed over. An
// append still held past `within` is left to the thread: it may land after the lines written here, or not at all. A
// kill (or a crash that takes the process before its exit runs) loses the lines handed over and not yet written:
// at most what came since the append under way began. A thread that ends leaves the appends to the loop likewise.
// Nothing bounds the lines waiting while a disk stalls (the daemon logs well under 50 KB a minute).

import { Worker } from 'node:worker_threads';
import { writeLogLines } from './log.mjs';
import { writeTraceLines } from '../stats/trace.mjs';

/** How a file's lines are written: by its `kind`, with its `limit` (the log's cap, the trace's size). */
const WRITERS = { log: writeLogLines, trace: writeTraceLines };
/** Writes each job `{ file, kind, limit, text }` with its file's writer; `kept` holds what a writer keeps between appends. */
export function writeJobs(jobs, kept) {
  for (const j of jobs) {
    // Each writer tries a failed append again line by line (a bad write loses its own line); this is a last guard.
    try { WRITERS[j.kind](j.file, j.text, j.limit, kept); } catch { /* a line that cannot be written never stops the Soul */ }
  }
}

/** The thread's state, shared: idle, an append under way, or closed by a stop. `done`: the last batch written. */
export const IDLE = 0, WRITING = 1, CLOSED = 2, STATE = 0, DONE = 1;
export const STOP_WAIT_MS = 10_000;

/**
 * The appender: `append(file, kind, limit, text)` hands lines over. `thread: false` writes each where it is handed
 * over (as before #8723; tests and one-shot tools).
 */
export function makeAppender({ thread = true } = {}) {
  const kept = new Map();
  // Lines waiting, by file, in the order the files were first handed lines: [{ file, kind, limit, text }].
  let waiting = new Map(), handed = 0, written = 0, batch = 0, under = null, worker = null, here = !thread;
  const shared = new Int32Array(new SharedArrayBuffer(8));
  const promised = []; // [{ upto, ok }]
  const settle = () => { while (promised.length && promised[0].upto <= written) promised.shift().ok(); };
  const take = () => { const jobs = [...waiting.values()]; waiting = new Map(); return jobs; };

  function post() {
    const jobs = take();
    under = { id: ++batch, upto: handed, jobs };
    worker.postMessage({ id: under.id, jobs });
  }
  /** On the loop: what was under way (if the thread did not write it) and what waits, in order; then here for good. */
  function writeHere(skipUnder = false) {
    here = true;
    if (under && !skipUnder && Atomics.load(shared, DONE) < under.id) writeJobs(under.jobs, kept);
    under = null;
    writeJobs(take(), kept);
    written = handed;
    settle();
  }
  function start() {
    worker = new Worker(new URL('./appender-thread.mjs', import.meta.url), { workerData: { shared } });
    worker.unref();
    worker.on('message', (id) => {
      if (here || !under || under.id !== id) return;
      written = under.upto; under = null;
      settle();
      if (waiting.size) post();
    });
    const ended = () => { if (!here) { Atomics.store(shared, STATE, CLOSED); writeHere(); worker = null; } };
    worker.on('error', ended);
    worker.on('exit', ended);
    // A graceful end (`process.exit`, a stop, an error that ends the process) writes what is left first.
    process.on('exit', () => stopSync());
  }

  function stopSync(within = STOP_WAIT_MS) {
    if (here) { writeHere(); return; }
    let skipUnder = false;
    for (const until = Date.now() + within; ;) {
      const was = Atomics.compareExchange(shared, STATE, IDLE, CLOSED);
      if (was === IDLE || was === CLOSED) break;
      // An append held past the wait is left to the thread: it may still land, after what is written here.
      if (Date.now() >= until && Atomics.compareExchange(shared, STATE, WRITING, CLOSED) === WRITING) { skipUnder = true; break; }
      Atomics.wait(shared, STATE, was, 100);
    }
    writeHere(skipUnder);
    worker?.terminate().catch(() => {});
  }

  return {
    append(file, kind, limit, text) {
      handed++;
      if (here) { writeJobs([{ file, kind, limit, text }], kept); written = handed; return; }
      const w = waiting.get(file);
      if (w) w.text += text; else waiting.set(file, { file, kind, limit, text });
      if (!worker) start();
      if (!under) post();
    },
    /** A promise that every line handed over so far is written, or null when none waits. */
    flushed() {
      if (written >= handed) return null;
      return new Promise((ok) => promised.push({ upto: handed, ok }));
    },
    stopSync,
    /** Lines handed over and not yet written. */
    get pending() { return handed - written; },
  };
}
