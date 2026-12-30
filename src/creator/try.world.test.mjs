// `god try` on a real local world (soulsimulation/soulsimulation#11555): a gate opened by two bells rung in order, tried by a
// creator with no Soul of its own: the wrong turn is refused with its reason, the right ones done, the gate falls shut by
// itself, and the world's own gate and history stay as they were; then a Soul does the same acts for real and it goes as
// the copy said. And a definition with an act nobody can do says so at once. It needs a world and a kit that can try acts
// (`wireTry`): WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build. Fake minds; its own folder under
// the OS temp dir.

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
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { current, ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11555-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['repair-repairable_bench.json', 'repair/repairable_bench.json']];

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
const cli = (path, home, args) => current(args, () => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
});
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

let soulHome, godHome, soulToken, gatewayUrl, otherHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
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
  const otherToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[1], otherId = `s_${otherToken.split('.')[0].slice('soul-'.length)}`;
  otherHome = homeFor('other', otherId, otherToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`), runtimeOf(otherHome, otherId));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  cli(SOULS, otherHome, ['status']);
  await ready(daemons[0]);
  await ready(daemons[1]);
  await ready(daemons[2]);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const done = (a) => assert.equal(a.phase ?? a.final ?? a.result, 'done', JSON.stringify(a));

const GATE = {
  format: 'souls-entry/1', kind: 'yard:gate', owner: 'thing', motion: { how: 'fixed' },
  state: Object.fromEntries([['step', 28, 'int', 0], ['ringing', 29, 'bool', false], ['open', 30, 'bool', false]].map(([k, n, type, d]) => [k, { n, type, ...(type === 'int' ? { unit: 'count' } : {}), default: d, audience: { rule: 'everyone' } }])),
  points: { front: { role: 'stand', at_mm: [0, 0, 700], yaw_mdeg: 180000 } }, geometry: { bounds_mm: [600, 900, 600] }, text: { name: 'gate' },
  forms: Object.fromEntries(Object.entries({
    ring_low: { who: 'anyone', needs: [], effects: [{ change: 'set', field: 'step', to: 1, event: 'low_rang' }, { change: 'set', field: 'ringing', to: true, event: 'low_rings' }, { change: 'timer', form: 'fade', after_us: 2_000_000, event: 'will_fade' }] },
    ring_high: { who: 'anyone', needs: [{ need: 'state', field: 'step', at_least: 1, at_most: 1 }], effects: [{ change: 'set', field: 'step', to: 2, event: 'high_rang' }] },
    open: { who: 'anyone', needs: [{ need: 'state', field: 'step', at_least: 2 }], effects: [{ change: 'set', field: 'open', to: true, event: 'opened' }, { change: 'timer', form: 'shut', after_us: 5_000_000, event: 'will_shut' }] },
    fade: { who: 'world', needs: [{ need: 'state', field: 'ringing', is: true }], effects: [{ change: 'set', field: 'ringing', to: false, event: 'faded' }] },
    shut: { who: 'world', needs: [{ need: 'state', field: 'open', is: true }], effects: [{ change: 'set', field: 'open', to: false, event: 'shut' }] },
  }).map(([k, f]) => [k, { who: f.who, starts: f.who === 'world' ? 'timer' : 'act', steps: f.who === 'world' ? [] : [{ step: 'walk_to', point: 'front' }], needs: f.needs, effects: f.effects }])),
};
const file = (name, body) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(body)); return f; };

test('acts are tried without a Soul, the world stays as it is, and a Soul then finds it as the copy said', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const defined = cli(GOD, godHome, ['define', file('gate.json', GATE)]);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  assert.equal(defined.never, undefined, 'every act of it can be done');
  const id = placed(cli(GOD, godHome, ['place', 'yard:gate', '--in', ground.id, '--at', '9,0,7']));
  const state = () => JSON.stringify(cli(GOD, godHome, ['describe', id]).state ?? cli(GOD, godHome, ['describe', id]).fields), before = state();
  const began = Date.now(), a = cli(GOD, godHome, ['try', `ring_high:${id}`, '--then', `ring_low:${id}`, '--then', `ring_high:${id}`, '--then', `open:${id}`]);
  console.log(`tried in ${Date.now() - began} ms: ${JSON.stringify(a, null, 1)}`);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(a.tried.map((t) => t.done), [false, true, true, true]);
  assert.ok(a.tried[0].code && a.tried[0].why, 'the wrong turn says why');
  assert.ok(a.tried[3].happened.some((l) => /open: no -> yes/.test(l)));
  assert.ok(a.then_by_itself.some((l) => /open: yes -> no/.test(l)), 'it falls shut by itself');
  assert.match(a.looked_on, /ten minutes after the last act/);
  assert.equal(state(), before, 'the gate of the world is as it was');
  assert.equal(cli(GOD, godHome, ['undo', '--list']).edits[0].things?.length ?? 1, 1, 'and no edit was made');

  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const wrong = cli(SOULS, soulHome, ['act', `ring_high:${id}`, '--wait']);
  assert.notEqual(wrong.phase ?? wrong.final ?? wrong.result, 'done', JSON.stringify(wrong));
  for (const act of ['ring_low', 'ring_high', 'open']) done(cli(SOULS, soulHome, ['act', `${act}:${id}`, '--wait']));
  assert.notEqual(state(), before);
});

test('an act no Soul can ever do is named as the kind is defined', () => {
  const forms = { ...GATE.forms, open: { ...GATE.forms.open, needs: [{ need: 'state', field: 'step', at_least: 3 }, { need: 'state', field: 'step', at_most: 1 }] } };
  const checked = cli(GOD, godHome, ['check', 'define', file('stuck.json', { ...GATE, kind: 'yard:stuck_gate', forms })]);
  assert.deepEqual([checked.ok, checked.never?.map((n) => n.act)], [true, ['open']], 'a check says it before anything is made');
  const a = cli(GOD, godHome, ['define', file('stuck.json', { ...GATE, kind: 'yard:stuck_gate', forms })]);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(a.never?.map((n) => n.act), ['open']);
  assert.match(a.warning, /no Soul can ever do open/);
});

test('who puts down a bench to be repaired reads the command that cracks it, and the command works', () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const a = cli(GOD, godHome, ['place', 'eden:repairable_bench', '--in', ground.id, '--at', '12,0,7']), id = placed(a);
  assert.deepEqual(a.waits, [`nobody can repair the repairable bench until its condition is cracked: \`god set ${id} condition cracked\``]);
  assert.equal(cli(GOD, godHome, ['set', id, 'condition', 'cracked']).ok, true);
});
