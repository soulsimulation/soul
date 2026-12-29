// soulsimulation/soulsimulation#8259 on a real local world: the daemon's own check of an act reads the links its copy
// holds, and a copy can be behind this Soul's own acts. A Soul at a game table leaves its side and takes it again at
// once, the leave not answered yet (a proxy holds what the gateway sends): both acts go. A side another Soul holds
// stops the act here, and the same act goes once the other Soul's unlink has come. What is offered to use is not held to
// this: a notice this Soul has posted is not offered to it again while an act of its own goes on (a follow).
// soulsimulation#9749: an act sent before the first copy has come waits for it: a new Soul is born by the client's own
// join, with its name, and a Soul in the world has its act done. With no name yet nothing of its is sent: it is asked
// for one, and its words come back; so it is by every command that sends, `act life:join` and `join` among them.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { requestOf } from '../cli/request.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
import { KEYED } from './intents.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(import.meta.dirname, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(root, 'src/cli/souls.mjs'), GOD = join(root, 'src/creator/souls-god.mjs');
const KINDS = join(root, 'kit/share/content/kinds');
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['games-checkers_table.json', 'games/checkers_table.json'],
  ['celebration-party.json', 'celebration/party.json'], ['calendar-entry.json', 'calendar/entry.json'], ['seating-chair.json', 'seating/chair.json'], ['construction-carry.json', 'construction/carry.json']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-8259-')), creator = `${randomBytes(16).toString('hex')}-1`;
const procs = [], daemons = [];
let a, b, fresh, unnamed, proxy, table, party, notice, nameless;
/** Every command that sends an intent for a Soul, as it is typed: the first of any of them would bear it. */
const WAYS = () => [['act', 'life:join'], ['act', `walk:${table}`], ['object', table, 'play_dark'], ['say', 'hello'], ['say', '--shout', 'hello'], ['whisper', b.body, 'hello'],
  ['lie', table], ['set-down', table], ['wear', 'red'], ['look', 'set', 'punk'], ['converse', 'start', b.body, 'hello'], ['give', table, '--to', b.body],
  ['together', 'offer', 'party', b.body], ['carry', 'offer', b.body], ['join', party], ['join', table], ['follow', b.body], ['calendar', 'interest', notice], ['plan', `act walk:${table}`]];
const WAYS_MOST = 24;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function until(what, f, ms = 30_000) {
  for (const end = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await sleep(50);
  }
}
const cli = (path, home, args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('exit', () => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { fail(new Error(`${args.join(' ')}: ${out}${err}`)); } });
});

