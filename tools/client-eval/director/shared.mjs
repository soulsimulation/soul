#!/usr/bin/env node
// soulsimulation/soulsimulation#6444: several Souls of one home and world, their copy of the world held once or each its
// own: memory, how long a `look` takes, and how long one Soul's work holds another's answers.
//
//   node tools/client-eval/director/shared.mjs real --home <.souls> --pkg <replica pkg> --counts 1,2,5 [--arms separate,threads] [--looks 40] [--out <file>]
//   node tools/client-eval/director/shared.mjs reads --home <.souls> --pkg <replica pkg> --counts 1,2,5 [--looks 40] [--out <file>]
//
// `--home` is a test home whose Souls have joined a LOCAL world that is running and whose clients are stopped (as
// `copies.mjs` makes one); never an owner's: `~/.souls`, a home with a Soul of a world elsewhere, and one with a client that
// runs are refused (`refusal`). Fake minds only: nothing here starts a model.
//
// `real` runs the client's own background process (`src/daemon/daemon.mjs`), unchanged, for n Souls at once:
//   separate   n processes, as shipped
//   threads    one process with a worker thread per Soul, each with its own copy
// `reads` is the shape no shipped code has yet: the copy as a Soul saved it, loaded once (`one`) or once a process
//   (`separate`), and each Soul's `look` made from it by the client's own readers (rows, kinds, the rules' state, brief).
//   It has no socket, queue or sync, so it is compared only with itself.
// In each (`real` after a settling time) every Soul looks `--looks` times: one after another (`alone`), then all at once
// (`together`, how a busy moment is). Memory is the physical footprint after that (macOS `footprint`; elsewhere the
// resident size from `ps`), of the process and its threads.
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { isMain } from '../../lib/is-main.mjs';
import { request } from '../../../src/daemon/client.mjs';
import { limitHeapGrowth } from '../../../src/daemon/heap.mjs';
import { alive } from '../../../src/home/held.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';

const SELF = fileURLToPath(import.meta.url), DAEMON = fileURLToPath(new URL('../../../src/daemon/daemon.mjs', import.meta.url));
const OWN_KINDS = process.argv.includes('--own-kinds');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The value a share `p` of `xs` is at or below (nearest rank), rounded; null for none. */
export function rank(xs, p) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.max(0, Math.ceil(p * s.length) - 1)] * 10) / 10;
}
/** `footprint`'s line for a process as MB, or null. */
export function footprintMb(text) {
  const m = /Footprint:\s*([\d.]+)\s*(KB|MB|GB)/i.exec(text);
  return m ? Math.round(Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2].toUpperCase()]) : null;
}
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return String(e.stdout ?? ''); } };
export const memoryOf = (pid) => (process.platform === 'darwin' ? footprintMb(sh('footprint', [String(pid)])) : null)
  ?? Math.round(Number(sh('ps', ['-o', 'rss=', '-p', String(pid)])) / 1024);

/** Whether a Soul may be measured: its world is on this machine. */
export const isLocal = (of) => /^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(String(of?.gateway ?? ''));
/** Whom and which world a Soul's saved copy is for, by its own head (the credentials are never read here). */
const headOf = (home, soul) => { const { world, gateway, scope, actor } = JSON.parse(readFileSync(runtimeOf(home, soul).copyHead, 'utf8')); return { world, gateway, scope, actor }; };

const trueOf = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
/** Why nothing may be started in `home`, or null: it is this computer's own, a Soul of it is of a world elsewhere or of none
 *  it can tell, or a client of it runs. Read before `runtimeOf`, which makes folders. */
export function refusal(home, own = join(homedir(), '.souls')) {
  if (trueOf(home) === trueOf(own)) return 'this is the home of this computer\'s owner; give a test home';
  const at = join(home, 'souls'), read = (soul, file) => { try { return JSON.parse(readFileSync(join(at, soul, 'runtime', file), 'utf8')); } catch (e) { return e.code === 'ENOENT' ? null : {}; } };
  for (const soul of readdirSync(at)) {
    if (!isLocal(read(soul, 'copy.json'))) return `${soul} is not known to be of a world on this machine; give a home with test Souls only`;
    const lock = read(soul, 'daemon.lock');
    if (lock && (lock.pid === undefined || alive(lock.pid))) return `the client of ${soul} runs; stop it first`;
  }
  return null;
}

