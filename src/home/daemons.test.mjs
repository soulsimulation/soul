// #5893: `daemons`, `reap` and `doctor`'s report across homes. The parsing is checked on fixed process-table text
// (macOS/Linux `ps` and Windows' PowerShell rows); the whole path on real processes: stand-in daemons, started as the
// client starts its own (`<client>/daemon/daemon.mjs --home <home> --soul <id> --pkg <pkg>`), are found by this
// machine's `ps`, asked over their sockets and stopped. Only this test's own homes are ever reaped.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { windowsTable } from '../away/process.mjs';
import { daemonOf, daemons, elapsed, processes, reap, reapable, reapReason } from './daemons.mjs';
import { doctorCommand } from './doctor.mjs';
import { doctor } from './commands.mjs';
import { THIS_HOME_ONLY, clientOf, outdated } from './home.mjs';

const HOME_MJS = fileURLToPath(new URL('./home.mjs', import.meta.url));
// A Unix socket is a file in its home and goes with it; a Windows named pipe is no file, so a daemon whose home was
// removed still answers there, and is stopped by asking.
const PIPES = process.platform === 'win32';

const dir = mkdtempSync(join(tmpdir(), 'souls-reap-'));
const kids = [];
after(async () => {
  // Windows has no process groups: each child is stopped by its own handle, or the test process never exits.
  for (const k of kids) if (k.exitCode === null && k.signalCode === null) { try { if (k.detached && process.platform !== 'win32') process.kill(-k.pid, 'SIGKILL'); else k.kill('SIGKILL'); } catch { /* gone */ } }
  // Each has ended before the folder goes; Windows may hold an ended process's folder a moment longer (souls#6926).
  await Promise.all(kids.map(ended));
  await removeDir(dir);
});

test('a client is named by its unpacked folder; older is by version, and a daemon naming none is from before', () => {
  assert.deepEqual(clientOf('/h/.souls/bin/client/0.155.0-0123456789abcdef/v2/client/src/daemon/daemon.mjs'), { version: '0.155.0', digest: '0123456789abcdef' });
  assert.deepEqual(clientOf('C:\\h\\.souls\\bin\\client\\0.9.10-0123456789abcdef\\v2\\x.mjs'), { version: '0.9.10', digest: '0123456789abcdef' });
  assert.deepEqual(clientOf('/repo/v2/client/src/daemon/daemon.mjs'), { version: null, digest: null });
  assert.equal(outdated({ version: '0.154.9' }, '0.155.0'), true);
  assert.equal(outdated({ version: '0.155.0' }, '0.155.0'), false);
  assert.equal(outdated({ version: '0.156.0' }, '0.155.0'), false);
  assert.equal(outdated(undefined, '0.155.0'), true, 'a daemon from before 0.155 names no client');
  assert.equal(outdated({ version: null }, '0.155.0'), false, 'source is never older');
  assert.equal(outdated({ version: '0.1.0' }, null), false, 'no current client known');
});

