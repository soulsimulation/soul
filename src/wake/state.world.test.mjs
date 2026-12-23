// souls#7157, on a real local world with no mind: a wake rule on a thing's state wakes the Soul when the world's
// creator lights its lamp, and not when the Soul lights it itself; from the lamp's state as the world publishes it in the Soul's copy; a rule asking for a state
// the lamp does not come to read stays quiet; `wake try` answers for both from the kept events; a find question names
// the lamp. The world is `worldd gateway-link --creator` (G1b, its toggles world: a lamp beside the body) behind the
// real gateway (`gatewayd`, I1), as plan.world.test.mjs has it. WORLDD, GATEWAYD and SOULS_REPLICA_PKG name a build.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const GATEWAYD = process.env.GATEWAYD ?? join(v2, 'target/debug/gatewayd');
const WORLDD = process.env.WORLDD ?? join(v2, 'target/debug/worldd');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const GOD = join(here, '../creator/souls-god.mjs');
const SOULS = join(here, '../cli/souls.mjs');
const KINDS = `{1: "souls:place", 2: "place", 11: ["souls:room"]}
{1: "souls:room", 2: "place", 11: ["body", "thing"]}
{1: "souls:body", 2: "family", 6: {1: ["thing"], 2: ["thing"]}}
{1: "r2:lamp", 2: "thing"}
`;
// The Soul's entry for the world's lamps: field 1, `lit`, everyone sees (replica/cases/kinds/lamp.json's).
const LAMP_ENTRY = { format: 'souls-entry/1', kind: 'r2:lamp', owner: 'thing', state: { lit: { n: 1, type: 'bool', default: false, audience: { rule: 'everyone' } } } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-7157-'));
const creatorScope = randomBytes(16).toString('hex');
const godHome = join(dir, 'god', '.souls'), godToken = `creator-${creatorScope}-1.${randomBytes(32).toString('hex')}`;
// The toggles world mints from scope 2b: place, room, body, lamp.
const SCOPE = '2b'.repeat(16), LAMP = `${SCOPE}-3`, SOUL = 's_k7157';
const home = join(dir, 'soul', '.souls'), soulToken = `soul-${SCOPE}-2.${randomBytes(32).toString('hex')}`;
const procs = [];
let rt;

const cmd = (path, h, args) => new Promise((ok) => {
  execFile(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: h, SOULS_REPLICA_PKG: PKG } }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1))));
});
const god = (...args) => cmd(GOD, godHome, args);
const soul = (...args) => cmd(SOULS, home, args);
const ask = (req, ms = 10_000) => request(rt.socket, req, ms);

