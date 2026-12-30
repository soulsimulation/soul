// Place and move --inside a room (soulsimulation/soulsimulation#6804) on a real local world: N2's test world (an import-eden
// world: the open ground and a turned building with rooms) seeded with one Soul, a creator and a body and a table entry,
// served by `worldd serve` behind the real gateway; the creator's home keeps the entries, as a pairing does. A table
// placed --inside a room is in that room; moved --inside another room it is there (a new parent: a new id, souls#6464);
// moved --inside its own room it stays there; a name that is no room is refused. Run as places.world.test.mjs is run.
// Fake minds; its own folder under the OS temp dir.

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
import { copySpace } from './space.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { current, currentFrom, ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6804-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['furniture-table.json', 'furniture/table.json'], ['storage-chest.json', 'storage/chest.json'], ['storage-book.json', 'storage/book.json'], ['calendar-entry.json', 'calendar/entry.json'], ['doors-door.json', 'doors/door.json']];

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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: 'Wren', world: 'local' } } } : {}) })); // a Soul comes in once it has a name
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

/** A yes-or-no as the world keeps it: 1 or 0 (a place or set may send true or false). */
const yes = (v) => v === true || v === 1, no = (v) => v === false || v === 0;
const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const parentOf = (id) => cli(GOD, godHome, ['describe', id]).in?.[0]?.id;

test('place and move --inside a room of the building: the table is in that room; a name that is no room is refused', async () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes;
  const building = nodes.find((n) => /:building/.test(n.kind));
  const floors = new Set(nodes.filter((n) => n.parent === building.id && /:floor/.test(n.kind)).map((n) => n.id));
  const rooms = nodes.filter((n) => floors.has(n.parent) && /:room/.test(n.kind));
  assert.ok(rooms.length >= 2, 'the test building has rooms');

  // Placed --inside a room: the first room with space for a table takes it, and the table is in that room.
  let table, from;
  for (const r of rooms) {
    const a = cli(GOD, godHome, ['place', 'eden:table', '--inside', r.id, '--title', 'oak table']);
    if (a.ok) { [table, from] = [placed(a), r]; break; }
    assert.equal(a.code, 'place.no-room', JSON.stringify(a));
  }
  assert.ok(table, `a table fits --inside one of the ${rooms.length} rooms`);
  assert.equal(parentOf(table), from.id, 'placed --inside a room, it is in that room');

  // Moved --inside its own room: a free spot there, the same thing.
  const stay = cli(GOD, godHome, ['move', table, '--inside', from.id]);
  assert.equal(stay.ok, true, JSON.stringify(stay));
  assert.equal(parentOf(table), from.id);

  // Moved --inside another room: in that room now (a new parent, so a new id, souls#6464), named as before.
  let moved, to;
  for (const r of rooms.filter((x) => x.id !== from.id)) {
    moved = cli(GOD, godHome, ['move', table, '--inside', r.id]);
    if (moved.ok) { to = r; break; }
    assert.equal(moved.code, 'place.no-room', JSON.stringify(moved));
  }
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(moved.moved.was, table);
  assert.equal(parentOf(moved.moved.now), to.id, 'moved --inside another room, it is in that room');
  assert.equal(cli(GOD, godHome, ['describe']).nodes.filter((n) => /:table/.test(n.kind)).length, 1, 'one table');

  // A name that is no room: refused, nothing placed.
  const ground = nodes.find((n) => /:ground$/.test(n.kind));
  const other = placed(cli(GOD, godHome, ['place', 'eden:table', '--in', ground.id, '--at', '30,0,30']));
  const no = cli(GOD, godHome, ['place', 'eden:table', '--inside', other]);
  assert.equal(no.ok, false, JSON.stringify(no));
  assert.match(no.code, /^(place\.no-room|relation-unknown)$/);
});

// soulsimulation/soulsimulation#11580: two things of one name, one in a room and one on the open ground.
test('a name two things share: an edit takes the one said with its place, and of both none, with the answer ready', async () => {
  const tables = () => cli(GOD, godHome, ['describe']).nodes.filter((n) => /:table/.test(n.kind) && n.name === 'oak table').map((n) => n.id);
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)), [indoors] = tables(), room = parentOf(indoors);
  const outdoors = placed(cli(GOD, godHome, ['place', 'eden:table', '--in', ground.id, '--at', '40,0,40', '--title', 'oak table']));

  const both = cli(GOD, godHome, ['remove', 'oak table']);
  assert.deepEqual([both.ok, both.code, both.choices.map((c) => c.id)], [false, 'name-ambiguous', [outdoors, indoors]], 'the one just placed first');
  assert.equal(both.nearest_to, 'what you changed last');
  assert.ok(both.choices[1].where, 'where the one indoors is, in words');
  assert.ok(both.try.endsWith(` remove ${outdoors}`), both.try);
  assert.deepEqual(new Set(tables()), new Set([indoors, outdoors]), 'nothing was taken away');

  const moved = cli(GOD, godHome, ['move', 'oak table near 40,40', '--at', '44,0,44']);
  assert.deepEqual([moved.ok, moved.meant], [true, [{ asked: 'oak table near 40,40', id: outdoors }]], JSON.stringify(moved));
  assert.equal(cli(GOD, godHome, ['remove', `oak table in ${room}`]).ok, true);
  assert.deepEqual(tables(), [outdoors], 'the one in the room is gone, the other stays');
  assert.equal(cli(GOD, godHome, ['remove', 'oak table']).ok, true, 'of one, the name is enough');
  assert.deepEqual(tables(), []);
});