test('ps and PowerShell rows give each daemon with its home, Soul, client, memory and uptime; other processes are dropped', () => {
  assert.equal(elapsed('05:07'), 307); assert.equal(elapsed('02:00:01'), 7201); assert.equal(elapsed('3-00:00:10'), 259210);
  const ps = [
    '  101  20480     1-02:03:04 /usr/bin/node /a b/.souls/bin/client/0.154.0-0123456789abcdef/v2/client/src/daemon/daemon.mjs --home /a b/.souls --soul s_one-1 --pkg /a b/.souls/bin/lib/x --ready-fd 3',
    '  102   1024          00:09 /usr/bin/node /repo/v2/client/src/daemon/daemon.mjs --home /r/.souls --soul c_god-2 --pkg /repo/v2/target/wasm-load/pkg',
    '  103   1024          00:09 /usr/bin/node /repo/v2/client/src/cli/souls.mjs look --soul s_one-1',
    '  104   1024          00:09 vim daemon.mjs',
  ].join('\n');
  assert.deepEqual(processes({ platform: 'darwin', uid: 501, exec: (cmd, args) => { assert.equal(cmd, 'ps'); assert.deepEqual(args.slice(0, 2), ['-U', '501']); return ps; } }), [
    { pid: 101, home: '/a b/.souls', soul: 's_one-1', client: { version: '0.154.0', digest: '0123456789abcdef' }, rssBytes: 20480 * 1024, upS: 93784 },
    { pid: 102, home: '/r/.souls', soul: 'c_god-2', client: { version: null, digest: null }, rssBytes: 1048576, upS: 9 },
  ]);
  // Windows' rows (away/process.mjs `windowsTable`): pid, parent, start in ms, working set, and a daemon's command line alone.
  const win = [
    `7\t4\t${Date.now() - 60_000}\t5000\t"C:\\node\\node.exe" "C:\\U s\\.souls\\bin\\client\\0.155.0-0123456789abcdef\\v2\\client\\src\\daemon\\daemon.mjs" --home "C:\\U s\\.souls" --soul s_w-1 --pkg "C:\\U s\\.souls\\bin\\lib\\l"`,
    '8\t4\t1765000000000\t1024\t', '0\t0\t\t8192\t',
  ].join('\r\n');
  assert.deepEqual(processes({ platform: 'win32', exec: (cmd) => { assert.equal(cmd, 'powershell.exe'); return win; } }),
    [{ pid: 7, home: 'C:\\U s\\.souls', soul: 's_w-1', client: { version: '0.155.0', digest: '0123456789abcdef' }, rssBytes: 5000, upS: 60 }]);
  assert.equal(daemonOf('node other.mjs --home /x --soul s_a --pkg y'), null);
});

test('soul#316: one command reads Windows\' process table once, for its daemons and every home\'s away turn', () => {
  const h = join(dir, 'once'), reads = [];
  mkdirSync(join(h, 'away'), { recursive: true });
  writeFileSync(join(h, 'away', 'child.json'), JSON.stringify({ pid: 400, started: 1000, turnId: 'one-read' }));
  const exec = (file) => { reads.push(file); return [`400\t4\t1000\t4096\t`, `9\t4\t900\t4096\tnode ${join(dir, 'x', 'daemon', 'daemon.mjs')} --home ${h} --soul s_once-1 --pkg p`].join('\n'); };
  const found = reapable({ home: h, platform: 'win32', exec, kill: () => {} });
  assert.deepEqual(found.children, [{ home: h, pid: 400 }], 'the turn left with no dispatcher is found');
  assert.deepEqual(found.daemons.map((d) => [d.pid, d.reason]), [[9, 'soul-removed']]);
  assert.deepEqual(reads, ['powershell.exe'], 'one PowerShell for both');
});

// On Windows, the real read: this test's own process is in it, under its parent, started before now.
test('soul#316: Windows\' real process table names this process, its parent and its start', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const t = Date.now(), rows = windowsTable(), took = Date.now() - t;
  console.log(`# one read of Windows' process table: ${took} ms, ${rows.length} processes`);
  const me = rows.find((r) => r.pid === process.pid);
  assert.ok(me, 'this process is in the table');
  assert.equal(me.parent, process.ppid);
  assert.ok(me.started <= t && me.started > t - process.uptime() * 1000 - 60_000, `started ${me.started}, now ${t}`);
  assert.equal(me.daemon, '', 'a command line other than a daemon\'s is never read out');
});

