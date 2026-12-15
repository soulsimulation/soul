// soulsimulation/soulsimulation#8391: the thread that writes daemon.json (`state-saver.mjs`). Each message is a state
// to write; each is answered with how long the write took and how it went. `writing` is 1 while a write is under way,
// so a stop can wait for it; 2 once a stop closed it.
import { parentPort, workerData } from 'node:worker_threads';
import { CLOSED, IDLE, WRITING, writeFlushed } from './state-saver.mjs';

const { file, writing } = workerData;
parentPort.on('message', (json) => {
  // A stop closed it: the stop writes the newest state itself.
  if (Atomics.compareExchange(writing, 0, IDLE, WRITING) === CLOSED) return;
  const t0 = performance.now();
  let tries = 0, error = null;
  try { tries = writeFlushed(file, json); } catch (e) { error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 200), tries: e.tries ?? null }; }
  Atomics.compareExchange(writing, 0, WRITING, IDLE);
  Atomics.notify(writing, 0);
  parentPort.postMessage({ ms: Math.round(performance.now() - t0), tries, error });
});
