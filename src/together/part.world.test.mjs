// souls#7120 on a real local world: a dance floor (the kit's `eden:dance_floor`, whose dancer's part is `dance` while
// `playing` is true), two Souls and a creator, served by `worldd serve` behind the real gateway. One Soul plays the
// deck, the other joins the dance with the client's one `join` and sends nothing more: the world dances it
// (soulsimulation/soulsimulation#6482). When the music stops, its dance ends and no other starts. Read from the world's public
// stream, as the page reads it: each form run of the dancer's body, when it started and ended.
// Run with a world that keeps a role's part (soulsimulation/soulsimulation#6482): WORLDD, GATEWAYD and TESTWORLD naming that
// build (`cargo build -p worldd -p gatewayd -p testworld --locked` in soulsimulation/soulsimulation' v2/). A world without it
// never dances the joined Soul, and this test says so. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { decode, idText } from '../brief/copy.mjs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-7120-'));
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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

/** The world's public stream as the page plays it (replica's StreamPlayer): every named event, `{name, fields, at}`. */
let wasm = null;
async function streamEvents() {
  const wire = wasm ??= await import(pathToFileURL(join(PKG, 'replica.js')).href).then((w) => (w.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) }), w));
  const pointers = (f) => readdirSync(f, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? pointers(join(f, d.name)) : d.name === 'pointer' && f.endsWith('everyone') ? [f] : []));
  const text = (v) => (typeof v === 'string' ? v : Buffer.from(v).toString('utf8'));
  for (const stream of pointers(join(folder, 'views'))) {
    const pointer = decode(readFileSync(join(stream, 'pointer')));
    if (!pointer.has(1)) continue;
    let headers = stream;
    while (!existsSync(join(headers, 'headers')) && headers !== dirname(headers)) headers = dirname(headers);
    const header = readFileSync(join(headers, 'headers', Buffer.from(pointer.get(3)).toString('hex')));
    const generation = pointer.get(8);
    const parts = generation === undefined ? stream : join(stream, 'g', Buffer.from(generation).toString('hex'));
    // soul#425: a generation the kit's own world begins is of baseline format 3 (key 1; soulsimulation/soulsimulation
    // #8957, the digest bucketed by id), and the kit's player reads it
    if (generation !== undefined) assert.equal(decode(readFileSync(join(parts, 'baseline'))).get(1), 3, 'a format-3 baseline');
    const player = generation === undefined ? new wire.StreamPlayer(header) : wire.StreamPlayer.fromBaseline(header, readFileSync(join(parts, 'baseline')));
    const out = [];
    try {
      for (let n = Number(player.next()); n <= pointer.get(1); n++) {
        player.play(readFileSync(join(parts, String(n))));
        for (const e of decode(player.events())) out.push({ name: text(e.get(1)), fields: e.get(2), at: Number(e.get(4)) });
      }
    } finally { player.free(); }
    return out;
  }
  throw new Error(`no public stream under ${join(folder, 'views')}`);
}

/** Each form run of `body` in the stream: `{run, started, ended?, moves}` (world µs; `moves`: its move records' count). */
function runsOf(events, body) {
  const runs = new Map(), id = (v) => (Array.isArray(v) ? idText(v) : v instanceof Map ? null : String(v));
  for (const e of events) {
    const f = e.fields instanceof Map ? e.fields : new Map(Object.entries(e.fields ?? {}).map(([k, v]) => [Number(k), v]));
    if (!/^souls:form-(started|ended|move)$/.test(e.name) || id(f.get(2)) !== body) continue;
    const k = Number(f.get(1));
    if (e.name === 'souls:form-started') runs.set(k, { run: k, started: e.at, moves: 0 });
    else if (e.name === 'souls:form-move' && runs.has(k)) runs.get(k).moves++;
    else if (runs.has(k)) runs.get(k).ended = e.at;
  }
  return [...runs.values()];
}

