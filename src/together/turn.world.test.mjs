// souls#7921 on a real local world: a turn-taking game whose entry says each side's turn (`roles.<role>.turn`), two
// Souls joined to it with the client's one `join`, each with a `next` listener open as a harness keeps one. When a
// side's turn comes, the world only changes the field; that side's client reads it from its copy and hands its
// listener a `your turn` line within a second, with the side's own acts; the other side's listener is handed nothing.
// Run for checkers (field and value) and chess (the field alone, its values the sides' names; its moves a code hatch).
// Run with a world whose entry format has the role's turn (soulsimulation/soulsimulation#7921): WORLDD, GATEWAYD and TESTWORLD
// naming that build (`node v2/tools/dev/engine-build.mjs` in soulsimulation/soulsimulation). Fake minds; its own folder under
// the OS temp dir. The entries are the kit's, with the turns the world's own entries now declare.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-7921-'));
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

/** The kit's game entries with each side's turn, as soulsimulation/soulsimulation#7921 writes them: chess by the field alone,
 *  checkers by field and value (and a leave of its own for each side, so each side is a role a Soul joins). */
const read = (f) => JSON.parse(readFileSync(join(KINDS, f), 'utf8'));
function chessEntry() {
  const e = read('games/chess_table.json');
  for (const side of ['white', 'black']) e.roles[side].turn = { field: 'turn' };
  return e;
}
function checkersEntry() {
  const e = read('games/checkers_table.json'), place = { in: 'here', within_mm: 1500 };
  for (const side of ['dark', 'light']) {
    e.forms[`leave_${side}`] = { who: { link: side }, starts: 'act', needs: [], steps: [],
      effects: [{ change: 'unlink', link: side, from: 'actor', event: `left_${side}` }, { change: 'set', field: 'phase', to: 'waiting', event: 'game_over' }] };
  }
  e.roles = { dark: { need: 'required', open: true, turn: { field: 'turn', is: 'dark' }, places: place }, light: { need: 'required', open: true, turn: { field: 'turn', is: 'light' }, places: place } };
  return e;
}

let a, b, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'games-checkers_table.json'), JSON.stringify(checkersEntry()));
  writeFileSync(join(entries, 'games-chess_table.json'), JSON.stringify(chessEntry()));
  copyFileSync(join(KINDS, 'games/chess_move.wasm'), join(entries, 'chess_move.wasm'));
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
  .then((r) => ({ at: Date.now(), lines: (r.lines ?? []).filter((l) => l.what === 'your-turn') }));
/** Drains what is queued for a listener now (the joins' own news), so a later read sees only what comes after. */
const drain = (s) => request(s.rt.socket, { op: 'next', listener: `w-${s.name}`, start: true, take: true, now: true, seconds: 0 }, 15_000);

for (const g of [
  { kind: 'eden:checkers_table', title: 'Checkers', at: '8,0,8', sides: ['dark', 'light'], move: (side) => [`move_${side}`], over: [] },
  // a chess side leaves only once the game is over: white resigns first
  { kind: 'eden:chess_table', title: 'Chess', at: '2,0,8', sides: ['white', 'black'], over: ['resign_white'],
    // e2-e4, e7-e5, g1-f3, b8-c6 (squares 0 a1 to 63 h8)
    move: (side, k) => [`move_${side}`, ...[['from=12', 'to=28'], ['from=52', 'to=36'], ['from=6', 'to=21'], ['from=57', 'to=42']][k], 'promotion=0'] },
]) {
  test(`souls#7921: at the ${g.title.toLowerCase()} table, the side whose turn comes is woken within a second with "your turn", and the other is not`, async () => {
    const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
    assert.equal(cli(GOD, god.home, ['place', g.kind, '--in', ground.id, '--at', g.at, '--title', g.title]).ok, true);
    const table = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === g.title)?.id);
    for (const s of [a, b]) await waitFor(() => knows(s, table), 20_000);
    const [one, two] = g.sides, side = new Map([[a, one], [b, two]]);
    for (const s of [a, b]) {
      const j = cli(SOULS, s.home, ['join', table, side.get(s)]);
      assert.equal(j.ok, true, JSON.stringify(j));
      assert.equal(j.role, side.get(s));
      assert.match(j.yours, new RegExp(`move_${side.get(s)}`), 'the join answer names its own acts');
      // nobody's turn before the game begins: its moves need it under way
      assert.match(j.turn, new RegExp(`^it is not your turn yet; nobody's turn until \`act begin:${table}\` is sent`), JSON.stringify(j));
      // the join that holds the last side is told to begin the game
      if (s === b) assert.match(j.next, new RegExp(`every side is held and the game has not begun: begin it now, \`act begin:${table}\``), JSON.stringify(j));
    }
    for (const s of [a, b]) await drain(s);

    // b begins the game: it is now a's side's turn; a's listener is handed it, b's nothing
    let waking = a, resting = b;
    const begun = cli(SOULS, b.home, ['act', `begin:${table}`, '--wait']);
    assert.equal(begun.ok, true, JSON.stringify(begun));
    for (let k = 0; k < 4; k++) {
      const wake = listen(waking, 20), quiet = listen(resting, 3);
      const changedAt = Date.now();
      const [w, q] = await Promise.all([wake, quiet]);
      console.log(`${side.get(waking)}'s turn: handed after ${w.at - changedAt} ms: ${JSON.stringify(w.lines)}`);
      assert.equal(w.lines.length, 1, `${side.get(waking)} is woken`);
      assert.ok(w.at - changedAt <= 1000, `woken within a second of the act that made it its turn: ${w.at - changedAt} ms`);
      assert.equal(w.lines[0].activity, table);
      assert.equal(w.lines[0].role, side.get(waking));
      assert.match(w.lines[0].yours, new RegExp(`move_${side.get(waking)}`));
      assert.match(w.lines[0].try, /^your turn: send one of yours/);
      assert.deepEqual(q.lines, [], `${side.get(resting)} is not woken on the other side's turn`);
      // its look says so too
      const line = cli(SOULS, waking.home, ['look']).to_join?.find((l) => l.startsWith(`you are the ${side.get(waking)}`));
      assert.match(line ?? '', /; your turn: send one of yours now/);
      // the side whose turn it is moves; the turn passes
      const [verb, ...args] = g.move(side.get(waking), k);
      const moved = cli(SOULS, waking.home, ['act', `${verb}:${table}`, ...args, '--wait']);
      assert.equal(moved.ok, true, JSON.stringify(moved));
      [waking, resting] = [resting, waking];
    }
    // the game ends as its entry ends it, and each side leaves by its own leave, so the next game's sides are free
    for (const verb of g.over) assert.equal(cli(SOULS, a.home, ['act', `${verb}:${table}`, '--wait']).ok, true);
    for (const s of [a, b]) { const l = cli(SOULS, s.home, ['leave', table]); assert.equal(l.ok, true, JSON.stringify(l)); }
  });
}
