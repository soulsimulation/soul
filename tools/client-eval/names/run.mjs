#!/usr/bin/env node
// What a Soul cannot find (souls#6445): forty everyday requests per world (`queries.json`), asked as typed of one
// paired Soul's background process on a local world that carries its creator's words, scored right or wrong at the
// first row; and how thin the world's names are, read from the same Soul's copy.
//
//   node tools/client-eval/names/run.mjs [--world eden|mars[,...]] [--write <results.json>] [--keep] [--misses]
//   node tools/client-eval/names/run.mjs --serve <world>
//
// A world is started the way the search runner starts it (`../search/run.mjs` `served()`), with a creator seat whose
// script runs the world's steps in order: a batch through `souls-god.mjs apply-batch <file>`, or a script (Mars's labels).
// Each query is `{op: 'find', words}` on the Soul's daemon socket, as `souls.mjs find <words>` sends it: no model, the
// words as typed. Right means find's first row is one of the query's accepted rows (`accept: "none"`: find gave none).
// Time is the round trip of that request, the median of five asks after the scored one.
//
// The counts come from the Soul's copy as its daemon saved it on a clean stop (`copy.records`, `copy.json`: its bytes on
// disk), read back through the client's own `rowsOf`, the rows `find` reads, with their own `scale`. A row's name "is a
// title" when it is not its kind and counter.
//
// `--serve <world>` starts that world with its batches applied, prints the creator's home and the Soul's home, and
// stays up until stopped (Ctrl-C). Needs SOULS_CHECKOUT (a souls checkout: exporter, templates, kinds, patches); the
// engine's programs from V2_BIN and V2_REPLICA_PKG, else that checkout's shared build (`engine-build.mjs --env`).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { savedCopy } from '../saved.mjs';
import { costOf } from '../follow.mjs';
import { costs, movedLine, served, todays } from '../search/run.mjs';
import { atEnd } from '../ends.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const souls = process.env.SOULS_CHECKOUT ? resolve(process.env.SOULS_CHECKOUT) : null;
export const SET = JSON.parse(readFileSync(join(here, 'queries.json'), 'utf8'));
export const GROUPS = ['name', 'use', 'place', 'incidental'];
export const SCALES = ['region', 'building', 'place', 'thing', 'part'];

/** A world's questions: its own, or those of the world it names (`questions`: the same words asked in a larger world). */
export const questionsOf = (name) => SET.queries.filter((q) => q.world === (SET.worlds[name].questions ?? name));

// ---- Scoring and counting (pure) ------------------------------------------------------------------------------------

/** One query's outcome from find's rows in order (`{id, kind}`): right at the first row, and where the first accepted
 *  row came. A row is accepted by its id (`accept`, at most five) or, where any of a kind will do and the world has
 *  more than five ("somewhere to wash my hands": any sink or washbasin), by its kind (`acceptKinds`). */
export function judge(q, found) {
  if (q.accept === 'none') return { right: found.length === 0, rank: found.length === 0 ? 0 : null };
  const ok = new Set(q.accept.map((a) => a.id)), kinds = new Set(q.acceptKinds ?? []);
  const at = found.findIndex((f) => ok.has(f.id) || kinds.has(String(f.kind).replace(/@.*$/, '')));
  return { right: at === 0, rank: at < 0 ? null : at + 1 };
}

/** What a row's name is: `counter`, its kind and counter ("bench 7", the name the copy gives a row the world named
 *  not at all); `slug`, a template's name for it and nothing more ("kitchen-fridge", "lamp-street-34"); else `title`,
 *  words a person would say ("Campus Water Tank"). */
export function nameOf(r) {
  if (r.name === `${String(r.kind).replace(/@.*$/, '').replace(/^.*:/, '')} ${String(r.id).split('-').at(-1)}`) return 'counter';
  return /^[a-z0-9_]+(-[a-z0-9_]+)*$/.test(String(r.name)) ? 'slug' : 'title';
}

/** The counts over a copy's rows (`rowsOf`'s: `{id, name, kind, scale, up, aliases, what, uses}`): rows by scale and
 *  what their names are (`nameOf`); buildings and rooms with no name; things that share a name inside one place (things and parts under
 *  the same nearest named row whose names differ by a counter at most: "Ceramic Mug", "Ceramic Mug 2"; "shelf-1", "shelf-2";
 *  "bench 7", "bench 8"); and the bytes of the words the world wrote on them (titles, other names, descriptions, uses). */
