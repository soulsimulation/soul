// load.mjs <cpu burners> <disk writers>: runs until killed
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
if (isMainThread) {
  const [c, d] = process.argv.slice(2).map(Number);
  for (let k = 0; k < c + d; k++) new Worker(new URL(import.meta.url), { workerData: { disk: k >= c, k } });
} else if (workerData.disk) {
  const f = path.join(os.tmpdir(), `probe-load-${process.pid}-${workerData.k}`), b = Buffer.alloc(16 << 20, 7);
  for (;;) { const fd = fs.openSync(f, 'w'); for (let i = 0; i < 4; i++) fs.writeSync(fd, b); fs.fsyncSync(fd); fs.closeSync(fd); }
} else for (let x = 0; ;) x = Math.sqrt(x + 1);
