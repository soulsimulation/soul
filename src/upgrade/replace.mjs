// A reader can briefly hold a client file across a replacement on Windows (soulsimulation/soulsimulation#7832).
// Retry the atomic rename itself; never unlink the installed file or expose a partially written replacement.
import { renameSync } from 'node:fs';

const pause = new Int32Array(new SharedArrayBuffer(4));
export function replaceFile(from, to, {
  platform = process.platform,
  rename = renameSync,
  sleep = (ms) => Atomics.wait(pause, 0, 0, ms),
} = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return rename(from, to); } catch (e) {
      // Match the existing kinds writer's bounded sharing-error retry (pair.mjs).
      if (platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || attempt === 20) throw e;
      sleep(10 * attempt);
    }
  }
}
