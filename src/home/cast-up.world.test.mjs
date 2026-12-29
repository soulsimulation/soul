// K60 (soulsimulation/soulsimulation#6212), on a real local world with no mind: `cast up picnic` brings five Souls into one
// fresh home from one command. The world is N2's test world seeded with a small body catalogue (the example cast's
// five presets) and served (`worldd seed`, `worldd serve`), behind the gateway (`gatewayd`) and the directory with the
// dev sign-in (`directoryd --test-sign-in`), all on loopback: the local world's own pairing, approved by its test
// person. Each Soul is paired, joins, wears its body, gets its SOUL.md, and the cast goes into director/NOTES.md. The
// second run keeps everything and pairs nothing. WORLDD, GATEWAYD, DIRECTORYD, TESTWORLD and SOULS_REPLICA_PKG name a
// build (a souls checkout's engine build); the catalogue's hashes stand for models no page draws here.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createSite } from 'node:http';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from './home.mjs';
import { EXAMPLES } from './cast-up.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-k60-'));
const folder = join(dir, 'home'), home = join(folder, '.souls');
const procs = [];
let url;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-400)}`)) : ok({ p, code: c, out })));
  });
}
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
/** The world's front, as a site has it: the catalogue beside the gateway, everything else the gateway's. Its port. */
const site = createSite((req, res) => { const has = req.url === '/v2/bodies/bodies.json'; res.writeHead(has ? 200 : 404).end(has ? readFileSync(join(dir, 'bodies.json')) : ''); });
const siteOf = (gateway) => new Promise((ok) => {
  site.on('upgrade', (req, from, head) => {
    const to = connect(gateway, '127.0.0.1', () => {
      to.write(`${req.method} ${req.url} HTTP/1.1\r\n${req.rawHeaders.reduce((a, v, k) => a + (k % 2 ? `: ${v}\r\n` : v), '')}\r\n`);
      to.write(head);
      from.pipe(to).pipe(from);
    });
    for (const s of [from, to]) s.on('error', () => { from.destroy(); to.destroy(); });
  });
  site.listen(0, '127.0.0.1', () => ok(site.address().port));
});
const cli = (...args) => new Promise((ok) => {
  const t0 = Date.now();
  execFile(process.execPath, [SOULS, ...args], { cwd: folder, timeout: 600_000, env: { PATH: process.env.PATH, HOME: process.env.HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' } },
    (e, stdout, stderr) => ok({ code: e?.code ?? 0, answer: JSON.parse(stdout.trim().split('\n').at(-1)), stderr, ms: Date.now() - t0 }));
});
const config = () => JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));

before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '3', '--out', dir]);
  // The example cast's bodies, each a preset of the world's catalogue (`souls/bodies/1`).
  const bodies = join(dir, 'bodies.json');
  writeFileSync(bodies, JSON.stringify({ format: 'souls/bodies/1', bodies: EXAMPLES.picnic.souls.map((s, k) => ({
    preset: s.body, hash: (k + 1).toString(16).padStart(2, '0').repeat(32), size: 'medium', height: 1500, hover: 0 })) }));
  const world = join(dir, 'world');
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t3.facts.json'), '--dir', world, '--souls', '0', '--at', '0,0', '--bodies', bodies]);
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const gw = await freePort();
  await run(bin('gatewayd'), ['--listen', `127.0.0.1:${gw}`, '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'),
    '--build', `1220${'ab'.repeat(32)}`], /listening (\S+)\n/);
  const { m } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'),
    '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens')], /listening on (\S+)\n/);
  url = `http://${m[1]}/local?gateway=ws://127.0.0.1:${await siteOf(gw)}/v2/ws`;
  mkdirSync(folder, { recursive: true });
});

after(async () => {
  for (const id of Object.keys((() => { try { return config().souls ?? {}; } catch { return {}; } })())) await request(runtimeOf(home, id).socket, { op: 'stop' }, 2000).catch(() => {});
  for (const p of procs) if (p.exitCode === null) p.kill('SIGTERM');
  site.close();
  site.closeAllConnections();
  await sleep(500);
  rmSync(dir, { recursive: true, force: true }); // this test's own temporary folder
});

test('cast up picnic: five Souls paired by the local world, joined, each in its own body, SOUL.md and notes written', async () => {
  const { code, answer, ms } = await cli('cast', 'up', 'picnic', '--world', url, '--owner', 'castowner');
  console.log(`cast up, five new Souls: ${ms} ms; per Soul ${answer.souls?.map((s) => `${s.name} ${s.ms} ms`).join(', ')}`);
  assert.equal(code, 0, JSON.stringify(answer));
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.souls.map((s) => [s.name, s.paired, s.joined, s.dressed, s.soul_md, s.body]),
    EXAMPLES.picnic.souls.map((s) => [s.name, 'local', true, true, 'written', s.body]));
  const souls = config().souls;
  for (const s of answer.souls) {
    assert.equal(souls[s.id].name, s.name, 'born named, kept in the home');
    assert.match(readFileSync(join(home, 'souls', s.id, 'SOUL.md'), 'utf8'), new RegExp(`^# ${s.name}\\n${s.name} `));
    const st = await request(runtimeOf(home, s.id).socket, { op: 'status' }, 10_000);
    assert.ok(st.connected && st.body, `${s.name} is in the world`);
  }
  const notes = readFileSync(join(home, 'director', 'NOTES.md'), 'utf8');
  for (const s of answer.souls) assert.ok(notes.includes(`- ${s.name} (${s.id}): `), `${s.name} in the notes' cast`);
  assert.equal(answer.notes, 'written');
});

