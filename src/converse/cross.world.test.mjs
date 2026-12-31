// souls#7903 follow-up: one conversation between two Souls who offer each other one, on a served world with fake minds
// (the world programs WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD and SOULS_REPLICA_PKG, as tools/test.mjs sets them):
// (c) an own offer nobody crosses is left alone; (a) a start to a Soul whose offer is open accepts it (`as`); (b) two
// starts sent at once end as one conversation, the earlier, the later taken back, each Soul told (`crossed`).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, call, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Real path: memory refuses a folder reached through a symlink, as a system's temporary folder can be.
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-cross-world-')));
const procs = [], outputs = [];
after(async () => { await stopThenRemove(procs, dir); });

function run(path, args, ready, opts = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; outputs.push(String(d)); const m = ready?.exec(out); if (m) ok({ p, m, out: () => out }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out}`)) : ok({ p, out, code: c })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(50);
  }
}
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

test('converse: a start answers an open offer, two crossed offers end as one conversation, an offer not crossed is left alone', { timeout: 300_000 }, async () => {
  // The world: N2's test world (seed 1), seeded with no Soul and served.
  await run(bin('testworld'), ['--seed', '1', '--things', '3', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t3.facts.json');
  const box = JSON.parse(readFileSync(facts, 'utf8')).things.find((t) => t.id === 'box-00003' && !t.parent);
  const world = join(dir, 'world');
  const seeded = await run(bin('worldd'), ['seed', '--facts', facts, '--dir', world, '--souls', '0', '--at', `${(box.pose[0] - 1580) / 1000},${box.pose[2] / 1000}`]);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const key = join(dir, 'mailbox.key');
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  const { m } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'),
    '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens'), '--mailbox-key', key], /listening on (\S+)\n/);
  const directory = `http://${m[1]}`, gwPort = await freePort();
  await run(bin('gatewayd'), ['--listen', `127.0.0.1:${gwPort}`, '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'),
    '--build', `1220${'ab'.repeat(32)}`, '--receipts', join(dir, 'receipts'), '--mailbox', m[1], '--mailbox-key', key], /listening (\S+)\n/);
  const gateway = `ws://127.0.0.1:${gwPort}/v2/ws`;

  // One home, two Souls, each paired with the owner's approval.
  const folder = join(dir, 'owner'), home = join(folder, '.souls');
  mkdirSync(folder);
  async function pairOne(label) {
    const mark = outputs.length;
    const asking = run(process.execPath, [join(root, 'src/pair/pair.mjs'), '--directory', directory, '--world', 'local', '--gateway', gateway,
      '--device', 'test machine', '--label', label, '--name', `Wren ${label}`], null, { cwd: folder, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home } });
    const asked = await waitFor(() => outputs.slice(mark).join('').split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((j) => j?.step === 'approve'));
    const approve = await fetch(new URL('/v1/pair/approve', directory), { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: asked.code, confirm: true, test_person: 'owner' }) });
    assert.equal(approve.status, 200);
    const done = await asking;
    assert.equal(done.code, 0, done.out);
    const said = JSON.parse(done.out.trim().split('\n').at(-1));
    const ask = (req, ms) => call(home, said.soul, req, { pkg: PKG, ms });
    return { label, id: said.soul, grant: said.grant, rt: runtimeOf(home, said.soul), ask };
  }
  const ada = await pairOne('Ada'), bo = await pairOne('Bo');
  const cli = (...args) => {
    const r = spawnSync(process.execPath, [CLI, '--home', home, ...args], { cwd: folder, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_REPLICA_PKG: PKG } });
    return { code: r.status, lines: r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), err: r.stderr };
  };

  // What each daemon's copy holds of conversations, and the events it noted.
  const convs = async (s) => {
    await request(s.rt.socket, { op: 'look', fresh: true }).catch(() => {});
    const ids = ((await request(s.rt.socket, { op: 'converse', do: 'list' })).conversations ?? []).map((c) => c.id);
    const found = ((await request(s.rt.socket, { op: 'find', words: 'conversation', limit: 20 })).found ?? []).filter((r) => r.kind === 'souls:conversation' && ids.includes(r.id));
    return { ids, found };
  };
  const events = async (s) => (await request(s.rt.socket, { op: 'events', since: 0 })).events ?? [];
  try {
    for (const s of [ada, bo]) {
      await s.ask({ op: 'status' }); // starts its client
      await ready(s.rt);
      const joined = await s.ask({ op: 'act', verb: 'life:join' });
      assert.equal(joined.ok, true, JSON.stringify(joined));
    }
    // each body as the other Soul's copy finds it (a Soul's own body is not among what it finds)
    const bodyOf = (s, by) => waitFor(async () => ((await request(by.rt.socket, { op: 'find', words: 'body', limit: 50 })).found ?? [])
      .find((r) => r.kind?.startsWith('souls:body') && r.soul === s.grant.replace(/^soul-/, '')));
    const adaBody = await bodyOf(ada, bo), boBody = await bodyOf(bo, ada);
    await waitFor(async () => (await request(ada.rt.socket, { op: 'status' })).hearing === adaBody.id && (await request(bo.rt.socket, { op: 'status' })).hearing === boBody.id);
    const crossedOf = async (s) => (await events(s)).filter((e) => e.kind === 'conversation' && e.what === 'crossed');
    const invitedTo = async (s, not = []) => (await events(s)).filter((e) => e.kind === 'conversation' && e.what === 'invited' && !not.includes(e.conversation)).map((e) => e.conversation);
    const num = (id) => BigInt(String(id).split('-')[1]);
    // Every conversation ended, as both copies show: each Soul leaves each it is in, its own offers too.
    const clear = async () => {
      for (const s of [ada, bo]) for (const r of (await convs(s)).found) if ((r.members ?? []).includes('you')) await s.ask({ op: 'converse', do: 'leave', conversation: r.id });
      await waitFor(async () => (await convs(ada)).ids.length === 0 && (await convs(bo)).ids.length === 0, 20_000);
    };

    // (c) Ada offers Bo; Bo does nothing. Her offer is left alone: open, only her in it, no crossed line for either.
    const c = await ada.ask({ op: 'converse', do: 'start', with: boBody.id, words: 'hello' });
    assert.equal(c.ok, true, JSON.stringify(c));
    assert.equal(c.as, undefined, 'a start with nothing to answer is a start');
    const [cId] = await waitFor(async () => { const v = await invitedTo(bo); return v.length ? v : null; });
    await sleep(3000); // several syncs: time for a client to act unasked, which it must not
    const cAda = await convs(ada);
    assert.deepEqual(cAda.ids, [cId], JSON.stringify(cAda));
    assert.deepEqual(cAda.found.find((r) => r.id === cId)?.members, ['you'], JSON.stringify(cAda));
    assert.deepEqual([...(await crossedOf(ada)), ...(await crossedOf(bo))], []);
    await clear();

    // (a) Ada offers Bo; Bo then starts one with Ada: he accepts hers, and the world holds one conversation, both in it.
    const before = await invitedTo(bo);
    assert.equal((await ada.ask({ op: 'converse', do: 'start', with: boBody.id, words: 'tea?' })).ok, true);
    const [aId] = await waitFor(async () => { const v = await invitedTo(bo, before); return v.length ? v : null; });
    const a = await bo.ask({ op: 'converse', do: 'start', with: adaBody.id, words: 'gladly' });
    console.log('(a) Bo\'s start:', JSON.stringify(a).slice(0, 300));
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.equal(a.as, `converse accept ${aId}`, JSON.stringify(a));
    assert.deepEqual(a.sent.map((x) => x.verb), ['activity:accept', 'local:whisper'], JSON.stringify(a.sent));
    await waitFor(async () => {
      const [x, y] = [await convs(ada), await convs(bo)];
      return x.ids.length === 1 && x.ids[0] === aId && y.ids.length === 1 && x.found[0].members.length === 2 && x.found[0].members.includes('you');
    }, 20_000);
    await clear();

    // (b) Both start at once, each before it is told of the other's: one conversation, the earlier; the later gone; each
    // Soul told (`crossed`). Sent together, each daemon's start reaches its world before the other's invitation does.
    const [adaSeen, boSeen] = [await invitedTo(ada), await invitedTo(bo)];
    const [x, y] = await Promise.all([ada.ask({ op: 'converse', do: 'start', with: boBody.id, words: 'hi Bo' }), bo.ask({ op: 'converse', do: 'start', with: adaBody.id, words: 'hi Ada' })]);
    assert.ok(x.ok && y.ok, JSON.stringify([x, y]));
    assert.ok(x.as === undefined && y.as === undefined, `the starts did not cross: one was told of the other's first ${JSON.stringify([x.as, y.as])}`);
    const [boOffer] = await waitFor(async () => { const v = await invitedTo(ada, adaSeen); return v.length ? v : null; });
    const [adaOffer] = await waitFor(async () => { const v = await invitedTo(bo, boSeen); return v.length ? v : null; });
    const [first, later] = num(adaOffer) < num(boOffer) ? [adaOffer, boOffer] : [boOffer, adaOffer];
    console.log('(b) offers: Ada', adaOffer, 'Bo', boOffer, '-> the earlier', first);
    await waitFor(async () => {
      const [p, q] = [await convs(ada), await convs(bo)];
      return p.ids.length === 1 && p.ids[0] === first && q.ids.length === 1 && q.ids[0] === first && p.found[0].members.length === 2 && p.found[0].members.includes('you')
        && (await crossedOf(ada)).length > 0 && (await crossedOf(bo)).length > 0;
    }, 30_000).catch(async (e) => { console.log('(b) at the end', JSON.stringify([await convs(ada), await convs(bo), await crossedOf(ada), await crossedOf(bo)])); throw e; });
    for (const s of [ada, bo]) {
      const told = await crossedOf(s);
      assert.equal(told.length, 1, JSON.stringify(told));
      assert.deepEqual([told[0].conversation, told[0].left], [first, later], JSON.stringify(told));
    }
    // and settled: a while later, still one, nothing more sent
    await sleep(3000);
    assert.deepEqual((await convs(ada)).ids, [first]);
    assert.equal((await crossedOf(ada)).length + (await crossedOf(bo)).length, 2);
  } finally {
    for (const s of [ada, bo]) await request(s.rt.socket, { op: 'stop' }).catch(() => {});
  }
});
