// The creator's command (Engine v2 G7, #2796) against the real gateway (`gatewayd`, I1) and a world with a creator
// (`worldd gateway-link --creator`, G1b), through a TCP relay that counts what the daemon sends up. A creator's
// daemon holds a creator token, describes the world, checks batches on its copy with no frame to the world (A4),
// places a room and a thing in it, moves, sets and removes, each answered once, and a refusal prints its code, the
// failing operation and a fix. No command's output, the daemon's log or its trace holds the token (A5). Run from v2/
// after `cargo build -p gatewayd -p worldd --locked`, with replica's wasm-bindgen package in target/wasm-load/pkg.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer as createHttp } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';
import { call, DEFAULT_PKG } from '../daemon/client.mjs';
import { readSeat } from '../home/home.mjs';
import { pair } from '../pair/pair.mjs';
import { areaOf, buildOf, creatorPageText, eventOps, historyOf, layerOf, opsOf, outlineOf, planRow, requestOf, resolve as resolveRelation, withJoins } from './souls-god.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { groundOps, sunAhead } from './world.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const GATEWAYD = process.env.GATEWAYD ?? join(v2, 'target/debug/gatewayd');
const WORLDD = process.env.WORLDD ?? join(v2, 'target/debug/worldd');
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(GATEWAYD), 'assets-check');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const GOD = join(here, 'souls-god.mjs');
const SOULS = join(here, '../cli/souls.mjs');
// The world `worldd gateway-link --creator` pins (`worldd::checkers::toggles::kinds`): the creator's kinds text.
const KINDS = `{1: "souls:place", 2: "place", 11: ["souls:room"]}
{1: "souls:room", 2: "place", 11: ["body", "thing"]}
{1: "souls:body", 2: "family", 6: {1: ["thing"], 2: ["thing"]}}
{1: "souls:item", 2: "thing"}
{1: "r2:lamp", 2: "thing"}
`;

/** The world's local time at its world time 0, µs; its world time is this machine's clock. */
const SKY_FROM = Date.UTC(2026, 10, 21) * 1000;
const dir = mkdtempSync(join(tmpdir(), 'souls-g7-'));
const home = join(dir, '.souls'), pageHome = join(dir, 'page', '.souls');
const creatorScope = randomBytes(16).toString('hex');
const secret = randomBytes(32).toString('hex'); // the canary: the token's secret part
const grant = `creator-${creatorScope}-1`;
const token = `${grant}.${secret}`;
const ME = `c_${creatorScope}-1`;
// #3697 gap 2: a Soul of the same world, its first body (the toggles world mints from scope 2b: place, room, then each
// body and its lamp), in a home of its own.
const soulHome = join(dir, 'soul', '.souls');
const soulToken = `soul-${'2b'.repeat(16)}-2.${randomBytes(32).toString('hex')}`;
const procs = [];
const printed = []; // every line a command printed
let relay;

function makeRelay(port) {
  // `target` is the gateway it forwards to; `posts` are the plain HTTP connections (uploads), which a test that moves
  // `target` closes, so the daemon's next upload opens a new one to the new gateway (its uploads list and removals too).
  // While `held` is a list, what the world sends down waits in it.
  const r = { up: 0, port: 0, target: port, posts: new Set(), held: null, release() { const h = this.held; this.held = null; for (const [down, d] of h ?? []) if (!down.destroyed) down.write(d); } };
  const server = createServer((down) => {
    const upstream = createConnection(r.target, '127.0.0.1');
    let entries = null; // the daemon's entries fetch at sign-in (#3760) is not a request to the world
    down.on('data', (d) => {
      entries ??= d.subarray(0, 15).toString('latin1') === 'GET /v2/entries';
      if (/^(POST |DELETE |GET \/v2\/uploads)/.test(d.subarray(0, 16).toString('latin1'))) r.posts.add(down);
      if (!entries) r.up += d.length;
      upstream.write(d);
    });
    upstream.on('data', (d) => { if (r.held) r.held.push([down, d]); else down.write(d); });
    for (const s of [down, upstream]) { s.on('error', () => {}); s.on('close', () => { down.destroy(); upstream.destroy(); }); }
  });
  r.server = server;
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => { r.port = server.address().port; ok(r); }));
}

function run(bin, args, ready) {
  const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; const m = ready.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${bin} ended (${c}): ${out}`)));
  });
}

/** One run of the creator's command; its answer. Asynchronous: the relay runs in this process. */
const god = (...args) => godIn(home, ...args);
/** The same creator on a connection of its own, past the relay, as the creator's page has one. */
const page = (...args) => godIn(pageHome, ...args);
/** The creator's rules on the copy alone, as a plan asks them: no `sure`, so the world hears nothing (soulsimulation/soulsimulation#12090). */
const onCopy = (...ops) => call(home, ME, { op: 'check', ops }, { pkg: PKG, ms: 15_000 });
function godIn(at, ...args) {
  return new Promise((ok) => {
    execFile(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: at, SOULS_REPLICA_PKG: PKG } }, (_, stdout) => {
      printed.push(stdout);
      ok(JSON.parse(stdout.trim().split('\n').at(-1)));
    });
  });
}

/** One run of the Soul's thin command (`souls.mjs`) in the Soul's home; its answer. */
function soul(...args) {
  return new Promise((ok) => {
    execFile(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: soulHome, SOULS_REPLICA_PKG: PKG } }, (_, stdout) => {
      printed.push(stdout);
      ok(JSON.parse(stdout.trim().split('\n').at(-1)));
    });
  });
}

async function connected() {
  for (const until = Date.now() + 15_000; Date.now() < until;) {
    const s = await god('status');
    if (s.connected) return s;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`not connected: ${readFileSync(join(home, 'souls', ME, 'runtime', 'daemon.log'), 'utf8')}`);
}

before(async () => {
  const world = join(dir, 'w.sock');
  const tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, [token, soulToken].map((t) => `${t.split('.')[0]} ${createHash('sha256').update(t).digest('hex')}\n`).join(''));
  const lineage = randomBytes(16).toString('hex');
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', lineage, '--epoch', '1', '--rooms', '1', '--bodies', '1', '--creator', `${creatorScope}-1`, '--sky', String(SKY_FROM), '3695', '--no-measures', '--www', join(dir, 'www')], { stdio: 'ignore' }));
  for (const until = Date.now() + 10_000; ;) {
    try { if (statSync(world).isSocket()) break; } catch { /* not yet */ }
    if (Date.now() > until) throw new Error('no world socket');
    await new Promise((r) => setTimeout(r, 20));
  }
  const [, addr] = await run(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`,
    '--uploads', join(dir, 'uploads'), '--assets-check', ASSETS_CHECK], /listening (\S+)\n/);
  relay = await makeRelay(Number(addr.split(':').pop()));
  for (const [at, port] of [[home, relay.port], [pageHome, relay.target]]) {
    mkdirSync(join(at, 'kinds'), { recursive: true });
    writeFileSync(join(at, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${port}/v2/ws` } } }));
    writeFileSync(join(at, 'credentials.json'), JSON.stringify({ souls: { [ME]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(at, 'credentials.json'), 0o600);
    writeFileSync(join(at, 'kinds', 'local.kinds'), KINDS);
  }
  mkdirSync(soulHome, { recursive: true });
  writeFileSync(join(soulHome, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${relay.port}/v2/ws` } }, souls: { s_bell: { name: 'Bell', world: 'local' } } }));
  writeFileSync(join(soulHome, 'credentials.json'), JSON.stringify({ souls: { s_bell: { local: { token: soulToken } } } }), { mode: 0o600 });
  chmodSync(join(soulHome, 'credentials.json'), 0o600);
});

after(async () => {
  await god('stop').catch(() => {});
  await page('stop').catch(() => {});
  await soul('quit').catch(() => {});
  relay?.server.close();
  await stopThenRemove(procs, dir);
});

