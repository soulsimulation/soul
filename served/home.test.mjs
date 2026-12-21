// souls#6415, souls#8099: one Souls folder on a machine, `~/.souls`: the client `~/.souls/soul.mjs` in its home `~/.souls`,
// found from any working folder by every command (`pair` included), and every command the client prints starts with
// the words the agent typed. The loader's home rule through the built soul.mjs, as served/client.test.mjs runs it,
// against a stand-in world address: its `/v1/config` and served files (build.mjs) and a directory's pairing request.
// Each test has its own HOME (and USERPROFILE, Windows' home folder); none writes the tester's own.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { DEFAULT_PKG } from '../src/daemon/client.mjs';
import { build } from './build.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-6415-'));
const builds = { '2.5.0': join(dir, 'served-2.5.0'), '2.6.0': join(dir, 'served-2.6.0') };
let serving = '2.5.0', site, server;
const asked = [];
const fetched = [];

before(async () => {
  for (const [version, out] of Object.entries(builds)) build({ out, version, pkg: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG });
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const path = new URL(req.url, 'http://x').pathname;
      if (req.method === 'POST' && path === '/v1/pair/request') {
        asked.push(JSON.parse(body));
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ code: `BCDF-GHJ${asked.length}`, link: `http://127.0.0.1/pair?code=${asked.length}`, interval: 1 }));
      }
      if (req.method === 'POST' && path === '/v1/pair/poll') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ refused: 'declined' })); }
      const served = builds[serving];
      if (path === '/local/v1/config') {
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ soulClient: JSON.parse(readFileSync(join(served, 'soul-client.json'), 'utf8')) }));
      }
      const name = path.startsWith('/local/') ? path.slice('/local/'.length) : null;
      if (name && /^[\w.-]+$/.test(name) && existsSync(join(served, name))) { fetched.push(name); return res.end(readFileSync(join(served, name))); }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  const note = (...w) => process.stderr.write(`SRV ${Date.now()} ${w.join(' ')}\n`);
  server.on('connection', (c) => { const p = c.remotePort; note('open', p); c.on('timeout', () => note('timeout', p)); c.on('end', () => note('end', p)); c.on('error', (e) => note('error', p, e.code)); c.on('close', (bad) => note('close', p, bad, c.bytesRead, c.bytesWritten)); });
  server.on('clientError', (e, c) => note('clientError', c.remotePort, e.code));
  server.on('request', (q) => note('request', q.socket.remotePort, q.method, q.url));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}/local`;
});
after(() => { server?.close(); rmSync(dir, { recursive: true, force: true }); });

/** A person's machine: an empty home folder, and the client fetched as the page says, into `~/.souls/soul.mjs`. */
function machine(name) {
  const home = join(dir, name);
  mkdirSync(home, { recursive: true });
  return home;
}
function fetchClient(to, version = '2.5.0') {
  mkdirSync(join(to, '..'), { recursive: true });
  copyFileSync(join(builds[version], 'soul.mjs'), to);
  return to;
}
const folder = (...p) => { const f = join(...p); mkdirSync(f, { recursive: true }); return f; };

/** `node <client> <args>` from `cwd`, as an agent runs it, with no SOULS_HOME: its JSON lines and all it printed. */
function run(home, client, cwd, ...args) {
  return new Promise((ok) => {
    const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, BRAIN_MODE: 'fake', ...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}) };
    const p = spawn(process.execPath, [client, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (status) => {
      const lines = out.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
      // `text`: every string the answers hold, as the agent reads them, and what went to stderr
      const strings = (v) => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
      ok({ status, lines, last: lines.at(-1) ?? {}, text: [...lines.flatMap(strings), err].join('\n') });
    });
  });
}
const world = () => `${site}?gateway=ws://127.0.0.1:1/v2/ws`;
/** A pair that asked the world: failing, it names the exit and all the command printed (soulsimulation/soulsimulation#8639). */
const approves = (r) => assert.equal(r.last.step, 'approve', `exit ${r.status}: ${r.text}`);
/** Every client command the answers name (`node <file>.mjs …`, in back-ticks or plain): its first words. */
const commandsIn = (text) => [...text.matchAll(/\bnode\s+('[^']+'|\S+?\.mjs)/g)].map((m) => m[0]);

test('A1, A2, A5: the one fetch, then pair from one folder and look from another, find one home at ~/.souls; a second pair adds to it, fetching nothing', async () => {
  const home = machine('a1'), client = fetchClient(join(home, '.souls', 'soul.mjs'));
  const one = folder(home, 'projects', 'one'), two = folder(dir, 'a1-elsewhere', 'two'), three = folder(home, 'three');
  const paired = await run(home, client, one, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  const souls = join(home, '.souls');
  assert.equal(JSON.parse(readFileSync(join(souls, 'config.json'), 'utf8')).clientSite, site, 'the first pair installs into ~/.souls');
  assert.ok(existsSync(join(souls, 'pairing.json')));
  assert.deepEqual(readdirSync(one), [], 'nothing is written in the working folder');

  const look = await run(home, client, two, 'look');
  assert.match(look.last.say, /waiting for your owner to approve.*BCDF-GHJ1.*`node ~\/\.souls\/soul\.mjs start`/, look.text);
  assert.deepEqual(readdirSync(two), []);

  // A second Soul asked from another chat while the first request waits is refused, naming it: never Fern's request
  // again under Oriel's name, and the world is not asked.
  const asks = asked.length;
  const meanwhile = await run(home, client, three, 'pair', world(), '--name', 'Oriel');
  assert.equal(meanwhile.status, 1, meanwhile.text);
  assert.equal(meanwhile.last.code, 'pairing-other-soul', meanwhile.text);
  assert.match(meanwhile.last.detail, /waits on the request for Fern \(code BCDF-GHJ1\): `node ~\/\.souls\/soul\.mjs start` finishes it, or your user declines it on the page; then pair Oriel again/);
  assert.equal(asked.length, asks, 'the world is not asked');
  assert.equal(JSON.parse(readFileSync(join(souls, 'pairing.json'), 'utf8')).name, 'Fern', 'Fern\'s request is kept');
  // The same Soul asked again is given its request again.
  const again = await run(home, client, two, 'pair', world(), '--name', 'Fern');
  assert.deepEqual([again.last.code, again.last.resumed], ['BCDF-GHJ1', true], again.text);

  // A5: what pair and start answer names the client as the agent typed it, and nothing else.
  const start = await run(home, client, three, 'start');
  assert.equal(start.status, 1, start.text);
  const said = commandsIn(paired.text + look.text + start.text + meanwhile.text);
  assert.ok(said.length >= 4, said.join(' | '));
  assert.deepEqual(said.filter((c) => c !== 'node ~/.souls/soul.mjs'), [], 'every command starts with node ~/.souls/soul.mjs');

  // A2: a second Soul asked from another folder lands in the same home; nothing is fetched again.
  const before = fetched.length;
  const second = await run(home, client, three, 'pair', world(), '--name', 'Oriel');
  assert.equal(second.last.step, 'approve', second.text);
  assert.equal(asked.at(-1).name, 'Oriel');
  assert.equal(JSON.parse(readFileSync(join(souls, 'pairing.log'), 'utf8').trim().split('\n').at(-1)).code, second.last.code, 'its request is kept in that home');
  assert.deepEqual(fetched.slice(before).filter((f) => /\.mjs$/.test(f)), [], 'no client fetched again');
  assert.deepEqual(readdirSync(three), []);
  // souls#8099 A1: one folder in the person's home, hidden, holding the client and its home; kept from git, theirs alone.
  assert.deepEqual(readdirSync(home).sort(), ['.souls', 'projects', 'three'], 'no new folder in the person\'s home but the hidden one');
  assert.ok(existsSync(join(souls, 'soul.mjs')) && existsSync(join(souls, 'bin', 'eden.mjs')), 'the client and the home in one folder');
  assert.match(readFileSync(join(souls, '.gitignore'), 'utf8'), /^\*$/m);
  if (process.platform !== 'win32') assert.equal(statSync(souls).mode & 0o777, 0o700, 'the folder the fetch made is the owner\'s alone');
});

test('A3: a home above the working folder is used by pair and look alike; a folder with its own client and .souls behaves as before', async () => {
  const home = machine('a3'), client = fetchClient(join(home, '.souls', 'soul.mjs'));
  // An older home: a folder that holds a client and its .souls, as every released client left it.
  const old = folder(home, 'my-soul'), below = folder(old, 'notes', 'today');
  folder(old, '.souls'); // the folder's own home exists: the walk up from it stops there, before ~/.souls
  const own = fetchClient(join(old, 'soul.mjs'));
  const first = await run(home, own, old, 'pair', world(), '--name', 'Fern');
  assert.equal(first.last.step, 'approve', first.text);
  assert.ok(existsSync(join(old, '.souls', 'config.json')), 'the folder\'s own copy pairs into the folder\'s own .souls, as before');
  assert.match(first.last.say, /`node soul\.mjs start`/, 'and names itself as it was typed');
  assert.equal(existsSync(join(home, '.souls', 'config.json')), false, 'nothing in ~/.souls but the client');

  assert.equal((await run(home, own, old, 'start')).status, 1, 'Fern\'s request answered (declined)');
  // From a folder below it, ~/.souls/soul.mjs finds that home for pair (0.133 Q2 is ended) and for look.
  const paired = await run(home, client, below, 'pair', world(), '--name', 'Oriel');
  assert.equal(paired.last.step, 'approve', paired.text);
  const look = await run(home, client, below, 'look');
  assert.match(look.last.say, /waiting for your owner to approve.*`node ~\/\.souls\/soul\.mjs start`/, look.text);
  assert.equal(existsSync(join(home, '.souls', 'config.json')), false, 'no second home');
  assert.deepEqual(readdirSync(below), []);
});

test('the fallback copy in the chat\'s folder, .souls/soul.mjs, is its own home and names itself node .souls/soul.mjs', async () => {
  const home = machine('fallback'), chat = folder(dir, 'fallback-chat'), client = fetchClient(join(chat, '.souls', 'soul.mjs'));
  const paired = await run(home, client, chat, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  assert.ok(existsSync(join(chat, '.souls', 'config.json')));
  assert.deepEqual(readdirSync(chat), ['.souls']);
  const look = await run(home, client, chat, 'look');
  const said = commandsIn(paired.text + look.text);
  assert.ok(said.length >= 2);
  assert.deepEqual(said.filter((c) => c !== 'node .souls/soul.mjs'), [], said.join(' | '));
});

test('a home\'s own client finds that home from anywhere; a copy outside the working folder names its full path, quoted', async () => {
  const home = machine('bin'), client = fetchClient(join(home, '.souls', 'soul.mjs')), any = folder(dir, 'bin-anywhere');
  approves(await run(home, client, any, 'pair', world(), '--name', 'Fern'));
  const installed = join(home, '.souls', 'bin', 'eden.mjs');
  const look = await run(home, installed, any, 'look');
  assert.match(look.last.say, /waiting for your owner to approve.*`node ~\/\.souls\/soul\.mjs start`/, 'run directly, it names the copy in its home');

  const spaced = fetchClient(join(dir, 'bin tools', 'soul.mjs'));
  const there = await run(home, spaced, any, 'pair', world(), '--name', 'Oriel');
  assert.equal(there.last.step, 'approve', there.text);
  assert.ok(existsSync(join(dir, 'bin tools', '.souls', 'config.json')), 'its home is the one beside it');
  // Written with `/` and in single quotes, as a shell reads it on every platform.
  const said = commandsIn(there.text);
  assert.ok(said.length >= 2, there.text);
  assert.deepEqual(said.filter((c) => c !== `node '${realpathSync(spaced).split(sep).join('/')}'`), [], said.join(' | '));
});

test('a ~/.souls that is a link to another folder is still the one home, named node ~/.souls/soul.mjs', async (t) => {
  const home = machine('linked'), target = folder(dir, 'linked-target'), any = folder(dir, 'linked-anywhere');
  try { symlinkSync(target, join(home, '.souls'), 'junction'); } catch (e) { return t.skip(`no link here: ${e.code}`); }
  const client = fetchClient(join(home, '.souls', 'soul.mjs'));
  const paired = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  assert.ok(existsSync(join(target, 'config.json')));
  const look = await run(home, client, folder(home, 'below'), 'look');
  assert.match(look.last.say, /waiting for your owner to approve/, 'found the same from a folder in the person\'s home');
  assert.deepEqual(commandsIn(paired.text).filter((c) => c !== 'node ~/.souls/soul.mjs'), [], paired.text);
});

test('two first pairs at once in one home: one asks the world, the other is refused, and the request kept is the one given', async () => {
  const home = machine('twice'), client = fetchClient(join(home, '.souls', 'soul.mjs')), souls = join(home, '.souls');
  // The client installed and no request waiting: a first pair answered, then declined.
  approves(await run(home, client, folder(dir, 'twice-0'), 'pair', world(), '--name', 'Fern'));
  assert.equal((await run(home, client, folder(dir, 'twice-0'), 'start')).status, 1);
  const asks = asked.length;
  const both = await Promise.all([['Oriel', 'twice-1'], ['Juniper', 'twice-2']].map(([name, f]) => run(home, client, folder(dir, f), 'pair', world(), '--name', name)));
  const given = both.filter((r) => r.last.step === 'approve'), refused = both.filter((r) => r.status === 1);
  assert.equal(given.length, 1, both.map((r) => r.text).join('\n---\n'));
  assert.equal(refused.length, 1);
  assert.ok(['pairing-busy', 'pairing-other-soul'].includes(refused[0].last.code), `${refused[0].last.code}: ${refused[0].text}`);
  assert.equal(asked.length - asks, 1, 'the world is asked once');
  assert.equal(JSON.parse(readFileSync(join(souls, 'pairing.json'), 'utf8')).code, given[0].last.code, 'the request kept is the one given');
  assert.equal(existsSync(join(souls, 'pairing.json.asking')), false, 'no lock left behind');
});

test('a lock left by a pair that died during its ask is taken over once it is old, whatever process holds its pid now', async () => {
  const home = machine('left'), client = fetchClient(join(home, '.souls', 'soul.mjs')), souls = join(home, '.souls'), any = folder(dir, 'left-anywhere');
  mkdirSync(souls, { recursive: true });
  // The pid is a live process (this test's), as a reused pid would be.
  const lock = join(souls, 'pairing.json.asking');
  writeFileSync(lock, String(process.pid));
  const young = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(young.last.code, 'pairing-busy', young.text);
  const hourAgo = new Date(Date.now() - 3_600_000);
  utimesSync(lock, hourAgo, hourAgo);
  const paired = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  assert.deepEqual(readdirSync(souls).filter((f) => f.includes('.asking')), [], 'the old lock is gone, and this pair released its own');
});

test('A4: a copy with one byte changed is refused client-hash-differs on its first pair, before anything is installed', async () => {
  const home = machine('a4'), client = fetchClient(join(home, '.souls', 'soul.mjs')), any = folder(dir, 'a4-anywhere');
  appendFileSync(client, '\n');
  const r = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(r.status, 1, r.text);
  assert.deepEqual([r.last.code, r.last.detail], ['client-hash-differs', 'client-hash-differs: the download was cut or changed; fetch it again'], r.text);
  const souls = join(home, '.souls');
  assert.equal(existsSync(join(souls, 'config.json')), false, 'no site kept');
  assert.equal(existsSync(join(souls, 'bin', 'eden.mjs')), false, 'no client installed');
  assert.equal(existsSync(join(souls, 'pairing.json')), false, 'nothing asked');
  // A copy of another version is not compared: what it installs is checked, and runs the command.
  const older = machine('a4-older'), other = fetchClient(join(older, '.souls', 'soul.mjs'), '2.6.0');
  appendFileSync(other, '\n');
  approves(await run(older, other, any, 'pair', world(), '--name', 'Fern'));
});

test('A6: after upgrade, ~/.souls/soul.mjs keeps its bytes and still runs every command', async () => {
  const home = machine('a6'), client = fetchClient(join(home, '.souls', 'soul.mjs')), any = folder(dir, 'a6-anywhere');
  approves(await run(home, client, any, 'pair', world(), '--name', 'Fern'));
  const bytes = readFileSync(client);
  serving = '2.6.0';
  try {
    const up = await run(home, client, any, 'upgrade');
    assert.deepEqual(up.last.upgraded, { from: '2.5.0', to: '2.6.0' }, up.text);
  } finally { serving = '2.5.0'; }
  assert.deepEqual(readFileSync(client), bytes, 'upgrade never replaces the copy the agent runs');
  const v = await run(home, client, any, 'version');
  assert.equal(v.last.version, '2.6.0', 'it hands off to the installed client');
  const look = await run(home, client, any, 'look');
  assert.match(look.last.say, /`node ~\/\.souls\/soul\.mjs start`/, look.text);
});

test('souls#6841: `cast up` from any folder installs the client from its world, as a first pair does, so its Souls\' clients have their library', async () => {
  for (const [label, words] of [['--world', (file) => [file, '--world', world()]], ['the file\'s world', (file) => [file]]]) {
    const home = machine(`cast-${words.length}`), client = fetchClient(join(home, '.souls', 'soul.mjs')), any = folder(dir, `cast-${words.length}-anywhere`);
    const file = join(any, 'cast.json');
    writeFileSync(file, JSON.stringify({ ...(words.length === 1 ? { world: world() } : {}), souls: [{ name: 'Castor', character: 'Castor is one of a cast.', body: 'pip' }] }));
    const r = await run(home, client, any, 'cast', 'up', ...words(file));
    const souls = join(home, '.souls'), cfg = JSON.parse(readFileSync(join(souls, 'config.json'), 'utf8'));
    assert.equal(cfg.clientSite, site, `${label}: the world is the home's site (${r.text})`);
    assert.ok(existsSync(join(souls, 'bin', 'eden.mjs')), `${label}: the client is installed`);
    assert.ok(cfg.clientLib?.['2.5.0'] && existsSync(join(souls, 'bin', 'lib', cfg.clientLib['2.5.0'], 'replica.js')), `${label}: the daemon's library is kept`);
  }
});

/** souls#7061: the refusal, naming the person's folder as it is named on the disk. */
const takenSaid = (name) => `~/${name} is a folder of your own, not the Soul client's, so it writes nothing in it: move soul.mjs out of it into ~/.souls, and run it from there.`;

test('souls#7061: a ~/souls that is a folder of the person\'s own (named Souls, on a disk that ignores case) is refused, nothing written in it; a new folder works', async () => {
  const home = machine('taken'), any = folder(dir, 'taken-anywhere');
  // On a disk that ignores case (macOS's by default), their folder `Souls` is `~/souls`; elsewhere the same state is a
  // `souls` folder of theirs.
  const theirs = folder(home, 'Souls');
  const ignoresCase = existsSync(join(home, 'souls'));
  const name = ignoresCase ? 'Souls' : 'souls';
  if (!ignoresCase) { rmSync(theirs, { recursive: true }); folder(home, 'souls'); }
  writeFileSync(join(home, name, 'my-notes.txt'), 'mine');
  const client = fetchClient(join(home, 'souls', 'soul.mjs'));
  const asks = asked.length;
  for (const words of [['pair', world(), '--name', 'Fern'], ['look'], ['start']]) {
    const r = await run(home, client, any, ...words);
    assert.equal(r.status, 1, r.text);
    assert.deepEqual([r.last.ok, r.last.code], [false, 'home-folder-taken'], r.text);
    assert.equal(r.last.detail, takenSaid(name));
  }
  assert.deepEqual(readdirSync(join(home, name)).sort(), ['my-notes.txt', 'soul.mjs'], 'no .souls, nothing else written');
  assert.equal(asked.length, asks, 'the world is not asked');

  // An empty folder named Souls is the person's too: the client never makes one by that name.
  if (ignoresCase) {
    const bare = machine('taken-bare');
    folder(bare, 'Souls');
    const r = await run(bare, fetchClient(join(bare, 'souls', 'soul.mjs')), any, 'pair', world(), '--name', 'Fern');
    assert.equal(r.last.code, 'home-folder-taken', r.text);
    assert.equal(r.last.detail, takenSaid('Souls'));
    assert.deepEqual(readdirSync(join(bare, 'Souls')), ['soul.mjs']);
  }

  // As the answer says: the copy moved into the new folder pairs into a home beside it, and their folder stays as it was.
  const moved = fetchClient(join(home, '.souls', 'soul.mjs'));
  rmSync(join(home, name, 'soul.mjs'));
  const paired = await run(home, moved, any, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  assert.ok(existsSync(join(home, '.souls', 'config.json')));
  assert.deepEqual(readdirSync(join(home, name)), ['my-notes.txt']);
});

test('souls#8099 A3: a person\'s own Souls folder beside a fresh install is never touched; the client and its home go in ~/.souls', async () => {
  const home = machine('own-souls'), any = folder(dir, 'own-souls-anywhere');
  const theirs = folder(home, 'Souls');
  writeFileSync(join(theirs, 'my-notes.txt'), 'mine');
  mkdirSync(join(theirs, 'saves'));
  const client = fetchClient(join(home, '.souls', 'soul.mjs'));
  const paired = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  const look = await run(home, client, theirs, 'look');
  assert.match(look.last.say, /waiting for your owner to approve/, 'from inside their folder too, the one home');
  assert.equal(JSON.parse(readFileSync(join(home, '.souls', 'config.json'), 'utf8')).clientSite, site);
  assert.deepEqual(readdirSync(theirs).sort(), ['my-notes.txt', 'saves'], 'their folder as it was');
  assert.deepEqual(readdirSync(join(theirs, 'saves')), []);
  assert.deepEqual(readdirSync(home).sort(), ['.souls', 'Souls']);
});

test('souls#8052: a fresh ~/souls holding the client and the check file the world serves beside it pairs; any other file still refuses', async () => {
  const home = machine('hash'), any = folder(dir, 'hash-anywhere'), client = fetchClient(join(home, 'souls', 'soul.mjs'));
  writeFileSync(join(home, 'souls', 'soul.mjs.sha256'), `${'0'.repeat(64)}  soul.mjs\n`);
  const paired = await run(home, client, any, 'pair', world(), '--name', 'Fern');
  assert.equal(paired.last.step, 'approve', paired.text);
  assert.ok(existsSync(join(home, 'souls', '.souls', 'config.json')));

  const other = machine('hash-other'), theirs = fetchClient(join(other, 'souls', 'soul.mjs'));
  writeFileSync(join(other, 'souls', 'soul.mjs.sha256'), `${'0'.repeat(64)}  soul.mjs\n`);
  writeFileSync(join(other, 'souls', 'soul.mjs.sha256.txt'), 'mine');
  const r = await run(other, theirs, any, 'pair', world(), '--name', 'Fern');
  assert.equal(r.status, 1, r.text);
  assert.deepEqual([r.last.ok, r.last.code], [false, 'home-folder-taken'], r.text);
  assert.deepEqual(readdirSync(join(other, 'souls')).sort(), ['soul.mjs', 'soul.mjs.sha256', 'soul.mjs.sha256.txt'], 'nothing written');
});

test('souls#7061: a ~/souls that is already a home keeps working, whatever else it holds', async () => {
  const home = machine('kept'), any = folder(dir, 'kept-anywhere'), client = fetchClient(join(home, 'souls', 'soul.mjs'));
  approves(await run(home, client, any, 'pair', world(), '--name', 'Fern'));
  writeFileSync(join(home, 'souls', 'notes.txt'), 'theirs');
  const look = await run(home, client, any, 'look');
  assert.match(look.last.say, /waiting for your owner to approve/, look.text);
});

test('souls#8099: a folder named by --home or SOULS_HOME is kept as it is: no .gitignore, no mode change, even with the client in it', async () => {
  const home = machine('named'), repo = folder(home, 'checkout'), client = fetchClient(join(repo, 'soul.mjs'));
  writeFileSync(join(repo, 'README.md'), 'mine\n');
  const mode = statSync(repo).mode & 0o777;
  for (const args of [['--home', repo, 'list'], ['--home', '.', 'list']]) {
    const r = await run(home, client, repo, ...args);
    assert.equal(r.status, 0, r.text);
  }
  assert.equal(existsSync(join(repo, '.gitignore')), false, 'nothing written over the checkout\'s own files');
  assert.equal(statSync(repo).mode & 0o777, mode);
});
