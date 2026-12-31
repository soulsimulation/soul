// soulsimulation/soulsimulation#8122 on a real local world: two Souls carry a part as one crew into a thing that stands
// in its way. The world stops the carry and sets the load down (`souls:carry-blocked`), and its words name the next step.
// The command's own `next` is read from those words as the world sent them (ids, no names): the take it names is the
// crew's and the part's own.
// Run as hold.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG
// naming a build). Fake minds; its own folder under the OS temp dir.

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
import { ready } from '../../test/there.mjs';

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

const dir = mkdtempSync(join(tmpdir(), 'souls-8122-')), procs = [], daemons = [];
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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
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

test('a carry the world stops at a thing in its way gives as its next step exactly the take the world names, and none where it names none', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(standing(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '2', '--at', '34,-10', '--entries', entries, '--creator', creator]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://${m[1]}/v2/ws`;
  const [ada, bo] = tokens.map((t, k) => {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(`h${k}`, id, t, url);
    daemons.push(runtimeOf(home, id));
    return Object.assign((...args) => cli(SOULS, home, args), { id });
  });
  ada('status'); bo('status');
  for (const rt of daemons) await ready(rt);
  ada('act', 'life:join'); bo('act', 'life:join');
  const bodies = [await waitFor(() => ada('status').body), await waitFor(() => bo('status').body)];
  // the bent's two ends held by the two, one crew
  const part = (JSON.stringify(ada('find', 'timber bent')).match(/[0-9a-f]{32}-\d+/) ?? [])[0];
  for (const [soul, end] of [[ada, 'left'], [bo, 'right']]) { const a = soul('carry', 'grip', part, end); assert.equal(a.ok, true, JSON.stringify(a)); }
  const crew = /carry lift ([0-9a-f]{32}-\d+)/.exec(ada('carry', 'offer', bodies[1]).next)?.[1];
  // the offer is open to him once his client has it, a moment after the one who made it is answered
  const accepted = await waitFor(() => { const a = bo('carry', 'accept'); return a.code !== 'carry-no-offer' && a; });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  await sleep(1000);
  // lifted, each carrier first at its grip where the world says one is not (the refusal's own step, as crew-far follows it)
  let lifted = ada('carry', 'lift', crew, part);
  for (let steps = 0; lifted.phase === 'refused' && steps < 4; steps++) {
    const mine = lifted.try?.act, told = /"Please (walk) ([-\d.,]+):/.exec(lifted.try?.command ?? '');
    assert.ok(mine || told, `a refused lift gives its next step: ${JSON.stringify(lifted)}`);
    assert.equal((mine ? ada('act', mine, '--wait') : bo('act', `${told[1]}:${told[2]}`, '--wait')).phase, 'done');
    lifted = ada('carry', 'lift', crew, part);
  }
  assert.equal(lifted.ok, true, JSON.stringify(lifted));
  await sleep(1000);

  // soulsimulation/soulsimulation#11786: a walk by a clear point first ends at its goal, not at that point. Two metres
  // east and back again: the one in front stands where she stood, and the answer is the second walk's.
  const stands = async () => (await request(daemons[0].socket, { op: 'join', step: 'at' })).at_m, before = await stands();
  const round = ada('carry', 'to', crew, '38,-14', '--via', '40,-14'), after = await stands();
  assert.equal(round.phase, 'done', JSON.stringify(round));
  assert.deepEqual(round.cleared?.via, [40, -14], `the answer says where the crew stepped first: ${JSON.stringify(round)}`);
  const off = Math.hypot(after[0] - before[0], after[1] - before[1]);
  assert.ok(off < 0.5, `the crew walked on after its side step: ${off.toFixed(2)} m from where it was sent`);

  // west along the line the rack frame stands on, 4 m off: the bent meets it
  const went = ada('carry', 'to', crew, '30,-14');
  assert.equal(went.ok, false, JSON.stringify(went));
  assert.equal(went.code, 'souls:carry-blocked', JSON.stringify(went));
  // The client says exactly the step the world's answer carries, and none when the world names none. A world whose
  // kinds join no parts (this test world) refuses every `part take` (`seating-off`): a world that says so names no take
  // after a blocked carry (soulsimulation/soulsimulation#9505), an earlier one named it all the same.
  const named = String(went.detail).split('next: part take ')[1]?.split(', then ')[0].match(/[0-9a-f]{32}-\d+/g) ?? null;
  const take = /`part take ([0-9a-f]{32}-\d+) ([0-9a-f]{32}-\d+)`/.exec(went.next ?? '');
  if (named) {
    assert.deepEqual(named, [crew, part], `the world's step is for this crew and this part: ${went.detail}`);
    assert.ok(take, `the command's next is the take, by ids: ${JSON.stringify(went)}`);
    assert.deepEqual(take.slice(1), named, 'the crew and the part as the world named them');
  } else {
    // the world's words did arrive (an answer that lost them is not a world that names no step)
    assert.match(String(went.detail), /set down at/, `the world's words are there: ${JSON.stringify(went)}`);
    assert.doesNotMatch(String(went.detail), /next:/, `the world names no step: ${went.detail}`);
    assert.equal(went.next, undefined, `the world names no step, so the command names none: ${JSON.stringify(went)}`);
  }
  console.log(`the world ${named ? 'names the take' : 'names no step'}; the command's next: ${went.next ?? 'none'}`);
});
