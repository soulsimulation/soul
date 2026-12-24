// A creator's seat per world: one computer the creator in two worlds of one owner, whose grant is the same in both. The
// first world's seat, folder and running process are left as they are when the second is paired; each command goes to
// the world it says and its answer names it; one that could mean two is refused with the words that choose. Against a
// stand-in directory with both worlds, and a stand-in process on each seat's socket that records what it is asked.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSocket } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GOD_ANSWER_MOST, firstBuild, godPairWait } from '../creator/pair-wait.mjs';
import { atSocket, makeHome, readSeat, runtimeOf } from './home.mjs';
import { chooseSeat, inWorldOf, seatId, splitSeats } from './seats.mjs';

const GOD = join(dirname(fileURLToPath(import.meta.url)), '..', 'creator', 'souls-god.mjs');
const root = mkdtempSync(join(tmpdir(), 'souls-seats-'));
after(() => rmSync(root, { recursive: true, force: true }));
const GRANT = `creator-${'ab'.repeat(16)}-4`, ID = `c_${'ab'.repeat(16)}-4`, MARS = `${ID}-in-mars`;
const NAMES = { eden: 'Eden 2026', mars: 'Mars College' };
const tokenIn = (world) => `${GRANT}.${createHash('sha256').update(world).digest('hex')}`;
const hash = (t) => createHash('sha256').update(t).digest('hex');

/** One site with every world on it, its owner approving at once; `heard`: each request's address and body. */
const heard = [], asked = new Map();
const site = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    heard.push(`${req.url} ${req.headers.authorization ?? ''} ${body}`);
    res.setHeader('content-type', 'application/json');
    const world = /^\/w\/(\w+)\/v1\/config$/.exec(req.url)?.[1];
    if (world) return res.end(JSON.stringify({ worldName: NAMES[world] }));
    if (req.url === '/v1/pair/request') {
      const r = JSON.parse(body);
      asked.set(r.secret_hash, r.world);
      return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'http://127.0.0.1/pair', interval: 0.1 }));
    }
    if (req.url === '/v1/pair/poll') return res.end(JSON.stringify({ token: tokenIn(asked.get(hash(JSON.parse(body).secret))), grant: GRANT }));
    res.statusCode = 404; res.end('{}');
  });
});
await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
after(() => { site.closeAllConnections(); site.close(); });
const urlOf = (world) => `http://127.0.0.1:${site.address().port}/${world}`;

const god = (home, ...args) => new Promise((ok) => {
  execFile(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home } }, (e, stdout, stderr) =>
    ok({ status: e?.code ?? 0, stderr, stdout, said: JSON.parse(stdout.trim().split('\n').at(-1) || 'null') }));
});
async function pairIn(home, world) {
  const a = await god(home, 'pair', urlOf(world), '--creator', GRANT);
  assert.equal(a.status, 0, a.stdout + a.stderr);
  const b = await god(home, 'start', '--within', '10');
  assert.deepEqual([b.status, b.said.step], [0, 'approved'], b.stdout + b.stderr);
  return b.said;
}
/** A seat's process, stood in: it answers every request and records it. */
async function processOf(home, id) {
  const rt = runtimeOf(home, id), asks = [];
  writeFileSync(rt.lock, JSON.stringify({ pid: process.pid, soul: id }) + '\n');
  const server = createSocket((c) => c.on('data', (d) => {
    const req = JSON.parse(String(d));
    asks.push(req);
    c.end(JSON.stringify({ ok: true, answered: id, ...(req.op === 'edit' ? { sequence: asks.length } : {}) }) + '\n');
  }));
  await new Promise((ok) => atSocket(rt.socket, (path) => server.listen(path, ok)));
  after(() => server.close());
  return asks;
}
const filesOf = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => { const f = join(e.parentPath, e.name); return `${f} ${statSync(f).mtimeMs} ${hash(readFileSync(f))}`; }).sort();
const tokens = (home) => JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls;
/** A home written as a client before this wrote it: the creator's tokens for `worlds` under the one id. */
function older(name, worlds, names = NAMES) {
  const home = join(root, name, '.souls');
  makeHome(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: Object.fromEntries(worlds.map((w) => [w, { url: urlOf(w), gateway: `ws://127.0.0.1/w/${w}/v2/ws`, name: names[w] }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [ID]: Object.fromEntries(worlds.map((w) => [w, { token: tokenIn(w) }])) } }), { mode: 0o600 });
  return home;
}

