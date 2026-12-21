// soulsimulation#9141 on a real local world: when a thing's turn passes (the link its entry names in `roles.now.floor`),
// every member hears whose turn it is now and why. Four Souls at the card table: a card played passes the turn, and
// then the one who holds it leaves; each other member's `wait` shows one note naming who had it, who has it and the
// cause, and the new holder's says "your turn". The same at the panel table, whose turn is its floor: a speaker takes
// it from another, and then steps down with it. A member that is not waiting reads its note at its next `wait`, once,
// and none of these notes wakes a `next` listener. Neither kind is named in the client's code.
// Run with a world: WORLDD, GATEWAYD and TESTWORLD naming its programs (`node v2/tools/dev/engine-build.mjs` in
// soulsimulation/soulsimulation, or the kit's). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-9141-'));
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
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let four, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const f of ['body/humanoid.json', 'games/card_table.json', 'games/table_hand.json', 'hall/panel_table.json']) copyFileSync(join(KINDS, f), join(entries, f.replace('/', '-')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '4', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`, idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  four = tokens.map((t, i) => ({ name: 'abcd'[i], home: homeFor('abcd'[i], idOf(t), t, gatewayUrl), id: idOf(t) }));
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [...four, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of four) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of four) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const place = async (kind, title, at) => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at, '--title', title]).ok, true);
  return waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === title)?.id);
};
const ok = (s, ...words) => { const r = cli(SOULS, s.home, words); assert.equal(r.ok, true, `${s.name} ${words.join(' ')}: ${JSON.stringify(r)}`); return r; };
/** What `wait` shows `s` of a turn until one comes, at most `seconds`; every other event is read past. */
async function turnWait(s, seconds = 10) {
  const t0 = Date.now();
  for (const until = Date.now() + seconds * 1000; Date.now() < until;) {
    const got = (await request(s.rt.socket, { op: 'wait', seconds: Math.max(0.1, (until - Date.now()) / 1000) }, seconds * 1000 + 10_000)).events.filter((e) => e.kind === 'turn');
    if (got.length) { console.log(`${s.name}: ${got.map((e) => e.note).join(' | ')} (${Date.now() - t0} ms)`); return got; }
  }
  return [];
}
const drain = (s) => request(s.rt.socket, { op: 'wait', seconds: 0 }, 15_000);
/** The name `s` is known by to the others: its body's in another's copy. */
const nameOf = (s) => { const other = four.find((x) => x !== s); return cli(SOULS, other.home, ['inspect', s.body]).name; };
const brief = ({ what, had, has, why, note }) => ({ what, ...(had ? { had } : {}), ...(has ? { has } : {}), ...(why ? { why } : {}), note });

/** `act` passes the turn of `thing`: `has` (null: nobody) is told "your turn", and each of `told` one note as `expect`
 *  says; read again, nobody has another. `late` reads its own only after the others, by `pending`. */
async function passes({ act, thing, has, told, expect, late }) {
  for (const s of [has, ...told].filter(Boolean)) await drain(s);
  const next = `w-${told[0].name}`;
  await request(told[0].rt.socket, { op: 'next', listener: next, start: true, take: true, now: true, seconds: 0 }, 15_000);
  const waiting = [has, ...told].filter((s) => s && s !== late).map(async (s) => [s, await turnWait(s)]);
  act();
  for (const [s, got] of await Promise.all(waiting)) {
    assert.equal(got.length, 1, `${s.name}: ${JSON.stringify(got)}`);
    assert.equal(got[0].thing, thing);
    if (s === has) assert.equal(got[0].note, 'your turn');
    else assert.deepEqual(brief(got[0]), expect(s), s.name);
  }
  if (late) {
    // (its copy is compared with the world every 5 s, so its note may come a moment after the others')
    const got = await waitFor(async () => { const t = (await request(late.rt.socket, { op: 'pending', list: true }, 15_000)).events.filter((e) => e.kind === 'turn'); return t.length ? t : null; }, 10_000);
    assert.deepEqual(got.map(brief), [expect(late)], `${late.name}, not waiting, reads it at its next read`);
  }
  await sleep(1500);
  for (const s of [has, ...told].filter(Boolean)) assert.deepEqual((await drain(s)).events.filter((e) => e.kind === 'turn'), [], `${s.name} is told once`);
  const woken = await request(told[0].rt.socket, { op: 'next', listener: next, start: true, take: true, now: true, seconds: 0 }, 15_000);
  assert.deepEqual((woken.lines ?? []).filter((l) => l.what === 'turn-passed'), [], 'news of another\'s turn wakes no listener');
}

test('#9141: at the card table every member hears the turn pass, by a card played and by a leave', async () => {
  const table = await place('eden:card_table', 'Cards', '8,0,8');
  for (const s of four) { await waitFor(() => cli(SOULS, s.home, ['look']).to_join?.some((l) => l.includes(table)), 20_000); ok(s, 'join', table); }
  const [a, b, c, d] = four, [A, B, C] = [a, b, c].map(nameOf);
  await passes({ thing: table, has: a, told: [b, c, d], act: () => ok(a, 'act', `deal:${table}`, '--wait'),
    expect: () => ({ what: 'turn-passed', has: A, note: `turn: ${A}'s turn` }) });
  await passes({ thing: table, has: b, told: [a, c, d], late: d, act: () => ok(a, 'act', `play_card:${table}`, '--wait'),
    expect: (s) => { const had = s === a ? 'you' : A; return { what: 'turn-passed', had, has: B, why: 'passed', note: `turn: ${had} passed it on; ${B}'s turn` }; } });
  await passes({ thing: table, has: c, told: [a, d], late: a, act: () => ok(b, 'leave', table),
    expect: () => ({ what: 'turn-passed', had: B, has: C, why: 'left', note: `turn: ${B} left; ${C}'s turn` }) });
  // the one who left is a member no more: it hears nothing of the turns after
  await drain(b);
  await passes({ thing: table, has: d, told: [a, c], act: () => ok(c, 'act', `play_card:${table}`, '--wait'),
    expect: (s) => { const had = s === c ? 'you' : C, has = nameOf(d); return { what: 'turn-passed', had, has, why: 'passed', note: `turn: ${had} passed it on; ${has}'s turn` }; } });
  assert.deepEqual((await drain(b)).events.filter((e) => e.kind === 'turn'), []);
  for (const s of [a, c, d]) ok(s, 'leave', table);
});