export function counts(rows) {
  const byScale = Object.fromEntries(SCALES.map((s) => [s, { rows: 0, title: 0, slug: 0, counter: 0 }]));
  const bytes = { titles: 0, aliases: 0, descriptions: 0, uses: 0, total: 0 }, size = (x) => Buffer.byteLength(String(x));
  let unnamedBuildings = 0, unnamedRooms = 0, worded = 0;
  const siblings = new Map();
  for (const r of rows) {
    const s = byScale[r.scale];
    if (!s) continue;
    const named = nameOf(r), titled = named === 'title';
    s.rows++;
    s[named]++;
    if (titled) bytes.titles += size(r.name);
    bytes.aliases += (r.aliases ?? []).reduce((n, a) => n + size(a) + 1, 0);
    if (r.what) bytes.descriptions += size(r.what);
    bytes.uses += (r.uses ?? []).reduce((n, u) => n + size(u) + 1, 0);
    if (titled || r.aliases?.length || r.what || r.uses?.length) worded++;
    if (r.scale === 'building' && !titled) unnamedBuildings++;
    if (/:room$/.test(r.kind) && !titled) unnamedRooms++;
    if (r.scale !== 'thing' && r.scale !== 'part') continue;
    const key = `${r.up?.[0]?.id ?? ''}\u0000${String(r.name).toLowerCase().replace(/[\s-]+\d+$/, '')}`;
    siblings.set(key, (siblings.get(key) ?? 0) + 1);
  }
  bytes.total = bytes.titles + bytes.aliases + bytes.descriptions + bytes.uses;
  const shared = { groups: 0, rows: 0 };
  for (const n of siblings.values()) if (n > 1) { shared.groups++; shared.rows += n; }
  return { byScale, worded, unnamedBuildings, unnamedRooms, shared, bytes };
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : null; };
const round = (x) => (x === null ? null : Math.round(x * 100) / 100);

/** Hits of the forty, per group, and the times. */
export function score(results) {
  const by = Object.fromEntries(GROUPS.map((g) => { const of = results.filter((r) => r.q.group === g); return [g, { hits: of.filter((r) => r.outcome.right).length, of: of.length }]; }));
  const ms = results.map((r) => r.ms);
  return { hits: results.filter((r) => r.outcome.right).length, of: results.length, group: by, ms: { median: round(median(ms)), p95: round(pct(ms, 95)) }, ...costs(results) };
}

// ---- The world ------------------------------------------------------------------------------------------------------

const needSouls = () => { if (!souls) throw new Error('SOULS_CHECKOUT=<a soulsimulation/soulsimulation checkout> names the world side (exporter, templates, kinds, patches, engine build)'); };

