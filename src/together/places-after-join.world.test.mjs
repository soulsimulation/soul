// soulsimulation/soulsimulation#8747 on a real local world: what a Soul is told by its own join, and by its own say, when its
// copy is behind. b's line to the gateway holds everything 400 ms each way. b sets out for a dance while nobody is at
// the deck, and a takes the deck while b walks: b's answer names a, never a free deck. The same at a lecture's
// lectern. And a line said to a Soul that has just left the world answers with the world's refusal, not only `sent`.
// soulsimulation/soulsimulation#9497, in the same world: a band whose leader's place is its first one, and today's. A Soul
// that joins as a player is walked to a player's place, the one its join form lists, and the leader's is the leader's.
// Run with `node tools/test.mjs <this file>` (the kit's world programs). Fake minds; its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-8747-'));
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

/** The command, not waited for: its answer once it ends. */
const cliGoing = (home, args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG } });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('error', fail);
  p.on('exit', () => { const last = out.trim().split('\n').at(-1) ?? ''; console.log(`$ souls ${args.join(' ')}\n${last.slice(0, 900)}`); try { ok(JSON.parse(last)); } catch (e) { fail(e); } });
});

const BAND = JSON.parse(readFileSync(join(KINDS, 'music/band.json'), 'utf8'));
const LEADER_FIRST = { ...BAND, kind: 'eden:band_leader_first', slots: Object.fromEntries(['at_the_stand', 'in_front', 'beside'].map((n) => [n, BAND.slots[n]])) };

const HELD_MS = 400;
/** A line to `port` that holds everything HELD_MS each way, in order. → its own port. A process of its own: the commands
 *  here are waited for in one go (`spawnSync`), which would stop a line kept in this one. */
async function heldLine(port) {
  const { m } = await run(process.execPath, ['--input-type=module', '-e', `
    import { connect, createServer } from 'node:net';
    const hold = (from, to) => {
      from.on('data', (d) => setTimeout(() => { if (!to.destroyed) to.write(d); }, ${HELD_MS}));
      from.on('close', () => setTimeout(() => to.destroy(), ${HELD_MS}));
      from.on('error', () => {});
    };
    createServer((near) => { const far = connect(${port}, '127.0.0.1'); hold(near, far); hold(far, near); })
      .listen(0, '127.0.0.1', function () { console.log('held line on ' + this.address().port); });
  `], /held line on (\d+)/);
  return Number(m[1]);
}

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'together-dance_floor.json'), readFileSync(join(KINDS, 'together/dance_floor.json')));
  writeFileSync(join(entries, 'hall-lecture.json'), readFileSync(join(KINDS, 'hall/lecture.json')));
  writeFileSync(join(entries, 'seating-bench.json'), readFileSync(join(KINDS, 'seating/bench.json')));
  writeFileSync(join(entries, 'music-band.json'), JSON.stringify(BAND, null, 2));
  writeFileSync(join(entries, 'music-band_leader_first.json'), JSON.stringify(LEADER_FIRST, null, 2));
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
  b = { name: 'b', home: homeFor('b', idOf(tokens[1]), tokens[1], `ws://127.0.0.1:${await heldLine(Number(new URL(gatewayUrl).port))}/v2/ws`), id: idOf(tokens[1]) };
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

const placed = async (kind, at, title) => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at, '--title', title]).ok, true);
  const id = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === title)?.id);
  for (const s of [a, b]) await waitFor(() => knows(s, id), 20_000);
  return id;
};
const plan = (s, id) => request(s.rt.socket, { op: 'join', step: 'plan', activity: id });

