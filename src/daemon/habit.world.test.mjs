// A Soul's habit on a real local world (../reflex/habit.mjs): Souls that each wave at whoever comes wave once each and
// are quiet; one that carries something leaves it out, and `rule` says so; one that is ended does nothing more.
// Run with `node tools/test.mjs <this file>` (the kit's world programs). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const COUNT = Number(process.env.HABIT_SOULS ?? 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-habit-'));
const procs = [], souls = [];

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
  console.log(`${s.name}$ ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
const sequenceOf = (s) => JSON.parse(readFileSync(s.rt.state, 'utf8')).sequence; // the last act its client sent
const habitOf = (s) => cli(s, 'rule').rules.find((r) => r.do === 'habit');

before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '60', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [f, k] of [['body-humanoid.json', 'body/humanoid.json'], ['seating-stump.json', 'seating/stump.json']]) writeFileSync(join(entries, f), readFileSync(join(KINDS, k)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t60.facts.json'), '--dir', folder, '--souls', String(COUNT), '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  for (const [k, token] of tokens.slice(0, COUNT).entries()) {
    const id = `s_${token.split('.')[0].slice('soul-'.length)}`, name = `Wren ${String.fromCharCode(65 + k)}`, home = join(dir, `h${k}`, '.souls');
    mkdirSync(join(home, 'kinds'), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name, world: 'local' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    const s = { id, name, home, rt: runtimeOf(home, id) };
    souls.push(s);
    cli(s, 'status');
    await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status', peek: true }); return r.connected && !r.syncing; });
    assert.equal(cli(s, 'act', 'life:join').ok, true);
    s.body = await waitFor(() => cli(s, 'status').body, 20_000);
  }
});

after(async () => {
  for (const s of souls) await request(s.rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('each waves once at the one who comes, and nobody at a wave', async () => {
  const [a, ...others] = souls;
  assert.equal(cli(a, 'rule', 'add', 'soul-arrives', 'act', 'wave:them').code, 'habit-needs-owner-yes');
  for (const s of souls) assert.equal(cli(s, 'rule', 'add', 'soul-arrives', 'act', 'wave:them', '--within', '30m', '--yes').added, 'h1');
  assert.equal(cli(a, 'rule', 'add', 'soul-arrives', 'act', 'hug:them', '--yes').code, 'habit-act-not-its-own');
  assert.equal(cli(a, 'act', 'walk:7,7', '--wait').ok, true);
  for (const s of others) {
    const h = await waitFor(() => { const x = habitOf(s); return x.done >= 1 && x; });
    assert.match(h.says, /Done 1 time, last at/, h.says);
    assert.equal(h.refused, undefined, JSON.stringify(h));
  }
  // a second walk of the same Soul, and time for a wave to be answered by a wave: nothing more
  assert.equal(cli(a, 'act', 'walk:6,6', '--wait').ok, true);
  await sleep(25_000);
  assert.deepEqual(souls.map((s) => habitOf(s).done), [0, ...others.map(() => 1)]);
  // now one of those who waved comes itself: the first waves back at it, once, the rest too, and it is quiet again
  const [b, ...rest] = others;
  const came = cli(b, 'act', 'walk:4,6', '--wait');
  assert.equal(came.ok, true);
  // the first answer after its own wave says so, also one that waited for its act
  assert.deepEqual(came.changed?.habits?.map((x) => [x.habit, x.act, x.refused]), [['h1', 'wave:them', undefined]], JSON.stringify(came.changed));
  await waitFor(() => habitOf(a).done === 1 && rest.every((s) => habitOf(s).done === 2));
  await sleep(25_000);
  assert.deepEqual(souls.map((s) => habitOf(s).done), [1, 1, ...rest.map(() => 2)]);
  assert.equal(cli(b, 'look').changed?.habits, undefined, 'told once');
});

test('a Soul in the middle of something leaves it out and says so', async () => {
  const [a, , c] = souls;
  assert.equal(cli(a, 'plan', 'wait 10m').ok, true); // its own plan runs
  assert.equal(cli(c, 'act', 'walk:4,7', '--wait').ok, true);
  const h = await waitFor(() => { const x = habitOf(a); return x.left >= 1 && x; });
  assert.equal(h.done, 1);
  assert.match(h.says, /Left out \d+ times?, last at \d\d:\d\d: its plan was under way\./);
  assert.equal(cli(a, 'plan', 'stop').ok, true);
});

test('`automation pause` holds every kind and says which; what falls due is listed on resume, never sent late; then all goes on', async () => {
  const [a, b, c] = souls;
  assert.ok(cli(a, 'rule', 'add', `offer from ${b.id}`, 'accept', 'conversation', '--yes').added, 'a standing yes');
  const timed = cli(a, 'rule', 'add', 'in 12s', 'act', 'clap', '--missed', 'late', '30m').added, every = cli(a, 'rule', 'add', 'every 1m', 'act', 'nod').added;
  const p = cli(a, 'automation', 'pause');
  assert.deepEqual(p.held[0].what.map((w) => w.split(':')[0]).sort(), ['h1', timed.id ?? timed, every.id ?? every, 'r1'].sort(), JSON.stringify(p.held));
  const { done, left } = habitOf(a), sent = sequenceOf(a);
  assert.equal(cli(c, 'act', 'walk:7,4', '--wait').ok, true);
  await sleep(75_000); // both moments and their five seconds pass
  assert.deepEqual([habitOf(a).done, habitOf(a).left, sequenceOf(a)], [done, left, sent], 'nothing was sent');
  const r = cli(a, 'automation', 'resume');
  assert.deepEqual(r.missed[0].what.map((w) => w.split(':')[0]).sort(), [timed.id ?? timed, every.id ?? every].sort(), JSON.stringify(r.missed));
  await sleep(4000);
  assert.equal(cli(a, 'rule').rules.find((x) => x.id === (timed.id ?? timed)).status, 'missed', 'not sent late, though its rule allows it');
  assert.equal(cli(c, 'act', 'walk:4,5', '--wait').ok, true);
  await waitFor(() => habitOf(a).done === done + 1); // the habit goes on
  await waitFor(() => cli(a, 'rule').rules.find((x) => x.id === (every.id ?? every)).status !== 'missed', 90_000); // and so does the repeating act, at its next time
  assert.equal(cli(a, 'rule', 'remove', every.id ?? every).ok, true); // no nod of its own in the tests that follow
});

test('an ended habit does nothing more', async () => {
  const [a, b] = souls;
  assert.equal(cli(a, 'rule', 'remove', 'h1').removed, 'h1');
  const sent = sequenceOf(a);
  assert.equal(cli(b, 'act', 'walk:7,5', '--wait').ok, true);
  assert.equal(cli(a, 'rule').rules.some((r) => r.do === 'habit'), false);
  await sleep(3000);
  assert.equal(sequenceOf(a), sent);
});

test('a walk habit never gets a Soul up from the ground, and goes once it stands', async () => {
  const [a, b, c] = souls, id = cli(a, 'rule', 'add', '{"event":"souls:said"}', 'act', 'walk:them', '--every', '1h', '--yes').added;
  const now = () => cli(a, 'rule').rules.find((r) => r.id === id);
  const sat = cli(a, 'act', 'sit_down', '--wait'); // beside the nearest of the world's small boxes
  assert.equal(sat.ok, true, JSON.stringify(sat));
  assert.equal(cli(b, 'act', `walk:${a.body}`, '--wait').ok, true); // the box is farther off than talk is heard (4 m)
  assert.equal(cli(b, 'say', 'come here').ok, true);
  const h = await waitFor(() => { const x = now(); return x.left >= 1 && x; });
  assert.deepEqual([h.done, h.left], [0, 1], h.says);
  assert.match(h.says, /Left out 1 time, last at \d\d:\d\d: it was not standing\./);
  assert.match(cli(a, 'look').doing, /sit/, 'it still sits');
  assert.equal(cli(a, 'act', 'stand', '--wait').ok, true);
  assert.equal(cli(a, 'act', 'walk:6,6', '--wait').ok, true); // back to within earshot of the third, who stands at 4,5
  assert.equal(cli(c, 'say', 'and here').ok, true);
  await waitFor(() => now().done === 1);
});
