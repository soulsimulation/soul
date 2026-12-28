// A god announces a thing (soulsimulation/soulsimulation#6475) on a real local world: N2's test world seeded with one Soul, a
// creator (`worldd seed --creator`) and the library entries it uses (a body, a calendar entry, a dance floor, a table),
// served by `worldd serve` behind the real gateway; both homes keep those entries, as a pairing does. The creator places
// a dance floor with `--announce`: one edit of two operations, and the seeded Soul's `whatson` lists the notice at it.
// `announce <id>` puts one at a table already there; `undo` after `place --announce` takes back thing and notice
// together. Run as places.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and
// SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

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
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6475-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['calendar-entry.json', 'calendar/entry.json'], ['together-dance_floor.json', 'together/dance_floor.json'],
  ['furniture-table.json', 'furniture/table.json']];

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
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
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
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return answer.names; };
const notices = () => cli(GOD, godHome, ['describe']).nodes.filter((n) => /:calendar_entry/.test(n.kind));
/** The Soul's `whatson` row titled `words`, waited for as the edit reaches its copy. */
const onFor = (words) => waitFor(() => (cli(SOULS, soulHome, ['whatson']).on ?? []).find((r) => r.title === words), 20_000);
const ground = () => cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));

test('A1: place --announce is one edit of two places; the seeded Soul\'s whatson lists the notice as the thing\'s', async () => {
  const g = ground(), before = notices().length;
  const names = placed(cli(GOD, godHome, ['place', 'eden:dance_floor', '--in', g.id, '--at', '24,0,24', '--announce', 'Dancing here tonight']));
  assert.deepEqual(Object.keys(names).sort(), ['1', '2', '3'], 'the thing, its notice and the notice\'s place link (#8543), in one edit');
  const floor = cli(GOD, godHome, ['describe', names[1]]), notice = cli(GOD, godHome, ['describe', names[2]]);
  assert.match(notice.kind, /:calendar_entry/);
  assert.equal(notice.in?.[0]?.id ?? notice.in, floor.in?.[0]?.id ?? floor.in, 'the notice is in the thing\'s parent');
  const off = Math.hypot(notice.at[0] - floor.at[0], notice.at[2] - floor.at[2]);
  assert.ok(off > 0 && off < 8, `beside the floor, ${off} m from its middle`);
  // a solid thing: with the notice at its own spot the world refused both, wherever it was put
  const stool = placed(cli(GOD, godHome, ['place', 'eden:stool', '--at', '34,24', '--announce', 'A new stool']));
  assert.deepEqual([34, 24], [0, 2].map((k) => cli(GOD, godHome, ['describe', stool[1]]).at[k]), 'the stool where it was asked for');
  assert.equal(cli(GOD, godHome, ['undo']).ok, true);
  assert.equal(notices().length, before + 1);
  const row = await onFor('Dancing here tonight');
  console.log(`whatson: ${JSON.stringify(row)}`);
  assert.equal(row.phase, 'on');
  assert.equal(row.forMinutes, 60);
  assert.equal(row.placeId, names[1], 'at the dance floor: the notice is tied to it (#8543)');
  assert.equal(row.untrusted, true, 'the god\'s words reach the Soul as data');
  // whatson's row says the place; how far the notice is, the Soul's find says of the thing it stands at, once it has a body
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const near = await waitFor(() => (cli(SOULS, soulHome, ['find', 'dance floor']).found ?? []).find((r) => r.id === names[1] && Number.isFinite(r.metres)), 20_000);
  console.log(`the Soul finds the dance floor the notice is at ${near.metres} m away`);
});

test('A2: announce <id> puts the notice beside a thing already there; undo after place --announce takes both back', async () => {
  const g = ground();
  const [table] = Object.values(placed(cli(GOD, godHome, ['place', 'eden:table', '--in', g.id, '--at', '8,0,14'])));
  const said = cli(GOD, godHome, ['announce', table, 'Tea at the table', '--for', '30']);
  const [notice] = Object.values(placed(said));
  const t = cli(GOD, godHome, ['describe', table]), n = cli(GOD, godHome, ['describe', notice]);
  // beside the table, in its parent: the world refuses a notice that stands through it (edit.overlaps-thing)
  assert.equal(String(n.in?.[0]?.id ?? n.in), String(t.in?.[0]?.id ?? t.in), 'in the table\'s parent');
  const apart = Math.hypot(n.at[0] - t.at[0], n.at[2] - t.at[2]);
  assert.ok(apart > 0 && apart < 3, `beside the table's spot, ${apart} m off`);
  const row = await onFor('Tea at the table');
  assert.equal(row.forMinutes, 30);
  assert.equal(row.placeId, table, 'at the table: the notice is tied to it (#8543)');

  const before = cli(GOD, godHome, ['describe']).nodes.length;
  const names = placed(cli(GOD, godHome, ['place', 'eden:dance_floor', '--in', g.id, '--at', '-24,0,24', '--announce', 'Last dance']));
  await onFor('Last dance');
  assert.equal(cli(GOD, godHome, ['describe']).nodes.length, before + 2, 'the thing and its notice (the link is no node)');
  const undone = cli(GOD, godHome, ['undo']);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const left = await waitFor(() => { const ids = new Set(cli(GOD, godHome, ['describe']).nodes.map((x) => x.id)); return !ids.has(names[1]) && !ids.has(names[2]) ? ids : null; }, 10_000);
  assert.equal(left.size, before, 'one undo took the thing and its notice back');
  await waitFor(() => !(cli(SOULS, soulHome, ['whatson']).on ?? []).some((r) => r.title === 'Last dance'), 20_000);
});
