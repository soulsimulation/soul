#!/usr/bin/env node
// K58 (soulsimulation/soulsimulation#6210): one home on a local world with fake minds, one background process per Soul.
// The default runs use one, five and ten Souls, with the same number of background processes. Each holds its own
// copy of the world. The run measures memory, CPU, connections, idle and busy sync bytes, and startup time to ask
// whether a home's Souls should share a copy (docs/design/multi-soul-director.md, section 3, in soulsimulation/soulsimulation).
//
//   node tools/client-eval/director/copies.mjs run --dir .local/<fresh> --souls <souls checkout>
//        [--template worlds/templates/eden-district.json] [--counts 1,5,10] [--repeats 2] [--minute 60] [--idle <s>] [--busy <k>] [--whole] [--out result.json]
//
// For each repeat and each count n: every background process of the home is stopped; n are started at once by a `look`
// each (start: from the command to its answer, the copy current); a quiet minute with no command (idle); a minute where
// each of the n walks back and forth and speaks every few seconds (busy). Per process: resident memory (`ps`), CPU
// seconds in the minute (`ps`), TCP connections (`lsof`), bytes in and out over TCP in the minute (`nettop`, macOS, or
// `ss`, Linux: the gateway's socket and any fetch). SOULS_APPLY_ENTRIES=0 runs every daemon with the copy
// followed by hash, not kept by applying entries (soulsimulation/soulsimulation#7239); each busy row then carries the daemon's sync counts (`sync`). With --busy k, only the first k of the n are busy in the busy minute and the rest
// stay idle in it (uneven load, soulsimulation/soulsimulation#6687: what an idle Soul pays beside busy ones). With --whole, each
// sample ends by reading whether every copy is the one a whole read gives (soulsimulation/soulsimulation#7611). With
// --mixed 1,0 the Souls take the arms in turn in the same minutes, so both are sent the same entries (soul#321); with
// --trace <file>, each Soul's memory every 10 s (resident, heap, outside the heap, WASM) goes into the file as JSON lines. Everything stays under --dir; loopback only; the world is the souls checkout's
// (`run.sh`, its engine build), as the director kit's is. Pairing and joining are the kit's (`home.mjs`).
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { request } from '../../../src/daemon/client.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';
import { command, makeHome, pairInto } from './home.mjs';
import { startOwnedWorld } from '../ends.mjs';

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return String(e.stdout ?? ''); } };
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const spread = (xs) => ({ avg: avg(xs), min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null });