/** A proxy to the gateway; while held, what the gateway sends waits, and what the client sends passes. */
async function holding(gateway) {
  const [host, port] = gateway.split(':'), waiting = [], all = new Set();
  let held = false;
  const server = createServer((down) => {
    const up = connect(Number(port), host);
    for (const [s, other] of [[down, up], [up, down]]) { all.add(s); s.on('error', () => other.destroy()); s.on('close', () => other.destroy()); }
    down.on('data', (d) => up.write(d));
    up.on('data', (d) => { const go = () => { if (!down.destroyed) down.write(d); }; if (held) waiting.push(go); else go(); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { port: server.address().port, hold() { held = true; }, release() { held = false; for (const go of waiting.splice(0)) go(); },
    close() { server.close(); for (const s of all) s.destroy(); } };
}

function homeFor(name, id, token, gateway, called) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } }, ...(called ? { souls: { [id]: { name: called, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  const rt = runtimeOf(home, id);
  daemons.push(rt);
  return { home, id, rt };
}
const ask = (s, req) => request(s.rt.socket, req, 10_000);
const act = (s, form) => ask(s, { op: 'act', acts: [`${form}:${table}`] });
const can = (s, form) => ask(s, { op: 'can', acts: [`${form}:${table}`] });
/** Every answer act `n` had, once none is to come. */
/** Whether the act under that number was the client's own join. */
const joinedAs = async (s, n) => (await ask(s, { op: 'receipt', sequence: n })).receipt?.verbs[0] === 'life:join';
const ended = (s, n) => until(`act ${n}'s last answer`, async () => { const r = (await ask(s, { op: 'receipt', sequence: n })).receipt; return r && !r.going && r.answers.length && r.answers; });
async function done(s, form) {
  const sent = await act(s, form);
  assert.equal(sent.sent, true, JSON.stringify(sent));
  const answers = await ended(s, sent.sequence);
  assert.ok(!answers.some((x) => x.answer === 'refused'), `${form}: ${JSON.stringify(answers)}`);
}

before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', String(4 + WAYS_MOST), '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  proxy = await holding(m[1]);
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = homeFor('a', idOf(tokens[0]), tokens[0], `127.0.0.1:${proxy.port}`, 'Ash');
  b = homeFor('b', idOf(tokens[1]), tokens[1], m[1], 'Birch');
  const god = homeFor('god', `c_${creator}`, godToken, m[1]);
  fresh = homeFor('fresh', idOf(tokens[2]), tokens[2], `127.0.0.1:${proxy.port}`);
  unnamed = homeFor('unnamed', idOf(tokens[3]), tokens[3], m[1]);
  nameless = (k, gateway = m[1]) => homeFor(`nameless-${k}`, idOf(tokens[4 + k]), tokens[4 + k], gateway);
  for (const s of [a, b, god]) await cli(s === god ? GOD : SOULS, s.home, ['status']);
  for (const s of [a, b, god]) await until('signed in', async () => { const r = await ask(s, { op: 'status' }); return r.connected && !r.syncing; });
  for (const s of [a, b]) {
    assert.equal((await cli(SOULS, s.home, ['act', 'life:join'])).ok, true);
    s.body = await until('a body', async () => (await cli(SOULS, s.home, ['status'])).body, 20_000);
  }
  const ground = (await cli(GOD, god.home, ['describe'])).nodes.find((n) => /:ground$/.test(n.kind));
  const place = async (kind, at) => { const r = await cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at]); assert.equal(r.ok, true, JSON.stringify(r)); return Object.values(r.names)[0]; };
  table = await place('eden:checkers_table', '8,0,8');
  party = await place('eden:party', '12,0,2');
  notice = await place('eden:calendar_entry', '12,0,5');
  await place('eden:chair', '14.5,0,2'); // a guest's place
  for (const s of [a, b]) await until('the table in the copy', async () => (await can(s, 'play_dark')).can === 'yes');
});

after(async () => {
  proxy?.release();
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  proxy?.close();
  await stopThenRemove(procs, dir);
});

/** `act wave`, and `more` beside it, as the first commands of a client that has no copy: the world's answers are held back for 1 s after them. */
async function firstAct(s, ...more) {
  proxy.hold();
  const said = [['act', 'wave'], ...more].map((words) => cli(SOULS, s.home, words));
  await sleep(1000);
  proxy.release();
  return more.length ? Promise.all(said) : said[0];
}

test('#9749: a new Soul whose first commands are an act and words is born once, by the client\'s own join, with its name', { timeout: 120_000 }, async () => {
  const file = join(fresh.home, 'config.json'), config = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...config, souls: { [fresh.id]: { name: 'Wren' } } }));
  const [said, words] = await firstAct(fresh, ['say', 'hello, all']);
  assert.deepEqual([said.ok, said.code], [false, 'not-in-world'], JSON.stringify(said));
  assert.match(said.detail, /^not sent: act wave needs your Soul's body in the world\. Approved: your Soul is arriving\./);
  await until('a body', async () => (await cli(SOULS, fresh.home, ['status'])).body, 20_000);
  assert.equal(words.ok, true, JSON.stringify(words));
  assert.equal(await joinedAs(fresh, words.sequence - 1), true, `the words went after the join: ${JSON.stringify(words)}`);
  assert.equal((await ask(fresh, { op: 'status' })).sent, 2, 'the join and the words, and no act');
  const named = async () => (await ask(b, { op: 'find', words: 'Wren', limit: 5, kinds: true })).found?.filter((r) => r.name === 'Wren') ?? [];
  assert.equal((await until('its name in the world', async () => { const f = await named(); return f.length && f; }, 20_000)).length, 1);
  const again = await cli(SOULS, fresh.home, ['act', 'wave']);
  assert.equal(again.sent, true, JSON.stringify(again));
});

