#!/usr/bin/env node
// The search runner (Soul client tranche, K06, #6056): every query of the test set (`queries.json`, K02) asked of a
// Soul's own background process in a local world, scored as the README here defines it.
//
//   node tools/client-eval/search/run.mjs [--world eden|mars|hamlet[,...]] [--write <results.json>] [--show-held] [--keep] [--no-pass]
//   node tools/client-eval/search/run.mjs --serve <world>
//
// Each world is built from its template the way the README says (the exporter, `worldd seed`), checked to be the
// world the set was written for (the facts file's hash, and every accepted id naming the row the set says), served
// with a gateway and a directory as the client's served-world test starts them (`v2/client/served/e2e/world.test.mjs`),
// and one test Soul is paired through the directory's test sign-in. Its daemon is started by the thin command
// (`souls.mjs status`), and each query is the thin command's own request (`{op: 'find', words}`, as `souls.mjs find
// <words>` sends it) on that daemon's socket, which answers it with `find` (`v2/client/src/find/find.mjs`) over its
// copy's rows (`rowsOf`). Nothing here imports from v2/ (the scrub guard's rule): its programs are run, and the
// daemon's socket is spoken to as the thin command speaks to it, one JSON line each way.
//
// Time is the round trip of that request to the daemon: the time an agent waits for `find`, which holds the time
// `find` takes inside the daemon and the copy's freshness check against the local world beside it, so it is at most
// that much above the README's measure. The median of five asks after the scored one; the first ask of the run is cold.
//
// The engine's programs come from V2_BIN and V2_REPLICA_PKG when set, else the engine-build tool's `--env` answer
// (the machine's shared build of this checkout's engine; built once if the machine has none). Fake minds, a new
// folder under the OS temp folder that is removed at the end (`--keep` keeps it), nothing on the network but the local world.
// Failures print for the tuning set; the held-out third prints its measures only (`--show-held` prints its failures).
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer as netServer } from 'node:net';
import { cpus, loadavg, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { request as daemonRequest } from '../../../src/daemon/client.mjs';
import { isMain } from '../../lib/is-main.mjs';
import { atEnd } from '../ends.mjs';
import { makeTestHome } from '../../../src/home/home.mjs';
import { command, makeHome, pairInto } from '../director/home.mjs';
import { bigTemplate } from '../names/big.mjs';
import { costOf, followed, idsIn, moved, moveOf, ORIGINS, originsOf, readOrigins } from '../follow.mjs';
import { savedCopy } from '../saved.mjs';
import { nameSaid } from '../../../src/soul/clean.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
/** The world side (the exporter, the templates, the kinds, the engine build tool) is a souls checkout's: SOULS_CHECKOUT.
 *  The client asked is this tree's (`src/`). */
const souls = process.env.SOULS_CHECKOUT ? resolve(process.env.SOULS_CHECKOUT) : null, v2 = souls && join(souls, 'v2');
const needSouls = () => { if (!souls) throw new Error('SOULS_CHECKOUT=<a soulsimulation/soulsimulation checkout> names the world side (exporter, templates, kinds, engine build)'); };
export const SET = JSON.parse(readFileSync(join(here, 'queries.json'), 'utf8'));

// ---- Scoring (pure) ------------------------------------------------------------------------------------------------

/** A row's scale (README, "Wrong scale"): its own field once rows carry one, else `region` for the world's regions and
 *  root, `soul` for a Soul's body, `activity` for an activity, else what `scaleOfKind` says for its kind without the
 *  namespace, else `thing`. */
export function scaleOf(row, world, scaleOfKind = SET.scaleOfKind) {
  if (!row) return null;
  if (row.scale) return row.scale;
  if (row.root || (world.regions ?? []).includes(row.id)) return 'region';
  const k = String(row.kind ?? '').replace(/@.*$/, '').replace(/^.*:/, '');
  // #6574: a Soul's body is a `soul`; an activity (a `<kind>_activity`, a conversation, a give) an `activity`
  if (row.kind === 'souls:body' || String(row.kind).startsWith('souls:body@')) return 'soul';
  if (row.members || /_activity$/.test(k) || /^souls:(conversation|give)(@|$)/.test(String(row.kind))) return 'activity';
  for (const [scale, kinds] of Object.entries(scaleOfKind)) if (kinds.includes(k)) return scale;
  return 'thing';
}

/** One query's outcome from the ids `found` gave, in order (`rowOf(id)` → the row, for its scale). */
export function judge(q, found, world, rowOf = () => null) {
  const ok = new Set(q.accept.filter((a) => a.id).map((a) => a.id)), first = found[0];
  if (q.expect === 'none') return { top1: found.length === 0, top3: found.length === 0, falseHit: found.length > 0 };
  const top1 = first !== undefined && ok.has(first);
  const inThree = new Set(found.slice(0, 3).filter((id) => ok.has(id)));
  const top3 = q.expect === 'several' ? inThree.size >= (q.want ?? 1) : inThree.size > 0;
  const wrongScale = first !== undefined && !top1 && scaleOf(rowOf(first), world) !== q.scale;
  return { top1, top3, wrongScale, falseNone: found.length === 0 };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
/** The nearest-rank percentile. */
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : null; };
const share = (n, of) => ({ n, of, share: of ? Math.round((1000 * n) / of) / 10 : null });

/** The measures over `results` (each `{q, outcome, ms}`): README, "The score". */
export function measures(results) {
  const all = results.length, ask = results.filter((r) => r.q.expect !== 'none'), none = results.filter((r) => r.q.expect === 'none');
  const ms = results.map((r) => r.ms).filter((x) => typeof x === 'number');
  return {
    queries: all,
    top1: share(results.filter((r) => r.outcome.top1).length, all),
    top3: share(results.filter((r) => r.outcome.top3).length, all),
    wrongScale: share(ask.filter((r) => r.outcome.wrongScale).length, ask.length),
    falseNone: share(ask.filter((r) => r.outcome.falseNone).length, ask.length),
    falseHit: share(none.filter((r) => r.outcome.falseHit).length, none.length),
    ms: { median: round(median(ms)), p95: round(pct(ms, 95)) },
    ...costs(results),
  };
}
/** What the answers cost their reader (`costOf`), and how many questions one call settles: the right row is somewhere in the first
 *  answer (or rightly nothing is); any other needs a second ask at least. Empty when a run kept no answers' sizes. */
export function costs(results) {
  const had = results.filter((r) => r.cost), t = had.map((r) => r.cost.tokens);
  if (!had.length) return {};
  return { oneCall: share(had.filter((r) => r.within).length, had.length),
    tokens: { median: median(t), p95: pct(t, 95), mean: Math.round(t.reduce((a, b) => a + b, 0) / t.length), idBytes: Math.round(had.reduce((n, r) => n + r.cost.ids, 0) / had.length), of: 'bytes / 4' } };
}
/** Whether an accepted answer is anywhere in what was found (nothing found, for a question that wants nothing). */
export const withinOf = (q, found) => (q.expect === 'none' ? found.length === 0 : ((ok) => found.some((id) => ok.has(id)))(new Set(q.accept.map((a) => a.id).filter(Boolean))));
const round = (x) => (x === null ? null : Math.round(x * 100) / 100);

/** Whether query `q` still waits for a creator's label: it names a task its world's labels script does not give. */
export const waits = (q, world) => Boolean(q.needs) && !q.needs.tasks.every((t) => (world?.labels?.gives ?? []).includes(t));

/** Per set (`tune`, `held`): the measures, beneath them per world, class and scale, and the waiting queries apart. */
export function report(results) {
  const out = {}, isWaiting = (r) => r.waiting ?? Boolean(r.q.needs);
  for (const set of ['tune', 'held']) {
    const inSet = results.filter((r) => r.q.set === set), counted = inSet.filter((r) => !isWaiting(r)), waiting = inSet.filter(isWaiting);
    const by = (key) => Object.fromEntries([...new Set(counted.map((r) => r.q[key]))].sort().map((k) => [k, measures(counted.filter((r) => r.q[key] === k))]));
    out[set] = { ...measures(counted), world: by('world'), class: by('class'), scale: by('scale'), waiting: { queries: waiting.length, passing: waiting.filter((r) => r.outcome.top1).length } };
  }
  return out;
}

// ---- Printing ------------------------------------------------------------------------------------------------------

const pc = (s) => (s.of ? `${s.share}% (${s.n} of ${s.of})` : '-');
function lineOf(name, m) {
  return `${name.padEnd(13)} top-1 ${pc(m.top1).padEnd(18)} top-3 ${pc(m.top3).padEnd(18)} wrong scale ${pc(m.wrongScale).padEnd(16)} false none ${pc(m.falseNone).padEnd(16)} false hit ${pc(m.falseHit).padEnd(14)} ms p50 ${m.ms.median} p95 ${m.ms.p95}${m.tokens ? `  tokens p50 ${m.tokens.median} p95 ${m.tokens.p95}  one call ${pc(m.oneCall)}` : ''}`;
}
export function printed(rep) {
  const lines = [];
  for (const [set, r] of Object.entries(rep)) {
    lines.push('', `${set === 'tune' ? 'Tuning set' : 'Held-out third'} (${r.queries} scored, ${r.waiting.queries} waiting for a creator's label, ${r.waiting.passing} of them pass)`);
    lines.push(lineOf('all', r));
    for (const key of ['world', 'class', 'scale']) { lines.push(`  by ${key}`); for (const [k, m] of Object.entries(r[key])) lines.push('  ' + lineOf(k, m)); }
  }
  return lines.join('\n');
}
/** What was asked, what came back and what was expected. */
export function failure(r) {
  const want = r.q.expect === 'none' ? 'nothing' : r.q.accept.map((a) => a.name ?? `label ${JSON.stringify(a.label)}`).join(' | ') + (r.q.expect === 'several' ? ` (${r.q.want} of them in the first three)` : '');
  const got = r.found.length ? r.found.slice(0, 3).map((f) => `${f.name} [${f.kind}${f.scale ? ', ' + f.scale : ''}]`).join(' | ') : 'nothing';
  return `${r.q.id} ${r.q.world} ${r.q.class}/${r.q.scale}: asked "${r.q.q}"\n    got      ${got}\n    expected ${want}`;
}

// ---- The world -----------------------------------------------------------------------------------------------------

const procs = [];
/** Starts a program the run owns: stopped on the handled signals and exits documented in `../ends.mjs`. */
export function run(path, args, ready, opts = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts, env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', ...opts.env } });
  procs.push(p);
  const off = atEnd(() => stopAll([p]), () => p.kill('SIGTERM'));
  p.once('exit', off);
  let out = '';
  const done = new Promise((ok, fail) => {
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}) before it was ready: ${out.slice(-2000)}`)) : ok({ p, out, code: c })));
  });
  done.text = () => out;
  return done;
}
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(what, f, ms) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await pause(100);
  }
}

/** Why this client checkout cannot run a Soul or a creator, or null: the world kit it borrows (`kit/`, souls#6400) must
 *  be unpacked first, or each daemon ends as it starts and a run only times out. */
export function kitMissing(checkout) {
  return existsSync(join(checkout, 'kit', 'kit.json')) && existsSync(join(checkout, 'kit', 'share'))
    ? null : `no world kit in ${checkout} (kit/kit.json, kit/share): run \`node tools/kit.mjs fetch\` there first`;
}

/** A creator's `souls-god status`, its last line as JSON (or `{ok: false, code: 'status-unreadable'}`). */
async function godStatus(god, opts) {
  const r = await run(process.execPath, [god, 'status'], null, opts);
  try { return JSON.parse(r.out.trim().split('\n').at(-1)); } catch { return { ok: false, code: 'status-unreadable', detail: r.out.slice(-300) }; }
}

/** Waits on a creator's copy's own ready signal: connected, no sync under way, and age confirms a current copy.
 *  This includes a confirmed saved-copy resume, which intentionally records no snapshot in `syncs`. A daemon that
 *  cannot start fails at once with its reason; a copy still syncing is waited for, however big the world, up to
 *  `backstopMs` as the last net. `status()` gives one status answer. */
export async function creatorCopyReady(what, status, { backstopMs = 900_000, every = 250 } = {}) {
  let last = null;
  for (const until = Date.now() + backstopMs; ;) {
    const s = await status();
    last = s;
    if (s?.ok === false && s.code === 'daemon-not-started') throw new Error(`${what}: the creator's daemon did not start: ${s.detail ?? s.code}`);
    if (s?.connected === true && s.syncing === false && Number.isFinite(s.age) && !s.stale && s.gap == null) return s;
    if (Date.now() > until) throw new Error(`${what}: not ready after ${Math.round(backstopMs / 1000)} s (last status: ${JSON.stringify(last).slice(0, 300)})`);
    await pause(every);
  }
}

/** Stops each process (TERM, KILL after 15 s, as the repository's teardown does: a stopped worldd backs up its
 *  stream for up to 8 s) and resolves once each has ended. */
const stopAll = (ps) => Promise.all(ps.map((p) => new Promise((done) => {
  if (p.exitCode !== null || p.signalCode !== null) return done();
  const hard = setTimeout(() => p.kill('SIGKILL'), 15_000), last = setTimeout(done, 20_000);
  p.once('exit', () => { clearTimeout(hard); clearTimeout(last); done(); });
  p.kill('SIGTERM');
})));

/** Stops every process this module started (a run that failed half way). */
export const stopStarted = () => stopAll(procs.splice(0));

/** The engine's programs and replica's package: V2_BIN / V2_REPLICA_PKG, else the machine's shared build, as the
 *  engine-build tool's `--env` answer names them. */
export async function engine() {
  if (process.env.V2_BIN && process.env.V2_REPLICA_PKG) return { bin: process.env.V2_BIN, pkg: process.env.V2_REPLICA_PKG };
  const built = await run(process.execPath, [join(v2, 'tools/dev/engine-build.mjs'), '--env'], null, { cwd: souls, env: { ...process.env } });
  const env = Object.fromEntries(built.out.split('\n').map((l) => /^(V2_BIN|V2_REPLICA_PKG)=(.+)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
  if (built.code !== 0 || !env.V2_BIN) throw new Error(`the engine build failed: ${built.out.slice(-1000)}`);
  return { bin: env.V2_BIN, pkg: env.V2_REPLICA_PKG };
}

/** One request to a Soul's daemon on its socket and its one-line answer, as the thin command sends it. A socket path
 *  past about 100 bytes is reached from its folder by its bare name (the client does the same). */
function request(socket, req, ms) {
  return new Promise((ok, fail) => {
    const was = process.cwd();
    let c;
    if (Buffer.byteLength(socket) <= 100) c = createConnection(socket);
    else { process.chdir(dirname(socket)); try { c = createConnection(`./${basename(socket)}`); } finally { process.chdir(was); } }
    let buf = '';
    const timer = setTimeout(() => { c.destroy(); fail(new Error(`the daemon did not answer ${req.op} in ${ms} ms`)); }, ms);
    c.on('connect', () => c.write(JSON.stringify(req) + '\n'));
    c.on('data', (d) => { buf += d; const k = buf.indexOf('\n'); if (k >= 0) { clearTimeout(timer); c.end(); ok(JSON.parse(buf.slice(0, k))); } });
    c.on('error', (e) => { clearTimeout(timer); fail(e); });
  });
}

/** Owns only this run's fresh creator home. The detached daemon outlives its CLI, so it needs its own cleanup.
 * The exit callback sends the same stop request from a bounded child: async work cannot run in an exit handler.
 * It never starts a daemon or reads a pid that might since have been reused. An unresponsive daemon is not covered. */
export async function withCreatorCleanup(home, creator, work) {
  const socket = join(home, 'souls', `c_${creator}`, 'runtime', 'daemon.sock');
  const stop = () => daemonRequest(socket, { op: 'stop' }, 5000).catch(() => {});
  const client = new URL('../../../src/daemon/client.mjs', import.meta.url).href;
  const quick = () => spawnSync(process.execPath, ['--input-type=module', '-e',
    `import { request } from ${JSON.stringify(client)}; await request(process.argv[1], { op: 'stop' }, 5000).catch(() => {});`, socket],
    { stdio: 'ignore', timeout: 5000, env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  const off = atEnd(stop, quick);
  try { return await work(); }
  finally { try { await stop(); } finally { off(); } }
}

/** How a world's creator runs its script (`script`, else the world's `labels.script`; a path in the souls checkout),
 *  or null if it has none: from the souls checkout, in the creator's home, with this tree's `souls-god`. */
export function creatorScript(world, { script = world.labels?.script } = {}, { home, pkg, checkout = souls } = {}) {
  if (!script) return null;
  return { args: [join(checkout, script), '--god', join(repo, 'src/creator/souls-god.mjs')], opts: { cwd: checkout, env: { SOULS_HOME: home, SOULS_REPLICA_PKG: pkg } } };
}

/** #6448: how a world's creator applies its batches (`batches`, else the world's; souls-named-batch/1 files, paths in
 *  this repository, as the uses of `uses/<world>.json`): this tree's `souls-god apply-batch`, each in turn. */
export function creatorBatches(world, { batches = world.batches ?? [] } = {}, { home, pkg } = {}) {
  return batches.map((file) => ({ file, args: [join(repo, 'src/creator/souls-god.mjs'), 'apply-batch', join(repo, file)], opts: { cwd: repo, env: { SOULS_HOME: home, SOULS_REPLICA_PKG: pkg } } }));
}

/** souls#6459: how a world's creator applies its naming pass (`pass`, a souls-named-batch/1 file in this repository,
 *  `passes/<world>.json`): this tree's `souls-god apply-batch`, after the world is checked, as a god's agent sends it. */
export function creatorPass(file, { home, pkg } = {}) {
  return { file, args: [join(repo, 'src/creator/souls-god.mjs'), 'apply-batch', resolve(repo, file)], opts: { cwd: repo, env: { SOULS_HOME: home, SOULS_REPLICA_PKG: pkg } } };
}

/** souls#6459: the titles a pass gives (its `about` and `place` ops' `title`, else a new place's `name`), each once: the
 *  test Soul's copy has the pass when every one names a row. */
export function passTitles(batch) {
  return [...new Set((batch.ops ?? []).map((o) => (o.op === 'about' || o.op === 'place') && (o.title ?? (o.op === 'place' ? o.name : undefined))).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim()))];
}

/** souls#6459: what `apply-batch` said of each op, one JSON line each (`{i, op, id, status, code?}`). */
export function passSaid(out) {
  return String(out).split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((o) => o && Number.isInteger(o.i) && o.status);
}

/** The world's facts file as the exporter writes it from today's template in `dir`, and its SHA-256. */
async function exported(name, world, dir) {
  mkdirSync(dir, { recursive: true });
  const facts = join(dir, 'facts.json');
  let template = world.template;
  if (world.town) { // a world made of two templates (`../names/big.mjs`)
    const read = (f) => JSON.parse(readFileSync(join(souls, f), 'utf8'));
    writeFileSync(template = join(dir, 'template.json'), JSON.stringify(bigTemplate(read(world.template), read(world.town))));
  }
  const done = await run(process.execPath, [join(v2, 'tools/import-eden/export/export.ts'), '--template', template, '--map', world.map, '--out', facts], null, { cwd: souls });
  if (done.code !== 0) throw new Error(`${name}: the export failed: ${done.out.slice(-1000)}`);
  // the facts name their template's file: one made here lies in this run's own folder, so the folder is left out of the hash
  const text = world.town ? readFileSync(facts, 'utf8').replaceAll(dir, '') : readFileSync(facts);
  return { facts, sha: createHash('sha256').update(text).digest('hex') };
}

/** One line on a set that was moved: how many ids, what today's template calls otherwise, what it no longer has. */
export const movedLine = (m) => `${m.ids} ids moved by import origin; ${m.renamed.length} renamed${m.renamed.length ? ` (${m.renamed.slice(0, 5).map(([a, b]) => `${a} -> ${b}`).join(', ')}${m.renamed.length > 5 ? ', ...' : ''})` : ''}; ${m.lost.length} gone${m.lost.length ? ` (${m.lost.map((id) => id.slice(33)).join(', ')})` : ''}${m.unasked.length ? `; left with no right answer, counted as missed: ${m.unasked.join(', ')}` : ''}`;

/** The set's world as today's template makes it (`../follow.mjs`). A world whose facts are the set's is given back as it is.
 *  A changed one is built once apart (its creator's script and batches, no cast, no pass), a Soul's copy of it read, and every id the
 *  set uses moved to today's row by its import origin. → `{world, queries, pass, moved: null | {rows, ids, renamed, lost, unasked}}`;
 *  `options` go to `served` (the names yardstick's own script). */
export async function todays(name, world, queries, dir, eng, options = {}) {
  const { sha } = await exported(name, world, join(dir, 'facts'));
  const pass = world.pass ? JSON.parse(readFileSync(join(repo, world.pass), 'utf8')) : null;
  if (sha === world.factsSha256) return { world, queries, pass: world.pass, moved: null };
  const byOrigin = queries.every((q) => !Array.isArray(q.accept) || q.accept.every((a) => a.origin));
  const kept = byOrigin ? {} : readOrigins()[options.origins ?? name];
  if (!kept) throw new Error(`${name}: today's template is not the set's, and origins.json has nothing for this world`);
  const at = join(dir, 'probe'), w = await served(name, world, at, eng, { ...options, cast: [], probe: true });
  await w.stop();
  const { rows } = await savedCopy(join(at, 'searcher', '.souls'), w.soul, eng.pkg);
  const ids = idsIn([queries.map((q) => ({ ...q, accept: Array.isArray(q.accept) ? q.accept.filter((a) => !a.origin) : [] })), world.cast ?? [], world.regions ?? [], pass]), move = moveOf(ids, kept, rows), f = followed(queries, move);
  const lost = new Set(move.lost), cast = moved(world.cast ?? [], move);
  const gone = idsIn(world.cast ?? []).filter((id) => lost.has(id));
  if (gone.length) throw new Error(`${name}: the cast needs rows today's template does not have: ${gone.join(', ')}`);
  for (const c of cast) for (const a of [c.at, c.on, c.thing]) { const n = a && move.renamed.get(a.id); if (n && a.name === n[0]) a.name = n[1]; }
  let file = world.pass;
  if (pass) {
    file = join(dir, 'pass.json');
    writeFileSync(file, JSON.stringify({ ...moved({ ...pass, ops: pass.ops.filter((o) => !lost.has(o.id)) }, move) }));
  }
  rmSync(at, { recursive: true, force: true });
  return { queries: f.queries.filter((q) => !f.unasked.includes(q.id)), pass: file, world: { ...world, factsSha256: sha, rows: Math.min(rows.size, w.rows.size), cast, regions: (world.regions ?? []).filter((id) => !lost.has(id)).map((id) => move.to.get(id)) },
    moved: { rows: rows.size, ids: ids.length, renamed: [...move.renamed.values()], lost: move.lost, unasked: f.unasked } };
}

/** Builds, checks, serves and pairs one world; → `{ask(req), rows: Map id → {id, name, kind, root}, stop()}`. With a
 *  creator's script (`options.script`, else the world's `labels.script`) or batches (`options.batches`, else the world's
 *  `batches`), the world is seeded with a creator, who runs the script and then applies the batches before the Soul is
 *  paired (`creatorScript`, `creatorBatches`). */
export async function served(name, world, dir, { bin, pkg }, options = {}) {
  const noKit = kitMissing(repo);
  if (noKit) throw new Error(`${name}: ${noKit}`);
  mkdirSync(dir, { recursive: true });
  const { facts, sha } = await exported(name, world, dir);
  if (sha !== world.factsSha256 && !options.probe) throw new Error(`${name}: not the world the set was written for (facts ${sha.slice(0, 12)}, the set's ${world.factsSha256.slice(0, 12)}): update the set in its own change`);
  const w = join(dir, 'world');
  const godHome = join(dir, 'creator', '.souls'), script = creatorScript(world, options, { home: godHome, pkg }), batches = creatorBatches(world, options, { home: godHome, pkg });
  const creator = script || batches.length || world.pass ? `${randomBytes(16).toString('hex')}-1` : null, godToken = creator && `creator-${creator}.${randomBytes(32).toString('hex')}`;
  const seeded = await run(join(bin, 'worldd'), ['seed', '--facts', facts, '--dir', w, '--souls', '0', '--at', '0,0', '--entries', join(souls, 'content/kinds'), ...(creator ? ['--creator', creator] : [])]);
  if (seeded.code !== 0) throw new Error(`${name}: worldd seed failed: ${seeded.out.slice(-1000)}`);
  const creatorLine = creator && `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}`;
  if (creator) appendFileSync(join(w, 'tokens'), `${creatorLine}\n`);
  await run(join(bin, 'worldd'), ['serve', '--dir', w], /listening /);
  const gw = await freePort(), dirPort = await freePort(), mailKey = join(dir, 'mailbox.key');
  // souls#7175: the owner's mailbox (the directory's, read by the gateway), so a test may write as the owner (`mail`)
  writeFileSync(mailKey, randomBytes(32).toString('hex'), { mode: 0o600 });
  await run(join(bin, 'gatewayd'), ['--listen', `127.0.0.1:${gw}`, '--world', join(w, 'gateway.sock'), '--tokens', join(w, 'tokens'),
    '--build', `1220${'ab'.repeat(32)}`, '--entries', join(w, 'entries'), '--mailbox', `127.0.0.1:${dirPort}`, '--mailbox-key', mailKey], /listening (\S+)\n/);
  if (creator) await withCreatorCleanup(godHome, creator, async () => {
    makeTestHome(godHome);
    writeFileSync(join(godHome, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${gw}/v2/ws` } } }));
    writeFileSync(join(godHome, 'credentials.json'), JSON.stringify({ souls: { [`c_${creator}`]: { local: { token: godToken } } } }), { mode: 0o600 });
    const labelled = script ? await run(process.execPath, script.args, null, script.opts) : { code: 0 };
    const applied = [];
    // The creator's daemon starts with its first command: its copy must be current before a batch names things on it.
    const god = batches[0] && [join(repo, 'src/creator/souls-god.mjs'), batches[0].opts];
    if (labelled.code === 0 && god) await creatorCopyReady(`${name}'s creator's copy`, () => godStatus(god[0], god[1]));
    if (labelled.code === 0) for (const b of batches) { const a = await run(process.execPath, b.args, null, b.opts); applied.push({ ...b, ...a }); if (a.code !== 0) break; }
    if (labelled.code !== 0) throw new Error(`${name}: the creator's script failed: ${labelled.out.slice(-1500)}`);
    const failed = applied.find((a) => a.code !== 0);
    if (failed) throw new Error(`${name}: the creator's batch ${failed.file} failed: ${failed.out.slice(-1500)}`);
  });
  const { m } = await run(join(bin, 'directoryd'), ['--listen', `127.0.0.1:${dirPort}`, '--public-url', 'http://127.0.0.1:1',
    '--store', join(dir, 'accounts.sqlite'), '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(w, 'tokens'), '--mailbox-key', mailKey], /listening on (\S+)\n/);
  const directory = `http://${m[1]}`;
  // #6574: the world's cast (`options.cast`, else the world's `cast`) is staged before the test Soul is paired, in a home
  // of its own; the test Soul's copy is checked to show every act before anything is asked.
  const where = { directory, world: 'local', gateway: `ws://127.0.0.1:${gw}/v2/ws`, page: 'http://127.0.0.1:1/' };
  const castList = options.cast ?? world.cast ?? [];
  const cast = castList.length ? { cast: castList, ...(await stageCast(castList, where, join(dir, 'cast'), pkg, (l) => console.log(`${name}: ${l}`))) } : null;
  // One test Soul through the real pairing path: the client asks, the test owner approves, the token comes back.
  const folder = join(dir, 'searcher'), home = join(folder, '.souls');
  mkdirSync(folder);
  makeTestHome(home);
  const asking = run(process.execPath, [join(repo, 'src/pair/pair.mjs'), '--directory', directory, '--world', 'local', '--gateway', `ws://127.0.0.1:${gw}/v2/ws`,
    '--device', 'search runner', '--label', 'searcher'], null, { cwd: folder, env: { SOULS_HOME: home } });
  const lines = () => asking.text().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } });
  const asked = await waitFor('the pairing code', () => lines().find((j) => j?.step === 'approve'), 30_000);
  const approved = await fetch(new URL('/v1/pair/approve', directory), { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: asked.code, confirm: true, test_person: 'searcher' }) });
  if (approved.status !== 200) throw new Error(`${name}: the test owner's approval answered ${approved.status}`);
  const paired = await asking;
  if (paired.code !== 0) throw new Error(`${name}: pairing failed: ${paired.out.slice(-1000)}`);
  // The directory writes the gateway's tokens file whole from its pairing store, at its start and after each pairing,
  // without the creator's seat: it is given back after this pairing, the directory's last, so every later creator
  // command signs in (souls#6455: `who` was refused `token.refused` and its copy never saw a Soul born after this).
  if (creator && !readFileSync(join(w, 'tokens'), 'utf8').split('\n').includes(creatorLine)) appendFileSync(join(w, 'tokens'), `${creatorLine}\n`);
  const soul = JSON.parse(paired.out.trim().split('\n').at(-1)).soul;
  // The Soul's background process, started by the thin command; asked on its socket once its copy has synced.
  const started = await run(process.execPath, [join(repo, 'src/cli/souls.mjs'), 'status', '--soul', soul], null, { cwd: folder, env: { SOULS_HOME: home, SOULS_REPLICA_PKG: pkg } });
  if (started.code !== 0) throw new Error(`${name}: the daemon did not start: ${started.out.slice(-1000)}`);
  const socket = join(home, 'souls', soul, 'runtime', 'daemon.sock');
  const ask = (req, ms = 30_000) => request(socket, req, ms);
  const rows = new Map();
  /** Every row the copy names, as the client's own `context` read gives them (the read the set's answers were taken by). */
  const readRows = async () => {
    rows.clear();
    for (let cursor = 0; cursor !== undefined;) {
      const c = await ask({ op: 'context', words: '', kinds: true, cursor });
      for (const t of c.targets) rows.set(t.ref, { id: t.ref, name: t.name, kind: t.kind, root: t.in === undefined });
      cursor = c.nextCursor;
    }
  };
  await waitFor(`${name}'s copy (${world.rows} rows)`, async () => {
    const s = await ask({ op: 'status' });
    if (!s.connected || s.syncing || !s.syncs?.length) return false;
    const c = await ask({ op: 'context', words: '', kinds: true });
    return options.probe ? c.total > 0 : c.total >= world.rows;
  }, 90_000);
  if (cast) cast.view = await castSeen(name, ask, castList).catch(async (e) => { await ask({ op: 'stop' }, 5000).catch(() => {}); await cast.stop(); throw e; });
  await readRows();
  // A world scored is stopped before the next is built, so no world's clock runs beside another's timings.
  const stop = async () => {
    await ask({ op: 'stop' }, 5000).catch(() => {});
    await cast?.stop().catch(() => {});
    await stopAll(procs.splice(0));
  };
  // #6190: the Soul is scored with no body; then it is named, so it joins the world, and its body's id is given.
  const born = async () => {
    await run(process.execPath, [join(repo, 'src/cli/souls.mjs'), 'profile', 'name', 'Searcher', '--soul', soul], null, { cwd: folder, env: { SOULS_HOME: home, SOULS_REPLICA_PKG: pkg } });
    return waitFor(`${name}'s Soul's body`, async () => (await ask({ op: 'status' })).body, 30_000);
  };
  // souls#6459: the naming pass, sent by the creator once the world is checked; the test Soul's copy then shows each of
  // its titles, and its rows are read again. → `{file, ops, titles, ms}`
  const pass = async (file) => {
    if (!creator) throw new Error(`${name}: a pass needs the world seeded with a creator`);
    const p = creatorPass(file, { home: godHome, pkg }), batch = JSON.parse(readFileSync(resolve(repo, file), 'utf8')), titles = passTitles(batch);
    // The creator's seat was given back after the pairing (above); its daemon, started again by its first command, is
    // connected before the pass names things on it.
    const t0 = performance.now();
    const { applied, landed } = await withCreatorCleanup(godHome, creator, async () => {
      await creatorCopyReady(`${name}'s creator's copy`, () => godStatus(p.args[0], p.opts));
      const applied = await run(process.execPath, p.args, null, p.opts);
      // The world's time once the pass has landed, as the creator's copy has it: the test Soul's copy has the pass when
      // its own clock is there too
      const landed = await run(process.execPath, [p.args[0], 'status'], null, p.opts).then((r) => JSON.parse(r.out.trim().split('\n').at(-1)).clock?.world ?? null).catch(() => null);
      return { applied, landed };
    });
    // What the world said of each op: applied, already, or the creator's own words kept (`changed-since`); a thing a
    // cast member is using is refused (`edit.in-use`, BUILDSAFE), and one it holds is not in the creator's export
    // (`unresolved`): both are reported; anything else fails the run.
    const held = new Set(castList.filter((c) => c.act === 'hold').map((c) => c.thing.id));
    const said = passSaid(applied.out).map((o) => ({ ...o, id: o.id ?? batch.ops[o.i]?.id }));
    const inUse = said.filter((o) => (o.status === 'refused' && o.code === 'edit.in-use') || (o.status === 'unresolved' && held.has(o.id)));
    const bad = said.filter((o) => !['applied', 'already', 'changed-since'].includes(o.status) && !inUse.includes(o));
    if (bad.length || !said.length) throw new Error(`${name}: the pass ${file} failed:\n  ${(bad.length ? bad.map((o) => JSON.stringify(o)) : [applied.out.slice(-1500)]).slice(0, 10).join('\n  ')}`);
    if (landed === null) throw new Error(`${name}: the creator's copy gave no world time after the pass`);
    await waitFor(`${name}'s pass in the test Soul's copy (the world's time ${landed})`, async () => {
      const st = await ask({ op: 'status' });
      return st.connected && !st.syncing && (st.clock?.world ?? -1) >= landed;
    }, 90_000);
    // The titles the world took (an op applied: not the creator's own words kept, not a thing in use): the copy's clock runs on
    // by itself, so the pass is there when its titles are, or, for those a row never shows (a part named apart), when no more come.
    const took = passTitles({ ops: batch.ops.filter((o, i) => said.some((x) => x.i === i && x.status === 'applied')) });
    const seen = () => { const names = new Set([...rows.values()].map((r) => r.name)); return took.filter((t) => names.has(t)).length; };
    const shown0 = performance.now();
    let shownMs = null;
    for (let n = -1, same = 0; same < 10;) {
      await pause(500);
      await readRows();
      const k = seen();
      if (k === n && k > 0) same++; else { same = 0; shownMs = round(performance.now() - shown0); }
      n = k;
      if (k === took.length || performance.now() - shown0 > 120_000) break;
    }
    return { file, ops: batch.ops.length, titles: titles.length, statuses: Object.fromEntries(said.reduce((m, o) => m.set(o.status, (m.get(o.status) ?? 0) + 1), new Map())), inUse: inUse.map((o) => o.id), titlesSeen: { n: seen(), of: took.length, ms: shownMs }, ms: round(performance.now() - t0) };
  };
  /** souls#7175: words to the test Soul from its owner, as the page's box sends them: the message's id. */
  const mail = async (text) => (await (await fetch(new URL('/v1/mailbox/put', directory), { method: 'POST', body: JSON.stringify({ soul: `soul-${soul.slice(2)}`, text }) })).json()).id;
  return { ask, rows, stop, born, cast, pass, mail, soul };
}

/** souls#6452 A3: the named rows whose printed path is given back, at most `n` a world: not a kind's record and not a
 *  nameless kind and number (`floor 844`), chosen by the first 32 bits of SHA-256 of `<world>\n<id>`, lowest first. */
export function pathSample(world, rows, n = PATH_SAMPLE) {
  const key = (id) => createHash('sha256').update(`${world}\n${id}`).digest().readUInt32BE(0);
  return [...rows.values()].filter((r) => r.name && !/^[a-z_]+ \d+$/.test(r.name) && !/(^|:)kind$/.test(String(r.kind ?? '').replace(/@.*$/, '')))
    .map((r) => [key(r.id), r]).sort((a, b) => a[0] - b[0]).slice(0, n).map(([, r]) => r);
}
export const PATH_SAMPLE = 200;
/** souls#6452 A3: a path given back is right when its row is first, or tied first with rows of its own name and path. */
export function pathFound(id, path, answer) {
  const found = answer.found ?? [], tied = answer.tied ?? 1;
  return found[0]?.id === id || (found[0]?.path === path && found.slice(0, tied).some((f) => f.id === id));
}
/** souls#6452 A3: each sampled row found by its id with its path (`--path`), then by that path. */
async function pathsBack(name, w) {
  const misses = [], sample = pathSample(name, w.rows);
  for (const r of sample) {
    const path = (await w.ask({ op: 'find', words: r.id, path: true, limit: 1 })).found?.[0]?.path;
    const a = path ? await w.ask({ op: 'find', words: path, limit: 50 }) : {};
    if (!path || !pathFound(r.id, path, a)) misses.push(`${r.id} "${path}": ${(a.found ?? []).slice(0, 3).map((f) => f.id).join(', ') || a.note}`);
  }
  return { n: sample.length - misses.length, of: sample.length, misses };
}

/** souls#6451: what an accepted id names in the copy: a row's name, or for a kind's own part (`<thing id>/<slot or
 *  point>`, no row) its thing's name and the slot or point, `<thing name>/<slot or point>`. */
export function nameOfAccepted(id, rows) {
  const part = /^(.+)\/([A-Za-z0-9_]+)$/.exec(id);
  if (part && !rows.has(id)) return rows.get(part[1]) ? `${rows.get(part[1]).name}/${part[2]}` : undefined;
  return rows.get(id)?.name;
}
/** The accepted ids that do not name the row the set says, in this world's copy. */
export function mismatched(queries, rows) {
  const bad = [];
  for (const q of queries) for (const a of q.accept) if (a.id && nameOfAccepted(a.id, rows) !== a.name) bad.push(`${q.id}: ${a.id} is ${nameOfAccepted(a.id, rows) ?? 'not in the copy'}, the set says ${a.name}`);
  return bad;
}
/** souls#6451 A4: the parts answered first whose thing's `inspect` does not list them by the same id and name. */
async function partsInspected(results, ask) {
  const bad = [];
  for (const f of results.map((r) => r.found[0]).filter((f) => f?.of)) {
    const listed = (await ask({ op: 'inspect', this: f.of })).parts ?? [];
    if (!listed.some((p) => p.id === f.id && p.name === f.name)) bad.push(`${f.id} "${f.name}": inspect ${f.of} lists ${listed.map((p) => p.name).join(', ') || 'no parts'}`);
  }
  return bad;
}

// ---- The cast (#6574) ----------------------------------------------------------------------------------------------

/** A cast member's line, as the runner names it when it fails: `Ada (sit on bench)`. */
export const castLine = (c) => `${c.name} (${{
  sit: () => `sit on ${c.on?.name}`, hold: () => `hold ${c.thing?.name}`, stand: () => `stand alone at ${c.at?.name}`,
  offer: () => `${c.activity} with ${c.with?.join(', ')}${c.full ? ', full' : ''}`, accept: () => `accept ${c.from}'s offer`,
  join: () => 'join what find offers, after the scored asks',
}[c.act]?.() ?? c.act})`;
/** The plain kind: no namespace, no revision (`eden:dance_together_activity@2` → `dance_together_activity`). */
const plainKind = (k) => String(k ?? '').replace(/@.*$/, '').replace(/^.*:/, '');
/** An activity in the copy matching a cast line: its word (`conversation`, `dance-together`, `hold-hands`) and exactly
 *  these members (find's `activity` and `members`); `activities` is `find what is on`'s answer. */
const activityOf = (activities, word, names) => activities.find((a) => (a.activity === word) && a.members?.length === names.length && names.every((n) => a.members.includes(n)));

/** The cast members not yet seen doing their act in the test Soul's copy, by line (README, "The cast"). `view`:
 *  `bodies` (name → find's row for that Soul's body) and `activities` (`find what is on`'s rows). */
export function unseen(cast, view) {
  const missing = [];
  for (const c of cast) {
    const b = view.bodies.get(c.name), doing = b?.doing ?? '';
    const ok = !b ? false
      : c.act === 'sit' ? doing.split('; ').includes(`sitting on ${nameSaid(c.on.name)}`)
      : c.act === 'hold' ? doing.split('; ').some((d) => d.startsWith('holding ') && d.slice(8).split(', ').includes(nameSaid(c.thing.name)))
      : c.act === 'stand' ? !doing
      : c.act === 'join' ? !doing
      : c.act === 'offer' || c.act === 'accept' ? ((o) => Boolean(o && ((a) => a && (o.full ? !a.free : true))(activityOf(view.activities, o.activity, [o.name, ...o.with]))))(c.act === 'offer' ? c : cast.find((x) => x.name === c.from))
      : false;
    // a member walked to a place (`at`) is seen in it, by the name the copy gives it (`in`, else the place's own)
    const there = !c.at || !b || String(b.in ?? '').split(', ').includes(c.in ?? c.at.name);
    if (!ok || !there) missing.push(`${castLine(c)}: ${b ? `in ${b.in ?? 'nothing named'}, ${doing || 'doing nothing'}` : 'no body'}`);
  }
  return missing;
}

/** The query's accepted answers with ids: `{soul: <name>}` is that Soul's body, `{activity: <kind>, with: [names]}` the
 *  activity of that kind with exactly those members, both as the copy has them this run (a body's id differs each run).
 *  One the copy does not hold keeps `id: null`, and the run fails on it. */
export function resolved(accept, view) {
  return accept.map((a) => {
    if (a.soul) return { ...a, id: view.bodies.get(a.soul)?.id ?? null, name: a.soul };
    if (a.activity) {
      const hit = view.activities.find((x) => plainKind(x.kind) === plainKind(a.activity) && x.members?.length === a.with.length && a.with.every((n) => x.members.includes(n)));
      return { ...a, id: hit?.id ?? null, name: `${plainKind(a.activity)} with ${a.with.join(', ')}` };
    }
    return a;
  });
}

/** What the test Soul's copy says of the cast, by the client's own `find`: each member's body by its name, and every
 *  activity (`what is on`). */
async function castView(ask, cast) {
  const bodies = new Map();
  for (const c of cast) {
    const a = await ask({ op: 'find', words: c.name });
    const b = (a.found ?? []).find((f) => f.kind === 'souls:body' && f.name === c.name);
    if (b) bodies.set(c.name, b);
  }
  return { bodies, activities: ((await ask({ op: 'find', words: 'what is on', limit: 50 })).found ?? []).filter((f) => f.members) };
}

/** Stages a world's cast (`cast` in its entry) before the test Soul is paired: each Soul paired into one home of the
 *  director kit (`../director/home.mjs`), born, walked to its place, then its one scripted act: `sit`, `hold`, `stand`
 *  (the walk alone), an activity offered to the Souls `with` names (`converse` for a conversation, else `together
 *  offer <activity>`), which each of them accepts; `join` waits for the run (README, "The cast"). Fake minds: every act
 *  is a command here. → {stop(), members: name → id, h} */
export async function stageCast(cast, where, dir, pkg, log = () => {}) {
  const h = makeHome(dir, pkg), members = {};
  const stop = async () => { for (const id of Object.values(members)) await command(h, ['quit', '--soul', id]).catch(() => {}); };
  try {
    for (const c of cast) members[c.name] = await pairInto(h, where, { label: c.name.toLowerCase(), name: c.name, owner: 'castowner' });
    const run = async (c, words, ms = 180_000) => {
      const r = await command(h, [...words, '--soul', members[c.name]], { timeoutMs: ms });
      const said = r.lines.at(-1);
      if (r.code !== 0 || said?.ok === false || ['refused', 'failed'].includes(said?.phase)) throw new Error(`the cast's ${castLine(c)}: \`${words.join(' ')}\` answered ${r.out.slice(-400) || r.err.slice(-400)}`);
      return said;
    };
    await Promise.all(cast.map((c) => run(c, ['act', 'life:join', '--wait'])));
    // Each walks to its place first; then the acts, the openers' offers among them; then each asked Soul accepts.
    await Promise.all(cast.filter((c) => c.at).map((c) => run(c, ['act', `walk:${c.at.id}`, '--wait'])));
    const asked = cast.filter((c) => c.act === 'offer');
    await Promise.all(cast.map((c) => c.act === 'sit' ? run(c, ['act', `sit:${c.on.id}`, '--wait'])
      : c.act === 'hold' ? run(c, ['act', 'pick_up', c.thing.id, '--wait'])
      : c.act === 'offer' && c.activity === 'conversation' ? run(c, ['converse', 'start', c.with[0], `Hello, ${c.with[0]}.`])
      : c.act === 'offer' ? run(c, ['together', 'offer', c.activity, ...c.with]) : null));
    const accept = async (c, opener) => {
      let last = '';
      for (const until = Date.now() + 120_000; ;) {
        if (opener.activity === 'conversation') {
          const ev = ((await run(c, ['wait', '5'])).events ?? []).find((e) => e.kind === 'conversation' && e.what === 'invited' && e.from === opener.name);
          if (ev) return run(c, ['converse', 'accept', ev.conversation]);
        } else {
          const r = await command(h, ['together', 'accept', opener.activity, '--soul', members[c.name]]);
          if (r.code === 0 && r.lines.at(-1)?.ok !== false) return r;
          last = r.out.slice(-300) || r.err.slice(-300);
          await new Promise((ok) => setTimeout(ok, 1000));
        }
        if (Date.now() > until) throw new Error(`the cast's ${c.name} was never offered ${opener.activity} by ${opener.name}${last ? `: ${last}` : ''}`);
      }
    };
    await Promise.all(asked.flatMap((o) => o.with.map((n) => accept(cast.find((c) => c.name === n), o))));
    log(`${cast.length} Souls staged: ${cast.map(castLine).join('; ')}`);
    return { stop, members, h };
  } catch (e) { await stop(); throw e; }
}

