// soulsimulation/soulsimulation#11540 on a real local world: a tower a creator says in one line of a kit is lived in. N2's test
// world seeded with one Soul and a creator, served by `worldd serve` behind the real gateway. The creator defines a round
// tower of three storeys and places it with a chair at the top; the Soul opens its door, climbs both stairs, sits down up
// there and comes out again. Taken away it is gone with its rooms, and undone it stands again. Run as
// places.world.test.mjs is run (WORLDD, GATEWAYD, TESTWORLD, ASSETS_CHECK and SOULS_REPLICA_PKG naming a build). Fake
// minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HOUSES } from '../../test/houses.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(bin('gatewayd')), 'assets-check');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld'), ASSETS_CHECK]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11540-'));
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
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  for (const [to, from] of kindFiles()) cpSync(from, join(home, 'kinds', to));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

/** The library's records, by a name for each: a house is furnished from all of them. */
const kindFiles = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));

let soulHome, godHome, bodyId;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of kindFiles()) cpSync(from, join(entries, to));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries'), '--uploads', join(dir, 'uploads'), '--assets-check', ASSETS_CHECK], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  bodyId = typeof body === 'string' ? body : body.id;
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const node = (id) => cli(GOD, godHome, ['describe', id]);
let ground;
const groundId = () => (ground ??= cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id);

function place(kind, at) {
  const said = cli(GOD, godHome, ['place', kind, '--in', groundId(), '--at', at]);
  assert.equal(said.ok, true, JSON.stringify(said));
  return Object.values(said.names)[0];
}
const act = (...words) => cli(SOULS, soulHome, ['act', ...words, '--wait']);
const spot = () => node(bodyId);
/** The Soul walks to a cup set down at `at`, and is within 1.5 m of it. */
async function walksOut(at) {
  const cup = place('eden:cup', at), [x, z] = at.split(',').map(Number), went = act(`walk:${cup}`);
  assert.notEqual(went.ok, false, JSON.stringify(went));
  await waitFor(() => { const b = spot(); return b.in?.[0]?.id === groundId() && Math.hypot(b.at[0] - x, b.at[2] - z) < 1.5; }, 40_000).catch(() => assert.fail(`the Soul did not come out: ${JSON.stringify(spot())}`));
}
const sits = async (id) => {
  const sat = act(`sit:${id}`);
  assert.notEqual(sat.ok, false, JSON.stringify(sat));
  await waitFor(() => JSON.stringify(spot().in ?? '').includes(id), 40_000).catch(() => assert.fail(`the Soul does not sit there: ${JSON.stringify(spot())}`));
};

const nodes = () => cli(GOD, godHome, ['describe']).nodes;
let tower;
const within = (kind) => {
  const all = nodes(), inside = (n) => { for (let p = n; p; p = all.find((x) => x.id === p.parent)) if (p.id === tower) return true; return false; };
  return all.filter((n) => inside(n) && kind.test(n.kind));
};

test('a tower said in one line: placed, its storeys, stairs and door are there', () => {
  const file = join(dir, 'tower.json');
  writeFileSync(file, JSON.stringify({ name: 'tower', building: { round: 6, storeys: ['hall', 'library', 'reading room'] } }));
  const said = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine']);
  assert.equal(said.ok, true, JSON.stringify(said));
  tower = place('mine:tower', '30,0');
  for (const [kind, n] of [['floor', 3], ['room', 3], ['door', 1]]) assert.equal(within(new RegExp(`:${kind}(@|$)`)).length, n, kind); // furnished, it has floor lamps too
});

test('the Soul opens its door, climbs to the top, sits down there and comes out', async () => {
  const top = within(/:room/).find((n) => /reading/i.test(JSON.stringify(node(n.id))));
  assert.ok(top, 'the reading room');
  const put = cli(GOD, godHome, ['place', 'eden:chair', '--inside', top.id]);
  assert.equal(put.ok, true, JSON.stringify(put));
  const chair = Object.values(put.names)[0];
  await sits(chair);
  assert.equal(node(chair).in[0].id, top.id);
  act('rise');
  await walksOut('30,9');
});

test('taken away it is gone with its rooms, and undone it stands again', () => {
  const gone = cli(GOD, godHome, ['remove', tower]);
  assert.equal(gone.ok, true, JSON.stringify(gone));
  assert.equal(within(/./).length, 0);
  const back = cli(GOD, godHome, ['undo']);
  assert.equal(back.ok, true, JSON.stringify(back));
  assert.equal(nodes().filter((n) => /:room/.test(n.kind) && /reading/i.test(JSON.stringify(node(n.id)))).length, 1);
});

