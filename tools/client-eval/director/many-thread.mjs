// Measuring only (soulsimulation/soulsimulation#6444): one Soul's client in a thread of many-host.mjs, and the faults it is asked for.
import { parentPort } from 'node:worker_threads';
await import('../../../src/daemon/daemon.mjs');
parentPort.on('message', ({ fault }) => {
  if (fault === 'throw') setImmediate(() => { throw new Error('a fault asked for'); });
  if (fault === 'exit') process.exit(7);
  if (fault === 'loop') for (;;);
  if (fault === 'heap') { const kept = []; for (;;) kept.push(Array.from({ length: 1000 }, (_, i) => ({ i }))); }
});
parentPort.unref();
