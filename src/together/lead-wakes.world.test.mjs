// souls#7976 on a real local world: two Souls at a talk with slides (the kit's screen lecture), one listening with a
// `next` listener open as a harness keeps one, the other its speaker. The listener is woken when the talk starts (the
// speaker takes the lectern), when the speaker speaks, when it shows a slide and when it steps down; and every line said to it by name
// (`say --to`) wakes it, the second as the first. Fake minds; the kit's programs (`node tools/test.mjs`), or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build; its own folder under the OS temp dir.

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

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-7976-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
let folder;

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
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
/** Whether `s`'s own copy holds thing `id` with its places, so it can join there: `look` names only the nearest it has room for. */
const knows = async (s, id) => { const p = await request(s.rt.socket, { op: 'join', step: 'plan', activity: id }); return p.ok || p.code !== 'activity-missing'; };
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'hall-screen_lecture.json'), readFileSync(join(KINDS, 'hall/screen_lecture.json')));
  writeFileSync(join(entries, 'seating-chair.json'), readFileSync(join(KINDS, 'seating/chair.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { name: 'a', home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  b = { name: 'b', home: homeFor('b', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, b, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a, b]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a, b]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** One `next` read, as a harness's listener holds one: the lines it was handed and when, or none at its timeout. */
const listen = (s, seconds) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, seconds }, seconds * 1000 + 10_000)
  .then((r) => ({ at: Date.now(), lines: r.lines ?? [] }));
/** Drains what is queued for a listener now (the joins' own news), so a later read sees only what comes after. */
const drain = (s) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000);


test('souls#7976: a listener at a talk is woken when it starts, when its speaker speaks, shows a slide or steps down, and by each line said to it by name', async () => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', 'eden:screen_lecture', '--in', ground.id, '--at', '16,0,16', '--title', 'Talk']).ok, true);
  for (const x of ['13,0,12', '15,0,12', '17,0,12']) assert.equal(cli(GOD, god.home, ['place', 'eden:chair', '--in', ground.id, '--at', x]).ok, true);
  const talk = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === 'Talk')?.id);
  for (const s of [a, b]) await waitFor(() => knows(s, talk), 20_000);
  // the listener's given name is its body's, as a pairing names both
  const aName = await waitFor(() => cli(SOULS, b.home, ['look']).souls_near?.[0]?.replace(/ \(.*$/, ''), 20_000);
  const config = JSON.parse(readFileSync(join(a.home, 'config.json'), 'utf8'));
  writeFileSync(join(a.home, 'config.json'), JSON.stringify({ ...config, souls: { ...config.souls, [a.id]: { name: aName } } }));

  // before the talk: each line said to it by name wakes it, the second as the first (souls#7976: the second came only
  // as heard when it did not say the name)
  await drain(a);
  for (const words of ['Thanks for coming.', "Yes, let's look at the poll together."]) {
    const calling = listen(a, 20);
    const said = cli(SOULS, b.home, ['say', '--to', aName, words]);
    assert.equal(said.ok, true, JSON.stringify(said));
    const called = await calling;
    assert.ok(called.lines.some((l) => l.kind === 'called' && l.words === `${aName}, ${words}`), `${words}: ${JSON.stringify(called.lines)}`);
  }

  const joined = cli(SOULS, a.home, ['join', talk, 'listener', '--wait']);
  assert.equal(joined.ok, true, JSON.stringify(joined).slice(0, 400));
  await drain(a);

  // the speaker takes the lectern: the talk starts, and its listener is woken
  const starting = listen(a, 30);
  assert.equal(cli(SOULS, b.home, ['join', talk, 'speaker', '--wait']).ok, true);
  const started = await starting;
  assert.ok(started.lines.some((l) => l.kind === 'member' && l.what === 'started' && l.activity === talk && /it has begun/.test(l.try)), JSON.stringify(started.lines));

  // its speaker's words, each one, wake it as words said to it
  for (const words of ['Welcome, everyone.', 'Questions after.']) {
    const hearing = listen(a, 20);
    assert.equal(cli(SOULS, b.home, ['say', words]).ok, true);
    const heard = await hearing;
    assert.ok(heard.lines.some((l) => l.kind === 'called' && l.words === words), `${words}: ${JSON.stringify(heard.lines)}`);
  }

  // a slide it shows wakes it too
  const showing = listen(a, 20);
  const shown = cli(SOULS, b.home, ['act', `show_slide:${talk}`, 'slide=Hello', '--wait']);
  assert.equal(shown.ok, true, JSON.stringify(shown).slice(0, 400));
  const slide = await showing;
  assert.ok(slide.lines.some((l) => l.kind === 'member' && l.what === 'showed' && l.activity === talk), JSON.stringify(slide.lines));

  // the speaker steps down: the talk is over, and its listener is told
  const ending = listen(a, 20);
  assert.equal(cli(SOULS, b.home, ['act', `step_down:${talk}`, '--wait']).ok, true);
  const over = await ending;
  assert.ok(over.lines.some((l) => l.kind === 'member' && l.what === 'stopped' && l.activity === talk), JSON.stringify(over.lines));
});
