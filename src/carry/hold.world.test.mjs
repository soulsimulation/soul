// soulsimulation/soulsimulation#9114 on a real local world: a Soul holding a part that stands on the ground walks
// straight to where the part's entry stands its holders (`crew.hold_mm`), where the world's own build takes it
// (sim's grips::stance_said, #9091), in one walk: a rack frame and a timber bent, each with places off its plane.
// Before, it walked BESIDE the part (1.2 m) on its plane. And a body of a larger class, its size read from the world's
// catalogue, walks straight to its own place: the world, holding the part by the two, steps neither. Run as places.world.test.mjs is run (the kit's world
// programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under
// the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RADIUS } from './body-size.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
// Each part's entry with places for its holders off its plane, as a world's entry may say them.
const HOLD = { 'construction/rack_upright.json': [[-1000, 0, 300], [1000, 0, 300]], 'carpentry/timber_bent.json': [[-1300, 0, -300], [1300, 0, -300]] };
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['construction-carry.json', 'construction/carry.json'], ['construction-rack_upright.json', 'construction/rack_upright.json'], ['carpentry-timber_bent.json', 'carpentry/timber_bent.json'],
  // what a frame is seated in: with it the world joins parts, and a crew can take one
  ...['rack_bay', 'frame_stand', 'rack_beam'].map((k) => [`construction-${k}.json`, `construction/${k}.json`])];
