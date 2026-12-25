#!/usr/bin/env node
// How a creator's new word reaches a Soul: one that is there, and one that was away. A template world is served as the
// names runner serves it; the Soul's socket goes through a counting pipe, so the bytes are those of its connection (the websocket's,
// both kinds of frame). Nothing here is a model: the words are asked with `find`, as a Soul's agent asks them.
//
//   SOULS_CHECKOUT=<checkout> node tools/client-eval/names/travel.mjs [--world mars] [--write out.json]
//
// Steps: (1) the room round a thing is named with another name and a description, and is asked for in three ways; (2) a
// thing gets another name; (3) a kind gets one; (4) the Soul is away (its background process stopped), the creator
// writes three words, it returns; beside it, a return after nothing changed, and one that lost its copy (the whole catalogue).
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../lib/is-main.mjs';
import { engine as built, run, served } from '../search/run.mjs';
import { creatorSteps, SET } from './run.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const last = (out) => JSON.parse(out.trim().split('\n').at(-1));

/** A pipe to `port` that counts what comes down and goes up. */
function counted(port) {
  const seen = { down: 0, up: 0 }, socks = new Set();
  const server = createServer((a) => {
    const b = connect(port, '127.0.0.1');
    for (const s of [a, b]) { socks.add(s); s.on('error', () => {}); s.on('close', () => { a.destroy(); b.destroy(); socks.delete(s); }); }
    b.on('data', (d) => { seen.down += d.length; }); a.on('data', (d) => { seen.up += d.length; });
    a.pipe(b); b.pipe(a);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ port: server.address().port, seen, close: () => { for (const s of socks) s.destroy(); server.close(); } })));
}