test('soulsimulation/soulsimulation#11667: the Soul goes in by the door that was asked for, stands at the window that was asked for, and sees through it what stands outside', async () => {
  const [X, Z] = [30, 24], file = join(dir, 'garden_house.json');
  writeFileSync(file, JSON.stringify({ name: 'garden_house', building: { size: [8, 6], storeys: ['living room'], openings: { south: [{ door: 1.2, at: 2 }, { window: 2.4, sill: 0.5, at: 5.5 }], north: [] } } }));
  const put = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine', '--place', '--at', `${X},${Z}`, '--bare']);
  assert.deepEqual([put.ok, put.placed?.ok, put.placed?.furnished], [true, true, undefined], JSON.stringify(put));
  tower = put.thing;
  const [door, ...more] = await waitFor(() => { const d = within(/:door/); return d.length && d; }), [room] = within(/:room/);
  assert.equal(more.length, 0, 'one way in');
  // an own place in the house or on the ground: the house isn't turned
  const inHouse = (n) => { const [x, , z] = node(n).at; return [x > X / 2 ? x - X : x, z > Z / 2 ? z - Z : z]; };
  assert.ok(Math.abs(inHouse(door.id)[0] + 2) < 0.1, `the door is 2 m from the left end: ${JSON.stringify(node(door.id))}`);
  const lamp = place('eden:floor_lamp', `${X + 1.5},${Z + 8}`), cup = cli(GOD, godHome, ['place', 'eden:cup', '--in', room.id, '--at', '1.5,2.1']);
  assert.equal(cup.ok, true, JSON.stringify(cup));
  const went = act(`walk:${Object.values(cup.names)[0]}`);
  assert.notEqual(went.ok, false, JSON.stringify(went));
  await waitFor(() => isIn(room), 60_000).catch(() => assert.fail(`the Soul is not inside: ${JSON.stringify(spot())}`));
  const [x, z] = inHouse(bodyId), over = (2.9 - z) / (8 - z), at = x + (1.5 - x) * over;
  assert.ok(z < 2.9 && Math.abs(at - 1.5) < 1.2, `from [${x}, ${z}] the lamp is seen through the window, not the wall`);
  const looked = act(`look_at:${lamp}`);
  assert.notEqual(looked.ok, false, JSON.stringify(looked));
  await walksOut(`${X - 2},${Z + 9}`);
});

