// State by name, containers stocked, and a thing moved to another parent (soulsimulation/soulsimulation#6464) on a real local
// world: N2's test world (an import-eden world: the open ground and a turned building with rooms) seeded with one Soul,
// a creator (`worldd seed --creator`) and the library entries it uses (a body, a candle, a postbox and its letter, a
// table), served by `worldd serve` behind the real gateway. Both homes keep those entries in their kinds folder, as a
// pairing does. The creator lights a candle by name and puts it out; places a stocked postbox the seeded Soul collects
// a letter from; and moves a named table from one room to another, its words and state kept, under a new id. Run as
// places.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// build). Fake minds; its own folder under the OS temp dir.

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
import { indexOf, rot, worldPose } from './named.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6464-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['lights-candle.json', 'lights/candle.json'], ['signage-postbox.json', 'signage/postbox.json'],
  ['signage-letter.json', 'signage/letter.json'], ['furniture-table.json', 'furniture/table.json'], ['construction-rack_upright.json', 'construction/rack_upright.json'], ['camp-campfire.json', 'camp/campfire.json']];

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

/** A yes-or-no as the world keeps it: 1 or 0 (a place or set may send true or false). */
const yes = (v) => v === true || v === 1, no = (v) => v === false || v === 0;
const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
/** A thing's fields by name, as describe <id> reads them, waited for until `want` takes them. */
const fieldsOf = (id, want) => waitFor(() => { const d = cli(GOD, godHome, ['describe', id]); return d.ok && want(d.fields) ? d.fields : null; }, 10_000);

test('A1: a candle placed --state lit=true is lit; set <id> lit false puts it out; a name its kind lacks is refused', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const candle = placed(cli(GOD, godHome, ['place', 'eden:candle', '--in', ground.id, '--at', '10,0,6', '--state', 'lit=true']));
  await fieldsOf(candle, (f) => yes(f.lit));
  assert.equal(cli(GOD, godHome, ['set', candle, 'lit', 'false']).ok, true);
  await fieldsOf(candle, (f) => no(f.lit));
  const unknown = cli(GOD, godHome, ['set', candle, 'burning', 'true']);
  assert.deepEqual([unknown.ok, unknown.code, unknown.names], [false, 'state.unknown', ['lit']], JSON.stringify(unknown));
  // a value the field does not take is refused with what it takes, by set and by place, and nothing is sent
  for (const wrong of [['set', candle, 'lit', 'yes'], ['place', 'eden:candle', '--in', ground.id, '--at', '10,0,7', '--state', 'lit=on']]) {
    const said = cli(GOD, godHome, wrong);
    assert.deepEqual([said.ok, said.code, /lit is true or false, not "(yes|on)"/.test(said.detail), typeof said.fix], [false, 'state.value', true, 'string'], JSON.stringify(said));
  }
  await fieldsOf(candle, (f) => no(f.lit));
  assert.equal(cli(GOD, godHome, ['stock', candle]).code, 'place.no-stock');
});

