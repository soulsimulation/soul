// soulsimulation/soulsimulation#9169 on a real local world: two Souls hold a part as one crew, and one of them walks far off. A lift is
// refused naming that one's place; the refusal gives the step that mends it, in both cases: to the one who is far off, its
// own walk there; to the other, the words that tell that one to walk. The walk made, the same lift goes.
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

const dir = mkdtempSync(join(tmpdir(), 'souls-9169-')), procs = [], daemons = [];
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

test('a lift refused for one far off gives the next step: its own walk, or what to tell the other; both followed, the part is lifted', { timeout: 300_000 }, async () => {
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
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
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
  const lift = (soul) => soul('carry', 'lift', crew, part), far = () => assert.equal(ada('act', 'walk:30,4', '--wait').phase, 'done');

  // the one who asks stands far off: the walk to its own place
  far();
  const own = lift(ada);
  assert.equal(own.phase, 'refused', JSON.stringify(own));
  const at = /next: stand at \((-?\d+), (-?\d+)\) mm/.exec(own.detail);
  const go = /^walk:(-?[\d.]+),(-?[\d.]+)$/.exec(own.try?.act);
  assert.ok(go && Math.abs(go[1] * 1000 - at[1]) <= 1 && Math.abs(go[2] * 1000 - at[2]) <= 1, `the walk to its place: ${JSON.stringify(own)}`);

  // the other one asks: only the one far off can mend it, and is told what to do
  const other = lift(bo);
  assert.equal(other.phase, 'refused', JSON.stringify(other));
  assert.match(other.try?.command ?? '', /^say --to .+ "Please walk -?[\d.]+,-?[\d.]+: your place is there"$/, JSON.stringify(other));
  const there = /walk (-?[\d.]+),(-?[\d.]+):/.exec(other.try.command);
  assert.ok([1, 2].every((k) => Math.abs(there[k] - go[k]) < 0.002), `the same place, whole mm in the words: ${other.try.command}`);

  const [, to, words] = /^say --to (?:"([^"]+)"|\S+) "([^"]+)"$/.exec(other.try.command);
  const told = bo('say', '--to', to ?? other.try.command.split(' ')[2], words);
  assert.equal(told.ok, true, `the words as given are said: ${JSON.stringify(told)}`);

  // each step followed by the one it is for: this Soul's own walk, or the walk the other was told to make
  let answer = own, steps = 0;
  for (; answer.phase === 'refused' && steps < 4; steps++) {
    const mine = answer.try?.act, told = /"Please (walk) ([-\d.,]+):/.exec(answer.try?.command ?? '');
    assert.ok(mine || told, `a refusal gives its next step: ${JSON.stringify(answer)}`);
    assert.equal((mine ? ada('act', mine, '--wait') : bo('act', `${told[1]}:${told[2]}`, '--wait')).phase, 'done');
    answer = lift(ada);
  }
  assert.equal(answer.ok, true, JSON.stringify(answer));
  console.log(`lifted after ${steps} steps`);
});