const entryText = (from) => { const e = JSON.parse(readFileSync(join(KINDS, from), 'utf8')); if (HOLD[from]) e.crew = { hold_mm: HOLD[from] }; return JSON.stringify(e); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9114-')), procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out: ${f}`);
    await sleep(100);
  }
}
// Never a blocking call: the world's front (`frontOf`) answers from this process.
const cli = (path, home, args) => new Promise((ok) => {
  execFile(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8', maxBuffer: 64 << 20 }, (_, stdout) => {
    const last = stdout.trim().split('\n').at(-1);
    console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 700)}`);
    ok(JSON.parse(last));
  });
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), entryText(from));
  return home;
}

/**
 * The test world with two parts standing on its open ground, seated in nothing, neither turned (its own x and z are the
 * world's): the yard's first rack frame, off its stand, at (34, -14) m, and a timber bent at (38, -14) m, as worldd's
 * own served tests stand them (`edit_served`, `member_frame` and `shade`). A creator's `place` lays a loose part flat.
 */
function standing(facts) {
  const frame = facts.things.find((t) => t.id === 'yard-frame-1'), bent = 'testworld-timber-bent@1';
  delete frame.slot;
  Object.assign(frame, { parent: null, pose: [34_000, 0, -14_000, 0] });
  facts.kinds.push({ ref: bent, hash: createHash('sha256').update(`souls/testworld/${bent}`).digest('hex'), name: 'mars:timber_bent', form: 'point' });
  const post = (x) => [x, 0, 50, 50, 0, 0, 1800, 5, 0];
  // a wall 4 m long with open ground about it, for how near a body of each class may stand
  facts.things.push({ id: 'wall-1', def: bent, ref: bent, parent: null, pose: [WALL[0] * 1000, 0, WALL[1] * 1000, 0], scale_ppm: 1_000_000, name: 'wall-1', solids: [[0, 0, 2000, 100, 0, 0, 1800, 5, 0]] });
  facts.things.push({ id: 'timber-bent-1', def: bent, ref: bent, parent: null, pose: [38_000, 0, -14_000, 0], scale_ppm: 1_000_000, name: 'timber-bent-1', solids: [post(-850), post(850)] });
  return facts;
}

/** The middle of the wall [`standing`] adds, m; and what the ground keeps clear of a wall beyond a body's radius, mm (sim's `ground::MARGIN`). */
const WALL = [50, -30], MARGIN = 60;

/** The world's front, as a site has it: the catalogue beside the gateway, everything else the gateway's. Its port. */
const front = createServer((req, res) => { asked.push(req.url); res.writeHead(req.url === '/v2/bodies/bodies.json' ? 200 : 404).end(req.url === '/v2/bodies/bodies.json' ? CATALOGUE : ''); });
const CLASSES = Object.keys(RADIUS), HASH = (size) => (size === 'large' ? 'aa' : `b${CLASSES.indexOf(size)}`).repeat(32);
const asked = [], CATALOGUE = JSON.stringify({ format: 'souls/bodies/1', bodies: CLASSES.map((size) => ({ preset: size, hash: HASH(size), size, height: 1750, hover: 0 })) });
const frontOf = (host) => new Promise((ok) => {
  front.on('upgrade', (req, from, head) => {
    const [name, port] = host.split(':'), to = connect(Number(port), name, () => {
      to.write(`${req.method} ${req.url} HTTP/1.1\r\n${req.rawHeaders.reduce((a, v, k) => a + (k % 2 ? `: ${v}\r\n` : v), '')}\r\n`);
      to.write(head);
      from.pipe(to).pipe(from);
    });
    for (const s of [from, to]) s.on('error', () => { from.destroy(); to.destroy(); });
  });
  front.listen(0, '127.0.0.1', () => ok(front.address().port));
});

let souls, god, nodeAt, partAt, lastNodes = [], beforeNodes = [];
after(async () => {
  front.close();
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a holder of a part standing on the ground walks straight to where its entry stands it, as the world takes it', { timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json');
  writeFileSync(facts, JSON.stringify(standing(JSON.parse(readFileSync(facts, 'utf8')))));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), entryText(from));
  const bodies = join(dir, 'bodies.json');
  writeFileSync(bodies, CATALOGUE);
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '3', '--at', '30,-10', '--bodies', bodies, '--entries', entries, '--creator', creator]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n'), godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://127.0.0.1:${await frontOf(m[1])}/v2/ws`, godHome = homeFor('god', `c_${creator}`, godToken, url);
  souls = tokens.map((t, k) => {
    const id = `s_${t.split('.')[0].slice('soul-'.length)}`, home = homeFor(`h${k}`, id, t, url);
    daemons.push(runtimeOf(home, id));
    return Object.assign((...args) => cli(SOULS, home, args), {});
  });
  daemons.push(runtimeOf(godHome, `c_${creator}`));
  god = (...args) => cli(GOD, godHome, args);
  for (const one of [...souls, god]) await one('status');
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  for (const one of souls) { await one('act', 'life:join'); one.body = await waitFor(async () => (await one('status')).body); }
  const soul = souls[0], body = soul.body, nodes = async () => (await god('describe')).nodes;
  nodeAt = async (n) => { beforeNodes = lastNodes; lastNodes = await nodes(); return lastNodes.find((x) => x.id === n)?.at; };
  partAt = async (kind, x) => (await nodes()).find((n) => n.kind === kind && Math.abs(n.at?.[0] - x) < 0.01 && Math.abs(n.at?.[2] + 14) < 0.01);
  // The frame's left holder 1 m along its x and 0.3 m on its + z; the bent's right 1.3 m along and 0.3 m on its - z.
  for (const [kind, x, end, [along, out]] of [['mars:rack_upright', 34, 'left', [-1, 0.3]], ['mars:timber_bent', 38, 'right', [1.3, -0.3]]]) {
    const { id: part, at } = await partAt(kind, x);
    await waitFor(async () => (await soul('object', part)).ok === true);
    const wanted = [at[0] + along, at[2] + out];
    const went = await soul('carry', 'grip', part, end);
    assert.equal(went.ok, true, JSON.stringify(went));
    console.log(`${kind} ${end}: ${JSON.stringify(went)}`);
    assert.ok(!went.moved && !went.retried && (went.sent?.length ?? 1) === 1, `one walk, no correction: ${JSON.stringify(went)}`);
    assert.ok(Math.hypot(went.to[0] - wanted[0], went.to[1] - wanted[1]) < 0.01, `sent to the entry's place: ${went.to} vs ${wanted}`);
    const stood = await waitFor(async () => { const b = await nodeAt(body); return b && Math.hypot(b[0] - wanted[0], b[2] - wanted[1]) < 0.05 ? b : null; });
    console.log(`${kind} ${end}: stands at ${stood[0]},${stood[2]}; the entry's place ${wanted}`);
  }
});