/** The engine's programs and replica's package: V2_BIN / V2_REPLICA_PKG, else the souls checkout's shared build. */
async function engine() {
  if (process.env.V2_BIN && process.env.V2_REPLICA_PKG) return { bin: process.env.V2_BIN, pkg: process.env.V2_REPLICA_PKG };
  const p = spawn(process.execPath, [join(souls, 'v2/tools/dev/engine-build.mjs'), '--env'], { cwd: souls, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const code = await new Promise((ok) => p.on('exit', ok));
  const env = Object.fromEntries(out.split('\n').map((l) => /^(V2_BIN|V2_REPLICA_PKG)=(.+)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
  if (code !== 0 || !env.V2_BIN) throw new Error('the engine build failed');
  return { bin: env.V2_BIN, pkg: env.V2_REPLICA_PKG };
}

/** The template's own words about its places and things (`about` of a step: the template) as the creator's batch its exporter
 *  writes: an import keeps names alone. → the batch's path */
function wordsBatch(template, dir, checkout) {
  const out = join(dir, 'about.json');
  const r = spawnSync(process.execPath, [join(checkout, 'v2/tools/import-eden/export/about.ts'), '--template', template, '--world', 'local', '--out', out], { cwd: checkout, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`the template's words were not written: ${String(r.stderr).slice(-600)}`);
  return out;
}

/** The creator's script for `world`, written into `dir`: its `steps` in order, a batch through `souls-god apply-batch`,
 *  a script with the `souls-god` `served()` passes it (Mars's labels first: they find rows by their template names,
 *  which the about batch's titles replace; the batch keeps a field the labels gave other words). → its path as `served()` takes it (from the souls checkout). */
export function creatorSteps(world, dir, checkout = souls) {
  const steps = (world.steps ?? []).map((s) => (s.about ? { batch: wordsBatch(s.about, dir, checkout) } : s.batch ? { batch: join(checkout, s.batch) } : { script: join(checkout, s.script) }));
  const path = join(dir, 'creator-steps.mjs');
  writeFileSync(path, `// The world's batches and scripts, applied by its creator (tools/client-eval/names/run.mjs).
import { spawnSync } from 'node:child_process';
const god = process.argv[process.argv.indexOf('--god') + 1];
// The creator's daemon first syncs its copy: status until it is connected and not syncing.
for (const until = Date.now() + 180_000; ;) {
  const r = spawnSync(process.execPath, [god, 'status'], { encoding: 'utf8', env: process.env });
  let s = null; try { s = JSON.parse(String(r.stdout).trim().split('\\n').at(-1)); } catch {}
  if (s?.connected && !s.syncing && s.syncs?.length !== 0) break;
  if (Date.now() > until) { console.log('the creator\\'s copy did not sync:', String(r.stdout).slice(-1000)); process.exit(1); }
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
}
for (const s of ${JSON.stringify(steps)}) {
  const args = s.batch ? [god, 'apply-batch', s.batch] : [s.script, '--god', god];
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', env: process.env, maxBuffer: 1 << 28 });
  const lines = String(r.stdout).trim().split('\\n');
  console.log(\`\${s.batch ?? s.script}: exit \${r.status}; \${lines.at(-1)}\`);
  if (r.status !== 0) { console.log(String(r.stdout).slice(-3000), String(r.stderr).slice(-3000)); process.exit(1); }
}
`);
  return relative(checkout, path);
}

/** Starts `name` with its batches applied: `served()`'s world, plus the creator's and the Soul's homes. */
export async function start(name, dir, eng, world = SET.worlds[name]) {
  if (!world) throw new Error(`no world ${name}: ${Object.keys(SET.worlds).join(', ')}`);
  mkdirSync(dir, { recursive: true });
  const w = await served(name, world, dir, eng, { script: creatorSteps(world, dir) });
  const soulsDir = join(dir, 'searcher', '.souls', 'souls');
  return { ...w, creatorHome: join(dir, 'creator', '.souls'), soulHome: join(dir, 'searcher', '.souls'), soul: readdirSync(soulsDir)[0] };
}

// ---- The run --------------------------------------------------------------------------------------------------------

async function measure(name, dir, eng) {
  const t = performance.now();
  if (!SET.worlds[name]) throw new Error(`no world ${name}: ${Object.keys(SET.worlds).join(', ')}`);
  mkdirSync(dir, { recursive: true });
  const { world, queries, moved } = await todays(name, SET.worlds[name], questionsOf(name), dir, eng, { script: creatorSteps(SET.worlds[name], dir), origins: `names:${SET.worlds[name].questions ?? name}` });
  if (moved) console.log(`${name}: the template changed since the set was pinned: ${movedLine(moved)}`);
  const w = await start(name, dir, eng, world);
  try {
    const bad = queries.flatMap((q) => (q.accept === 'none' ? [] : q.accept.filter((a) => w.rows.get(a.id)?.name !== a.name).map((a) => `${q.id}: ${a.id} is ${w.rows.get(a.id)?.name ?? 'not in the copy'}, the set says ${a.name}`)));
    if (bad.length) throw new Error(`${name}: not the world the set was written for:\n  ${bad.slice(0, 10).join('\n  ')}`);
    const ready = performance.now() - t, results = [];
    for (const q of queries) {
      const req = { op: 'find', words: q.q.split(/\s+/).join(' ') };
      const answer = await w.ask(req);
      if (!answer.ok) throw new Error(`${q.id}: find answered ${JSON.stringify(answer).slice(0, 300)}`);
      const times = [];
      for (let k = 0; k < 5; k++) { const a = performance.now(); await w.ask(req); times.push(performance.now() - a); }
      const found = answer.found ?? [];
      results.push({ q, found: found.slice(0, 5).map((f) => ({ id: f.id, name: f.name, kind: f.kind })), ms: median(times), cost: costOf(answer), outcome: judge(q, found) });
      results.at(-1).within = results.at(-1).outcome.rank !== null;
    }
    await w.ask({ op: 'stop' }, 10_000).catch(() => {}); // a clean stop writes the copy to disk
    const copy = await savedCopy(w.soulHome, w.soul, eng.pkg);
    return { results, world: { ...(moved ? { moved } : {}), rows: w.rows.size, readyS: round(ready / 1000), counts: counts([...copy.rows.values()]), copy: copy.disk }, copyRows: copy.rows };
  } finally { await w.stop(); }
}

export function table(name, s, world) {
  const c = world.counts, g = s.group;
  const lines = [`${name}: ${s.hits} of ${s.of} right at the first row (name ${g.name.hits}/${g.name.of}, use ${g.use.hits}/${g.use.of}, place ${g.place.hits}/${g.place.of}, incidental ${g.incidental.hits}/${g.incidental.of}); find p50 ${s.ms.median} ms, p95 ${s.ms.p95} ms${s.tokens ? `; an answer ${s.tokens.median} tokens (p95 ${s.tokens.p95}, bytes / 4); one call settles ${s.oneCall.n} of ${s.oneCall.of}` : ''}`];
  lines.push(`  rows ${world.rows}; by scale (rows: title, template slug, kind and counter): ${SCALES.map((k) => { const b = c.byScale[k]; return `${k} ${b.rows}: ${b.title}, ${b.slug}, ${b.counter}`; }).join('; ')}`);
  lines.push(`  unnamed buildings ${c.unnamedBuildings}, unnamed rooms ${c.unnamedRooms}; things sharing a name in one place: ${c.shared.rows} in ${c.shared.groups} groups`);
  lines.push(`  copy on disk ${world.copy.total} bytes; words on ${c.worded} rows, ${c.bytes.total} bytes (titles ${c.bytes.titles}, other names ${c.bytes.aliases}, descriptions ${c.bytes.descriptions}, uses ${c.bytes.uses})`);
  return lines.join('\n');
}

async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  needSouls();
  const eng = await engine();
  for (const [k, f] of [['bin', 'worldd'], ['pkg', 'replica.js']]) if (!existsSync(join(eng[k], f))) throw new Error(`${join(eng[k], f)}: not built`);
  const dir = mkdtempSync(join(tmpdir(), 'souls-names-'));
  const serve = opt('--serve');
  if (serve) {
    const w = await start(serve, join(dir, serve), eng);
    console.log(JSON.stringify({ world: serve, rows: w.rows.size, creatorHome: w.creatorHome, soulHome: w.soulHome, soul: w.soul, replicaPkg: eng.pkg }));
    console.log(`up: SOULS_HOME=${w.creatorHome} SOULS_REPLICA_PKG=${eng.pkg} node src/creator/souls-god.mjs describe`);
    console.log(`    SOULS_HOME=${w.soulHome} SOULS_REPLICA_PKG=${eng.pkg} node src/cli/souls.mjs find <words> --soul ${w.soul}`);
    console.log('Ctrl-C stops it and removes the folder');
    atEnd(async () => { await w.stop(); rmSync(dir, { recursive: true, force: true }); });
    await new Promise(() => {});
  }
  const names = (opt('--world') ?? Object.keys(SET.worlds).join(',')).split(',').filter(Boolean);
  const load = { start: round(loadavg()[0]), end: null, cores: cpus().length }, out = {};
  try {
    for (const name of names) {
      const { results, world, copyRows } = await measure(name, join(dir, name), eng);
      // `--rows <folder>`: the copy's rows as `find` reads their words, for a look at what lacks one (`words.mjs`)
      if (opt('--rows')) writeFileSync(join(resolve(opt('--rows')), `rows-${name}.json`), JSON.stringify([...copyRows.values()].map((r) => ({ id: r.id, origin: r.origin, name: r.name, kind: r.kind, entry: r.entry, scale: r.scale, parent: r.parent, aliases: r.aliases, what: r.what, uses: r.uses }))));
      const s = score(results);
      out[name] = { score: s, ...world, queries: results.map((r) => ({ id: r.q.id, right: r.outcome.right, rank: r.outcome.rank, first: r.found[0] ?? null, ms: round(r.ms) })) };
      console.log(table(name, s, world));
      if (argv.includes('--misses')) for (const r of results.filter((x) => !x.outcome.right)) console.log(`  miss ${r.q.id} ${r.q.group} "${r.q.q}": rank ${r.outcome.rank ?? '-'}; got ${r.found.slice(0, 3).map((f) => `${f.name} [${f.kind}]`).join(' | ') || 'nothing'}`);
    }
  } finally {
    if (!argv.includes('--keep')) rmSync(dir, { recursive: true, force: true });
    else console.log(`kept: ${dir}`);
  }
  load.end = round(loadavg()[0]);
  console.log(`load ${load.start} to ${load.end} on ${load.cores} cores`);
  const file = opt('--write');
  if (file) writeFileSync(resolve(file), JSON.stringify({ schema: 'souls-names-results/1', set: SET.schema, at: new Date().toISOString().slice(0, 10), load, worlds: out }, null, 1) + '\n');
}

/** Ends this process's children (a world `served()` started before it failed: its own stop is not reachable then). */
function endChildren() {
  const r = spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' });
  for (const pid of String(r.stdout).split(/\s+/).filter(Boolean)) try { process.kill(Number(pid), 'SIGTERM'); } catch { /* gone */ }
}

if (isMain(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.error(String(e?.stack ?? e)); endChildren(); process.exit(1); });