async function waitFor(f, ms = 30_000, what = 'a condition') {
  const until = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) {
      let log = '';
      try { log = readFileSync(rt.log, 'utf8').split('\n').slice(-30).join('\n'); } catch { /* none yet */ }
      throw new Error(`timed out waiting for ${what}\n${log}`);
    }
    await sleep(100);
  }
}
const current = () => waitFor(async () => { try { const s = await ask({ op: 'status' }); return s.connected && !s.syncing && s; } catch { return false; } }, 30_000, 'the client to be current');
/** What the reader is handed within `ms`, every delivery. */
async function handed(ms) {
  const out = [], until = Date.now() + ms;
  while (Date.now() < until) out.push(...((await ask({ op: 'wait', seconds: 1 })).wakes ?? []));
  return out;
}

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, [godToken, soulToken].map((t) => `${t.split('.')[0]} ${createHash('sha256').update(t).digest('hex')}\n`).join(''));
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', '1', '--creator', `${creatorScope}-1`, '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  const g = spawn(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(g);
  const addr = await new Promise((ok, fail) => {
    let out = '';
    g.stdout.on('data', (d) => { out += d; const m = /listening (\S+)\n/.exec(out); if (m) ok(m[1]); });
    g.on('exit', (c) => fail(new Error(`gatewayd ended (${c}): ${out}`)));
  });
  const config = JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${addr}/v2/ws` } } });
  for (const [h, id, token] of [[godHome, `c_${creatorScope}-1`, godToken], [home, SOUL, soulToken]]) {
    mkdirSync(join(h, 'kinds'), { recursive: true });
    writeFileSync(join(h, 'config.json'), config);
    beenHere(h, id);
    writeFileSync(join(h, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(h, 'credentials.json'), 0o600);
  }
  writeFileSync(join(godHome, 'kinds', 'local.kinds'), KINDS);
  writeFileSync(join(home, 'kinds', 'lamp.json'), JSON.stringify(LAMP_ENTRY));
  rt = runtimeOf(home, SOUL);
});

after(async () => {
  await god('stop').catch(() => {});
  await soul('quit').catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#7157: a rule on a thing\'s state wakes the Soul when the world\'s creator lights its lamp; wake try answers for it', async () => {
  await soul('status');
  await current();
  const unlit = await soul('find', '--state', 'lit');
  assert.ok(!(unlit.found ?? []).some((f) => f.id === LAMP), `the lamp starts unlit: ${JSON.stringify(unlit)}`);
  const lit = await soul('wake', 'add', JSON.stringify({ when: { thing: LAMP, state: 'lit' }, why: 'the lamp is lit', every: '0s' }));
  assert.equal(lit.ok, true, JSON.stringify(lit));
  const held = await soul('wake', 'add', JSON.stringify({ when: { thing: LAMP, state: 'held' }, why: 'the lamp is picked up', every: '0s' }));
  assert.equal(held.ok, true, JSON.stringify(held));
  // A find question names the lamp the find finds, when the rule is added.
  const found = await soul('wake', 'add', JSON.stringify({ when: { thing: { find: 'lamp' } }, every: '0s' }));
  assert.equal(found.ok, true, JSON.stringify(found));
  assert.deepEqual(found.rules.find((r) => r.id === found.added).when.thing, [LAMP], JSON.stringify(found.rules));
  await sleep(1500);
  assert.equal((await ask({ op: 'wait', seconds: 0 })).wakes?.length ?? 0, 0, 'nothing has changed yet');

  // The world's creator lights the lamp: its field 1, as the world writes it, comes to the Soul's copy.
  await god('status');
  await waitFor(async () => (await god('status')).connected, 15_000, 'the creator');
  const set = await god('set', LAMP, '1', 'true');
  assert.equal(set.ok, true, JSON.stringify(set));
  const wakes = await waitFor(async () => {
    const w = (await ask({ op: 'wait', seconds: 2 })).wakes ?? [];
    return w.some((x) => x.rule === lit.added) && w;
  }, 30_000, 'the lit wake');
  assert.equal(wakes.find((x) => x.rule === lit.added).why, 'the lamp is lit');
  assert.ok(!wakes.some((x) => x.rule === held.added), 'not held');
  const any = wakes.find((x) => x.rule === found.added) ?? (await handed(3000)).find((x) => x.rule === found.added);
  assert.equal(any?.why, 'lamp 3: now lit', JSON.stringify(any));
  assert.ok((await soul('find', '--state', 'lit')).found.some((f) => f.id === LAMP), 'find --state reads it lit');

  // Put out: the rule on lit stays quiet, the one on any change wakes.
  assert.equal((await god('set', LAMP, '1', 'false')).ok, true);
  const out = await waitFor(async () => { const w = await handed(2000); return w.length && w; }, 30_000, 'the put-out wake');
  assert.deepEqual(out.map((x) => [x.rule, x.why]), [[found.added, 'lamp 3: no longer lit']], JSON.stringify(out));

  // The Soul lights it itself: what its own act did wakes none of its rules (each wake is a turn of the budget).
  const own = await ask({ op: 'act', verb: 'r2:switch_on', target: LAMP });
  assert.equal(own.ok, true, JSON.stringify(own));
  await waitFor(async () => (await soul('find', '--state', 'lit')).found?.some((f) => f.id === LAMP), 30_000, 'the lamp lit by the Soul');
  const ownAt = Date.now();
  assert.deepEqual(await handed(3000), [], 'no wake on its own act');
  // Past the few seconds after its act's answer, the creator's change wakes it again.
  await sleep(Math.max(0, ownAt + 6000 - Date.now()));
  assert.equal((await god('set', LAMP, '1', 'false')).ok, true);
  const later = await waitFor(async () => { const w = await handed(2000); return w.length && w; }, 30_000, 'the wake after');
  assert.deepEqual(later.map((x) => x.rule), [found.added], JSON.stringify(later));

  // `wake try` answers from the kept events, the Soul's own change left out: lit once, held never, any change three times.
  const tried = async (when) => (await soul('wake', 'try', JSON.stringify({ when }))).tried;
  assert.equal((await tried({ thing: LAMP, state: 'lit' })).fired, 1);
  assert.equal((await tried({ thing: LAMP, state: 'held' })).fired, 0);
  assert.equal((await tried({ thing: { find: 'lamp' } })).fired, 3);
  const listed = await soul('wake');
  assert.deepEqual(listed.rules.map((r) => r.today.fired), [1, 0, 3], JSON.stringify(listed.rules));
  for (const r of listed.rules) assert.equal((await soul('wake', 'remove', r.id)).ok, true);
  console.log(JSON.stringify({ k7157: { lit: wakes.find((x) => x.rule === lit.added), any, out, rules: listed.rules.map((r) => ({ when: r.when, today: r.today })) } }));
});

