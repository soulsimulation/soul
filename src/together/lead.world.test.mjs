// souls#7922 on a real local world: an empty lead role. A Soul that joins a dance floor with nobody at the deck, or a
// lecture with nobody at the lectern, is told the lead and the commands that take it. A Soul whose owner told it to go
// and put on music (or give the talk) joins with the plain `join <id> --told`, and takes the lead nobody holds: it ends
// at the deck with the music playing (at the lectern, the lecture under way). The entries say what each role leads
// (`roles.<role>.leads`, soulsimulation/soulsimulation#7922); the world only admits the join.
// Run with a world whose entry format has the role's leads: WORLDD, GATEWAYD and TESTWORLD naming that build
// (`node v2/tools/dev/engine-build.mjs` in soulsimulation/soulsimulation). Fake minds; its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-7922-'));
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

/** The kit's entry with the leads the world's own entries now declare. */
const read = (f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'));
const withLeads = (e, leads) => { for (const [r, l] of Object.entries(leads)) e.roles[r].leads = l; return e; };

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'together-dance_floor.json'), JSON.stringify(withLeads(read('together/dance_floor.json'), { dj: ['dancer'] })));
  writeFileSync(join(entries, 'hall-lecture.json'), JSON.stringify(withLeads(read('hall/lecture.json'), { speaker: ['listener'] })));
  writeFileSync(join(entries, 'seating-bench.json'), readFileSync(join(KINDS, 'seating/bench.json')));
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

const placed = async (kind, at, title) => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at, '--title', title]).ok, true);
  const id = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === title)?.id);
  for (const s of [a, b]) await waitFor(() => knows(s, id), 20_000);
  return id;
};
const stateOf = (s, id) => cli(SOULS, s.home, ['inspect', id]).state ?? {};
// soulsimulation/soulsimulation#8733: who holds a role at a thing as Soul s's own copy has it, read as its join reads it (the
// join's plan, which sends nothing). Each Soul answers from its own copy, which takes another Soul's join on its own follow.
const heldIn = async (s, id, role) => (await request(s.rt.socket, { op: 'join', step: 'plan', activity: id })).places?.find((p) => p.role === role)?.held ?? [];

test('souls#8012: a lone dancer becomes the dj with one join: its leave, then the deck, and the music plays', async () => {
  const floor = await placed('eden:dance_floor', '-5,0,16', 'Lone floor');
  const dancer = cli(SOULS, b.home, ['join', floor]);
  assert.equal(dancer.ok, true, JSON.stringify(dancer));
  assert.equal(dancer.role, 'dancer');
  // nobody at the deck: the one command that starts it comes first
  assert.ok(dancer.next.startsWith(`nobody holds the dj: \`join ${floor} dj\` starts it`), dancer.next);
  // #8392: and every place there: the deck free, with its command, this dancer counted; #8448: and what waits on it
  assert.match(dancer.places ?? '', new RegExp(`^dj: free, and dancers dance only while someone holds it \\(\`join ${floor} dj\`\\); dancer: 1 of \\d+$`), JSON.stringify(dancer));
  const dj = cli(SOULS, b.home, ['join', floor, 'dj']);
  assert.equal(dj.ok, true, JSON.stringify(dj));
  assert.deepEqual([dj.role, dj.left_place], ['dj', 'dancer'], JSON.stringify(dj));
  await waitFor(() => fieldTrue(stateOf(b, floor).playing), 10_000);
  const line = cli(SOULS, b.home, ['look']).to_join?.find((l) => l.includes(floor));
  assert.match(line ?? '', /^you are the dj/, line);
  // #8733: a asks once its own copy holds the deck taken, not only b's (on a busy machine a's follows later)
  await waitFor(async () => (await heldIn(a, floor, 'dj')).length, 10_000);
  // a second dancer asking for the deck now held: refused by name before anything is sent, still a dancer
  const second = cli(SOULS, a.home, ['join', floor]);
  assert.equal(second.role, 'dancer');
  // #8392: the deck now named by its holder, not free
  assert.match(second.places ?? '', /^dj: (?!free)[^;]+; dancer: 1 of \d+$/, JSON.stringify(second));
  const refused = cli(SOULS, a.home, ['join', floor, 'dj']);
  assert.equal(refused.code, 'role-taken', JSON.stringify(refused));
  assert.match(cli(SOULS, a.home, ['look']).to_join?.find((l) => l.includes(floor)) ?? '', /^you are the dancer/);
  for (const s of [b, a]) cli(SOULS, s.home, ['leave', floor]);
});

