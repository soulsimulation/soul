// A new Soul's name on its approval card (soulsimulation/soulsimulation#7891): the world page's card has a Name field, and
// posts what its owner typed there right after the approval. On a served local world with fake minds: a Soul asked for
// with no name takes the one typed, and is not asked for one again; a name typed over the one asked for is the Soul's
// here, on its owner's page and in the world; and with no name from either, the client still asks before the first act.
// The world, directory and gateway as another.world.test.mjs starts them (the kit's programs, as tools/test.mjs sets them).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-card-name-')));
const procs = [], homes = [];
after(async () => {
  for (const home of homes) await souls(home, ['quit']).done.catch(() => {});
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
/** The client in `home`, as a chat runs it: its stderr as it comes, and `done`: exit code, last JSON line, stdout. */
function souls(home, args) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, USERPROFILE: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (code) => ok({ code, answer: JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1) ?? '{}'), out, err })));
  return { done, err: () => err };
}

test('the name an owner types on the approval card is the new Soul\'s, whether its agent asked for another or for none', { timeout: 240_000 }, async (t) => {
  await run(bin('testworld'), ['--seed', '1', '--things', '3', '--out', dir]);
  const world = join(dir, 'world');
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t3.facts.json'), '--dir', world, '--souls', '0', '--at', '0,0']);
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
  const post = async (path, body) => {
    const r = await fetch(new URL(path, directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ test_person: 'owner', ...body }) });
    return { status: r.status, body: await r.json() };
  };
  /** `pair --wait` in a new home, approved as the world page's card does it: the approval, then the name in its field. */
  async function paired(folder, asked, typed) {
    const home = join(dir, folder, '.souls');
    mkdirSync(join(dir, folder)); homes.push(home);
    const asking = souls(home, ['pair', url, ...(asked ? ['--name', asked] : []), '--wait']);
    const code = await waitFor(() => /check it shows the code (\S+):/.exec(asking.err())?.[1]);
    const approved = await post('/v1/pair/approve', { code, confirm: true });
    assert.equal(approved.body.approved, true, JSON.stringify(approved));
    if (typed) assert.equal((await post('/v1/account/souls/profile', { soul: approved.body.soul, name: typed })).status, 200);
    const r = await asking.done;
    return { home, grant: approved.body.soul, ...r };
  }
  const listed = async (grant) => (await post('/v1/account/souls', {})).body.souls.find((s) => s.soul === grant)?.name ?? null;
  const kept = ({ home, answer }) => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).souls?.[answer.soul]?.name ?? null;

  const born = [];
  for (const [folder, asked, typed] of [['none-asked', null, 'Marlow'], ['another-asked', 'Ada', 'Beatrix'], ['as-asked', 'Fern', 'Fern']]) {
    await t.test(`asked for ${asked ?? 'no name'}, ${typed} on the card`, async () => {
      const soul = await paired(folder, asked, typed);
      assert.deepEqual([soul.code, soul.answer.name, kept(soul), await listed(soul.grant)], [0, typed, typed, typed], soul.out + soul.err);
      const said = await souls(soul.home, ['say', 'hello']).done;
      assert.notEqual(said.answer.code, 'name-first', said.out);
      born.push([soul.home, typed]);
    });
  }

  await t.test('each stands in the world under that name, as another Soul finds it', async () => {
    assert.equal(born.length, 3);
    for (const [k, [, name]] of born.entries()) {
      let last;
      await waitFor(async () => { last = (await souls(born[(k + 1) % 3][0], ['find', name]).done).out; return last.includes(`"${name}`); }).catch(() => assert.fail(`${name}: ${last}`));
    }
  });

  await t.test('no name from either: asked before the first words', async () => {
    const soul = await paired('no-name', null, null);
    assert.deepEqual([soul.code, soul.answer.name, kept(soul)], [0, null, null], soul.out + soul.err);
    const said = await souls(soul.home, ['say', 'hello']).done;
    assert.equal(said.answer.code, 'name-first', said.out);
  });
});
