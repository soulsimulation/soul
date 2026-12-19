// soulsimulation/soulsimulation#8723: the thread that appends the daemon's log and trace lines (`appender.mjs`). Each
// message is a batch: each file's lines, in order; each is answered with its id once written. The shared state is
// WRITING while a batch is under way, so a stop can wait for it; a stop that closed it (CLOSED) writes the batch
// itself, and the thread writes nothing more.
import { parentPort, workerData } from 'node:worker_threads';
import { CLOSED, DONE, IDLE, STATE, WRITING, writeJobs } from './appender.mjs';

const { shared } = workerData, kept = new Map();
parentPort.on('message', ({ id, jobs }) => {
  if (Atomics.compareExchange(shared, STATE, IDLE, WRITING) === CLOSED) return;
  writeJobs(jobs, kept);
  // Written: said before the state is idle again, so a stop that finds it idle knows this batch is on disk.
  Atomics.store(shared, DONE, id);
  Atomics.compareExchange(shared, STATE, WRITING, IDLE);
  Atomics.notify(shared, STATE);
  parentPort.postMessage(id);
});
