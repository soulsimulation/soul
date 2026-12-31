// An edit that waits (soulsimulation/soulsimulation#6470) on a real local world: N2's test world (an import-eden world: the open
// ground and a turned building) seeded with one Soul, a creator (`worldd seed --creator`) and the library entries it
// uses (a body, a table), served by `worldd serve` behind the real gateway; both homes keep those entries, as a pairing
// does. The world refuses a table placed where the Soul stands (BUILDSAFE); with --when-clear the creator's client
// answers `held`, naming the Soul, and places the table within 5 s of the Soul walking off, with no further command
// (A1). Held --within 1 while the Soul never moves, it is dropped after a minute, said in `held --done` (A2); a held
// edit cancelled is never sent (A3). Run as places.world.test.mjs is run (the kit's world programs, or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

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
import { current, ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6470-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['furniture-table.json', 'furniture/table.json']];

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
const cli = (path, home, args) => current(args, () => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // the world's entries, as a pairing keeps them (`<home>/kinds/*.json`)
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}

let soulHome, godHome, soulToken, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await ready(daemons[0]);
  await ready(daemons[1]);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const metres = (p) => p.map((v) => Math.round(v * 100) / 100);
/** The tables on the open ground within 0.5 m of (x, z), as the creator's copy has them. */
const tablesAt = ([x, , z]) => cli(GOD, godHome, ['describe']).nodes.filter((n) => /:table$/.test(n.kind) && Array.isArray(n.at) && Math.hypot(n.at[0] - x, n.at[2] - z) <= 0.5);
let ground, bodyId;
/** Where the Soul stands, once the creator's copy has it still and within 0.5 m of (x, z) (any spot, without one). */
const standing = (want) => waitFor(() => { const { at: p, moving } = cli(GOD, godHome, ['describe', bodyId]); return p && !moving && (!want || Math.hypot(p[0] - want[0], p[2] - want[1]) <= 0.5) ? p : null; }, 20_000);
const walk = (x, z) => { const w = cli(SOULS, soulHome, ['act', `walk:${x},${z}`, '--wait']); assert.equal(w.phase ?? w.final ?? w.result, 'done', JSON.stringify(w)); return standing([x, z]); };
const place = (at, ...more) => cli(GOD, godHome, ['place', 'eden:table', '--in', ground.id, '--at', at.join(','), ...more]);

test('A1: a table where the Soul stands is held, naming it; placed within 5 s of the Soul walking off, with no further command', async () => {
  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  bodyId = typeof body === 'string' ? body : body.id;
  const at = await walk(10, 6);
  console.log(`the Soul stands at ${metres(at)} m`);
  // The world's rule, as it is: the table is refused where the Soul stands.
  const plain = place(at);
  assert.deepEqual([plain.ok, plain.code], [false, 'edit.would-bury'], JSON.stringify(plain));
  assert.match(plain.fix, /--when-clear/);
  const held = place(at, '--when-clear');
  assert.equal(held.ok, true, JSON.stringify(held));
  assert.equal(held.sent, false);
  assert.equal(typeof held.held, 'number');
  assert.deepEqual(held.in_the_way.map((s) => s.body), [bodyId], 'the Soul in the way, named');
  assert.ok(Math.hypot(held.in_the_way[0].at[0] - at[0], held.in_the_way[0].at[1] - at[2]) <= 0.5, 'and where it is');
  const listed = cli(GOD, godHome, ['held']);
  assert.deepEqual(listed.held.map((h) => h.n), [held.held]);
  assert.equal(cli(GOD, godHome, ['status']).held, 1);
  await sleep(2000);
  assert.equal(tablesAt(at).length, 0, 'nothing is placed while the Soul stands there');
  await walk(16, 6);
  const t0 = Date.now();
  const [table] = await waitFor(() => { const t = tablesAt(at); return t.length ? t : null; }, 20_000);
  const done = cli(GOD, godHome, ['held', '--done']).done.find((d) => d.n === held.held);
  assert.deepEqual([done.outcome, done.sent, done.answer.ok], ['sent', true, true], JSON.stringify(done));
  // souls#6894: timed by the creator's client's own record of the world's answer (`held --done`'s `at`), not by when
  // this test's polling, a process started per look, next saw the table; negative when it was placed during the walk.
  const ms = Date.parse(done.at) - t0;
  console.log(`the table ${table.id} stood at ${metres(table.at)} m, placed ${ms} ms after the Soul had walked off`);
  assert.ok(ms <= 5000, `placed within 5 s: ${ms} ms`);
  // listen --follow's wait: the line the god's agent gets when it goes
  const heard = cli(GOD, godHome, ['listen', '1']);
  assert.ok((heard.events ?? []).some((e) => e.kind === 'held' && e.n === held.held && e.outcome === 'sent'), JSON.stringify(heard));
});

