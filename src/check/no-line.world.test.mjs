// Trains, buses and stops on real local worlds (soulsimulation/soulsimulation#11250): where no way lies under them, where a creator
// placed one alone, and where a train runs. The kit's test world with them on its open ground, seeded with one Soul, served by
// `worldd serve` behind the real gateway; the Soul finds, looks and acts by its own commands. Nobody thinks.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { BRIEF_MOST } from '../brief/brief.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What stands on the ground, by kind: half its width and length and its height, mm (the engine's own test's, `line_hauled.rs`). */
const SOLID = { locomotive: [1120, 4025, 3200], rail_wagon: [830, 2020, 1450], tram_stop: [300, 1400, 2500], open_bus: [1000, 3000, 2000], post: [300, 300, 1000] };

/** A world with `things` (`[name, kind, [x, z] mm, yaw mdeg]`, a way `[name, kind, points m]`) and a Soul at `at`, m; `use` is given its hands. */
async function inWorld(things, at, use) {
  const dir = mkdtempSync(join(tmpdir(), 'souls-no-line-')), procs = [];
  let daemon;
  const run = (path, args, ready) => {
    const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
    procs.push(p);
    return new Promise((ok, fail) => {
      let out = '';
      const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
      p.stdout.on('data', take); p.stderr.on('data', take);
      p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
    });
  };
  try {
    assert.equal((await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir])).code, 0);
    const path = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(path, 'utf8'));
    for (const [name, kind, where, yaw = 0] of things) {
      const ref = `core-${kind.replaceAll('_', '-')}@1`, way = Array.isArray(where[0]), pose = way ? [0, 0, 0, 0] : [where[0], 0, where[1], yaw];
      if (!facts.kinds.some((k) => k.ref === ref)) facts.kinds.push({ ref, hash: createHash('sha256').update(`souls/testworld/${ref}`).digest('hex'), name: `core:${kind}`, form: way ? 'path' : 'point' });
      const [w, l, h] = SOLID[kind] ?? [];
      facts.things.push({ id: name.replaceAll(' ', '-'), def: ref, ref, parent: null, pose, world: pose, scale_ppm: 1_000_000, name,
        ...(way ? { shape: { path: where.map((p) => p.map((v) => v * 1000)), width: 2800 } } : { solids: [[0, 0, w, l, 0, 0, h, 0, 0]] }) });
    }
    writeFileSync(path, JSON.stringify(facts));
    const folder = join(dir, 'world'), entries = join(dir, 'entries');
    cpSync(join(root, 'kit/share/content/kinds'), entries, { recursive: true });
    const seeded = await run(bin('worldd'), ['seed', '--facts', path, '--dir', folder, '--souls', '1', '--at', at.join(','), '--entries', entries]);
    assert.equal(seeded.code, 0, seeded.out);
    await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
    const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)/);
    const [token] = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n'), id = `s_${token.split('.')[0].slice('soul-'.length)}`;
    const home = join(dir, 'ada', '.souls');
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name: 'Ada', world: 'local' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    const soul = (...args) => {
      const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'inherit'] });
      let out = ''; p.stdout.on('data', (d) => { out += d; });
      return new Promise((ok) => p.on('exit', () => { const last = out.trim().split('\n').at(-1); console.log(`$ ${args.join(' ')}\n  ${last.slice(0, 900)}`); ok(JSON.parse(last)); }));
    };
    daemon = runtimeOf(home, id);
    await soul('status');
    for (let n = 0; ; n++) { const s = await request(daemon.socket, { op: 'status' }).catch(() => null); if (s?.connected && !s.syncing) break; assert.ok(n < 300, 'the Soul signs in'); await sleep(100); }
    // the world's entries come beside the copy, a moment later: what goes where is read from them
    for (let n = 0; !existsSync(join(home, 'kinds', 'local', '.entries.json')); n++) { assert.ok(n < 300, 'the entries come'); await sleep(100); }
    for (let n = 0; !(await request(daemon.socket, { op: 'look' })).at_m; n++) { assert.ok(n < 100, 'it stands in the world'); await sleep(100); }
    const look = async () => { const l = await request(daemon.socket, { op: 'look', fresh: true }); console.log(`look: ${JSON.stringify({ no_line: l.no_line, ride: l.ride, seat: l.seat })}`); return l; };
    const found = async (name) => { const f = (await soul('find', name, '--limit', '1')).found[0]; assert.equal(f?.name, name); return f; };
    await use({ soul, look, found });
  } finally {
    if (daemon) await request(daemon.socket, { op: 'stop' }).catch(() => {});
    await stopThenRemove(procs, dir);
  }
}
const ENDS = [['end 0', 'post', [15_000, 20_000]], ['end 1', 'post', [160_000, 200_000]]]; // ground with no terrain ends where its things do

