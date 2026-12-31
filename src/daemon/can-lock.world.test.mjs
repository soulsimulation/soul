// soulsimulation/soulsimulation#11537 in a closed world: a house given to one of two Souls; what each is told by `can lock` and
// `find "doors I can lock"`, and that the world says the same of the act.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOULS = join(here, '../cli/souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first`);
const dir = mkdtempSync(join(tmpdir(), 'souls-canlock-')), procs = [], sockets = [], creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['doors-door.json', 'doors/door.json']];
const entryAt = (from) => readFileSync(resolve(root, 'kit/share/content/kinds', from));

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok(m); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok(out)));
  });
}
async function until(f, what, ms = 30_000) {
  for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}
function cli(home, args, path = SOULS) {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'god ' : ''}${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
}
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryAt(from));
  sockets.push(runtimeOf(home, id).socket);
  return home;
}

let ada, ben, god;
before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryAt(from));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n'), godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const m = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`, soulId = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  [ada, ben] = ['Ada', 'Ben'].map((name, i) => homeFor(name, soulId(tokens[i]), tokens[i], gateway));
  god = homeFor('god', `c_${creator}`, godToken, gateway);
  for (const home of [ada, ben]) { cli(home, ['status']); assert.equal(cli(home, ['act', 'life:join']).ok, true); }
  cli(god, ['status'], GOD);
  for (const socket of sockets) await until(async () => { const s = await request(socket, { op: 'status' }); return s.connected && !s.syncing; }, socket);
});
after(async () => {
  for (const socket of sockets) await request(socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('the owner of a house is told yes for its door, a stranger no and whose it is, and the world says the same', async () => {
  const nodes = () => cli(god, ['describe'], GOD).nodes, house = nodes().find((n) => /:building/.test(n.kind)), floor = nodes().find((n) => n.parent === house.id && /:floor/.test(n.kind));
  const put = (title, at) => Object.values(cli(god, ['place', 'eden:door', '--in', floor.id, '--at', at, '--title', title], GOD).names)[0];
  const front = put('the front door', '0,0,0'), side = put('the side door', '3,0,0');
  const souls = await until(() => { const s = cli(god, ['who'], GOD).souls; return s?.length === 2 && s; }, 'both are in');
  const token = (home) => Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).souls)[0].slice(2), [a, b] = [ada, ben].map((h) => souls.find((s) => s.soul === token(h)));
  assert.ok(a && b, JSON.stringify(souls));
  assert.equal(cli(god, ['own', front, a.id], GOD).ok, true);
  assert.equal(cli(god, ['own', side, b.id], GOD).ok, true);
  const can = (home, door, form = 'lock') => cli(home, ['can', `${form}:${door}`]);
  await until(() => can(ada, front).can === 'yes' && can(ben, side).can === 'yes', 'both copies hold the marks');
  assert.match(can(ada, front).detail, /^you are its owner; /);
  const no = can(ben, front);
  assert.deepEqual([no.ok, no.can, no.reason], [true, 'no', 'not-permitted']);
  assert.match(no.detail, /^who may: its owner, .+; next: ask them, or choose another act$/);
  assert.equal(can(ben, front, 'open').can, 'yes', 'anybody opens it');
  // the world, asked by the act itself
  const sent = cli(ben, ['act', `lock:${front}`, '--wait']);
  assert.deepEqual([sent.ok, sent.reason], [false, 'not-permitted']);
  assert.match(sent.detail, /^who may: its owner, /);
  // each finds their own door alone; asked for doors, both
  for (const words of ['doors I can lock', 'which doors can I lock']) {
    assert.deepEqual(cli(ada, ['find', words]).found.map((r) => r.id), [front], words);
    assert.deepEqual(cli(ben, ['find', words]).found.map((r) => r.id), [side], words);
  }
  const doors = cli(ada, ['find', 'door', '--limit', '50']).found.map((r) => r.id);
  assert.ok(doors.includes(front) && doors.includes(side), JSON.stringify(doors));
  // a door nobody owns: nobody locks it, here and in the world
  const stray = put('the stray door', '6,0,0'), nobody = await until(() => { const c = cli(ada, ['can', `lock:${stray}`]); return c.can === 'no' && c; }, 'nobody owns it');
  assert.equal(nobody.detail, 'who may: its owner, and it has none now; next: choose another act');
  const refused = cli(ada, ['act', `lock:${stray}`, '--wait']);
  assert.deepEqual([refused.ok, refused.reason], [false, 'not-permitted']);
  // with none of one's own left: whose they are
  assert.equal(cli(god, ['own', front, b.id], GOD).ok, true);
  const none = await until(() => { const r = cli(ada, ['find', 'doors I can lock']); return !r.found.length && r; }, 'Ada\'s copy holds the new mark');
  assert.match(none.note, /^Nothing here is yours to lock: only its owner may\. /);
});

test('whose house is this, what is mine, walk home, give by name, tomorrow: a first hour\'s words, asked of the world', async () => {
  const nodes = cli(god, ['describe'], GOD).nodes, house = nodes.find((n) => /:building/.test(n.kind)), souls = cli(god, ['who'], GOD).souls;
  const token = (home) => Object.keys(JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).souls)[0].slice(2), [a, b] = [ada, ben].map((h) => souls.find((s) => s.soul === token(h)));
  // nobody's yet: Ada has no home, and is sent to no stranger's
  const none = cli(ada, ['act', 'walk:home', '--wait']);
  assert.equal(none.ok, false); assert.match(none.detail, /You have no home in this world yet/); assert.equal(none.try, undefined);
  assert.deepEqual(cli(ada, ['find', 'home']).found, []);
  assert.equal(cli(god, ['own', house.id, a.id], GOD).ok, true);
  const mine = await until(() => { const r = cli(ada, ['find', 'what is mine']); return r.found.some((x) => x.id === house.id) && r; }, 'the house is hers');
  assert.equal(mine.found.find((r) => r.id === house.id).owner, 'you');
  await until(() => cli(ben, ['inspect', house.id]).owner !== undefined, 'Ben\'s copy has it too');
  const name = nameOf(cli(ben, ['inspect', house.id]).owner), whose = cli(ben, ['find', `whose is ${house.name ?? 'the house'}`]);
  assert.ok(name && name !== 'you'); assert.ok(whose.note === undefined || /'s\.$|belongs to no Soul/.test(whose.note), whose.note);
  assert.equal(cli(ada, ['inspect', house.id]).owner, 'you');
  assert.equal(cli(ada, ['act', 'walk:home', '--wait']).resolved?.id, house.id);
  // with nothing in the hand: what is held, never a form to fill in
  const give = cli(ben, ['give', 'the', 'lantern', '--to', a.name ?? a.id]);
  assert.deepEqual([give.ok, give.code], [false, 'give-not-held']); assert.match(give.detail, /^you hold no .*lantern.* \(your hands are empty\)/);
  const day = cli(ada, ['rule', 'add', 'tomorrow 09:00', 'wake', 'look at the garden']);
  assert.equal(day.ok, true, JSON.stringify(day)); assert.ok(Number.isSafeInteger(day.added.worldUs));
  const today = cli(ada, ['rule', 'add', '09:00', 'wake', 'look again']);
  assert.equal(today.ok, true);
  assert.match(cli(ada, ['rule', 'add', 'next week', 'wake', 'look']).detail, /tomorrow 09:00/);
});
const nameOf = (owner) => (typeof owner === 'string' ? owner : null);
