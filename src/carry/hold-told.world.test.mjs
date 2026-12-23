// soulsimulation/soulsimulation#9552 on a real local world: two Souls seat a rack frame in an empty bay, where it stands only while
// held, and the client of one goes. The other is told that its mate is gone and, by a world and a library that know the
// word, that the part stays up and there is nothing to send. With a kit from before the engine's change (2.48) nothing
// is said of the hold: no line and no error.
// Run as hold.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG
// naming a build). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds'), SOULS = join(here, '../cli/souls.mjs');
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ...['carry', 'rack_upright', 'rack_beam', 'rack_bay'].map((n) => [`construction-${n}.json`, `construction/${n}.json`])];
const entryText = (from) => readFileSync(join(KINDS, from), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9552-')), procs = [], daemons = [];

function run(path, args, ready, env = {}) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', ...env } });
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
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/** The test world with an empty rack bay at (34, -20) m on its open ground, and the yard's first frame standing loose at
 *  (34, -14) m, as crew-far.world.test.mjs stands it. */
function seated(facts) {
  const frame = facts.things.find((t) => t.id === 'yard-frame-1'), bay = 'testworld-rack-bay@1';
  const slots = Object.entries(JSON.parse(entryText('construction/rack_bay.json')).slots)
    .map(([id, s], k) => ({ n: k + 1, id, kind: 'bay', at: s.at_mm ?? [0, 0, 0], yaw: 0, capacity: 1 }));
  facts.kinds.push({ ref: bay, hash: createHash('sha256').update(`souls/testworld/${bay}`).digest('hex'), name: 'mars:rack_bay', form: 'point' });
  facts.things.push({ id: 'site-bay', def: bay, ref: bay, parent: null, pose: [34_000, 0, -20_000, 0], scale_ppm: 1_000_000, name: 'site-bay', slots });
  delete frame.slot;
  Object.assign(frame, { parent: null, pose: [34_000, 0, -14_000, 0] });
  return facts;
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a Soul left holding a part alone, its mate gone, is told so, and that the part stays up where the kit has the word', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(seated(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '2', '--at', '34,-10', '--entries', entries]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /, { WORLDD_GONE_AFTER_MS: '1500' });
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const [ada, bo] = tokens.map((t, k) => {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(`h${k}`, id, t, `ws://${m[1]}/v2/ws`), rt = runtimeOf(home, id), heard = [];
    daemons.push(rt);
    const cli = (...args) => {
      const r = spawnSync(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
      const last = r.stdout.trim().split('\n').at(-1);
      console.log(`${k ? 'bo' : 'ada'}$ souls ${args.join(' ')}\n${last.slice(0, 900)}`);
      return JSON.parse(last);
    };
    // everything `wait` hands over about its crew, kept: a line is handed over once
    const lines = async () => {
      const got = await request(rt.socket, { op: 'wait', seconds: 1 });
      JSON.stringify(got, (_, v) => { if (typeof v?.what === 'string') { heard.push(v); console.log(`${k ? 'bo' : 'ada'} told ${JSON.stringify(v)}`); } return v; });
    };
    return Object.assign(cli, { rt, lines, heard });
  });
  ada('status'); bo('status');
  for (const s of [ada, bo]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  ada('act', 'life:join'); bo('act', 'life:join');
  const bodies = [await waitFor(() => ada('status').body), await waitFor(() => bo('status').body)];
  const frame = ada('find', 'rack upright').found.find((f) => f.name === 'rack frame 1')?.id;
  const bay = ada('find', 'site-bay').found.find((f) => f.kind === 'mars:rack_bay')?.id;
  assert.ok(frame && bay, 'the frame and the bay');
  for (const [soul, end] of [[ada, 'left'], [bo, 'right']]) { const a = soul('carry', 'grip', frame, end); assert.equal(a.ok, true, JSON.stringify(a)); }
  const crew = /carry lift ([0-9a-f]{32}-\d+)/.exec(ada('carry', 'offer', bodies[1]).next)?.[1];
  // the offer is open to him once his client has it, a moment after the one who made it is answered
  const accepted = await waitFor(() => { const a = bo('carry', 'accept'); return a.code !== 'carry-no-offer' && a; });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  await sleep(1000);
  // each step of the crew, a refusal's own next step followed as in crew-far.world.test.mjs
  const step = (...args) => {
    let got = ada(...args);
    for (let k = 0; !got.ok && k < 4; k++) {
      const mine = got.try?.act, other = /"Please (walk) ([-\d.,]+):/.exec(got.try?.command ?? '');
      assert.ok(mine || other, `a refused step gives its next: ${JSON.stringify(got)}`);
      assert.equal((mine ? ada('act', mine, '--wait') : bo('act', `${other[1]}:${other[2]}`, '--wait')).phase, 'done');
      got = ada(...args);
    }
    assert.equal(got.ok, true, JSON.stringify(got));
  };
  step('part', 'take', crew, frame);
  await sleep(1500);
  step('carry', 'to', crew, bay, 'upright_b');
  step('part', 'put', crew, bay, 'upright_b');
  await sleep(1000);
  // both hold it in its bay; the client of one goes (this world counts it gone after 1.5 s, not two minutes)
  const has = (what) => ada.heard.find((l) => l.what === what);
  await ada.lines();
  assert.equal(has('gone') ?? has('hold-kept'), undefined, 'both are there');
  await request(bo.rt.socket, { op: 'stop' });
  const knows = readFileSync(join(PKG, 'replica_bg.wasm')).includes('souls:hold-kept');
  await waitFor(async () => { await ada.lines(); return has('gone') && (!knows || has('hold-kept')); }, 40_000);
  for (let k = 0; k < 3; k++) await ada.lines();   // and nothing more after it
  const away = 'their client was away two minutes', said = (what) => ada.heard.filter((l) => l.what === what).map((l) => l.note);
  assert.deepEqual(said('gone'), [`body 2 was taken out of the carry: ${away}`]);
  assert.deepEqual(said('hold-kept'), knows ? [`the part your crew holds stays up: body 2 is gone: ${away}; you still hold it, and there is nothing to send`] : []);
  assert.equal(ada('status').connected, true, 'the client goes on');
});
