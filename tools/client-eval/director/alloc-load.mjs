// Measuring only (soulsimulation/soulsimulation#6444): loaded before a Soul's client; USR2 begins, and USR2 again ends, a sample of
// what its loop allocates, what was collected meanwhile included. Written beside its log: `alloc-<n>.json`; `alloc-on` while it runs.
import { Session } from 'node:inspector';
import { rmSync, writeFileSync } from 'node:fs';
import { isMainThread } from 'node:worker_threads';
if (isMainThread) {
  const s = new Session(); s.connect();
  let on = false, n = 0;
  process.on('SIGUSR2', () => {
    if (!on) s.post('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }, (e) => { on = true; writeFileSync('alloc-on', String(e?.message ?? '')); });
    else s.post('HeapProfiler.stopSampling', (e, r) => { on = false; writeFileSync(`alloc-${++n}.json`, JSON.stringify(e ? { error: e.message } : r.profile)); rmSync('alloc-on'); });
  });
}