// --- Real processes ---------------------------------------------------------------------------------------------
const HEX = '0123456789abcdef';
/** A stand-in daemon at a client folder of `version`: answers status and stop on the Soul's socket as the real one does. */
function clientAt(version) {
  const file = join(dir, 'c', 'bin', 'client', `${version}-${HEX}`, 'v2', 'client', 'src', 'daemon', 'daemon.mjs');
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, `import { createServer } from 'node:net';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { atSocket } from ${JSON.stringify(pathToFileURL(HOME_MJS).href)};
const arg = (n) => process.argv[process.argv.indexOf(n) + 1];
const home = arg('--home'), soul = arg('--soul'), rt = join(home, 'souls', soul, 'runtime');
mkdirSync(rt, { recursive: true }); rmSync(join(rt, 'daemon.sock'), { force: true });
const server = createServer((c) => { let b = ''; c.on('data', (d) => { b += d; const k = b.indexOf('\\n'); if (k < 0) return; const req = JSON.parse(b.slice(0, k));
  if (req.op === 'stop') { if (req.quit) writeFileSync(join(rt, 'quit.json'), '{}'); server.close(); c.end('{"ok":true}\\n', () => process.exit(0)); return; }
  c.end(JSON.stringify({ ok: true, soul, pid: process.pid, world: 'w', connected: true, upMs: 4000, rssBytes: 777, daemonClient: { version: ${JSON.stringify(version)}, digest: '${HEX}' }, lastCommand: { op: 'look', at: '2026-12-04T06:00:00.000Z' } }) + '\\n'); }); });
atSocket(join(rt, 'daemon.sock'), (at) => server.listen(at, () => process.stdout.write('ready\\n'))); // a named pipe on Windows
process.on('SIGTERM', () => process.exit(0));
`);
  return file;
}
function makeHome(name, souls, config = {}) {
  const home = join(dir, name, '.souls');
  for (const s of souls) mkdirSync(join(home, 'souls', s), { recursive: true });
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(souls.map((s) => [s, { w: { token: 'not-a-real-token' } }])) }), { mode: 0o600 });
  writeFileSync(join(home, 'config.json'), JSON.stringify(config));
  return home;
}
function run(file, home, soul) {
  const k = spawn(process.execPath, [file, '--home', home, '--soul', soul, '--pkg', join(home, 'bin', 'lib', 'x')], { stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(k);
  return new Promise((ok, fail) => { k.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(k); }); k.on('exit', (c) => fail(new Error(`stand-in exited ${c}`))); });
}
const ended = (k) => k.exitCode !== null || k.signalCode !== null ? Promise.resolve() : new Promise((r) => k.once('exit', r));

test('daemons lists every daemon across homes; doctor names what reap stops; reap stops exactly those, and orphaned turns', async () => {
  const now = clientAt('0.155.0'), old = clientAt('0.154.0');
  const h1 = makeHome('h1', ['s_a', 's_b', 's_d'], { client: '0.155.0', souls: { s_d: { retiredAt: '2026-12-01T00:00:00Z' } } });
  const h2 = makeHome('h2', ['s_c'], { client: '0.155.0' });
  const a = await run(now, h1, 's_a'), b = await run(old, h1, 's_b'), d = await run(now, h1, 's_d'), c = await run(now, h2, 's_c');
  rmSync(join(dir, 'h2'), { recursive: true, force: true }); // a home removed under its running daemon
  // An away turn's process group left by a dispatcher that died: its record, and a turn lock whose owner is gone.
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  child.detached = true; kids.push(child);
  mkdirSync(join(h1, 'away', 'turn.lock'), { recursive: true });
  writeFileSync(join(h1, 'away', 'child.json'), JSON.stringify({ pid: child.pid, started: Date.now(), turnId: 't1' }));
  writeFileSync(join(h1, 'away', 'turn.lock', 'owner.json'), JSON.stringify({ pid: 2 ** 30, token: 'x' }));

  // This machine's process table, kept to this test's homes: the owner's own daemons are never touched here.
  const list = (o) => processes(o).filter((r) => r.home.startsWith(dir));
  const seen = await daemons({ home: h1, list });
  const by = Object.fromEntries(seen.daemons.map((r) => [r.soul, r]));
  assert.deepEqual(Object.keys(by).sort(), ['s_a', 's_b', 's_c', 's_d']);
  assert.equal(by.s_a.pid, a.pid); assert.equal(by.s_a.home, h1); assert.equal(by.s_a.answering, true);
  assert.deepEqual(by.s_a.client, { version: '0.155.0', digest: HEX }); assert.equal(by.s_a.memoryBytes, 777); assert.equal(by.s_a.upS, 4);
  assert.deepEqual(by.s_a.lastCommand, { op: 'look', at: '2026-12-04T06:00:00.000Z' }); assert.equal(by.s_a.reap, null);
  assert.equal(by.s_b.client.version, '0.154.0'); assert.equal(by.s_b.reap, 'old-client');
  assert.equal(by.s_c.answering, PIPES); assert.ok(by.s_c.memoryBytes > 0); assert.ok(Number.isInteger(by.s_c.upS)); assert.equal(by.s_c.reap, 'home-gone');
  assert.equal(by.s_d.reap, 'retired');
  assert.deepEqual(seen.orphanTurns, [{ home: h1, pid: child.pid }]);

  const told = await doctor(h1, { list });
  assert.deepEqual(told.reap.daemons.map((r) => [r.soul, r.reason]).sort(), [['s_b', 'old-client'], ['s_c', 'home-gone'], ['s_d', 'retired']]);
  assert.deepEqual(told.reap.children, [{ home: h1, pid: child.pid }]); assert.equal(told.reap.then, 'reap');
  assert.equal(a.exitCode, null, 'doctor stops nothing');

  const done = await reap({ home: h1, list });
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.deepEqual(done.stopped.map((r) => [r.soul, r.by]).sort(), [['s_b', 'stop'], ['s_c', PIPES ? 'stop' : 'term'], ['s_d', 'stop']]);
  assert.deepEqual(done.orphanTurnsStopped, [{ home: h1, pid: child.pid }]);
  await Promise.all([b, c, d, child].map(ended));
  assert.ok(existsSync(join(h1, 'souls', 's_d', 'runtime', 'quit.json')), 'a retired Soul is stopped as quit, so Away does not start it again');
  assert.equal(existsSync(join(h1, 'souls', 's_b', 'runtime', 'quit.json')), false, 'an old client is stopped, not quit: its next start is the current one');
  assert.equal(existsSync(join(h1, 'away', 'child.json')), false);
  assert.equal(a.exitCode, null, 'a current daemon is left running');
  assert.deepEqual(reapable({ home: h1, list }), { daemons: [], children: [] });
  a.kill('SIGTERM'); await ended(a);
});

