// Measuring only (soulsimulation/soulsimulation#6444): which faults of one thread end the whole process, each in a process of its own beside a healthy thread
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const F = {
  throw: () => { throw new Error('x'); },
  rejection: () => { Promise.reject(new Error('x')); },
  exit: () => process.exit(3),
  abort: () => process.abort(),
  heapObjects: () => { const k = []; for (;;) k.push(Array.from({ length: 1000 }, (_, i) => ({ i }))); },
  heapStrings: () => { const k = []; for (let i = 0;; i++) k.push(JSON.stringify({ a: 'x'.repeat(50000) + i })); },
  heapMap: () => { const m = new Map(); for (let i = 0;; i++) m.set(`k${i}`, i); },
  heapJson: () => { const t = `[${'{"a":1},'.repeat(3e6)}0]`; const k = []; for (;;) k.push(JSON.parse(t)); },
  heapOneArray: () => { let a = []; for (;;) a = a.concat(a.length ? a : [1, 2, 3]); },
  buffers2GB: () => { const k = []; for (let i = 0; i < 20; i++) k.push(Buffer.alloc(100 << 20)); throw new Error('2 GB held, no limit met'); },
  stack: () => { const f = () => f() + 1; f(); },
  wasmTrap: () => { const b = new Uint8Array([0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,7,5,1,1,102,0,0,10,5,1,3,0,0,11]); new WebAssembly.Instance(new WebAssembly.Module(b)).exports.f(); },
  wasmMemory: () => { const m = new WebAssembly.Memory({ initial: 1, maximum: 65536 }); m.grow(65535); m.grow(1); },
  signalSelf: () => process.kill(process.pid, 'SIGTERM'),
};
if (process.argv[2] && isMainThread) {
  const how = process.argv[2]; let beats = 0;
  const good = new Worker(fileURLToPath(import.meta.url), { workerData: { how: 'good' } }); good.on('message', () => beats++);
  const bad = new Worker(fileURLToPath(import.meta.url), { workerData: { how }, resourceLimits: { maxOldGenerationSizeMb: 200 } });
  let said = ''; bad.on('error', (e) => { said = e.code ?? e.message; });
  if (how === 'signalSelf') process.on('SIGTERM', () => { said = 'the main thread took the signal'; });
  bad.on('exit', (code) => { const b = beats; setTimeout(() => { console.log(`thread ended (${code}) ${said}; the other thread goes on: ${beats > b}`); process.exit(0); }, 400); });
  setTimeout(() => { console.log(`thread still there; ${said}; the other goes on: ${beats > 10}`); process.exit(0); }, 60000);
} else if (!isMainThread) {
  if (workerData.how === 'good') setInterval(() => parentPort.postMessage(1), 50);
  else setTimeout(() => F[workerData.how](), 200);
} else {
  console.log(process.version, process.platform);
  for (const how of Object.keys(F)) { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), how], { encoding: 'utf8', timeout: 90000 });
    console.log(how.padEnd(13), r.status === 0 ? r.stdout.trim() : `WHOLE PROCESS ended: status ${r.status} ${r.signal ?? ''} ${(r.stderr.match(/FATAL[^\n]*/) ?? [''])[0]}`); }
}