test('a home that is the creator of one world: its seat, its answers and its files are what they were', async () => {
  const home = join(root, 'one', '.souls'), said = await pairIn(home, 'eden');
  assert.equal(said.soul, ID);
  assert.equal(said.world, undefined);
  assert.match(said.say, /god status` next/);
  assert.deepEqual(tokens(home), { [ID]: { eden: { token: tokenIn('eden') } } });
  const asks = await processOf(home, ID), was = filesOf(home);
  assert.equal((await god(home, 'status')).stdout, `${JSON.stringify({ ok: true, answered: ID })}\n`);
  assert.equal((await god(home, 'describe', '--creator', ID)).stdout, `${JSON.stringify({ ok: true, answered: ID })}\n`);
  assert.equal((await god(home, 'status', '--world', 'eden')).said.answered, ID, 'its world may be said');
  assert.deepEqual(asks.map((a) => a.op), ['status', 'describe', 'status']);
  assert.deepEqual(filesOf(home), was, 'no file changed');
  assert.deepEqual(firstBuild([1, 2], inWorldOf(home, ID)), firstBuild([1, 2]));
  const other = await god(home, 'status', '--world', 'mars');
  assert.deepEqual([other.status, other.said.code, other.said.choices], [1, 'world-not-here', [{ add: '--world eden', name: 'Eden 2026' }]]);
});

test('a second world has a seat of its own; the first\'s token, folder and running process are left alone', async () => {
  const home = join(root, 'two', '.souls');
  await pairIn(home, 'eden');
  const eden = await processOf(home, ID), was = filesOf(join(home, 'souls', ID));
  const said = await pairIn(home, 'mars');
  assert.deepEqual([said.soul, said.world], [MARS, 'mars']);
  assert.match(said.say, /god status --world mars` next/);
  assert.match(said.say, /now the creator of 2 worlds \(eden, mars\): add `--world mars`/);
  assert.deepEqual(tokens(home), { [ID]: { eden: { token: tokenIn('eden') } }, [MARS]: { mars: { token: tokenIn('mars') } } });
  assert.deepEqual(eden, [], 'the first\'s process was asked nothing: not to stop, nor anything else');
  assert.deepEqual(filesOf(join(home, 'souls', ID)), was);
  assert.notEqual(runtimeOf(home, MARS).dir, runtimeOf(home, ID).dir);
  assert.deepEqual([readSeat(home, ID).world, readSeat(home, MARS).world], ['eden', 'mars']);
  assert.deepEqual(readSeat(home, MARS).grant, readSeat(home, ID).grant, 'both are the one creator to their worlds');

  const mars = await processOf(home, MARS);
  for (const args of [['status'], ['describe'], ['pending'], ['where', 'plaza'], ['look', 'plaza', '--out', 'p.png'], ['catalog'], ['prayers'], ['build', 'show']]) {
    const no = await god(home, ...args);
    assert.deepEqual([no.status, no.said.code, no.said.choices], [1, 'which-creator', [{ add: '--world eden', name: 'Eden 2026' }, { add: '--world mars', name: 'Mars College' }]], args.join(' ') + no.stdout + no.stderr);
    assert.match(no.said.detail, /--world eden \(Eden 2026\), --world mars \(Mars College\)/);
  }
  assert.deepEqual([eden, mars], [[], []], 'a refused command asks no one');
  // each choice works as it is printed; so does a world's name; so does a seat's id
  for (const [words, id, world] of [[['--world', 'eden'], ID, 'eden'], [['--world', 'mars'], MARS, 'mars'], [['--world', 'mars college'], MARS, 'mars'], [['--creator', ID], ID, 'eden'], [['--creator', MARS], MARS, 'mars']]) {
    const yes = await god(home, 'status', ...words);
    assert.deepEqual([yes.status, yes.said.answered, yes.said.world], [0, id, world], words.join(' '));
  }
  const cross = await god(home, 'status', '--creator', ID, '--world', 'mars');
  assert.deepEqual([cross.status, cross.said.code], [1, 'world-not-here']);

  // paired again, each world keeps the seat it has
  assert.equal((await pairIn(home, 'mars')).soul, MARS);
  assert.deepEqual(Object.keys(tokens(home)), [ID, MARS]);
  assert.ok(!eden.some((a) => a.op === 'stop') && mars.some((a) => a.op === 'stop'), 'only the world paired again has its process stopped');
  assert.deepEqual(heard.filter((h) => h.includes('-in-') || h.includes('c_')), [], 'no request names a seat\'s id: the site is told the grant');
});

test('a build open in one world takes no edit made in the other', async () => {
  const home = older('builds', ['eden', 'mars']);
  splitSeats(home);
  const eden = await processOf(home, ID), mars = await processOf(home, MARS);
  assert.equal((await god(home, 'build', 'start', 'garden', '--steps', 'beds,paths', '--world', 'eden')).said.ok, true);
  assert.equal((await god(home, 'build', 'show', '--world', 'mars')).said.code, 'build.unknown');
  await god(home, 'undo', '--world', 'mars');
  await god(home, 'remove', 'aa-1', '--world', 'mars');
  await god(home, 'remove', 'aa-1', '--world', 'eden');
  assert.deepEqual([eden, mars].map((asks) => asks.filter((a) => a.op === 'edit').at(-1)?.build), ['garden', undefined], JSON.stringify([eden, mars]));
  assert.equal((await god(home, 'build', 'start', 'pond', '--steps', 'dig', '--world', 'mars')).said.ok, true, 'and the other may have its own open');
  assert.ok(existsSync(join(home, 'builds.json')) && existsSync(join(home, 'souls', MARS, 'builds.json')));
});