/** One process's resident memory (MB) and CPU time so far (s), from `ps`; null when it is gone. */
export function psOf(pid) {
  const m = /^\s*(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*$/.exec(sh('ps', ['-o', 'rss=,time=', '-p', String(pid)]));
  if (!m) return null;
  const [, rss, d = 0, h = 0, min, s] = m;
  return { mb: Math.round(Number(rss) / 1024), cpuS: Number(d) * 86400 + Number(h) * 3600 + Number(min) * 60 + Number(s) };
}

/** Bytes in and out so far over each of one process's TCP connections, from one `nettop` sample (macOS) or `ss`
 *  (Linux): Map(connection → {in, out}). */
export function netOf(pid) {
  if (process.platform === 'linux') return ssOf(sh('ss', ['-tinpH']), pid);
  const rows = sh('nettop', ['-L', '1', '-x', '-n', '-t', 'external', '-t', 'loopback', '-J', 'bytes_in,bytes_out', '-p', String(pid)]).split('\n');
  return new Map(rows.filter((l) => /^tcp/.test(l)).map((l) => { const [c, i, o] = l.split(','); return [c, { in: Number(i) || 0, out: Number(o) || 0 }]; }));
}

/** `ss -tinpH`'s sockets of one process: each socket's line (state, queues, local and peer address, its users), then
 *  its TCP info, indented, with `bytes_received` and `bytes_sent` (`bytes_acked` on older kernels). */
export function ssOf(text, pid) {
  const out = new Map();
  let conn = null;
  for (const l of text.split('\n')) {
    if (/^\S/.test(l)) { conn = l.includes(`pid=${pid},`) ? l.trim().split(/\s+/).slice(3, 5).join(' ') : null; continue; }
    if (!conn) continue;
    const sent = /\bbytes_sent:(\d+)/.exec(l) ?? /\bbytes_acked:(\d+)/.exec(l), got = /\bbytes_received:(\d+)/.exec(l);
    if (sent || got) out.set(conn, { in: Number(got?.[1] ?? 0), out: Number(sent?.[1] ?? 0) });
  }
  return out;
}

/** Bytes moved between two samples: each connection open at the end, less what it had at the start (a connection that
 *  opened and closed between them is not seen: a sync's own fetch, if any; the gateway's socket stays open). */
export function netDelta(a, b) {
  let i = 0, o = 0;
  for (const [c, x] of b) { i += x.in - (a.get(c)?.in ?? 0); o += x.out - (a.get(c)?.out ?? 0); }
  return { in: i, out: o };
}

/** The TCP connections one process holds open (`lsof`). */
export const connsOf = (pid) => process.platform === 'linux' ? netOf(pid).size : sh('lsof', ['-a', '-n', '-P', '-p', String(pid), '-iTCP', '-sTCP:ESTABLISHED']).split('\n').filter((l) => l.includes('TCP')).length;

/** The pid of a Soul's background process, from its lock; null when it is not running. */
const pidOf = (h, id) => { try { return JSON.parse(readFileSync(runtimeOf(h.home, id).lock, 'utf8')).pid ?? null; } catch { return null; } };

/** Each process's memory, CPU and bytes over `ms`, while `during()` runs (if given) → per-process rows. */
async function minute(pids, ms, during = null) {
  const before = pids.map((pid) => ({ pid, ps: psOf(pid), net: netOf(pid) }));
  const end = Date.now() + ms;
  await Promise.all([sleep(ms), during?.(() => Date.now() < end)]);
  return before.map((b) => {
    const ps = psOf(b.pid), net = netDelta(b.net, netOf(b.pid)), perMin = (x) => Math.round((x * 60_000) / ms);
    return { pid: b.pid, mb: ps?.mb ?? null, cpuS: ps && b.ps ? Math.round((ps.cpuS - b.ps.cpuS) * 100) / 100 : null,
      conns: connsOf(b.pid), inB: perMin(net.in), outB: perMin(net.out) };
  });
}

/** The loose thing a busy Soul carries (soulsimulation/soulsimulation#6689): COPIES_CARRY (its id or name) with
 *  COPIES_ERRAND=carry, else none (it only walks and speaks). */
function carried() {
  if (process.env.COPIES_ERRAND !== 'carry') return null;
  if (!process.env.COPIES_CARRY) throw new Error('COPIES_ERRAND=carry needs COPIES_CARRY (a thing\'s id or name)');
  return process.env.COPIES_CARRY;
}

/** Before a busy minute, a Soul that carries holds its thing where it stands: it fetches it (its pick-up walks there)
 *  and walks back, so the minute's set-downs fall where it stood (the open ground). */
async function fetchCarried(h, id) {
  const thing = carried();
  if (!thing) return;
  const st = await request(runtimeOf(h.home, id).socket, { op: 'status', peek: true, map: true }).catch(() => null);
  await command(h, ['act', 'pick_up', thing, '--wait', '--soul', id]);
  const at = st?.map?.me?.at;
  if (at) await command(h, ['walk', `${Math.round(at[0] * 10) / 10},${Math.round(at[1] * 10) / 10}`, '--wait', '--soul', id]);
}

/** Where a Soul stands, `[x, z]` in metres; null when its client does not say. */
const standing = (h, id) => request(runtimeOf(h.home, id).socket, { op: 'status', peek: true, map: true }).then((st) => st?.map?.me?.at ?? null, () => null);

/** Each Soul's own spot (soulsimulation/soulsimulation#7611), kept for the whole run: lanes a metre apart about the middle
 *  of where they all stand, so that no walk crosses another's and every sample has the same load. Walking from wherever
 *  each stood, two could jam and step about each other, an entry a tick for all near: what ten Souls were sent
 *  differed up to tenfold between two samples to be compared. */
const spots = new Map();
async function toSpots(h, ids) {
  if (!spots.size) {
    const at = (await Promise.all(ids.map((id) => standing(h, id)))).filter(Boolean), mid = (k) => at.reduce((a, p) => a + p[k], 0) / at.length;
    if (at.length) ids.forEach((id, k) => spots.set(id, [mid(0), mid(1) + k - (ids.length - 1) / 2]));
  }
  for (const id of ids) {
    const [x, z] = spots.get(id) ?? [];
    if (x !== undefined) await command(h, ['walk', `${Math.round(x * 10) / 10},${Math.round(z * 10) / 10}`, '--wait', '--soul', id]);
  }
}

/** One busy Soul: walks between two points two metres apart and speaks, while `going()`. Carrying (`carried`), it
 *  sets its thing down at the end of each walk and picks it up again: each set-down puts the thing into its parent's
 *  child list mid-list and each pick-up takes it out, what a world's chunk cuts cost a follower. */
async function busy(h, id, k, going) {
  const [mx, mz] = spots.get(id) ?? await standing(h, id) ?? [k * 2, 0];
  const thing = carried();
  for (let i = 0; going(); i++) {
    const [x, z] = [mx + (i % 2 ? 2 : -2), mz];
    // Carrying, the walk ends before the thing is set down there.
    await command(h, ['walk', `${Math.round(x * 10) / 10},${Math.round(z * 10) / 10}`, ...(thing ? ['--wait'] : []), '--soul', id]);
    if (thing) {
      await command(h, ['set-down', thing, 'here', '--soul', id]);
      await command(h, ['act', 'pick_up', thing, '--wait', '--soul', id]);
    }
    await command(h, ['say', `line ${i} from soul ${k}`, '--soul', id]);
    await sleep(2000);
  }
}

/** What a counter object `b` counted since `a`: numbers less their earlier value, an object of counts likewise. */
export function delta(a, b) {
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') out[k] = v - (typeof a[k] === 'number' ? a[k] : 0);
    else if (v && typeof v === 'object') out[k] = delta(a[k] ?? {}, v);
    else out[k] = v;
  }
  return out;
}

