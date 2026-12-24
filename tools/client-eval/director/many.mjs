#!/usr/bin/env node
// What ten Souls of one home cost, as ten processes and as ten threads of one (soulsimulation/soulsimulation#6444).
// One world from the kit's programs (Linux), a template's facts, scripted commands, no model. Memory is read from the
// kernel: `pss` counts a page several processes share once in all (/proc/<pid>/smaps_rollup), `own` the pages of one alone.
//   node many.mjs --dir <fresh> --facts <facts.json> --entries <kinds folder> [--souls 10] [--arms proc,thread] [--repeats 2] [--stock <json>] [--out <json>]
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request } from '../../../src/daemon/client.mjs';
import { runtimeOf } from '../../../src/home/home.mjs';
import { KIT, programs } from '../../kit.mjs';

const here = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(here, '../../..');
const arg = (n, d) => { const k = process.argv.indexOf(`--${n}`); return k > 0 ? process.argv[k + 1] : d; };
const dir = resolve(arg('dir')), N = Number(arg('souls', 10)), arms = arg('arms', 'proc,thread').split(','), repeats = Number(arg('repeats', 2));
const PKG = join(KIT, 'lib'), folder = join(dir, 'home'), home = join(folder, '.souls');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const procs = [], t0 = Date.now(), log = (...x) => console.log(`[${Math.round((Date.now() - t0) / 1000)} s]`, ...x);
mkdirSync(folder, { recursive: true });
const env = { PATH: process.env.PATH, HOME: folder, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake', MALLOC_ARENA_MAX: '1' };

function run(path, args, ready, opts = {}) {
  const p = spawn(path, args, { stdio: [opts.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'], env });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out = (out + d).slice(-4000); opts.onLine?.(String(d)); const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-600)}`)) : ok({ p, code: c, out })));
  });
}
// `tree:<folder>` as an arm: the Souls' clients are that checkout's own.
let tree = ROOT;
const cli = (...args) => new Promise((ok) => {
  const at = Date.now();
  execFile(process.execPath, [join(tree, 'src/cli/souls.mjs'), ...args], { cwd: folder, timeout: 300_000, env, maxBuffer: 1 << 24 }, (e, out, err) => ok({ code: e ? e.code ?? 1 : 0, out, err, ms: Date.now() - at }));
});
const mb = (kb) => Math.round(kb / 102.4) / 10;
function memOf(pid) {
  const t = readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'), kb = (k) => Number(new RegExp(`^${k}:\\s+(\\d+)`, 'm').exec(t)?.[1] ?? 0);
  const cpu = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' ');
  return { cpuS: (Number(cpu[11]) + Number(cpu[12])) / 100, rss: mb(kb('Rss')), pss: mb(kb('Pss')), own: mb(kb('Private_Clean') + kb('Private_Dirty')), dirty: mb(kb('Private_Dirty')) };
}
const status = (id, ms = 5000) => request(runtimeOf(home, id).socket, { op: 'status', peek: true }, ms);
const M = (b) => (typeof b === 'number' ? Math.round(b / 104857.6) / 10 : null);
async function sample(ids, what) {
  const st = await Promise.all(ids.map((id) => status(id).catch(() => null)));
  const pids = [...new Set(st.filter(Boolean).map((s) => s.pid))], mem = pids.map((p) => memOf(p));
  const sum = (k) => Math.round(mem.reduce((a, m) => a + m[k], 0)), mean = (k) => Math.round(st.filter(Boolean).reduce((a, s) => a + (s[k] ?? 0), 0) / st.filter(Boolean).length / 104857.6) / 10;
  const r = { what, answered: st.filter(Boolean).length, processes: pids.length, pss: sum('pss'), rss: sum('rss'), own: sum('own'), dirty: sum('dirty'), cpuS: sum('cpuS'),
    each: { heap: mean('heapBytes'), heapReserved: mean('heapTotalBytes'), external: mean('externalBytes'), buffers: mean('buffersBytes'), wasm: mean('wasmBytes') }, load: Math.round(loadavg()[0] * 10) / 10 };
  log(what, JSON.stringify(r));
  return r;
}
/** `ms` of the ten walking two metres to and fro and speaking, by commands sent to their sockets every 3 s in turn. */
async function busy(ids, ms) {
  const at = await Promise.all(ids.map((id) => request(runtimeOf(home, id).socket, { op: 'status', peek: true, map: true }).then((s) => s?.map?.me?.at ?? [0, 0], () => [0, 0])));
  const late = [];
  for (const end = Date.now() + ms, t = { i: 0 }; Date.now() < end; t.i++) {
    await Promise.all(ids.map(async (id, k) => {
      const t1 = Date.now();
      await request(runtimeOf(home, id).socket, { op: 'act', acts: [`walk:${Math.round((at[k][0] + (t.i % 2 ? 2 : -2)) * 10) / 10},${Math.round(at[k][1] * 10) / 10}`] }, 10_000).catch((e) => ({ code: e.code }));
      await request(runtimeOf(home, id).socket, { op: 'look' }, 10_000).catch(() => {});
      late.push(Date.now() - t1);
    }));
    await sleep(3000);
  }
  late.sort((a, b) => a - b);
  return { rounds: late.length, midMs: late[late.length >> 1], nineTenthsMs: late[Math.floor(late.length * 0.9)], worstMs: late.at(-1), load: Math.round(loadavg()[0] * 10) / 10 };
}
const rhythm = process.argv.includes('--rhythm');
/** The longest hold of the loop by the give-back and by anything else, over the Souls, this minute and the last. */
async function heldBy(ids) {
  const all = (await Promise.all(ids.map((id) => status(id).catch(() => null)))).filter(Boolean).flatMap((s) => [s.busy?.sections, s.busy?.last]).filter(Boolean);
  const g = all.map((x) => x['give-back']).filter(Boolean);
  return { gaveBack: g.reduce((a, x) => a + x.runs, 0), worstMs: Math.max(0, ...g.map((x) => x.worstMs)), meanMs: Math.round(g.reduce((a, x) => a + x.totalMs, 0) / Math.max(1, g.reduce((a, x) => a + x.runs, 0))) };
}
/** Each Soul as a mind plays it: a look, a walk, a look, then `think` ms of nothing, the Souls spread over that time. Memory is
 *  read every 5 s; the first command after the thinking is timed apart from the last look. */
async function paced(ids, think, ms) {
  const at = await Promise.all(ids.map((id) => request(runtimeOf(home, id).socket, { op: 'status', peek: true, map: true }).then((s) => s?.map?.me?.at ?? [0, 0], () => [0, 0])));
  const end = Date.now() + ms, first = [], usual = [], mem = [], held = [];
  const ask = async (id, r) => { const t = performance.now(); await request(runtimeOf(home, id).socket, r, 20_000).catch(() => {}); return performance.now() - t; };
  const one = async (id, k) => {
    await sleep((think * k) / ids.length);
    for (let n = 0; Date.now() < end; n++) {
      const t = await ask(id, { op: 'look' }); if (n) first.push(t);
      await ask(id, { op: 'act', acts: [`walk:${Math.round((at[k][0] + (n % 2 ? 2 : -2)) * 10) / 10},${Math.round(at[k][1] * 10) / 10}`] });
      await sleep(1500); usual.push(await ask(id, { op: 'look' }));
      await sleep(think);
    }
  };
  const pids = (await Promise.all(ids.map((id) => status(id)))).map((x) => x.pid);
  let on = true;
  const watch = (async () => { while (on) { await sleep(5000); mem.push(pids.reduce((a, p) => a + memOf(p).pss, 0)); if (mem.length % 10 === 0) held.push(await heldBy(ids)); } })();
  await Promise.all(ids.map(one)); on = false; await watch;
  const q = (a) => { a.sort((x, y) => x - y); return { n: a.length, midMs: Math.round(a[a.length >> 1]), nineTenthsMs: Math.round(a[Math.floor(a.length * 0.9)]), worstMs: Math.round(a.at(-1)) }; };
  const half = mem.slice(mem.length >> 1);
  return { thinkMs: think, mbMean: Math.round(half.reduce((a, b) => a + b, 0) / half.length), mbMost: Math.round(Math.max(...half)), firstLook: q(first), lookAfterWalk: q(usual), pauseWorstMs: Math.max(0, ...held.map((h) => h.worstMs)) };
}
/** Thirty looks of one Soul, one after the other, with nothing asked of the others: ms each. */
async function looksOf(id) {
  const late = [];
  await sleep(5000);
  for (let k = 0; k < 30; k++) { const t1 = performance.now(); await request(runtimeOf(home, id).socket, { op: 'look' }, 10_000).catch(() => {}); late.push(performance.now() - t1); await sleep(200); }
  late.sort((a, b) => a - b);
  const r = { midMs: Math.round(late[15] * 10) / 10, nineTenthsMs: Math.round(late[27] * 10) / 10, worstMs: Math.round(late.at(-1) * 10) / 10 };
  log('looks alone', JSON.stringify(r));
  return r;
}
const free = async () => { const { createServer } = await import('node:net'); return new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); }); };