test('an older home with two worlds under one id: the first keeps the id, the other has its own, once, and no token is lost', () => {
  const home = older('parted', ['eden', 'mars', 'moon']);
  mkdirSync(runtimeOf(home, ID).dir, { recursive: true });
  writeFileSync(runtimeOf(home, ID).copyHead, '{"of":"eden"}');
  splitSeats(home);
  assert.deepEqual(tokens(home), { [ID]: { eden: { token: tokenIn('eden') } }, [MARS]: { mars: { token: tokenIn('mars') } }, [`${ID}-in-moon`]: { moon: { token: tokenIn('moon') } } });
  assert.equal(readFileSync(runtimeOf(home, ID).copyHead, 'utf8'), '{"of":"eden"}');
  assert.equal(statSync(join(home, 'credentials.json')).mode & 0o777, process.platform === 'win32' ? statSync(join(home, 'credentials.json')).mode & 0o777 : 0o600);
  const was = filesOf(home);
  splitSeats(home);
  assert.deepEqual(filesOf(home), was, 'a second look changes nothing');
  const one = older('single', ['eden']), before = filesOf(one);
  splitSeats(one);
  assert.deepEqual(filesOf(one), before, 'a home with one world is not written');
});

test('two worlds never share a seat\'s id, whatever their keys; a Soul\'s id is its grant\'s', () => {
  const home = older('keys', ['eden']), keys = ['mars', 'Mars', 'MARS', 'a.b', 'a_b', 'a-b', 'a b', 'x'.repeat(60), 'x'.repeat(61), 'в'];
  const ids = keys.map((k) => seatId(home, ID, k));
  assert.equal(new Set(ids.map((i) => i.toLowerCase())).size, keys.length, ids.join('\n'));
  for (const id of ids) assert.match(id, /^c_[A-Za-z0-9_-]+$/);
  assert.equal(seatId(home, ID, 'eden'), ID);
  assert.equal(seatId(home, 's_1-2', 'mars'), 's_1-2');
});

test('two worlds of one name are listed by key, and that name alone is refused', () => {
  const home = older('names', ['eden', 'mars'], { eden: 'Home', mars: 'Home' });
  splitSeats(home);
  assert.throws(() => chooseSeat(home, [ID, MARS], { world: 'Home' }), (e) => e.code === 'which-creator'
    && JSON.stringify(e.choices.map((c) => c.add)) === '["--world eden","--world mars"]');
  assert.equal(chooseSeat(home, [ID, MARS], { world: 'mars' }), MARS);
});

test('pairing in one call says which world it paired, that the home now holds two, and how to reach this one', async () => {
  const home = older('waited', ['eden', 'mars']);
  splitSeats(home);
  writeFileSync(join(home, 'pairing.log'), `${JSON.stringify({ ok: true, soul: MARS })}\n`); // mars was just approved
  const wait = (connected) => godPairWait({ home, url: urlOf('mars'), grant: GRANT, connectWithin: 1, ask: async (id, req) => {
    assert.equal(id, MARS, 'its own process is asked, never the first world\'s');
    return req.op === 'status' ? { ok: true, connected } : req.op === 'fields' ? { ok: true, fields: { 93: [-40000, 30500] } }
      : req.op === 'space' ? { ok: true, nodes: [{ id: 'w-0', name: 'mars', kind: 'souls:place@x', parent: null }] } // no open ground: the first build is a search
        : { ok: true, mail: 0 };
  } });
  const { exit, ...a } = await wait(true);
  assert.deepEqual([exit, a.step, a.connected, a.world], [0, 'connected', true, 'mars']);
  assert.match(a.say, /now the creator of 2 worlds \(eden, mars\): add `--world mars` to a command for this one\.$/);
  const first = firstBuild([-40, 30.5], ' --world mars');
  assert.equal(a.next, first.next);
  assert.match(a.next, /god recommend ".*" --world mars$/);
  assert.ok(a.say.includes(first.say), a.say);
  for (const c of a.say.match(/`[^`]*soul\.mjs god [^`]*`/g)) assert.match(c, / --world mars`$/);
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= GOD_ANSWER_MOST, `${Buffer.byteLength(JSON.stringify(a))} bytes`);
  const again = await wait(true);
  assert.deepEqual([again.step, again.next], ['here', 'node soul.mjs god describe --world mars']);
});
