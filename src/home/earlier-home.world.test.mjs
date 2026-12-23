// soulsimulation/soulsimulation#8099 A2 on a served local world with fake minds: two Souls paired into the client's
// earlier home, `~/souls/.souls`. The client of `~/.souls` (its words `node ~/.souls/soul.mjs`, so its home is
// `~/.souls`) has `doctor` name that home and give the one command that moves it; `import <folder> --yes` moves both
// Souls; both answer `look` from the new home without pairing again; a second run moves nothing. The world, directory
// and gateway as another.world.test.mjs starts them (WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD and SOULS_REPLICA_PKG
// from the kit, as tools/test.mjs sets them). The person's folder is a temporary one, its HOME.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-8099-world-')));
const person = join(dir, 'person'), earlier = join(person, 'souls'), older = join(earlier, '.souls'), own = join(person, '.souls');
const chat = join(person, 'chat');
const NEW = 'node ~/.souls/soul.mjs';
const procs = [];
after(async () => {
  for (const home of [own, older]) for (const name of ['Fern', 'Oriel']) await souls(['quit', '--soul', name], { home }).done.catch(() => {});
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
/** The client from the chat's folder, as a chat runs it, in `home`; `words` the words that ran it (SOULS_COMMAND). */
function souls(args, { home, words } = {}) {
  const env = { PATH: process.env.PATH, HOME: person, USERPROFILE: person, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, ...(words ? { SOULS_COMMAND: words } : {}) };
  const p = spawn(process.execPath, [CLI, ...args], { cwd: chat, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (code) => ok({ code, answer: JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1) ?? '{}'), out, err })));
  return { done, err: () => err };
}
const mine = (also) => (also ?? []).filter((a) => typeof a.folder === 'string' && a.folder.startsWith(person));

test('#8099 A2: two Souls in ~/souls/.souls; doctor names it, import --yes moves both into ~/.souls, and both answer look without pairing again', { timeout: 300_000 }, async () => {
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
  mkdirSync(chat, { recursive: true });

  /** `pair ... --wait` into the earlier home, approved by the owner once its code is on stderr. */
  async function paired(args) {
    const asking = souls(['pair', url, ...args], { home: older });
    const code = await waitFor(() => /check it shows the code (\S+):/.exec(asking.err())?.[1]);
    const approve = await fetch(new URL('/v1/pair/approve', directory), { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, confirm: true, test_person: 'owner' }) });
    assert.equal(approve.status, 200);
    return asking.done;
  }
  const fern = await paired(['--name', 'Fern', '--wait']);
  assert.deepEqual([fern.code, fern.answer.step], [0, 'started'], fern.out + fern.err);
  const oriel = await paired(['--name', 'Oriel', '--wait', '--another']);
  assert.deepEqual([oriel.code, oriel.answer.step], [0, 'started'], oriel.out + oriel.err);
  const ids = [fern.answer.soul, oriel.answer.soul];

  // The client of ~/.souls: doctor names the earlier home, with the command that moves it.
  const doctor = await souls(['doctor'], { home: own, words: NEW }).done;
  const [row] = mine(doctor.answer.also);
  assert.deepEqual([row?.case, row?.folder, row?.souls?.sort(), row?.try], ['home-elsewhere', earlier, ['Fern', 'Oriel'], `import ${earlier.split(sep).join('/')}`], doctor.out);
  assert.match(row.say, new RegExp(`\`${NEW.replaceAll('.', '\\.')} import `), row.say);

  // That command, on the owner's yes: both Souls move, their background processes stopped first.
  const moved = await souls(['import', earlier, '--yes'], { home: own, words: NEW }).done;
  assert.equal(moved.code, 0, moved.out + moved.err);
  assert.deepEqual(moved.answer.moved.map((s) => s.soul).sort(), [...ids].sort(), moved.out);
  assert.equal(existsSync(older), false, 'the earlier home is renamed, kept');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(own, 'credentials.json'), 'utf8')).souls).sort(), [...ids].sort(), 'their logins came with them');

  // Both answer look from ~/.souls, without pairing again.
  for (const name of ['Fern', 'Oriel']) {
    const look = await souls(['look', '--soul', name], { home: own, words: NEW }).done;
    assert.equal(look.code, 0, look.out + look.err);
    assert.notEqual(look.answer.ok, false, look.out);
  }
  // Once: nothing more is named, and a second run moves nothing.
  assert.deepEqual(mine((await souls(['doctor'], { home: own, words: NEW }).done).answer.also), []);
  const again = await souls(['import', earlier, '--yes'], { home: own, words: NEW }).done;
  assert.equal(again.code, 1, again.out);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(own, 'credentials.json'), 'utf8')).souls).sort(), [...ids].sort());
});