test('the verbs make G1 batches, and a refusal names its usage', () => {
  // #4700: positions are metres, as select and map print them; the world's mm are the command's to convert
  assert.deepEqual(opsOf('place', ['room', '--in', 'aa-0', '--at', '1,0,2.5']), [{ op: 'place', name: 1, kind: 'room', in: 'aa-0', at: [1000, 0, 2500] }]);
  assert.deepEqual(opsOf('batch', ['[{"op":"move","node":"aa-1","at":[0.5,0,-1.25]},{"op":"set","node":"aa-1","field":3,"value":7}]']),
    [{ op: 'move', node: 'aa-1', at: [500, 0, -1250] }, { op: 'set', node: 'aa-1', field: 3, value: 7 }]);
  assert.deepEqual(requestOf(['quit']).req, { op: 'stop' }, '#4700: quit ends the creator\'s daemon, as a Soul\'s');
  assert.deepEqual(opsOf('set', ['aa-3', '1', 'true']), [{ op: 'set', node: 'aa-3', field: 1, value: true }]);
  // a place's title is the name Souls see it by: field 4 in words, from the flag or a batch's "title"
  assert.deepEqual(opsOf('place', ['mars:rack_upright', '--in', 'aa-0', '--name', 'rack frame 1']), opsOf('place', ['mars:rack_upright', '--in', 'aa-0', '--title', 'rack frame 1']), 'the word people try first');
  assert.throws(() => opsOf('place', ['mars:rack_upright', '--in', 'aa-0', '--name', 'a', '--title', 'b']), { code: 'usage' });
  assert.deepEqual(opsOf('place', ['mars:rack_upright', '--in', 'aa-0', '--title', 'rack frame 1']), [{ op: 'place', name: 1, kind: 'mars:rack_upright', in: 'aa-0', fields: { 4: { words: 'rack frame 1' } } }]);
  assert.deepEqual(opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'k', in: 'aa-0', title: ' frame 1 ', fields: { 9: 2 } }, { op: 'remove', node: 'aa-1' }])]),
    [{ op: 'place', name: 1, kind: 'k', in: 'aa-0', fields: { 9: 2, 4: { words: 'frame 1' } } }, { op: 'remove', node: 'aa-1' }]);
  for (const bad of ['', 'a\nb', 7]) assert.throws(() => opsOf('batch', [JSON.stringify([{ op: 'place', name: 1, kind: 'k', in: 'aa-0', title: bad }])]), (e) => e.code === 'usage');
  // racks, lane C: a part's joins named, as part put --joins: bare links of the joint type its kind declares
  assert.deepEqual(opsOf('place', ['mars:deck_beam', '--in', 'aa-0', '--slot', '3', '--joins', 'aa-1,aa-2']),
    [{ op: 'place', kind: 'mars:deck_beam', in: 'aa-0', slot: 3, joins: ['aa-1', 'aa-2'], name: 1 }]);
  assert.throws(() => opsOf('place', ['lamp', '--in', 'aa-0', '--at', '0,0,0', '--row', '2', '--gap', '1', '--joins', 'aa-1']), (e) => e.code === 'usage');
  const entries = { 'mars:deck_beam': { kind: 'mars:deck_beam', links: { joint: { from: 'mars:rack_upright_12ft' } } } };
  assert.deepEqual(withJoins([
    { op: 'place', name: 1, kind: 'mars:rack_upright_12ft', in: 'aa-0', slot: 1 },
    { op: 'place', name: 2, kind: 'mars:deck_beam@ab12', in: 'aa-0', slot: 3, joins: [1, 'aa-5'] },
  ], entries), [
    { op: 'place', name: 1, kind: 'mars:rack_upright_12ft', in: 'aa-0', slot: 1 },
    { op: 'place', name: 2, kind: 'mars:deck_beam@ab12', in: 'aa-0', slot: 3 },
    { op: 'link', name: 3, type: 'mars:joint', ends: [2, 1], owner: 0, bare: true },
    { op: 'link', name: 4, type: 'mars:joint', ends: [2, 'aa-5'], owner: 0, bare: true },
  ]);
  const plain = [{ op: 'place', name: 1, kind: 'mars:deck_beam', in: 'aa-0', slot: 3 }];
  assert.equal(withJoins(plain, entries), plain, 'no joins named: the world joins it as a put would');
  assert.throws(() => withJoins([{ op: 'place', name: 1, kind: 'lamp', in: 'aa-0', joins: ['aa-1'] }], entries), (e) => e.code === 'joint-undeclared');
  // R8c: history asks one place, thing or Soul, with an optional span in world µs
  assert.deepEqual(historyOf(['--at', 'square']), { op: 'history', at: 'square' });
  assert.deepEqual(historyOf(['--thing', 'aa-3', '--since', '100', '--until', '200']), { op: 'history', thing: 'aa-3', since: 100, until: 200 });
  assert.deepEqual(historyOf([]), { op: 'history' }, 'none of the three: the whole world\'s');
  assert.deepEqual(historyOf(['--since', '5']), { op: 'history', since: 5 });
  for (const bad of [['--at', 'a', '--thing', 'b'], ['--soul', 'x', '--since', 'yesterday'], ['--at', 'a', 'extra']])
    assert.throws(() => historyOf(bad), (e) => e.code === 'usage', bad.join(' '));
  // R8a: a row or a grid is one batch of places, centred on --at, named 1..n in order
  assert.deepEqual(opsOf('place', ['lamp', '--in', 'aa-0', '--at', '0,0,5', '--row', '3', '--gap', '2']).map((o) => [o.name, o.at]),
    [[1, [-2000, 0, 5000]], [2, [0, 0, 5000]], [3, [2000, 0, 5000]]]);
  assert.deepEqual(opsOf('place', ['lamp', '--in', 'aa-0', '--at', '0,0,0', '--row', '2', '--gap', '1', '--along', 'z']).map((o) => o.at), [[0, 0, -500], [0, 0, 500]]);
  assert.deepEqual(opsOf('place', ['lamp', '--in', 'aa-0', '--at', '0,0,0', '--grid', '2x2', '--gap', '1,3']).map((o) => o.at),
    [[-500, 0, -1500], [500, 0, -1500], [-500, 0, 1500], [500, 0, 1500]]);
  for (const bad of [['--row', '3'], ['--row', '3', '--gap', '0', '--at', '0,0,0'], ['--grid', '17x17', '--gap', '1', '--at', '0,0,0'], ['--row', '3', '--grid', '2x2', '--gap', '0.001', '--at', '0,0,0'], ['--grid', '2x2', '--gap', '1', '--along', 'z', '--at', '0,0,0']])
    assert.throws(() => opsOf('place', ['lamp', '--in', 'aa-0', ...bad]), (e) => e.code === 'usage', bad.join(' '));
  assert.deepEqual(requestOf(['check', 'remove', 'aa-3']).req, { op: 'check', ops: [{ op: 'remove', node: 'aa-3' }], taking: { owned: false, waits: false } });
  assert.throws(() => opsOf('move', ['aa-3']), /move <id> --at/);
  assert.deepEqual(opsOf('hours', ['aa-3', '--open', '09:00-13:00@sat,sun']), [{ op: 'set', node: 'aa-3', field: 81, value: [[2, 96, 9 * 3_600_000_000, 13 * 3_600_000_000]] }]);
  assert.deepEqual(opsOf('hours', ['aa-3', '--closed']), [{ op: 'set', node: 'aa-3', field: 81, value: [] }]);
  assert.throws(() => opsOf('hours', ['aa-3']), /hours <id> --open/);
  // A creator's look is G10's shot of a place, thing or Soul by name or id; its usage is checked before anything runs.
  assert.deepEqual(requestOf(['look', 'market', '--out', 'm.jpg', '--size', '640x360']), { look: ['market', '--out', 'm.jpg', '--size', '640x360'], creator: undefined });
  assert.deepEqual(requestOf(['look']).look, [], 'with no name: what was just made (soulsimulation/soulsimulation#11473)');
  assert.throws(() => requestOf(['look', 'market', '--from', 'up']), (e) => e.code === 'usage');
  assert.throws(() => requestOf(['look', 'market', '--out', 'm.gif']), /png or .jpg/);
  assert.throws(() => requestOf(['look', 'picture', 'f.png']), /look <place/);
  assert.deepEqual(requestOf(['free', '10x8', '--near', 'plaza']), { space: 'free', args: ['10x8', '--near', 'plaza'], creator: undefined });
  assert.throws(() => requestOf(['clear', 'plaza']), (e) => e.code === 'usage');
  // #3699: an event is one calendar entry, its start next HH:MM on the world's calendar or given in world µs.
  assert.deepEqual(requestOf(['event', 'aa-3', 'market', '--when', '09:00', '--for', '240']).event, { into: 'aa-3', words: 'market', when: '09:00', minutes: 240 });
  assert.deepEqual(eventOps({ into: 'aa-3', words: 'market', start: 5, minutes: 2, at: [1, 0, 2] }),
    [{ op: 'place', name: 1, kind: 'eden:calendar_entry', in: 'aa-3', at: [1, 0, 2], fields: { 28: 5, 29: 120_000_005, 30: { words: 'market' } } }]);
  // souls#7911: --place ties the entry to a thing: its place link, made in the same edit.
  assert.deepEqual(requestOf(['event', 'aa-3', 'party', '--when', '09:00', '--place', 'aa-9']).event, { into: 'aa-3', words: 'party', when: '09:00', minutes: 60, place: 'aa-9' });
  assert.deepEqual(eventOps({ into: 'aa-3', words: 'party', start: 5, minutes: 2, place: 'aa-9' }),
    [{ op: 'place', name: 1, kind: 'eden:calendar_entry', in: 'aa-3', fields: { 28: 5, 29: 120_000_005, 30: { words: 'party' } } },
      { op: 'link', name: 2, type: 'eden:place', ends: [1, 'aa-9'], owner: 0, bare: true }]);
  for (const bad of [['aa-3', 'm'], ['aa-3', '', '--when', '09:00'], ['aa-3', 'm', '--when', '25:00'], ['aa-3', 'm', '--when', '09:00', '--for', '0'], ['aa-3', 'm', '--when', '09:00', '--place']]) {
    assert.throws(() => requestOf(['event', ...bad]), (e) => e.code === 'usage', bad.join(' '));
  }
  // #3695: the world's verbs go to the daemon as words; it makes their sets on the world node from its copy.
  assert.deepEqual(requestOf(['weather', '--kind', 'storm', '--minutes', '30']).req, { op: 'edit', world: { verb: 'weather', kind: 'storm', minutes: '30' } });
  assert.deepEqual(requestOf(['check', 'strike', '12,-4']).req, { op: 'check', world: { verb: 'strike', at: '12,-4' } });
  assert.deepEqual(requestOf(['sky', '--palette', 'dusk']).req, { op: 'edit', world: { verb: 'sky', palette: 'dusk' } });
  assert.deepEqual(requestOf(['ground', '--palette', 'desert']).req, { op: 'edit', world: { verb: 'ground', palette: 'desert' } });
  assert.throws(() => requestOf(['weather', '--hail', '1']), /--hail: not a word/);
  // #3728: the ground grows, as the former `expand <m>` and `land extend`.
  assert.deepEqual(requestOf(['expand', '1200']).req, { op: 'edit', world: { verb: 'expand', extent: '1200' } });
  assert.deepEqual(requestOf(['land', 'extend', '--toward', 'n', '--metres', '100']).req, { op: 'edit', world: { verb: 'land', land: 'extend', toward: 'n', metres: '100' } });
  assert.throws(() => requestOf(['expand']), /expand <metres>/);
  // Its edit goes to the world's claims judge as any edit does: under a claim when one is named (#3701).
  assert.equal(requestOf(['expand', '1200', '--claim', 'k1a2b3c4d']).req.claim, 'c:k1a2b3c4d');
  // #3728: a road or an area is a place by its shape, made on the daemon's copy (which knows the open ground).
  assert.deepEqual(requestOf(['place', 'eden:footpath', '--path', '[[0,0],[9,0]]', '--width', '2']).req, { op: 'edit', world: { verb: 'place', path: '[[0,0],[9,0]]', width: '2', kind: 'eden:footpath' } });
  assert.deepEqual(requestOf(['check', 'place', 'eden:place', '--rect', '1,2,3,4', '--field', '15=eden:plaza']).req, { op: 'check', world: { verb: 'place', rect: '1,2,3,4', fields: { 15: 'eden:plaza' }, kind: 'eden:place' } });
  assert.equal(requestOf(['place', 'eden:bench', '--in', 'aa-1']).req.ops[0].op, 'place');
  assert.deepEqual(requestOf(['furnish', 'aa-3', '--style', 'cottage']).req, { op: 'edit', world: { verb: 'furnish', ref: 'aa-3', style: 'cottage' } });
  // #3728: move --by and clone are made on the daemon's copy; move --at stays G1's move.
  assert.deepEqual(requestOf(['move', 'aa-3', 'aa-4', '--by', '-2,3', '--yaw', '1.5']).req, { op: 'edit', world: { verb: 'move', by: '-2,3', yaw: '1.5', refs: ['aa-3', 'aa-4'] } });
  assert.deepEqual(requestOf(['move', 'aa-3', '--at', '0.001,0.002,0.003']).req.ops[0].op, 'move');
  assert.deepEqual(requestOf(['check', 'clone', 'aa-3', '--count', '3', '--step', '4,0']).req, { op: 'check', world: { verb: 'clone', count: '3', step: '4,0', ref: 'aa-3' } });
  assert.throws(() => requestOf(['clone']), /clone <id>/);
  assert.deepEqual(requestOf(['select', '--kind', 'lamp_post', '--near', '100,-30', '--radius', '20', '--remove']).req, { op: 'edit', world: { verb: 'select', remove: true, kind: 'lamp_post', near: '100,-30', radius: '20' } });
});

test('#3695: a creator sets the weather, the sky\'s and the ground\'s palettes and strikes lightning; each has a dry run and a refusal', async () => {
  await connected();
  const dry = await god('check', 'weather', '--kind', 'storm', '--minutes', '30');
  assert.equal(dry.ok, true, JSON.stringify(dry));
  assert.deepEqual([dry.checked, dry.local], [true, undefined], 'the world was asked, and would make it');
  assert.match(dry.would, /storm: clouds 100%, rain 90%, wind 80% for 30 world minutes/);
  assert.deepEqual(dry.ops.map((o) => o.field), [75, 76, 77, 78, 65]);
  const storm = await god('weather', '--kind', 'storm', '--minutes', '30');
  assert.equal(storm.ok, true, JSON.stringify(storm));
  const softer = await god('weather', '--rain', '0.4');
  assert.equal(softer.ok, true, JSON.stringify(softer));
  assert.match(softer.did, /storm: clouds 100%, rain 40%/, 'the kind in force is kept');
  const now = await god('weather'); // soulsimulation/soulsimulation#11526: alone it says what the weather is
  assert.deepEqual([now.ok, now.sent, /^storm \(rain 40%\)( until at least \d\d:\d\d|$)/.test(now.weather)], [true, false, true], JSON.stringify(now));
  for (const [args, code] of [[['weather', '--clouds', '200'], 'weather.level'], [['weather', '--kind', 'hail'], 'weather.kind-unknown'], [['weather', '--kind', 'rain', '--minutes', '600'], 'weather.minutes']]) {
    const r = await god(...args);
    assert.equal(r.code, code, JSON.stringify(r));
    assert.ok(r.fix && r.detail, 'a refusal says why and what to do');
  }
  assert.equal((await god('check', 'sky', '--palette', 'eden-summer')).ok, true);
  // soulsimulation/soulsimulation#11832, #11978: the world itself is asked whether it knows snow and a moon of its own. This kit's engine
  // may be from before them: then nothing is sent, and the weather and the sky stay as they were
  const was = (await god('weather')).weather, skyWas = (await god('sky')).did, news = [['weather', '--kind', 'snow'], ['sky', '--moon', '#f4efe2', '--moon-lit', '100']];
  for (const args of [...news.map((a) => ['check', ...a]), ...news]) {
    const r = await god(...args);
    if (r.ok) { assert.match(r.did ?? r.would, /^snow: |moon #f4efe2, moon lit 100%/); continue; }
    assert.deepEqual([r.code, r.local, Boolean(r.fix)], ['mood.older-world', true, true], JSON.stringify(r));
    assert.match(r.detail, /^this world runs an older release: /);
    assert.deepEqual([(await god('weather')).weather, (await god('sky')).did], [was, skyWas], 'nothing changed');
  }
  // soulsimulation/soulsimulation#11318: dusk is an hour, no colour. Refused with `time 18:45` until #11607; now that is what it does, and says
  const dusk = await god('sky', '--palette', 'dusk');
  assert.equal(dusk.ok, true, JSON.stringify(dusk));
  // by the sun of the day that world has now, to the minute (`said.test.mjs` has one day's hour as a number)
  const min = 18 * 60 + 45 - Math.round(sunAhead(SKY_FROM + Date.now() * 1000)), at = `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
  assert.ok(dusk.did.startsWith(`dusk is an hour: the sky is shown at ${at}, and stays there until time live`), `${at}: ${dusk.did}`);
  assert.equal((await god('time', 'live')).ok, true);
  const sky = await god('sky', '--palette', 'mars-desert');
  assert.equal(sky.ok, true, JSON.stringify(sky));
  assert.equal((await god('sky', '--palette', 'purple')).code, 'sky.palette-unknown');
  // soulsimulation#11306: whoever wants day at night is told the one command that does it, wherever they try first
  assert.match(sky.did, /time 14:00/, 'a palette set, which lights no night');
  const sun = await god('sky', '--palette', 'mars-desert', '--sun', '0.3');
  assert.equal(sun.code, 'sky.sun-follows-time');
  assert.match(sun.detail, /time <HH:MM>/); assert.match(sun.fix, /time <HH:MM>/);
  for (const word of ['sky', 'sun', 'light', 'day', 'night', 'dark', 'time']) assert.match(creatorPageText(word) ?? '', /god time 14:00`/, `god help ${word}`);
  // soulsimulation#8148: the whole ground's palette, one set on the open ground, from the one list the world checks by.
  // The fixture's world has no tiled ground: the verb is refused by name there and nothing is sent.
  const noGround = await god('ground', '--palette', 'desert');
  assert.equal(noGround.code, 'ground.no-ground', JSON.stringify(noGround));
  assert.equal(noGround.local, true);
  const open = { id: 'g1', fields: new Map([[103, 'souls:meadow']]) };
  assert.deepEqual(groundOps(open, { palette: 'desert' }), { ops: [{ op: 'set', node: 'g1', field: 103, value: 'souls:desert' }], says: 'the ground is desert' });
  assert.equal(groundOps(open, { palette: 'lava' }).code, 'ground.palette-unknown');
  assert.match(groundOps(open, { palette: 'lava' }).detail, /grass, desert, dust, sand, snow, rock, garden, playa, meadow/);
  assert.match(groundOps(open, {}).detail, /now meadow/);
  assert.equal(groundOps(open, {}).code, 'ground.palette');
  const dryStrike = await god('check', 'strike', '12,-4');
  assert.equal(dryStrike.ok, true, JSON.stringify(dryStrike));
  assert.deepEqual(dryStrike.ops[0].value.slice(0, 2), [12000, -4000]);
  const strike = await god('strike', '12,-4');
  assert.equal(strike.ok, true, JSON.stringify(strike));
  assert.equal((await god('strike', 'nowhere')).code, 'strike.where');
});

/** The world node's fields as the page's stream source reads them: the world's public stream (`--www`) played on
 *  replica's StreamPlayer and its changed nodes read, as `web/src/source/worker.ts` does. */
let wasm = null;
async function pageWorld() {
  const wire = wasm ??= await import(pathToFileURL(join(PKG, 'replica.js')).href).then((w) => (w.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) }), w));
  const { decode } = await import('../brief/copy.mjs'), { encode } = await import('../history/day.mjs');
  const pointers = (f) => readdirSync(f, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? pointers(join(f, d.name)) : d.name === 'pointer' && f.endsWith('/everyone') ? [f] : []));
  for (const stream of pointers(join(dir, 'www'))) {
    const pointer = decode(readFileSync(join(stream, 'pointer')));
    if (!pointer.has(1)) continue;
    const header = readFileSync(resolve(stream, '../../../headers', Buffer.from(pointer.get(3)).toString('hex')));
    const generation = pointer.get(8);
    const parts = generation === undefined ? stream : join(stream, 'g', Buffer.from(generation).toString('hex'));
    // soul#425: a generation the kit's own world begins is of baseline format 3 (key 1; soulsimulation/soulsimulation
    // #8957, the digest bucketed by id), and the kit's player reads it
    if (generation !== undefined) assert.equal(decode(readFileSync(join(parts, 'baseline'))).get(1), 3, 'a format-3 baseline');
    const player = generation === undefined ? new wire.StreamPlayer(header) : wire.StreamPlayer.fromBaseline(header, readFileSync(join(parts, 'baseline')));
    try {
      // As the worker plays a part (`playOne`): the nodes changed since version 0 (query 5), each read by its id
      // (query 1), and the world node's fields read by `skyFields`.
      for (let n = Number(player.next()); n <= pointer.get(1); n++) player.play(readFileSync(join(parts, String(n))));
      const q = (m) => decode(player.query(encode(m)));
      for (const [id] of q(new Map([[1, 5], [2, 0]]))) {
        const f = q(new Map([[1, 1], [2, id]])).get(6);
        if (f instanceof Map && f.has(60)) return { fields: f };
      }
    } finally { player.free(); }
  }
  return null;
}

