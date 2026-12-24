#!/usr/bin/env node
// Measuring only (soulsimulation/soulsimulation#6444): several Souls' clients as threads of one process, each the client's
// own daemon.mjs unchanged but for the library, compiled once here and handed to every thread.
//   node many-host.mjs --home <.souls> --pkg <library> --souls <id,id,...> [--limit <MB of heap a thread may hold>]
// A line on stdin `fault <k> throw|heap|loop|exit` makes the k-th Soul's thread fail that way; `end <k>` ends the thread.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

const arg = (n) => { const k = process.argv.indexOf(n); return k > 0 ? process.argv[k + 1] : undefined; };
const home = arg('--home'), pkg = arg('--pkg'), souls = arg('--souls').split(','), limit = Number(arg('--limit')) || undefined, young = Number(arg('--young')) || undefined;
const library = new WebAssembly.Module(readFileSync(join(pkg, 'replica_bg.wasm')));
const say = (o) => process.stdout.write(`${JSON.stringify({ t: Date.now(), ...o })}\n`);
const threads = new Map();
function start(k) {
  const w = new Worker(new URL('./many-thread.mjs', import.meta.url), { argv: ['--home', home, '--soul', souls[k], '--pkg', pkg], workerData: { library },
    env: { ...process.env }, stdout: false, stderr: false, resourceLimits: { ...(limit ? { maxOldGenerationSizeMb: limit } : {}), ...(young ? { maxYoungGenerationSizeMb: young } : {}) } });
  threads.set(k, w);
  w.on('error', (e) => say({ thread: k, error: e.code ?? e.message }));
  w.on('exit', (code) => { threads.delete(k); say({ thread: k, exit: code }); });
}
souls.forEach((_, k) => start(k));
say({ host: process.pid });
createInterface({ input: process.stdin }).on('line', (l) => {
  const [what, k, how] = l.trim().split(' ');
  if (what === 'fault') threads.get(Number(k))?.postMessage({ fault: how });
  if (what === 'end') threads.get(Number(k))?.terminate();
  if (what === 'start') start(Number(k));
});
process.on('SIGTERM', () => process.exit(0));
