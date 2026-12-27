// soulsimulation/soulsimulation#8668: a Soul's daemon run on storage made slow on purpose, to time its beat. On a
// stalled runner disk (#8638) each client's beat held its loop 3.5 to 4.1 s. Here nothing about the real disk changes:
// a module loaded before the daemon (and any thread it starts) wraps the file calls the client makes through `node:fs`
// and holds each one, for paths under one folder only (the test's home), as a stalled disk would hold it:
//   SLOW_STORAGE_WRITE_MS  each write of a file under the folder (open for writing, write, append, flush, rename,
//                          remove, copy, truncate, make a folder)
//   SLOW_STORAGE_READ_MS   each read under the folder (open for reading, read, stat, exists, list a folder)
//   SLOW_STORAGE_SPARE     file names, by ending and comma separated, left as the disk takes them (a control)
// A synchronous call is held where it is made (Atomics.wait: the thread is blocked, as by a slow disk); a callback or
// promise call is answered that much later, leaving its thread free.
//
// What it records, one JSON line each, to SLOW_STORAGE_OUT (written with the unwrapped calls, never held):
//   { k: 'beat', at, ms, gap, active, loopMs, calls }   each beat of the daemon (its 1 s interval): when it began, how
//                                               long it held the loop, the time since the beat before, how much of that
//                                               the loop was running or held by the daemon's code rather than waiting
//                                               for something to do, the event loop's worst delay since then, and the
//                                               held calls made inside it, by the client's source line that made them
//   { k: 'call', thread, call, site, file, ms } each held call made outside a beat, on the loop or on a thread, and the
//                                               name of the file it was for
//   { k: 'holding', thread, call, site, file }  the same call as its hold begins
// It measures; the daemon runs unchanged.

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';

const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;

export const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { isMainThread, threadId } from 'node:worker_threads';
import { monitorEventLoopDelay } from 'node:perf_hooks';
const under = process.env.SLOW_STORAGE_UNDER, out = process.env.SLOW_STORAGE_OUT;
const writeMs = Number(process.env.SLOW_STORAGE_WRITE_MS || 0), readMs = Number(process.env.SLOW_STORAGE_READ_MS || 0);
const real = { ...fs };
const emit = (r) => real.appendFileSync(out, JSON.stringify(r) + '\\n');
const thread = isMainThread ? 'loop' : 'thread-' + threadId;
const hold = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
const spare = (process.env.SLOW_STORAGE_SPARE || '').split(',').filter(Boolean);
const named = (p) => typeof p === 'string' ? p : p instanceof URL ? p.pathname : Buffer.isBuffer(p) ? p.toString() : '';
const mine = (p) => { const n = named(p); return n.startsWith(under) && !spare.some((e) => n.endsWith(e)); };
const fds = new Map(); // fd -> its file's name, for the files under the folder
const nameOf = (p) => named(p).split(/[\\\\/]/).pop();
const writing = (flags) => typeof flags === 'string' ? /[wa+]/.test(flags) : typeof flags === 'number' && (flags & 3) !== 0;
// The client's source line that made the call: the first frame in the client's own files.
const site = () => {
  for (const l of new Error().stack.split('\\n').slice(3)) {
    if (l.includes('data:text')) continue; // this file's own frames: thousands of characters, which the search below takes a second for
    const m = /.*\\/(src|tools)\\/(.+?):(\\d+):\\d+\\)?$/.exec(l); // the last such folder: a checkout may lie under a src of its own
    if (m) return m[2] + ':' + m[3];
  }
  return 'node';
};
let inBeat = null, depth = 0;
// A call made inside another held one (appendFileSync opens, writes and closes through the same module) is the outer
// call's own work: held once, as the outer call.
const once = (f) => { depth++; try { return f(); } finally { depth--; } };
function held(call, kind, file) {
  if (depth > 0) return;
  const ms = kind === 'write' ? writeMs : readMs;
  // soulsimulation/soulsimulation#8723: a held call outside a beat is said as it begins too, so a test can act while it is held.
  if (!inBeat) emit({ k: 'holding', thread, call, site: site(), file });
  const t0 = performance.now();
  hold(ms);
  const r = { call, site: site(), file, ms: Math.round(performance.now() - t0) };
  if (inBeat) inBeat.push(r.call + ' ' + r.site);
  else emit({ k: 'call', thread, ...r });
}
const byPath = { readFileSync: 'read', statSync: 'read', lstatSync: 'read', existsSync: 'read', readdirSync: 'read', accessSync: 'read',
  writeFileSync: 'write', appendFileSync: 'write', renameSync: 'write', rmSync: 'write', unlinkSync: 'write', copyFileSync: 'write',
  truncateSync: 'write', mkdirSync: 'write', chmodSync: 'write' };