/** The looks of every Soul, timed by `ask(k)`: one after another, then all at once, `looks` each. */
async function looksOf(n, looks, ask) {
  const timed = async (k) => { const t = performance.now(); await ask(k); return performance.now() - t; };
  const alone = [], together = [];
  for (let i = 0; i < looks; i++) for (let k = 0; k < n; k++) alone.push(await timed(k));
  for (let i = 0; i < looks; i++) { together.push(...await Promise.all(Array.from({ length: n }, (_, k) => timed(k)))); await sleep(50); }
  return { alone: { p50: rank(alone, 0.5), p95: rank(alone, 0.95) }, together: { p50: rank(together, 0.5), p95: rank(together, 0.95) } };
}
const children = new Set();
const child = (args) => {
  const c = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], env: { PATH: process.env.PATH, HOME: process.env.HOME, BRAIN_MODE: 'fake' } });
  children.add(c);
  c.once('exit', () => children.delete(c));
  return c;
};
/** Told to stop, it takes along what it started: a background process lives on when only its parent ends. */
export const stopsWith = (cs = children) => { for (const [sig, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) process.once(sig, () => { ended([...cs]).then(() => process.exit(code)); }); };
const said = (c) => new Promise((ok, no) => { c.once('message', ok); c.once('exit', (code) => no(new Error(`ended (${code})`))); });
async function ended(cs) { await Promise.all(cs.map((c) => new Promise((ok) => { if (c.exitCode !== null || c.signalCode !== null) return ok(); c.once('exit', ok); c.kill('SIGTERM'); }))); }

/** n of the home's Souls on the shipped background process, each a process or a thread of one. */
export async function real({ home, pkg, souls, arm, looks, settleMs = 20_000 }) {
  const argv = (soul) => ['--home', home, '--soul', soul, '--pkg', pkg], t0 = performance.now();
  const cs = arm === 'threads' ? [child([SELF, 'host', ...argv(souls.join(','))])] : souls.map((s) => child([DAEMON, ...argv(s)]));
  const ask = (k, req = { op: 'look' }) => request(runtimeOf(home, souls[k]).socket, req, 30_000);
  try {
    await Promise.all(souls.map(async (_, k) => {
      for (const until = Date.now() + 120_000; ;) {
        const st = await ask(k, { op: 'status', peek: true }).catch(() => null);
        if (st?.connected && !st.syncing && st.roots) return;
        if (Date.now() > until) throw new Error(`${souls[k]} did not become current`);
        await sleep(100);
      }
    }));
    const startMs = Math.round(performance.now() - t0);
    await sleep(settleMs);
    const look = await looksOf(souls.length, looks, ask);
    const mb = cs.map((c) => memoryOf(c.pid)), sts = await Promise.all(souls.map((_, k) => ask(k, { op: 'status', peek: true })));
    const MB = (x) => Math.round((x ?? 0) / 1048576);
    return { kind: 'real', arm, n: souls.length, startMs, totalMb: mb.reduce((a, b) => a + b, 0), mb, look, beatLateMs: Math.max(...sts.map((s) => s.beatLateMs ?? 0)),
      sameRoots: new Set(sts.map((s) => JSON.stringify(s.roots))).size === 1, heapMb: sts.map((s) => MB(s.heapBytes)), reservedMb: sts.map((s) => MB(s.heapTotalBytes)), wasmMb: sts.map((s) => MB(s.wasmBytes)) };
  } finally { await ended(cs); }
}

/** `reads`'s Soul: what its `look` reads of a copy, by the client's own readers. */
async function reader({ home, pkg, soul }, copies) {
  const src = (p) => import(new URL(`../../../src/${p}`, import.meta.url).href);
  const [{ loadInto, readSaved }, { rowsOf, changedBetween }, B, S, { kindsDir }, { placesIn }] = await Promise.all(['daemon/saved-copy.mjs', 'brief/copy.mjs', 'brief/brief.mjs', 'check/state.mjs', 'home/kinds-dir.mjs', 'view/ways.mjs'].map(src));
  const seat = headOf(home, soul);
  if (!copies.copy) { // held once a process: the copy, and the kinds' catalog, which is every Soul's
    const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
    wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });
    copies.copy = new wire.Copy();
    const saved = readSaved(runtimeOf(home, soul), seat);
    if (!saved.head) throw new Error(`no saved copy (${saved.why})`);
    loadInto(copies.copy, saved);
    copies.entries = S.shownKindsIn(kindsDir(home, seat.world));
  }
  const { copy } = copies, rows = rowsOf(copy), me = [...rows.values()].find((r) => r.soul === soul.replace(/^s_/, ''))?.id ?? null;
  // One kinds object for every Soul of the same body kind: the readers keep what they made of the rows for the kinds object
  // they were last given, so with one each two Souls would each undo the other's (`--own-kinds` measures that).
  const body = OWN_KINDS ? soul : rows.get(me)?.kind;
  const kinds = ((copies.kinds ??= {})[body] ??= S.withBody({ ...S.definedIn(copy), ...copies.entries }, rows.get(me)?.kind)), memo = {};
  let shown = rows;
  return () => {
    const now = B.titledRows(rowsOf(copy), kinds), changes = changedBetween(shown, now);
    shown = now;
    S.stateOf(copy, kinds, me, memo);
    return Buffer.byteLength(JSON.stringify(B.brief(now, { me, places: placesIn(now, kinds), changes })));
  };
}
/** One process of `reads`: it says it is ready, then answers each `{k}` it is asked, and `loop` with how late its loop ran. */
async function readsChild(o) {
  limitHeapGrowth(); // as the shipped process does, before the copy is read
  const copies = {}, readers = [];
  for (const soul of o.souls) readers.push(await reader({ ...o, soul }, copies));
  for (const r of readers) r();
  const late = monitorEventLoopDelay({ resolution: 5 });
  late.enable();
  process.on('message', (m) => process.send({ id: m.id, ...(m.loop ? { p95: late.percentile(95) / 1e6, max: late.max / 1e6 } : { bytes: readers[m.k]() }) }));
  process.on('disconnect', () => process.exit(0));
  process.send({ ready: true });
}
export async function reads({ home, pkg, souls, arm, looks }) {
  const cs = (arm === 'one' ? [souls] : souls.map((s) => [s])).map((some) => child([SELF, 'reads-child', '--home', home, '--pkg', pkg, '--soul', some.join(','), ...(OWN_KINDS ? ['--own-kinds'] : [])]));
  const waiting = new Map();
  let id = 0;
  try {
    await Promise.all(cs.map(said));
    for (const c of cs) c.on('message', (m) => { waiting.get(m.id)?.(m); waiting.delete(m.id); });
    const ask = (k) => new Promise((ok) => { waiting.set(++id, ok); (arm === 'one' ? cs[0] : cs[k]).send({ id, k: arm === 'one' ? k : 0 }); });
    const look = await looksOf(souls.length, looks, ask), mb = cs.map((c) => memoryOf(c.pid));
    const loops = await Promise.all(cs.map((c) => new Promise((ok) => { waiting.set(++id, ok); c.send({ id, loop: true }); })));
    const worst = (k) => Math.round(Math.max(...loops.map((l) => l[k])));
    return { kind: 'reads', arm, n: souls.length, totalMb: mb.reduce((a, b) => a + b, 0), mb, look, loopMs: { p95: worst('p95'), max: worst('max') } };
  } finally { await ended(cs); }
}

