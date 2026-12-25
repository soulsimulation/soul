// souls#7944 on a real local world: a shared meal near where a Soul stands and a party beyond `to_join`'s reach, each
// placed with a title of its own, as Eden's are, and each on (another Soul cooks at the meal). Before anyone hosts the
// party, `look` lists the meal by its name and what it is for, and says nothing of the party. Once a third Soul hosts
// it, the party is on too: `look` points to it by its name, its distance, what it is for and `find <its name>`, and
// `find party` puts the party first.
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
import { purposeOf } from './gathering.mjs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-7944-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['food-shared_meal.json', 'food/shared_meal.json'], ['food-ladle.json', 'food/ladle.json'], ['food-spoon.json', 'food/spoon.json'], ['celebration-party.json', 'celebration/party.json']];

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
const toJoin = (s) => (cli(SOULS, s.home, ['look']).to_join ?? []).map(String);

test('souls#7944: look names the meal near and the party on far by what each is, and find party puts the party first', async () => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const meal = placed(cli(GOD, god.home, ['place', 'eden:shared_meal', '--in', ground.id, '--at', '9,0,9', '--title', 'Shared meal table']));
  const party = placed(cli(GOD, god.home, ['place', 'eden:party', '--in', ground.id, '--at', '60,0,5', '--title', 'Party table']));

  // Another Soul cooks at the meal: it is on. From where the first stands, the meal near is named by its own name and
  // what it is for; the party, hosted by nobody, is not on: nothing points to it.
  await waitFor(() => toJoin(c).some((l) => l.includes(meal)), 20_000);
  const cooks = cli(SOULS, c.home, ['join', meal, 'cook', '--wait']);
  assert.equal(cooks.ok, true, JSON.stringify(cooks).slice(0, 400));
  // what it is for, in the kit's own words for a shared meal (its card), and then who holds its roles: the cook. The
  // card's own words name a cook, so the line is waited for until the cook's holder follows them, not by "cook ".
  const mealFor = purposeOf(JSON.parse(readFileSync(join(KINDS, 'food/shared_meal.json'), 'utf8')));
  assert.ok(mealFor, 'the kit says what a shared meal is for');
  const mealLine = await waitFor(() => toJoin(a).find((l) => l.includes(meal) && l.includes(`, ${mealFor}, cook `)), 30_000);
  assert.ok(mealLine.startsWith('the shared meal "Shared meal table" ('), `${mealLine} names the meal by its own name`);
  assert.match(mealLine, /you are not a member/i);
  const near = cli(SOULS, a.home, ['status']).gathering;
  assert.equal(near?.id, meal);
  assert.equal(near.role, null);
  assert.match(near.say, /you are near the shared meal and are not a member/);
  const member = await waitFor(() => {
    const gathering = cli(SOULS, c.home, ['status']).gathering;
    return gathering?.role === 'cook' && gathering;
  });
  assert.equal(member.id, meal);
  assert.match(member.say, /you are the cook at the shared meal/);
  assert.ok(!toJoin(a).some((l) => l.includes('Party table')), 'a party nobody hosts is not on');

  // Another Soul hosts the party: it is on now, and `look` points to it with its distance and `find <its name>`.
  const hosted = cli(SOULS, b.home, ['join', party, 'host', '--wait']);
  assert.equal(hosted.ok, true, JSON.stringify(hosted).slice(0, 400));
  const partyLine = await waitFor(() => toJoin(a).find((l) => l.includes('"Party table" is on now')), 60_000);
  assert.match(partyLine, /^the party "Party table" is on now, \d+ m [NESW]{1,2} \(a party: one Soul hosts at the cake[^)]*\): to go there, `find Party table`$/, partyLine);
  const lines = toJoin(a);
  assert.ok(lines.some((l) => l.includes(meal) && l.includes(mealFor)), `the meal is still listed as a meal: ${lines}`);
  assert.ok(!lines.some((l) => l.includes(meal) && /\bparty\b/i.test(l)), `nothing calls the meal a party: ${lines}`);

  // `find party` and the command the line gives both put the party first.
  for (const words of [['party'], ['Party', 'table']]) {
    const found = cli(SOULS, a.home, ['find', ...words]).found ?? [];
    assert.equal(found[0]?.id, party, `find ${words.join(' ')}: ${JSON.stringify(found.slice(0, 3))}`);
  }
});