test('the second run keeps every Soul and every file, pairs nothing and is quick', async () => {
  const before = { config: config(), selves: config() && Object.keys(config().souls).map((id) => readFileSync(join(home, 'souls', id, 'SOUL.md'), 'utf8')),
    notes: readFileSync(join(home, 'director', 'NOTES.md'), 'utf8'), tokens: statSync(join(dir, 'world', 'tokens')).size };
  const { code, answer, ms } = await cli('cast', 'up', 'picnic', '--world', url, '--owner', 'castowner');
  console.log(`cast up again, five kept: ${ms} ms`);
  assert.equal(code, 0, JSON.stringify(answer));
  assert.ok(answer.souls.every((s) => s.paired === 'kept' && s.soul_md === 'kept' && s.joined && !('dressed' in s)), JSON.stringify(answer.souls));
  assert.equal(answer.notes, 'kept');
  assert.deepEqual(config().souls, before.config.souls);
  assert.deepEqual(Object.keys(config().souls).map((id) => readFileSync(join(home, 'souls', id, 'SOUL.md'), 'utf8')), before.selves);
  assert.equal(readFileSync(join(home, 'director', 'NOTES.md'), 'utf8'), before.notes);
  assert.equal(statSync(join(dir, 'world', 'tokens')).size, before.tokens, 'no new token in the world');
});

test('a body the world does not have is refused, the ones it has are listed, and the corrected file dresses the Soul once (#11007), never one that chose since; a name from this computer is refused before any pairing', async () => {
  const file = join(dir, 'odd.json');
  writeFileSync(file, JSON.stringify({ world: url, owner: 'castowner', souls: [{ name: 'Quill', character: 'Quill hums.', body: 'no-such-body' }] }));
  const odd = await cli('cast', 'up', file);
  assert.equal(odd.code, 1);
  assert.equal(odd.answer.souls[0].joined, true);
  assert.deepEqual(odd.answer.souls[0].dressed, { refused: 'body-unknown' });
  assert.deepEqual(odd.answer.bodies, EXAMPLES.picnic.souls.map((s) => s.body));
  assert.match(odd.answer.say, /This world's bodies: pip, kweku, verdelis, ada, nyx\. Correct the file and run cast up again, or dress Quill with `Quill wear <body>`\. /);
  const { id } = odd.answer.souls[0], { socket } = runtimeOf(home, id), { body } = await request(socket, { op: 'status' }, 10_000);
  const wears = async () => JSON.stringify(await request(socket, { op: 'fields', node: body }, 10_000)).includes('04'.repeat(32)); // ada's hash
  // the same file again: still undressed, still refused, the bodies named again
  const same = await cli('cast', 'up', file);
  assert.deepEqual([same.code, same.answer.souls[0].paired, same.answer.souls[0].dressed], [1, 'kept', { refused: 'body-unknown' }]);
  const right = async (body) => { writeFileSync(file, JSON.stringify({ world: url, souls: [{ name: 'Quill', character: 'Quill hums.', body }] })); return cli('cast', 'up', file); };
  const mended = await right('ada');
  assert.deepEqual([mended.code, mended.answer.souls[0].dressed], [0, true], JSON.stringify(mended.answer));
  assert.match(mended.answer.say, /Dressed only now: Quill\./);
  for (const until = Date.now() + 10_000; !(await wears());) { assert.ok(Date.now() < until, 'Quill wears ada'); await sleep(100); }
  // dressed now: another body in the file changes nothing
  const later = await right('nyx');
  assert.deepEqual([later.code, 'dressed' in later.answer.souls[0], await wears()], [0, false, true], JSON.stringify(later.answer));
  // and so is one that put on a look of its own, which the world keeps in another field
  writeFileSync(file, JSON.stringify({ world: url, souls: [{ name: 'Fern', character: 'Fern waits.', body: 'no-such-body' }] }));
  const fern = (await cli('cast', 'up', file)).answer.souls[0];
  const chose = await cli('Fern', 'look', 'set', 'punk');
  assert.equal(chose.code, 0, JSON.stringify(chose.answer));
  for (const until = Date.now() + 10_000; (await request(runtimeOf(home, fern.id).socket, { op: 'status', worn: true }, 10_000)).worn !== 'look';) { assert.ok(Date.now() < until, 'Fern wears a look'); await sleep(100); }
  writeFileSync(file, JSON.stringify({ world: url, souls: [{ name: 'Fern', character: 'Fern waits.', body: 'pip' }] }));
  const kept = await cli('cast', 'up', file);
  assert.deepEqual([kept.code, 'dressed' in kept.answer.souls[0]], [0, false], JSON.stringify(kept.answer));
  const taken = join(dir, 'taken.json');
  const user = (await import('node:os')).userInfo().username;
  writeFileSync(taken, JSON.stringify({ world: url, souls: [{ name: user, character: 'x', body: 'pip' }] }));
  const count = Object.keys(config().souls).length;
  const refused = await cli('cast', 'up', taken);
  assert.equal(refused.code, 1);
  assert.equal(refused.answer.code, 'cast-name-taken');
  assert.equal(Object.keys(config().souls).length, count, 'nothing paired');
});