test('a kind of one\'s own defined again with other states: `place --state`, `set`, `make --like` and `describe` go by the newest, and one placed before keeps its own', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const field = (n, type, more = {}) => ({ n, type, default: type === 'bool' ? false : 0, audience: { rule: 'everyone' }, ...more });
  const watch = (card, state) => JSON.stringify({ format: 'souls-entry/1', kind: 'mine:watch', owner: 'thing', geometry: { bounds_mm: [300, 300, 300] }, state, text: { card },
    looks: { shape: { shapes: [{ kind: 'box', at: [0, 150, 0], size: [300, 300, 300], round: 0, tint: 'brass', pitch: 0 }], round: 0, palette: { brass: '#b08d57' }, tags: ['watch'] } } });
  const first = cli(GOD, godHome, ['define', watch('A watch with a train.', { train: field(28, 'bool') })]);
  assert.equal(first.ok, true, JSON.stringify(first));
  const older = placed(cli(GOD, godHome, ['place', 'mine:watch', '--in', ground.id, '--at', '14,0,6', '--state', 'train=true']));
  const again = cli(GOD, godHome, ['define', watch('A watch that beats.', { clock: field(29, 'bool'), beats: field(30, 'int', { min: 0, max: 9 }) })]);
  assert.equal(again.ok, true, JSON.stringify(again));
  const newer = placed(cli(GOD, godHome, ['place', 'mine:watch', '--in', ground.id, '--at', '15,0,6', '--state', 'beats=7']));
  await fieldsOf(newer, (f) => f.beats === 7 || f['30'] === 7);
  const set = cli(GOD, godHome, ['set', newer, 'beats', '3']);
  assert.equal(set.ok, true, JSON.stringify(set));
  await fieldsOf(newer, (f) => f.beats === 3 || f['30'] === 3);
  assert.equal(cli(GOD, godHome, ['set', older, 'train', 'false']).ok, true);
  const picked = cli(GOD, godHome, ['select', '--ids', newer, '--set', 'beats=4']);
  assert.equal(picked.ok, true, JSON.stringify(picked));
  await fieldsOf(newer, (f) => f.beats === 4 || f['30'] === 4);
  const titled = cli(GOD, godHome, ['about', newer, '--title', 'land-artists-lane']);
  assert.equal(titled.ok, true, JSON.stringify(titled));
  const byName = await waitFor(() => { const d = cli(GOD, godHome, ['describe', 'land-artists-lane']); return d.ok ? d : null; });
  assert.equal(byName.id, newer, JSON.stringify(byName));
  const told = cli(GOD, godHome, ['describe', 'mine:watch']);
  assert.deepEqual(Object.keys(told.state ?? {}).sort(), ['beats', 'clock'], JSON.stringify(told));
  const like = cli(GOD, godHome, ['make', '--name', 'mine:tall_watch', '--like', 'mine:watch', '--height', '0.6']);
  assert.equal(like.ok, true, JSON.stringify(like));
  const tall = placed(cli(GOD, godHome, ['place', 'mine:tall_watch', '--in', ground.id, '--at', '16,0,6', '--state', 'beats=5']));
  await fieldsOf(tall, (f) => f.beats === 5 || f['30'] === 5);
});

test('a kind of one\'s own defined again larger and with other slots: `--scatter` keeps its new size free, `--on` takes a slot of the thing\'s own revision, `help` tells the newest once', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const slot = (kind, x) => ({ admits: 'thing', kinds: [kind], most: 1, at_mm: [x, 300, 0], fits_mm: [300, 300, 300] });
  const plinth = (card, mm, slots) => JSON.stringify({ format: 'souls-entry/1', kind: 'mine:plinth', owner: 'thing', geometry: { bounds_mm: [mm, 300, mm] }, slots, card: { text: 'card' }, text: { card } });
  const define = (...of) => { const d = cli(GOD, godHome, ['define', plinth(...of)]); assert.equal(d.ok, true, JSON.stringify(d)); };
  define('A small plinth.', 400, { lamp: slot('eden:candle', 0) });
  const small = placed(cli(GOD, godHome, ['place', 'mine:plinth', '--in', ground.id, '--at', '14,0,9']));
  define('A wide plinth.', 2400, { post: slot('eden:letter', -600), lamp: slot('eden:candle', 600) });
  const wide = placed(cli(GOD, godHome, ['place', 'mine:plinth', '--in', ground.id, '--at', '18,0,9']));
  const slots = {};
  for (const [name, on] of [['small', small], ['wide', wide]]) {
    const lit = placed(cli(GOD, godHome, ['place', 'eden:candle', '--on', on])), told = await waitFor(() => { const d = cli(GOD, godHome, ['describe', lit]); return d.ok ? d : null; });
    assert.equal(told.in[0].id, on);
    slots[name] = cli(GOD, godHome, ['describe', on]).slots;
    assert.deepEqual(Object.values(slots[name]).filter((x) => x.holds.length).map((x) => x.holds), [[lit]], JSON.stringify(slots[name]));
  }
  assert.deepEqual([Object.keys(slots.small).length, Object.keys(slots.wide).length], [1, 2], 'each has the slots of its own revision');
  const many = cli(GOD, godHome, ['place', 'mine:plinth', '--scatter', '5', '--area', '22,0,34,12']);
  assert.equal(many.ok, true, JSON.stringify(many));
  const stand = await waitFor(() => { const all = cli(GOD, godHome, ['describe']).nodes.filter((n) => n.kind === 'mine:plinth' && ![small, wide].includes(n.id)); return all.length >= 2 ? all : null; });
  const near = stand.flatMap((x, i) => stand.slice(i + 1).map((y) => Math.hypot(x.at[0] - y.at[0], x.at[2] - y.at[2])));
  assert.ok(Math.min(...near) >= 2.4, `each clear of the next, in m: ${near}`);
  const how = await waitFor(() => { const h = cli(SOULS, soulHome, ['help', 'plinth']); return /wide/.test(JSON.stringify(h)) ? h : null; });
  assert.deepEqual([how.howto.length, /A small plinth/.test(JSON.stringify(how))], [1, false], JSON.stringify(how));
});