const SKY = resolve(here, '../../../web/src/sky/record.ts');
test('time stages the hour the page shows; the page source reads it; the world clock and calendar are unchanged; trace lists each command', {
  skip: !existsSync(SKY) && 'the page source (web/src/sky/record.ts) is in soulsimulation/soulsimulation',
}, async () => {
  await connected();
  const { readSky, skyFields } = await import(pathToFileURL(SKY).href);
  const CLOCK = [60, 61, 62, 66, 67, 68]; // the calendar and the clock's mapping (`replica::sky`, `replica::time`)
  const clockOf = (f) => JSON.stringify(CLOCK.map((k) => f.get(k)), (_, v) => (typeof v === 'bigint' ? String(v) : v));
  const settled = async (want) => {
    for (const until = Date.now() + 15_000; Date.now() < until;) {
      const w = await pageWorld();
      if (w && want(readSky(skyFields(w.fields)))) return w;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('the page source never read it');
  };
  const before = await settled((r) => r !== null);
  assert.equal(readSky(skyFields(before.fields)).skyHour, null, 'no staged hour: the world\'s own time');

  const dry = await god('check', 'time', '18:30');
  assert.equal(dry.ok, true, JSON.stringify(dry));
  assert.deepEqual(dry.ops.map((o) => [o.field, o.value]), [[91, 18.5 * 3_600_000_000]]);
  const staged = await god('time', '18:30');
  assert.equal(staged.ok, true, JSON.stringify(staged));
  const shown = await settled((r) => r?.skyHour === 18.5 * 3_600_000_000);
  assert.equal(clockOf(shown.fields), clockOf(before.fields), 'the calendar and the world clock\'s mapping are unchanged');
  const alone = await god('time'); // soulsimulation/soulsimulation#11607: with nothing after it, the hour as it is
  assert.deepEqual([alone.ok, alone.sent, alone.shown], [true, false, '18:30'], JSON.stringify(alone));
  for (const [args, code] of [[['time', '25:00'], 'time.form'], [['time', '--speed', '2'], 'time.never-stops'], [['time', '--pause'], 'time.never-stops']]) {
    const r = await god(...args);
    assert.equal(r.code, code, JSON.stringify(r));
    assert.ok(r.fix, 'a refusal says what to do');
  }
  assert.equal((await god('time', 'live')).ok, true);
  const live = await settled((r) => r !== null && r.skyHour === null);
  assert.equal(clockOf(live.fields), clockOf(before.fields));

  // trace: the commands above, newest first, each with its time, verb, result and refusal; reads are not in it.
  const t = await god('trace', '7');
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.deepEqual(t.rows.map((r) => [r.verb, r.ok, r.code ?? null]), [
    ['time', true, null], ['time', false, 'time.never-stops'], ['time', false, 'time.never-stops'], ['time', false, 'time.form'],
    ['time', true, null], ['time', true, null], ['check time', true, null],
  ]);
  assert.ok(t.rows.every((r) => !Number.isNaN(Date.parse(r.at))), 'each row has its time');
  assert.match(t.rows[3].detail, /time <HH:MM \| live>/, 'a refusal keeps its reason');
  assert.equal(t.most, 200);
  // The ring is on disk beside the daemon's state: a restart keeps it.
  await god('stop');
  await connected();
  const again = await god('trace', '7');
  assert.deepEqual(again.rows, t.rows);
});

test('a creator describes, checks on its copy alone, and builds a room with a thing in it', async () => {
  const s = await connected();
  assert.equal(s.world, 'local');
  const d = await god('describe');
  const place = d.nodes.find((n) => n.kind === 'souls:place');
  assert.ok(place, JSON.stringify(d));
  const placeKind = Object.keys(d.kinds).find((k) => k.startsWith('souls:place@'));
  assert.deepEqual(d.kinds[placeKind].admits, ['souls:room']);

  // A4: a check changes nothing. What the copy refuses goes no further; what it allows the world is asked about too
  // (soulsimulation/soulsimulation#12090), so a yes here is the world's own.
  const things = async () => (await god('describe')).nodes.map((n) => `${n.id} ${n.parent} ${n.kind}`).sort(), stood = await things();
  const before = relay.up;
  const bad = await god('check', 'place', 'lamp', '--in', place.id);
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'edit.child-not-admitted');
  assert.equal(bad.op, 0);
  assert.match(bad.fix, /admits/);
  assert.equal(relay.up, before, 'what the copy refuses is not sent to the world');
  const good = await god('check', 'batch', JSON.stringify([
    { op: 'place', name: 1, kind: 'room', in: place.id },
    { op: 'place', name: 2, kind: 'lamp', in: 1, at: [0.5, 0, 0.5] },
  ]));
  assert.equal(good.ok, true, JSON.stringify(good));
  assert.deepEqual([good.kinds, good.checked, good.local], [true, true, undefined], JSON.stringify(good));
  assert.deepEqual(await things(), stood, 'the world was asked, and nothing was made');
  // racks, lane C: a bare link (a creator's joint) is checked on the copy as the world checks it
  const joined = await god('check', 'batch', JSON.stringify([
    { op: 'place', name: 1, kind: 'room', in: place.id },
    { op: 'place', name: 2, kind: 'room', in: place.id },
    { op: 'link', name: 3, type: 'test:joint', ends: [2, 1], owner: 0, bare: true },
  ]));
  assert.equal(joined.ok, true, JSON.stringify(joined));
  const self = await god('check', 'batch', JSON.stringify([
    { op: 'place', name: 1, kind: 'room', in: place.id },
    { op: 'link', name: 2, type: 'test:joint', ends: [1, 1], owner: 0, bare: true },
  ]));
  assert.equal(self.code, 'edit.link', JSON.stringify(self));
  const missing = await god('check', 'remove', `${creatorScope}-999`);
  assert.equal(missing.code, 'edit.node-missing');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(await things(), stood, 'five checks, and nothing changed');
  const asked = relay.up, planned = await onCopy({ op: 'place', name: 1, kind: 'room', in: place.id });
  assert.deepEqual([planned.ok, planned.local, relay.up], [true, true, asked], 'a plan asks the copy alone, and sends nothing');

  // The edits, one answer each, the receipt naming the minted ids.
  const room = await god('place', 'room', '--in', place.id);
  assert.equal(room.ok, true, JSON.stringify(room));
  const roomId = room.names['1'];
  assert.match(roomId, /^[0-9a-f]{32}-\d+$/);
  const lamp = await god('place', 'lamp', '--in', roomId, '--at', '1,0,1');
  assert.equal(lamp.ok, true, JSON.stringify(lamp));
  const lampId = lamp.names['1'];
  const d2 = await god('describe');
  assert.equal(d2.nodes.find((n) => n.id === lampId)?.parent, roomId, 'the copy holds the new thing in the new room');
  assert.equal((await god('move', lampId, '--at', '2,0,1')).ok, true);
  // #5006 finding 5: where, clear and free read the creator's copy, with no browser.
  const where = await god('where', lampId);
  assert.deepEqual([where.ok, where.from, where.of?.id], [true, 'copy', lampId], JSON.stringify(where));
  const clear = await god('clear', lampId, '--size', '1x1');
  assert.deepEqual([clear.ok, clear.from], [true, 'copy'], JSON.stringify(clear));
  const free = await god('free', '1x1', '--near', where.at.join(','));
  assert.deepEqual([free.ok, free.from, free.at === null], [true, 'copy', false], JSON.stringify(free));
  // #3699: the room's opening hours, published as E7's field and read back from the copy as written.
  const hours = await god('hours', roomId, '--open', '09:00-17:00@mon-fri', '--open', '10:00-14:00@sat,sun');
  assert.equal(hours.ok, true, JSON.stringify(hours));
  const d3 = await god('describe');
  assert.deepEqual(d3.nodes.find((n) => n.id === roomId)?.hours, ['09:00-17:00@mon,tue,wed,thu,fri', '10:00-14:00@sat,sun']);
  assert.equal((await god('hours', roomId, '--open', '9-5')).code, 'hours.malformed');
  // #3699: words in a creator's edit are kept by the world and the edit is taken (a world with no body for the creator).
  const said = await god('batch', JSON.stringify([{ op: 'set', node: lampId, field: 30, value: { words: 'market on the green at nine' } }]));
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal((await god('event', roomId, 'market', '--when', '09:00')).code, 'when.no-calendar', 'this world publishes no calendar');
  assert.equal((await god('event', roomId, 'market', '--when', '5us')).code, 'edit.kind-unknown', 'and has no calendar entry kind');
  assert.equal((await god('remove', lampId)).ok, true);
  // What is gone is refused on the copy, before anything is sent.
  const gone = await god('set', lampId, '1', '1');
  assert.equal(gone.ok, false);
  assert.equal(gone.code, 'edit.node-missing');
  assert.equal(gone.sent, false);
  assert.match(gone.fix, /god search/);
  // Without the kinds text the copy checks only the nodes, and the world's own refusal comes back with the operation
  // that failed and a fix.
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const lampKind = Object.keys(JSON.parse(wire.editKinds(KINDS))).find((k) => k.startsWith('r2:'));
  renameSync(join(home, 'kinds', 'local.kinds'), join(dir, 'kinds.away'));
  const world = await god('batch', JSON.stringify([{ op: 'set', node: place.id, field: 1, value: 1 }, { op: 'place', name: 1, kind: lampKind, in: place.id }]));
  renameSync(join(dir, 'kinds.away'), join(home, 'kinds', 'local.kinds'));
  assert.equal(world.ok, false, JSON.stringify(world));
  assert.equal(world.local, undefined, 'refused by the world, not the copy');
  assert.equal(world.code, 'edit.child-not-admitted');
  assert.equal(world.op, 1);
  assert.match(world.fix, /admits/);
  const all = await god('status');
  assert.deepEqual(all.unanswered, []);
  console.log(`edits: ${all.sent} sent, ${all.answered} answered`);
});

test('a relation resolves on describe: beside, on a free slot, facing (#3694)', () => {
  const world = {
    nodes: [
      { id: 'a-1', kind: 'souls:room', parent: 'a-0', at: [0, 0, 0] },
      { id: 'a-2', kind: 'souls:item', parent: 'a-1', at: [1000, 0, 2000] },
      { id: 'a-3', kind: 'r2:shelf', parent: 'a-1', at: [0, 0, 0] },
      { id: 'a-4', kind: 'souls:item', parent: 'a-3', slot: 0 },
    ],
    kinds: { 'r2:shelf@00': { admits: ['thing'], slots: { 0: { admits: 'thing' }, 1: { admits: 'thing' } } } },
  };
  const of = (...a) => { const r = requestOf(a); return resolveRelation(r.req, r.relation, world).ops[0]; };
  assert.deepEqual(of('place', 'lamp', '--beside', 'a-2', '--dir', 'n', '--dist', '0.5'), { op: 'place', name: 1, kind: 'lamp', in: 'a-1', at: [1000, 0, 1500] });
  assert.deepEqual(of('place', 'lamp', '--on', 'a-3'), { op: 'place', name: 1, kind: 'lamp', in: 'a-3', slot: 1, at: [0, 0, 0] });
  assert.deepEqual(of('move', 'a-2', '--facing', 'e'), { op: 'move', node: 'a-2', yaw: 90000, at: [1000, 0, 2000] });
  assert.equal(of('place', 'lamp', '--in', 'a-1', '--at', '1,0,0', '--facing', 'a-2').yaw, 0, 'facing +z toward the other');
  assert.throws(() => of('place', 'lamp', '--beside', 'a-9'), /no a-9/);
  assert.deepEqual(requestOf(['place', 'room', '--in', 'a-0', '--build', 'hut', '--step', 'shell']).req, { op: 'edit', ops: [{ op: 'place', name: 1, kind: 'room', in: 'a-0' }], build: 'hut', step: 'shell' });
  assert.throws(() => requestOf(['remove', 'a-2', '--build', 'hut']), /both/);
});

