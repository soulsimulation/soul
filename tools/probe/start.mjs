// start.mjs <minutes> <parallel> <stub|plain>: starts daemons as stall.test does; tells what a silent one got to.
import { spawn } from 'node:child_process'; import { randomBytes } from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { request, DEFAULT_PKG } from '../../src/daemon/client.mjs'; import { runtimeOf } from '../../src/home/home.mjs';
const [minutes, parallel, mode] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]];
const DAEMON = fileURLToPath(new URL('../../src/daemon/daemon.mjs', import.meta.url)), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-')), SOUL = 's_stalltest', SILENT_MS = 20000;
const MARKS = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs'; import net from 'node:net'; import wt from 'node:worker_threads'; import { syncBuiltinESMExports } from 'node:module';
const real = { ...fs }, who = wt.isMainThread ? 'main' : 'w' + wt.threadId, t0 = Date.now();
const mark = (m) => real.appendFileSync(process.env.PROBE_MARKS, who + ' +' + (Date.now() - t0) + ' ' + m + '\\n');
mark('stub loaded ' + new Date().toISOString());
if (wt.isMainThread) {
  const W = wt.Worker; wt.Worker = class extends W { constructor(u, o) { super(u, o); const n = String(u).split('/').at(-1); mark('worker made ' + n + ' id ' + this.threadId); this.on('online', () => mark('online ' + n)); this.on('error', (e) => mark('error ' + n + ' ' + e)); this.on('exit', (c) => mark('exit ' + n + ' ' + c)); this.on('message', () => { if (!this.saidM) { this.saidM = 1; mark('first message from ' + n); } }); } };
  const l = net.Server.prototype.listen; net.Server.prototype.listen = function (...a) { mark('listen called'); this.on('listening', () => mark('listening')); this.on('connection', () => { if (!this.saidC) { this.saidC = 1; mark('first connection'); } }); return l.apply(this, a); };
  setInterval(() => mark('loop alive'), 5000).unref();
}
for (const k of ['appendFileSync', 'openSync', 'renameSync', 'fsyncSync', 'rmSync', 'readFileSync', 'writeFileSync']) { const f = fs[k]; let n = 0; fs[k] = (...a) => { if (n++ < 6) mark(k + ' ' + String(a[0]).split(/[\\\\\\\\/]/).at(-1).slice(0, 60)); return f(...a); }; }
process.on('exit', (c) => { try { mark('process exit ' + c); } catch {} });
syncBuiltinESMExports();
`)}`;
const times = []; let bad = 0, n = 0;
async function one() {
  const name = `p${n++}`, home = path.join(dir, name, '.souls'); fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  fs.writeFileSync(path.join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5f'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL), out = fs.openSync(rt.log, 'a', 0o600), marks = path.join(dir, name, 'marks');
  const child = spawn(process.execPath, [...(mode === 'stub' ? ['--import', MARKS] : []), DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', PROBE_MARKS: marks } });
  fs.closeSync(out);
  let ended = null; child.on('exit', (c, s) => { ended = `${c} ${s}`; }); child.on('error', (e) => { ended = String(e); });
  const t0 = Date.now(), errs = {};
  for (;;) {
    const s = await request(rt.socket, { op: 'status' }, 10000).catch((e) => { errs[e.code] = (errs[e.code] ?? 0) + 1; return null; });
    if (s?.ok) { times.push(Date.now() - t0); await request(rt.socket, { op: 'stop' }, 15000).catch(() => {}); break; }
    if (ended !== null || Date.now() - t0 > SILENT_MS) {
      bad++;
      const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return e.code; } };
      console.log(`SILENT ${name} after ${Date.now() - t0} ms; ended ${ended}; pid ${child.pid}; errs ${JSON.stringify(errs)}; runtime ${fs.readdirSync(rt.dir)}\nlog[${read(rt.log).slice(0, 1500)}]\nmarks\n${read(marks).slice(0, 5000)}\nEND`);
      child.kill(); break;
    }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
const until = Date.now() + minutes * 60000;
await Promise.all(Array.from({ length: parallel }, async () => { while (Date.now() < until) await one().catch((e) => console.log('probe error', e.message)); }));
times.sort((a, b) => a - b);
console.log(`${mode}: ${n} starts, ${bad} silent; first answer ms median ${times[times.length >> 1]} p95 ${times[Math.floor(times.length * .95)]} worst ${times.at(-1)}`);