/** The seeded Soul's body: it joins the first time this is asked. */
let own = null;
async function joined() {
  if (own) return own;
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  return (own = typeof body === 'string' ? body : body.id);
}

test('soulsimulation/soulsimulation#10850: a camp fire is put out and lit in plain words, and a word it has no act for sends nothing', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  await joined();
  const fire = placed(cli(GOD, godHome, ['place', 'eden:campfire', '--in', ground.id, '--at', '9,0,9', '--state', 'lit=true']));
  await fieldsOf(fire, (f) => yes(f.lit));
  await waitFor(() => (cli(SOULS, soulHome, ['find', 'fire']).found ?? []).find((r) => r.id === fire), 20_000);
  // refused, with the acts the fire does have: before, this was a walk to it, answered done
  const douse = cli(SOULS, soulHome, ['act', 'douse the fire', '--wait']);
  assert.deepEqual([douse.ok, douse.sent], [false, false], JSON.stringify(douse));
  assert.ok(JSON.stringify(douse).includes(`put_out:${fire}`) || /put_out/.test(douse.detail), JSON.stringify(douse));
  // in quotes, without them, and with the thing between the two words: each is the act, and the fire is as it says
  for (const [words, lit] of [[['put out the fire'], no], [['light', 'the', 'fire'], yes], [['put the fire out'], no], [['light the fire'], yes], [['put', 'out', 'the', 'fire'], no]]) {
    const did = cli(SOULS, soulHome, ['act', ...words, '--wait']);
    assert.deepEqual([did.ok, did.phase, did.resolved?.id], [true, 'done', fire], `${words.join(' | ')}: ${JSON.stringify(did)}`);
    await fieldsOf(fire, (f) => lit(f.lit));
  }
});

test('A2: a postbox placed --stocked holds letters, and the seeded Soul collects one from it', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const bodyId = await joined();
  const box = placed(cli(GOD, godHome, ['place', 'eden:postbox', '--in', ground.id, '--at', '12,0,8', '--state', 'locked=false', '--stocked']));
  const f = await fieldsOf(box, (x) => x.letters === 200);
  assert.ok(no(f.locked), 'unlocked, by name');
  const walked = cli(SOULS, soulHome, ['act', box, '--wait']);
  assert.equal(walked.phase ?? walked.final ?? walked.result, 'done', JSON.stringify(walked));
  const collected = cli(SOULS, soulHome, ['act', `collect:${box}`, '--wait']);
  assert.equal(collected.phase ?? collected.final ?? collected.result, 'done', JSON.stringify(collected));
  const letter = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((n) => /:letter/.test(n.kind)), 20_000);
  const frames = cli(GOD, godHome, ['describe', letter.id]).in.map((x) => x.id);
  console.log(`the Soul collected ${letter.id} from the stocked postbox; it is in ${frames.join(' < ')}`);
  assert.ok(frames.includes(bodyId), 'the letter is the Soul\'s, in its hand');
});