test('undo and redo step the world\'s history, a build is undone whole, and a relation places beside (#3694)', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  assert.equal((await god('undo', '--build', 'hut')).code, 'undo.no-step');
  // A build of two steps, then a thing beside the lamp that is no step.
  const room = await god('place', 'room', '--in', place.id, '--build', 'hut', '--step', 'shell');
  assert.equal(room.ok, true, JSON.stringify(room));
  assert.deepEqual([room.build, room.step], ['hut', 'shell']);
  const roomId = room.names['1'];
  const lamp = await god('place', 'lamp', '--in', roomId, '--at', '1,0,1', '--build', 'hut', '--step', 'lamp');
  assert.equal(lamp.ok, true, JSON.stringify(lamp));
  const beside = await god('place', 'item', '--beside', lamp.names['1'], '--dir', 's', '--dist', '0.5');
  assert.equal(beside.ok, true, JSON.stringify(beside));
  const at = (d, id) => d.nodes.find((n) => n.id === id);
  assert.deepEqual(at(await god('describe'), beside.names['1'])?.at, [1, 0, 1.5], 'beside the lamp, 0.5 m south');
  // Undo takes the newest away and says what changed; redo gives it back with the same id.
  const undone = await god('undo');
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.equal(undone.undone, true);
  assert.ok(undone.changed, 'the answer says what changed');
  assert.equal(at(await god('describe'), beside.names['1']), undefined);
  assert.equal((await god('redo')).ok, true);
  assert.ok(at(await god('describe'), beside.names['1']), 'redone with its id');
  assert.equal((await god('undo')).ok, true);
  // The build, both steps, at once.
  const build = await god('undo', '--build', 'hut');
  assert.equal(build.ok, true, JSON.stringify(build));
  assert.equal(build.steps, 2);
  const d = await god('describe');
  assert.equal(at(d, roomId), undefined, 'the build is gone whole');
  console.log(`undo: a build of 2 steps undone in one command; redo gave back ${beside.names['1']}`);
});

// soulsimulation/soulsimulation#9881: the world has one list of its creator's edits, the page's among them, and an undo takes the
// newest. The page's connection stands beside the client's here, as on soul.game.
async function besideThePage(z) {
  await connected();
  for (const until = Date.now() + 15_000; !(await page('status')).connected;) { assert.ok(Date.now() < until, 'the page connects'); await new Promise((r) => setTimeout(r, 100)); }
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place').id;
  const hall = await god('place', 'room', '--in', place, '--at', `141,0,${z}`);
  assert.equal(hall.ok, true, JSON.stringify(hall));
  const room = hall.names['1'];
  const placed = async (who, kind, x, ...more) => { const a = await who('place', kind, '--in', room, '--at', `${x},0,1`, ...more); assert.equal(a.ok, true, JSON.stringify(a)); return a.names['1']; };
  const step = (kind, x, build, name) => placed(god, kind, x, '--build', build, '--step', name);
  const stand = async (...ids) => { const has = new Set((await page('describe')).nodes.map((n) => n.id)); return ids.map((id) => has.has(id)); };
  return { room, placed, step, stand, well: await placed(god, 'souls:item', 0) };
}

test('#9881: a thing placed on the page after a build is not undone with it, nor by a rewind', async () => {
  const { placed, step, stand, well } = await besideThePage(141);
  const walls = await step('souls:item', 0.5, 'cabin', 'walls'), roof = await step('souls:item', 1, 'cabin', 'roof'), bench = await placed(page, 'r2:lamp', 1.5);
  // the world is told which edits are meant (soulsimulation/soulsimulation#10541), so what is on top of them stays; the way of
  // a world that can't be told is in ops-creator.test.mjs
  const to = await god('build', 'rewind', 'cabin', '--to', 'walls');
  assert.deepEqual([to.ok, to.steps], [true, 1], JSON.stringify(to));
  assert.deepEqual(await stand(well, walls, roof, bench), [true, true, false, true]);
  const all = await god('undo', '--build', 'cabin');
  assert.deepEqual([all.ok, all.steps], [true, 1], JSON.stringify(all));
  assert.deepEqual(await stand(well, walls, roof, bench), [true, false, false, true]);
  assert.equal((await god('undo')).ok, true); // the bench, the newest that stands
  assert.deepEqual(await stand(well, bench), [true, false]);
});

test('undo --list tells the edits by number, and undo --edit takes the one that is meant, whatever came after it', async () => {
  const { room, placed, stand, well } = await besideThePage(146);
  const crates = await god('place', 'souls:item', '--in', room, '--at', '1,0,2', '--row', '4', '--gap', '0.5');
  assert.equal(crates.ok, true, JSON.stringify(crates));
  const ids = Object.values(crates.names), lamp = await placed(page, 'r2:lamp', 3);
  const list = await god('undo', '--list', '3');
  assert.deepEqual([list.edits.length, list.edits[0].things, list.edits[1].things.length === 3 && list.edits[1].things.every((id) => ids.includes(id)), list.edits[1].when], [3, [lamp], true, 'just now'], JSON.stringify(list));
  assert.match(list.edits[1].did, /^placed 4 items in /);
  assert.deepEqual([list.edits.map((e) => e.yours).slice(0, 2), /without `yours` was made on the page/.test(list.note)], [[undefined, true], true], 'the lamp was placed on the page');
  const n = String(list.edits[1].edit), gone = await god('undo', '--edit', n);
  assert.deepEqual([gone.ok, gone.undone, gone.what], [true, true, list.edits[1].did], JSON.stringify(gone));
  assert.deepEqual(await stand(well, lamp, ...ids), [true, true, false, false, false, false]);
  const twice = await god('undo', '--edit', n);
  assert.deepEqual([twice.ok, twice.code], [false, 'undo.not-kept'], JSON.stringify(twice));
  assert.match(twice.fix, /undo --list/);
  const back = (await god('undo', '--list')).undone[0];
  assert.equal((await god('redo', '--edit', String(back.edit))).ok, true);
  assert.deepEqual(await stand(lamp, ...ids), [true, true, true, true, true]);
});

test('#9881: Undo pressed on the page takes a step of a build, and the edit from before the build stays', async () => {
  const { step, stand, well } = await besideThePage(151);
  const walls = await step('souls:item', 0.5, 'shed', 'walls'), roof = await step('souls:item', 1, 'shed', 'roof');
  assert.equal((await page('undo')).ok, true);
  assert.deepEqual(await stand(well, walls, roof), [true, true, false]);
  const rest = await god('undo', '--build', 'shed');
  assert.deepEqual([await stand(well, walls), rest.ok, rest.steps], [[true, false], true, 1], JSON.stringify(rest));
  const none = await god('undo', '--build', 'shed');
  assert.equal(none.code, 'undo.no-step');
  assert.match(none.fix, /before the world's last start: then it stands/); // soulsimulation#10099
  assert.deepEqual(await stand(well), [true]);
});

test('#9881: a step the world made whose answer came too late is undone with its build', async (t) => {
  const { room, step, stand, well } = await besideThePage(161);
  t.after(() => relay.release());
  const floor = await step('souls:item', 0.5, 'porch', 'floor');
  relay.held = [];
  const late = await god('place', 'r2:lamp', '--in', room, '--at', '1,0,1', '--build', 'porch', '--step', 'light');
  relay.release();
  assert.deepEqual([late.ok, late.code], [false, 'edit.unanswered'], JSON.stringify(late));
  await connected();
  const lights = (await page('describe')).nodes.filter((n) => n.parent === room && n.at?.[0] === 1);
  assert.equal(lights.length, 1, 'the world made it');
  // soul#849: asked by its number once it is heard again, the world says so
  const told = await god('trace', '--edit', String(late.sequence));
  assert.deepEqual([told.ok, told.done, told.names?.['1']], [true, true, lights[0].id], JSON.stringify(told));
  assert.match(late.fix, new RegExp(`god trace --edit ${late.sequence}`));
  const all = await god('undo', '--build', 'porch');
  assert.deepEqual([await stand(well, floor, lights[0].id), all.ok, all.steps], [[true, false, false], true, 2], JSON.stringify(all));
});

test('#3701: build words, today\'s plan file in the world\'s units, and a claim over a plan\'s plots', () => {
  assert.deepEqual(buildOf(['district']), { act: 'districts' });
  assert.deepEqual(buildOf(['district', 'market', '--file', 'p.json']), { act: 'record', id: 'market', file: 'p.json' });
  assert.deepEqual(buildOf(['claim', 'house', '--area', '0,-0.01,0.01,0.01']), { act: 'claim', part: 'house', area: [0, -10, 10, 10] });
  assert.deepEqual(buildOf(['claim', 'house', '--district', 'market', '--plots', 'a,b']), { act: 'claim', part: 'house', district: 'market', plots: ['a', 'b'] });
  assert.deepEqual(buildOf(['release', 'k1a2b3c4d']), { act: 'release', claim: 'c:k1a2b3c4d' });
  assert.throws(() => buildOf(['claim', 'house', '--area', '0.005,0,0.001,0.001']), /x0 < x1/);
  assert.throws(() => buildOf(['claim', 'house']), /--area .* --district/);
  assert.deepEqual(requestOf(['place', 'room', '--in', 'aa-0', '--claim', 'k1a2b3c4d']).req.claim, 'c:k1a2b3c4d');
  const row = planRow('Market', { title: 'Market Quarter', plots: [{ id: 'a', at: [2, 2], size: [2, 2], use: 'Bakery' }], roads: [{ id: 'main', width: 6, path: [[-5, 0], [5, 0]] }], chapters: [['a']] });
  assert.deepEqual(row, ['d:market', 'title:market-quarter', [['p:a', 2000, 2000, 2000, 2000, 0, 'use:bakery']], [['road:main', 6000, [-5000, 0, 5000, 0]]], [['p:a']]]);
  assert.deepEqual(areaOf(row[2]), [1000, 1000, 3000, 3000]);
  // A quarter turn swaps a plot's width and depth on the ground.
  assert.deepEqual(areaOf([['p:b', 0, 0, 4000, 2000, 90_000]]), [-1000, -2000, 1000, 2000]);
});

/** soulsimulation#8482: a claim a test makes is released when the test ends, passed or failed, so a later test's place is
 * not inside it. One released already is `claim.unknown`. */
const releaseAtEnd = (t, claimed) => { if (claimed?.claim?.id) t.after(() => god('build', 'release', claimed.claim.id)); };

test('#3701: a creator records a district plan, claims its first chapter, builds inside it and is refused outside', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const file = join(dir, 'market.json');
  writeFileSync(file, JSON.stringify({ id: 'market', title: 'Market quarter', plots: [{ id: 'a', at: [2, 2], size: [2, 2] }, { id: 'b', at: [10, 2], size: [2, 2] }], chapters: [['a'], ['b']] }));
  const recorded = await god('build', 'district', 'market', '--file', file);
  assert.equal(recorded.ok, true, JSON.stringify(recorded));
  assert.equal((await god('build', 'district', 'market', '--file', file)).code, 'district.exists');
  const plan = await god('build', 'district', 'market');
  assert.deepEqual(plan.district.plots.map((p) => p.status), ['planned', 'planned']);
  assert.deepEqual(plan.district.next.plots, ['a']);
  assert.deepEqual((await god('build', 'district')).districts, [{ id: 'market', title: 'market-quarter', counts: { plots: 2, claimed: 0, planned: 2 } }]);

  const claimed = await god('build', 'claim', 'house', '--district', 'market');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const c = claimed.claim.id;
  assert.deepEqual(claimed.claim.area, [1, 1, 3, 3]);
  const after = await god('build', 'district', 'market');
  assert.deepEqual(after.district.plots.map((p) => p.status), ['claimed', 'planned']);
  assert.deepEqual(after.district.next.plots, ['b']);

  // Under the claim: inside builds, outside is refused by the world with the operation and a fix.
  const inside = await god('place', 'room', '--in', place.id, '--at', '2,0,2', '--claim', c);
  assert.equal(inside.ok, true, JSON.stringify(inside));
  const outside = await god('place', 'room', '--in', place.id, '--at', '10,0,2', '--claim', c);
  assert.deepEqual([outside.ok, outside.code, outside.op], [false, 'edit.outside-claim', 0], JSON.stringify(outside));
  assert.match(outside.fix, /inside its area/);
  // Not under it: its area is refused, the rest of the world is free.
  const into = await god('remove', inside.names['1']);
  assert.deepEqual([into.ok, into.code], [false, 'edit.claimed'], JSON.stringify(into));
  assert.equal((await god('place', 'room', '--in', place.id, '--at', '20,0,2')).ok, true);
  assert.equal((await god('place', 'room', '--in', place.id, '--claim', 'c:k0000000')).code, 'edit.claim-unknown');
  // Released, the area is the lead's again.
  assert.deepEqual((await god('build', 'claims')).claims.map((x) => x.id), [c]);
  assert.equal((await god('build', 'release', c)).ok, true);
  assert.deepEqual((await god('build', 'claims')).claims, []);
  assert.equal((await god('remove', inside.names['1'])).ok, true);
  assert.equal((await god('build', 'release', c)).code, 'claim.unknown');
});

test('#3728: a place by its shape goes to the claims judge as any edit: refused edit.claimed in a claim it is not under', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const made = await god('place', 'room', '--in', place.id, '--at', '81,0,81');
  assert.equal(made.ok, true, JSON.stringify(made));
  const room = made.names['1'];
  const claimed = await god('build', 'claim', 'lawn', '--area', '80,80,84,84');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const c = claimed.claim.id;
  // The world judges a place at its spot: a shape stands at its parent's origin, here the claimed room's.
  const into = await god('place', 'souls:item', '--path', '[[0,0],[1,1]]', '--in', room);
  assert.deepEqual([into.ok, into.code], [false, 'edit.claimed'], JSON.stringify(into));
  const under = await god('place', 'souls:item', '--rect', '0,0,2,2', '--in', room, '--claim', c);
  assert.equal(under.ok, true, JSON.stringify(under));
  assert.equal((await god('build', 'release', c)).ok, true);
});