/** soulsimulation/soulsimulation#7611: whether each copy, once the world is still, is the one a whole read gives. The
 *  first Soul's saved copy is deleted and its process started again, so its copy is fetched whole; every copy's roots
 *  are then read until they agree, for at most `withinMs` (two compares) → { alike, ms, roots }. */
async function wholeRead(h, ids, withinMs = 25_000) {
  const [first] = ids, rt = runtimeOf(h.home, first), t0 = Date.now();
  await command(h, ['quit', '--soul', first]);
  for (const f of [rt.copy, rt.copyHead]) rmSync(f, { force: true });
  await command(h, ['look', '--soul', first]);
  for (;;) {
    const roots = await Promise.all(ids.map((id) => request(runtimeOf(h.home, id).socket, { op: 'status', peek: true }).then((st) => JSON.stringify(st?.roots ?? null), () => 'null')));
    const same = roots.filter((x) => x === roots[0] && x !== 'null').length;
    if (same === ids.length || Date.now() - t0 > withinMs) return { alike: same, of: ids.length, ms: Date.now() - t0 };
    await sleep(500);
  }
}

/** soul#321: every 10 s, each Soul's memory as its client says it (resident, heap used and reserved, outside the heap,
 *  buffers, WASM), one JSON line each into `file`, until `going()` is false. */
async function trace(file, some, armOf, going, t0 = Date.now()) {
  const mb = (b) => (typeof b === 'number' ? Math.round(b / 1048576 * 10) / 10 : null);
  while (going()) {
    const at = Date.now();
    await Promise.all(some.map((id, k) => request(runtimeOf(trace.h.home, id).socket, { op: 'status', peek: true }).then((st) => {
      appendFileSync(file, `${JSON.stringify({ s: Math.round((at - t0) / 1000), k, apply: armOf(k) !== '0', rss: mb(st?.rssBytes), heap: mb(st?.heapBytes), heapTotal: mb(st?.heapTotalBytes),
        external: mb(st?.externalBytes), buffers: mb(st?.buffersBytes), wasm: mb(st?.wasmBytes), entries: st?.entries ?? null })}\n`);
    }, () => {})));
    await sleep(Math.max(0, 10_000 - (Date.now() - at)));
  }
}

/** One sample: n processes started at once, an idle minute, a busy minute. With `mixed` (soul#321), the Souls take its
 *  arms in turn (SOULS_APPLY_ENTRIES), all in the same minutes: both arms under the same busy load. */