test('A3: a held edit cancelled is never sent, though the Soul walks off', async () => {
  const at = await standing([16, 6]);
  const held = place(at, '--when-clear');
  assert.equal(held.ok, true, JSON.stringify(held));
  const cancelled = cli(GOD, godHome, ['held', 'cancel', String(held.held)]);
  assert.deepEqual([cancelled.ok, cancelled.cancelled, cancelled.sent], [true, held.held, false], JSON.stringify(cancelled));
  await walk(16, 12);
  await sleep(3000);
  assert.equal(tablesAt(at).length, 0, 'nothing was sent');
  assert.equal(cli(GOD, godHome, ['held', '--done']).done.find((d) => d.n === held.held).outcome, 'cancelled');
  assert.equal(cli(GOD, godHome, ['held', 'cancel', String(held.held)]).code, 'held.unknown');
});

test('A2: --within 1 while the Soul never moves: dropped after a minute, nothing sent, said in held --done', async () => {
  const at = await standing([16, 12]);
  const held = place(at, '--when-clear', '--within', '1');
  assert.equal(held.ok, true, JSON.stringify(held));
  assert.equal(held.within, 1);
  await sleep(55_000);
  assert.deepEqual(cli(GOD, godHome, ['held']).held.map((h) => h.n), [held.held], 'still held before its minute');
  const done = await waitFor(() => cli(GOD, godHome, ['held', '--done']).done.find((d) => d.n === held.held), 15_000);
  console.log(`dropped: ${done.why}`);
  assert.deepEqual([done.outcome, done.sent, done.in_the_way[0].body], ['dropped', false, bodyId]);
  assert.deepEqual(cli(GOD, godHome, ['held']).held, []);
  assert.equal(tablesAt(at).length, 0, 'nothing was sent');
});

test('soulsimulation/soulsimulation#11633: what a selection moves onto a Soul waits for it, and is done once it has walked off', async () => {
  const at = await standing([16, 12]);
  const table = place([at[0] - 4, 0, at[2]]);
  assert.equal(table.ok, true, JSON.stringify(table));
  const by = ['select', '--ids', Object.values(table.names)[0], '--by', '4,0'];
  const plain = cli(GOD, godHome, by);
  assert.deepEqual([plain.ok, plain.code], [false, 'edit.would-bury'], JSON.stringify(plain));
  const held = cli(GOD, godHome, [...by, '--when-clear']);
  assert.deepEqual([held.ok, held.sent, held.in_the_way?.map((s) => s.body)], [true, false, [bodyId]], JSON.stringify(held));
  await sleep(5000);
  assert.equal(tablesAt(at).length, 0, 'nothing is moved while the Soul stands there');
  await walk(16, 6);
  await waitFor(() => tablesAt(at).length, 20_000);
  assert.deepEqual(cli(GOD, godHome, ['held']).held, []);
});

test('soulsimulation/soulsimulation#11633: a kind defined with --when-clear and nobody in the way is defined at once', () => {
  const record = { format: 'souls-entry/1', kind: 'yard:post', owner: 'thing', motion: { how: 'fixed' }, state: {}, forms: {}, geometry: { bounds_mm: [200, 900, 200] }, text: { name: 'post' } };
  const file = join(dir, 'post.json');
  writeFileSync(file, JSON.stringify(record));
  const a = cli(GOD, godHome, ['define', file, '--when-clear']);
  assert.deepEqual([a.ok, a.held], [true, undefined], JSON.stringify(a));
});

test('soulsimulation/soulsimulation#11610: a thing defined and put where the Soul stands waits for it: the kind at once, the thing once it has walked off', async () => {
  const at = await walk(24, 6), record = { format: 'souls-entry/1', kind: 'yard:stone', owner: 'thing', motion: { how: 'fixed' }, state: {}, forms: {}, geometry: { bounds_mm: [600, 600, 600], solids_mm: [[0, 0, 300, 300, 0, 0, 600]] }, text: { name: 'stone' } };
  const file = join(dir, 'stone.json');
  writeFileSync(file, JSON.stringify(record));
  const stones = () => cli(GOD, godHome, ['describe']).nodes.filter((n) => /^yard:stone/.test(n.kind));
  const a = cli(GOD, godHome, ['define', file, '--place', '--at', `${at[0]},${at[2]}`, '--when-clear', '--within', '3']);
  assert.deepEqual([a.ok, typeof a.held, a.within, a.in_the_way?.map((s) => s.body)], [true, 'number', 3, [bodyId]], JSON.stringify(a));
  await sleep(3000);
  assert.equal(stones().length, 0, 'nothing is put there while the Soul stands there');
  await walk(24, 12);
  await waitFor(() => stones().length, 20_000);
  const done = cli(GOD, godHome, ['held', '--done']).done.find((d) => d.n === a.held);
  assert.deepEqual([done.outcome, done.answer.ok], ['sent', true], JSON.stringify(done));
  assert.ok(done.waited_s >= 3 && done.waited_s < 60, `${done.waited_s} s`);
});
