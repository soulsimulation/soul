// One person who is the creator of two worlds of one site, `/w/north` and `/w/south`, both logins in one home as pairing writes
// it: a row's `url` is the site alone, the world's own address is in `gateway`. Two real local worlds, each behind the real gateway,
// stand behind one address that passes on by the path, as a site does, and keeps what was asked of whom. An edit must reach the
// world a command names and no other, a command that names none must reach neither, and what a world says of itself must be asked of that
// world. Run as pack.world.test.mjs is run. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { clientUpdate, keptStanding, readConfig, releaseKept } from '../upgrade/served.mjs';
import { later } from './whole-kit.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds'), GOD = join(root, 'src/creator/souls-god.mjs');
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of pack.world.test.mjs)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-one-site-')), procs = [], daemons = [], creator = `${randomBytes(16).toString('hex')}-1`;
const RELEASE = { north: '0.202.0', south: '0.203.0' }, worlds = {}, asked = [];
let site, home;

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
    await new Promise((r) => setTimeout(r, 100));
  }
}
const entries = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));

/** The site: `/w/<world>/…` goes to that world without its `/w/<world>`; the plain address is the first world's, as a site's own is. */
const whose = (url) => { const m = /^\/w\/(north|south)(\/.*)$/.exec(url); return m ? [m[1], m[2]] : ['', url]; };
const config = (world) => JSON.stringify({ soulClient: { version: '0.6.20', files: ['x'], skill: 'x', minVersion: world === 'south' ? '0.6.30' : '0.6.10' }, world: { release: RELEASE[world || 'north'], protocol: 2 } });
async function openSite() {
  const server = createServer((req, res) => {
    const [world, path] = whose(req.url);
    asked.push({ world, how: `${req.method} ${path.split('?')[0]}` });
    if (path === '/v1/config') return res.end(config(world));
    if (!world) { res.statusCode = 404; return res.end(); }
    const up = httpRequest({ host: '127.0.0.1', port: worlds[world].port, method: req.method, path, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => res.destroy());
    req.pipe(up);
  });
  server.on('upgrade', (req, socket, head) => {
    const [world, path] = whose(req.url);
    asked.push({ world, how: `WS ${path}` });
    if (!world) return socket.destroy();
    const up = connect(worlds[world].port, '127.0.0.1', () => {
      up.write(`${req.method} ${path} HTTP/1.1\r\n${req.rawHeaders.map((h, i) => (i % 2 ? `${h}\r\n` : `${h}: `)).join('')}\r\n`);
      if (head.length) up.write(head);
      socket.pipe(up).pipe(socket);
    });
    for (const s of [up, socket]) s.on('error', () => { up.destroy(); socket.destroy(); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  server.unref();
  return `http://127.0.0.1:${server.address().port}`;
}
async function openWorld(name, seed) {
  const base = join(dir, name), lib = join(base, 'lib'), folder = join(base, 'world');
  mkdirSync(lib, { recursive: true });
  const made = await run(bin('testworld'), ['--seed', String(seed), '--things', '0', '--out', base]);
  assert.equal(made.code, 0, made.out);
  for (const [to, from] of entries()) cpSync(from, join(lib, to));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(base, readdirSync(base).find((f) => f.endsWith('.facts.json'))), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', lib, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  // the creator's grant is its account's, the same in both; the token is each world's own
  const token = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(token).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  worlds[name] = { token, port: Number(m[1].split(':').at(-1)), seat: name === 'north' ? `c_${creator}` : `c_${creator}-in-${name}` };
}
/** One command as an agent types it: its last line, and what it asked of whom. The site lives in this process, so it is not waited for in one breath. */
async function god(...words) {
  const from = asked.length, p = spawn(process.execPath, [GOD, ...words], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let text = '', err = '';
  p.stdout.on('data', (d) => { text += d; });
  p.stderr.on('data', (d) => { err += d; });
  await new Promise((ok) => p.on('close', ok));
  const last = text.trim().split('\n').at(-1) ?? '';
  const to = [...new Set(asked.slice(from).map((a) => `${a.world || 'SITE'}: ${a.how}`))];
  console.log(`$ god ${words.join(' ')}\n${last.slice(0, 700)}${err ? `\nstderr: ${err.slice(0, 300)}` : ''}\nASKED ${JSON.stringify(to)}`);
  return { said: JSON.parse(last), to };
}
const count = async (world) => (await request(runtimeOf(home, worlds[world].seat).socket, { op: 'describe' })).nodes.length;
const both = async () => [await count('north'), await count('south')];
const other = { north: 'south', south: 'north' };

before(async () => {
  await Promise.all([openWorld('north', 1), openWorld('south', 2)]);
  site = await openSite();
  home = join(dir, 'god', '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: '0.6.20', clientSite: `${site}/w/north`, trustedOrigins: [site],
    worlds: Object.fromEntries(Object.keys(RELEASE).map((w) => [w, { url: site, gateway: `${site.replace('http', 'ws')}/w/${w}/v2/ws`, name: `The ${w}` }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(Object.keys(RELEASE).map((w) => [worlds[w].seat, { [w]: { token: worlds[w].token } }])) }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  for (const w of Object.keys(RELEASE)) {
    daemons.push(runtimeOf(home, worlds[w].seat));
    await god('status', '--world', w);
    await ready(runtimeOf(home, worlds[w].seat));
  }
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a command that names no world changes neither and says how to name each', async () => {
  const was = await both();
  for (const words of [['place', 'eden:table', '--at', '30,30'], ['make', '--name', 'mine:stool', '--like', 'eden:stool', '--place', '--at', '30,30'], ['undo'], ['describe']]) {
    const { said, to } = await god(...words);
    // what a sign-in just before still fetches is no edit
    const sent = to.filter((t) => !t.includes(': GET '));
    assert.deepEqual([said.ok, said.code, said.choices.map((c) => c.add)], [false, 'which-creator', ['--world north', '--world south']], JSON.stringify(said));
    assert.deepEqual(sent, []);
  }
  assert.deepEqual(await both(), was);
});

for (const world of ['north', 'south']) test(`--world ${world}: every edit, small or large, a definition, a helper's and an undo, is that world's alone`, async () => {
  const n = async () => [await count(world), await count(other[world])], [was, still] = await n();
  const only = ({ said, to }) => { assert.equal(said.ok, true, JSON.stringify(said)); assert.equal(said.world, world); assert.ok(to.every((t) => !t.startsWith(`${other[world]}:`) || t.includes(': GET ')), to.join()); return said; }; // a GET: what a client started just before still fetches
  const ground = only(await god('describe', '--world', world)).nodes.find((x) => /:ground$/.test(x.kind)).id;
  only(await god('place', 'eden:table', '--in', ground, '--at', '30,30', '--title', `table of ${world}`, '--world', world));
  assert.deepEqual(await n(), [was + 1, still]);
  only(await god('undo', '--world', world));
  assert.deepEqual(await n(), [was, still]);
  only(await god('make', '--name', `mine:${world}_stool`, '--like', 'eden:stool', '--place', '--at', '34,30', '--world', world));
  only(await god('batch', JSON.stringify(Array.from({ length: 400 }, (_, i) => ({ op: 'place', kind: 'eden:stool', name: i + 1, in: ground, at: [60 + (i % 20) * 2, 0, 60 + Math.floor(i / 20) * 2] }))), '--world', world));
  // a helper of this world builds in it, by its own seat
  const seats = () => { try { return Object.keys(JSON.parse(readFileSync(join(home, 'helpers.json'), 'utf8'))); } catch { return []; } }, had = seats();
  only(await god('build', 'claim', 'yard', '--area', '20,20,50,50', '--helper', '--world', world));
  const [helper] = seats().filter((s) => !had.includes(s)), [before] = await n();
  daemons.push(runtimeOf(home, helper));
  // its first command, which starts its client: it waits for the copy of the world
  only(await god('place', 'eden:stool', '--at', '40,40', '--creator', helper));
  await waitFor(async () => (await count(world)) === before + 1, 10_000);
  const [now, left] = await n();
  assert.ok(now >= was + 402, `${now}`);
  assert.equal(left, still, 'nothing came into the other');
  // an id read in this world is nothing in the other: used there by mistake, nothing is changed in either
  const wrong = await god('place', 'eden:table', '--in', ground, '--at', '10,10', '--world', other[world]);
  assert.equal(wrong.said.ok, false, JSON.stringify(wrong.said));
  assert.deepEqual(await n(), [now, left]);
  const read = only(await god('describe', '--world', world));
  assert.ok(read.nodes.some((x) => x.kind.startsWith(`mine:${world}_stool`)) && !read.nodes.some((x) => x.kind.startsWith(`mine:${other[world]}_stool`)));
});

test('a thing newer than some pages is written for the page of its own world', async () => {
  for (const world of ['north', 'south']) {
    const { said, to } = await god('check', 'define', JSON.stringify({ format: 'souls-entry/1', kind: 'mine:ring', owner: 'thing', geometry: { bounds_mm: [1000, 1000, 1000] }, looks: { shape: { palette: { red: '#b5382f' }, shapes: [{ kind: 'loft', at: [0, 0, 0], tint: 'red', polygon: [[-400, -400], [400, -400], [400, 400], [-400, 400]], top: [[-200, -200], [200, -200], [200, 200], [-200, 200]], h: 900 }] } }, text: { card: 'A ring.', art: 'art' }, card: { text: 'card', category: 'art' } }), '--world', world);
    assert.deepEqual([said.ok, to.filter((t) => t.includes('/v1/config')), 'plainer' in said], [true, [`${world}: GET /v1/config`], world === 'north'], JSON.stringify(said));
  }
});

test('every newer shape is taken by the world of 0.202 as it is written for it, and stands there, or is refused with how to write it', async () => {
  const sq = (a) => [[-a, -a], [a, -a], [a, a], [-a, a]], box = (m) => ({ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 0.1], ...m });
  const taken = { loft: [{ kind: 'loft', at: [0, 0, 0], h: 1, polygon: sq(0.5), top: sq(0.3) }], holes: [{ kind: 'extrude', at: [0, 0, 0], h: 0.5, polygon: sq(0.5), holes: [sq(0.2)] }], planks: [box({ pattern: 'planks', material: 'wood' })], words: [box({ faces: [{ side: 'front', text: 'OPEN' }] })],
    swept: [{ kind: 'sweep', at: [0, 0, 0], path: [[0, 0, 0], [0, 1, 0], [1, 1, 0]], profile: sq(0.05) }], named: [box({ role: 'shutter' })] };
  const refused = { 'half-cyl': [{ kind: 'cyl', at: [0, 0, 0], r: 0.5, h: 1, arc: 3 }], dome: [{ kind: 'sphere', at: [0, 0.5, 0], r: 0.5, arc: 3 }], many: Array.from({ length: 97 }, (_, i) => box({ at: [0, 0.5 + i / 1000, 0] })) };
  const define = async (name, shapes, i) => {
    const file = join(dir, `${name}.json`);
    writeFileSync(file, JSON.stringify({ name: `new-${name}`, shapes }));
    return (await god('define-kit', file, '--ns', 'mine', '--place', '--at', `${-30 - 4 * i},-30`, '--world', 'north')).said;
  };
  const was = await count('north');
  for (const [i, [name, shapes]] of Object.entries(taken).entries()) {
    const said = await define(name, shapes, i);
    // cut open to the edge a hole loses nothing, and a name that no row moves is drawn by any page: nothing to say of those two
    assert.deepEqual([said.ok, 'plainer' in said], [true, !['holes', 'named'].includes(name)], `${name}: ${JSON.stringify(said)}`);
    const { fields } = await request(runtimeOf(home, worlds.north.seat).socket, { op: 'fields', node: said.definition }), record = JSON.parse(Buffer.from(fields[2], 'hex').toString('utf8'));
    console.log(`KEPT ${name} ${JSON.stringify(record)}`);
    assert.deepEqual(later(record), [], `${name}: what the world keeps is what its page draws`);
  }
  const now = await count('north');
  assert.equal(now, was + 2 * Object.keys(taken).length, 'each stands there, beside its definition');
  for (const [i, [name, shapes]] of Object.entries(refused).entries()) {
    const said = await define(name, shapes, i);
    assert.deepEqual([said.ok, said.code], [false, 'kind.not-drawn'], `${name}: ${JSON.stringify(said)}`);
  }
  assert.equal(await count('north'), now, 'and nothing of a refused one');
});

test('what each world says of itself is asked of that world, and its release is known', async () => {
  const from = asked.length;
  await clientUpdate({ home, version: '0.6.20', within: 5_000, fresh: true });
  // only the question this check asks: the seats' own programs go on reading kinds and entries beside it
  const to = asked.slice(from).filter((a) => a.how === 'GET /v1/config').map((a) => a.world || 'SITE'), kept = JSON.parse(readFileSync(join(home, '.client-check.json'), 'utf8')), rows = readConfig(home).worlds;
  console.log(`CHECK ASKED ${JSON.stringify(asked.slice(from).map((a) => `${a.world || 'SITE'}: ${a.how}`))} KEPT ${JSON.stringify(kept)}`);
  assert.deepEqual([releaseKept(home, rows.north), releaseKept(home, rows.south)], [RELEASE.north, RELEASE.south]);
  assert.deepEqual(to.sort(), ['north', 'south']);
  assert.deepEqual(keptStanding(home, { have: '0.6.20' }).unmet, [{ world: 'south', floor: '0.6.30' }], 'the oldest client the second takes is known, and said by its name');
});
