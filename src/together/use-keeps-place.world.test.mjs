// souls#7943 on a real local world: a member of a gathering who uses a thing its join answer offers there keeps its
// place. A guest seated at a party, and a diner seated at a shared meal (a gathering that is not a party), each votes
// on a poll option a few metres off its seat: the act stands it up and walks it there, ends done (never `left`), and
// the Soul is still the guest, or the diner, after it; `join` again says so. Walking off beyond the role's reach still
// ends the place (E14b), and `leave` is always taken.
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

const dir = mkdtempSync(join(tmpdir(), 'souls-7943-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['food-shared_meal.json', 'food/shared_meal.json'], ['food-ladle.json', 'food/ladle.json'], ['food-spoon.json', 'food/spoon.json'], ['celebration-party.json', 'celebration/party.json'],
  ['seating-chair.json', 'seating/chair.json'], ['poll-poll_option.json', 'poll/poll_option.json']];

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
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  return home;
}

let a, b, c, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '3', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  b = { home: homeFor('b', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  c = { home: homeFor('c', idOf(tokens[2]), tokens[2], gatewayUrl), id: idOf(tokens[2]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, b, c, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a, b, c]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a, b, c]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const memberLine = (s, id) => (cli(SOULS, s.home, ['look']).to_join ?? []).map(String).find((l) => l.startsWith('you are the ') && l.includes(id));

/**
 * A gathering at `x`,`z` with two chairs beside it and a poll option `apart` metres off: each a god's place. The first
 * chair is 2 m off the table's middle, clear of its long side (a party table is 3.4 m long, a shared meal's 3 m): the world
 * refuses a place that stands through another thing (`edit.overlaps-thing`).
 */
function gathering(kind, title, x, z, apart = 3) {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const thing = placed(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', `${x},0,${z}`, '--title', title]));
  for (const [dx, dz] of [[0, 2], [1.6, 0]]) placed(cli(GOD, god.home, ['place', 'eden:chair', '--in', ground.id, '--at', `${x + dx},0,${z + dz}`]));
  const option = placed(cli(GOD, god.home, ['place', 'eden:poll_option', '--in', ground.id, '--at', `${x - apart},0,${z}`, '--title', `${title} choice`]));
  return { thing, option };
}

/** `s` joins `thing` in `role` (seated by its join), votes on `option` with `--wait`, and is still its `role` after. */
async function usesAndStays(s, thing, role, option) {
  await waitFor(() => knows(s, thing), 30_000);
  // the join's offer is read from the Soul's copy: the option, placed last, is in it first (souls#8025)
  await waitFor(() => cli(SOULS, s.home, ['inspect', option]).ok, 30_000);
  const joined = cli(SOULS, s.home, ['join', thing, role]);
  assert.equal(joined.ok, true, JSON.stringify(joined).slice(0, 600));
  assert.equal(joined.role, role);
  assert.ok(joined.seat, `seated by its join: ${JSON.stringify(joined).slice(0, 300)}`);
  // the join answer offers the option as a thing to use there
  assert.match(String(joined.use ?? ''), new RegExp(`act vote:${option}`), JSON.stringify(joined).slice(0, 600));
  const used = cli(SOULS, s.home, ['act', `vote:${option}`, '--wait']);
  assert.equal(used.ok, true, `the use ends done, not left: ${JSON.stringify(used).slice(0, 600)}`);
  assert.equal(used.phase, 'done');
  assert.notEqual(used.reason, 'left');
  // still a member: look says its place, and a join again is refused as one already held
  const line = await waitFor(() => memberLine(s, thing), 10_000).catch(() => null);
  assert.ok(line?.startsWith(`you are the ${role} at `), `still the ${role}: ${JSON.stringify(cli(SOULS, s.home, ['look']).to_join)}`);
  const again = cli(SOULS, s.home, ['join', thing, role]);
  assert.equal(again.code, 'already-joined', JSON.stringify(again).slice(0, 400));
}

test('souls#7943: a guest who votes at the party stays its guest', async () => {
  const { thing, option } = gathering('eden:party', 'Party table', 8, 5);
  await usesAndStays(a, thing, 'guest', option);
  // leave is always taken
  const left = cli(SOULS, a.home, ['leave', thing]);
  assert.equal(left.ok, true, JSON.stringify(left).slice(0, 400));
  assert.equal(memberLine(a, thing), undefined);
});

test('souls#7943: a say to someone while an act is going sends no turn toward them, so the act is not left', async () => {
  const walk = cli(SOULS, a.home, ['act', 'walk:8,25']);
  assert.equal(walk.ok, true, JSON.stringify(walk).slice(0, 400));
  const said = cli(SOULS, a.home, ['say', '--to', c.body, 'Hello there']);
  assert.equal(said.ok, true, JSON.stringify(said).slice(0, 400));
  assert.equal(said.to?.turned, false, JSON.stringify(said.to));
  assert.match(String(said.to?.why), /still going/);
  const ended = cli(SOULS, a.home, ['receipt', String(walk.sequence), '--wait']);
  assert.equal(ended.phase, 'done', `the walk ends done, not left: ${JSON.stringify(ended).slice(0, 500)}`);
  // with nothing going, the say turns toward them as before
  const turn = cli(SOULS, a.home, ['say', '--to', c.body, 'Hello again']).to;
  assert.ok(turn?.verb, 'a turn is sent');
  // the turn ends done: the body is still again before the next test's god edits are judged (souls#8025: an edit
  // prepared while it still turned was refused `edit.body-stale` at its commit)
  const turned = cli(SOULS, a.home, ['receipt', String(turn.sequence), '--wait']);
  assert.equal(turned.phase, 'done', `the turn ends done: ${JSON.stringify(turned).slice(0, 500)}`);
});

// soulsimulation/soulsimulation#8301 (kit 2.44): a diner sits in a place of the table's own, and walking out of it ends
// being a diner. So the option is put in reach of a place: just west of the west bench, between its first two places
// (the table is 1.76 m across x and 3 m along z; the option's box, 0.9 m along x, ends 5 cm short of it). The diner comes
// from the west side first, so its join takes a west place, and votes from there: no walk, so it stays seated and a diner.
test('souls#7943: a diner who votes at a shared meal stays its diner, and one who walks off beyond its reach does not', async () => {
  const [x, z] = [5, 14];
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const thing = placed(cli(GOD, god.home, ['place', 'eden:shared_meal', '--in', ground.id, '--at', `${x},0,${z}`, '--title', 'Shared meal table']));
  const option = placed(cli(GOD, god.home, ['place', 'eden:poll_option', '--in', ground.id, '--at', `${x - 1.38},0,${z - 0.05}`, '--title', 'Shared meal table choice']));
  const came = cli(SOULS, b.home, ['act', `walk:${x - 1.8},${z - 0.7}`, '--wait']);
  assert.equal(came.ok, true, JSON.stringify(came).slice(0, 400));
  await waitFor(() => knows(b, thing), 30_000);
  await waitFor(() => cli(SOULS, b.home, ['inspect', option]).ok, 30_000);
  const joined = cli(SOULS, b.home, ['join', thing, 'diner']);
  assert.equal(joined.ok, true, JSON.stringify(joined).slice(0, 600));
  assert.equal(joined.role, 'diner');
  const seated = () => cli(GOD, god.home, ['describe']).nodes.find((n) => n.id === b.body)?.parent;
  assert.equal(await waitFor(() => (seated() === thing ? thing : null), 10_000).catch(() => seated()), thing, 'seated in a place of the table\'s own');
  const used = cli(SOULS, b.home, ['act', `vote:${option}`, '--wait']);
  assert.equal(used.ok, true, `the vote is made from the place: ${JSON.stringify(used).slice(0, 600)}`);
  assert.equal(used.phase, 'done');
  assert.notEqual(used.reason, 'left');
  const line = await waitFor(() => memberLine(b, thing), 10_000).catch(() => null);
  assert.ok(line?.startsWith('you are the diner at '), `still the diner: ${JSON.stringify(cli(SOULS, b.home, ['look']).to_join)}`);
  assert.equal(seated(), thing, 'still seated: the vote needed no walk');
  assert.equal(cli(SOULS, b.home, ['join', thing, 'diner']).code, 'already-joined');
  // E14b still: a member who walks off beyond the role's reach is no longer one of its diners
  const away = cli(SOULS, b.home, ['act', 'walk:5,30', '--wait']);
  assert.equal(away.ok, true, JSON.stringify(away).slice(0, 400));
  await waitFor(() => !memberLine(b, thing), 10_000).catch(() => {});
  const again = cli(SOULS, b.home, ['join', thing, 'diner']);
  assert.notEqual(again.code, 'already-joined', 'a diner 16 m off holds no place');
});
