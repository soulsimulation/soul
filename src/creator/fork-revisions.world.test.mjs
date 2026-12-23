// Trial only (soulsimulation/soulsimulation#9461): what a creator's plain name means in a fork.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopAll, stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9461-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json']];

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
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // the world's entries, as a pairing keeps them (`<home>/kinds/*.json`)
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}


const start = async (folder, name) => {
  const w = await run(bin('worldd'), ['serve', '--dir', folder, '--checkpoint-every', '1'], /listening /);
  const g = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const token = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(token).digest('hex')}\n`);
  const home = homeFor(name, `c_${creator}`, token, `ws://${g.m[1]}/v2/ws`), rt = runtimeOf(home, `c_${creator}`);
  daemons.push(rt);
  cli(GOD, home, ['status']);
  await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  return { home, folder, procs: [g.p, w.p], god: (...a) => cli(GOD, home, a) };
};
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});
const short = (full) => `${full.split('@')[0]}@${full.split('@')[1].slice(4, 12)}`;
const roles = (n) => Object.fromEntries(['reader', 'listener', 'scribe', 'page'].slice(0, n).map((r, k) => [r, { need: k ? 'optional' : 'required', most: 1, places: { in: 'this', slots: { [`at_${r}`]: { at_mm: [600 * k - 900, 0, -900] } } } }]));
const define = (w, ns, n) => {
  const f = join(dir, `${ns}.${n}.json`);
  writeFileSync(f, JSON.stringify({ format: 'souls-activity/1', kind: 'eden:reading_circle', card: 'One reads aloud; the others listen.', category: 'talk', synonyms: ['reading'], geometry: { bounds_mm: [2400, 900, 2400] }, roles: roles(n) }));
  const a = w.god('define-activity', f, '--ns', ns);
  assert.equal(a.ok, true, JSON.stringify(a));
  return a.defines[0];
};
const facts = [];
const say = (what, v) => { facts.push(`${what}: ${JSON.stringify(v)}`); };

test('a fork of a world with two revisions of a creator\'s kind', { timeout: 600_000 }, async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '0', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  let k = 0;
  const look = (w, where, ground, ns, all) => {
    const c = w.god('check', 'place', `${ns}:reading_circle`, '--in', ground, '--at', `${20 + 6 * k++},0,27`);
    say(`${where}, plain ${ns} means`, c.revisions ?? { ok: c.ok, code: c.code, detail: c.detail, choices: c.choices?.length });
    say(`${where}, ${ns} revisions in order made`, all.map(short));
  };
  const parent = await start(folder, 'parent');
  const ground = parent.god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id;
  // yard's have a thing placed of each; lane's are only defined
  const yard = [], lane = [], things = [];
  for (const n of [1, 2]) {
    yard.push(define(parent, 'yard', n));
    await waitFor(() => parent.god('describe').kinds[yard.at(-1)]);
    const p = parent.god('place', yard.at(-1), '--in', ground, '--at', `${20 + 6 * n},0,7`);
    assert.equal(p.ok, true, JSON.stringify(p));
    things.push(Object.values(p.names)[0]);
    lane.push(define(parent, 'lane', n));
    await waitFor(() => parent.god('describe').kinds[lane.at(-1)]);
  }
  look(parent, 'the world', ground, 'yard', yard); look(parent, 'the world', ground, 'lane', lane);
  say('the world, the first thing', (({ revision, newer }) => ({ revision, newer }))(parent.god('describe', things[0])));
  await sleep(3000);
  await stopAll(parent.procs);

  const forked = async (from, name) => {
    say(`${name}: checkpoints of its parent`, readdirSync(join(from, existsSync(join(from, 'checkpoints')) ? 'checkpoints' : 'ckpt')));
    if (existsSync(join(from, 'checkpoints')) && !existsSync(join(from, 'ckpt'))) cpSync(join(from, 'checkpoints'), join(from, 'ckpt'), { recursive: true });
    const to = join(dir, name);
    const f = await run(bin('worldd'), ['fork', '--from', join(from, 'ckpt'), '--template', from, '--to', to, '--through', creator.replace('-', ':')]);
    say(`${name}: fork`, [f.code, f.out.slice(-600)]);
    assert.equal(f.code, 0, f.out);
    say(`${name}: files`, readdirSync(to));
    return start(to, `home-${name}`);
  };
  const child = await forked(folder, 'fork');
  look(child, 'the fork', ground, 'yard', yard); look(child, 'the fork', ground, 'lane', lane);
  say('the fork, the first thing', (({ revision, newer }) => ({ revision, newer }))(child.god('describe', things[0])));
  for (const [ns, all] of [['yard', yard], ['lane', lane]]) { all.push(define(child, ns, 3)); await waitFor(() => child.god('describe').kinds[all.at(-1)]); }
  look(child, 'the fork after a third', ground, 'yard', yard); look(child, 'the fork after a third', ground, 'lane', lane);
  say('the fork after a third, the first thing', (({ revision, newer }) => ({ revision, newer }))(child.god('describe', things[0])));
  say('the fork, by the short name', child.god('check', 'place', short(yard[2]), '--in', ground, '--at', '50,0,7').ok);
});
after(() => console.log(`FACTS\n${facts.join('\n')}`));
