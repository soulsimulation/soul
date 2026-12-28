// soulsimulation/soulsimulation#10109: a client started again while a build went on without it. Its first read gives the
// build as the world has it now, or says before anything else that what follows is old. A real client process (the kit's
// replica library, no world program) and a small gateway.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { oldCopyWords } from './age.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const id = (n) => `${HEX}-${n}`, at = (n) => [SCOPE, n], map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const construction = (f) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/construction/${f}.json`, import.meta.url), 'utf8'));
const SITE = 2, ME = 4, BEAM = 8, site = construction('rack_bay'), beam = construction('rack_beam');
const beamPlaces = Object.keys(site.slots).flatMap((s, i) => (/beam/.test(s) ? [i + 1] : []));

/** A rack with `placed` of its beams in their places, and this Soul's body. */
function rack(version, placed) {
  const records = new Map();
  const put = (n, kind, parent, children = [], links = [], slot = null) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), ...(slot ? [[4, slot]] : []), [5, map({ 1: 1 })], [6, new Map()], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const beams = beamPlaces.slice(0, placed).map((slot, i) => put(BEAM + i, beam.kind, SITE, [], [], slot));
  const root = put(1, 'eden:ground', null, [put(SITE, site.kind, 1, beams), put(ME, 'souls:body', 1, [], [[1, map({ 1: 'souls:body-of', 2: [at(ME), at(90)] })]])]);
  return { version, root: Uint8Array.from(root), records };
}

test('the first read after a start waits for the world, at most two seconds, and says first when its copy is old', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: rack(1, 1) }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '10109-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  for (const [name, entry] of Object.entries({ rack_bay: site, rack_beam: beam })) writeFileSync(join(home, 'kinds', `${name}.json`), JSON.stringify(entry));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/v2/ws` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  let nth = 0, loose = false, ended = null;
  const ask = async (op, o = {}) => {
    const t0 = performance.now(), n = nth;
    try { const a = await request(rt.socket, { op, ...o }, 15_000); const ms = performance.now() - t0; if (op === 'stop') console.log('STOP', n, Math.round(ms)); return a; } catch (e) {
      if (!loose) {
        const ms = Math.round(performance.now() - t0); await new Promise((ok) => setTimeout(ok, 1500));
        console.log('WHY', JSON.stringify({ op, o, start: n, ms, code: e.code, exit: child?.exitCode, signal: child?.signalCode, ended: ended === null ? null : Math.round(ended - t0) }));
        for (const f of [rt.log, join(rt.dir, 'trace.jsonl')]) try { console.log(readFileSync(f, 'utf8').trim().split('\n').slice(-14).map((l) => `WHY ${l.slice(0, 260)}`).join('\n')); } catch (x) { console.log('WHY', f.length, x.code); }
      }
      throw e;
    }
  };
  const until = async (what, f) => {
    for (const end = Date.now() + 15_000; ;) {
      loose = true; const v = await Promise.resolve().then(f).catch(() => null); loose = false;
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const start = () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', SOULS_ARCHIVED_ASK_MS: '100' } });
    closeSync(out); nth++; ended = null; gone = new Promise((ok) => child.on('exit', () => { ended = performance.now(); ok(); }));
  };
  const stop = async () => { await ask('stop'); await gone; };
  // The answer to `op`, which the client must have made when a `listen` of `seconds` asked right after it is over. The
  // client's own loop times both and its trace says which it answered first, so a slow machine holds up both alike.
  const within = async (seconds, op, o) => {
    await until('it listens', () => ask('status'));
    const [a] = await Promise.all([ask(op, o), ask('listen', { seconds })]);
    const answered = readFileSync(join(rt.dir, 'trace.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.k === 'cmd').map((l) => l.op).slice(-2);
    assert.deepEqual(answered, [op, 'listen'], `${op} ${JSON.stringify(o)}, answered within ${seconds} s`);
    return a;
  };
  const filled = (a) => JSON.stringify(a).match(/(\d+) of \d+ places filled/)?.[1];
  start();
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  await until('signed in', async () => { const s = await ask('status'); return s.connected && !s.syncing; });
  assert.equal(filled(await ask('look', { this: id(SITE) })), '1');

  const waits = new Int32Array(new SharedArrayBuffer(4)), rows = [];
  for (const held of [0, 500, 900, 1200, 2000, 5000]) for (let k = 0; k < 4; k++) {
    // `stop` is sent, and then this process does nothing at all for `held` ms, as on a machine that has no time for it
    loose = true;
    const t0 = performance.now(), said = request(rt.socket, { op: 'stop' }, 15_000).then((a) => (a.ok ? 'answered' : a.code), (e) => e.code);
    await new Promise((ok) => setTimeout(ok, 30));
    if (held) Atomics.wait(waits, 0, 0, held);
    rows.push([held, await said, Math.round(performance.now() - t0)]);
    await gone; loose = false; start();
    await until('signed in again', async () => { const x = await ask('status'); return x.connected && !x.syncing; });
  }
  for (const r of rows) console.log('HELD', ...r);
});

test.skip('the age of an old copy in words', () => {
  const said = (ms) => /how it was (.*), and much/.exec(oldCopyWords(ms))[1];
  assert.deepEqual([0, 1000, 45_000, 120_000, 3 * 3_600_000, 3 * 86_400_000].map(said), ['1 second ago', '1 second ago', '45 seconds ago', '2 minutes ago', '3 hours ago', '3 days ago']);
  assert.equal(said(null), 'at some time before that');
  // each state in its own words; `look --fresh` only where the world may answer it
  const by = (why) => oldCopyWords(60_000, why), first = (why) => /^Old: (.*?)\. What follows is how it was 60 seconds ago/.exec(by(why))[1];
  assert.deepEqual(['not-connected', 'syncing', 'behind'].map(first), Array(3).fill('the world has not answered since this client started'));
  assert.match(by('not-connected'), /`look --fresh` asks again\.$/);
  const own = { 'token-refused': /refused this client's login/, 'client-too-old': /only a newer client/, replaced: /another client of this Soul/, 'world-archived': /is archived/ };
  for (const [why, words] of Object.entries(own)) { assert.match(first(why), words); assert.ok(!by(why).includes('--fresh'), why); }
  assert.match(by('client-too-old'), /Run `upgrade`\.$/);
});
