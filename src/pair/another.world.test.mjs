// souls#6418 A1 and A3 on a served local world with fake minds: one home, Fern paired with `pair --wait` from one chat's
// folder, then from another chat's folder the same command for Oriel is refused `soul-here` (nothing asked), and the
// command its answer gives, with `--another`, makes the second Soul with one approval: no new home, no fetch. Both
// Souls are connected; soulsimulation#8102: a command that names no Soul still goes to Fern, the first, as it did
// before Oriel came; `--soul` acts for that Soul alone.
// The world, directory and gateway as turn.world.test.mjs starts them (WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD and
// SOULS_REPLICA_PKG from the kit, as tools/test.mjs sets them).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PAIR_ANSWER_MOST } from '../cli/souls.mjs';
import { DEFAULT_PKG, call } from '../daemon/client.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-6418-world-')));
const procs = [];
let home;
after(async () => {
  for (const name of ['Fern', 'Oriel']) await souls(['quit', '--soul', name], dir).done.catch(() => {});
  await stopThenRemove(procs, dir);
});

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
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
/** The client from `cwd`, as a chat runs it: its stderr as it comes, and `done`: exit code, last JSON line, stdout. */
function souls(args, cwd) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, USERPROFILE: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (code) => ok({ code, answer: JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1) ?? '{}'), out, err })));
  return { done, err: () => err };
}
const digest = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
/** Every file under the client's folder but the kit and the packages: none is fetched or written by a pairing. */
const clientFiles = () => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (['kit', 'node_modules', '.git', '.local'].includes(e.name) ? []
    : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return Object.fromEntries(walk(join(root, 'src')).map((f) => [f, digest(f)]));
};

test('A1, A3: one home, Fern from one chat; Oriel from another chat with --another, one approval, no new home and no fetch; commands name their Soul', { timeout: 240_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '3', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t3.facts.json');
  const world = join(dir, 'world');
  const seeded = await run(bin('worldd'), ['seed', '--facts', facts, '--dir', world, '--souls', '0', '--at', '0,0']);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const key = join(dir, 'mailbox.key');
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  const { m } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'),
    '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens'), '--mailbox-key', key], /listening on (\S+)\n/);
  const directory = `http://${m[1]}`, gwPort = await freePort();
  await run(bin('gatewayd'), ['--listen', `127.0.0.1:${gwPort}`, '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'),
    '--build', `1220${'ab'.repeat(32)}`, '--receipts', join(dir, 'receipts'), '--mailbox', m[1], '--mailbox-key', key], /listening (\S+)\n/);
  const url = `${directory}/local?gateway=ws://127.0.0.1:${gwPort}/v2/ws`;

  home = join(dir, 'home', '.souls');
  const chatA = join(dir, 'chat-a'), chatB = join(dir, 'chat-b');
  mkdirSync(chatA); mkdirSync(chatB);
  const before = clientFiles();
  /** `pair ... --wait` from `cwd`, approved by the owner once its code is on stderr. */
  async function paired(args, cwd) {
    const asking = souls(['pair', url, ...args], cwd);
    const code = await waitFor(() => /check it shows the code (\S+):/.exec(asking.err())?.[1]);
    const approve = await fetch(new URL('/v1/pair/approve', directory), { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, confirm: true, test_person: 'owner' }) });
    assert.equal(approve.status, 200);
    return asking.done;
  }

  const fern = await paired(['--name', 'Fern', '--wait'], chatA);
  assert.deepEqual([fern.code, fern.answer.step, fern.answer.name, fern.answer.souls], [0, 'started', 'Fern', undefined], fern.out + fern.err);
  // soulsimulation#8102 A1: the chat runs Fern with no name: look and status are Fern's.
  const unnamed = async (cwd) => {
    const look = await souls(['look'], cwd).done;
    assert.notEqual(look.answer.code, 'which-soul', look.out + look.err);
    const s = await souls(['status'], cwd).done;
    assert.equal(s.code, 0, s.out + s.err);
    return s.answer.soul;
  };
  assert.equal(await unnamed(chatA), fern.answer.soul);

  // Another chat, the same command for Oriel: refused soul-here, nothing asked; its say and try give the command.
  const refused = await souls(['pair', url, '--name', 'Oriel', '--wait'], chatB).done;
  assert.deepEqual([refused.code, refused.answer.code], [1, 'soul-here'], refused.out);
  assert.match(refused.answer.say, /"I'll make Oriel too; press Approve on the card\."$/);
  assert.match(refused.answer.try, / --wait --another$/);

  const oriel = await paired(['--name', 'Oriel', '--wait', '--another'], chatB);
  assert.equal(oriel.code, 0, oriel.out + oriel.err);
  const a = oriel.answer;
  assert.deepEqual([a.step, a.name, a.souls], ['started', 'Oriel', ['Fern', 'Oriel']]);
  assert.ok(Buffer.byteLength(oriel.out.trim()) <= PAIR_ANSWER_MOST, `${Buffer.byteLength(oriel.out.trim())} bytes`);
  assert.match(a.say, /^This computer has 2 Souls now \(Fern, Oriel\): this chat runs Oriel, so add --soul Oriel to each of its commands; commands with no --soul keep going to Fern, the default\./);
  for (const c of [a.listen, a.help]) assert.match(c, / --soul Oriel$/, c);
  console.log('the second pairing\'s answer:', oriel.out.trim());

  // One home: no other folder holds one, and the client's files are as they were (nothing fetched or rewritten).
  assert.deepEqual([existsSync(join(chatA, '.souls')), existsSync(join(chatB, '.souls'))], [false, false]);
  assert.deepEqual(clientFiles(), before);
  // Both connected, each through its own client.
  for (const s of [fern.answer.soul, a.soul]) await waitFor(async () => (await call(home, s, { op: 'status' }, { pkg: PKG, ms: 5000 }).catch(() => null))?.connected);

  // soulsimulation#8102 A1: no --soul, from either chat: still Fern's, as before Oriel came; with --soul: that Soul's own answer.
  for (const cwd of [chatA, chatB]) assert.equal(await unnamed(cwd), fern.answer.soul);
  for (const [name, id] of [['Fern', fern.answer.soul], ['oriel', a.soul]]) {
    const s = await souls(['status', '--soul', name], chatA).done;
    assert.deepEqual([s.code, s.answer.soul, s.answer.connected], [0, id, true], s.out);
  }
});
