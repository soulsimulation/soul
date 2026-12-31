// soulsimulation/soulsimulation#12147 on a real local world: Souls bring each other into a build by what they say aloud. Ada has joined one; Bo knows
// her line, his own `look` and `help together`, and nothing else. A name is enough while one thing near has it. With two decks of one name, who is in
// it is: `look` says so, and `join "Ada's tea deck"` finds it. The id of something others can join may be said too, with a hint; any other id is
// refused, and the line handed back in its place is said.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-12147-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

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
    await sleep(50);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1), said = JSON.parse(last);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${(said.build ? JSON.stringify(said.build) : last).slice(0, 600)}`);
  return said;
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, souls: { [id]: { name, world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let homes, godHome, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  cpSync(resolve(v2, 'kit/share/content/kinds'), entries, { recursive: true }); // the whole library, as a new world is given it
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulTokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
  const ids = soulTokens.map((t) => `s_${t.split('.')[0].slice('soul-'.length)}`);
  homes = soulTokens.map((t, k) => homeFor(['Ada', 'Bo'][k], ids[k], t, gatewayUrl));
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(...homes.map((h, k) => runtimeOf(h, ids[k])), runtimeOf(godHome, `c_${creator}`));
  for (const h of homes) cli(SOULS, h, ['status']);
  cli(GOD, godHome, ['status']);
  for (const d of daemons.slice(0, -1)) await ready(d);
  await ready(daemons.at(-1));
  // No kind is laid in a home: each gets them from its world at its sign-in, as a real Soul's does; the mark comes last.
  for (const h of [...homes, godHome]) await waitFor(() => existsSync(join(h, 'kinds', 'local', '.entries.json')));
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});


const ada = (...a) => cli(SOULS, homes[0], a), bo = (...a) => cli(SOULS, homes[1], a), god = (...a) => cli(GOD, godHome, a);
const DECK = 'the tea deck', ID = /[0-9a-f]{32}-\d+/g;
/** What Bo hears of `line`, by his own `wait`. */
const heard = (line) => waitFor(() => { const w = JSON.stringify(bo('wait', '10')); return w.includes(JSON.stringify(line).slice(1, -1)) ? line : null; }, 40_000);
/** Each command by which Bo could follow the line he heard: by its id, else every line of his `look` for a thing whose name is in it. */
const ways = (line) => (line.match(ID) ? line.match(ID).map((id) => `join ${id}`) : [...new Set((bo('look').to_join ?? []).filter((l) => line.includes(/^"?(.*?)"?(?:'s build)? \(/.exec(l)?.[1])).map((l) => /`(join [^`]+)`$/.exec(l)?.[1]).filter(Boolean))]);
/** Another deck of that name, and both Souls see it. */
async function deck(at) {
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)), made = god('place', 'mars:deck_single', '--in', ground.id, '--at', at, '--title', DECK);
  assert.equal(made.ok, true, JSON.stringify(made).slice(0, 400));
  const id = Object.values(made.names)[0];
  for (const see of [ada, bo]) await waitFor(() => (see('look').to_join ?? []).some((l) => l.includes(id)), 20_000);
  return id;
}

test('one deck of that name: Bo is told the name alone, and gets into the build Ada is in', async () => {
  for (const s of [ada, bo]) s('act', 'life:join');
  for (const s of [ada, bo]) await waitFor(() => s('status').body, 20_000);
  const id = await deck('9,0,9'), mine = ada('join', id);
  assert.equal(mine.ok, true, JSON.stringify(mine).slice(0, 400));
  const line = `Bo, come and help me build ${DECK}!`, said = ada('say', line);
  assert.deepEqual([said.ok, said.hint], [true, undefined], JSON.stringify(said));
  await heard(line);
  await waitFor(() => (bo('look').to_join ?? []).some((l) => l.includes(mine.joined)), 20_000);
  const by = ways(line);
  assert.equal(by.length, 1, JSON.stringify(by));
  const his = bo(...by[0].split(' '));
  assert.deepEqual([his.ok, his.joined], [true, mine.joined], JSON.stringify(his).slice(0, 400));
  for (const s of [bo, ada]) assert.equal(s('leave', id).ok, true);
});