for (const [name, kind] of Object.entries(byPath)) {
  fs[name] = function (p, ...rest) { if (mine(p) || (name === 'renameSync' || name === 'copyFileSync') && mine(rest[0])) held(name, kind, nameOf(p)); return once(() => real[name].call(this, p, ...rest)); };
}
fs.openSync = function (p, flags, ...rest) {
  const fd = once(() => real.openSync.call(this, p, flags, ...rest));
  if (mine(p)) { fds.set(fd, nameOf(p)); held('openSync', writing(flags) ? 'write' : 'read', nameOf(p)); } else fds.delete(fd);
  return fd;
};
for (const [name, kind] of Object.entries({ writeSync: 'write', fsyncSync: 'write', fdatasyncSync: 'write', ftruncateSync: 'write', readSync: 'read', fstatSync: 'read' })) {
  fs[name] = function (fd, ...rest) { if (fds.has(fd)) held(name, kind, fds.get(fd)); return once(() => real[name].call(this, fd, ...rest)); };
}
fs.closeSync = function (fd) { fds.delete(fd); return once(() => real.closeSync.call(this, fd)); };
// Callback calls: answered later, the thread left free.
for (const [name, kind] of Object.entries({ readFile: 'read', writeFile: 'write', appendFile: 'write', stat: 'read', rename: 'write', rm: 'write', unlink: 'write', mkdir: 'write', readdir: 'read' })) {
  const f = real[name];
  fs[name] = function (p, ...rest) {
    if (!mine(p)) return f.call(this, p, ...rest);
    const ms = kind === 'write' ? writeMs : readMs;
    emit({ k: 'call', thread, call: name + ' (callback)', site: site(), ms });
    setTimeout(() => f.call(this, p, ...rest), ms);
  };
}
for (const [name, kind] of Object.entries({ readFile: 'read', writeFile: 'write', appendFile: 'write', stat: 'read', rename: 'write', rm: 'write', unlink: 'write', mkdir: 'write', readdir: 'read', open: 'write' })) {
  const f = real.promises[name];
  fs.promises[name] = async function (p, ...rest) {
    if (mine(p)) {
      const ms = kind === 'write' ? writeMs : readMs;
      emit({ k: 'call', thread, call: name + ' (promise)', site: site(), ms });
      await new Promise((ok) => setTimeout(ok, ms));
    }
    const got = await f.call(this, p, ...rest);
    // soulsimulation/soulsimulation#6444: a file opened so is written and flushed by calls of its own, held likewise.
    if (name === 'open' && mine(p)) for (const own of ['writeFile', 'appendFile', 'write', 'sync', 'datasync']) {
      const g = got[own].bind(got), file = nameOf(p);
      got[own] = async (...a) => { const t0 = performance.now(), at = site(); await new Promise((ok) => setTimeout(ok, writeMs)); emit({ k: 'call', thread, call: own + ' (promise)', site: at, file, ms: Math.round(performance.now() - t0) }); return g(...a); };
    }
    return got;
  };
}
syncBuiltinESMExports();
if (isMainThread) {
  const loop = monitorEventLoopDelay({ resolution: 10 });
  loop.enable();
  const every = globalThis.setInterval;
  let last = null, used = performance.eventLoopUtilization();
  globalThis.setInterval = function (f, ms, ...rest) {
    if (ms !== 1000 || !String(f).includes("'beat'")) return every.call(this, f, ms, ...rest);
    return every.call(this, function (...a) {
      const at = performance.now(), gap = last === null ? null : Math.round(at - last);
      last = at;
      const now = performance.eventLoopUtilization(), active = Math.round(now.active - used.active);
      used = now;
      inBeat = [];
      try { return f.apply(this, a); } finally {
        const calls = inBeat; inBeat = null;
        emit({ k: 'beat', at: Date.now(), ms: Math.round(performance.now() - at), gap, active, loopMs: Math.round(loop.max / 1e6), calls });
        loop.reset();
      }
    }, ms, ...rest);
  };
}
`)}`;