test('#3728: move --by and clone go to the claims judge as any edit: refused by name in a claim they are not under', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const made = await god('place', 'room', '--in', place.id, '--at', '61,0,61');
  assert.equal(made.ok, true, JSON.stringify(made));
  const room = made.names['1'];
  const claimed = await god('build', 'claim', 'yard', '--area', '60,60,64,64');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const c = claimed.claim.id;
  const moved = await god('move', room, '--by', '1,0');
  assert.deepEqual([moved.ok, moved.code], [false, 'edit.claimed'], JSON.stringify(moved));
  const cloned = await god('clone', room, '--at', '63,63');
  assert.deepEqual([cloned.ok, cloned.code], [false, 'edit.claimed'], JSON.stringify(cloned));
  // Under the claim, each of the clone's edits carries it.
  const movedUnder = await god('move', room, '--by', '1,0', '--claim', c);
  assert.equal(movedUnder.ok, true, JSON.stringify(movedUnder));
  const clonedUnder = await god('clone', room, '--at', '63,63', '--claim', c);
  assert.equal(clonedUnder.ok, true, JSON.stringify(clonedUnder));
  assert.equal((await god('build', 'release', c)).ok, true);
  // soulsimulation#9707: in an open build each of a clone's edits carries the build too, so undo --build takes it back
  assert.equal((await god('build', 'start', 'rooms', '--steps', 'copies')).ok, true);
  assert.equal((await god('select', '--in', place.id)).ok, true);
  const copied = await god('clone', room, '--at', '67,67');
  assert.equal(copied.ok, true, JSON.stringify(copied));
  const { steps: [step] } = await god('build', 'done', 'rooms');
  assert.deepEqual([step.edits, step.refused], [1, 0], 'the clone is noted, the list is not');
  const undone = await god('undo', '--build', 'rooms');
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const left = (await god('describe')).nodes.map((n) => n.id);
  assert.deepEqual(copied.copies.filter((id) => left.includes(id)), [], 'the copy is gone');
  assert.ok(left.includes(room), 'the room it was copied from stays');
  // soulsimulation#9772: so do an import's edits and a recolor, which the command sends by itself
  const file = join(dir, 'room.souls.json');
  assert.equal((await god('export', file)).ok, true);
  assert.equal((await god('remove', room)).ok, true); // the one thing the import then places again
  const before = (await god('describe')).nodes.map((n) => n.id).sort();
  assert.equal((await god('build', 'start', 'again', '--steps', 'all')).ok, true);
  t.after(() => god('build', 'done', 'again'));
  const brought = await god('import', file), tinted = await god('recolor', place.id, '#aa3311');
  assert.ok(brought.edits > 0 && brought.placed > 0, JSON.stringify(brought));
  assert.equal(tinted.ok, true, JSON.stringify(tinted));
  assert.equal((await god('build', 'show')).steps[0].edits, 2, 'the import and the recolor are noted');
  const back = await god('undo', '--build', 'again');
  assert.deepEqual([back.ok, back.steps], [true, brought.edits + 1], JSON.stringify(back));
  assert.deepEqual((await god('describe')).nodes.map((n) => n.id).sort(), before, 'the world is as it was before the build');
});

test('#3728: select\'s remove and move go to the claims judge as one edit: refused edit.claimed in a claim they are not under', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const made = await god('place', 'room', '--in', place.id, '--at', '91,0,91');
  assert.equal(made.ok, true, JSON.stringify(made));
  const room = made.names['1'];
  assert.equal((await god('place', 'souls:item', '--in', room, '--at', '0.5,0,0.5')).ok, true);
  const claimed = await god('build', 'claim', 'shed', '--area', '90,90,94,94');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const c = claimed.claim.id;
  assert.equal((await god('select', '--in', room)).selected, 1, 'a list is not an edit');
  const moved = await god('select', '--in', room, '--by', '0.5,0');
  assert.deepEqual([moved.ok, moved.code], [false, 'edit.claimed'], JSON.stringify(moved));
  const removed = await god('select', '--in', room, '--remove');
  assert.deepEqual([removed.ok, removed.code], [false, 'edit.claimed'], JSON.stringify(removed));
  // Under the claim, both are made.
  assert.equal((await god('select', '--in', room, '--by', '0.5,0', '--claim', c)).ok, true);
  const gone = await god('select', '--in', room, '--remove', '--claim', c);
  assert.equal(gone.ok, true, JSON.stringify(gone));
  assert.equal((await god('select', '--in', room)).selected, 0);
  assert.equal((await god('build', 'release', c)).ok, true);
});

// soulsimulation/soulsimulation#9877: a command older than its daemon still sends a change whose filter it dropped.
test('#9877: the daemon refuses a select that changes with no filter, or with a radius and no point; a list and the whole world by its id work', async () => {
  await connected();
  const before = (await god('describe')).nodes, world = before.find((n) => n.parent == null).id;
  for (const change of [{ remove: true }, { by: '1,0' }, { replace: 'souls:item' }, { set: { 1: 'x' } }, { recolor: '#aa3311' }]) {
    for (const lost of [{}, { in: '' }, { kind: 'room', radius: '5' }]) {
      const out = await call(home, ME, { op: 'edit', world: { verb: 'select', ...lost, ...change } }, { pkg: PKG, ms: 15_000 });
      assert.deepEqual([out.ok, out.code], [false, 'select.flag'], JSON.stringify([lost, change, out]));
    }
  }
  assert.deepEqual((await god('describe')).nodes.map((n) => n.id).sort(), before.map((n) => n.id).sort(), 'nothing went');
  const all = await god('select');
  assert.equal(all.ok, true, JSON.stringify(all));
  assert.equal((await god('select', '--in', world)).selected, all.selected, 'the world\'s id picks everything');
});

// souls#8147: one instruction replaces, sets or recolours everything it selects, as one edit and one undo.
test('souls#8147: select --replace makes 12 things another kind in one edit and one undo; one refused match refuses them all; --set lit=true on 20 lamps', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const made = await god('place', 'room', '--in', place.id, '--at', '121,0,121');
  assert.equal(made.ok, true, JSON.stringify(made));
  const room = made.names['1'];
  assert.equal((await god('place', 'souls:item', '--in', room, '--at', '0,0,0', '--grid', '4x3', '--gap', '0.5')).ok, true);
  const kindsIn = async () => (await god('describe')).nodes.filter((n) => n.parent === room).map((n) => String(n.kind).split('@')[0]);
  const count = (list, k) => list.filter((x) => x === k).length;
  const swapped = await god('select', '--in', room, '--kind', 'souls:item', '--replace', 'r2:lamp');
  assert.equal(swapped.ok, true, JSON.stringify(swapped));
  assert.match(swapped.did, /replaced 12 with r2:lamp: 12 selected/);
  let now = await kindsIn();
  assert.deepEqual([count(now, 'souls:item'), count(now, 'r2:lamp')], [0, 12], 'one edit made all twelve');
  assert.equal((await god('undo')).ok, true);
  now = await kindsIn();
  assert.deepEqual([count(now, 'souls:item'), count(now, 'r2:lamp')], [12, 0], 'one undo took all twelve back');
  // A claim over one of them: the world refuses that one, so the edit is refused whole and nothing changes.
  const claimed = await god('build', 'claim', 'corner', '--area', '121.6,121.4,121.9,121.6');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  const refused = await god('select', '--in', room, '--kind', 'souls:item', '--replace', 'r2:lamp');
  assert.deepEqual([refused.ok, refused.code], [false, 'edit.claimed'], JSON.stringify(refused));
  now = await kindsIn();
  assert.deepEqual([count(now, 'souls:item'), count(now, 'r2:lamp')], [12, 0], 'none of them changed');
  assert.equal((await god('build', 'release', claimed.claim.id)).ok, true);
  // --set by the state's name, on 20 lamps, from the kind's entry the home keeps.
  const lit = join(home, 'kinds', 'r2-lamp.json');
  writeFileSync(lit, JSON.stringify({ format: 'souls-entry/1', kind: 'r2:lamp', owner: 'thing', state: { lit: { n: 1, type: 'bool', default: false } } }));
  try {
    const hall = (await god('place', 'room', '--in', place.id, '--at', '131,0,131')).names['1'];
    assert.equal((await god('place', 'r2:lamp', '--in', hall, '--at', '0,0,0', '--grid', '5x4', '--gap', '0.4')).ok, true);
    const set = await god('select', '--in', hall, '--kind', 'r2:lamp', '--set', 'lit=true');
    assert.equal(set.ok, true, JSON.stringify(set));
    assert.match(set.did, /: 20 selected/);
    const lamps = (await god('describe')).nodes.filter((n) => n.parent === hall);
    assert.equal(lamps.length, 20);
    for (const l of [lamps[0], lamps[19]]) { const d = await god('describe', l.id); assert.equal(d.fields?.lit, true, JSON.stringify(d)); }
    assert.equal((await god('select', '--in', hall, '--set', 'lot=true')).code, 'state.unknown');
    assert.equal((await god('select', '--in', hall, '--kind', 'r2:lamp', '--set', 'lit=yes')).code, 'state.value');
  } finally { rmSync(lit, { force: true }); }
});

test('#3700: own, access and zone words make today\'s marks in the world\'s units', () => {
  const soul = `${'ab'.repeat(16)}-4`;
  assert.deepEqual(layerOf('own', ['aa-1', soul, '--private']), { act: 'own', node: 'aa-1', owner: soul, access: 2 });
  assert.deepEqual(layerOf('own', ['aa-1', `s_${soul}`]), { act: 'own', node: 'aa-1', owner: soul }, 'the id as the Soul\'s own client says it');
  assert.deepEqual(layerOf('own', ['aa-1', 'god']), { act: 'own', node: 'aa-1', owner: 'owner:god' });
  assert.deepEqual(layerOf('own', ['aa-1', 'none', '--public']), { act: 'own', node: 'aa-1', owner: 0, access: 1 });
  assert.deepEqual(layerOf('access', ['aa-1', 'none']), { act: 'access', node: 'aa-1', access: 0 });
  assert.throws(() => layerOf('own', ['aa-1', 'Ana']), /a Soul's id/);
  assert.throws(() => layerOf('access', ['aa-1', 'secret']), /private\|public\|none/);
  assert.deepEqual(outlineOf({ rect: '0,0,20,10' }), [-10000, -5000, 10000, -5000, 10000, 5000, -10000, 5000]);
  assert.equal(outlineOf({ circle: '0,0,1000' }).length, 24);
  assert.throws(() => layerOf('zone', ['market', 'casino', '--rect', '0,0,1,1']), /residential\|commercial/);
  assert.deepEqual(requestOf(['secret']).layer, { act: 'secret' });
});

test('#3700: a creator marks a room private to a Soul, zones the land, and secret places stay off', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id, '--at', '40,0,40');
  assert.equal(room.ok, true, JSON.stringify(room));
  const id = room.names['1'], soul = `${'ab'.repeat(16)}-4`;
  const owned = await god('own', id, soul, '--private');
  assert.equal(owned.ok, true, JSON.stringify(owned));
  const marks = (await god('describe')).nodes.find((n) => n.id === id).marks;
  assert.deepEqual(marks, { owner: soul, access: 2 });
  assert.deepEqual((await god('layers')).marked.find((m) => m.id === id), { id, kind: 'souls:room', owner: soul, access: 'private' });
  assert.equal((await god('access', id, 'public')).ok, true);
  assert.equal((await god('describe')).nodes.find((n) => n.id === id).marks.access, 1);
  // A mark that does not read is the world's refusal, with a fix.
  const bad = await god('set', id, '144', '7');
  assert.deepEqual([bad.ok, bad.code], [false, 'edit.owner-malformed'], JSON.stringify(bad));
  assert.match(bad.fix, /access <id>/);

  const zoned = await god('zone', 'Market Square', 'commercial', '--rect', '0,0,20,10');
  assert.equal(zoned.ok, true, JSON.stringify(zoned));
  assert.ok(zoned.suits.includes('building.commercial'));
  assert.equal((await god('zone', 'park', 'park', '--circle', '50,0,8')).ok, true);
  const L = await god('layers');
  assert.deepEqual(L.zones.map((z) => [z.name, z.use, z.outline.length]), [['market-square', 'commercial', 4], ['park', 'park', 12]]);
  assert.deepEqual((await god('zone-suggest', 'wild')).categories.slice(0, 2), ['vegetation.tree', 'terrain.landform']);
  const secret = await god('secret');
  assert.deepEqual([secret.ok, secret.code], [false, 'secret.off']);
  assert.match(secret.fix, /every place is on every Soul/);
});

test('boot-body admission is shared by describe and local checks without revising kind pins', async () => {
  await connected();
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const original = JSON.parse(wire.editKinds(KINDS));
  const placeKind = Object.keys(original).find((n) => n.startsWith('souls:place@'));
  const itemKind = Object.keys(original).find((n) => n.startsWith('souls:item@'));
  assert.ok(!original[placeKind].admits.includes('body'));
  const file = join(home, 'kinds', 'local.kinds'), source = KINDS + `# souls-boot-body ${placeKind}\n`;
  const initial = await god('describe'), place = initial.nodes.find((n) => n.kind === 'souls:place');
  assert.ok(place, JSON.stringify(initial));
  assert.equal((await god('check', 'place', 'souls:body', '--in', place.id)).code, 'edit.child-not-admitted');
  writeFileSync(file, source);
  try {
    const described = await god('describe');
    assert.deepEqual(Object.keys(described.kinds).sort(), Object.keys(original).sort(), 'all full hashes remain unchanged');
    assert.deepEqual(described.kinds[placeKind].admits, ['body', 'souls:room']);
    const before = relay.up;
    const checked = await onCopy({ op: 'place', name: 1, kind: 'souls:body', in: place.id });
    assert.equal(checked.ok, true, JSON.stringify(checked));
    assert.equal(checked.kinds, true);
    assert.equal(relay.up, before, 'the boot admission is checked locally without a world request');
    // this world was booted without that admission: the command gives its refusal, not the copy's yes
    const asked = await god('check', 'place', 'souls:body', '--in', place.id);
    assert.deepEqual([asked.ok, asked.code], [false, 'edit.child-not-admitted'], JSON.stringify(asked));
    const copy = new wire.Copy();
    const ops = JSON.stringify([{ op: 'remove', node: place.id }]);
    for (const annotation of ['# souls-boot-body', '# souls-boot-body unknown@pin', `# souls-boot-body ${itemKind}`, `# souls-boot-body ${placeKind} thing`]) {
      const invalid = KINDS + annotation + '\n';
      assert.throws(() => wire.editKinds(invalid), /kinds-text/);
      assert.equal(JSON.parse(wire.editCheck(copy, ops, invalid)).code, 'edit.kinds-text');
    }
    copy.free();
  } finally {
    writeFileSync(file, KINDS);
  }
  assert.deepEqual(JSON.parse(wire.editKinds(KINDS)), original, 'absent-annotation behavior is unchanged');
});