let dj, dancer, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'together-dance_floor.json'), readFileSync(join(KINDS, 'together/dance_floor.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  dj = { home: homeFor('dj', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  dancer = { home: homeFor('dancer', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [dj, dancer, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [dj, dancer]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#7120: a Soul joined with the client\'s one join dances while the music plays and stops when it stops', async () => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', 'eden:dance_floor', '--in', ground.id, '--at', '9,0,9', '--title', 'Floor']).ok, true);
  const floor = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === 'Floor')?.id);
  for (const s of [dj, dancer]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
  await waitFor(() => cli(SOULS, dancer.home, ['look']).to_join, 20_000);

  // The deck: the music is on.
  const deck = cli(SOULS, dj.home, ['join', floor, 'dj']);
  assert.equal(deck.ok, true, JSON.stringify(deck));
  // The dance: the client's one join, and the answer says the world keeps the part.
  const joined = cli(SOULS, dancer.home, ['join', floor]);
  assert.equal(joined.ok, true, JSON.stringify(joined));
  assert.deepEqual([joined.role, joined.part?.act, joined.part?.by, joined.part?.now], ['dancer', 'dance', 'the world', true], JSON.stringify(joined));
  const joinedAt = Date.now();

  // The world has the dancer dancing: a run of its body that starts after the join's own and is still going. The
  // join's own run (the kind's join_the_dance: the walk and its steps, 19.6 s) is the one that has ended; the stream
  // can show it still going for a moment after the client's `join` has answered, and it is never taken for the dance
  // (soulsimulation/soulsimulation#8607).
  const going = await waitFor(async () => {
    const ev = await streamEvents(), runs = runsOf(ev, dancer.body);
    const join = runs.findLast((r) => r.ended !== undefined);
    const now = join ? runs.filter((r) => r.ended === undefined && r.started >= join.ended) : [];
    return now.length ? { runs, now } : null;
  }, 30_000);
  console.log(`dancing: ${JSON.stringify(going.now)}`);
  await sleep(Math.max(0, 3000 - (Date.now() - joinedAt)));

  // The deck's runs so far: the walk to the deck and the world's play_music. The two that come after are the player's
  // own, `stop_the_music` and `stop_playing`; play_music is never one of them (soulsimulation/soulsimulation#8607).
  const deckBefore = new Set(runsOf(await streamEvents(), dj.body).map((r) => r.run));
  // The music stops: the dance ends, and none starts again while it is off.
  const off = cli(SOULS, dj.home, ['act', `stop_the_music:${floor}`]);
  assert.equal(off.ok, true, JSON.stringify(off));
  await sleep(6000);
  // The deck's player then steps off (`stop_playing`): its run in the stream shows the stream covers the 6 s between.
  const offDeck = cli(SOULS, dj.home, ['act', `stop_playing:${floor}`]);
  assert.equal(offDeck.ok, true, JSON.stringify(offDeck));
  const { ev, stop, steppedOff } = await waitFor(async () => {
    const all = await streamEvents(), deck = runsOf(all, dj.body);
    const [s, o] = deck.slice(-2);
    return o && !deckBefore.has(s.run) && !deckBefore.has(o.run) && o.started - s.started >= 5_000_000 ? { ev: all, stop: s, steppedOff: o } : null;
  }, 20_000);
  // The music stops as the deck's `stop_the_music` run starts: no steps, its effect at once.
  const musicOff = { at: stop.started }, runs = runsOf(ev, dancer.body);
  console.log(`music off at ${musicOff.at}; stepped off the deck at ${steppedOff.started}; the dancer's runs: ${JSON.stringify(runs)}`);
  for (const r of runs.filter((x) => x.started < musicOff.at)) {
    assert.ok(r.ended !== undefined && r.ended - musicOff.at <= 2_000_000, `run ${r.run} ended within 2 s of the music's end: ${JSON.stringify(r)}`);
  }
  assert.deepEqual(runs.filter((x) => x.started >= musicOff.at), [], `no run starts while the music is off (${(steppedOff.started - musicOff.at) / 1e6} s watched)`);
});