async function sample(h, ids, n, ms, log, busyMost = Infinity, idleMs = null, whole = false, mixed = null, traceTo = null) {
  for (const id of ids) await command(h, ['quit', '--soul', id]);
  const some = ids.slice(0, n), t0 = Date.now();
  const armOf = (k) => (mixed ? mixed[k % mixed.length] : h.env.SOULS_APPLY_ENTRIES ?? '1');
  const starts = await Promise.all(some.map((id, k) => command(mixed ? { ...h, env: { ...h.env, SOULS_APPLY_ENTRIES: armOf(k) } } : h, ['look', '--soul', id]).then((r) => ({ ms: r.ms, ok: r.code === 0, why: r.code === 0 ? null : `${r.code} ${r.out.slice(-200)} ${r.err.slice(-200)}` }))));
  for (const x of starts) if (!x.ok) log(`start failed: ${x.why}`);
  const allMs = Date.now() - t0;
  const pids = some.map((id) => pidOf(h, id));
  let tracing = Boolean(traceTo);
  if (traceTo) { trace.h = h; trace(traceTo, some, armOf, () => tracing, t0); }
  await toSpots(h, some);
  for (const id of some) await fetchCarried(h, id);
  // Whether the n copies are of one and the same scope: the roots their copies hold (one shared copy could serve all).
  const roots = await Promise.all(some.map((id) => request(runtimeOf(h.home, id).socket, { op: 'status', peek: true }).then((st) => JSON.stringify(st?.roots ?? null), () => null)));
  const idle = await minute(pids, idleMs ?? ms);
  // soulsimulation/soulsimulation#7239: each daemon's sync counts across the busy minute (entries applied, why the rest were not, what each compare had to fetch; follows and entries either way).
  const syncOf = () => Promise.all(some.map((id) => request(runtimeOf(h.home, id).socket, { op: 'status', peek: true }).then((st) => ({ follows: st?.follows, entries: st?.entries, ...(st?.apply ?? {}) }), () => ({}))));
  const sync0 = await syncOf();
  const busyRows = await minute(pids, ms, (going) => Promise.all(some.map((id, k) => (k < busyMost ? busy(h, id, k, going) : null))));
  const sync1 = await syncOf();
  tracing = false;
  busyRows.forEach((r, k) => { r.busy = k < busyMost; r.apply = armOf(k) !== '0'; r.sync = delta(sync0[k] ?? {}, sync1[k] ?? {}); });
  // The JS heap's share of each process's memory (the rest: Node itself, the copy's WASM memory, buffers).
  await Promise.all(some.map((id, k) => request(runtimeOf(h.home, id).socket, { op: 'status', peek: true }).then((st) => { busyRows[k].heapMb = st?.heapBytes ? Math.round(st.heapBytes / 1048576) : null; }, () => {})));
  const s = { n, startMs: spread(starts.map((x) => x.ms)), startAllMs: allMs, startFailed: starts.filter((x) => !x.ok).length, sameRoots: new Set(roots).size === 1 && roots[0] !== 'null', idle, busy: busyRows };
  if (whole) { s.whole = await wholeRead(h, some); log(`n=${n}: ${s.whole.alike} of ${n} copies are the whole read's, after ${s.whole.ms} ms`); }
  log(`n=${n}: start ${s.startMs.avg} ms (all ${allMs}); idle ${avg(idle.map((r) => r.inB + r.outB))} B/min each; busy ${avg(busyRows.map((r) => r.inB + r.outB))} B/min each; ${avg(busyRows.map((r) => r.mb))} MB each`);
  return s;
}

/** The samples as one Markdown table: per count, the average over repeats of the per-process averages, and the sum. */
export function table(r) {
  const rows = r.counts.map((n) => {
    // A process that failed to start (no pid) is left out of the averages; the total counts it at the average.
    const ss = r.samples.filter((s) => s.n === n).map((s) => ({ ...s, idle: s.idle.filter((x) => x.pid), busy: s.busy.filter((x) => x.mb != null) }));
    const each = (f) => avg(ss.map(f)), per = (part, f) => each((s) => avg(s[part].map(f)));
    const mb = per('busy', (x) => x.mb), total = mb * n;
    const kb = (b) => (b == null ? '?' : `${Math.round(b / 102.4) / 10} KB`);
    const cpu = (part) => Math.round(avg(ss.map((s) => s[part].reduce((a, x) => a + (x.cpuS ?? 0), 0) / s[part].length * 100)) ) / 100;
    return `| ${n} | ${mb} MB | ${total} MB | ${kb(per('idle', (x) => x.inB + x.outB))} | ${kb(per('busy', (x) => x.inB + x.outB))} | ${cpu('idle')} / ${cpu('busy')} s | ${per('busy', (x) => x.conns)} | ${each((s) => s.startMs.avg)} ms (max ${each((s) => s.startMs.max)}; all ${each((s) => s.startAllMs)}; ${ss.reduce((a, s) => a + s.startFailed, 0)} of ${n * ss.length} not started) | ${ss.filter((s) => s.sameRoots).length} of ${ss.length} |`;
  });
  return [`copies · ${r.date} · ${r.template} · ${r.repeats} repeats · a minute is ${r.minuteMs / 1000} s · ${r.note}`, '',
    '| Souls | memory each | memory in all | sync each, idle minute | sync each, busy minute | CPU each a minute, idle / busy | TCP each | start each | copies alike |',
    '|---|---|---|---|---|---|---|---|---|', ...rows].join('\n');
}