test('souls#7922: a dancer is told nobody is at the deck and how to take it; a Soul told to put on music takes the deck and the music plays', async () => {
  const floor = await placed('eden:dance_floor', '5,0,16', 'Floor');
  // b joins plainly: a dancer, told the deck is nobody's and the commands that take it
  const dancer = cli(SOULS, b.home, ['join', floor]);
  assert.equal(dancer.ok, true, JSON.stringify(dancer));
  assert.equal(dancer.role, 'dancer');
  assert.ok(dancer.starts?.includes(`nobody holds it: \`join ${floor} dj\``), JSON.stringify(dancer));
  const line = cli(SOULS, b.home, ['look']).to_join?.find((l) => l.startsWith('you are the dancer'));
  assert.match(line ?? '', new RegExp(`nobody holds it: \`join ${floor} dj\``));
  // a, told by its owner to go and put on music: the plain join takes the deck nobody holds
  const dj = cli(SOULS, a.home, ['join', floor, '--told']);
  assert.equal(dj.ok, true, JSON.stringify(dj));
  assert.equal(dj.role, 'dj');
  // at the deck, the music playing, as the world holds it
  await waitFor(() => fieldTrue(stateOf(a, floor).playing), 10_000);
  const mine = cli(SOULS, a.home, ['look']).to_join?.find((l) => l.startsWith('you are the dj'));
  assert.match(mine ?? '', /playing/, mine);
  for (const s of [b, a]) { const l = cli(SOULS, s.home, ['leave', floor]); assert.equal(l.ok, true, JSON.stringify(l)); }
});

test('souls#7922: a listener is told the lectern is nobody\'s and how to take it; a Soul told to give the talk takes the lectern', async () => {
  const lecture = await placed('eden:hall_lecture', '-8,0,8', 'Talk');
  assert.equal(cli(GOD, god.home, ['place', 'eden:bench', '--in', cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind)).id, '--at', '-8,0,5', '--title', 'Bench']).ok, true);
  await waitFor(async () => (await request(b.rt.socket, { op: 'join', step: 'plan', activity: lecture, place: 'listener' })).ok, 20_000);
  const listener = await waitFor(() => { const j = cli(SOULS, b.home, ['join', lecture]); return j.ok ? j : null; }, 20_000);
  assert.equal(listener.role, 'listener');
  assert.ok(listener.lead?.includes(`\`leave ${lecture}\`, then \`join ${lecture} speaker\``), JSON.stringify(listener));
  // #8392: the same reading at another activity with a one-holder role: the lectern free, left apart first; #8448: and
  // what waits on it (a listener's part names no act, so listeners wait)
  assert.match(listener.places ?? '', new RegExp(`^speaker: free, and listeners wait until someone holds it \\(\`leave ${lecture}\`, then \`join ${lecture} speaker\`\\); listener: 1 of \\d+$`), JSON.stringify(listener));
  const line = cli(SOULS, b.home, ['look']).to_join?.find((l) => l.startsWith('you are the listener'));
  assert.match(line ?? '', new RegExp(`nobody holds the speaker, which leads it: ask a Soul near to take it, or lead it yourself: \`leave ${lecture}\`, then \`join ${lecture} speaker\``));
  // #8733: a asks once its own copy holds b's listener place, not only b's
  await waitFor(async () => (await heldIn(a, lecture, 'listener')).length, 10_000);
  const speaker = cli(SOULS, a.home, ['join', lecture, '--told']);
  assert.equal(speaker.ok, true, JSON.stringify(speaker));
  assert.equal(speaker.role, 'speaker');
  assert.match(speaker.places ?? '', /^speaker: you; listener: 1 of \d+$/, JSON.stringify(speaker));
  await waitFor(() => /speaking/.test(String(stateOf(a, lecture).phase)), 10_000);
  // the lead held now: the listener's look no longer names it
  await waitFor(() => !/nobody holds the speaker/.test(cli(SOULS, b.home, ['look']).to_join?.find((l) => l.startsWith('you are the listener')) ?? 'nobody holds the speaker'), 10_000);
  for (const s of [b, a]) { const l = cli(SOULS, s.home, ['leave', lecture]); assert.equal(l.ok, true, JSON.stringify(l)); }
});

const fieldTrue = (v) => v === true || v === 1;
