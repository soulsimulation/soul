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
  const ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000);
  const until = async (what, f) => {
    for (const end = Date.now() + 15_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const start = () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', SOULS_ARCHIVED_ASK_MS: '100' } });
    closeSync(out); gone = new Promise((ok) => child.on('exit', ok));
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

  // The build goes on while the client is off: the first read has the world's count, and no word of an old copy.
  await stop();
  roots.now = rack(2, 3);
  start();
  const today = await until('the first look', () => ask('look', { this: id(SITE) }));
  assert.equal(filled(today), '3', JSON.stringify(today));
  assert.ok(!today.old_copy && !today.stale && !today.gap, JSON.stringify(today));

  // #8243: what a stop keeps is as old as the state the world confirmed: a compare that took 1.5 s, and the 250 ms the
  // world's seal may be older, are in it, where it was said to be of the answer's time.
  await stop();
  Object.assign(roots, { now: rack(3, 4), slow: 1500 });
  const began = Date.now();
  start();
  await until('the slow compare', async () => { const a = await ask('look', { this: id(SITE) }); return filled(a) === '4' && !a.old_copy && !a.gap; });
  const confirmed = Date.now();
  await stop();
  const saved = JSON.parse(readFileSync(rt.copyHead, 'utf8')).confirmedAt;
  assert.ok(saved >= began - 250 && saved <= confirmed - 1750, `kept as of ${saved - began} ms after the start, confirmed by ${confirmed - began} ms`);
  Object.assign(roots, { now: rack(4, 3), slow: 0 });
  start();
  await until('the build as before', async () => filled(await ask('look', { this: id(SITE) })) === '3');

  // The world does not answer: each kind of first read ends within three seconds and says first that it is old.
  roots.away = true;
  for (const [op, o] of [['look', { this: id(SITE) }], ['look', {}], ['look', { fresh: true }], ['find', { words: 'rack' }], ['batch', { reads: [{ op: 'look' }] }]]) {
    const what = `${op} ${JSON.stringify(o)}`;
    await stop();
    start();
    const a = await within(3, op, o);
    assert.equal(Object.keys(a)[0], 'old_copy', `${what}: ${JSON.stringify(a).slice(0, 300)}`);
    assert.match(a.old_copy, /^Old: the world has not answered .* how it was \d+ seconds? ago.*`look --fresh` asks again/, what);
    assert.equal(JSON.stringify(a).split('old_copy').length, 2, `${what}: said once`);
    assert.deepEqual([a.stale, a.gap.why], [true, 'loaded'], what);
    assert.ok(Buffer.byteLength(JSON.stringify(a)) <= 2000 || op === 'batch', `${what}: inside look's bound`);
    // only the first waits: the next answers at once, and says it too, as the world has still not confirmed the copy
    const next = await within(1, 'look', { this: id(SITE) });
    assert.ok(Object.keys(next)[0] === 'old_copy' && next.gap.why === 'loaded', `${what}, then look: ${JSON.stringify(next).slice(0, 200)}`);
  }

  // Archived meanwhile: the words are the archive's, and do not say to ask again.
  roots.archived = true;
  const kept = await until('archived', async () => { const a = await ask('look'); return a.gap?.why === 'world-archived' && a; });
  assert.match(kept.old_copy, /^Old: this world is archived: .* how it was \d+ seconds? ago/);
  assert.ok(!kept.old_copy.includes('--fresh'), kept.old_copy);

  // The login refused: said at once, for no wait would help.
  await stop();
  Object.assign(roots, { away: false, archived: false, outcome: 'token.refused' });
  start();
  const refused = await within(1.5, 'look', { this: id(SITE) });
  assert.match(refused.old_copy, /^Old: the world refused this client's login: .* how it was \d+ seconds? ago/);
  assert.ok(!refused.old_copy.includes('--fresh'), refused.old_copy);

  // The world answers: no read says it any more.
  await stop();
  roots.outcome = null;
  start();
  const back = await until('back', () => ask('look', { this: id(SITE) }));
  assert.deepEqual([filled(back), back.old_copy, back.stale], ['3', undefined, undefined], JSON.stringify(back));
});

test('the age of an old copy in words', () => {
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