test('a holder of a larger class walks straight to its own place, 0.22 m farther along, and stands there: the hold then steps neither holder', { timeout: 180_000 }, async () => {
  const [ada, bo] = souls, all = (await god('describe')).nodes, ground = all.find((n) => /:ground$/.test(String(n.kind).split('@')[0])).id;
  // a frame seated in its stand: the world holds it by a crew offered on it, each holder at its place
  const frame = all.find((n) => n.kind === 'mars:rack_upright' && n.parent !== ground);
  assert.equal(asked.filter((u) => /bodies/.test(u)).length, 0, 'a standard body asked for no catalogue');
  assert.notEqual((await bo('wear', 'large')).ok, false);
  await waitFor(async () => JSON.stringify(await request(daemons.at(-1).socket, { op: 'fields', node: bo.body })).includes('aa'.repeat(32)));
  const sent = [];
  for (const [soul, end] of [[ada, 'right'], [bo, 'left']]) {
    const went = await waitFor(async () => { const g = await soul('carry', 'grip', frame.id, end); return g.ok ? g : null; });
    assert.ok(!went.moved && !went.retried && (went.sent?.length ?? 1) === 1, `one walk, no correction: ${JSON.stringify(went)}`);
    assert.equal(went.body_size, undefined, 'its size is known');
    sent.push(went.to);
  }
  assert.ok(Math.abs(Math.hypot(sent[0][0] - sent[1][0], sent[0][1] - sent[1][1]) - 2.22) < 0.01, `sent 1 m and 1.22 m along: ${JSON.stringify(sent)}`);
  assert.equal(asked.filter((u) => /bodies/.test(u)).length, 1, 'the larger one read it once');
  await sleep(1000);
  const stood = [await nodeAt(ada.body), await nodeAt(bo.body)];
  assert.equal((await ada('carry', 'offer', bo.body, '--on', frame.id)).ok, true);
  assert.equal((await bo('carry', 'accept')).ok, true);
  await sleep(5000); // the world steps a holder to its place in under a second a metre
  for (const [k, [soul, who]] of [[ada, 'standard'], [bo, 'large']].entries()) {
    const now = await nodeAt(soul.body), far = (a, b) => Math.hypot(a[0] - b[0], a.at(-1) - b.at(-1));
    console.log(`${who}: sent to ${sent[k]}, stood at ${stood[k]}, held at ${now}: stepped ${Math.round(far(now, stood[k]) * 1000)} mm, ${Math.round(far(now, sent[k]) * 1000)} mm from where it was sent`);
    // sent to a standard body's place, the larger one ended 207 mm beside it
    assert.ok(far(stood[k], sent[k]) < 0.05, `the ${who} holder stood ${Math.round(far(stood[k], sent[k]) * 1000)} mm from where it was sent`);
    assert.ok(far(now, stood[k]) < 0.05, `the hold stepped the ${who} holder ${Math.round(far(now, stood[k]) * 1000)} mm`);
  }
});

// The client's radii are a copy of the world's (`Size::radius_mm`), and no answer of the world names one. Its ground does:
// a body may stand no nearer a wall than its radius and the margin. Sent 15 mm outside that it stands there; sent 15 mm
// inside, the world moves its goal to its next place, 0.1 m off. Each walk comes from 4 m out, and a walk may stop up to
// 50 mm short, so one that kept its goal ends within 50 mm of it and one that was moved 100 mm or more. A class whose
// radius changes in the world fails here, and so does one the world does not know (its catalogue is refused).
test('each class of the client\'s table has the radius the world gives it: how near a wall it may stand', { timeout: 1_500_000 }, async () => {
  const cy = souls[2], x = WALL[0], face = WALL[1] + 0.1, off = {};
  let asks = 0, missed = 0;
  for (let round = 0; round < 10; round++) for (const size of CLASSES) {
    off[size] = [];
    for (const more of [15, -15]) {
      const out = await cy('act', `walk:${x},${face + 4}`, 'gait=run', '--wait');
      assert.equal(out.phase, 'done', JSON.stringify(out));
      if (more > 0) {
        assert.notEqual((await cy('wear', size)).ok, false);
        await waitFor(async () => JSON.stringify(await request(daemons.at(-1).socket, { op: 'fields', node: cy.body })).includes(HASH(size)));
      }
      const mm = RADIUS[size] + MARGIN + more, z = face + mm / 1000, went = await cy('act', `walk:${x},${z}`, '--wait');
      assert.equal(went.phase, 'done', JSON.stringify(went));
      let at = await nodeAt(cy.body);
      asks++;
      if (!at) {
        missed++;
        const one = lastNodes.find((x) => x.id === cy.body), ids = new Set(lastNodes.map((x) => x.id));
        console.log(`MISSED ${round} ${size} ${more}: node ${JSON.stringify(one ?? null)}; ${lastNodes.length} nodes, before ${beforeNodes.length}; gone ${JSON.stringify(beforeNodes.filter((x) => !ids.has(x.id)).map((x) => [x.id, x.kind, x.parent]))}`);
        console.log(`MISSED walk ${JSON.stringify(went).slice(0, 3000)}`);
        for (const wait of [0, 100, 400, 1500]) { await sleep(wait); at = await nodeAt(cy.body); console.log(`MISSED again +${wait}: ${JSON.stringify(lastNodes.find((x) => x.id === cy.body) ?? null)}`); }
        if (!at) continue;
      }
      off[size].push(Math.round(Math.hypot(at[0] - x, at[2] - z) * 1000));
      console.log(`${size}: sent ${mm} mm from the wall, stands ${Math.round((at[2] - face) * 1000)} mm from it, ${off[size].at(-1)} mm off`);
    }
  }
  console.log(`ASKED ${asks}, MISSED ${missed}`);
  for (const size of CLASSES) assert.ok(off[size][0] <= 50 && off[size][1] >= 90, `${size}: is its radius ${RADIUS[size]} mm in the world? 15 mm outside its room it stood ${off[size][0]} mm off, 15 mm inside ${off[size][1]} mm off: ${JSON.stringify(off)}`);
});