/** Waits until every cast member is seen in the test Soul's copy; a member never seen fails the run by name: a
 *  half-staged world is never scored. → the copy's view of the cast (`castView`). */
async function castSeen(name, ask, cast, ms = 180_000) {
  let view = null, missing = [];
  for (const until = Date.now() + ms; ;) {
    view = await castView(ask, cast);
    missing = unseen(cast, view);
    if (!missing.length) return view;
    if (Date.now() > until) throw new Error(`${name}: the cast was not staged, so the world is not scored; not seen in the test Soul's copy: ${missing.join('; ')}`);
    await pause(1000);
  }
}

/** A3: each `join` member runs the join command `find "something to join"` prints in the test Soul's copy; it is
 *  right when the copy then shows that Soul among the activity's members. → lines for the run's output */
async function castJoins(name, w) {
  const out = [];
  for (const c of (w.cast?.cast ?? []).filter((x) => x.act === 'join')) {
    const offered = (await w.ask({ op: 'find', words: 'something to join' })).found?.[0];
    if (!offered?.join) throw new Error(`${name}: find "something to join" printed no join command`);
    await command(w.cast.h, [...offered.join.split(' '), '--wait', '--soul', w.cast.members[c.name]], { timeoutMs: 180_000 });
    const joined = await waitFor(`${c.name} among the members of ${offered.id}`, async () => {
      const a = ((await w.ask({ op: 'find', words: 'what is on', limit: 50 })).found ?? []).find((f) => f.id === offered.id);
      return a?.members?.includes(c.name) && a;
    }, 120_000).catch(() => null);
    if (!joined) throw new Error(`${name}: ${c.name} ran \`${offered.join}\` (find "something to join") and is not among its members`);
    out.push(`${name}: find "something to join" printed \`${offered.join}\`; ${c.name} ran it and is a member (${joined.members.join(', ')})`);
  }
  return out;
}

