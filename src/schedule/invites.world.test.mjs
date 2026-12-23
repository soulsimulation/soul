// soulsimulation/soulsimulation#9132 on a real local world with fake minds: a host posts a card night and invites three
// Souls, one far off and one whose client is not running. Each reads one invitation, once, with both answers; one comes,
// one does not, one says nothing; the host's calendar says so of each. A fourth Soul reads nothing of it anywhere.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-9132-'));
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
    await sleep(100);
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
  return home;
}

/** The host, three it invites and one it does not. */
const NAMES = ['host', 'ana', 'bo', 'cy', 'dee'], S = {};
let godHome;
const say = (name, ...args) => cli(SOULS, S[name].home, args);
const online = (name) => waitFor(async () => { const r = await request(S[name].rt.socket, { op: 'status' }).catch(() => ({})); return r.connected && !r.syncing; });
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'calendar-entry.json'), readFileSync(join(KINDS, 'calendar/entry.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', String(NAMES.length), '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  // Whose words the gateway keeps for a client that is away, as the directory writes it: each Soul and its name.
  writeFileSync(join(folder, 'tokens.souls'), tokens.map((t, k) => `words ${t.split('.')[0]} ${Buffer.from(NAMES[k]).toString('hex')}\n`).join(''));
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries'), '--inbox-dir', join(dir, 'inbox')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  for (const [k, name] of NAMES.entries()) {
    const id = `s_${tokens[k].split('.')[0].slice('soul-'.length)}`, home = homeFor(name, id, tokens[k], gatewayUrl);
    S[name] = { home, id, rt: runtimeOf(home, id) };
    daemons.push(S[name].rt);
    say(name, 'status');
  }
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(godHome, `c_${creator}`));
  cli(GOD, godHome, ['status']);
  for (const n of NAMES) {
    await online(n);
    assert.equal(say(n, 'act', 'life:join').ok, true);
    S[n].body = await waitFor(() => say(n, 'status').body, 20_000);
  }
  await waitFor(async () => (await request(daemons.at(-1).socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});


const guests = () => say('host', 'calendar').items.find((i) => i.guests)?.guests;
const invitations = (answer) => (answer.wakes ?? []).filter((w) => String(w.rule ?? '').startsWith('invited:') || w.invitation);
/** What `wait` hands this Soul within `s` seconds, all of it. */
const waited = (name, s) => { const out = []; for (const until = Date.now() + s * 1000; Date.now() < until;) out.push(say(name, 'wait', '2')); return out; };

test('#9132: three Souls are asked once each; the host reads coming, declined and not answered; a fourth reads nothing', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:calendar_entry', '--in', ground.id, '--at', '7,0,5']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const night = Object.values(placed.names)[0];
  await waitFor(() => say('host', 'calendar').blank?.some((b) => b.id === night), 20_000);
  assert.equal(say('host', 'calendar', 'add', 'Card night', '--place', ground.id, '--in', '30', '--for', '60').item, night);
  for (const n of NAMES) await waitFor(() => say(n, 'calendar').items.some((i) => i.id === night), 20_000);

  // Bo stands well past a whisper's metre; Cy's client is not running.
  assert.equal(say('bo', 'act', 'walk:30,30', '--wait').ok, true);
  await request(S.cy.rt.socket, { op: 'stop' });

  assert.equal(say('dee', 'invite', S.ana.body, '--to', night).code, 'invite.not-your-event');
  for (const n of ['ana', 'bo', 'cy']) { const r = say('host', 'invite', S[n].body, '--to', night); assert.equal(r.ok, true, JSON.stringify(r)); }
  assert.equal(say('host', 'invite', S.ana.body, '--to', night).code, 'invite.already-asked');
  assert.deepEqual(guests().map((g) => g.answer), ['not answered', 'not answered', 'not answered']);

  say('cy', 'status');
  await online('cy');
  for (const n of ['ana', 'bo', 'cy']) {
    const got = waited(n, 8), told = got.flatMap(invitations);
    assert.equal(told.length, 1, `${n} is told once: ${JSON.stringify(told)}`);
    assert.deepEqual([told[0].why, told[0].invitation.event, told[0].invitation.host], ['an invitation to an event', night, 'host']);
    assert.match(told[0].invitation.title, /^Card night/);
    for (const part of [`calendar interest ${night}`, `calendar not-coming ${night}`]) assert.ok(told[0].try.includes(part), `${n}: ${part}`);
    assert.doesNotMatch(JSON.stringify(got), /souls:invited/, 'the mark is not shown as words heard');
    assert.equal(say(n, 'calendar').items.find((i) => i.id === night).invited, true);
  }
  assert.equal(say('ana', 'calendar', 'interest', night).ok, true);
  const no = say('bo', 'calendar', 'not-coming', night);
  assert.deepEqual([no.ok, no.told], [true, true], JSON.stringify(no));
  assert.match(say('bo', 'calendar', 'not-coming', night).note, /told already/);
  const said = await waitFor(() => { const g = guests(); return g?.map((x) => x.answer).join() === 'coming,declined,not answered' && g; }, 20_000);
  assert.equal(said.length, 3);

  // A guest's client that starts again after its wake is not woken again.
  await request(S.ana.rt.socket, { op: 'stop' });
  say('ana', 'status');
  await online('ana');
  assert.deepEqual(waited('ana', 6).flatMap(invitations), []);

  // The one not asked: nothing in its events, its look or its calendar; who is coming is public, as it was.
  const dee = JSON.stringify([say('dee', 'events'), say('dee', 'pending'), say('dee', 'calendar'), say('dee', 'whatson')]);
  assert.doesNotMatch(dee, /souls:invited|souls:not-coming|an invitation to an event|"guests"|"invited"|declined|not coming/i);
  assert.equal(say('dee', 'calendar').items.find((i) => i.id === night).coming, 1);
});
