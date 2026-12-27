// soulsimulation/soulsimulation#10042 on a real local world: a plan whose entry names a build (the deck bay's) and two Souls,
// each told only `join <plan id>`, at the same moment. Nobody has opened the build: one build has both in it and has
// started, and `look` said beforehand what the command does. Then the same plan with a part in it, taken apart with
// `join <plan id> down`: one take-down has both in it, and it is never the build.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-10042-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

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
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1), said = JSON.parse(last);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${(said.build ? JSON.stringify(said.build) : last).slice(0, 600)}`);
  return said;
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, souls: { [id]: { name, world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let homes, godHome, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  cpSync(resolve(v2, 'kit/share/content/kinds'), entries, { recursive: true }); // the whole library, as a new world is given it
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulTokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
  const ids = soulTokens.map((t) => `s_${t.split('.')[0].slice('soul-'.length)}`);
  homes = soulTokens.map((t, k) => homeFor(['Ada', 'Bo'][k], ids[k], t, gatewayUrl));
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(...homes.map((h, k) => runtimeOf(h, ids[k])), runtimeOf(godHome, `c_${creator}`));
  for (const h of homes) cli(SOULS, h, ['status']);
  cli(GOD, godHome, ['status']);
  for (const d of daemons.slice(0, -1)) await waitFor(async () => { const s = await request(d.socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons.at(-1).socket, { op: 'status' })).connected);
  // No kind is laid in a home: each gets them from its world at its sign-in, as a real Soul's does; the mark comes last.
  for (const h of [...homes, godHome]) await waitFor(() => existsSync(join(h, 'kinds', 'local', '.entries.json')));
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** A command that runs beside another one. */
const atOnce = (home, args) => new Promise((ok) => {
  const p = spawn(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('close', () => { const last = out.trim().split('\n').at(-1); console.log(`$ souls ${args.join(' ')}\n${last.slice(0, 600)}`); ok(JSON.parse(last)); });
});

test('two Souls told only `join <plan id>` at the same moment are in one build, and it starts', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const made = cli(GOD, godHome, ['place', 'mars:deck_single', '--in', ground.id, '--at', '9,0,9']);
  assert.equal(made.ok, true, JSON.stringify(made));
  const plan = Object.values(made.names)[0];
  for (const h of homes) cli(SOULS, h, ['act', 'life:join']);
  for (const h of homes) await waitFor(() => cli(SOULS, h, ['status']).body, 20_000);
  const line = await waitFor(() => (cli(SOULS, homes[0], ['look']).to_join ?? []).find((l) => String(l).includes(plan)), 20_000);
  assert.match(line, new RegExp(`nobody is building it yet.*: \`join ${plan}\`$`));
  assert.equal(cli(SOULS, homes[0], ['look', plan]).build.join, `join ${plan}`);

  // `inspect` takes the plan's name; `act join:<plan>` is refused by the check and run as the `join` it names
  const named = cli(SOULS, homes[0], ['inspect', ...cli(SOULS, homes[0], ['inspect', plan]).name.split(' ')]);
  assert.deepEqual([named.ok, named.id, named.resolved?.id], [true, plan, plan], JSON.stringify(named).slice(0, 400));

  const answers = await Promise.all(homes.map((h, k) => atOnce(h, k ? ['act', `join:${plan}`, '--wait'] : ['join', plan])));
  for (const a of answers) assert.equal(a.ok, true, JSON.stringify(a).slice(0, 400));
  assert.equal(answers[0].joined, answers[1].joined, 'one build');
  assert.equal(answers[1].as, `join ${plan}`, 'the command that was run in its place');
  assert.ok(answers.some((a) => a.opened), 'one of the two opened it');
  const build = await waitFor(() => { const b = cli(SOULS, homes[0], ['look', plan]).build; return b?.started ? b : null; }, 20_000);
  assert.deepEqual([build.activity, build.members.length], [answers[0].joined, 2]);
  // while they build, nobody takes it apart: one refusal, with its next step, and nothing opened
  const early = cli(SOULS, homes[0], ['join', plan, 'down']);
  assert.deepEqual([early.ok, early.code], [false, 'being-built'], JSON.stringify(early).slice(0, 400));
  // the plan's id leaves it too
  for (const h of homes) { const left = cli(SOULS, h, ['leave', plan]); assert.equal(left.ok, true, JSON.stringify(left).slice(0, 400)); }
});

test('two Souls told only `join <plan id> down` at the same moment are in one take-down of it, and a plain join begins none', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const made = cli(GOD, godHome, ['place', 'mars:shade_site', '--in', ground.id, '--at', '1,0,11']);
  assert.equal(made.ok, true, JSON.stringify(made).slice(0, 400));
  const plan = Object.values(made.names)[0], page = (h = homes[0]) => cli(SOULS, h, ['look', plan]);
  // nothing is in it yet: nothing is said of taking it down, and nothing opens
  await waitFor(() => page().ok, 20_000);
  assert.equal(page().take_down, undefined);
  assert.equal(cli(SOULS, homes[0], ['join', plan, 'down']).code, 'nothing-to-take-down');
  const parts = ['timber_bent', 'timber_bent', 'timber_rail', 'timber_rail', 'shade_cloth'].map((k, n) => ({ op: 'place', name: n + 1, kind: `mars:${k}`, in: plan, slot: n + 1 }));
  const whole = cli(GOD, godHome, ['batch', JSON.stringify(parts)]);
  assert.equal(whole.ok, true, JSON.stringify(whole).slice(0, 400));
  const says = `to take it down together, where Souls built it (what its creator set up stays, and so does a part that takes four): \`join ${plan} down\``;
  assert.equal(await waitFor(() => page().take_down, 20_000), says);
  assert.equal(await waitFor(() => cli(SOULS, homes[1], ['inspect', plan]).take_down, 20_000), says);
  assert.doesNotMatch(JSON.stringify(cli(SOULS, homes[0], ['look'])), /join \S+ down/, 'look itself offers no take-down');
  assert.equal(cli(SOULS, homes[0], ['join', plan]).code, 'assembly-built', 'a plain join of what is built opens nothing');
  // both told the same command at the same moment: one take-down, with both in it
  const apart = await Promise.all(homes.map((h) => atOnce(h, ['join', plan, 'down'])));
  for (const a of apart) assert.deepEqual([a.ok, a.word], [true, 'take-down'], JSON.stringify(a).slice(0, 400));
  assert.equal(apart[0].joined, apart[1].joined, 'one take-down');
  assert.ok(apart.some((a) => a.opened), 'one of the two opened it');
  const now = await waitFor(() => { const b = page().build; return b?.members.length === 2 ? b : null; }, 20_000);
  assert.deepEqual([now.activity, now.work], [apart[0].joined, 'take-down']);
  assert.equal(cli(SOULS, homes[0], ['join', plan]).code, 'being-taken-down', 'a plain join builds, and never beside it');
  const gone = cli(SOULS, homes[1], ['leave', plan]);
  assert.deepEqual([gone.ok, gone.left], [true, apart[1].joined], JSON.stringify(gone).slice(0, 400));
  // to one who is not in it, look names the thing's page and asks nobody in; the page has the command
  const near = await waitFor(() => (cli(SOULS, homes[1], ['look']).to_join ?? []).find((l) => String(l).includes(plan)), 20_000);
  assert.match(near, new RegExp(`: Ada is at work on it: \`look ${plan}\`$`));
  assert.equal(page(homes[1]).take_down, `Ada is taking it down: to help: \`join ${plan} down\``);
});