test('two decks of that name: the name fits both, Ada\'s name and the id each bring Bo into the build she is in', async () => {
  const id = await deck('1,0,11'), mine = ada('join', id);
  assert.equal(mine.ok, true, JSON.stringify(mine).slice(0, 400));
  await waitFor(() => (bo('look').to_join ?? []).some((l) => l.includes(mine.joined)), 20_000);
  assert.equal(ways(`Bo, come and help me build ${DECK}!`).length, 2, 'by the name Bo cannot tell which');
  const which = bo('join', DECK), list = bo('look').to_join.filter((l) => l.includes(DECK));
  assert.deepEqual([which.ok, which.code, which.joined, which.choices?.length], [false, 'join-which', false, 2], JSON.stringify(which));
  assert.deepEqual(list.map((l) => l.includes('with Ada')), [true, false], JSON.stringify(list));
  // taking one down on half a name, or on a name two have: nothing begins, and no command is offered that would be refused: one is empty, one being built
  for (const words of [['tea'], [DECK]]) {
    const no = bo('join', ...words, 'down');
    assert.deepEqual([no.ok, ['being-built', 'nothing-to-take-down'].includes(no.code), no.joined, no.choices], [false, true, false, undefined], JSON.stringify(no).slice(0, 600));
  }
  // the names alone: what Ada says of herself, and Bo's own command with her name
  const mineSaid = 'Bo, come and join my tea deck!', told = ada('say', mineSaid);
  assert.deepEqual([told.ok, told.hint], [true, undefined], JSON.stringify(told));
  await heard(mineSaid);
  const named = bo('join', "Ada's tea deck");
  assert.deepEqual([named.ok, named.joined], [true, mine.joined], JSON.stringify(named).slice(0, 400));
  assert.equal(bo('leave', id).ok, true);
  // an id nobody can join is refused; the line handed back has the name, and may be said
  const body = ada('status').body, no = ada('say', `Come to ${body} at ${DECK}.`);
  assert.deepEqual([no.ok, no.sent, no.code, no.instead], [false, false, 'words-hold-an-id', `Come to Ada at ${DECK}.`], JSON.stringify(no));
  assert.equal(ada('say', no.instead).ok, true);
  for (const at of [mine.joined, id]) {
    const line = `Bo, help me with ${DECK}: join ${at}`, said = ada('say', line);
    assert.deepEqual([said.ok, typeof said.hint], [true, 'string'], JSON.stringify(said));
    await heard(line);
    const his = bo(...ways(line)[0].split(' '));
    assert.deepEqual([his.ok, his.joined], [true, mine.joined], JSON.stringify(his).slice(0, 400));
    assert.equal(bo('leave', id).ok, true);
  }
});

test('a thing with roles: joined by the words of its line in `look`, and by who is at it, each with the place wanted', async () => {
  assert.equal(ada('leave').ok, true); // the deck of the row before: `look` lists nothing to join while she is in it
  await waitFor(() => !ada('look').in, 20_000);
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)), made = god('place', 'eden:chess_table', '--in', ground.id, '--at', '4,0,4', '--title', 'Commons chess table');
  assert.equal(made.ok, true, JSON.stringify(made).slice(0, 400));
  const id = Object.values(made.names)[0], lineOf = (see) => (see('look').to_join ?? []).find((l) => l.includes(` (${id}`));
  const line = await waitFor(() => lineOf(ada), 20_000), label = line.slice(0, line.indexOf(` (${id}`)).replace(/"/g, '');
  const no = bo('join', 'chess', 'table', 'down');
  assert.deepEqual([no.ok, no.code, no.choices, / down`/.test(JSON.stringify(no))], [false, 'role-unknown', undefined, false], JSON.stringify(no).slice(0, 600));
  const mine = ada('join', ...label.split(' '), 'white');
  assert.deepEqual([mine.ok, mine.joined, mine.role], [true, id, 'white'], JSON.stringify(mine).slice(0, 400));
  await waitFor(() => /\bAda\b/.test(lineOf(bo) ?? ''), 20_000);
  const his = bo('join', "Ada's chess table", 'black');
  assert.deepEqual([his.ok, his.joined, his.role], [true, id, 'black'], JSON.stringify(his).slice(0, 400));
  for (const s of [bo, ada]) assert.equal(s('leave', id).ok, true);
});

test('soulsimulation/soulsimulation#12172: a chair one carries alone says so at `carry grip`, nobody walks, and the command it names takes it; a beam is walked to', async () => {
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)), put = (kind, at, title) => { const a = god('place', kind, '--in', ground.id, '--at', at, '--title', title); assert.equal(a.ok, true, JSON.stringify(a).slice(0, 400)); return Object.values(a.names)[0]; };
  const chair = put('eden:camp_chair', '-6,0,2', 'the fire chair'), beam = put('mars:rack_beam', '-6,0,8', 'the loose beam');
  const no = await waitFor(() => { const a = ada('carry', 'grip', chair, 'front'); return a.code === 'carry-thing-unseen' ? null : a; }, 20_000);
  assert.deepEqual([no.ok, no.code, no.try, no.sent], [false, 'carry-one-alone', `act pick_up ${chair}`, undefined], JSON.stringify(no).slice(0, 400));
  assert.deepEqual([ada('inspect', chair).moved_by, await waitFor(() => ada('inspect', beam).moved_by, 20_000)], [`one carries it: \`act pick_up ${chair}\``, `one carries it: \`act pick_up ${beam}\`; or two carry it together: \`help carry\``]);
  const by = ada(...no.try.split(' '), '--wait');
  assert.equal(by.phase, 'done', JSON.stringify(by).slice(0, 600));
  const walks = await waitFor(() => { const a = bo('carry', 'grip', beam, 'front'); return a.code === 'carry-thing-unseen' ? null : a; }, 20_000);
  assert.equal(walks.ok, true, JSON.stringify(walks).slice(0, 400));
});
