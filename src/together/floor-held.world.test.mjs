// soulsimulation#8648 on a real local world: the floor at a question stand, and at a toast, goes with a microphone. The
// entry links it (`roles.now.floor` is `{"held": "mic"}`), the creator links the two, and `look`'s `floor` says who has the
// floor by whose hand it is in: nobody at first, then the Soul that picks it up, then the one it is given to, then nobody
// again once it is put down. A Soul that speaks without it is not refused.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-8648-'));
const procs = [], daemons = [];
/** A kit entry; the question stand and the toast with a microphone as their floor, as soulsimulation/soulsimulation#8648 writes it. */
const entryOf = (f) => {
  const e = JSON.parse(readFileSync(join(KINDS, f), 'utf8'));
  const n = { 'eden:conference_question': 2, 'eden:toast': 3 }[e.kind];
  if (n) { e.links.mic ??= { n, from: 'thing', most: 1, audience: { rule: 'everyone' } }; e.roles = { ...e.roles, now: { floor: { held: 'mic' } } }; }
  return JSON.stringify(e);
};
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['conference-conference_question.json', 'conference/conference_question.json'], ['celebration-toast.json', 'celebration/toast.json'], ['music-microphone.json', 'music/microphone.json']];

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
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryOf(from));
  return home;
}

let a, b, c, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryOf(from));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '3', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  b = { home: homeFor('b', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  c = { home: homeFor('c', idOf(tokens[2]), tokens[2], gatewayUrl), id: idOf(tokens[2]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, b, c, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a, b, c]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a, b, c]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

// each microphone lies where a Soul that takes it stands within a give's reach (1.5 m) of the next
const TWO = [
  { kind: 'eden:conference_question', word: 'conference question', at: [8, 0, 8], mic: [7, 0, 7] },
  { kind: 'eden:toast', word: 'toast', at: [5, 0, 8.6], mic: [5.8, 0, 7] },
];
for (const { kind, word, at, mic: micAt } of TWO) {
  test(`soulsimulation#8648: the floor at a ${word} is whoever holds the microphone, passes with a give, and is free once it is put down`, async () => {
    const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
    const made = cli(GOD, god.home, ['batch', JSON.stringify([
      { op: 'place', name: 1, kind, in: ground.id, at },
      { op: 'place', name: 2, kind: 'eden:microphone', in: ground.id, at: micAt },
      { op: 'link', name: 3, type: 'eden:mic', ends: [1, 2], owner: 0, bare: true },
    ])]);
    assert.equal(made.ok, true, JSON.stringify(made));
    const stand = made.names[1], mic = made.names[2];
    const floorOf = (s) => (cli(SOULS, s.home, ['look']).floor ?? []).filter((l) => l.includes(stand));
    const says = (s, re) => waitFor(() => floorOf(s).find((l) => re.test(l)), 20_000);
    const holder = async (s) => (await says(s, /^(?!nobody |who ).* has the floor /)).split(' has the floor ')[0];

    // in nobody's hand: every Soul is told so, and the one command that takes it
    const free = await says(a, /^nobody has the floor/);
    for (const part of [`at the ${word} (${stand}`, mic, `act pick_up ${mic}`]) assert.ok(free.includes(part), free);
    const up = cli(SOULS, a.home, ['act', 'pick_up', mic, '--wait']);
    assert.equal(up.ok, true, JSON.stringify(up));

    // A holds it, a member of nothing: A is told so and how to pass it, the others that A has it
    assert.ok((await says(a, /^you have the floor at the /)).includes(`give ${mic} --to`));
    const nameA = await holder(b);
    assert.equal(await holder(c), nameA, 'the others are told the same Soul has it');

    // a third Soul speaks without it, and is heard
    const said = cli(SOULS, c.home, ['say', 'May I ask one thing?', '--wait']);
    assert.equal(said.ok, true, JSON.stringify(said));
    assert.doesNotMatch(JSON.stringify(said), /refused/);

    // A gives it to B: B has the floor, for all three
    assert.equal(cli(SOULS, a.home, ['give', mic, '--to', b.body]).ok, true);
    const offer = await waitFor(async () => (await request(b.rt.socket, { op: 'wait', seconds: 5 }, 20_000)).events?.find((e) => e.kind === 'give' && e.what === 'offered' && e.thing === mic)?.offer, 30_000);
    const took = cli(SOULS, b.home, ['give', 'accept', offer]);
    assert.equal(took.ok, true, JSON.stringify(took));
    await says(b, /^you have the floor/);
    const nameB = await holder(a);
    assert.notEqual(nameB, nameA);
    await waitFor(() => floorOf(c).some((l) => l.startsWith(`${nameB} has the floor `)), 20_000);

    // B puts it down: the floor is nobody's, and the next Soul may pick it up
    assert.equal(cli(SOULS, b.home, ['set-down', mic, 'here', '--wait']).ok, true);
    assert.ok((await says(c, /^nobody has the floor/)).includes(`act pick_up ${mic}`));
  });
}
