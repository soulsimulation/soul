// #8373 on a real local world: a thing two Souls use together whose moves wait on the thing itself (the see-saw's
// push-offs on its low end; the frisbee's throws on where the disc is and who stands at the other end), two Souls
// joined to it with the client's one `join`, each with a `next` listener open as a harness keeps one. The world only
// changes the thing's state and links; each Soul's client reads its copy against the entry's forms and hands its
// listener `your move: act <form>:<id>` when a move of its own opens, and `join`'s step names an open move as its own.
// Run with WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build (`node v2/tools/dev/engine-build.mjs` in
// soulsimulation/soulsimulation), or the kit's. Fake minds; its own folder under the OS temp dir; the kit's entries as they are.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-8373-'));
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

const read = (f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'));

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  for (const f of ['play/see_saw', 'play/frisbee']) {
    const entry = JSON.parse(readFileSync(join(KINDS, `${f}.json`), 'utf8'));
    for (const r of Object.values(entry.roles)) delete r.turn; // the kit's frisbee names whose turn it is; here, a game that does not
    writeFileSync(join(entries, `${f.replace('/', '-')}.json`), JSON.stringify(entry));
  }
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

/** `next` reads, as a harness's listener holds one, until a `your move` line is handed or `seconds` pass: those lines. */
async function listen(s, seconds) {
  const until = Date.now() + seconds * 1000, lines = [];
  while (!lines.length && Date.now() < until) {
    const left = Math.max(1, Math.ceil((until - Date.now()) / 1000));
    const r = await request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, seconds: left }, left * 1000 + 10_000);
    lines.push(...(r.lines ?? []).filter((l) => l.what === 'your-move'));
  }
  return { at: Date.now(), lines };
}
/** Drains what is queued for a listener now, so a later read sees only what comes after. */
const drain = (s) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000);
/** The thing's state field as the world holds it, by its value's name (an enum by its index or its name). */
const fieldOf = (thing, g) => {
  const f = cli(GOD, god.home, ['describe', thing]).fields ?? {}, v = f[g.field] ?? f[String(g.n)], values = read(g.entry).state[g.field].values;
  return typeof v === 'number' ? values[v] : v === undefined ? undefined : String(v).replace(/^[^:]*:/, '');
};

for (const g of [
  // the see-saw: one role, rider, of two places (a plain join takes a free one); both ends held, end_1 low; each rider's push is open by turns as the low end changes
  // (the entry lets either rider push off the low end, so each push opens the other push to both)
  { kind: 'eden:see_saw', entry: 'play/see_saw.json', title: 'See saw', at: '8,0,8', field: 'low_end', n: 28, places: [null, null],
    // [who moves, its form, the field after it, the other's move that opens, the mover's own that opens]
    steps: [[0, 'push_off_end_1', 'end_2', 'push_off_end_2', 'push_off_end_2'], [1, 'push_off_end_2', 'end_1', 'push_off_end_1', 'push_off_end_1']], open: ['push_off_end_1', 'push_off_end_1'] },
  // the frisbee: the disc starts at end_a; the thrower at end_a has its throw to end_b, the catcher none until it lands
  { kind: 'eden:frisbee', entry: 'play/frisbee.json', title: 'Frisbee', at: '6,0,-10', field: 'disc', n: 28, places: ['end_a', 'end_b'],
    steps: [[0, 'throw_from_end_a_to_end_b', 'end_b', 'throw_from_end_b_to_end_a', null], [1, 'throw_from_end_b_to_end_a', 'end_a', 'throw_from_end_a_to_end_b', null]], open: ['throw_from_end_a_to_end_b', null] },
]) {
  test(`#8373: at the ${g.title.toLowerCase()}, each Soul is told its open move in the entry's order, and a move made opens the next`, async () => {
    const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
    assert.equal(cli(GOD, god.home, ['place', g.kind, '--in', ground.id, '--at', g.at, '--title', g.title]).ok, true);
    const thing = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === g.title)?.id);
    for (const s of [a, b]) await waitFor(() => knows(s, thing), 20_000);
    const souls = [a, b];
    for (const s of souls) await drain(s);
    // the first joins alone: nothing of its own is open yet (its step is to talk or wait), and it is told it is woken when one opens
    const first = cli(SOULS, a.home, ['join', thing, ...(g.places[0] ? [g.places[0]] : [])]);
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.move, undefined, JSON.stringify(first));
    assert.notEqual(first.step, 'move');
    assert.match(first.next, /wakes you with "your move" when one opens/);
    // the second takes the other place: its own move, if one is open, is its step; the first's listener is handed its own
    const second = cli(SOULS, b.home, ['join', thing, ...(g.places[1] ? [g.places[1]] : [])]);
    assert.equal(second.ok, true, JSON.stringify(second));
    if (g.open[1]) assert.equal(second.move, `act ${g.open[1]}:${thing}`, JSON.stringify(second));
    else assert.equal(second.move, undefined, JSON.stringify(second));
    const w0 = await listen(a, 20); // the line is kept for the listener from when it came
    console.log(`${g.title}: a was handed ${JSON.stringify(w0.lines)}`);
    assert.equal(w0.lines.length, 1, 'the first is woken once the other place is taken');
    assert.equal(w0.lines[0].activity, thing);
    assert.equal(w0.lines[0].try, `your move: \`act ${g.open[0]}:${thing}\``);
    for (const s of souls) await drain(s);
    // each move changes the thing; the other is woken with the move that opened for it, the mover with nothing new
    for (const [k, form, after, opens, own] of g.steps) {
      const mover = souls[k], other = souls[1 - k];
      const wake = listen(other, 20), quiet = listen(mover, 4);
      const sent = cli(SOULS, mover.home, ['act', `${form}:${thing}`, '--wait']);
      assert.equal(sent.ok, true, JSON.stringify(sent));
      const [w, q] = await Promise.all([wake, quiet]);
      console.log(`${g.title}: after ${form}: ${other.name} was handed ${JSON.stringify(w.lines)}`);
      assert.equal(await waitFor(() => fieldOf(thing, g) === after && after), after, `${g.field} is ${after} after ${form}`);
      assert.equal(w.lines.length, 1, `${other.name} is woken`);
      assert.equal(w.lines[0].try, `your move: \`act ${opens}:${thing}\``);
      if (own) assert.deepEqual(q.lines.map((l) => l.try), [`your move: \`act ${own}:${thing}\``], `${mover.name} is told the push that opened for it too`);
      else assert.deepEqual(q.lines, [], `${mover.name} is not woken by its own move`);
    }
    for (const s of souls) { const l = cli(SOULS, s.home, ['leave', thing]); assert.equal(l.ok, true, JSON.stringify(l)); }
  });
}