test('soulsimulation/soulsimulation#11592: a house defined and placed in one command is furnished, as one placed by itself is', () => {
  const file = join(dir, 'guest_house.json');
  writeFileSync(file, JSON.stringify({ name: 'guest_house', building: { size: [6, 5], storeys: ['bedroom'] } }));
  let put;
  for (const at of ['60,40', '60,64', '84,40', '-20,64', '-44,64']) { put = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine', '--place', '--at', at]); if (put.code !== 'edit.overlaps-thing') break; }
  assert.equal(put.ok, true, JSON.stringify(put));
  assert.match(put.placed.furnished ?? '', /^its rooms got \d+ things/, JSON.stringify(put));
});

/** What a Soul does with a piece, by its kind (soulsimulation/soulsimulation#11650): each step once, with its words after it, `a|b` whichever the piece takes now; `take` is of the cup set down in the room. */
const USE = {
  washbasin: ['turn_on'], sink: ['turn_on'], stove: ['switch_on'], bathtub: ['fill'], toilet: ['sit'], desk: ['write'], office_chair: ['sit'], sofa: ['sit'], armchair: ['sit'], fridge: ['open'],
  bed: ['lie'], bunk: ['lie'], chair: ['sit'], bench_seat: ['sit'], stool: ['sit'], bench: ['sit'], parasol_table: ['sit'], piano: ['play'], wall_board: ['write'], lockers: ['open|close'],
  wardrobe: ['open|close'], dresser: ['open drawer=top'], chest: ['open|close'], crate: ['open|close'], barrel: ['open|close'], toolbox: ['open|close'], shop_shelving: ['browse'], bookcase: ['dust|straighten'], bookshelf: ['dust|straighten'], floor_lamp: ['switch_off|switch_on'], provision_rack: ['take', 'stow'],
};
/** The most kinds of pieces a Soul uses in one room. */
const USED_MOST = 4;
const used = {};
/** The Soul uses the pieces in `room`, one of each kind, those it has used least so far first: `{ did, faults }`. `cup`: what it puts on a rack. */
async function uses(room, cup) {
  const all = nodes(), here = (n) => { for (let p = n; p; p = all.find((x) => x.id === p.parent)) if (p.id === room.id) return true; return false; };
  const kind = (n) => n.kind.replace(/@.*/, '').replace(/^.*:/, ''), its = new Map(all.filter((n) => USE[kind(n)] && here(n) && (cup || !USE[kind(n)].includes('take'))).map((n) => [kind(n), n])), did = [], faults = [];
  for (const [k, it] of [...its].toSorted(([a], [b]) => (used[a] ?? 0) - (used[b] ?? 0)).slice(0, USED_MOST)) {
    try {
      const went = act(`walk:${it.id}`);
      assert.equal(went.phase, 'done', `walk: ${went.code ?? went.phase} ${JSON.stringify(went.detail ?? went.receipt?.answers?.at(-1) ?? went).slice(0, 500)}`);
      for (const step of USE[k]) {
        const lasts = ['sit', 'lie'].includes(step), said = [];
        for (const one of step.split('|')) { const [word, ...more] = one.split(' '), a = word === 'write' ? cli(SOULS, soulHome, ['act', `${word}:${it.id}`]) : act(`${word}:${word === 'take' ? cup : it.id}`, ...more); said.push([word, a]); if (a.ok !== false && (word === 'write' || a.phase === 'done')) break; }
        const [word, last] = said.at(-1);
        if (lasts) await waitFor(() => JSON.stringify(spot().in ?? '').includes(it.id), 40_000).catch(() => assert.fail(`${word}: not on it: ${JSON.stringify(last).slice(0, 500)}`));
        else assert.ok(last.ok !== false && (word === 'write' || last.phase === 'done'), said.map(([w, a]) => `${w}: ${a.code ?? a.phase} ${JSON.stringify(a.detail ?? a.receipt?.answers?.at(-1) ?? a).slice(0, 500)}`).join('; '));
        if (lasts) act('rise');
      }
      used[k] = (used[k] ?? 0) + 1;
      did.push(k);
    } catch (e) { faults.push(`${k} ${it.id}: ${e.message}`); act('rise'); }
  }
  return { did, faults };
}

/** Puts `kind` down on the first ground that is free (the test world has buildings of its own), with the answer. */
let lot = 0;
function settle(kind) {
  for (let tried = 0; ; tried++) {
    const x = -30 - 24 * (lot % 6), z = 24 * Math.floor(lot++ / 6), said = cli(GOD, godHome, ['place', kind, '--in', groundId(), '--at', `${x},${z}`]);
    if (said.ok || said.code !== 'edit.overlaps-thing' || tried === 8) { assert.equal(said.ok, true, JSON.stringify(said)); return { said, x, z }; }
  }
}
/** Whether the body is in `room`: held by it or by a thing there, or on its floor within its walls (the world has a body that walks stand on the floor). */
function isIn(room) {
  const b = spot(), on = b.in?.[0]?.id, r = node(room.id);
  if (on === room.id || nodes().find((n) => n.id === on)?.parent === room.id) return true;
  if (on !== r.in?.[0]?.id || Math.abs(b.at[1] - r.at[1]) > 0.5) return false;
  const x = (b.at[0] - r.at[0]) * 1000, z = (b.at[2] - r.at[2]) * 1000, ring = r.fields[11];
  return ring.reduce((odd, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !odd : odd; }, false);
}

/** soulsimulation/soulsimulation#11620: one house of several rooms on a storey; EVERY_HOUSE=1 walks through all twelve (about ten minutes). */
const asked = Object.entries(HOUSES).slice(0, process.env.EVERY_HOUSE ? Infinity : 1);
/** soulsimulation/soulsimulation#11667: and one whose only way in is open, in a side wall: furnished, nothing stands in it. */
asked.push(['open_house', { size: [10, 8], storeys: [['kitchen', 'hall', 'living room']], openings: { east: [{ way: 1.6 }], south: [{ window: 2.8, sill: 0.3, at: 'living room' }], north: [] } }]);
/** soulsimulation/soulsimulation#11670: and one whose roof is a terrace. */
asked.push(['terrace', { size: [8, 7], storeys: [['hall', 'kitchen', 'living room']], roof: 'terrace' }]);
for (const [name, building] of asked) test(`rooms inside a storey: the Soul walks into every room of the ${name}, furnished as it is placed, uses a thing there, and comes out again`, async () => {
  const file = join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify({ name, building }));
  const said = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine']);
  assert.equal(said.ok, true, JSON.stringify(said));
  const { said: put, x, z } = settle(`mine:${name}`);
  assert.match(put.furnished ?? '', /^its rooms got \d+ things/, JSON.stringify(put));
  console.log(`# ${name}: ${put.furnished}`);
  tower = Object.values(put.names)[0];
  const rooms = await waitFor(() => { const r = within(/:room/); return r.length && r; }), want = [...building.storeys.flatMap((s) => (Array.isArray(s) ? s : s.rooms ?? [s])), ...(building.roof === 'terrace' ? ['terrace'] : [])];
  assert.equal(rooms.length, want.length);
  // every room is asked, also after a fault in one: each gets its line, and a room without one was not asked
  const faults = [], idle = [], shut = [], short = [], pieces = nodes().filter((n) => rooms.some((r) => r.id === n.parent)).length;
  for (const room of rooms) {
    const id = Buffer.from(node(room.id).fields[1] ?? '', 'hex').toString().split('/').at(-1);
    let say;
    try {
      act('rise');
      // where a small room has no floor free for a cup, to a piece that stands there
      const cup = cli(GOD, godHome, ['place', 'eden:cup', '--inside', room.id]), to = cup.ok ? Object.values(cup.names)[0] : cup.code === 'place.blocks-stand' ? nodes().find((n) => n.parent === room.id && !/:(window|door)(@|$)/.test(n.kind))?.id : null;
      assert.ok(to, JSON.stringify(cup));
      const went = act(`walk:${to}`);
      assert.notEqual(went.ok, false, JSON.stringify(went));
      // a walk may end behind the room's wall, where the way round is long, and be called done: asked again of what stands in the room, and counted
      for (const it of nodes().filter((n) => n.parent === room.id && USE[n.kind.replace(/@.*|^.*?:/g, '')])) {
        if (isIn(room)) break;
        short.push(`${id}: ${JSON.stringify(spot().at)} ${spot().path}`);
        act(`walk:${it.id}`);
      }
      await waitFor(() => isIn(room), 20_000).catch(() => assert.fail(`the Soul stands at ${JSON.stringify(spot())}, the room is ${JSON.stringify(node(room.id)).slice(0, 700)}`));
      const { path } = spot();
      if (/^bath|^bedroom|^hall/.test(id) && !path?.includes(id.replace(/^hall/, want.includes('corridor') ? 'corridor' : 'hall').replace('-', ' '))) faults.push(`${id}: the Soul's path does not name it: ${path}`); // also a second one, "bath 2"
      const { did, faults: not } = await uses(room, cup.ok ? to : null);
      if (!did.length) idle.push(id);
      faults.push(...not.map((f) => `${id}: ${f}`));
      say = `entered${path ? ` (${path})` : ''}, ${did.length ? `used ${did.join(', ')}` : 'used NOTHING'}${not.length ? `; NOT ${not.join('; ')}` : ''}`;
    } catch (e) { say = `NOT ENTERED ${e.message}`; shut.push(id); faults.push(`${id}: ${e.message}`); }
    console.log(`# ${name} / ${id}: ${say.slice(0, 1500)}`);
  }
  console.log(`# ${name}: ${rooms.length - shut.length} of ${rooms.length} rooms entered, ${rooms.length - shut.length - idle.length} of them used${idle.length ? ` (not used: ${idle.join(', ')})` : ''}, ${pieces} pieces stand in them`);
  if (short.length) console.log(`# ${name}: a walk ended behind the wall and was called done, asked again: ${short.join('; ')}`);
  await walksOut(`${x},${z + 10}`).catch((e) => faults.push(`out again: ${e.message}`));
  assert.deepEqual(faults, []);
});

test('soulsimulation/soulsimulation#11650: a house its creator corrects and defines again is furnished too, of the revision placed', () => {
  const file = join(dir, 'corrected.json');
  for (const [k, building] of [{ size: [6, 5], storeys: [['kitchen', 'bedroom']] }, { size: [7, 5], storeys: [['kitchen', 'bedroom']] }].entries()) {
    writeFileSync(file, JSON.stringify({ name: 'corrected', building }));
    const said = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine']);
    assert.equal(said.ok, true, JSON.stringify(said));
    assert.match(settle('mine:corrected').said.furnished ?? '', /^its rooms got \d+ things/, `defined ${k + 1} times`);
  }
});
