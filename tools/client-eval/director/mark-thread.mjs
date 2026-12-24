// A trial (soulsimulation/soulsimulation#6444): one Soul's client in a thread of mark-house.mjs, under its small process's number.
import { parentPort, workerData } from 'node:worker_threads';
Object.defineProperty(process, 'pid', { value: workerData.pid, enumerable: true, configurable: true });
parentPort.on('message', ({ signal }) => process.emit(signal, signal));
await import('../../../src/daemon/daemon.mjs');
parentPort.unref();
