// Getting up on a real local world: a Soul rises from a chair and from a rowing boat 3 m from the bank, each once without
// `--wait` (what it is told on the way) and once with it (the answer comes where it stands). The kit's test world with a
// pond, a boat and a chair on its open ground, seeded with one Soul, served by `worldd serve` behind the real gateway; the
// Soul acts by its own commands, as its owner's agent does. Nobody thinks.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { ready } from '../../test/there.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The pond's west and east, north and south edges, its level, and where the boat lies in it, mm. */
const POND = [30_000, 60_000, 30_000, 60_000], LEVEL = 150, MOORED = [33_000, 45_000];
const dir = mkdtempSync(join(tmpdir(), 'souls-landing-')), procs = [];
let home, daemon;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
function soul(...args) {
  const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; });
  return new Promise((ok) => p.on('exit', () => { const last = out.trim().split('\n').at(-1); console.log(`$ ${args.join(' ')}\n  ${last.slice(0, 400)}`); ok(JSON.parse(last)); }));
}

before(async () => {
  assert.equal((await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir])).code, 0);
  const path = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(path, 'utf8'));
  const [a, b, c, d] = POND;
  facts.places.push({ id: 'pond.water', of: 'water', kind: 'pond', name: 'pond', level: LEVEL, polygon: [[a, c], [b, c], [b, d], [a, d]] });
  const put = (id, kind, [x, z], y, solids) => {
    const ref = `core-${kind.replace('_', '-')}@1`;
    if (!facts.kinds.some((k) => k.ref === ref)) facts.kinds.push({ ref, hash: createHash('sha256').update(`souls/testworld/${ref}`).digest('hex'), name: `core:${kind}`, form: 'point' });
    facts.things.push({ id: id.replaceAll(' ', '-'), def: ref, ref, parent: null, pose: [x, y, z, 0], world: [x, y, z, 0], scale_ppm: 1_000_000, name: id, solids });
  };
  put('green boat', 'rowing_boat', MOORED, LEVEL, [[0, 0, 675, 1700, 0, -200, 500, 0, 0]]);
  put('red chair', 'chair', [26_000, 36_000], 0, [[0, 0, 220, 220, 0, 0, 450, 0, 0]]);
  // ground with no terrain ends where its things do
  for (const [k, at] of [[20_000, 20_000], [64_000, 64_000]].entries()) put(`end ${k}`, 'post', at, 0, [[0, 0, 300, 300, 0, 0, 1000, 0, 0]]);
  writeFileSync(path, JSON.stringify(facts));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  cpSync(join(root, 'kit/share/content/kinds'), entries, { recursive: true });
  const seeded = await run(bin('worldd'), ['seed', '--facts', path, '--dir', folder, '--souls', '1', '--at', '27,40', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const [token] = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n'), id = `s_${token.split('.')[0].slice('soul-'.length)}`;
  home = join(dir, 'ada', '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name: 'Ada', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  daemon = runtimeOf(home, id);
  await soul('status');
  await ready(daemon);
});
after(async () => {
  if (daemon) await request(daemon.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const look = () => request(daemon.socket, { op: 'look', fresh: true });
const inPond = ([x, z]) => x * 1000 > POND[0] && x * 1000 < POND[1] && z * 1000 > POND[2] && z * 1000 < POND[3];

for (const [name, sit] of [['red chair', 'sit'], ['green boat', 'ride']]) {
  test(`off the ${name}: on its way until it stands`, { timeout: 180_000 }, async () => {
    const id = (await soul('find', name, '--limit', '1')).found[0].id;
    const on = await soul('act', `${sit}:${id}`, '--wait');
    // a sit that lasts goes on: it is in it
    assert.equal((await look()).seat?.id, id, JSON.stringify(on));
    // told on the way: never `standing` over the water
    const sent = await soul('act', 'rise'), seen = [];
    for (const until = Date.now() + 15_000; Date.now() < until; await sleep(100)) {
      const l = await look();
      seen.push({ at: l.at_m, doing: l.doing, seat: l.seat?.id });
      if (l.doing === 'standing' && !l.seat) break;
    }
    console.log(`${name}: ${JSON.stringify(seen)}`);
    assert.equal(seen.at(-1).doing, 'standing');
    assert.ok(!inPond(seen.at(-1).at), `it stands on dry ground: ${seen.at(-1).at}`);
    assert.ok(seen.some((s) => /^getting off: /.test(s.doing)), 'told on the way');
    assert.equal((await soul('receipt', String(sent.sequence))).receipt.landing, undefined, 'nothing is still to come');
    // and said to stand, it is set down: it moves no more
    await sleep(1500);
    const still = (await look()).at_m; // told to 0.1 m
    assert.ok(Math.hypot(...still.map((v, k) => v - seen.at(-1).at[k])) <= 0.15, `it moved on after "standing": ${seen.at(-1).at} to ${still}`);
    // waited for: the answer comes where it stands
    await soul('act', `${sit}:${id}`, '--wait');
    assert.equal((await look()).seat?.id, id);
    const rose = await soul('act', 'rise', '--wait'), then = await look();
    assert.deepEqual([rose.phase, rose.landing, then.doing], ['done', undefined, 'standing'], JSON.stringify(rose));
    await sleep(1500);
    const later = await look();
    assert.ok(Math.hypot(...later.at_m.map((v, k) => v - then.at_m[k])) <= 0.2, `it moved on after the answer: ${then.at_m} to ${later.at_m}`);
  });
}