const result = { node: process.version, cpus: cpus().length, model: cpus()[0].model, souls: N, samples: [] };
let ids = [], host = null, hostSaid = [];
async function stopAll() {
  for (const id of ids) await request(runtimeOf(home, id).socket, { op: 'stop' }, 15_000).catch(() => {});
  if (host) { host.kill('SIGTERM'); host = null; }
  await sleep(1500);
}
async function startArm(arm) {
  const at = Date.now();
  tree = arm.startsWith('tree:') ? resolve(arm.slice(5)) : ROOT;
  env.SOULS_TRIAL_YOUNG = arm.startsWith('proc') ? /young(\d*)/.exec(arm)?.[0].slice(5) || (arm.includes('young') ? '2' : '') : '';
  env.SOULS_TRIAL_LEAN = arm.includes('lean') ? '1' : '';
  env.SOULS_TRIAL_IDLE = arm.includes('idle') ? '1' : '';
  if (arm.startsWith('thread')) {
    hostSaid = [];
    const r = await run(process.execPath, [join(here, 'many-host.mjs'), '--home', home, '--pkg', PKG, '--souls', ids.join(','), '--limit', '400', ...(arm.endsWith('young') ? ['--young', '6'] : [])], /"host":\d+/, { stdin: true, onLine: (l) => hostSaid.push(l) });
    host = r.p;
    for (const id of ids) for (let k = 0; k < 600 && !(await status(id).catch(() => null))?.connected; k++) await sleep(100);
  }
  const looks = await Promise.all(ids.map((id) => cli('look', '--soul', id)));
  const bad = looks.filter((l) => l.code !== 0);
  if (bad.length) log('look failed:', bad[0].out.slice(-300), bad[0].err.slice(-300));
  return Date.now() - at;
}
try {
  const world = join(dir, 'world'), stock = arg('stock');
  const seeded = await run(join(programs(), 'worldd'), ['seed', '--facts', resolve(arg('facts')), '--dir', world, '--souls', '0', '--at', '0,0', '--entries', resolve(arg('entries')), ...(stock ? ['--stock', resolve(stock)] : [])]);
  if (seeded.code !== 0) throw new Error(`seed: ${seeded.out}`);
  await run(join(programs(), 'worldd'), ['serve', '--dir', world], /listening /);
  const gw = await free();
  await run(join(programs(), 'gatewayd'), ['--listen', `127.0.0.1:${gw}`, '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(world, 'entries')], /listening (\S+)\n/);
  const { m } = await run(join(programs(), 'directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'), '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens')], /listening on (\S+)\n/);
  log('world up');
  const names = ['Mira', 'Bo', 'Cass', 'Dov', 'Eli', 'Juno', 'Tamsin', 'Okoro', 'Wren', 'Pell'].slice(0, N);
  writeFileSync(join(dir, 'cast.json'), JSON.stringify({ world: `http://${m[1]}/local?gateway=ws://127.0.0.1:${gw}/v2/ws`, owner: 'castowner', souls: names.map((name) => ({ name, character: `${name} walks.`, body: 'pip' })) }));
  const cast = await cli('cast', 'up', join(dir, 'cast.json'));
  ids = Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).souls ?? {});
  log(`cast up: ${ids.length} Souls, ${cast.ms} ms`, cast.code ? cast.out.slice(0, 600) + cast.err.slice(-300) : '');
  if (ids.length !== N) throw new Error('not every Soul paired');
  result.copyBytes = 0;
  for (let r = 0; r < repeats; r++) for (const arm of r % 2 ? arms.toReversed() : arms) {
    await stopAll();
    const startMs = await startArm(arm);
    log(`== ${arm}, repeat ${r + 1}: all answered after ${startMs} ms`);
    const s = { arm, repeat: r + 1, startMs };
    await sleep(45_000); s.start = await sample(ids, 'quiet after the start');
    s.reply = await busy(ids, 90_000); s.busy = await sample(ids, 'after 90 s of acts');
    if (rhythm) { s.often = await paced(ids, 9_000, 90_000); s.often.held = await heldBy(ids); s.thinks = await paced(ids, 30_000, 190_000); s.thinks.held = await heldBy(ids); log('rhythm', arm, r + 1, JSON.stringify({ often: s.often, thinks: s.thinks })); result.samples.push(s); continue; }
    s.looks = await looksOf(ids[0]);
    await sleep(45_000); s.quiet = await sample(ids, 'quiet again');
    result.samples.push(s);
    if (arm.includes('idle')) for (const id of ids.slice(0, 3)) log('gave back', readFileSync(runtimeOf(home, id).log, 'utf8').split('\n').filter((l) => l.includes('trial gave back')).slice(-3).join(' | '));
    if (existsSync(runtimeOf(home, ids[0]).copy)) result.copyBytes = readFileSync(runtimeOf(home, ids[0]).copy).length;
    if (arm.startsWith('thread') && r === repeats - 1 && !result.faults) {
      result.faults = [];
      for (const [k, how] of [[1, 'throw'], [2, 'exit'], [3, 'heap'], [4, 'loop']]) {
        const from = hostSaid.length;
        host.stdin.write(`fault ${k} ${how}\n`);
        await sleep(12_000);
        const others = await Promise.all(ids.map((id) => status(id, 3000).then((s2) => Boolean(s2?.connected), () => false)));
        result.faults.push({ how, soul: k, hostAlive: host.exitCode === null && host.signalCode === null, answering: others.map((x) => (x ? 1 : 0)).join(''), said: hostSaid.slice(from).join('').trim().split('\n').slice(0, 4) });
        log('fault', JSON.stringify(result.faults.at(-1)));
      }
    }
  }
  if (process.argv.includes('--alloc')) {
    await stopAll();
    env.SOULS_TRIAL_ALLOC = join(here, 'alloc-load.mjs');
    await startArm(arg('alloc-arm', 'proc'));
    await sleep(20_000);
    log(`what one answer allocates\n${await new Promise((ok) => execFile(process.execPath, [join(here, 'alloc-one.mjs'), home, ids[0]], { maxBuffer: 1 << 26 }, (e, out, err) => ok(out + (e ? String(err).slice(-600) : ''))))}`);
    env.SOULS_TRIAL_ALLOC = '';
  }
  if (process.argv.includes('--no-heap')) throw Object.assign(new Error('done'), { done: true });
  // What holds one Soul's heap, after thirty seconds of acts: a snapshot of one process, read by `heap-read.mjs`.
  await stopAll();
  env.SOULS_TRIAL_SNAP = '1';
  await startArm('proc');
  await busy(ids, 30_000);
  const { pid } = await status(ids[0]), at = runtimeOf(home, ids[0]).dir;
  process.kill(pid, 'SIGUSR2');
  const file = () => readdirSync(at).find((f) => f.endsWith('.heapsnapshot'));
  for (let k = 0, size = -1; k < 120; k++) { await sleep(2000); const now = file() ? statSync(join(at, file())).size : -1; if (now > 0 && now === size) break; size = now; }
  const read = await new Promise((ok) => execFile(process.execPath, ['--max-old-space-size=8000', join(here, 'heap-read.mjs'), join(at, file())], { maxBuffer: 1 << 26 }, (e, out, err) => ok(e ? String(err).slice(-600) : out)));
  log(`the heap of one Soul\n${read}`);
} catch (e) { if (!e?.done) { result.error = String(e?.stack ?? e); log(result.error); process.exitCode = 1; } } finally {
  await stopAll().catch(() => {});
  for (const p of procs) if (p.exitCode === null) p.kill('SIGTERM');
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(result, null, 1));
  const row = (s, k) => `| ${s.arm} | ${s.repeat} | ${k} | ${s[k].answered} | ${s[k].pss} | ${s[k].own} | ${s[k].rss} | ${s[k].cpuS} | ${s[k].each.heap} / ${s[k].each.heapReserved} | ${s[k].each.external} | ${s[k].each.wasm} |`;
  console.log(['', '| arm | repeat | when | answering | pss MB, all | own | rss | cpu s so far | heap / reserved, each | external | library memory |', '|---|---|---|---|---|---|---|---|---|---|---|',
    ...result.samples.flatMap((s) => ['start', 'busy', 'quiet'].filter((k) => s[k]).map((k) => row(s, k))), '', JSON.stringify(result.samples.map((s) => [s.arm, s.startMs, s.reply])), JSON.stringify(result.faults ?? null)].join('\n'));
  setTimeout(() => process.exit(), 3000).unref();
}