/** Where a thing is in the world (µm) and which way it faces, whatever its parents' turns. */
const posed = (id) => {
  const file = join(dir, 'posed.souls.json');
  assert.equal(cli(GOD, godHome, ['export', file]).ok, true);
  return worldPose(indexOf(JSON.parse(readFileSync(file, 'utf8'))), id);
};
const same = (q, was) => assert.ok(Math.abs(was.reduce((sum, c, k) => sum + c * q[k], 0)) > 0.999999, `facing as it did: ${q} for ${was}`);
const roomsOf = (nodes) => {
  const floors = new Set(nodes.filter((n) => /:floor/.test(n.kind)).map((n) => n.id));
  return nodes.filter((n) => floors.has(n.parent) && /:room/.test(n.kind));
};

test('A3: a table moved --in another room is one table there, with its title, aliases, description, state, hours and colours, under a new id', async () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes;
  const building = nodes.find((n) => /:building/.test(n.kind));
  const floors = new Set(nodes.filter((n) => n.parent === building.id && /:floor/.test(n.kind)).map((n) => n.id));
  const rooms = nodes.filter((n) => floors.has(n.parent) && /:room/.test(n.kind));
  // The first room that takes a table at its middle (metres in the room)
  let table, from;
  for (const r of rooms) {
    const a = cli(GOD, godHome, ['place', 'eden:table', '--in', r.id, '--at', '0,0,0', '--facing', 'e', '--title', 'oak table', '--alias', 'the big table', '--state', 'clean=false']);
    if (a.ok) { [table, from] = [placed(a), r]; break; }
  }
  assert.ok(table, 'a room of the test world\'s building with room for a table');
  assert.equal(cli(GOD, godHome, ['about', table, '--what', 'Scratched, and a little wobbly.']).ok, true);
  assert.equal(cli(GOD, godHome, ['describe', table]).in[0].id, from.id);
  // soulsimulation/soulsimulation#11583: its hours and its colours go with it too
  const LOOKS = ['81', '145'];
  for (const words of [['hours', table, '--open', '09:00-17:00'], ['recolor', table, '#cc2211']]) assert.equal(cli(GOD, godHome, words).ok, true, words.join(' '));
  const had = await fieldsOf(table, (f) => LOOKS.every((k) => f[k] !== undefined));
  const faced = posed(table).q;

  // Into another room, at its middle: refused whole (nothing changes) or done whole
  let moved, to;
  for (const r of rooms.filter((x) => x.id !== from.id)) {
    moved = cli(GOD, godHome, ['move', table, '--in', r.id, '--at', '0,0,0']);
    if (moved.ok) { to = r; break; }
    assert.equal(cli(GOD, godHome, ['describe', table]).in[0].id, from.id, 'a refused move changes nothing');
  }
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(moved.moved.was, table);
  assert.match(moved.moved.now, /^[0-9a-f]{32}-\d+$/);
  assert.notEqual(moved.moved.now, table, 'the answer names the new id');
  const now = moved.moved.now;
  const there = cli(GOD, godHome, ['describe', now]);
  assert.equal(there.in[0].id, to.id, 'in the other room');
  same(posed(now).q, faced);
  for (const f of ['4', '101', '106']) assert.ok(there.fields[f], `its words field ${f} carried`);
  assert.ok(no(there.fields.clean), 'its state kept');
  for (const f of LOOKS) assert.deepEqual(there.fields[f], had[f], `field ${f} carried as it was`);
  assert.equal(moved.not_carried, undefined, JSON.stringify(moved.not_carried));
  assert.equal(cli(GOD, godHome, ['describe', table]).code, 'edit.node-missing', 'the old id is gone');
  assert.equal(cli(GOD, godHome, ['describe']).nodes.filter((n) => /:table/.test(n.kind)).length, 1, 'one table');
  // A Soul finds it by its title, its alias and its description, at its new id, named as before
  for (const words of ['oak table', 'the big table', 'wobbly']) {
    const row = await waitFor(() => (cli(SOULS, soulHome, ['find', words]).found ?? []).find((r) => r.id === now), 20_000);
    assert.equal(row.name, 'oak table');
  }
});

