// soulsimulation/soulsimulation#8109 on a real local world: two Souls hold a timber bent up and a third stands between its
// posts. Both let go: the world keeps the last one's leave while somebody stands where the load would come down
// (`souls:set-down-waiting`), and refuses it after 30 s. That Soul is told who stands there, when the world says it and
// in the leave's own answer; once the third has walked off, the same leave is taken.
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
const SOULS = join(here, '../cli/souls.mjs');
// The bent's entry with places for its holders off its plane, as a world's entry may say them.
const HOLD = { 'carpentry/timber_bent.json': [[-1400, 0, -400], [1400, 0, -400]] };
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['construction-carry.json', 'construction/carry.json'], ['carpentry-timber_bent.json', 'carpentry/timber_bent.json']];
const entryText = (from) => { const e = JSON.parse(readFileSync(join(KINDS, from), 'utf8')); if (HOLD[from]) e.crew = { hold_mm: HOLD[from] }; return JSON.stringify(e); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-8109-')), procs = [], daemons = [];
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
  console.log(`$ souls ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
/** A command of soul `k`'s, beside another's: its last line, with whose it is. */
const cliAsync = (home, ...args) => new Promise((ok) => {
  const p = spawn(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('exit', () => ok({ soul: Number(/[/]h(\d)[/]/.exec(home)[1]), ...JSON.parse(out.trim().split('\n').at(-1)) }));
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/** The test world with a timber bent standing on its open ground at (38, -14) m, seated in nothing. */
function standing(facts) {
  const bent = 'testworld-timber-bent@1', post = (x) => [x, 0, 50, 50, 0, 0, 1800, 5, 0];
  facts.kinds.push({ ref: bent, hash: createHash('sha256').update(`souls/testworld/${bent}`).digest('hex'), name: 'mars:timber_bent', form: 'point' });
  facts.things.push({ id: 'timber-bent-1', def: bent, ref: bent, parent: null, pose: [38_000, 0, -14_000, 0], scale_ppm: 1_000_000, name: 'timber-bent-1', solids: [post(-850), post(850)] });
  return facts;
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('the last to let go of a load that somebody stands under is told who, and is let go once they have moved on', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(standing(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '3', '--at', '34,-10', '--entries', entries, '--creator', creator]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://${m[1]}/v2/ws`;
  const [ada, bo, cy] = tokens.map((t, k) => {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(`h${k}`, id, t, url);
    daemons.push(runtimeOf(home, id));
    return Object.assign((...args) => cli(SOULS, home, args), { id, home });
  });
  for (const soul of [ada, bo, cy]) soul('status');
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  for (const soul of [ada, bo, cy]) soul('act', 'life:join');
  const bodies = [await waitFor(() => ada('status').body), await waitFor(() => bo('status').body), await waitFor(() => cy('status').body)];
  // the bent's two ends held by the two, one crew
  const part = (JSON.stringify(ada('find', 'timber bent')).match(/[0-9a-f]{32}-\d+/) ?? [])[0];
  for (const [soul, end] of [[ada, 'left'], [bo, 'right']]) assert.equal(soul('carry', 'grip', part, end).ok, true);
  const crew = /carry lift ([0-9a-f]{32}-\d+)/.exec(ada('carry', 'offer', bodies[1]).next)?.[1];
  assert.equal(bo('carry', 'accept').ok, true);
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

  assert.equal(cy('act', 'walk:38,-14', '--wait').phase, 'done', 'the third stands between the posts');
  const [first, last] = await Promise.all([cliAsync(ada.home, 'carry', 'leave', crew), cliAsync(bo.home, 'carry', 'leave', crew)]).then((a) => (a[0].ok ? a : [a[1], a[0]]));
  console.log(JSON.stringify({ first, last }).slice(0, 3000));
  assert.equal(last.code, 'act.timed-out', JSON.stringify(last));
  assert.match(last.why, new RegExp(`^the load could not come down in time: .*\\(${bodies[2]}\\) stands where the load would come down.*You are still in the crew; next: ask .* to step aside: `));
  const left = last.soul, told = (left === 0 ? ada : bo)('events');
  assert.match(JSON.stringify(told), /"what":"load-waits"[^}]*the load stays up, and whoever holds it last cannot let go yet: /);
  assert.equal(cy('act', 'walk:38,-8', '--wait').phase, 'done');
  assert.equal((left === 0 ? ada : bo)('carry', 'leave', crew).ok, true, 'let go once the place is clear');
});
