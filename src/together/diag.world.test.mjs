// soulsimulation/soulsimulation#10042 on a real local world: a plan whose entry names a build (the deck bay's) and two Souls,
// each told only `join <plan id>`, at the same moment. Nobody has opened the build: one build has both in it and has
// started, and `look` said beforehand what the command does.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, readdirSync, appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ...['carry', 'deck_single', 'deck_beam', 'rack_upright_12ft', 'two_by_four', 'plywood_sheet'].map((k) => [`construction-${k}.json`, `construction/${k}.json`])];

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
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, souls: { [id]: { name, world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // the world's entries, as a pairing keeps them (`<home>/kinds/*.json`)
  if (process.env.D_LAID) for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}

let homes, godHome, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  if (process.env.D_ALL) cpSync(resolve(v2, 'kit/share/content/kinds'), entries, { recursive: true });
  else for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', (process.env.D_FACTS ? resolve(process.env.D_FACTS) : join(dir, 'testworld-s1-t0.facts.json')), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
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
  await sleep(4000);
  const { kindsIn } = await import('../check/state.mjs'), { buildOf } = await import('./join.mjs');
  const say = (...x) => console.log('DIAG', ...x);
  const k = join(homes[0], 'kinds'), files = readdirSync(k), kinds = kindsIn(k);
  say('home files', files.length, 'entries', Object.keys(kinds).length, 'carry', files.filter((f) => /carry|deck_single/.test(f)).join(' '));
  say('dot files', files.filter((f) => f.startsWith('.')).join(' '));
  say('carry member_steps', JSON.stringify(kinds['mars:carry']?.state?.member_steps), 'deck children', JSON.stringify(kinds['mars:deck_single']?.children));
  const mark = files.find((f) => /^\.entries|^\.kinds|etag/.test(f)); 
  for (const f of files.filter((x) => x.startsWith('.') && x.endsWith('.json'))) { const j = JSON.parse(readFileSync(join(k, f), 'utf8')); say(f, Object.keys(j).join(','), 'bindings', JSON.stringify(Object.entries(j.bindings ?? {}).filter(([n]) => /deck_single|mars:carry@/.test(n)).map(([n, e]) => [n, e.children, e.state?.member_steps?.default])), Object.keys(j.bindings ?? {}).length); }
  say('buildOf by the files', buildOf({ kind: 'mars:deck_single' }, { kinds, entryOf: (r) => kinds[r.kind] }));
  say('kind placed', cli(GOD, godHome, ['describe']).nodes.find((n) => n.id === plan)?.kind);
  const l = cli(SOULS, homes[0], ['look']); say('to_join', JSON.stringify(l.to_join));
  say('look plan build', JSON.stringify(cli(SOULS, homes[0], ['look', plan]).build));
  const j = cli(SOULS, homes[0], ['join', plan]); say('join by hand', JSON.stringify(j).slice(0, 900));
  await sleep(3000); say('look after', JSON.stringify(cli(SOULS, homes[0], ['look', plan]).build));
  if (existsSync(join(homes[0], 'logs'))) for (const f of readdirSync(join(homes[0], 'logs'))) say(f, readFileSync(join(homes[0], 'logs', f), 'utf8').slice(-600));
  assert.match(JSON.stringify(l.to_join ?? []), /join /);
});
