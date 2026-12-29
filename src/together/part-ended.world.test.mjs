// soulsimulation/soulsimulation#9254 on a real local world: a guest seated at a party who takes a seat at a lecture is no
// longer the party's guest (its seat there was what its part was tied to). The answer to its own join says so in one
// sentence, with the command that takes the part again, and that command does. An act not waited for is told of in the
// next `wait`, which it does not end. A `leave` is no news.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-9254-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['celebration-party.json', 'celebration/party.json'], ['hall-lecture.json', 'hall/lecture.json'],
  ['seating-chair.json', 'seating/chair.json']];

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
/** Whether `s`'s own copy holds thing `id` and the chairs placed after it (`chairs`), so a join there takes one of them. */
const knows = async (s, id, chairs, place) => { const p = await request(s.rt.socket, { op: 'join', step: 'plan', activity: id, place }); return p.ok && chairs.includes(String(p.seat).split('/')[0]); };
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  return home;
}

let a, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const memberOf = (id) => (cli(SOULS, a.home, ['look']).to_join ?? []).map(String).find((l) => l.startsWith('you are the ') && l.includes(id)) ?? null;
const inLast = (line) => [...String(line).matchAll(/`([^`]+)`/g)].at(-1)[1];

/** A thing at `x`,`z` with two chairs beside it, 2 m off its middle. */
function gathering(kind, title, x, z) {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const thing = placed(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', `${x},0,${z}`, '--title', title]));
  const chairs = [0, 1.2].map((dx) => placed(cli(GOD, god.home, ['place', 'eden:chair', '--in', ground.id, '--at', `${x + dx},0,${z + 2}`])));
  return [thing, chairs];
}

test('soulsimulation#9254: a guest who takes a seat at a lecture is told its part at the party ended, and the command that takes it again', async () => {
  const [party, near] = gathering('eden:party', 'Party table', 8, 5), [lecture, far] = gathering('eden:hall_lecture', 'Evening talk', 8, 21); // 14 m from the party's chairs: from nearer it would take part from the seat it has (#11308)
  await waitFor(() => knows(a, party, near, 'guest'));
  await waitFor(() => knows(a, lecture, far, 'listener'));
  const first = cli(SOULS, a.home, ['join', party, 'guest']);
  assert.equal(first.role, 'guest', JSON.stringify(first).slice(0, 600));
  assert.equal(first.part_ended, undefined, 'it was in nothing before');

  const moved = cli(SOULS, a.home, ['join', lecture, 'listener']);
  assert.equal(moved.role, 'listener', JSON.stringify(moved).slice(0, 600));
  assert.deepEqual(moved.part_ended, [`your own \`attend\` ended your part as guest at "Party table" (${party}): you are no longer in it; to go back to it: \`join ${party} guest\``]);
  assert.equal(memberOf(party), null);
  assert.equal(cli(SOULS, a.home, ['wait', '1']).part_ended, undefined, 'said once');

  // the command it read puts it back; the seat it left for it was its part at the lecture
  const back = cli(SOULS, a.home, inLast(moved.part_ended[0]).split(' '));
  assert.equal(back.role, 'guest', JSON.stringify(back).slice(0, 600));
  assert.match(await waitFor(() => memberOf(party)), /^you are the guest at /);
  assert.equal(back.part_ended?.length, 1, JSON.stringify(back.part_ended));
  assert.match(back.part_ended[0], new RegExp(`ended your part as listener at "Evening talk" .*\`join ${lecture} listener\`$`));

  // not waited for: the next `wait` says it, and is ended by other events alone, never by this
  const going = cli(SOULS, a.home, ['act', `attend:${lecture}`]);
  assert.equal(going.ok, true, JSON.stringify(going).slice(0, 400));
  assert.equal(going.part_ended, undefined, 'it is on its way: its part goes when it leaves its place for good');
  let told = null;
  await waitFor(() => { const w = cli(SOULS, a.home, ['wait', '2']); told = w.part_ended ? w : null; return told; });
  assert.equal(told.timedOut ?? false, !told.events.some((e) => e.kind !== 'synced'), `it ends no wait: ${JSON.stringify(told).slice(0, 400)}`);
  assert.match(told.part_ended[0], new RegExp(`^your own \`attend\` ended your part as guest at "Party table" .*\`join ${party} guest\`$`));

  // its own leave is no news
  assert.equal(cli(SOULS, a.home, ['join', party, 'guest']).role, 'guest');
  const left = cli(SOULS, a.home, ['leave', party]);
  assert.equal(left.ok, true, JSON.stringify(left).slice(0, 400));
  assert.equal(cli(SOULS, a.home, ['wait', '2']).part_ended, undefined);
});