test('a Soul with no name yet is not born by its first words or act: a name is asked for, the words come back, and said again they go after its join', { timeout: 120_000 }, async () => {
  const first = await cli(SOULS, unnamed.home, ['say', 'hello, is anybody here?']);
  assert.deepEqual([first.ok, first.code, first.sent, first.unsaid], [false, 'name-first', false, 'hello, is anybody here?'], JSON.stringify(first));
  assert.match(first.detail, /^not said: .*needs a name first\. .*profile name "<Name>"\. It arrives at once\. Then say it again\.$/);
  for (const req of [{ op: 'act', acts: [`walk:${table}`] }, { op: 'wear', body: 'red' }, { op: 'look-set', params: '{}' }, { op: 'set-down', this: table }]) {
    const r = await ask(unnamed, req);
    assert.deepEqual([r.ok, r.code, r.sent, 'unsaid' in r], [false, 'name-first', false, false], JSON.stringify(r));
  }
  const before = await ask(unnamed, { op: 'status' });
  assert.deepEqual([before.sent, before.body ?? null], [0, null], 'nothing went, and it has no body');
  const file = join(unnamed.home, 'config.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), souls: { [unnamed.id]: { name: 'Rook' } } }));
  const words = await ask(unnamed, { op: 'say', words: first.unsaid });
  assert.equal(words.ok, true, JSON.stringify(words));
  assert.equal(await joinedAs(unnamed, words.sequence - 1), true, `after its own join: ${JSON.stringify(words)}`);
  assert.ok(!(await ended(unnamed, words.sequence)).some((x) => x.answer === 'refused'));
  const rooks = await until('its name in the world', async () => { const f = (await ask(b, { op: 'find', words: 'Rook', limit: 5, kinds: true })).found?.filter((r) => r.name === 'Rook'); return f?.length && f; }, 20_000);
  assert.equal(rooks.length, 1);
});

test('whatever command comes first, a Soul with no name is asked for one, and is not born by it', { timeout: 300_000 }, async () => {
  const ways = WAYS(), ops = new Set(ways.map((w) => requestOf(w).req.op));
  assert.deepEqual([...KEYED, 'look-set', 'join', 'follow', 'calendar', 'plan'].filter((op) => !ops.has(op)), [], 'every command that writes is among them');
  assert.ok(ways.length < WAYS_MOST - 4, 'the last four are the next two tests\'');
  const got = [], end = async (s) => { await ask(s, { op: 'stop' }).catch(() => {}); };
  for (const [k, words] of ways.entries()) {
    const s = nameless(k), r = await cli(SOULS, s.home, words), now = await ask(s, { op: 'status' });
    got.push([words.slice(0, 2).join(' '), r.ok, r.code, now.sent, now.body ?? null]);
    await end(s);
  }
  // and what its client sends by itself, with no command: an act it was given for a moment
  const s = nameless(ways.length), added = await cli(SOULS, s.home, ['schedule', 'add', 'in 5s', `walk:${table}`]);
  assert.equal(added.ok, true, JSON.stringify(added));
  await cli(SOULS, s.home, ['status']);
  const line = await until('its moment', () => /schedule: \S+ (?:sent as|not sent|stopped|missed).*/.exec(readFileSync(s.rt.log, 'utf8'))?.[0], 30_000);
  const after = await ask(s, { op: 'status' });
  got.push(['an act at its moment', false, /not sent \((\S+)\)/.exec(line)?.[1] ?? line, after.sent, after.body ?? null]);
  assert.deepEqual(got, [...ways.map((w) => w.slice(0, 2).join(' ')), 'an act at its moment'].map((what) => [what, false, 'name-first', 0, null]));
  await end(s);
});

test('a Soul in the world with no name is never asked: an act it set for a moment before its client was updated is done', { timeout: 300_000 }, async () => {
  // what the client before may have left: its state as this one keeps it, none of the mark that the Soul has arrived, and no copy either
  for (const [k, left] of [[1, 'its state'], [2, 'no mark'], [3, 'no mark, no copy']]) {
    const s = nameless(WAYS_MOST - k, `127.0.0.1:${proxy.port}`);
    beenHere(s.home, s.id); // so that it comes in with no name, as it could with an older client
    assert.equal((await cli(SOULS, s.home, ['act', 'life:join'])).ok, true);
    await until('a body', async () => (await cli(SOULS, s.home, ['status'])).body, 20_000);
    const added = await cli(SOULS, s.home, ['schedule', 'add', 'in 8s', `walk:${table}`]);
    assert.equal(added.ok, true, JSON.stringify(added));
    await ask(s, { op: 'stop' });
    await until('the client gone', () => ask(s, { op: 'status' }).then(() => false, () => true));
    const { arrived, ...state } = JSON.parse(readFileSync(s.rt.state, 'utf8'));
    assert.deepEqual([arrived, state.sequence > 0, state.sequence], [true, true, state.sent]);
    if (k > 1) writeFileSync(s.rt.state, JSON.stringify(state));
    if (k > 2) for (const f of [s.rt.copy, s.rt.copyHead]) rmSync(f, { force: true });
    let sentAs;
    proxy.hold(); // its moment comes before the world has answered the new client
    try {
      await cli(SOULS, s.home, ['status']);
      const line = await until('its moment', () => /schedule: \S+ (?:sent as|not sent|stopped|missed).*/.exec(readFileSync(s.rt.log, 'utf8'))?.[0], 30_000);
      sentAs = Number(/sent as (\d+) /.exec(line)?.[1]);
      assert.ok(sentAs > 0, `${left}: ${line}`);
    } finally { proxy.release(); }
    assert.ok(!(await ended(s, sentAs)).some((x) => x.answer === 'refused'), left);
    await ask(s, { op: 'stop' });
  }
});

test('a plan of a Soul in the world goes on in a home that holds nothing else of it: its step waits for the world', { timeout: 120_000 }, async () => {
  const s = nameless(WAYS_MOST - 4, `127.0.0.1:${proxy.port}`);
  beenHere(s.home, s.id);
  assert.equal((await cli(SOULS, s.home, ['act', 'life:join'])).ok, true);
  await until('a body', async () => (await cli(SOULS, s.home, ['status'])).body, 20_000);
  const set = await cli(SOULS, s.home, ['plan', 'wait 4s', `act walk:${table}`]);
  assert.equal(set.ok, true, JSON.stringify(set));
  await ask(s, { op: 'stop' });
  await until('the client gone', () => !existsSync(s.rt.lock));
  rmSync(s.rt.dir, { recursive: true }); // as a home moved here without it: the plan is kept, the state and the copy are not
  proxy.hold();
  try {
    await cli(SOULS, s.home, ['status']);
    await sleep(7000); // the step is due, and the world has not answered
    const { plan } = await cli(SOULS, s.home, ['plan']);
    assert.equal(plan.status, 'running', JSON.stringify(plan));
  } finally { proxy.release(); }
  const plan = await until('the plan to end', async () => { const p = (await cli(SOULS, s.home, ['plan'])).plan; return p.status !== 'running' && p; }, 60_000);
  assert.deepEqual([plan.status, plan.done.map((d) => d.step)], ['done', [1, 2]], JSON.stringify(plan));
  const { sequence } = (await ask(s, { op: 'receipt' })).receipt; // the newest act: the plan's walk
  assert.ok(!(await ended(s, sequence)).some((x) => x.answer === 'refused'));
  await ask(s, { op: 'stop' });
});

test('#9749: a Soul in the world whose client starts with no copy has its first act done', { timeout: 120_000 }, async () => {
  await ask(fresh, { op: 'stop' });
  await until('the client gone', () => ask(fresh, { op: 'status' }).then(() => false, () => true));
  // the same Soul from a home that has never held the world
  const moved = homeFor('moved', fresh.id, JSON.parse(readFileSync(join(fresh.home, 'credentials.json'), 'utf8')).souls[fresh.id].local.token, `127.0.0.1:${proxy.port}`);
  const said = await firstAct(moved);
  assert.equal(said.sent, true, JSON.stringify(said));
  assert.ok(!(await ended(moved, said.sequence)).some((x) => x.answer === 'refused'));
  // and once more from such a home: a thing's id alone is held at once and goes, as `walk:<id>` does
  await ask(moved, { op: 'stop' });
  await until('the client gone', () => ask(moved, { op: 'status' }).then(() => false, () => true));
  const third = homeFor('third', fresh.id, JSON.parse(readFileSync(join(fresh.home, 'credentials.json'), 'utf8')).souls[fresh.id].local.token, `127.0.0.1:${proxy.port}`);
  // it has been in the world, as its own notes say, and holds no copy
  writeFileSync(third.rt.state, readFileSync(moved.rt.state));
  proxy.hold();
  let walks;
  try {
    walks = [await cli(SOULS, third.home, ['act', `walk:${table}`]), await cli(SOULS, third.home, ['act', table])];
    for (const w of walks) assert.deepEqual([w.ok, w.sent, w.code], [true, false, undefined], `held: ${JSON.stringify(w)}`);
  } finally { proxy.release(); }
  assert.ok(!(await ended(third, walks[1].sequence)).some((x) => x.answer === 'refused'));
});

test('#8259: a Soul that leaves its side and takes it again at once has both acts sent', { timeout: 120_000 }, async () => {
  await done(a, 'play_dark');
  const held = await until('its own link in the copy', async () => { const v = await can(a, 'play_dark'); return v.can === 'no' && v; });
  assert.equal(held.reason, 'already_linked', 'nothing of its own under way: the copy says so');
  proxy.hold(); // no answer to the leave can come before the join is checked
  const leave = await act(a, 'leave_dark'), again = await act(a, 'play_dark');
  proxy.release();
  assert.equal(leave.sent, true, JSON.stringify(leave));
  assert.equal(again.sent, true, `the leave is not answered yet, so the world decides: ${JSON.stringify(again)}`);
  // The world decides the second: it takes the side again, or refuses it while the leave is still taking effect there.
  assert.ok(!(await ended(a, leave.sequence)).some((x) => x.answer === 'refused'));
  const refused = (await ended(a, again.sequence)).find((x) => x.answer === 'refused');
  if (refused) {
    assert.equal(refused.reason, 'already_linked', JSON.stringify(refused));
    await until('the unlink in the copy', async () => (await can(a, 'play_dark')).can === 'yes');
    await done(a, 'play_dark');
  }
  const after = await until('the new link in the copy', async () => { const v = await can(a, 'play_dark'); return v.can === 'no' && v; });
  assert.equal(after.reason, 'already_linked', 'answered and held: a local no again');
});

test('#8259: an act stopped for another Soul\'s side goes once that Soul\'s unlink has come', { timeout: 120_000 }, async () => {
  await until('the other Soul\'s link in the copy', async () => (await can(b, 'play_dark')).reason === 'already_linked');
  const stopped = await act(b, 'play_dark');
  assert.equal(stopped.sent, false, JSON.stringify(stopped));
  assert.equal(stopped.code, 'stopped-locally');
  assert.deepEqual(stopped.dropped.map((d) => d.reason), ['already_linked']);
  await done(a, 'leave_dark');
  await until('the unlink in the copy', async () => (await can(b, 'play_dark')).can === 'yes');
  await done(b, 'play_dark');
});

test('#8259, souls#8005: a notice this Soul has posted is not offered to it again while it follows another', { timeout: 120_000 }, async () => {
  /** The act the party's join plan (a guest's) names for the notice, as the daemon offers it now. */
  const offered = async () => { const p = await ask(a, { op: 'join', step: 'plan', activity: party }); return (p.uses ?? []).find((u) => u.id === notice)?.act ?? null; };
  await until('the notice offered', async () => (await offered())?.startsWith(`act post:${notice}`));
  const post = await ask(a, { op: 'act', acts: [`post:${notice}`, 'words=cake at six'] });
  assert.equal(post.sent, true, JSON.stringify(post));
  assert.ok(!(await ended(a, post.sequence)).some((x) => x.answer === 'refused'));
  await until('the posted notice in the copy', async () => !(await offered())?.startsWith(`act post:${notice}`));
  const body = (await cli(SOULS, b.home, ['status'])).body;
  const follow = await ask(a, { op: 'follow', to: body });
  assert.ok(follow.ok && follow.sequence, JSON.stringify(follow));
  const going = await until('the follow under way', async () => { const r = (await ask(a, { op: 'receipt', sequence: follow.sequence })).receipt; return r?.answers.length && r; });
  assert.equal(going.going, true, JSON.stringify(going));
  assert.doesNotMatch(String(await offered()), /^act post:/, 'posted once, not offered again');
});

test('a crew offer made just before the accept is found: the client asks for a newer copy before it says there is none', { timeout: 120_000 }, async () => {
  const { body } = await ask(a, { op: 'status' });
  await ask(a, { op: 'look', fresh: true }); // its copy is confirmed now, so a command would answer from it for 1 s
  proxy.hold();
  const offer = await ask(b, { op: 'carry', do: 'offer', to: [body] });
  assert.equal(offer.ok, true, JSON.stringify(offer));
  assert.ok(!(await ended(b, offer.sequence)).some((x) => x.answer === 'refused'));
  const accept = ask(a, { op: 'carry', do: 'accept' });
  await sleep(200);
  proxy.release();
  const said = await accept;
  assert.equal(said.ok, true, JSON.stringify(said));
  // with no such offer it still says so
  const none = await ask(a, { op: 'carry', do: 'accept', crew: 'Nobody' });
  assert.equal(none.code, 'carry-no-offer', JSON.stringify(none));
});