/**
 * Starts a Soul's daemon in `home` (made here: a config whose gateway refuses, a credential of its own) with storage
 * under `home` held as `{ writeMs, readMs }` say, but the files named by an ending in `spare`. → `{ rt, stop, kill,
 * signal(name), ended, records() }`; `ended` is a promise of its exit code.
 */
export async function startSlow(home, { soul = 's_slowstorage', writeMs = 0, readMs = 0, spare = [], out = join(home, '..', 'slow-storage.jsonl') } = {}) {
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${'6a'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  writeFileSync(out, '');
  const rt = runtimeOf(home, soul), log = openSync(join(home, '..', 'daemon-out.log'), 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', soul, '--pkg', PKG], {
    cwd: dirname(home), stdio: ['ignore', log, log],
    env: { PATH: process.env.PATH ?? '', HOME: dirname(home), BRAIN_MODE: 'fake', SLOW_STORAGE_UNDER: home, SLOW_STORAGE_OUT: out,
      SLOW_STORAGE_WRITE_MS: String(writeMs), SLOW_STORAGE_READ_MS: String(readMs), SLOW_STORAGE_SPARE: spare.join(',') },
  });
  closeSync(log);
  const ended = new Promise((ok) => child.on('exit', ok));
  for (const until = Date.now() + 60_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 10_000).catch(() => null);
    if (s?.ok) break;
    if (Date.now() > until || child.exitCode !== null) {
      child.kill();
      throw new Error(`the daemon did not answer its status within 60 s: ${existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : ''}`);
    }
    await new Promise((ok) => setTimeout(ok, 100));
  }
  // Whole lines only: the daemon may be in the middle of writing the last one.
  const records = () => readFileSync(out, 'utf8').split('\n').slice(0, -1).filter(Boolean).map((l) => JSON.parse(l));
  const stop = async () => {
    await request(rt.socket, { op: 'stop' }, 30_000).catch(() => {});
    await Promise.race([ended, new Promise((ok) => setTimeout(ok, 30_000))]);
    if (child.exitCode === null) child.kill();
  };
  // Ended at once, its folder about to be removed: a stop under held writes waits out its last saves (7 to 40 s here).
  const kill = async () => { if (child.exitCode === null) { child.kill('SIGKILL'); await ended; } };
  const signal = (name) => child.kill(name);
  return { rt, stop, kill, signal, ended, records };
}

/** Median, 95th percentile and worst of `xs`, and how many. */
export function spread(xs) {
  const s = [...xs].sort((a, b) => a - b), at = (q) => s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
  return { n: s.length, median: at(0.5), p95: at(0.95), worst: s[s.length - 1] };
}

/**
 * How late the daemon itself made a beat, in ms: its lateness, but no more than its loop was busy or held since the beat
 * before. The rest of a late beat came while the loop waited for something to do: the machine was late to wake it, which
 * a loaded runner does to any process (soulsimulation/soulsimulation#8757).
 */
export const ownLate = (beat) => Math.max(0, Math.min(beat.gap - 1000, beat.active));

/** The writes held on the daemon's loop between beats, by call and source line; none is the rule (#8723). */
export const loopWrites = (records) => records.filter((r) => r.k === 'call' && r.thread === 'loop' && !/^(statSync|existsSync|readFileSync|readdirSync|lstatSync|accessSync|readSync|fstatSync)$|\((callback|promise)\)$/.test(r.call)).map((r) => `${r.call} ${r.site}`);

/** The held calls made inside beats, counted by call and source line: `{ 'statSync daemon/daemon.mjs:3335': 61 }`. */
export function beatCalls(records) {
  const n = {};
  for (const r of records) if (r.k === 'beat') for (const c of r.calls) n[c] = (n[c] ?? 0) + 1;
  return n;
}