async function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const name = opt('--world', 'mars'), eng = await built(), dir = mkdtempSync(join(tmpdir(), 'souls-travel-')), out = { world: name, cores: cpus().length, load: loadavg()[0] };
  let w, pipe;
  try {
    const at0 = join(dir, name);
    mkdirSync(at0);
    w = await served(name, SET.worlds[name], at0, eng, { probe: true, script: creatorSteps(SET.worlds[name], at0) });
    Object.assign(w, { creatorHome: join(at0, 'creator', '.souls'), soulHome: join(at0, 'searcher', '.souls') });
    const env = (home) => ({ SOULS_HOME: home, SOULS_REPLICA_PKG: eng.pkg }), folder = dirname(w.soulHome);
    const god = async (...a) => { const r = await run(process.execPath, [join(repo, 'src/creator/souls-god.mjs'), ...a], null, { cwd: repo, env: env(w.creatorHome) }); const j = last(r.out); if (j.ok === false) throw new Error(`god ${a.join(' ')}: ${JSON.stringify(j).slice(0, 400)}`); return j; };
    const soul = (...a) => run(process.execPath, [join(repo, 'src/cli/souls.mjs'), ...a, '--soul', w.soul], null, { cwd: folder, env: env(w.soulHome) });
    const config = join(w.soulHome, 'config.json'), c = JSON.parse(readFileSync(config, 'utf8')), world = Object.values(c.worlds)[0];
    pipe = await counted(Number(new URL(world.gateway).port));
    const real = world.gateway; world.gateway = real.replace(/:\d+\//, `:${pipe.port}/`);
    writeFileSync(config, JSON.stringify(c));
    const runtime = join(w.soulHome, 'souls', w.soul, 'runtime');
    const away = () => w.ask({ op: 'stop' }, 10_000).catch(() => {}).then(() => pause(1000));
    /** Back: the process starts; → ms until `until(ask)` holds, and the bytes down by then and once it is still. */
    const back = async (until) => {
      const d0 = pipe.seen.down, t = performance.now();
      const r = await soul('status');
      if (r.code !== 0) throw new Error(`the daemon did not start: ${r.out.slice(-600)}`);
      for (const end = Date.now() + 120_000; !(await until()); await pause(50)) if (Date.now() > end) throw new Error('back, but the words never came');
      const ms = Math.round(performance.now() - t), bytes = pipe.seen.down - d0;
      await pause(3000);
      return { ms, bytes, still: pipe.seen.down - d0 };
    };
    const synced = async () => { const s = await w.ask({ op: 'status' }); return s.connected && !s.syncing && s.syncs?.length > 0; };
    const right = async (words, id) => { const a = await w.ask({ op: 'find', words }).catch(() => null); return a?.found?.[0]?.id === id; };
    /** `write()` by the creator, then each of `ask(result)`'s `[words, id]` until its first hit is right. */
    const travels = async (write, asks) => {
      const d0 = pipe.seen.down, sent = performance.now(), r = await write(), answered = performance.now(), found = {};
      for (const [words, id] of asks(r)) {
        while (!(await right(words, id))) { if (performance.now() - answered > 10_000) break; await pause(20); }
        found[words] = await right(words, id) ? Math.round(performance.now() - answered) : ((await w.ask({ op: 'find', words })).found ?? []).slice(0, 3).map((f) => `${f.name} (${f.why})`);
      }
      return { creatorMs: Math.round(answered - sent), foundMsAfterAnswer: found, bytesDown: pipe.seen.down - d0 };
    };

    await away(); await back(synced);
    await pause(5000);
    const q0 = pipe.seen.down; await pause(10_000);
    out.quietBytesPerSecond = Math.round((pipe.seen.down - q0) / 10);
    await god('status'); await god('describe').catch(() => {}); await pause(3000); // the creator's own process, up before a time is taken
    const things = [...w.rows.values()].filter((r) => !r.root && !/:(room|place|area)(@|$)/.test(r.kind) && /bowl|basin|bench|chair|table/i.test(`${r.name} ${r.kind}`));
    const [at, other] = [things[0], things.at(-1)];
    out.things = [at, other].map((r) => `${r.name} (${r.kind})`);
    let place;
    out.place = await travels(async () => { const r = await god('name-place', "Quentin's scullery", '--around', at.id, '--pad', '2', '--alias', 'the jam room', '--what', 'Where marmalade is boiled in autumn.'); place = r.place?.id ?? r.place ?? Object.values(r.names ?? {})[0]; return r; },
      () => [["Quentin's scullery", place], ['the jam room', place], ['where marmalade is boiled', place]]);
    out.placeId = Boolean(place);
    await pause(2000);
    out.thing = await travels(() => god('about', other.id, '--alias', 'zebrawood perch'), () => [['zebrawood perch', other.id]]);
    await pause(2000);
    const kind = things.map((r) => String(r.kind).replace(/@.*$/, '')).find((k) => /^eden:(bench|chair|table|sofa|bed|bench_seat|stool)$/.test(k)), offered = async (word) => (await w.ask({ op: 'find', words: word })).found?.some((f) => String(f.kind).replace(/@.*$/, '') === kind);
    if (kind) { // a world of one-off models (Mars College) has none of these
      const d1 = pipe.seen.down, t1 = performance.now(); await god('kind-words', kind, '--alias', 'quillon'); const t2 = performance.now();
      while (!(await offered('quillon')) && performance.now() - t2 < 10_000) await pause(20);
      out.kind = { kind, creatorMs: Math.round(t2 - t1), foundMsAfterAnswer: await offered('quillon') ? Math.round(performance.now() - t2) : null, bytesDown: pipe.seen.down - d1 };
    }

    await away(); out.backNothingChanged = await back(synced);
    await away();
    await god('about', at.id, '--alias', 'the vermilion trough'); if (kind) await god('kind-words', kind, '--alias', 'quillon', '--alias', 'taboret');
    const p2 = await god('name-place', 'Larkspur nook', '--around', other.id, '--pad', '2'), id2 = p2.place?.id ?? p2.place ?? Object.values(p2.names ?? {})[0];
    out.backThreeWords = await back(async () => (await right('the vermilion trough', at.id)) && (await right('Larkspur nook', id2)) && (!kind || offered('taboret')));
    await away();
    const copy = readdirSync(runtime).filter((f) => f.startsWith('copy.'));
    out.copyBytesOnDisk = copy.reduce((n, f) => n + statSync(join(runtime, f)).size, 0);
    for (const f of copy) rmSync(join(runtime, f));
    out.backCopyLost = await back(synced);
    console.log(JSON.stringify(out, null, 1));
    if (opt('--write')) writeFileSync(resolve(opt('--write')), `${JSON.stringify(out, null, 1)}\n`);
  } finally { pipe?.close(); await w?.stop(); rmSync(dir, { recursive: true, force: true }); }
}
if (isMain(import.meta.url)) await main(process.argv.slice(2)).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