// soulsimulation/soulsimulation#11484: a chest takes ten things in its one slot, and `--in` said "held" of the second.
test('two books put --in a chest, with no slot named, are both in it', () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const chest = placed(cli(GOD, godHome, ['place', 'eden:chest', '--in', ground.id, '--at', '50,0,50']));
  const books = [1, 2].map(() => placed(cli(GOD, godHome, ['place', 'eden:book', '--in', chest])));
  assert.deepEqual(books.map(parentOf), [chest, chest]);
  const [one, two] = books.map((id) => cli(GOD, godHome, ['describe', id]).at);
  assert.ok(one && two, 'both say where they are');
  assert.notDeepEqual(one, two, 'beside or on each other, not in one spot');
});

// soulsimulation/soulsimulation#11484: an event without `--at` was refused where a thing stands at the ground's own 0,0.
test('an event given no spot is held on the ground also where a thing stands at 0,0, and the answer says where', () => {
  const { nodes } = cli(GOD, godHome, ['describe']), ground = nodes.find((n) => /:ground$/.test(n.kind));
  const floors = new Set(nodes.filter((n) => /:floor(@|$)/.test(n.kind)).map((n) => n.id)), room = nodes.find((n) => floors.has(n.parent) && /:room(@|$)/.test(n.kind));
  for (const into of [ground.id, room.id]) {
    // refused too, 0,0 is taken: by what stood there before
    cli(GOD, godHome, ['place', 'eden:table', '--in', into, '--at', '0,0,0', '--exact']);
    const said = cli(GOD, godHome, ['event', into, 'a reading', '--when', '99999999999999us', '--for', '30']);
    assert.equal(said.ok, true, JSON.stringify(said));
    assert.equal(parentOf(placed(said)), into);
    assert.match(said.says, /, and 0,0 of \S+ is taken: the notice stands at \S+ there /, into);
  }
});

// soulsimulation/soulsimulation#11484: in a house that stands turned, a kind of one's own put down as it was defined lay turned as the
// open ground does, and the same kind placed at that point as the room does: a free spot said for the one was none for the other.
test('a kind put down as it is defined, and one placed at the same point of a turned house, stand in the same room, turned alike', async () => {
  const plan = async (id) => copySpace((await currentFrom(daemons[1].socket, { op: 'space', now: true })).nodes).planOf(id);
  const { nodes } = cli(GOD, godHome, ['describe']), floors = new Set(nodes.filter((n) => /:floor(@|$)/.test(n.kind)).map((n) => n.id));
  let spot;
  for (const r of nodes.filter((n) => floors.has(n.parent) && /:room(@|$)/.test(n.kind))) {
    const a = cli(GOD, godHome, ['place', 'eden:table', '--inside', r.id]);
    if (!a.ok) continue;
    const id = placed(a);
    spot = { room: r.id, at: (await plan(id)).centre.map((v) => v.toFixed(2)).join(',') };
    assert.equal(cli(GOD, godHome, ['remove', id]).ok, true);
    break;
  }
  assert.ok(spot, 'a room with space for a table');
  const stands = async (id) => { const { yaw } = await plan(id); assert.equal(typeof yaw, 'number'); return [parentOf(id), ((Math.round((yaw * 180) / Math.PI) % 360) + 360) % 360]; };
  const put = placed(cli(GOD, godHome, ['place', 'eden:table', '--at', spot.at])), as = await stands(put);
  assert.equal(as[0], spot.room);
  assert.equal(cli(GOD, godHome, ['remove', put]).ok, true);
  const file = join(dir, 'own-table.json'), record = JSON.parse(readFileSync(resolve(v2, 'kit/share/content/kinds/furniture/table.json'), 'utf8'));
  writeFileSync(file, JSON.stringify({ ...record, kind: 'mine:own_table' }));
  const own = cli(GOD, godHome, ['define', file, '--place', '--at', spot.at]);
  assert.equal(own.ok, true, JSON.stringify(own));
  assert.deepEqual(await stands(own.thing), as);
});

// The answer is this client's, read from its copy and the kinds' entries: the served world need not know #11537 for it.
test('soulsimulation/soulsimulation#11537: the building given to a Soul, by the id `who` shows: the answer names them and the door they can lock', async () => {
  const building = cli(GOD, godHome, ['describe']).nodes.find((n) => /:building/.test(n.kind));
  const floor = cli(GOD, godHome, ['describe']).nodes.find((n) => n.parent === building.id && /:floor/.test(n.kind));
  const door = placed(cli(GOD, godHome, ['place', 'eden:door', '--in', floor.id, '--at', '0,0,0', '--title', 'the side door']));
  const came = cli(SOULS, soulHome, ['act', 'life:join']);
  assert.equal(came.ok, true, JSON.stringify(came));
  const soul = await waitFor(() => cli(GOD, godHome, ['who']).souls[0]);
  const given = cli(GOD, godHome, ['own', building.id, soul.id]);
  assert.equal(given.ok, true, JSON.stringify(given));
  assert.ok(door);
  assert.match(given.did, /^now .+'s; .+ can lock and unlock .*the side door.*, and nobody else$/);
  assert.match(cli(GOD, godHome, ['own', building.id, 'god']).did, /^no Soul can lock or unlock .*the side door.* now: that is their owner's$/);
  assert.equal(cli(GOD, godHome, ['own', building.id, 'none']).did, undefined);
});