// b joins from far off; once its join has gone, a takes the lead beside it, and is there before b arrives
for (const [kind, title, spot, from, lead, role] of [['eden:dance_floor', 'Held floor', '-5,0,16', '8,2', 'dj', 'dancer'], ['eden:hall_lecture', 'Held talk', '-8,0,0', '8,6', 'speaker', 'listener']]) {
  test(`#8747: a ${role} who set out before the ${lead} came is told who the ${lead} is, its line held ${HELD_MS} ms each way`, async () => {
    if (role === 'listener') {
      const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind)).id;
      assert.equal(cli(GOD, god.home, ['place', 'eden:bench', '--in', ground, '--at', '-8,0,-3', '--title', 'Held bench']).ok, true);
    }
    const id = await placed(kind, spot, title);
    const [x, , z] = spot.split(',').map(Number);
    assert.equal(cli(SOULS, a.home, ['act', `walk:${x + 3},${z - 3}`, '--wait']).ok, true);
    assert.equal(cli(SOULS, b.home, ['act', `walk:${from}`, '--wait']).ok, true);
    const before = await waitFor(async () => { const p = await plan(b, id); return p.ok && p.role === role ? p : null; }, 20_000);
    assert.deepEqual(before.places.find((p) => p.role === lead).held, [], 'nobody holds it as b sets out');
    const sent = (await request(b.rt.socket, { op: 'status' })).sent, joining = cliGoing(b.home, ['join', id]);
    await waitFor(async () => (await request(b.rt.socket, { op: 'status' })).sent > sent);
    const led = cli(SOULS, a.home, ['join', id, lead]);
    assert.deepEqual([led.ok, led.role], [true, lead], JSON.stringify(led));
    const joined = await joining;
    assert.deepEqual([joined.ok, joined.role], [true, role], JSON.stringify(joined));
    const name = cli(SOULS, a.home, ['status']).name;
    assert.match(joined.places ?? '', new RegExp(`^${lead}: (?!nobody)[^;(]+; ${role}: 1 of \\d+$`), JSON.stringify(joined));
    if (name) assert.ok(joined.places.startsWith(`${lead}: ${name};`), `${name}: ${joined.places}`);
    assert.ok(!/nobody holds/.test(JSON.stringify([joined.next, joined.starts, joined.lead])), JSON.stringify(joined));
    for (const s of [b, a]) assert.equal(cli(SOULS, s.home, ['leave', id]).ok, true);
  });
}

for (const [entry, title, spot, side] of [[LEADER_FIRST, 'Leader first', '8,0,-14', '8,-10'], [BAND, 'Players first', '-8,0,-14', '-8,-10']]) {
  test(`#9497: ${title}: a player joins at a player's place, and the leader's place is there for the leader`, async () => {
    const id = await placed(entry.kind, spot, title);
    for (const s of [a, b]) assert.equal(cli(SOULS, s.home, ['act', `walk:${side}`, '--wait']).ok, true);
    if (entry === LEADER_FIRST) {
      // what the client sent before this: the band's first free place, which is the leader's
      const old = cli(SOULS, a.home, ['act', `join_player:${id}`, 'place=at_the_stand', '--wait']);
      assert.equal(old.ok, false, `the leader's place is not a player's: ${JSON.stringify(old)}`);
    }
    const played = cli(SOULS, a.home, ['join', id, 'player']);
    assert.deepEqual([played.ok, played.role], [true, 'player'], JSON.stringify(played));
    // the other Soul's copy has the player in its place: the next player's is the one left, and the stand is the leader's
    const next = await waitFor(async () => { const p = await request(b.rt.socket, { op: 'join', step: 'plan', activity: id, place: 'player' }); return p.act?.[1] === 'place=beside' ? p : null; }, 20_000);
    assert.equal(next.form, 'join_player');
    const led = cli(SOULS, b.home, ['join', id, 'leader']);
    assert.deepEqual([led.ok, led.role], [true, 'leader'], JSON.stringify(led));
    // the player's leave moves no body: it has left, is told where it stands, and the step it is told frees the place
    const left = cli(SOULS, a.home, ['leave', id]);
    assert.deepEqual([left.ok, left.left, left.stands_in], [true, id, id], JSON.stringify(left));
    assert.match(left.next, /`act rise`/);
    assert.equal(cli(SOULS, a.home, ['act', 'rise', '--wait']).ok, true);
    await waitFor(async () => (await request(a.rt.socket, { op: 'join', step: 'in', activity: id })).in === false, 20_000);
    assert.equal(cli(SOULS, b.home, ['leave', id]).ok, true);
  });
}

// a leaves the world as b speaks to it: a's leave goes at once and b's line is held, so a is gone when the line comes.
test('#8747: a line said to a Soul who has just left the world answers with the world\'s refusal and the next step, not only `sent`', async () => {
  const say = (words) => request(b.rt.socket, { op: 'say', to: a.body, words });
  const taken = await say('hello');
  assert.deepEqual([taken.ok, taken.sent, taken.phase], [true, true, undefined], JSON.stringify(taken));
  const [left, said] = await Promise.all([request(a.rt.socket, { op: 'act', acts: ['life:leave'] }), say('are you there?')]);
  assert.equal(left.ok, true, JSON.stringify(left));
  console.log(`taken ${JSON.stringify(taken).slice(0, 600)}\nsaid ${JSON.stringify(said).slice(0, 900)}`);
  // a world from before it says who heard a line (`heard`) refuses none for whom it is to: answered as before
  if (taken.to.heard === undefined) { assert.deepEqual([said.ok, said.sent, said.phase], [true, true, undefined], JSON.stringify(said)); return; }
  assert.deepEqual([said.ok, said.phase, said.code], [false, 'refused', 'say.to-not-a-body'], JSON.stringify(said));
  assert.match(said.next, /^nobody heard it: .*`look`/);
});
