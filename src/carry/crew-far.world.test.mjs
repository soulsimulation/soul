// PROBE (soulsimulation/soulsimulation#9169): what a member far from its crew is told when its act there is refused.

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

test('probe: a member far from its crew', { timeout: 300_000 }, async () => {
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
  const say = (label, r) => console.log(`PROBE ${label}: ${JSON.stringify({ ok: r.ok, phase: r.phase, code: r.code, detail: r.detail ?? r.receipt?.answers?.at(-1)?.detail, stand: r.stand ?? r.receipt?.stand, try: r.try ?? r.receipt?.try, next: r.next, moved: r.moved })}`);
  for (const [kind, ends] of [['timber bent', ['left', 'right']], ['rack', ['left', 'right']]]) {
    const found = ada('find', kind);
    const part = (JSON.stringify(found).match(/[0-9a-f]{32}-\d+/) ?? [])[0];
    console.log(`PROBE part ${kind}: ${part}`);
    if (!part) continue;
    say('ada grip', ada('carry', 'grip', part, ends[0])); say('bo grip', bo('carry', 'grip', part, ends[1]));
    const offer = ada('carry', 'offer', bodies[1]); say('offer', offer); say('accept', bo('carry', 'accept'));
    await sleep(3000);
    const crew = (JSON.stringify(offer).match(/carry lift ([0-9a-f]{32}-\d+)/) ?? [])[1];
    console.log(`PROBE crew ${crew}`);
    if (!crew) continue;
    say('ada walks', ada('act', 'walk:30,4', '--wait')); await sleep(2000);
    for (const args of [['act', `lift:${crew}`], ['act', `carry:lift:${crew}`], ['act', 'carry:lift', crew, part], ['act', `carry:lift:${crew}`, '--wait'], ['carry', 'lift', crew, part], ['part', 'take', crew, part], ['act', `carry:set_down:${crew}`], ['act', `carry:to:${crew}`]]) {
      const r = ada(...args); say(`ada far: ${args.join(' ')}`, r);
      await sleep(1500);
    }
    { const seen = new Set(); for (const r of (ada('pending', '--list').receipts ?? [])) seen.add(JSON.stringify(r).slice(0, 600)); console.log(`PROBE receipts ${[...seen].slice(-3).join(' | ')}`); }
    say('ada pending', ada('pending', '--list'));
    console.log(`PROBE events ${JSON.stringify(ada('events')).slice(-3000)}`);
    say('ada walks', ada('act', 'walk:30,4', '--wait')); await sleep(2000);
    for (const args of [['act', `lift:${crew}`], ['act', `carry:lift:${crew}`], ['act', 'carry:lift', crew, part], ['carry', 'lift', crew, part], ['part', 'take', crew, part]]) { say(`bo near, ada far: ${args.join(' ')}`, bo(...args)); await sleep(1500); }
    ada('leave', crew); bo('leave', crew); await sleep(2000);
  }
});
