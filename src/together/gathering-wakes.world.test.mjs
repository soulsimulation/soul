// souls#8006 on a real local world: two Souls, guests at one party (the kit's party, with chairs near), the second
// with a `next` listener open as a harness keeps one. A line the first says to nobody by name wakes the second once,
// with the line; five lines said in about a second wake it once, with all five. Fake minds; the kit's programs (`node tools/test.mjs`), or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { GATHERING_WAKE_MS } from '../daemon/next-queue.mjs';
import { STREAM_ALL } from '../daemon/stream-lines.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-8006-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
let folder;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(200);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
/** Whether `s`'s own copy holds thing `id` with its places, so it can join there: `look` names only the nearest it has room for. */
const knows = async (s, id) => { const p = await request(s.rt.socket, { op: 'join', step: 'plan', activity: id }); return p.ok || p.code !== 'activity-missing'; };
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'celebration-party.json'), readFileSync(join(KINDS, 'celebration/party.json')));
  writeFileSync(join(entries, 'seating-chair.json'), readFileSync(join(KINDS, 'seating/chair.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { name: 'a', home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  b = { name: 'b', home: homeFor('b', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, b, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a, b]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a, b]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** One `next` read, as a harness's listener holds one: the lines it was handed and when, or none at its timeout. */
const listen = (s, seconds) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, seconds }, seconds * 1000 + 10_000)
  .then((r) => ({ at: Date.now(), lines: r.lines ?? [] }));
/** Drains what is queued for a listener now (the joins' own news), so a later read sees only what comes after. */
const drain = (s) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000);


test('souls#8006: a line one guest says to the party wakes the other guest once; five lines in a second wake it once; a stream holds them alike', async () => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', 'eden:party', '--in', ground.id, '--at', '16,0,16', '--title', 'Party table']).ok, true);
  for (const x of ['14,0,14', '18,0,14']) assert.equal(cli(GOD, god.home, ['place', 'eden:chair', '--in', ground.id, '--at', x]).ok, true);
  const party = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === 'Party table')?.id);
  for (const s of [a, b]) await waitFor(() => knows(s, party), 20_000);
  for (const s of [a, b]) {
    const joined = cli(SOULS, s.home, ['join', party, 'guest', '--wait']);
    assert.equal(joined.ok, true, JSON.stringify(joined).slice(0, 400));
  }
  for (const s of [a, b]) await drain(s);

  // one line to nobody by name: B is woken once, with it, a few seconds after (the lines of that time go together)
  let hearing = listen(b, 30);
  const said = Date.now();
  assert.equal(cli(SOULS, a.home, ['say', "Hello, I'm here for the party"]).ok, true);
  let heard = await hearing;
  const lines = heard.lines.filter((l) => l.kind === 'heard');
  assert.deepEqual(lines.map((l) => [l.words, l.gathering]), [["Hello, I'm here for the party", party]], JSON.stringify(heard.lines));
  assert.match(lines[0].try, /say "<reply>"/);
  // who said it: the body's id, and the name the world gives that body
  const speaker = cli(GOD, god.home, ['describe']).nodes.find((n) => n.id === lines[0].from);
  assert.ok(speaker?.name, `the speaker's body has a name: ${JSON.stringify(speaker)}`);
  assert.equal(lines[0].name, speaker.name);
  assert.ok(heard.at - said >= GATHERING_WAKE_MS - 500, `woken ${heard.at - said} ms after`);
  assert.equal((await listen(b, 6)).lines.length, 0, 'and not again');

  // five lines in about a second: one wake, with all five
  hearing = listen(b, 30);
  const five = ['one', 'two', 'three', 'four', 'five'];
  for (const words of five) {
    assert.equal((await request(a.rt.socket, { op: 'say', words }, 10_000)).ok, true);
    await sleep(150);
  }
  heard = await hearing;
  assert.deepEqual(heard.lines.filter((l) => l.kind === 'heard').map((l) => l.words), five, `one wake for five lines: ${JSON.stringify(heard.lines)}`);
  assert.equal((await listen(b, 6)).lines.length, 0, 'and not again');

  // a stream of the lines that need a turn (`stream --next`, the join's `awake`) holds them the same way: one read, both lines
  const read = (since, seconds) => request(b.rt.socket, { op: 'stream', stream: 'w-b', kinds: STREAM_ALL, turns: true, seconds, ...(since !== undefined ? { since } : {}) }, seconds * 1000 + 10_000);
  const { cursor } = await read(undefined, 0);
  const streaming = read(cursor, 30).then((r) => ({ at: Date.now(), lines: r.lines ?? [] }));
  const first = Date.now();
  for (const words of ['Shall we sit?', 'The lights are lovely.']) { assert.equal((await request(a.rt.socket, { op: 'say', words }, 10_000)).ok, true); await sleep(300); }
  const streamed = await streaming;
  assert.deepEqual(streamed.lines.map((l) => [l.kind, l.words, l.gathering]), [['heard', 'Shall we sit?', party], ['heard', 'The lights are lovely.', party]], JSON.stringify(streamed.lines));
  assert.ok(streamed.at - first >= GATHERING_WAKE_MS - 500, `streamed ${streamed.at - first} ms after`);
});