/** The samples as a Markdown table. */
export function table(samples) {
  return ['| Souls | how | memory in all | each | `look` alone p50 / p95 | all at once p50 / p95 | loop held at most |', '|---|---|---|---|---|---|---|',
    ...samples.map((s) => `| ${s.n} | ${s.kind}, ${s.arm} | ${s.totalMb} MB | ${Math.round(s.totalMb / s.n)} MB | ${s.look.alone.p50} / ${s.look.alone.p95} ms | ${s.look.together.p50} / ${s.look.together.p95} ms | ${s.loopMs?.max ?? s.beatLateMs} ms |`)].join('\n');
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const home = opt('home') && resolve(opt('home')), pkg = opt('pkg') && resolve(opt('pkg')), of = opt('soul')?.split(',');
  if (argv[0] === 'host') { // every Soul's shipped process as a thread of this one
    const ws = of.map((soul) => new Worker(DAEMON, { argv: ['--home', home, '--soul', soul, '--pkg', pkg], execArgv: [] }));
    for (const w of ws) w.on('error', () => {});
    process.on('SIGTERM', async () => { await Promise.all(of.map((s) => request(runtimeOf(home, s).socket, { op: 'stop' }).catch(() => {}))); process.exit(0); });
    process.on('disconnect', () => process.exit(0));
  } else if (argv[0] === 'reads-child') await readsChild({ home, pkg, souls: of });
  else if (!['real', 'reads'].includes(argv[0]) || !home || !pkg) {
    console.error('usage: node tools/client-eval/director/shared.mjs real|reads --home <test home> --pkg <replica pkg> [--counts 1,2,5] [--arms ..] [--looks 40] [--out <file>]');
    process.exit(2);
  } else {
    const no = refusal(home);
    if (no) { console.error(`refused: ${no}`); process.exit(2); }
    stopsWith();
    const all = readdirSync(join(home, 'souls')).sort();
    const samples = [], run = argv[0] === 'real' ? real : reads, arms = opt('arms')?.split(',') ?? (argv[0] === 'real' ? ['separate', 'threads'] : ['separate', 'one']);
    for (const n of (opt('counts') ?? '1,2,5').split(',').map(Number)) {
      if (all.length < n) throw new Error(`the home has ${all.length} Souls, not ${n}`);
      for (const arm of arms) { samples.push(await run({ home, pkg, souls: all.slice(0, n), arm, looks: Number(opt('looks') ?? 40) })); console.error(JSON.stringify(samples.at(-1))); }
    }
    console.log(table(samples));
    if (opt('out')) writeFileSync(opt('out'), JSON.stringify(samples, null, 1) + '\n');
  }
}