test('#9141: at the panel table every member hears the floor pass, and that the one who had it stepped down', async () => {
  const panel = await place('eden:panel_table', 'Panel', '2,0,8'), [a, b, c] = four;
  for (const [s, role] of [[a, 'speaker'], [b, 'speaker'], [c, 'moderator']]) { await waitFor(() => cli(SOULS, s.home, ['look']).to_join?.some((l) => l.includes(panel)), 20_000); ok(s, 'join', panel, role); }
  const [A, B] = [a, b].map(nameOf);
  await sleep(1500);
  await passes({ thing: panel, has: a, told: [b, c], act: () => ok(a, 'act', `take_the_floor:${panel}`, '--wait'),
    expect: () => ({ what: 'turn-passed', has: A, note: `turn: ${A}'s turn` }) });
  await passes({ thing: panel, has: b, told: [a, c], act: () => ok(b, 'act', `take_the_floor:${panel}`, '--wait'),
    expect: (s) => { const had = s === a ? 'you' : A; return { what: 'turn-passed', had, has: B, why: 'passed', note: `turn: ${had} passed it on; ${B}'s turn` }; } });
  await passes({ thing: panel, has: null, told: [a, c], act: () => ok(b, 'leave', panel),
    expect: () => ({ what: 'turn-passed', had: B, why: 'left', note: `turn: ${B} left; nobody's turn now` }) });
  for (const s of [a, c]) ok(s, 'leave', panel);
});
