// soulsimulation/soulsimulation#8391: the thread that writes daemon.json (`state-saver.mjs`). Each message is a state
// to write; each is answered with how long the write took and how it went. The shared state is WRITING while a write
// is under way and RENAMING while its rename is, so a stop can wait for it; a stop that closed it (CLOSED) is never
// renamed over: a write it closed removes its file beside.
import { parentPort, workerData } from 'node:worker_threads';
import { CLOSED, IDLE, RENAMING, WRITING, writeFlushed } from './state-saver.mjs';

const { file, writing } = workerData;
parentPort.on('message', (json) => {
  if (Atomics.compareExchange(writing, 0, IDLE, WRITING) === CLOSED) return;
  const t0 = performance.now();
  let tries = 0, error = null, skipped = false;
  try {
    ({ tries, skipped } = writeFlushed(file, json, `${file}.tmp`, () => Atomics.compareExchange(writing, 0, WRITING, RENAMING) === WRITING));
  } catch (e) { error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 200), tries: e.tries ?? null }; }
  // Back to idle, unless a stop closed it meanwhile.
  Atomics.compareExchange(writing, 0, RENAMING, IDLE);
  Atomics.compareExchange(writing, 0, WRITING, IDLE);
  Atomics.notify(writing, 0);
  parentPort.postMessage({ ms: Math.round(performance.now() - t0), tries, error, ...(skipped ? { skipped } : {}) });
});
