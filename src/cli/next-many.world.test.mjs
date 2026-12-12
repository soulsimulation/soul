// souls#6438 A2, on a real local world with fake minds: three chats on one home, one Soul each, each running
// `<soul> next`. Each chat is woken only for its own Soul, and an owner's message to one Soul is handed once, to that
// Soul's chat. The world is `worldd gateway-link` behind the real gateway (`gatewayd --mailbox`) and the real directory
// (`directoryd`, its mailbox), as listen.test.mjs runs them; WORLDD, GATEWAYD, DIRECTORYD and SOULS_REPLICA_PKG name
// the kit's (`node tools/test.mjs` sets them). The same rules without a world: next-many.test.mjs.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The toggles world mints from scope 2b: the place (0), then per body its body and its lamp: bodies 2, 4, 6.
const SCOPE = '2b'.repeat(16);
const CAST = [['Juniper', 2], ['Mira', 4], ['Bo', 6]].map(([name, n]) => ({
  name, id: `s_a2${name.toLowerCase()}`, grant: `soul-${SCOPE}-${n}`, token: `soul-${SCOPE}-${n}.${randomBytes(32).toString('hex')}`,
}));
const dir = mkdtempSync(join(tmpdir(), 'souls-6438-a2-'));
const home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const procs = [], chats = [];
let directory;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; const m = ready.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${path} ended (${c}): ${out}`)));
    p.on('error', (e) => fail(new Error(`${path} did not start: ${e.message}`)));
  });
}
async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}
const ask = (id, req, ms = 5000) => request(runtimeOf(home, id).socket, req, ms);
const status = (id) => ask(id, { op: 'status' }, 3000).catch(() => null);
const souls = (...args) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
const mailbox = (path, body) => fetch(`http://${directory}/v1/mailbox/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const lines = (text) => text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));

/** One chat: `<soul> next`, running as its own program, as an agent's harness runs it. */
function chat(name, within = '60s', words = [name, 'next', '--within', within]) {
  const p = spawn(process.execPath, [CLI, ...words], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  chats.push(p);
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('exit', (code) => ok({ code, lines: lines(out), err })));
  return { name, done, ended: () => p.exitCode !== null };
}

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
  writeFileSync(tokens, CAST.map(({ grant, token }) => `${grant} ${createHash('sha256').update(token).digest('hex')}\n`).join(''));
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  procs.push(spawn(bin('worldd'), ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1',
    '--rooms', '1', '--bodies', String(CAST.length), '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  [, directory] = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1',
    '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], /listening on (\S+)\n/);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens,
    '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], /listening (\S+)\n/);
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } },
    souls: Object.fromEntries(CAST.map(({ id, name }) => [id, { name, world: 'local' }])),
  }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(CAST.map(({ id, token }) => [id, { local: { token } }])) }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // Each command of a harness starts its Soul's background process; each signs in to the world.
  for (const { id } of CAST) souls('status', '--soul', id);
  await Promise.all(CAST.map(({ id }) => waitFor(async () => (await status(id))?.connected, 30_000, `${id} to sign in`)));
});

after(async () => {
  for (const c of chats) if (c.exitCode === null) c.kill('SIGKILL');
  for (const { id } of CAST) await ask(id, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('A2: three chats, one Soul each, each running `<soul> next`: each is woken only for its own Soul, and a message is handed once, to its chat', async () => {
  const running = Object.fromEntries(CAST.map(({ name }) => [name, chat(name)]));
  await waitFor(async () => (await Promise.all(CAST.map(({ id }) => status(id)))).every((s) => s?.listener?.next?.waiting === true),
    15_000, 'each chat to wait for its Soul');
  await sleep(300);
  assert.deepEqual(Object.values(running).filter((c) => c.ended()).map((c) => c.name), [], 'no chat ended another\'s');

  // One message to each Soul in turn: only that Soul's chat wakes, with that message, once; the others keep waiting.
  const sent = {};
  for (const [k, { name, grant }] of CAST.entries()) {
    const put = await mailbox('put', { soul: grant, text: `${name}, walk to the library` });
    assert.ok(put.id, JSON.stringify(put));
    sent[name] = put.id;
    const got = await running[name].done;
    assert.equal(got.code, 0, `${name}'s chat is handed its message: ${JSON.stringify(got)}`);
    const mail = got.lines.filter((l) => l.kind === 'mail');
    assert.deepEqual(mail.map((l) => [l.soul, l.id, l.text]), [[CAST[k].id, put.id, `${name}, walk to the library`]], `${name}'s chat: ${JSON.stringify(got.lines)}`);
    assert.ok(!got.lines.some((l) => l.kind === 'listener' || l.kind === 'stopped'), JSON.stringify(got.lines));
    await sleep(1500);   // time for a wrong delivery to reach another chat
    for (const { name: other } of CAST.slice(k + 1)) assert.equal(running[other].ended(), false, `${other}'s chat is not woken for ${name}`);
  }

  // No chat saw another Soul's message: each was handed exactly its own, once.
  const all = await Promise.all(CAST.map(({ name }) => running[name].done));
  const handed = Object.values(sent).map((id) => all.flatMap((r) => r.lines).filter((l) => l.id === id).length);
  assert.deepEqual(handed, [1, 1, 1], JSON.stringify(all.map((r) => r.lines)));
});

test('souls#7975: `next` and `stream --next` take the Soul in front, as `--soul <name>` and as `<name>`: each is woken for its Soul\'s message', async () => {
  const [juniper, mira] = CAST;
  for (const [k, words] of [['--soul', 'Juniper', 'next', '--within', '60s'], ['Juniper', 'next', '--within', '60s'],
    ['--soul', 'Mira', 'stream', '--next'], ['Mira', 'stream', '--next']].entries()) {
    const who = k < 2 ? juniper : mira;
    // A message not closed is handed again: close what this Soul was handed before.
    for (let left = lines(souls('next', '--now', '--soul', who.id).stdout).filter((l) => l.kind === 'mail'); left.length;
      left = lines(souls('next', '--now', '--soul', who.id).stdout).filter((l) => l.kind === 'mail')) {
      for (const m of left) assert.equal(souls('ack', m.id, 'seen', '--close', 'done', '--soul', who.id).status, 0);
    }
    const running = chat(who.name, null, words);
    await sleep(2000);   // a refusal (unknown-command, which-soul) ends the program at once
    if (running.ended()) assert.fail(`${words.join(' ')} is refused: ${JSON.stringify(await running.done)}`);
    const put = await mailbox('put', { soul: who.grant, text: `${who.name}, form ${k}` });
    const got = await running.done;
    assert.equal(got.code, 0, `${words.join(' ')}: ${JSON.stringify(got)}`);
    assert.deepEqual(got.lines.filter((l) => l.kind === 'mail').map((l) => [l.soul, l.id]), [[who.id, put.id]], `${words.join(' ')}: ${JSON.stringify(got.lines)}`);
    assert.ok(!got.lines.some((l) => l.code === 'unknown-command' || l.code === 'which-soul'), JSON.stringify(got.lines));
    assert.equal(souls('ack', put.id, 'seen', '--close', 'done', '--soul', who.id).status, 0);
  }
});
