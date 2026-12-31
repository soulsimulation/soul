// K52 (#6204): `turn` and `direct` on a served world with fake minds: one home with two Souls, paired through the
// directory (W2) and joined (C3), the gateway carrying the owner's mailbox (R13). A message from the owner and an
// invitation (the other Soul's offer to converse) wait for the first; its `turn` shows each once with its id and takes
// them, so `next --now` then prints nothing for it, and the message stays open (it closes only by `act --for` or
// `ack`). The second Soul's `turn` shows none of the first's identity, memory or wishes. Run with the world programs
// (WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD) and SOULS_REPLICA_PKG set, as tools/test.mjs sets them from the kit.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, call, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { rememberIn, soulDirOf } from '../memory/memory.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Real path: memory refuses a folder reached through a symlink, as a system's temporary folder can be.
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-k52-world-')));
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

test('turn: a message and an invitation for one Soul shown once and taken; next --now then prints nothing for it; the other Soul sees none of its memory or wishes', async () => {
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
  const mira = await pairOne('Mira'), bo = await pairOne('Bo');
  const cli = (...args) => {
    const r = spawnSync(process.execPath, [CLI, '--home', home, ...args], { cwd: folder, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_REPLICA_PKG: PKG } });
    return { code: r.status, lines: r.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), err: r.stderr };
  };
  try {
    for (const s of [mira, bo]) {
      await s.ask({ op: 'status' }); // starts its client
      await ready(s.rt);
      const joined = await s.ask({ op: 'act', verb: 'life:join' });
      assert.equal(joined.ok, true, JSON.stringify(joined));
    }
    const bodyOf = (s) => waitFor(async () => ((await request(bo.rt.socket, { op: 'find', words: 'body', limit: 50 })).found ?? [])
      .find((r) => r.kind?.startsWith('souls:body') && r.soul === s.grant.replace(/^soul-/, '')));
    const miraBody = await bodyOf(mira);
    await waitFor(async () => (await request(mira.rt.socket, { op: 'status' })).hearing === miraBody.id && (await request(bo.rt.socket, { op: 'status' })).viewGrants > 0);

    // Mira's own: who she is, a memory and the owner's wish; none of it is Bo's.
    writeFileSync(join(soulDirOf(home, mira.id), 'SOUL.md'), '# Mira\nMira keeps bees by the pond and speaks in short lines.\n');
    rememberIn(home, mira.id, ['--self', 'I promised the beekeeper a jar of clover honey']);
    const wished = cli('direct', mira.id, 'have Mira plan a feast for Saturday');
    assert.equal(wished.lines[0].ok, true, JSON.stringify(wished.lines));

    // An invitation: Bo offers Mira a conversation. A message: the owner writes to Mira.
    const offered = await bo.ask({ op: 'converse', do: 'start', with: miraBody.id, words: 'got a minute?' });
    assert.equal(offered.ok, true, JSON.stringify(offered));
    const put = await fetch(`${directory}/v1/mailbox/put`, { method: 'POST', body: JSON.stringify({ soul: mira.grant, text: 'go and say hello to Bo' }) }).then((r) => r.json());
    assert.ok(put.id, JSON.stringify(put));
    await waitFor(async () => (await request(mira.rt.socket, { op: 'pending' })).mail > 0);
    await waitFor(async () => ((await request(mira.rt.socket, { op: 'events', since: 0 })).events ?? []).some((e) => e.kind === 'conversation' && e.what === 'invited'));

    // Mira's turn: within 6,000 bytes, the wish apart and first, the message and the invitation once each, with ids.
    const t = cli('turn', '--soul', mira.id);
    assert.equal(t.code, 0, t.err);
    const turn = t.lines[0], raw = JSON.stringify(turn);
    console.log('turn', Buffer.byteLength(raw), 'bytes:', raw.slice(0, 1200));
    assert.ok(Buffer.byteLength(raw) <= 6000);
    assert.equal(turn.soul.id, mira.id);
    assert.equal(turn.wishes.from, 'your owner');
    assert.deepEqual(turn.wishes.words.map((w) => w.words), ['have Mira plan a feast for Saturday']);
    assert.deepEqual(turn.open.map((x) => x.id), [put.id], 'the message, once');
    const invites = turn.items.filter((i) => i.kind === 'invite');
    assert.equal(invites.length, 1, 'the invitation, once');
    assert.ok(invites[0].qid && invites[0].conversation, 'with its queue id (qid, #8472) and conversation id');
    assert.match(turn.self, /keeps bees/);
    assert.ok(turn.brief, 'the brief');
    assert.equal(raw.split(put.id).length - 1, 1, 'the message id appears once');

    // Taken: a second read hands nothing for Mira; the message is still open until act --for or ack.
    const next = cli('next', '--soul', mira.id, '--now');
    console.log('next --now:', JSON.stringify(next.lines));
    assert.equal(next.code, 3, `next --now found nothing (3): ${JSON.stringify(next.lines)}`);
    assert.ok(!next.lines.some((l) => ['mail', 'invite', 'called', 'act-end', 'wake'].includes(l.kind)), 'nothing handed for Mira');
    const again = cli('turn', '--soul', mira.id).lines[0];
    assert.deepEqual(again.items, [], 'the invitation is not shown again');
    assert.deepEqual(again.open.map((x) => x.id), [put.id], 'the message stays open');
    const box = await fetch(`${directory}/v1/mailbox/read`, { method: 'POST', body: JSON.stringify({ id: put.id }) }).then((r) => r.json());
    assert.equal(box.state, 'open', 'still open: only act --for or ack closes it');

    // Bo's turn: his own, with nothing of Mira's identity, memory or wishes.
    const b = cli('turn', '--soul', bo.id).lines[0], braw = JSON.stringify(b);
    assert.equal(b.ok, true, braw);
    assert.equal(b.soul.id, bo.id);
    assert.ok(!('wishes' in b) && !('self' in b));
    assert.doesNotMatch(braw, /feast|bees|clover|say hello/);

    // soulsimulation/soulsimulation#8730: Mira's `look` carries what she remembers, and whom she knows among those near
    // her by the world's own places: Bo, beside her, once she has heard him. Bo's carries none of hers.
    assert.equal((await bo.ask({ op: 'say', words: 'the kettle is on' })).ok, true);
    const known = await waitFor(async () => { const l = await mira.ask({ op: 'look' }); return /^Known people here:\n- "/m.test(l.memory ?? '') && l; });
    assert.match(known.memory, /not met before, heard /, known.memory);
    assert.match(known.memory, /^Self:\n- "I promised the beekeeper a jar of clover honey"$/m, known.memory);
    assert.ok(known.souls_near?.length, 'the world has him near');
    assert.doesNotMatch(JSON.stringify(await bo.ask({ op: 'look' })), /bees|clover/);
  } finally {
    for (const s of [mira, bo]) await request(s.rt.socket, { op: 'stop' }).catch(() => {});
    if (existsSync(mira.rt.log)) console.log('Mira daemon tail', JSON.stringify(readFileSync(mira.rt.log, 'utf8').split('\n').slice(-8)));
  }
});