test('a train and a bus with no way under them: every reader has the world\'s reason, no drive goes out, and a seat is still to be had', { timeout: 300_000 }, () => inWorld([...ENDS,
  ['green engine', 'locomotive', [40_000, 52_000], 90_000], ['first wagon', 'rail_wagon', [33_655, 52_000], 90_000], ['last wagon', 'rail_wagon', [29_315, 52_000], 90_000],
  ['pond halt', 'tram_stop', [40_000, 47_000], 90_000], ['red bus', 'open_bus', [44_000, 36_000], 90_000]], [30, 44], async ({ soul, look, found }) => {
  const engine = await found('green engine'), wagon = await found('first wagon'), halt = await found('pond halt'), bus = await found('red bus'), [E, W, B] = [engine, wagon, bus].map((f) => f.id);
  const why = `no way it goes along (eden:railway) lies under "green engine" (${E})`;
  assert.equal(engine.line, `runs no line now: ${why}`);
  assert.equal(wagon.line, `runs no line now: "green engine" (${E}), the nearest that could pull it, runs none: ${why}`);
  assert.match(halt.line, /^nothing stops here now: /);
  assert.match(bus.line, /^runs no line now: no way it goes along /);
  assert.equal((await soul('inspect', W)).line, wagon.line);
  const all = await look(), near = all.no_line, bytes = Buffer.byteLength(JSON.stringify(all));
  console.log(`a look of ${bytes} bytes, ${near.length} of 2 lines, ${all.here?.length} things here`);
  // one line for the train, the nearest, and one for the bus, where a look has room for both (200 bytes of it are kept for its end)
  assert.ok(near.length === 2 || (near.length === 1 && bytes + Buffer.byteLength(bus.line) > BRIEF_MOST - 200), `${near.length} lines in ${bytes} bytes`);
  assert.ok(near.some((l) => l.startsWith(`"green engine" (${E}) runs no line now: ${why}; so `) && l.includes(`"first wagon" (${W})`) && l.endsWith(`, and nothing stops at "pond halt" (${halt.id})`)), near.join('\n'));
  for (const [id, words] of [[E, `drive:${E}`], [E, 'drive the green engine'], [B, `drive:${B}`]]) {
    const no = await soul('act', words);
    assert.deepEqual([no.ok, no.code, no.sequence, no.try?.act], [false, 'drive-no-line', undefined, `board:${id}`], JSON.stringify(no));
  }
  for (const [id, name] of [[W, 'first wagon'], [B, 'red bus'], [E, 'green engine']]) {
    await soul('act', `board:${id}`, '--wait');
    const l = await look();
    assert.equal(l.seat?.id, id, `it sits in the ${name}`);
    assert.match(l.ride, new RegExp(`^aboard "${name}", which runs no line now: .*no way it goes along .*; rise to get off, or stay$`));
    await soul('act', 'rise', '--wait');
    assert.equal((await look()).seat, undefined);
  }
}));

test('a wagon and a stop a creator placed alone', { timeout: 200_000 }, () => inWorld([...ENDS, ['lone wagon', 'rail_wagon', [33_000, 52_000], 90_000], ['lone halt', 'tram_stop', [40_000, 47_000], 90_000]], [30, 44], async ({ soul, look, found }) => {
  const wagon = await found('lone wagon');
  assert.equal((await look()).no_line, undefined, 'left to find and inspect');
  assert.deepEqual([wagon.line, (await found('lone halt')).line], ['runs no line now: nothing known here pulls it', 'nothing stops here now: nothing known here calls at it']);
  await soul('act', `board:${wagon.id}`, '--wait');
  assert.equal((await look()).ride, 'aboard "lone wagon", which runs no line now: nothing known here pulls it; rise to get off, or stay');
}));

test('a train that runs says nothing of it, and its drive goes out', { timeout: 200_000 }, () => inWorld([...ENDS, ['rails', 'railway', [[0, 190], [100, 190], [140, 150], [140, 60]]],
  ['green engine', 'locomotive', [39_000, 190_000], 90_000], ['first wagon', 'rail_wagon', [32_655, 190_000], 90_000], ['last wagon', 'rail_wagon', [28_315, 190_000], 90_000],
  ['near halt', 'tram_stop', [32_000, 186_800], 90_000], ['far halt', 'tram_stop', [143_200, 90_000], 0]], [32, 182], async ({ soul, look, found }) => {
  for (const name of ['green engine', 'first wagon', 'last wagon', 'near halt', 'far halt']) assert.equal((await found(name)).line, undefined, name);
  assert.equal((await look()).no_line, undefined);
  const sent = await soul('act', `drive:${(await found('green engine')).id}`);
  assert.notEqual(sent.code, 'drive-no-line', JSON.stringify(sent));
}));