test('soulsimulation/soulsimulation#11583: the size a thing was placed with goes with it into a room', async () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes, ground = nodes.find((n) => /:ground$/.test(n.kind));
  // field 23, millionths: no `set` gives a standing thing another one
  const candle = placed(cli(GOD, godHome, ['batch', JSON.stringify([{ op: 'place', name: 1, kind: 'eden:candle', in: ground.id, at: [14, 0, 14], fields: { 23: 900_000 } }])]));
  const had = await fieldsOf(candle, (f) => f['23'] !== undefined);
  let moved;
  for (const r of roomsOf(nodes)) { moved = cli(GOD, godHome, ['move', candle, '--in', r.id, '--at', '0,0,0']); if (moved.ok) break; }
  assert.equal(moved.ok, true, JSON.stringify(moved));
  assert.equal(moved.not_carried, undefined, JSON.stringify(moved.not_carried));
  assert.deepEqual(cli(GOD, godHome, ['describe', moved.moved.now]).fields['23'], had['23']);
  assert.equal(cli(GOD, godHome, ['remove', moved.moved.now]).ok, true);
});

test('soulsimulation/soulsimulation#11608: a count and a colour are one edit, and one undo takes all of it back', async () => {
  const tables = () => cli(GOD, godHome, ['describe']).nodes.filter((n) => /:table/.test(n.kind)).map((n) => n.id), before = tables();
  const said = cli(GOD, godHome, ['place', 'eden:table', '--at', '30,20', '--count', '3', '--colour', 'red']);
  assert.equal(said.ok, true, JSON.stringify(said));
  const made = await waitFor(() => { const more = tables().filter((id) => !before.includes(id)); return more.length === 3 ? more : null; }, 10_000);
  for (const id of made) await fieldsOf(id, (f) => f['145'] !== undefined);
  assert.equal(cli(GOD, godHome, ['undo']).ok, true);
  await waitFor(() => tables().length === before.length, 10_000);
});

test('soulsimulation/soulsimulation#9791: a table moved --in a room with no --at faces as it did', () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes, ground = nodes.find((n) => /:ground$/.test(n.kind));
  const table = placed(cli(GOD, godHome, ['place', 'eden:table', '--in', ground.id, '--at', '20,0,8', '--facing', 'e'])), was = posed(table).q;
  let moved;
  for (const r of roomsOf(nodes)) { moved = cli(GOD, godHome, ['move', table, '--in', r.id]); if (moved.ok) break; }
  assert.equal(moved.ok, true, JSON.stringify(moved));
  same(posed(moved.moved.now).q, was);
});

test('soulsimulation/soulsimulation#9791: a rack frame moved --in a room lies there as it lay, its middle over the spot and on the floor', () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes, ground = nodes.find((n) => /:ground$/.test(n.kind));
  const frame = placed(cli(GOD, godHome, ['place', 'mars:rack_upright', '--in', ground.id, '--at', '26,0,8', '--facing', 'e'])), was = posed(frame).q;
  assert.ok(Math.abs(rot(was, [0, 1, 0])[1]) < 0.01, 'the world laid it down');
  let moved, room;
  for (room of roomsOf(nodes)) { moved = cli(GOD, godHome, ['move', frame, '--in', room.id, '--at', '0,0,0']); if (moved.ok) break; }
  assert.equal(moved.ok, true, JSON.stringify(moved));
  const now = posed(moved.moved.now), up = rot(now.q, [0, 1_219_000, 0]), middle = now.at.map((c, k) => c + up[k]), spot = posed(room.id).at;
  const off = middle.map((c, k) => Math.round((c - spot[k]) / 1000));
  assert.ok(Math.abs(off[0]) <= 2 && Math.abs(off[2]) <= 2 && Math.abs(off[1] - 38) <= 2, `its middle is off the spot by ${off} mm; half its thickness is 38 mm`);
  same(now.q, was);
});