test('a reason is read from the home: removed Soul folder, no token, retired, old client', () => {
  const h = makeHome('h3', ['s_x', 's_y'], { client: '0.155.0', souls: { s_y: { retiredAt: 'x' } } });
  const current = { version: '0.155.0' };
  assert.equal(reapReason({ home: h, soul: 's_x', client: current }), null);
  assert.equal(reapReason({ home: h, soul: 's_gone', client: current }), 'soul-removed');
  mkdirSync(join(h, 'souls', 's_notoken'));
  assert.equal(reapReason({ home: h, soul: 's_notoken', client: current }), 'no-token');
  assert.equal(reapReason({ home: h, soul: 's_y', client: current }), 'retired');
  assert.equal(reapReason({ home: h, soul: 's_x', client: { version: '0.150.0' } }), 'old-client');
  assert.equal(reapReason({ home: h, soul: 's_x', client: { version: null } }), null, 'a source checkout is never old');
});

// soulsimulation#10300: a made-up process table; no process is read, asked or stopped.
test('reap reads the process table again before it ends a daemon that does not answer: a number given to another program meanwhile is left alone', async () => {
  const h = makeHome('again', ['s_a'], { client: '0.155.0' }), old = { version: '0.154.0', digest: HEX };
  const row = { pid: 12, home: h, soul: 's_a', client: old, rssBytes: 1, upS: 600 };
  const after = async (now) => {
    let reads = 0; const killed = [], tables = [];
    const done = await reap({ home: h, platform: 'win32', exec: () => '', table: () => [], kill: (pid, signal) => { if (signal) killed.push(pid); },
      list: (o) => { tables.push(typeof o.table); if (reads++ === 0) return [row]; if (now instanceof Error) throw now; return now; },
      ask: async () => { throw new Error('no answer'); } });
    assert.deepEqual(tables, ['function', 'undefined'], 'the second look is a read of its own, not the command\'s shared one');
    return [killed, done.stopped.map((d) => d.by), done.failed.map((d) => d.code)];
  };
  assert.deepEqual(await after([{ ...row, upS: 605 }]), [[12], ['term'], []], 'the same daemon, 5 s older, is ended');
  assert.deepEqual(await after([]), [[], ['gone'], []], 'its number is no daemon\'s any more');
  assert.deepEqual(await after([{ ...row, home: join(dir, 'else', '.souls') }]), [[], ['gone'], []], 'a daemon of another home has the number');
  assert.deepEqual(await after([{ ...row, client: { version: '0.155.0', digest: HEX } }]), [[], ['gone'], []], 'the same Soul, started anew with the home\'s client');
  assert.deepEqual(await after([{ ...row, upS: 2 }]), [[], ['gone'], []], 'the same command, started since the first look');
  assert.deepEqual(await after(Object.assign(new Error('no table'), { code: 'EAGAIN' })), [[], [], ['EAGAIN']], 'not read again: not ended');
});