// ---- The run -------------------------------------------------------------------------------------------------------

/** souls#6459 `--serve <world>`: the world as the set builds it (its labels and batches; no cast, no pass) with its
 *  creator's home and one paired Soul, up until stopped: what a naming pass is written on. */
async function serve(name) {
  needSouls();
  if (!SET.worlds[name]) throw new Error(`no world ${name} in the set: ${Object.keys(SET.worlds).join(', ')}`);
  const eng = await engine(), dir = mkdtempSync(join(tmpdir(), 'souls-serve-'));
  const w = await served(name, SET.worlds[name], join(dir, name), eng, { cast: [] });
  const creatorHome = join(dir, name, 'creator', '.souls'), soulHome = join(dir, name, 'searcher', '.souls');
  console.log(JSON.stringify({ world: name, rows: w.rows.size, creatorHome, soulHome, replicaPkg: eng.pkg }));
  console.log(`up: SOULS_HOME=${creatorHome} SOULS_REPLICA_PKG=${eng.pkg} node src/creator/souls-god.mjs names todo`);
  console.log('Ctrl-C stops it and removes the folder');
  atEnd(async () => { await w.stop(); rmSync(dir, { recursive: true, force: true }); });
  await new Promise(() => {});
}

/** `--origins`: `origins.json` written again for the worlds as they are pinned (SOULS_CHECKOUT at a commit whose templates have the
 *  sets' facts): the origin and name of every id the search, resolve and names sets use. Run after a set is pinned to new ids. */