test('souls#7412: a thing placed at a kind revision older than the build\'s is checked on the copy, and listed once', async () => {
  await connected();
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const held = Object.keys(JSON.parse(wire.editKinds(KINDS))).find((n) => n.startsWith('souls:place@'));
  // The build's revision of souls:place admits items too: another line, so another pin. The world took it at its own,
  // the pin its place (and the copy's) still holds; the kinds text it hands a creator says so in one line.
  const revised = KINDS.replace('{1: "souls:place", 2: "place", 11: ["souls:room"]}', '{1: "souls:place", 2: "place", 11: ["souls:room", "souls:item"]}');
  const built = Object.keys(JSON.parse(wire.editKinds(revised))).find((n) => n.startsWith('souls:place@'));
  assert.notEqual(built, held);
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  assert.ok(place);
  const file = join(home, 'kinds', 'local.kinds');
  writeFileSync(file, revised);
  try {
    assert.equal((await god('check', 'place', 'souls:item', '--in', place.id)).code, 'edit.kind-unknown', 'the build\'s pin alone: the place is unknown');
    writeFileSync(file, revised + `# souls-kind-taken ${held} ${built}\n`);
    const described = await god('describe');
    assert.deepEqual(Object.keys(described.kinds).filter((n) => n.startsWith('souls:place@')), [held], 'one pin, the world\'s');
    assert.ok(['souls:room', 'souls:item'].every((a) => described.kinds[held].admits.includes(a)), 'under the build\'s rules');
    const checked = await onCopy({ op: 'place', name: 1, kind: 'souls:item', in: place.id });
    assert.equal(checked.ok, true, JSON.stringify(checked));
  } finally {
    writeFileSync(file, KINDS);
  }
});

test('runtime activity projection shares exact pins and boot admissions across describe and checks', async () => {
  await connected();
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const original = JSON.parse(wire.editKinds(KINDS));
  const placeKind = Object.keys(original).find((n) => n.startsWith('souls:place@'));
  const itemKind = Object.keys(original).find((n) => n.startsWith('souls:item@'));
  const pins = [`creator:activity@1220${'ab'.repeat(32)}`, `creator:activity@1220${'cd'.repeat(32)}`];
  const source = KINDS + `# souls-boot-body ${placeKind}\n` + pins.map((pin) => `# souls-boot-activity ${placeKind} ${pin}\n`).join('');
  const projected = JSON.parse(wire.editKinds(source));
  const file = join(home, 'kinds', 'local.kinds');
  writeFileSync(file, source);
  try {
    const described = await god('describe');
    const place = described.nodes.find((n) => n.kind === 'souls:place');
    assert.deepEqual(Object.keys(described.kinds).sort(), [...Object.keys(original), ...pins].sort());
    for (const pin of pins) {
      assert.deepEqual(projected[pin], { owner: 'activity', admits: [], slots: {} });
      assert.deepEqual(described.kinds[pin], { admits: [] });
    }
    assert.deepEqual(described.kinds[placeKind].admits, ['body', 'creator:activity', 'souls:room']);
    for (const [name, kind] of Object.entries(original)) if (name !== placeKind) assert.deepEqual(projected[name], kind);
    const before = relay.up;
    for (const pin of pins) {
      const checked = await onCopy({ op: 'place', name: 1, kind: pin, in: place.id }, { op: 'move', node: 1, at: [1, 0, 1] });
      assert.equal(checked.ok, true, JSON.stringify(checked));
    }
    assert.equal(relay.up, before, 'runtime admission checks ask the world nothing');
    const copy = new wire.Copy(), ops = JSON.stringify([{ op: 'remove', node: place.id }]);
    const invalid = [
      '# souls-boot-activity', `# souls-boot-activity ${placeKind} creator:activity`,
      `# souls-boot-activity ${placeKind} creator:activity@pin`,
      `# souls-boot-activity ${placeKind} creator:activity@1220${'AB'.repeat(32)}`,
      `# souls-boot-activity unknown@pin ${pins[0]}`, `# souls-boot-activity ${itemKind} ${pins[0]}`,
      `# souls-boot-activity ${placeKind} ${itemKind}`, // existing wrong-owner collision
      `# souls-boot-activity ${placeKind} ${placeKind}`, // existing place collision
      `# souls-boot-activity ${placeKind} ${pins[0]} extra`,
    ];
    for (const annotation of invalid) {
      assert.throws(() => wire.editKinds(KINDS + annotation + '\n'), /kinds-text/);
      assert.equal(JSON.parse(wire.editCheck(copy, ops, KINDS + annotation + '\n')).code, 'edit.kinds-text');
    }
    assert.deepEqual(JSON.parse(wire.editKinds(source + `# souls-boot-activity ${placeKind} ${pins[0]}\n`)), projected, 'identical repeated projection is harmless');
    copy.free();
  } finally { writeFileSync(file, KINDS); }
  assert.deepEqual(JSON.parse(wire.editKinds(KINDS)), original, 'absent annotation behavior is unchanged');
});

test('coexisting pinned revisions stay described and checkable by full name', async () => {
  const revisions = '{1: "creator:fixture", 2: "thing", 19: "first"}\n{1: "creator:fixture", 2: "thing", 19: "second"}\n';
  const file = join(home, 'kinds', 'local.kinds');
  writeFileSync(file, KINDS + revisions);
  try {
    const d = await god('describe');
    assert.equal(d.ok, true, JSON.stringify(d));
    const names = Object.keys(d.kinds).filter((n) => n.startsWith('creator:fixture@'));
    assert.equal(names.length, 2);
    const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
    wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
    const separately = revisions.trim().split('\n').flatMap((line) => Object.keys(JSON.parse(wire.editKinds(line))));
    assert.deepEqual(names.sort(), separately.sort(), 'exported revisions keep their original hashes');
    const room = d.nodes.find((n) => n.kind === 'souls:room');
    for (const kind of names) {
      const check = await onCopy({ op: 'place', name: 1, kind, in: room.id });
      assert.equal(check.ok, true, JSON.stringify(check));
      assert.equal(check.kinds, true);
    }
    const ambiguous = await god('check', 'place', 'creator:fixture', '--in', room.id);
    assert.equal(ambiguous.code, 'edit.kind-unknown');
    assert.match(ambiguous.detail, /ambiguous, 2 pinned revisions/);
    assert.deepEqual(ambiguous.choices, names.sort(), 'each pinned revision, to choose from');
    // #8367: an ambiguous hall's refusal names its revisions in the fix, never describe, and the first choice works as the next command
    writeFileSync(file, KINDS + revisions + '{1: "eden:hall", 2: "thing", 19: "big"}\n{1: "eden:hall", 2: "thing", 19: "small"}\n');
    const halls = Object.keys((await god('describe')).kinds).filter((n) => n.startsWith('eden:hall@')).sort();
    assert.equal(halls.length, 2);
    const r = await god('check', 'place', 'eden:hall', '--in', room.id);
    assert.equal(r.code, 'edit.kind-unknown', JSON.stringify(r));
    assert.deepEqual(r.choices, halls);
    assert.ok(r.fix.includes(r.choices.join(', ')) && !r.fix.includes('describe'), r.fix);
    const next = await onCopy({ op: 'place', name: 1, kind: r.choices[0], in: room.id });
    assert.equal(next.ok, true, JSON.stringify(next));
    // a kind pinned twice, as a part of rooms and as a thing (every world of the template has eden:window so): the plain name is the thing's
    writeFileSync(file, KINDS + '{1: "eden:pane", 2: "place"}\n{1: "eden:pane", 2: "thing", 11: ["thing"], 19: "glass"}\n');
    const pane = await onCopy({ op: 'place', name: 1, kind: 'eden:pane', in: room.id });
    assert.equal(pane.ok, true, JSON.stringify(pane));
    writeFileSync(file, KINDS + revisions + '{1: "eden:hall", 2: "thing", 19: "big"}\n{1: "eden:hall", 2: "thing", 19: "small"}\n');
    // #10092: a name no kind has: at most three plain names, and the find that looks for its words
    const none = await god('check', 'place', 'eden:hal', '--in', room.id);
    assert.deepEqual([none.code, none.choices[0], none.try], ['edit.kind-unknown', 'eden:hall', undefined], JSON.stringify(none));
    assert.ok(none.choices.length <= 3 && none.choices.every((k) => !k.includes('@')) && / god find hal$/.test(none.fix), JSON.stringify(none));
    assert.throws(() => wire.editKinds(KINDS + revisions + '{1: "creator:fixture", 2: 42}'), /kinds-text/);
    // Ordinary sets still name cross-kind references together rather than line by line.
    const references = '{1: "creator:base", 2: "thing"}\n{1: "creator:linked", 2: "thing", 10: {1: "creator:base"}}';
    assert.equal(Object.keys(JSON.parse(wire.editKinds(references))).length, 2);
  } finally {
    writeFileSync(file, KINDS);
  }
});

