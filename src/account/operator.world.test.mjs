// An operator of a site edits one of its worlds by the world's name, beside its creator, on the real programs: the
// directory keeps the role (given and taken by its own command here, as on a site), the gateway asks it, `worldd serve`
// writes each edit under the operator's own id. One origin stands in front, as a site's does. In each step the client is
// the command line as a person runs it, with fake people of the directory's test sign-in.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { boxesGlb } from '../../test/boxes-glb.mjs';
import { decode } from '../brief/copy.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), KINDS = join(root, 'kit/share/content/kinds');
const bin = (n) => process.env[n.toUpperCase().replaceAll('-', '_')] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOULS = join(root, 'src/cli/souls.mjs'), GOD = join(root, 'src/creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'so-')));
// With a folder of templates, none in it here, the directory reads the worlds' store, and then it wants its machine's host key.
const base = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', DIRECTORYD_WORLD_STORE: join(dir, 'store'), DIRECTORYD_TEMPLATES: join(dir, 'templates'),
  DIRECTORYD_HOST_KEY: join(dir, 'host.key'), DIRECTORYD_HOST_PORT: '1', SOULS_MACHINES: join(dir, 'no-machines.json') };
const procs = [], daemons = [];
let origin, front, directory, gateway, olive, cleo, creatorHome;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: base });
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
/** The command line in `home`: its last line, read. Not in step with this process: the origin above answers it. */
async function cli(home, ...args) {
  const words = args[0] === 'god' ? [GOD, ...args.slice(1)] : [SOULS, ...args]; // as the client a world serves sends them on
  const p = spawn(process.execPath, words, { env: { PATH: process.env.PATH, HOME: TEST_HOME, USERPROFILE: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG } });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  await new Promise((ok) => p.on('close', ok));
  const last = out.trim().split('\n').at(-1);
  console.log(`$ soul ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
}
const newHome = (name) => { const home = join(dir, name, '.souls'); mkdirSync(home, { recursive: true }); return home; };
const page = async (path, body) => { const r = await fetch(`http://${directory}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
/** The operations command, as on the directory's own machine. */
const role = (...words) => { const r = spawnSync(bin('directoryd'), ['site-operator', ...words], { env: base, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };

before(async () => {
  for (const d of ['store', 'templates']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'host.key'), randomBytes(32).toString('hex'));
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  // The site's one origin: the world under its name, everything else the directory's.
  const to = (url) => (url.startsWith('/w/eden/') ? [gateway, url.slice('/w/eden'.length)] : [directory, url]);
  front = createServer((req, res) => {
    if (req.url === '/w/eden/v1/bootstrap') { res.end(JSON.stringify({ world: 'eden', directory: '/', gateway: '/w/eden/v2/ws' })); return; }
    if (req.url === '/w/eden/v1/config') { res.end(JSON.stringify({ worldName: 'Eden 2026' })); return; }
    const [at, path] = to(req.url), [host, port] = at.split(':');
    req.pipe(httpRequest({ host, port, path, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }).on('error', () => res.destroy()));
  });
  front.on('upgrade', (req, socket, head) => {
    const [at, path] = to(req.url), [host, port] = at.split(':'), up = connect(Number(port), host);
    up.write(`GET ${path} HTTP/1.1\r\n${req.rawHeaders.map((v, i) => (i % 2 ? `${v}\r\n` : `${v}: `)).join('')}\r\n`);
    up.write(head);
    socket.pipe(up).pipe(socket);
    for (const s of [socket, up]) s.on('error', () => { socket.destroy(); up.destroy(); });
  });
  await new Promise((ok) => { front.listen(0, '127.0.0.1', ok); });
  origin = `http://127.0.0.1:${front.address().port}`;

  [, directory] = (await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', origin, '--store', join(dir, 'accounts.sqlite'), '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite')], /listening on (\S+)\n/)).m;
  olive = await page('/v1/account/test-sign-in', { name: 'Olive' });
  cleo = (await page('/v1/account/test-sign-in', { name: 'Cleo' })).principal.replace(':', '-');
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const rel of ['body/humanoid.json', 'kitchen/cup.json', 'seating/chair.json', 'furniture/table.json', 'storage/chest.json']) writeFileSync(join(entries, rel.replace('/', '-')), readFileSync(join(KINDS, rel)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '0', '--at', '5,5', '--entries', entries, '--creator', cleo]);
  assert.equal(seeded.code, 0, seeded.out);
  const token = `creator-${cleo}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${cleo} ${createHash('sha256').update(token).digest('hex')}\n`);
  // The world in the directory's own store, where both its creator and the site's operators are read.
  const header = decode(readFileSync(join(folder, 'header'))), hex = (b) => Buffer.from(b).toString('hex'), [scope, n] = header.get(4);
  const listed = await run(bin('register-world'), ['eden', '--instance', `${hex(header.get(3))}-${hex(scope)}-${n}`, '--creator', cleo.replace('-', ':'), '--label', 'Eden 2026']);
  assert.equal(listed.code, 0, listed.out);
  await run(bin('worldd'), ['serve', '--dir', folder, '--store', base.DIRECTORYD_WORLD_STORE], /listening /);
  mkdirSync(join(dir, 'receipts'));
  [, gateway] = (await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--receipts', join(dir, 'receipts'), '--entries', join(folder, 'entries'), '--uploads', join(dir, 'uploads'), '--assets-check', bin('assets-check'), '--creator', cleo, '--directory', directory], /listening (\S+)\n/)).m;

  // The creator's home, as its pairing leaves one.
  creatorHome = newHome('creator');
  writeFileSync(join(creatorHome, 'config.json'), JSON.stringify({ worlds: { eden: { url: `${origin}/w/eden/`, gateway: `ws://${gateway}/v2/ws` } } }));
  writeFileSync(join(creatorHome, 'credentials.json'), JSON.stringify({ souls: { [`c_${cleo}`]: { eden: { token } } } }), { mode: 0o600 });
  chmodSync(join(creatorHome, 'credentials.json'), 0o600);
  daemons.push(runtimeOf(creatorHome, `c_${cleo}`));
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  front?.closeAllConnections();
  front?.close();
  await stopThenRemove(procs, dir);
});

test('an operator edits a world by its name, says so at every step, and ends with the role', { timeout: 240_000 }, async () => {
  const home = newHome('operator'), as = ['--world', 'eden', '--as-operator'];
  assert.equal((await cli(home, 'god', 'describe', ...as)).code, 'operator-login-first');

  // Connecting: no one without the role can approve it.
  const asked = await cli(home, 'login', `${origin}/w/eden/`, '--operator');
  assert.equal(asked.step, 'approve-account');
  const approve = () => page(`/v1/account/requests/${new URL(asked.link).searchParams.get('request')}/approve`, { confirm: true, operator: true, test_person: 'Olive' });
  assert.equal((await approve()).refused, 'not-an-operator');
  role('give', olive.account, '--by', 'the test', '--directory', directory);
  assert.equal((await approve()).refused, undefined);
  assert.deepEqual([(await cli(home, 'login', '--operator', '--wait')).alias], ['operator']);
  // Connected, it is still nothing without the word.
  assert.equal((await cli(home, 'god', 'describe', '--world', 'eden')).ok, false);

  const seen = await cli(home, 'god', 'describe', ...as);
  assert.equal(seen.acting, 'as an operator of this site, in Eden 2026, not as its creator');
  const ground = seen.nodes.find((n) => /:ground$/.test(n.kind)).id;
  const opHome = join(home, 'operator', 'eden');
  daemons.push(runtimeOf(opHome, Object.keys(JSON.parse(readFileSync(join(opHome, 'credentials.json'), 'utf8')).souls)[0]));

  // Files, edits, a batch, the export; and the creator's own edit beside them.
  const model = join(dir, 'step.glb');
  writeFileSync(model, boxesGlb([[-0.5, 0, -0.5, 0.5, 0.2, 0.5]]));
  const up = await cli(home, 'god', 'upload', model, ...as);
  assert.match(up.hash, /^1220[0-9a-f]{64}$/);
  assert.ok(JSON.stringify(await cli(home, 'god', 'uploads', ...as)).includes(up.hash));
  const placed = await cli(home, 'god', 'place', 'eden:table', '--in', ground, '--at', '7,5', ...as);
  assert.deepEqual([placed.ok, /as an operator/.test(placed.acting)], [true, true], JSON.stringify(placed));
  assert.equal((await cli(creatorHome, 'god', 'status')).ok, true);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  const own = await cli(creatorHome, 'god', 'place', 'eden:chair', '--in', ground, '--at', '9,5');
  assert.deepEqual([own.ok, own.acting], [true, undefined], JSON.stringify(own));
  // What the creator keeps in a chest is not in the operator's copy, so not in its export either.
  const chest = Object.values((await cli(creatorHome, 'god', 'place', 'eden:chest', '--in', ground, '--at', '11,5')).names)[0];
  const kept = Object.values((await cli(creatorHome, 'god', 'place', 'eden:cup', '--in', chest, '--slot', '1')).names)[0];
  const batch = JSON.stringify([3, 4].map((z) => ({ op: 'place', kind: 'eden:cup', in: ground, at: [3, 0, z] })));
  assert.equal((await cli(home, 'god', 'batch', batch, ...as)).ok, true);
  const file = join(dir, 'eden.souls.json');
  assert.equal((await cli(home, 'god', 'export', file, ...as)).ok, true);
  const whole = join(dir, 'whole.souls.json');
  assert.equal((await cli(creatorHome, 'god', 'export', whole)).ok, true);
  const cups = (f) => readFileSync(f, 'utf8').match(/"eden:cup/g).length;
  assert.match(readFileSync(file, 'utf8'), /eden:table/);
  assert.ok(cups(whole) > cups(file), `${cups(whole)} and ${cups(file)}`);
  assert.deepEqual([(await cli(creatorHome, 'god', 'describe', kept)).ok, (await cli(home, 'god', 'describe', kept, ...as)).ok], [true, false]);

  // Undone: its own last, not the creator's chair. The creator can take back what the operator placed by name.
  const kinds = async (h, ...more) => (await cli(h, 'god', 'describe', ...more)).nodes.map((n) => n.kind);
  const undone = await cli(home, 'god', 'undo', ...as);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const left = await kinds(creatorHome);
  assert.ok(left.includes('eden:chair') && left.includes('eden:table'), left.join());

  // What is the creator's alone, and a world whose creator is here.
  assert.equal((await cli(home, 'god', 'prayers', ...as)).code, 'operator-edits-only');
  writeFileSync(join(creatorHome, 'config.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(creatorHome, 'config.json'), 'utf8')), accounts: JSON.parse(readFileSync(join(home, 'config.json'), 'utf8')).accounts }));
  const both = JSON.parse(readFileSync(join(creatorHome, 'credentials.json'), 'utf8'));
  writeFileSync(join(creatorHome, 'credentials.json'), JSON.stringify({ ...both, accounts: JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).accounts }), { mode: 0o600 });
  assert.equal((await cli(creatorHome, 'god', 'describe', ...as)).code, 'operator-own-world');

  // Taken away: the world lets its connection go by itself, the next command is told why, and the creator goes on.
  role('take', olive.account, '--by', 'the test');
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' }).catch(() => ({ connected: false }))).connected === false, 45_000);
  await waitFor(async () => (await cli(home, 'god', 'place', 'eden:cup', '--in', ground, '--at', '1,1', ...as)).code === 'not-an-operator', 90_000);
  assert.equal((await cli(creatorHome, 'god', 'move', Object.values(own.names)[0], '--at', '9,6')).ok, true);
  assert.equal(existsSync(join(creatorHome, 'operator')), false);
});
