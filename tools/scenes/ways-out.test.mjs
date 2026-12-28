// soulsimulation/soulsimulation#9535: whichever way a scene ends, what it started is stopped, nothing else is, and what
// stays is said. The real command with stand-ins for the engine's `run.sh`, the client and Claude Code; no world, no model.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import '../../test/guard.mjs';
import { processes } from '../../src/home/daemons.mjs';
import { lacking } from './play.mjs';
import { endGroup } from './world.mjs';

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-ways-out-'))), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
after(() => rmSync(dir, { recursive: true, force: true }));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Every stand-in ends by itself after a minute, so a red test leaves nothing either.
const RUN = `#!/bin/bash
trap 'exit 0' INT TERM
echo $$ >> "$PIDS"
[ -z "$SLOW" ] || { echo "Compiling worldd"; sleep 60; }
node "$(dirname "$0")/world.mjs" "$WHERE" & echo $! >> "$PIDS"
trap 'kill $! 2> /dev/null; wait; rm -rf "$WHERE"; exit 0' INT TERM
for k in $(seq 600); do sleep 0.1; done
`;
const WORLD = `import { createServer } from 'node:http'; import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const where = process.argv[2]; mkdirSync(where, { recursive: true });
writeFileSync(where + '/god', '#!/bin/sh\\necho \\'{"ok":true,"names":{}}\\'\\n', { mode: 0o755 });
const s = createServer((_q, a) => a.end(readFileSync(new URL('client.mjs', import.meta.url)))).listen(0, '127.0.0.1', () => console.log('world http://127.0.0.1:' + s.address().port + '/w/x/\\nsoul  ' + where + '/soul look\\nend   Ctrl-C'));
setTimeout(() => process.exit(), 60000);`;
const CLIENT = `import { spawn, spawnSync } from 'node:child_process'; import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const home = process.env.SOULS_HOME, [a, b, c] = process.argv.slice(2), file = home + '/daemon/daemon.mjs';
if (a === 'quit') { appendFileSync(process.env.HOME + '/../../quits', c + '\\n'); const p = home + '/souls/' + c + '/pid'; if (existsSync(p)) process.kill(Number(readFileSync(p, 'utf8'))); console.log('{"ok":true}'); process.exit(); }
mkdirSync(home + '/daemon', { recursive: true }); writeFileSync(file, 'setTimeout(() => {}, 60000)');
const souls = JSON.parse(readFileSync(c, 'utf8')).souls.map((s, k) => ({ name: s.name, id: 's_' + k }));
for (const s of souls) {
  const p = spawn(process.execPath, [file, '--home', home, '--soul', s.id, '--pkg', 'x'], { detached: true, stdio: 'ignore' }); p.unref();
  mkdirSync(home + '/souls/' + s.id, { recursive: true });
  if (HALF) process.exit(1); // it dies with one client started, and no pid kept
  writeFileSync(home + '/souls/' + s.id + '/pid', String(p.pid));
}
console.log(JSON.stringify({ ok: true, souls }));`;

