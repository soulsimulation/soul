// each thread of a daemon under test says how far it got, to PROBE_MARKS
import fs from 'node:fs'; import net from 'node:net'; import wt from 'node:worker_threads'; import { syncBuiltinESMExports } from 'node:module';
const real = { ...fs }, who = wt.isMainThread ? 'main' : 'w' + wt.threadId, t0 = Date.now();
const mark = (m) => real.appendFileSync(process.env.PROBE_MARKS, who + ' +' + (Date.now() - t0) + ' ' + m + '\n');
mark('stub loaded ' + new Date().toISOString());
if (wt.isMainThread) {
  const W = wt.Worker; wt.Worker = class extends W { constructor(u, o) { super(u, o); const n = String(u).split('/').at(-1); mark('worker made ' + n + ' id ' + this.threadId); this.on('online', () => mark('online ' + n)); this.on('error', (e) => mark('error ' + n + ' ' + e)); this.on('exit', (c) => mark('exit ' + n + ' ' + c)); this.on('message', () => { if (!this.saidM) { this.saidM = 1; mark('first message from ' + n); } }); } };
  const l = net.Server.prototype.listen; net.Server.prototype.listen = function (...a) { mark('listen called'); this.on('listening', () => mark('listening')); this.on('connection', () => { if (!this.saidC) { this.saidC = 1; mark('first connection'); } }); return l.apply(this, a); };
  setInterval(() => mark('loop alive'), 5000).unref();
}
for (const k of ['appendFileSync', 'openSync', 'renameSync', 'fsyncSync', 'rmSync', 'readFileSync', 'writeFileSync']) { const f = fs[k]; let n = 0; fs[k] = (...a) => { if (n++ < 6) mark(k + ' ' + String(a[0]).split(/[\\\\/]/).at(-1).slice(0, 60)); return f(...a); }; }
process.on('exit', (c) => { try { mark('process exit ' + c); } catch {} });
syncBuiltinESMExports();