test('a home that holds `this-home-only` keeps daemons, reap and doctor to itself and says how many it left out; without the file all is as before', async () => {
  const mine = makeHome('own', ['s_a', 's_b'], { client: '0.155.0' }), other = makeHome('theirs', ['s_c'], { client: '0.155.0' }), gone = join(dir, 'gone', '.souls');
  const old = { version: '0.154.0', digest: HEX }, row = (pid, home, soul, client = old) => ({ pid, home, soul, client, rssBytes: 1, upS: 1 });
  const table = [row(11, mine, 's_a', { version: '0.155.0', digest: HEX }), row(12, mine, 's_b'), row(13, other, 's_c'), row(14, gone, 's_d')], list = () => table;
  // an away turn left with no dispatcher in the other home
  mkdirSync(join(other, 'away'), { recursive: true });
  writeFileSync(join(other, 'away', 'child.json'), JSON.stringify({ pid: 400, started: 1000, turnId: 'theirs' }));
  const asked = [], killed = [], turns = [];
  const options = { home: mine, list, platform: 'win32', exec: () => '400\t4\t1000\t4096\t', kill: () => {}, stopChild: async (h) => { turns.push(h); return true; } };
  const ask = async (r) => { asked.push(r.pid); return { ok: false }; }, kill = (pid) => { killed.push(pid); };

  const all = reapable(options);
  assert.deepEqual([all.daemons.map((d) => d.pid), all.children.map((c) => c.home), 'otherHomes' in all], [[12, 13, 14], [other], false]);
  const seenAll = await daemons({ ...options, ask });
  assert.deepEqual([seenAll.daemons.map((d) => d.pid), seenAll.orphanTurns.length, 'otherHomes' in seenAll], [[11, 12, 13, 14], 1, false]);
  assert.match(seenAll.note, /in every home/);

  writeFileSync(join(mine, THIS_HOME_ONLY), '');
  asked.length = 0;
  const seen = await daemons({ ...options, ask });
  assert.deepEqual([seen.daemons.map((d) => d.pid), seen.orphanTurns, seen.otherHomes, asked], [[11, 12], [], 2, [11, 12]]);
  assert.match(seen.note, /left out: 2/);
  assert.equal(JSON.stringify(seen).includes(other), false, 'the other home is not named');
  const { otherHomes, daemons: old1, children } = reapable(options);
  assert.deepEqual([old1.map((d) => d.pid), children, otherHomes], [[12], [], 2]);
  asked.length = 0;
  const done = await reap({ ...options, ask, kill });
  assert.deepEqual([done.stopped.map((d) => d.pid), done.orphanTurnsStopped, done.otherHomes], [[12], [], 2]);
  assert.deepEqual([asked, killed, turns], [[12], [12], []], 'no client or turn of another home is asked or stopped');
  assert.match(done.say, /left out: 2/);

  // doctor: the same reach, said also where there is nothing to reap; the other home is held by the file of its own only
  const told = await doctorCommand(mine, [], { list, platform: 'win32', exec: options.exec });
  assert.deepEqual([told.reap.daemons.map((d) => d.pid), told.reap.children, told.otherHomes], [[12], [], 2]);
  assert.equal(JSON.stringify(told).includes(other), false);
  assert.deepEqual(reapable({ ...options, home: other }).daemons.map((d) => d.pid), [12, 13, 14], 'a home without the file reaches as before');
});