/** Starts the command with its own temporary folder; `until`, what it prints before `then(play)` ends it. */
async function play(name, { minds = 'none', until, then = () => {}, env = {}, half = false, chat = '' }) {
  const own = join(dir, name), engine = join(own, 'engine'), tools = join(engine, 'v2/tools/dev'), tmp = join(own, 'tmp'), bin = join(own, 'bin'), pids = join(own, 'pids');
  for (const d of [tools, tmp, bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(tools, 'run.sh'), RUN); writeFileSync(join(tools, 'world.mjs'), WORLD);
  writeFileSync(join(tools, 'client.mjs'), CLIENT.replace('HALF', String(half))); writeFileSync(pids, '');
  writeFileSync(join(bin, 'claude'), `#!${process.execPath}\nrequire('node:fs').appendFileSync(process.env.PIDS, process.pid + '\\n'); console.log('chat open');\n${chat}\nsetTimeout(() => {}, 60000);`); chmodSync(join(bin, 'claude'), 0o755); writeFileSync(join(bin, 'caddy'), '', { mode: 0o755 });
  const p = spawn(process.execPath, [join(import.meta.dirname, 'play.mjs'), 'late-guest', '--engine', engine, '--minds', minds], { detached: true,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: tmp, PIDS: pids, WHERE: join(tmp, 'copy'), SLOW: '', SOULS_HOME: '', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((ok) => p.on('close', (code) => ok(code)));
  for (const end = Date.now() + 30_000; !out.includes(until); await sleep(50)) assert.ok(Date.now() < end && p.exitCode === null, `${name}: never said "${until}":\n${out}`);
  const homes = () => readdirSync(tmp).filter((f) => /^souls-scene-(?!client)/.test(f)).map((f) => join(tmp, f)), started = processes().filter((c) => c.home.startsWith(tmp)).map((c) => c.pid);
  await then({ p, pids: () => readFileSync(pids, 'utf8').trim().split('\n').map(Number), home: homes()[0] });
  const code = await Promise.race([ended, sleep(30_000).then(() => 'never ended')]), of = [...started, ...readFileSync(pids, 'utf8').trim().split('\n').map(Number)];
  return { code, out, started: started.length, runs: of.filter(alive), clients: processes().filter((c) => c.home.startsWith(tmp)).length, left: readdirSync(tmp),
    quits: existsSync(join(own, 'quits')) ? readFileSync(join(own, 'quits'), 'utf8').trim().split('\n').length : 0 };
}
const NOTHING = { runs: [], clients: 0, left: [] }, only = ({ runs, clients, left }) => ({ runs, clients, left });
const OPEN = 'Ctrl-C ends it.', signal = (s) => ({ p }) => p.kill(s);

test('whichever way a scene ends, its Souls\' clients, its world and its folders are gone', { skip: process.platform === 'win32' && 'the engine\'s run.sh needs a POSIX shell', timeout: 120_000 }, async () => {
  const ways = {
    'ctrl-c': [{ until: OPEN, then: signal('SIGINT') }, 0, 4],
    'ctrl-c twice': [{ until: OPEN, then: async ({ p }) => { p.kill('SIGINT'); await sleep(30); p.kill('SIGINT'); } }, 0, 4],
    'window closed': [{ until: OPEN, then: ({ p }) => { p.stdout.destroy(); p.stderr.destroy(); process.kill(-p.pid, 'SIGHUP'); } }, 129, 4],
    'sigterm': [{ until: OPEN, then: signal('SIGTERM') }, 143, 4],
    'sigterm with a chat': [{ minds: 'claude', until: 'chat open', then: signal('SIGTERM') }, 143, 4],
    'sigterm with a chat that will not go': [{ minds: 'claude', chat: "process.on('SIGTERM', () => {});", until: 'chat open', then: signal('SIGTERM') }, 143, 4],
    'window closed with a chat': [{ minds: 'claude', until: 'chat open', then: ({ p }) => process.kill(-p.pid, 'SIGHUP') }, 129, 4],
    'the chat crashes': [{ minds: 'claude', chat: 'process.exitCode = 3; process.exit();', until: 'chat open' }, 3, null],
    'the chat is hung up first': [{ minds: 'claude', chat: "process.kill(process.pid, 'SIGHUP');", until: 'chat open' }, 129, null],
    'one Soul does not join': [{ half: true, until: 'not every Soul joined' }, 1, null],
    'ctrl-c while the engine is built': [{ env: { SLOW: '1' }, until: 'Starting a world', then: async ({ p }) => { await sleep(700); p.kill('SIGINT'); } }, 0, 0],
    'the world is killed': [{ until: OPEN, then: ({ pids }) => process.kill(pids()[0], 'SIGKILL') }, 1, 4],
  };
  const came = await Promise.all(Object.entries(ways).map(async ([name, [how, code, started]]) => [name, await play(name.replace(/\W/g, '-'), how), code, started]));
  for (const [name, r, code, started] of came) {
    if (name === 'the world is killed') r.left = r.left.filter((f) => f !== 'copy' || !r.out.includes('its folder stays: ')); // the engine's own guard clears a real one
    assert.deepEqual([r.code, only(r)], [code, NOTHING], `${name}:\n${r.out}`);
    if (started !== null) assert.deepEqual([r.started, r.quits], [started, started], `${name}: the Souls' clients did run, and each was asked to quit`);
  }
});

test('what was played is kept, and said; what somebody else wrote there is left alone', { skip: process.platform === 'win32' && 'the engine\'s run.sh needs a POSIX shell', timeout: 60_000 }, async () => {
  const wrote = (what) => ({ p, home }) => { for (const [f, text] of Object.entries(what)) { mkdirSync(join(home, f, '..'), { recursive: true }); writeFileSync(join(home, f), text); } p.kill('SIGINT'); };
  const [played, notes] = await Promise.all([play('played', { until: OPEN, then: wrote({ '.souls/director/scenes.jsonl': '{"title":"The late guest"}\n' }) }), play('notes', { until: OPEN, then: wrote({ 'notes.md': 'mine' }) })]);
  for (const [r, files] of [[played, ['late-guest.md', 'played.scenes.jsonl']], [notes, ['notes.md']]]) {
    const kept = /^Kept in (.+?): (.+)\.$/m.exec(r.out);
    assert.deepEqual([r.code, r.runs, r.clients, r.left.length, kept?.[2].split(', '), readdirSync(kept[1]).sort()], [0, [], 0, 1, files, files], r.out);
  }
  assert.ok(!existsSync(join(dir, 'played/tmp/copy')));
});

test('without caddy one sentence says what is missing and where to get it, and nothing is started', () => {
  const own = join(dir, 'no-caddy'), tools = join(own, 'engine/v2/tools/dev'), tmp = join(own, 'tmp');
  for (const d of [tools, tmp]) mkdirSync(d, { recursive: true });
  writeFileSync(join(tools, 'run.sh'), `#!/bin/bash\ntouch '${join(own, 'started')}'\n`);
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'play.mjs'), 'late-guest', '--engine', join(own, 'engine')], { encoding: 'utf8', env: { ...process.env, PATH: join(own, 'bin'), CADDY: '', TMPDIR: tmp } });
  assert.deepEqual([r.status, r.stdout, existsSync(join(own, 'started')), readdirSync(tmp)], [2, '', false, []], r.stderr);
  assert.match(r.stderr, process.platform === 'win32' ? /^A world of its own needs macOS or Linux.* Nothing was started\.\n$/ : /^caddy is missing, .* How to get it: https:.*development\.md; .* Nothing was started\.\n$/);
  writeFileSync(join(own, 'mine'), '', { mode: 0o755 });
  const lacks = (of) => lacking('/e', { platform: 'linux', ...of });
  if (process.platform !== 'win32') assert.deepEqual([lacks({ caddy: join(own, 'mine') }), lacks({ caddy: 'mine', path: own })], [null, null]);
  assert.match(lacks({ caddy: `${own}/not-there` }), /not-there is missing/);
});

test('a group number that is another program\'s by now is not signalled; what the first program left behind is ended', { skip: process.platform === 'win32' && 'no process groups', timeout: 30_000 }, async () => {
  const other = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' }), ended = { pid: other.pid, exitCode: 0, signalCode: null }, left = once(other, 'exit');
  try {
    assert.equal(await endGroup({ ...ended, left: [] }, 300), true);
    assert.equal(await endGroup({ ...ended, left: [`${other.pid} Thu Jan 1 00:00:00 1970`] }, 300), true, 'the same number, started at another time');
    assert.equal(await endGroup({ ...ended, left: null }, 300), false, 'not known: said, not signalled');
    assert.ok(alive(other.pid));
    const since = spawnSync('ps', ['-o', 'lstart=', '-p', String(other.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout.trim().replace(/\s+/g, ' ');
    assert.equal(await endGroup({ ...ended, left: [`${other.pid} ${since}`] }, 5000), true);
    assert.deepEqual(await left, [null, 'SIGTERM']);
  } finally { other.kill('SIGKILL'); }
});