async function keepOrigins(only) {
  const eng = await engine(), names = await import('../names/run.mjs'), phrases = JSON.parse(readFileSync(join(repo, 'tools/client-eval/resolve/phrases.json'), 'utf8'));
  const out = existsSync(ORIGINS) ? readOrigins() : {}, dir = mkdtempSync(join(tmpdir(), 'souls-origins-'));
  const jobs = [...Object.entries(SET.worlds).map(([n, w]) => ({ key: n, name: n, world: w, options: {}, uses: [SET.queries.filter((q) => q.world === n), w.cast ?? [], w.regions ?? [], w.pass ? JSON.parse(readFileSync(join(repo, w.pass), 'utf8')) : null, n === 'eden' ? phrases : null] })),
    ...Object.entries(names.SET.worlds).filter(([, w]) => !w.questions && w.factsSha256).map(([n, w]) => ({ key: `names:${n}`, name: n, world: w, steps: true, uses: [names.SET.queries.filter((q) => q.world === n)] }))]
    .filter((j) => !only || only.includes(j.key));
  try {
    for (const j of jobs) {
      const at = join(dir, j.key.replace(':', '-'));
      mkdirSync(at, { recursive: true });
      try {
        const w = await served(j.name, j.world, at, eng, { ...(j.steps ? { script: names.creatorSteps(j.world, at) } : {}), cast: [] });
        await w.stop();
        const { rows } = await savedCopy(join(at, 'searcher', '.souls'), w.soul, eng.pkg), ids = idsIn(j.uses);
        out[j.key] = originsOf(ids, rows);
        console.log(`${j.key}: ${Object.keys(out[j.key]).length} of ${ids.length} ids${ids.filter((id) => !out[j.key][id.slice(33)]).map((id) => ` ${id.slice(33)}`).join('')}`);
      } catch (e) { console.log(`${j.key}: kept as it was: ${String(e.message).slice(0, 300)}`); await stopStarted(); } // pinned at another commit
    }
  } finally { await stopStarted(); rmSync(dir, { recursive: true, force: true }); }
  const lines = Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: {\n${Object.entries(v).map(([n, x]) => `  "${n}": ${JSON.stringify(x)}`).join(',\n')}\n }`);
  writeFileSync(ORIGINS, `{"schema": "souls-set-origins/1", "worlds": {\n${lines.join(',\n')}\n}}\n`);
}

async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  if (argv.includes('--origins')) { needSouls(); return keepOrigins(opt('--world')?.split(',')); }
  if (opt('--serve')) return serve(opt('--serve'));
  const noPass = argv.includes('--no-pass'), passes = {};
  const names = (opt('--world') ?? Object.keys(SET.worlds).join(',')).split(',').filter(Boolean);
  for (const n of names) if (!SET.worlds[n]) throw new Error(`no world ${n} in the set: ${Object.keys(SET.worlds).join(', ')}`);
  // Times are read against how busy the machine was: its load average (1 min) at the start and the end, and its cores.
  needSouls();
  const load = { start: round(loadavg()[0]), end: null, cores: cpus().length };
  const t0 = performance.now(), eng = await engine();
  for (const [k, f] of [['bin', 'worldd'], ['pkg', 'replica.js']]) if (!existsSync(join(eng[k], f))) throw new Error(`${join(eng[k], f)}: not built`);
  // Under the OS temp folder, as the client's own tests put their worlds: a world's sockets need a short path.
  const dir = mkdtempSync(join(tmpdir(), 'souls-search-'));
  const results = [], worlds = {};
  let cold = null;
  try {
    for (const name of names) {
      const t = performance.now(), today = await todays(name, SET.worlds[name], SET.queries.filter((q) => q.world === name).map((q) => ({ ...q })), join(dir, name), eng), { world, queries } = today;
      if (today.moved) console.log(`${name}: the template changed since the set was pinned: ${movedLine(today.moved)}`);
      const w = await served(name, world, join(dir, name), eng);
      try {
        // #6574: an answer that names a Soul or an activity is resolved on this run's copy; one it does not hold fails the run.
        for (const q of queries) {
          if (!q.accept.some((a) => a.soul || a.activity)) continue;
          q.accept = resolved(q.accept, w.cast?.view ?? { bodies: new Map(), activities: [] });
          const lost = q.accept.filter((a) => a.id === null);
          if (lost.length) throw new Error(`${q.id}: no ${lost.map((a) => a.name).join(', ')} in the test Soul's copy`);
        }
        const bad = mismatched(queries.map((q) => ({ ...q, accept: q.accept.filter((a) => !a.soul && !a.activity) })), w.rows);
        if (bad.length) throw new Error(`${name}: not the world the set was written for:\n  ${bad.slice(0, 10).join('\n  ')}`);
        // souls#6459: the world checked, its naming pass is applied (a pass may give a row a title: answers are scored by id)
        if (world.pass && !noPass) { passes[name] = await w.pass(today.pass); console.log(`${name}: pass ${world.pass} applied, ${passes[name].ops} ops, ${passes[name].titles} titles, ${passes[name].titlesSeen.n} of the ${passes[name].titlesSeen.of} it took named in the copy's rows (${JSON.stringify(passes[name].statuses)}${passes[name].inUse.length ? `; refused as in use: ${passes[name].inUse.join(', ')}` : ''}), in the test Soul's copy after ${passes[name].ms} ms`); }
        const ready = performance.now() - t;
        for (const q of queries) {
          const req = { op: 'find', words: q.q.split(/\s+/).join(' ') }; // `souls.mjs find <words>`'s request
          const a0 = performance.now(), answer = await w.ask(req), first = performance.now() - a0;
          if (!answer.ok) throw new Error(`${q.id}: find answered ${JSON.stringify(answer).slice(0, 300)}`);
          cold ??= { query: q.id, ms: round(first) };
          const times = [];
          for (let k = 0; k < 5; k++) { const a = performance.now(); await w.ask(req); times.push(performance.now() - a); }
          const found = answer.found.map((f) => ({ ...f, scale: scaleOf(w.rows.get(f.id) ?? f, world) }));
          const ids = found.map((f) => f.id);
          results.push({ q, found, ms: median(times), cost: costOf(answer), within: withinOf(q, ids), waiting: waits(q, world), outcome: judge(q, ids, world, (id) => w.rows.get(id)) });
        }
        // souls#6451 A4: each part answered first is listed by its thing's inspect with the same id and name
        const mine = results.filter((r) => r.q.world === name), unlisted = await partsInspected(mine, w.ask);
        if (unlisted.length) throw new Error(`${name}: inspect does not list the part find gave:\n  ${unlisted.slice(0, 10).join('\n  ')}`);
        console.log(`${name}: inspect lists each of the ${mine.filter((r) => r.found[0]?.of).length} parts find gave first by its name`);
        const back = await pathsBack(name, w);
        console.log(`${name}: a printed path given back found its row ${back.n} of ${back.of}${back.misses.length ? `:\n  ${back.misses.slice(0, 10).join('\n  ')}` : ''}`);
        for (const line of await castJoins(name, w)) console.log(line);
        worlds[name] = { rows: w.rows.size, ...(passes[name] ? { pass: passes[name] } : {}), ...(w.cast ? { cast: w.cast.cast.length } : {}), factsSha256: world.factsSha256, ...(today.moved ? { moved: today.moved } : {}), readyS: round(ready / 1000), pathsBack: { n: back.n, of: back.of } };
        // #6190: born, the Soul asks every query again and "somewhere to sit" (not scored): no answer may hold its body.
        const body = await w.born();
        for (const words of ['somewhere to sit', ...queries.map((q) => q.q)]) {
          const a = await w.ask({ op: 'find', words });
          if ([...(a.found ?? []), ...(a.near ?? [])].some((f) => f.id === body)) throw new Error(`"${words}": find answered the asking Soul's own body (${body})`);
        }
        console.log(`${name}: the Soul's body ${body} was in none of ${queries.length + 1} answers`);
      } finally { await w.stop(); }
    }
  } finally {
    await stopAll(procs.splice(0));
    if (!argv.includes('--keep')) rmSync(dir, { recursive: true, force: true }); // this run's own new folder
    if (argv.includes('--keep')) console.log(`kept: ${dir}`);
  }
  const rep = report(results);
  load.end = round(loadavg()[0]);
  console.log(`search test set ${SET.schema}, frozen ${SET.frozen}: ${results.length} queries over ${names.join(', ')}${noPass ? ' (no pass)' : ''} in ${round((performance.now() - t0) / 1000)} s; cold first find ${cold?.ms} ms; load ${load.start} to ${load.end} on ${load.cores} cores`);
  console.log(printed(rep));
  const failing = results.filter((r) => !r.outcome.top1 && !r.waiting && (r.q.set === 'tune' || argv.includes('--show-held')));
  if (failing.length) console.log(`\nNot right at 1 (${failing.length}${argv.includes('--show-held') ? '' : ', tuning set only'}):\n` + failing.map(failure).join('\n'));
  const out = opt('--write');
  if (out) {
    const git = (...a) => new Promise((ok) => { const p = spawn('git', ['-C', repo, ...a]); let s = ''; p.stdout.on('data', (d) => { s += d; }); p.on('exit', () => ok(s.trim())); });
    // The client scored, by its tree (the same on any branch or merge that carries that client) and the commit run.
    const client = { tree: await git('rev-parse', 'HEAD:src'), commit: await git('rev-parse', 'HEAD'), clean: (await git('status', '--porcelain', '--', 'src')) === '' };
    // The held-out third's per-query answers are not kept: it is read by its measures alone.
    const perQuery = results.filter((r) => r.q.set === 'tune').map((r) => ({ id: r.q.id, top1: r.outcome.top1, top3: r.outcome.top3, first: r.found[0]?.id ?? null, ms: round(r.ms), tokens: r.cost.tokens }));
    writeFileSync(resolve(out), JSON.stringify({ schema: 'souls-search-results/1', testset: SET.schema, frozen: SET.frozen, client, pass: !noPass, at: new Date().toISOString().slice(0, 10),
      time: 'round trip of the find request to the Soul\'s daemon, median of five after the scored ask', load, cold, worlds, score: rep, tune: perQuery }, null, 1) + '\n');
    console.log(`\nwrote ${out}`);
  }
}

if (isMain(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.stack ?? e)); process.exit(1); });
