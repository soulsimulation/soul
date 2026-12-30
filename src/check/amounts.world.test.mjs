// An act that moves an amount, on a real local world: a can filled from a water butt that holds too little, from the
// same one now empty, from a second one until the can is full, then poured on a planter, whose water is kept in a finer
// unit. Each is "done"; the receipt says what each thing holds now, and how much was moved, or that the world does not say it.
// Then a pie eaten up: memory names the act and the pie, which is gone when its last act ends.
// Run with a world: WORLDD, GATEWAYD and TESTWORLD naming its programs (`node v2/tools/dev/engine-build.mjs` in
// soulsimulation/soulsimulation, or the kit's). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready, someAtOnce, whole } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOULS = join(here, '../cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

// a Mac's temporary folder is reached through a link, and a memory is written through none
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-amounts-'))), procs = [], daemons = [];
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
    await sleep(200);
  }
}
const cli = (s, ...args) => {
  const r = spawnSync(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: s.home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${s.name}: ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
const ok = (s, ...args) => { const r = cli(s, ...args); assert.equal(r.ok, true, `${s.name} ${args.join(' ')}: ${JSON.stringify(r)}`); return r; };

let ada;
before(async () => {
  assert.equal((await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir])).code, 0);
  const folder = join(dir, 'world'), entries = join(dir, 'entries'), path = join(dir, 'testworld-s1-t0.facts.json');
  const facts = JSON.parse(readFileSync(path, 'utf8'));
  const kind = (ref, name) => ({ ref, hash: Buffer.from(`souls/moved/${ref}`).toString('hex').padEnd(64, '0').slice(0, 64), name, form: 'point' });
  facts.kinds.push(kind('m-can@1', 'eden:watering_can'), kind('m-butt@1', 'eden:rain_collector'), kind('m-bed@1', 'eden:planter'), kind('m-pie@1', 'eden:pie'));
  const thing = (id, def, pose) => ({ id, def, ref: def, parent: null, pose, scale_ppm: 1_000_000, name: id, slots: [] });
  facts.things.push(thing('tin-can', 'm-can@1', [5000, 0, 6200, 0]), thing('butt-east', 'm-butt@1', [6500, 0, 6200, 0]), thing('butt-west', 'm-butt@1', [6500, 0, 4500, 0]), thing('flower-bed', 'm-bed@1', [3000, 0, 6500, 0]), thing('cherry-pie', 'm-pie@1', [5000, 0, 4000, 0]));
  writeFileSync(path, JSON.stringify(facts));
  mkdirSync(entries);
  const content = join(root, 'kit/share/content/kinds');
  // the kinds the can's acts name, though nothing of them stands here: a world that misses one names no act of the can on
  // its end, and so no amount either (it does not know that all of it is everyone's)
  for (const f of ['washing/washbasin', 'washing/drinking_fountain', 'washing/trough', 'kitchen/sink', 'kitchen/tap', 'garden/potted_plant']) copyFileSync(join(content, `${f}.json`), join(entries, `${f.replace('/', '-')}.json`));
  copyFileSync(join(content, 'body/humanoid.json'), join(entries, 'body-humanoid.json'));
  for (const f of ['garden/watering_can', 'garden/planter', 'water/rain_collector', 'kitchen/pie']) {
    const entry = JSON.parse(readFileSync(join(content, `${f}.json`), 'utf8'));
    if (f.endsWith('collector')) entry.state.water.default = 1200;
    if (f.endsWith('pie')) entry.state.slices.default = 2;
    if (f.endsWith('can')) entry.state.water.max = 4500; // it starts with 2500
    writeFileSync(join(entries, `${f.replace('/', '-')}.json`), JSON.stringify(entry));
  }
  const seeded = await run(bin('worldd'), ['seed', '--facts', path, '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)/);
  const token = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim(), id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, 'ada', '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  for (const f of ['garden-watering_can', 'garden-planter', 'water-rain_collector', 'kitchen-pie', 'body-humanoid']) copyFileSync(join(entries, `${f}.json`), join(home, 'kinds', `${f}.json`));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name: 'Wren', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  ada = { name: 'ada', id, home, rt: runtimeOf(home, id) };
  daemons.push(ada.rt);
  cli(ada, 'status');
  await ready(ada.rt);
  ok(ada, 'act', 'life:join');
  await waitFor(() => cli(ada, 'status').body, 20_000);
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const idOf = (name) => ok(ada, 'find', name).found.find((f) => f.name === name).id;

test('partly, dry, full and poured out: each receipt says what both hold now, and never calls that what was moved', () => {
  const [can, butt, two, bed] = ['tin-can', 'butt-east', 'butt-west', 'flower-bed'].map(idOf);
  const all = [], moved = []; // as the world said it; one before soulsimulation/soulsimulation#11753 does not
  const amounts = (...a) => {
    const r = whole(() => ok(ada, 'act', ...a, '--wait'), (x) => x.receipt?.amounts, (n) => ok(ada, 'receipt', String(n)));
    assert.equal(r.phase, 'done');
    all.push(r);
    moved.push(r.receipt.amounts.moved);
    if (!r.late) assert.deepEqual(r.amounts, r.receipt.amounts, 'on the waited row too');
    return Object.fromEntries(r.receipt.amounts.now.map((n) => [n.name, [n.amount, n.unit, n.most]]));
  };
  assert.equal(ok(ada, 'act', `take:${can}`, '--wait').receipt.amounts, undefined, 'a take moves no amount');
  assert.deepEqual(amounts(`fill:${can}`, `from=${butt}`), { 'butt-east': [0, 'g', 4000], 'tin-can': [3700, 'g', 4500] });
  assert.deepEqual(amounts(`fill:${can}`, `from=${butt}`), { 'butt-east': [0, 'g', 4000], 'tin-can': [3700, 'g', 4500] }, 'dry: done, and nothing changed');
  assert.deepEqual(amounts(`fill:${can}`, `from=${two}`), { 'butt-west': [400, 'g', 4000], 'tin-can': [4500, 'g', 4500] });
  const poured = amounts(`water:${can}`, `plant=${bed}`);
  assert.deepEqual(poured['tin-can'], [500, 'g', 4500]);
  assert.equal(poured['flower-bed'][1], 'mg');
  someAtOnce(all);
  assert.ok(poured['flower-bed'][0] > 3_999_000 && poured['flower-bed'][0] <= 4_000_000, `the bed is full and dries slowly: ${poured['flower-bed'][0]}`);
  assert.equal(cli(ada, 'receipt').receipt.amounts.now.length, 2, 'asked again later, as of then');
  console.log(moved.join('\n'));
  if (!moved.every((m) => m.startsWith('not told'))) {
    const said = (n, from) => `${n} g of water from ${from} (`;
    [said('1,200', 'butt-east'), said('0', 'butt-east'), said('800', 'butt-west'), said('4,000', 'tin-can')].forEach((m, i) => assert.ok(moved[i].startsWith(m), `${moved[i]} is not ${m}...`));
  }
});

test('memory names each act and the thing it was done to, one that is eaten up too: digest and a search find it', async () => {
  const pie = idOf('cherry-pie');
  for (const act of ['take', 'eat_a_slice', 'finish']) assert.equal(ok(ada, 'act', `${act}:${pie}`, '--wait').phase, 'done');
  await waitFor(() => !(cli(ada, 'find', 'cherry-pie').found ?? []).some((f) => f.id === pie));
  const said = ok(ada, 'digest').text;
  for (const words of ['take (cherry-pie)', 'eat a slice (cherry-pie)', 'finish (cherry-pie)', 'water (tin-can)']) assert.ok(said.includes(words) || / more\b/.test(said), `${words}: ${said}`);
  const lines = cli(ada, 'memory', 'cherry-pie').matches;
  for (const act of ['take', 'eat_a_slice', 'finish']) assert.ok(lines.some((l) => JSON.stringify(l).includes(`${act} cherry-pie completed`)), `${act}: ${JSON.stringify(lines)}`);
});
