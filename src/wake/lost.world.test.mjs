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

test('PROBE: what next printed for Mira, and what her pending and turn then show', async () => {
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
      await waitFor(async () => (await s.ask({ op: 'status' })).connected);
      const joined = await s.ask({ op: 'act', verb: 'life:join' });
      assert.equal(joined.ok, true, JSON.stringify(joined));
    }
    const bodyOf = (s) => waitFor(async () => ((await request(bo.rt.socket, { op: 'find', words: 'body', limit: 50 })).found ?? [])
      .find((r) => r.kind?.startsWith('souls:body') && r.soul === s.grant.replace(/^soul-/, '')));
    const miraBody = await bodyOf(mira);
    await waitFor(async () => (await request(mira.rt.socket, { op: 'status' })).hearing === miraBody.id && (await request(bo.rt.socket, { op: 'status' })).viewGrants > 0);

    const short = (l) => ({ kind: l.kind, ...(l.what ? { what: l.what } : {}), from: l.from ?? l.speaker ?? null, words: l.words ?? l.why ?? null, qid: l.qid ?? l.id ?? null });
    const show = (what, v) => console.log(`PROBE ${what}: ${JSON.stringify(v)}`);
    for (const [k, order] of [['pending', 'turn'], ['turn', 'pending']].entries()) {
      // Bo says Mira's name aloud, whispers to her, and offers her a talk.
      show(`${k} said`, (await bo.ask({ op: 'say', words: `Wren Mira, come and see this ${k}` })).ok);
      show(`${k} whispered`, cli('whisper', miraBody.id, `a word for you alone ${k}`, '--soul', bo.id).lines.at(-1)?.ok);
      if (k === 0) show(`${k} offered`, (await bo.ask({ op: 'converse', do: 'start', with: miraBody.id, words: 'got a minute?' })).ok);
      await sleep(6000);
      const inboxOf = (a) => (a.inbox?.items ?? []).map((x) => ({ kind: x.kind, words: x.words }));
      const status = await request(mira.rt.socket, { op: 'status', peek: true, cast: true });
      show(`${k} waiting before`, status.waiting);
      show(`${k} next printed for Mira`, cli('next', '--now').lines.filter((l) => l.soul === mira.id).map(short));
      for (const what of order) {
        const a = cli(what, '--soul', mira.id).lines[0];
        show(`${k} then ${what}`, { items: (a.items ?? []).map(short), inbox: inboxOf(a), wakes: (a.wakes ?? []).map(short), events: (a.events ?? []).map(short), conversation: a.conversation ?? a.brief?.conversation ?? null, open: (a.open ?? []).length });
      }
    }
  } finally {
    for (const x of [mira, bo]) await x.ask({ op: 'stop' }, 3000).catch(() => {});
  }
});