export async function run({ dir, souls, template = 'worlds/templates/eden-district.json', counts = [1, 5, 10], repeats = 2, minuteMs = 60_000, idleMs = null, busyMost = Infinity, whole = false, arms = null, mixed = null, traceTo = null, log = console.log }) {
  dir = resolve(dir);
  mkdirSync(dir, { recursive: true });
  const W = await import(pathToFileURL(join(souls, 'tools/playtest/arena/new-engine/world.mjs')).href);
  const facts = W.exportFacts(template, join(dir, 'facts', 'genesis.facts.json'), null, { checkout: souls });
  const t0 = Date.now(), { world, stop: stopOwned } = await startOwnedWorld(W.startWorld, { facts, dir: join(dir, 'world'), checkout: souls });
  const h = makeHome(dir, process.env.SOULS_REPLICA_PKG ?? join(souls, 'v2/target/wasm-load/pkg'));
  const ids = [];
  try {
    log(`world up in ${Math.round((Date.now() - t0) / 1000)} s (${template})`);
    for (let k = 1; k <= Math.max(...counts); k++) ids.push(await pairInto(h, world, { label: `c${k}`, name: `Copy${k}`, owner: 'kitowner' }));
    for (const id of ids) await command(h, ['act', 'life:join', '--wait', '--soul', id]);
    log(`${ids.length} Souls in one home`);
    const samples = [];
    // `arms`: each repeat measures each in turn in this one world, every other repeat in the other order; every daemon is
    // started anew with the arm's word.
    for (let r = 0; r < repeats; r++) for (const n of counts) for (const arm of arms ? (r % 2 ? arms.toReversed() : arms) : [null]) {
      if (arm !== null) h.env.SOULS_APPLY_ENTRIES = arm;
      if (arm !== null) log(`arm ${arm}, repeat ${r + 1}`);
      // `mixed`: every other repeat, each Soul takes the other arm, so neither arm keeps the same Souls' spots.
      const mix = mixed && (r % 2 ? mixed.toReversed() : mixed);
      if (mix) log(`arms ${mix.join(',')} in turn, repeat ${r + 1}`);
      samples.push({ repeat: r + 1, apply: (arm ?? process.env.SOULS_APPLY_ENTRIES) !== '0', ...(mix ? { mixed: mix } : {}), ...(await sample(h, ids, n, minuteMs, log, busyMost, idleMs, whole, mix, traceTo)) });
    }
    return { date: new Date().toISOString().slice(0, 10), template, counts, repeats, minuteMs, apply: process.env.SOULS_APPLY_ENTRIES !== '0', busyMost: Number.isFinite(busyMost) ? busyMost : null, runMs: Date.now() - t0,
      note: 'how quiet the machine was is for the run to say', samples };
  } finally {
    for (const id of ids) await command(h, ['quit', '--soul', id]).catch(() => {});
    await stopOwned();
  }
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : undefined; };
  const souls = opt('souls') ?? process.env.SOULS_CHECKOUT;
  if (argv[0] === 'table' && argv[1]) { console.log(table(JSON.parse(readFileSync(argv[1], 'utf8')))); process.exit(0); }
  if (argv[0] !== 'run' || !opt('dir') || !souls) {
    console.error('usage: node tools/client-eval/director/copies.mjs run --dir .local/<fresh> --souls <souls checkout> [--template <json>] [--counts 1,5,10] [--repeats 2] [--minute 60] [--idle <s>] [--busy <k>] [--whole] [--arms 0,1] [--mixed 1,0] [--trace <memory.jsonl>] [--out <result.json>]');
    process.exit(2);
  }
  const result = await run({ dir: opt('dir'), souls: resolve(souls), template: opt('template'), counts: opt('counts')?.split(',').map(Number),
    repeats: opt('repeats') ? Number(opt('repeats')) : undefined, minuteMs: opt('minute') ? Number(opt('minute')) * 1000 : undefined,
    idleMs: opt('idle') ? Number(opt('idle')) * 1000 : undefined,
    whole: argv.includes('--whole'), arms: opt('arms')?.split(','), busyMost: opt('busy') ? Number(opt('busy')) : undefined,
    mixed: opt('mixed')?.split(','), traceTo: opt('trace') ? resolve(opt('trace')) : null });
  console.log(table(result));
  if (opt('out')) writeFileSync(opt('out'), JSON.stringify(result, null, 2) + '\n');
}
