// soulsimulation/soulsimulation#9114 on a real local world: a Soul holding a part that stands on the ground walks
// straight to where the part's entry stands its holders (`crew.hold_mm`), where the world's own build takes it
// (sim's grips::stance_said, #9091), in one walk: a rack frame and a timber bent, each with places off its plane.
// Before, it walked BESIDE the part (1.2 m) on its plane. Run as places.world.test.mjs is run (the kit's world
// programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under
// the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
// Each part's entry with places for its holders off its plane, as a world's entry may say them.
const HOLD = { 'construction/rack_upright.json': [[-1300, 0, 300], [1300, 0, 300]], 'carpentry/timber_bent.json': [[-1400, 0, -400], [1400, 0, -400]] };
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['construction-carry.json', 'construction/carry.json'], ['construction-rack_upright.json', 'construction/rack_upright.json'], ['carpentry-timber_bent.json', 'carpentry/timber_bent.json']];
const entryText = (from) => { const e = JSON.parse(readFileSync(join(KINDS, from), 'utf8')); if (HOLD[from]) e.crew = { hold_mm: HOLD[from] }; return JSON.stringify(e); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9114-')), procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out: ${f}`);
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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/**
 * The test world with two parts standing on its open ground, seated in nothing, neither turned (its own x and z are the
 * world's): the yard's first rack frame, off its stand, at (34, -14) m, and a timber bent at (38, -14) m, as worldd's
 * own served tests stand them (`edit_served`, `member_frame` and `shade`). A creator's `place` lays a loose part flat.
 */
function standing(facts) {
  const frame = facts.things.find((t) => t.id === 'yard-frame-1'), bent = 'testworld-timber-bent@1';
  delete frame.slot;
  Object.assign(frame, { parent: null, pose: [34_000, 0, -14_000, 0] });
  facts.kinds.push({ ref: bent, hash: createHash('sha256').update(`souls/testworld/${bent}`).digest('hex'), name: 'mars:timber_bent', form: 'point' });
  const post = (x) => [x, 0, 50, 50, 0, 0, 1800, 5, 0];
  facts.things.push({ id: 'timber-bent-1', def: bent, ref: bent, parent: null, pose: [38_000, 0, -14_000, 0], scale_ppm: 1_000_000, name: 'timber-bent-1', solids: [post(-850), post(850)] });
  return facts;
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a holder of a part standing on the ground walks straight to where its entry stands it, as the world takes it', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(standing(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '1', '--at', '30,-10', '--entries', entries, '--creator', creator]);
  const token = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://${m[1]}/v2/ws`, id = `s_${token.split('.')[0].slice('soul-'.length)}`;
  const soulHome = homeFor('a', id, token, url), godHome = homeFor('god', `c_${creator}`, godToken, url);
  daemons.push(runtimeOf(soulHome, id), runtimeOf(godHome, `c_${creator}`));
  const soul = (...args) => cli(SOULS, soulHome, args), god = (...args) => cli(GOD, godHome, args);
  soul('status');
  god('status');
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  soul('act', 'life:join');
  const body = await waitFor(() => soul('status').body);
  const nodes = () => god('describe').nodes, nodeAt = (n) => nodes().find((x) => x.id === n)?.at;
  // The frame's left holder 1.3 m along its x and 0.3 m on its + z; the bent's right 1.4 m along and 0.4 m on its - z.
  for (const [kind, x, end, [along, out]] of [['mars:rack_upright', 34, 'left', [-1.3, 0.3]], ['mars:timber_bent', 38, 'right', [1.4, -0.4]]]) {
    const { id: part, at } = nodes().find((n) => n.kind === kind && Math.abs(n.at?.[0] - x) < 0.01 && Math.abs(n.at?.[2] + 14) < 0.01);
    await waitFor(() => soul('object', part).ok === true);
    const wanted = [at[0] + along, at[2] + out];
    const went = soul('carry', 'grip', part, end);
    assert.equal(went.ok, true, JSON.stringify(went));
    console.log(`${kind} ${end}: ${JSON.stringify(went)}`);
    assert.ok(!went.moved && !went.retried && (went.sent?.length ?? 1) === 1, `one walk, no correction: ${JSON.stringify(went)}`);
    assert.ok(Math.hypot(went.to[0] - wanted[0], went.to[1] - wanted[1]) < 0.01, `sent to the entry's place: ${went.to} vs ${wanted}`);
    const stood = await waitFor(() => { const b = nodeAt(body); return b && Math.hypot(b[0] - wanted[0], b[2] - wanted[1]) < 0.05 ? b : null; });
    console.log(`${kind} ${end}: stands at ${stood[0]},${stood[2]}; the entry's place ${wanted}`);
  }
});