test('pairing asks for the creator scope and keeps the creator\'s token', async () => {
  const asked = [];
  const server = createHttp((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') { asked.push(JSON.parse(body)); return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'x', interval: 5 })); }
      res.end(JSON.stringify({ token: `creator-${'ab'.repeat(16)}-4.${'cd'.repeat(32)}`, grant: `creator-${'ab'.repeat(16)}-4` }));
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const at = join(dir, 'paired', '.souls');
  try {
    const out = await pair({ home: at, directory: `http://127.0.0.1:${server.address().port}`, world: 'w', gateway: 'ws://x', device: 'd', label: 'l',
      creator: `creator-${'ab'.repeat(16)}-4`, unit: 1, sleep: async () => {} });
    assert.equal(out.soul, `c_${'ab'.repeat(16)}-4`);
  } finally { server.close(); }
  assert.equal(asked[0].scope, 'creator');
  assert.equal(asked[0].soul, `creator-${'ab'.repeat(16)}-4`);
  assert.equal(asked[0].world, 'w', 'a creator\'s request names its world, whose owner the approval checks');
  assert.equal(asked[0].new, undefined);
  const seat = readSeat(at, `c_${'ab'.repeat(16)}-4`);
  assert.deepEqual(seat.grant, { actor: 'creator', scope: 'ab'.repeat(16), counter: 4n });
});

test('#3727: helper and rewind words', () => {
  assert.deepEqual(buildOf(['claim', 'house', '--area', '0,0,0.01,0.01', '--helper', '--ttl', '30']), { act: 'claim', part: 'house', area: [0, 0, 10, 10], helper: true, ttl: 30 });
  assert.throws(() => buildOf(['claim', 'house', '--area', '0,0,0.01,0.01', '--ttl', '30']), /needs --helper/);
  assert.deepEqual(buildOf(['rewind', 'hut', '--to', 'shell', '--dry']), { act: 'rewind', build: 'hut', to: 'shell', dry: true });
  assert.throws(() => buildOf(['rewind', 'hut']), /--to <step>/);
});

test('#3727: a helper builds only inside its claim, never undoes, and a build rewinds to a step', async (t) => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const claimed = await god('build', 'claim', 'yard', '--area', '40,0,50,10', '--helper', '--ttl', '5');
  releaseAtEnd(t, claimed);
  assert.equal(claimed.ok, true, JSON.stringify(claimed));
  assert.match(claimed.claim.helper, /^[0-9a-f]{32}-\d+$/);
  // souls#6581 A1, A4: the helper is one more seat of this home, no home of its own, and its line has no prefix
  const seat = `c_${claimed.claim.helper}`;
  assert.equal(claimed.helper.creator, seat);
  assert.ok(!existsSync(join(home, 'helpers')), 'no helpers/<claim>/ folder');
  assert.ok(claimed.then.includes(`--creator ${seat}`) && !/SOULS_HOME=|--home/.test(claimed.then), claimed.then);
  const helperToken = JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls[seat].local.token;
  assert.ok(!JSON.stringify(claimed).includes(helperToken.split('.')[1]), 'the helper token is not printed');
  // A2: every edit sent with the helper's seat goes under its claim, so inside builds and outside is refused by name.
  const helper = (...args) => god(...args, '--creator', seat);
  for (const until = Date.now() + 15_000; !(await helper('status')).connected && Date.now() < until;) await new Promise((r) => setTimeout(r, 100));
  const inside = await helper('place', 'room', '--in', place.id, '--at', '45,0,5');
  assert.equal(inside.ok, true, JSON.stringify(inside));
  const outside = await helper('place', 'room', '--in', place.id, '--at', '60,0,5');
  assert.deepEqual([outside.ok, outside.code], [false, 'edit.outside-claim'], JSON.stringify(outside));
  assert.equal((await helper('undo')).code, 'edit.not-the-creator', 'an undo is the lead\'s');
  // A3: with no --creator, the god's own edit, outside the claim and not under it
  const own = await god('place', 'room', '--in', place.id, '--at', '62,0,5');
  assert.equal(own.ok, true, JSON.stringify(own));
  // The lead may not undo into the helper's claim: the helper's room is in it. A release takes the helper's seat out.
  const released = await god('build', 'release', claimed.claim.id);
  assert.equal(released.ok, true, JSON.stringify(released));
  assert.deepEqual(released.helpers_removed, [seat]);
  assert.equal(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls[seat], undefined);
  assert.ok(!existsSync(join(home, 'souls', seat)), 'its daemon stopped and its folder removed');
  await god('remove', own.names['1']);
  // A build of three steps, rewound to its first: the two later steps go, newest first.
  const shell = await god('place', 'room', '--in', place.id, '--at', '70,0,0', '--build', 'barn', '--step', 'shell');
  assert.equal(shell.ok, true, JSON.stringify(shell));
  const roof = await god('place', 'lamp', '--in', shell.names['1'], '--at', '0,0,0', '--build', 'barn', '--step', 'roof');
  const door = await god('place', 'lamp', '--in', shell.names['1'], '--at', '0.5,0,0', '--build', 'barn', '--step', 'door');
  assert.equal(roof.ok && door.ok, true);
  assert.deepEqual((await god('build', 'rewind', 'barn', '--to', 'shell', '--dry')).would, ['roof', 'door']);
  const rewound = await god('build', 'rewind', 'barn', '--to', 'shell');
  assert.equal(rewound.ok, true, JSON.stringify(rewound));
  assert.equal(rewound.steps, 2);
  const d = await god('describe');
  assert.ok(d.nodes.some((n) => n.id === shell.names['1']), 'the shell stays');
  assert.ok(!d.nodes.some((n) => n.id === roof.names['1'] || n.id === door.names['1']), 'its later steps are gone');
  const porch = await god('build', 'rewind', 'barn', '--to', 'porch');
  assert.equal(porch.code, 'rewind.no-step');
  assert.match(porch.fix, /before the world's last start/); // soulsimulation#10099
  console.log(`helper ${claimed.claim.helper}: built inside its claim, refused outside, no undo; barn rewound 2 steps to shell`);
});

test('no output, log or trace holds the token', () => {
  const runtime = join(home, 'souls', ME, 'runtime');
  const files = readdirSync(runtime).filter((f) => statSync(join(runtime, f)).isFile()).map((f) => readFileSync(join(runtime, f), 'utf8'));
  for (const text of [...printed, ...files]) assert.ok(!text.includes(secret), 'the token was printed or logged');
  console.log(`token: absent from ${printed.length} outputs and ${files.length} runtime files`);
});

test('#3697: a creator defines a kind and a kit of its own, places one and is refused by name', async () => {
  await connected();
  const d = await god('describe');
  const place = d.nodes.find((n) => n.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id);
  assert.equal(room.ok, true, JSON.stringify(room));
  const roomId = room.names['1'];
  // define-kit: today's kit (metres, radians) is a record with geometry.parts (mm, mdeg), defined in the world.
  const kit = join(dir, 'birdbath.kit.json');
  writeFileSync(kit, JSON.stringify({ name: 'birdbath', version: 1, tags: ['garden'], box: [1, 1.2, 1], layer: 'solid', actions: {},
    shapes: [{ kind: 'cyl', at: [0, 0.4, 0], r: 0.18, h: 0.8, material: 'stone' },
      { kind: 'lathe', at: [0, 0.8, 0], profile: [[0, 0], [0.45, 0.05], [0.5, 0.15]], yaw: Math.PI / 2, material: 'stone' }] }));
  const defined = await god('define-kit', kit, '--ns', 'garden');
  assert.equal(defined.ok, true, JSON.stringify(defined));
  assert.equal(defined.defines.length, 1);
  const full = defined.defines[0];
  assert.match(full, /^garden:birdbath@1220[0-9a-f]{64}$/);
  assert.deepEqual(defined.not_carried, ['actions'], 'what a kit does is reported, never dropped silently');
  // The copy holds it: describe lists it, and a thing of it is placed by its plain name.
  const d2 = await god('describe');
  assert.ok(d2.kinds[full], JSON.stringify(Object.keys(d2.kinds)));
  const kindNode = d2.nodes.find((n) => n.kind === 'souls:kind');
  assert.equal(kindNode?.parent, place.id, 'the definition is a node at the root');
  const bath = await god('place', 'garden:birdbath', '--in', roomId, '--at', '1,0,1');
  assert.equal(bath.ok, true, JSON.stringify(bath));
  const bathId = bath.names['1'];
  assert.equal((await god('describe')).nodes.find((n) => n.id === bathId)?.kind, 'garden:birdbath');
  // define: a record of the content format, over the agents' frame limit, goes by the creator route; its forms pass.
  const record = join(dir, 'bell.json');
  writeFileSync(record, JSON.stringify({ format: 'souls-entry/1', kind: 'garden:bell', owner: 'thing',
    geometry: { bounds_mm: [300, 400, 300] }, text: { name: 'bell', description: 'a garden bell. '.repeat(400) } }));
  const bell = await god('define', record);
  assert.equal(bell.ok, true, JSON.stringify(bell));
  assert.match(bell.defines[0], /^garden:bell@/);
  // soulsimulation/soulsimulation#11577: the boat of `help kinds` is taken as it is written there: a loft, a hole, planks, a name
  const boat = join(dir, 'boat.kit.json');
  writeFileSync(boat, /```json\n([\s\S]*?)```/.exec(readFileSync(new URL('../../skills/creator/kinds.md', import.meta.url), 'utf8'))[1]);
  const hull = await god('define-kit', boat, '--ns', 'garden');
  assert.equal(hull.ok, true, JSON.stringify(hull));
  assert.match(hull.defines[0], /^garden:boat@/);
  // The very same record again is there already: no refusal, and nothing sent; as a batch of it alone too.
  const again = await god('define-kit', kit, '--ns', 'garden');
  assert.deepEqual([again.ok, again.sent, again.defines, again.code], [true, false, [full], undefined], JSON.stringify(again));
  assert.ok((await god('describe')).kinds[full], 'and it is the one the world has');
  const inBatch = await god('batch', JSON.stringify([{ op: 'define', name: 1, entry: readFileSync(record, 'utf8') }]));
  assert.deepEqual([inBatch.ok, inBatch.code, inBatch.sent], [true, undefined, false], JSON.stringify(inBatch));
  // beside other operations it is left out, and what is made of it is made of the one there
  const withMore = await god('batch', JSON.stringify([{ op: 'define', name: 1, entry: readFileSync(record, 'utf8') }, { op: 'place', name: 2, kind: { defined: 1 }, in: roomId, at: [1, 0, 2] }]));
  assert.deepEqual([withMore.ok, withMore.left_out], [true, [{ op: 0, kind: bell.defines[0] }]], JSON.stringify(withMore));
  assert.equal((await god('describe')).nodes.find((n) => n.id === withMore.names['2'])?.kind, 'garden:bell');
  assert.equal((await god('remove', withMore.names['2'])).ok, true);
  // Each refusal by name: the copy refuses what it can see, before anything is sent.
  const theirs = await god('define-kit', kit, '--ns', 'eden');
  assert.equal(theirs.code, 'kind.namespace');
  const inUse = await god('remove', kindNode.id);
  assert.equal(inUse.code, 'kind.in-use');
  const program = join(dir, 'row.kit.json');
  const row = (more) => writeFileSync(program, JSON.stringify({ name: 'row', shapes: [{ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 1], ...more }] }));
  row({ radial: { n: 3 } });
  const other = await god('define-kit', program, '--ns', 'garden');
  assert.deepEqual([other.code, /help repeat/.test(other.fix)], ['kit.program', true], JSON.stringify(other));
  // soulsimulation/soulsimulation#11652: `repeat` is one such program that is taken: the world holds each box by itself, and no repeat
  row({ repeat: { n: 3, step: [2, 0, 0] } });
  const three = await god('define-kit', program, '--ns', 'garden'), held = join(dir, 'row.souls.json');
  assert.equal(three.ok, true, JSON.stringify(three));
  assert.match(three.shapes, /^1 written, 3 sent/);
  assert.equal((await god('export', held)).ok, true);
  const kept = JSON.parse(readFileSync(held, 'utf8')).nodes.find((n) => n.fields?.[1] === three.defines[0]);
  assert.deepEqual(JSON.parse(Buffer.from(kept.fields[2].hex, 'hex').toString('utf8')).geometry.parts.map((p) => [p.at, p.repeat]), [[[0, 500, 0], undefined], [[2000, 500, 0], undefined], [[4000, 500, 0], undefined]]);
  // Removing the thing and its kind together is fine.
  const both = await god('batch', JSON.stringify([{ op: 'remove', node: bathId }, { op: 'remove', node: kindNode.id }]));
  assert.equal(both.ok, true, JSON.stringify(both));
  const d3 = await god('describe');
  assert.equal(d3.kinds[full], undefined, 'a removed definition is no longer a kind here');
});

test('#3697 gap 2: a Soul finds a creator\'s kind, its inspect lists the form, act runs it, and a wrong act is refused by name', async () => {
  await connected();
  const d = await god('describe');
  const room = d.nodes.find((n) => n.kind === 'souls:room');
  // The creator defines a bell with one form, ring, which sets its field rung, and places one in the Soul's room.
  const record = join(dir, 'chime.json');
  writeFileSync(record, JSON.stringify({ format: 'souls-entry/1', kind: 'garden:chime', owner: 'thing',
    state: { rung: { n: 28, type: 'bool', default: false, audience: { rule: 'everyone' } } },
    geometry: { bounds_mm: [300, 400, 300] },
    forms: { ring: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'rung', is: false }], effects: [{ change: 'set', field: 'rung', to: true, event: 'rang' }] } },
    text: { name: 'chime', description: 'a garden chime' } }));
  const defined = await god('define', record);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  const placed = await god('place', 'garden:chime', '--in', room.id, '--at', '0.5,0,0.5');
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const chime = placed.names['1'];

  // The Soul's daemon signs in; its copy holds the chime and the record that defines it.
  for (const until = Date.now() + 20_000; ;) {
    const s = await soul('status');
    if (s.connected && !s.syncing) break;
    if (Date.now() > until) throw new Error(`the Soul did not connect: ${JSON.stringify(s)}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const found = await soul('find', 'chime');
  assert.ok(found.found?.some((f) => f.id === chime), JSON.stringify(found));
  const seen = await soul('inspect', chime);
  assert.equal(seen.ok, true, JSON.stringify(seen));
  assert.equal(seen.kind, 'garden:chime');
  const ring = seen.offers.find((o) => o.name === 'ring');
  assert.ok(ring, JSON.stringify(seen.offers));
  assert.equal(ring.act, `ring:${chime}`);
  console.log(`inspect ${chime}: ${JSON.stringify(seen.offers)}; state ${JSON.stringify(seen.state)}`);
  // The Soul's own check reads the creator's kind as the world does: ring is allowed while rung is false.
  const can = await soul('can', `ring:${chime}`);
  assert.equal(can.can, 'yes', JSON.stringify(can));

  // act runs it: the receipt is done, and the field is set.
  const sent = await soul('act', ring.act);
  assert.equal(sent.ok, true, JSON.stringify(sent));
  const receipt = async (sequence) => {
    for (const until = Date.now() + 20_000; ;) {
      const r = await soul('receipt', String(sequence));
      const end = r.receipt?.answers?.find((a) => a.answer === 'receipt' || a.answer === 'refused');
      if (end || Date.now() > until) return { ...r, end };
      await new Promise((ok) => setTimeout(ok, 200));
    }
  };
  const done = await receipt(sent.sequence);
  console.log(`act ${ring.act}: ${JSON.stringify(done)}`);
  assert.equal(done.end?.answer, 'receipt', `the receipt is done: ${JSON.stringify(done)}`);
  for (const until = Date.now() + 10_000; ;) {
    await soul('look'); // brings the copy current; inspect reads it as it is
    const after = await soul('inspect', chime);
    if (after.state?.rung === true || after.state?.rung === 1) { console.log(`after the ring: state ${JSON.stringify(after.state)}`); break; }
    if (Date.now() > until) assert.fail(`rung not set: ${JSON.stringify(after)}`);
    await new Promise((r) => setTimeout(r, 200));
  }

  // Refused by name, exactly as a built-in form is: a form the kind does not have, and a form whose need fails.
  const lamp = `${'2b'.repeat(16)}-3`;
  const names = [];
  for (const act of [`toll:${chime}`, `toll:${lamp}`]) {
    const s = await soul('act', act);
    const r = await receipt(s.sequence);
    console.log(`act ${act}: ${JSON.stringify(r)}`);
    names.push(`${r.end?.answer} ${r.end?.reason}`);
  }
  assert.equal(names[0], names[1], `an unknown form is refused as a built-in kind's is: ${JSON.stringify(names)}`);
  assert.match(names[0], /^refused \S+/);
  // The Soul's own check (the rules port) reads the creator's kind too: a second ring, its need failed, is stopped
  // before it is sent, by the need's name.
  const again = await soul('act', ring.act);
  console.log(`act ${ring.act} again: ${JSON.stringify(again)}`);
  assert.equal(again.code, 'stopped-locally', JSON.stringify(again));
  assert.equal(again.dropped?.[0]?.reason, 'field_differs');
});

/** An 8 by 8 RGBA PNG of one colour (`fill`, each channel) whose tEXt chunk carries `text`. */
function png(text, fill = 0) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('tEXt', Buffer.from(text)),
    chunk('IDAT', deflateSync(Buffer.alloc(8 * 33, fill).map((v, i) => (i % 33 ? v : 0)))), chunk('IEND', Buffer.alloc(0))]);
}

test('#3697: a creator uploads a picture through the check and hold point; an allowed one is served by hash', async () => {
  await connected();
  const file = join(dir, 'mural.png');
  writeFileSync(file, png('GPSLatitude 52.52 N'));
  const up = await god('upload', file);
  assert.equal(up.ok, true, JSON.stringify(up));
  assert.equal(up.state, 'allowed');
  assert.match(up.hash, /^1220[0-9a-f]{64}$/);
  assert.ok(up.url.endsWith(`/v2/uploads/${up.hash}`), up.url);
  const served = await fetch(up.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await served.arrayBuffer());
  assert.ok(!bytes.includes('GPSLatitude'), 'the metadata is stripped');
  // A file the check refuses, by its name, with a fix; a file that is no model or picture, by the command.
  const junk = join(dir, 'junk.png');
  writeFileSync(junk, 'not a picture');
  const bad = await god('upload', junk);
  assert.equal(bad.ok, false);
  assert.match(bad.code, /^upload\./, JSON.stringify(bad));
  assert.equal((await god('upload', join(dir, 'notes.txt'))).code, 'usage');
});

