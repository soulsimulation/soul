// soulsimulation/soulsimulation#9552 on a real local world: a rack frame stands in its bay, held by one Soul; another, too far off to
// reach it, joins that crew. The world says to the one that it holds nothing yet, and once its client is gone, to the
// holder that its mate is gone; the client passes on what the kit's library hands it. A world and a library from before
// the engine's change (kit 2.48) keep the first word from the client: then it says nothing of it.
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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/** The test world with a rack bay at (34, -14) m on its open ground, the yard's first two frames standing in it, braced
 *  by its first two beams at the low level: each frame stands by itself, so a crew may hold one. */
function seated(facts) {
  const bay = 'testworld-rack-bay@1', yard = (kind) => facts.things.filter((t) => new RegExp(`^yard-${kind}-\\d+$`).test(t.id));
  const slots = Object.entries(JSON.parse(entryText('construction/rack_bay.json')).slots)
    .map(([id, s], k) => ({ n: k + 1, id, kind: 'bay', at: s.at_mm ?? [0, 0, 0], yaw: 0, capacity: 1 }));
  const [frames, beams] = [yard('frame'), yard('beam')], parts = [[frames[0], 'upright_a'], [frames[1], 'upright_b'], [beams[0], 'beam_low_l'], [beams[1], 'beam_low_r']];
  facts.kinds.push({ ref: bay, hash: createHash('sha256').update(`souls/testworld/${bay}`).digest('hex'), name: 'mars:rack_bay', form: 'point' });
  facts.things.push({ id: 'site-bay', def: bay, ref: bay, parent: null, pose: [34_000, 0, -14_000, 0], scale_ppm: 1_000_000, name: 'site-bay', slots });
  for (const [part, id] of parts) {
    const slot = slots.find((s) => s.id === id);
    Object.assign(part, { parent: 'site-bay', slot: { n: slot.n, id }, pose: [...slot.at, 0] });
  }
  const seatedNow = new Set(parts.map(([part]) => part));
  facts.things = [...facts.things.filter((t) => !seatedNow.has(t)), ...seatedNow];
  return facts;
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('one that joins a crew from too far off is told it holds nothing yet, and its mate that it is gone', { timeout: 300_000 }, async () => {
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
      return heard;
    };
    return Object.assign(cli, { rt, lines });
  });
  ada('status'); bo('status');
  for (const s of [ada, bo]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  ada('act', 'life:join'); bo('act', 'life:join');
  const bodies = [await waitFor(() => ada('status').body), await waitFor(() => bo('status').body)];
  const found = ada('find', 'rack upright').found.filter((f) => f.kind === 'mars:rack_upright');
  console.log(JSON.stringify(found));
  const frame = found.find((f) => f.name === 'rack frame 1' && /bay/.test(f.in))?.id;
  assert.ok(frame, 'the frame in the bay');
  assert.equal(ada('act', 'walk:35.06,-15.448', '--wait').phase, 'done');
  const crew = ada('carry', 'offer', bodies[1], '--on', frame);
  assert.equal(crew.ok, true, JSON.stringify(crew));
  assert.equal(bo('carry', 'accept').ok, true);
  const told = (s, what, ms) => waitFor(async () => (await s.lines()).find((l) => l.what === what), ms).catch(() => null);
  const knows = readFileSync(join(PKG, 'replica_bg.wasm')).includes('souls:hold-out-of-reach');
  const apart = await told(bo, 'hold-out-of-reach', knows ? 20_000 : 5_000);
  await ada.lines();
  await request(bo.rt.socket, { op: 'stop' });
  const gone = await told(ada, 'gone', 40_000);
  for (let k = 0; k < 4; k++) await ada.lines();
  const kept = (await ada.lines()).find((l) => l.what === 'hold-kept') ?? null;
  console.log(`RESULT knows=${knows} apart=${JSON.stringify(apart)} gone=${JSON.stringify(gone)} kept=${JSON.stringify(kept)}`);
  assert.equal(Boolean(apart), knows);
  assert.ok(gone, 'its mate is told');
});