test('R8c: history reaches the daemon\'s history answer; a world that advertises no history says so by name', async () => {
  await connected();
  const h = await god('history', '--at', 'square');
  assert.equal(h.ok, false, JSON.stringify(h));
  assert.equal(h.code, 'no-history', 'this test world (gateway-link) publishes no history, and its pairing recorded none');
  assert.equal((await god('history', '--at', 'a', '--thing', 'b')).code, 'usage');
});

test('R8b: describe <id> reads one thing from the copy: its frames, spot, fields and what is in it; an unknown id is refused', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((x) => x.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id, '--at', '70,0,70');
  const roomId = room.names['1'];
  const lamp = await god('place', 'lamp', '--in', roomId, '--at', '1.5,0,2.5');
  const lampId = lamp.names['1'];
  const t = await god('describe', lampId);
  assert.equal(t.ok, true, JSON.stringify(t));
  assert.equal(t.id, lampId);
  assert.deepEqual(t.in.map((f) => f.id), [roomId, place.id], 'its room, then the place');
  assert.deepEqual(t.at, [1.5, 0, 2.5]);
  assert.deepEqual((await god('describe', roomId)).holds.map((h) => h.id), [lampId], 'the room holds the lamp');
  assert.equal((await god('describe', `${place.id.split('-')[0]}-99999`)).code, 'edit.node-missing');
});

test('R8a: a row and a grid are one edit each, all or none, centred on --at; a grid may face a compass point', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((x) => x.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id, '--at', '60,0,60');
  assert.equal(room.ok, true, JSON.stringify(room));
  const roomId = room.names['1'];
  const row = await god('place', 'lamp', '--in', roomId, '--at', '3,0,3', '--row', '3', '--gap', '0.6');
  assert.equal(row.ok, true, JSON.stringify(row));
  assert.equal(Object.keys(row.names).length, 3, 'three lamps, one answer');
  const grid = await god('place', 'item', '--in', roomId, '--at', '3,0,5', '--grid', '2x2', '--gap', '0.5', '--facing', 's');
  assert.equal(grid.ok, true, JSON.stringify(grid));
  const d = await god('describe');
  const lamps = d.nodes.filter((x) => Object.values(row.names).includes(x.id)), items = d.nodes.filter((x) => Object.values(grid.names).includes(x.id));
  assert.deepEqual(lamps.map((x) => x.at).sort((a, b) => a[0] - b[0]), [[2.4, 0, 3], [3, 0, 3], [3.6, 0, 3]], 'the row, centred on --at');
  assert.equal(items.length, 4, 'four items in the copy');
  // too many for one edit: refused by the command, nothing sent
  const most = await god('place', 'lamp', '--in', roomId, '--at', '0,0,0', '--grid', '17x17', '--gap', '0.5');
  assert.equal(most.code, 'usage', JSON.stringify(most));
});

test('R8d: map reads the world at a glance from the copy: rooms placed show as what stands, with the extent around them', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((x) => x.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id, '--at', '80,0,90');
  assert.equal(room.ok, true, JSON.stringify(room));
  const map = await god('map');
  assert.equal(map.ok, true, JSON.stringify(map));
  assert.ok(map.extent && map.extent.things >= 1, JSON.stringify(map.extent));
  assert.ok(map.extent.east >= 80 && map.extent.south >= 90, 'the extent reaches the room placed at (80, 90) m');
  for (const k of ['buildings', 'named', 'roads', 'zones']) assert.ok(Array.isArray(map[k].shown), k);
  assert.equal((await god('map', 'extra')).code, 'usage');
});

test('R8e: a build session carries its name and step on every edit, shows its steps with their edits, and closes', async () => {
  await connected();
  const started = await god('build', 'start', 'pavilion', '--steps', 'shell,lamp', '--brief', 'a little pavilion');
  assert.equal(started.ok, true, JSON.stringify(started));
  const place = (await god('describe')).nodes.find((x) => x.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id, '--at', '90,0,30');
  assert.equal(room.ok, true, JSON.stringify(room));
  assert.deepEqual([room.build, room.step], ['pavilion', 'shell'], 'the edit went under the session');
  assert.equal((await god('build', 'step', 'lamp')).step, 'lamp');
  const lamp = await god('place', 'lamp', '--in', room.names['1'], '--at', '0.5,0,0.5');
  assert.deepEqual([lamp.ok, lamp.step], [true, 'lamp']);
  const shown = await god('build', 'show');
  assert.deepEqual(shown.steps.map((x) => [x.step, x.status, x.edits]), [['shell', 'done', 1], ['lamp', 'open', 1]]);
  // the world kept them as the build's steps: undo --build takes the lamp step back, then the shell
  const undone = await god('undo', '--build', 'pavilion');
  assert.equal(undone.ok, true, JSON.stringify(undone));
  assert.ok(!(await god('describe')).nodes.some((x) => x.id === lamp.names['1']), 'the lamp step undone');
  assert.ok((await god('build', 'done')).closed);
  const after = await god('place', 'lamp', '--in', room.names['1'], '--at', '0.9,0,0.9');
  assert.equal(after.build, undefined, 'closed: edits are as written again');
});

test('K3: a kind whose look is an uploaded model names an allowed upload; any other hash is refused by name and nothing is sent', async () => {
  await connected();
  const file = join(dir, 'k3-model.png');
  writeFileSync(file, png('the model stand-in'));
  const up = await god('upload', file);
  assert.equal(up.state, 'allowed', JSON.stringify(up));
  let n = 0;
  const record = (model) => {
    const f = join(dir, `k3-statue-${n++}.json`);
    writeFileSync(f, JSON.stringify({ format: 'souls-entry/1', kind: 'k3:statue', owner: 'thing', geometry: { bounds_mm: [500, 1500, 500] }, looks: { model }, text: { card: 'A statue.' } }));
    return f;
  };
  const unknown = await god('define', record(`upload:1220${'0'.repeat(64)}`));
  assert.equal(unknown.code, 'kind.model-unknown', JSON.stringify(unknown)); assert.equal(unknown.sent, false); assert.match(unknown.fix, /upload the model first/);
  const wrong = await god('define', record('upload:not-a-hash'));
  assert.equal(wrong.code, 'kind.model', JSON.stringify(wrong)); assert.equal(wrong.sent, false);
  assert.equal(unknown.local, true, 'refused here, before anything went to the world (the gateway was asked for the upload)');
  const ok = await god('define', record(`upload:${up.hash}`));
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.match(ok.defines[0], /^k3:statue@1220[0-9a-f]{64}$/);
  // a thing of it is placed; the page draws it from the kind's record, which names the model (V1, creator-kinds.ts)
  const place = (await god('describe')).nodes.find((x) => x.kind === 'souls:place');
  const room = await god('place', 'room', '--in', place.id);
  const statue = await god('place', 'k3:statue', '--in', room.names['1'], '--at', '2,0,2');
  assert.equal(statue.ok, true, JSON.stringify(statue));
  const d = await god('describe');
  assert.equal(d.nodes.find((x) => x.id === statue.names['1'])?.kind, 'k3:statue');
  assert.ok(d.kinds[ok.defines[0]], 'the definition is in the world');
});

// The gateway's routes are souls#6471's; the kit's programs answer them once it pins an engine with that change.
test('souls#6471: uploads lists the world\'s files and its quota; a used one is kept, naming its kind; an unused one is removed', { todo: 'until the kit pins an engine with soulsimulation/soulsimulation#6471' }, async () => {
  await connected();
  const used = join(dir, 'q-used.png'), spare = join(dir, 'q-spare.png');
  writeFileSync(used, png('the sign\'s look', 0x61));
  writeFileSync(spare, png('a picture no kind names', 0x62));
  const a = await god('upload', used), b = await god('upload', spare);
  assert.equal(a.state, 'allowed', JSON.stringify(a)); assert.equal(b.state, 'allowed', JSON.stringify(b));
  const record = join(dir, 'q-sign.json');
  writeFileSync(record, JSON.stringify({ format: 'souls-entry/1', kind: 'q:sign', owner: 'thing', geometry: { bounds_mm: [500, 1500, 100] }, looks: { model: `upload:${a.hash}` }, text: { card: 'A sign.' } }));
  const defined = await god('define', record);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  const list = await god('uploads');
  assert.equal(list.ok, true, JSON.stringify(list));
  for (const h of [a.hash, b.hash]) assert.deepEqual(list.uploads.filter((u) => u.hash === h).map((u) => [u.format, u.state]), [['png', 'allowed']], h);
  assert.equal(list.files, list.uploads.length);
  assert.deepEqual([list.most_files, list.most_bytes], [200, 200_000_000], 'the default quota');
  const kept = await god('uploads', 'remove', a.hash);
  assert.equal(kept.code, 'upload.in-use', JSON.stringify(kept));
  assert.match(kept.kind, /^q:sign@1220[0-9a-f]{64}$/, 'it names the kind that uses it');
  assert.ok(kept.fix, 'with a fix');
  const removed = await god('uploads', 'remove', b.hash);
  assert.equal(removed.ok, true, JSON.stringify(removed));
  assert.equal(removed.removed, b.hash);
  assert.match(removed.cached, /caches/, 'it says served copies may stay in caches');
  assert.equal(removed.files, list.files - 1, 'the quota is freed');
  assert.ok(!(await god('uploads')).uploads.some((u) => u.hash === b.hash), 'no longer listed');
  assert.equal((await fetch(b.url)).status, 404, 'no longer served');
  assert.equal((await god('uploads', 'remove', b.hash)).code, 'upload.unknown');
  assert.equal((await god('uploads', 'remove', 'abc')).code, 'usage');
  assert.equal((await god('uploads', 'extra')).code, 'usage');
});

test('soulsimulation/soulsimulation#11484: a thing is placed by the name of a kind the same list defines, and another of the name is told', async () => {
  await connected();
  const place = (await god('describe')).nodes.find((n) => n.kind === 'souls:place');
  const made = await god('place', 'room', '--in', place.id, '--at', '151,0,151');
  assert.equal(made.ok, true, JSON.stringify(made));
  const roomId = made.names['1'];
  const record = (high) => ({ format: 'souls-entry/1', kind: 'q:lantern', owner: 'thing', geometry: { bounds_mm: [300, high, 300] }, text: { card: `A lantern ${high} mm high.` } });
  const list = (high, kind, x) => JSON.stringify([{ op: 'define', name: 1, entry: record(high) }, { op: 'place', name: 2, kind, in: roomId, at: [x, 0, 2] }]);
  const checked = await god('check', 'batch', list(400, 'q:lantern', 1));
  assert.deepEqual([checked.ok, checked.revisions], [true, undefined], JSON.stringify(checked));
  const first = await god('batch', list(400, 'q:lantern', 1));
  assert.deepEqual([first.ok, first.revisions], [true, undefined], JSON.stringify(first));
  const second = await god('batch', list(500, 'lantern', 2)); // the world has a lantern now: this list's is meant, and it is said
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.ok(second.defines[0].split('@1220')[1].startsWith(second.revisions['q:lantern'].split('@')[1]) && second.defines[0] !== first.defines[0], JSON.stringify(second));
  const nodes = await god('describe'), kinds = [first, second].map((a) => nodes.nodes.find((n) => n.id === a.names['2'])?.kind);
  assert.ok(kinds.every((k) => /lantern/.test(k)), JSON.stringify(kinds));
  assert.equal((await god('describe', second.names['2'])).revision, second.revisions['q:lantern'], 'and it is the second one that stands there');
  for (const a of [first, second]) assert.equal((await god('remove', a.names['2'])).ok, true);
});

test('#4022: in a world that holds uploads for review, souls-god reports a held upload as held, and it is not served', async () => {
  await connected();
  // A second gateway that holds every upload (`--uploads-hold`), its own uploads folder; the upload asks no world. Its
  // tokens file is a copy in its own folder, since a gateway's control socket is kept beside its tokens file.
  const held = join(dir, 'held-gateway');
  mkdirSync(held, { recursive: true });
  writeFileSync(join(held, 'tokens.txt'), readFileSync(join(dir, 'tokens.txt')));
  const [, addr] = await run(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', join(held, 'no-world.sock'), '--tokens', join(held, 'tokens.txt'),
    '--build', `1220${'ab'.repeat(32)}`, '--uploads', join(dir, 'uploads-held'), '--assets-check', ASSETS_CHECK, '--uploads-hold'], /listening (\S+)\n/);
  const port = Number(addr.split(':').pop()), was = relay.target;
  for (const c of relay.posts) c.destroy();
  relay.posts.clear();
  relay.target = port;
  const file = join(dir, 'poster.png');
  writeFileSync(file, png('a poster for review'));
  let up;
  try { up = await god('upload', file); } finally { relay.target = was; for (const c of relay.posts) c.destroy(); }
  console.log(`held upload: ${JSON.stringify(up)}`);
  assert.equal(up.ok, true, JSON.stringify(up));
  assert.equal(up.state, 'held', 'reported as held');
  assert.ok(typeof up.reason === 'string' && up.reason.length > 0, 'with its reason');
  assert.match(up.hash, /^1220[0-9a-f]{64}$/);
  assert.equal(up.url, undefined, 'a held upload has no url to show');
  assert.equal((await fetch(`http://127.0.0.1:${port}/v2/uploads/${up.hash}`)).status, 404, 'a held upload is not served');
  assert.ok(statSync(join(dir, 'uploads-held', 'held', up.hash)).isFile(), 'kept apart for the owner\'s review');
});

test('#4700: quit ends the creator\'s daemon, and the next command starts another', async () => {
  const before = await god('status');
  assert.equal(before.ok, true, JSON.stringify(before));
  const quit = await god('quit');
  assert.equal(quit.ok, true, JSON.stringify(quit));
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (const until = Date.now() + 5000; alive(before.pid);) {
    assert.ok(Date.now() < until, `the daemon ${before.pid} still runs after quit`);
    await new Promise((r) => setTimeout(r, 20));
  }
  const after = await god('status');
  assert.equal(after.ok, true, JSON.stringify(after));
  assert.notEqual(after.pid, before.pid);
});
