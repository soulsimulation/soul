// #6073 (K22): `doctor` and `doctor --fix`, each case from a deliberately broken home. Fabricated homes, tokens and
// worlds only; a world that "does not answer" is a closed port on this machine or a stand-in fetch.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { exportSoul, importSoul } from './commands.mjs';
import { holding } from './holder.mjs';
import { atSocket, runtimeOf } from './home.mjs';
import { request } from '../daemon/client.mjs';
import { openMemoryFolder } from '../soul/memory-folder.mjs';
import { LAST_GOOD, copiesSaid, damageOf, deadLocks, doctorCommand, withDoctor } from './doctor.mjs';
import { stopClient } from '../../tools/lib/stop-client.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { KEEPS_MODES } from '../../tools/lib/mode.mjs';

const CLI = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
const A = `s_${'ab'.repeat(16)}-1`, B = `s_${'ab'.repeat(16)}-2`;
const token = (id) => `soul-${id.slice(2)}.${'cd'.repeat(32)}`;
// Port 9 (discard) on this machine: nothing listens, so the world does not answer at once.
const EDEN = { url: 'http://127.0.0.1:9/w/eden', gateway: 'ws://127.0.0.1:9/w/eden/v2/ws' };
const put = (file, text, mode = 0o600) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text, { mode }); chmodSync(file, mode); };
const json = (file, value) => put(file, JSON.stringify(value, null, 2) + '\n');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const bytes = (file) => readFileSync(file);

function fixture(t, { worlds = { eden: EDEN }, souls = { [A]: { name: 'Mira', world: 'eden' } }, creds = { [A]: { eden: { token: token(A) } } } } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'k22-'))), home = join(dir, '.souls');
  t.after(() => removeDir(dir)); // a client it started may have only just ended, and still hold its folder (souls#6726)
  json(join(home, 'config.json'), { worlds, souls });
  json(join(home, 'credentials.json'), { souls: creds });
  for (const id of Object.keys(creds)) {
    put(join(home, 'souls', id, 'MEMORY.md'), 'The Soul’s own words.\n');
    put(join(home, 'souls', id, 'memory', 'people', 'friend.md'), 'A remembered friend.\n');
  }
  return { dir, home };
}
/** Every byte of the owner's data a repair must leave as it was: the logins and each Soul's own files. */
const ownerData = (home, ids = [A]) => [bytes(join(home, 'credentials.json')), ...ids.flatMap((id) => [bytes(join(home, 'souls', id, 'MEMORY.md')), bytes(join(home, 'souls', id, 'memory', 'people', 'friend.md'))])];

async function cli(home, args) {
  const child = spawn(process.execPath, [CLI, ...args], { cwd: dirname(home), env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.resume();
  const code = await new Promise((ok) => child.on('close', ok));
  assert.ok(!out.includes('cd'.repeat(32)), 'no token secret in any answer');
  return { code, value: JSON.parse(out.trim().split('\n').at(-1)) };
}
const none = async () => { throw new Error('no network in this test'); };

test('damaged settings: the last good copy is kept on each write, commands name doctor, and --fix puts it back', async (t) => {
  const { home } = fixture(t), config = join(home, 'config.json'), good = join(home, LAST_GOOD);
  assert.equal((await cli(home, ['list'])).code, 0);
  assert.deepEqual(bytes(good), bytes(config), 'a command keeps the settings as they read whole');
  assert.equal((await cli(home, ['default', 'Mira'])).value.ok, true);
  assert.equal(read(good).default, A, 'a command that writes the settings leaves its good copy');
  const whole = bytes(config), data = ownerData(home);

  put(config, '{"worlds": {"eden": ');   // cut short, as by a crash or a careless edit
  const failed = await cli(home, ['list']);
  assert.equal(failed.value.code, 'home-unreadable');
  assert.match(failed.value.doctor, /doctor --fix/);
  assert.deepEqual(bytes(good), whole, 'a damaged file never replaces the good copy');

  const told = (await cli(home, ['doctor'])).value;
  assert.equal(told.healthy, false);
  assert.deepEqual(told.problems.map((p) => [p.case, p.repair]), [['settings-damaged', 'fix']]);
  assert.match(told.say, /settings file.*damaged: it is not readable JSON/);
  assert.equal(told.then, 'doctor --fix');
  assert.equal(bytes(config).toString(), '{"worlds": {"eden": ', 'doctor alone changes nothing');

  const fixed = (await cli(home, ['doctor', '--fix'])).value;
  assert.equal(fixed.healthy, true, JSON.stringify(fixed));
  assert.deepEqual(fixed.fixed.map((f) => f.case), ['settings-damaged']);
  assert.deepEqual(bytes(config), whole);
  assert.equal(readFileSync(join(dirname(home), fixed.kept, 'config.damaged.json'), 'utf8'), '{"worlds": {"eden": ', 'the damaged file is kept');
  assert.deepEqual(ownerData(home), data);
  assert.equal((await cli(home, ['list'])).value.ok, true);
});

test('damaged settings with no good copy: reported, and nothing is changed', async (t) => {
  const { home } = fixture(t);
  put(join(home, 'config.json'), '[1, 2]');
  assert.equal(damageOf('[1, 2]'), 'it is not a settings object');
  const fixed = await doctorCommand(home, ['--fix'], { get: none });
  assert.deepEqual(fixed.problems.map((p) => [p.case, p.repair]), [['settings-damaged', 'none']]);
  assert.deepEqual(fixed.fixed, []);
  assert.equal(readFileSync(join(home, 'config.json'), 'utf8'), '[1, 2]');
});

test('stale worlds: one no Soul uses and that does not answer is reported, and dropped only when named', async (t) => {
  const { home } = fixture(t, { worlds: { eden: EDEN, blind91: { url: 'http://127.0.0.1:5891/' }, lamp: { url: 'http://127.0.0.1:4711/' }, kept: { url: 'http://127.0.0.1:7/' } } });
  const config = join(home, 'config.json'), data = ownerData(home), was = bytes(config);
  // eden is used and does not answer; lamp answers; blind91 and kept are stale.
  const get = async (url) => { if (url.includes(':4711')) return { status: 200 }; throw new Error('refused'); };
  const told = await doctorCommand(home, [], { get });
  assert.deepEqual(told.problems.map((p) => [p.case, p.subject, p.repair]), [['stale-world', 'blind91', 'owner'], ['stale-world', 'kept', 'owner']]);
  assert.match(told.problems[0].say, /World blind91 \(127\.0\.0\.1:5891\) is in the settings, but no Soul here uses it and it does not answer\./);
  assert.match(told.problems[0].fix, /owner says yes.*doctor --fix --drop blind91/);

  const unasked = await doctorCommand(home, ['--fix'], { get });
  assert.deepEqual(unasked.fixed, []);
  assert.deepEqual(bytes(config), was, 'no world is dropped without the owner\'s yes');
  assert.equal((await doctorCommand(home, ['--drop', 'blind91'], { get })).code, 'doctor-usage');

  const dropped = await doctorCommand(home, ['--fix', '--drop', 'blind91', 'eden'], { get });
  assert.equal(dropped.ok, false);
  assert.deepEqual(dropped.refused.map((r) => r.world), ['eden'], 'a world a Soul uses is never dropped');
  assert.deepEqual(Object.keys(read(config).worlds), ['eden', 'lamp', 'kept']);
  assert.deepEqual(read(join(home, '..', dropped.kept, 'config.json')), JSON.parse(was), 'the settings before are kept');
  assert.deepEqual(dropped.problems.map((p) => p.subject), ['kept']);
  assert.deepEqual(ownerData(home), data);
});

test('a Soul with no route: put back from the good copy, else the step is named; status names doctor', async (t) => {
  const { home } = fixture(t, { creds: { [A]: { eden: { token: token(A) } }, [B]: { far: { token: token(B) } } } });
  const config = join(home, 'config.json'), data = ownerData(home, [A, B]);
  put(join(home, LAST_GOOD), readFileSync(config));
  const now = read(config); delete now.worlds.eden; json(config, now);   // an agent's edit took the world out

  const told = await doctorCommand(home, [], { get: none });
  assert.deepEqual(told.problems.map((p) => [p.case, p.subject, p.world, p.repair]), [['no-route', A, 'eden', 'fix'], ['no-route', B, 'far', 'owner']]);
  assert.match(told.problems[0].say, /^Mira \(s_.*\) has a login for world eden, but the settings no longer name that world\.$/);
  assert.match(told.problems[1].fix, /pair <its world's address>.*owner approves/);

  const status = await cli(home, ['status', '--soul', A]);
  assert.equal(status.value.ok, false);
  assert.match(status.value.detail, /no-gateway/);
  assert.match(status.value.doctor, /doctor/, 'the failing command names doctor');
  assert.deepEqual(read(join(home, LAST_GOOD)).worlds.eden, EDEN, 'settings that lost a Soul\'s route never replace the good copy');

  const fixed = await doctorCommand(home, ['--fix'], { get: none });
  assert.deepEqual(fixed.fixed.map((f) => [f.case, f.soul]), [['no-route', A]]);
  assert.deepEqual(read(config).worlds.eden, EDEN);
  assert.deepEqual(fixed.problems.map((p) => p.subject), [B], 'what needs the owner is left, and said');
  assert.deepEqual(ownerData(home, [A, B]), data, 'no login or Soul file is touched');
});

test('a Soul of the earlier client has no route here: doctor names upgrade and does not do it', async (t) => {
  const { home } = fixture(t, { worlds: { eden: { url: 'https://soul.example/w/eden' } }, creds: { [A]: { eden: { token: 'an-earlier-client-token' } } } });
  const told = await doctorCommand(home, ['--fix'], { get: async () => ({ status: 200 }) });
  assert.deepEqual(told.problems.map((p) => [p.case, p.repair]), [['no-route', 'owner']]);
  assert.match(told.problems[0].say, /a Soul of the earlier client/);
  assert.match(told.problems[0].fix, /upgrade.*owner approves/);
  assert.deepEqual(told.fixed, []);
});

test('the client file: missing, or an old copy, is refreshed from the other and the old one kept', async (t) => {
  const { dir, home } = fixture(t), folder = join(dir, 'soul.mjs'), bin = join(home, 'bin', 'eden.mjs');
  const client = (v) => `#!/usr/bin/env node\nconst VERSION = "${v}";\nconst FILES = {};\n`;
  put(bin, client('0.155.0'), 0o755);
  const missing = await doctorCommand(home, [], { get: none });
  assert.deepEqual(missing.problems.map((p) => [p.case, p.subject]), [['client-missing', 'soul.mjs']]);
  assert.match(missing.problems[0].say, /guide runs `node soul\.mjs`, but there is no soul\.mjs/);
  await doctorCommand(home, ['--fix'], { get: none });
  assert.equal(readFileSync(folder, 'utf8'), client('0.155.0'));

  put(folder, client('0.150.0'), 0o755);
  const old = await doctorCommand(home, ['--fix'], { get: none });
  assert.deepEqual(old.fixed.map((f) => f.case), ['client-old']);
  assert.equal(readFileSync(folder, 'utf8'), client('0.155.0'));
  assert.equal(readFileSync(join(dir, old.kept, 'soul.mjs'), 'utf8'), client('0.150.0'), 'the old copy is kept');

  put(folder, '#!/usr/bin/env node\n// the earlier line: no FILES\nconst VERSION = "2.36.1";\n', 0o755);
  assert.match((await doctorCommand(home, [], { get: none })).problems[0].say, /a client of the earlier line/);

  // souls#7088: a soul-line copy older than the home's soul-line client is its launcher: it hands every command over.
  const soulLine = (v) => `#!/usr/bin/env node\nconst VERSION = "${v}";\nconst LINE = "soul";\nconst FILES = {};\n`;
  put(bin, soulLine('1.1.0'), 0o755); put(folder, soulLine('1.0.0'), 0o755);
  assert.deepEqual((await doctorCommand(home, [], { get: none })).problems, [], 'the launcher is not an old copy');
  put(bin, client('0.155.0'), 0o755);

  rmSync(bin); put(folder, client('0.155.0'), 0o755);
  const noBin = await doctorCommand(home, ['--fix'], { get: none });
  assert.deepEqual(noBin.fixed.map((f) => f.case), ['client-missing']);
  assert.equal(readFileSync(bin, 'utf8'), client('0.155.0'));
  assert.equal(noBin.healthy, true);
});

test('a client this computer\'s rules keep the chat from: doctor says so, names the owner, and changes nothing', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const { home } = fixture(t), rt = runtimeOf(home, A), healthy = async () => (await doctorCommand(home, [], { get: none, env: {} })).problems.filter((p) => p.case === 'client-blocked');
  mkdirSync(rt.dir, { recursive: true });
  assert.deepEqual(await healthy(), [], 'no client runs and one may be started');
  assert.deepEqual(readdirSync(rt.dir), [], 'the try leaves nothing behind');
  const server = createServer((c) => c.on('data', () => c.end('{"ok":true}\n')));
  await new Promise((ok) => atSocket(rt.socket, (p) => server.listen(p, ok)));
  t.after(() => server.close());
  assert.deepEqual(await healthy(), [], 'one that may be asked');
  chmodSync(rt.socket, 0o000);
  const [found, ...more] = await healthy();
  assert.deepEqual([found?.repair, more.length], ['owner', 0]);
  assert.match(found.subject, /Mira/);
  assert.match(found.fix, /owner/);
  chmodSync(rt.socket, 0o600); server.close(); rmSync(rt.socket, { force: true }); chmodSync(rt.dir, 0o500);
  t.after(() => { try { chmodSync(rt.dir, 0o700); } catch { /* gone */ } });
  assert.equal((await healthy()).length, 1, 'none runs and none may be started');
  chmodSync(rt.dir, 0o700);
});

test('a dead lock: reported, removed by --fix with a copy kept; a live holder is left; a daemon failure names doctor', async (t) => {
  const { home } = fixture(t, { souls: { [A]: { name: 'Mira', world: 'eden' }, [B]: { name: 'Say', world: 'eden' } }, creds: { [A]: { eden: { token: token(A) } }, [B]: { eden: { token: token(B) } } } });
  const rtA = runtimeOf(home, A), rtB = runtimeOf(home, B);
  json(rtA.lock, { pid: 2 ** 30, soul: A }); put(rtA.socket, 'dead socket');
  json(rtB.lock, { pid: process.pid, soul: B });   // alive: a daemon, or a move holding it
  const failed = { ok: false, code: 'daemon-not-started', detail: 'the daemon ended as it started (3)' };
  assert.match(withDoctor(failed, home).doctor, /doctor/);

  const told = (await cli(home, ['doctor'])).value;
  assert.deepEqual(told.problems.map((p) => [p.case, p.subject]), [['dead-lock', A]]);
  assert.match(told.problems[0].say, /^Mira \(s_.*\)'s background process ended but left its lock\.$/);
  assert.ok(existsSync(rtA.lock), 'doctor alone removes nothing');

  const fixed = (await cli(home, ['doctor', '--fix'])).value;
  t.after(() => stopClient(rtA));
  assert.deepEqual(fixed.fixed.map((f) => [f.case, f.soul]), [['dead-lock', A]]);
  // souls#6348: the repaired Soul's client is started to prove the repair, and now holds a lock of its own.
  assert.equal(fixed.healthy, true, JSON.stringify(fixed.problems));
  assert.notEqual(read(rtA.lock).pid, 2 ** 30);
  assert.ok(existsSync(rtB.lock), 'a live holder keeps its lock');
  assert.equal(read(join(dirname(home), fixed.kept, `${A}.daemon.lock`)).pid, 2 ** 30);
  assert.deepEqual(deadLocks(home), []);
  assert.equal(withDoctor(failed, home).doctor, undefined, 'with no dead lock, a daemon failure is its own');
  assert.equal((await stopClient(rtA)).ok, true);
});

test('souls#6348: a damaged daemon.json is its own case; --fix keeps and removes it, starts the client, and is healthy only when it starts', async (t) => {
  const { home } = fixture(t);
  const rt = runtimeOf(home, A), data = ownerData(home);
  // A process that died on the damaged file, holding its lock: the case as it is met.
  json(rt.lock, { pid: 2 ** 30, soul: A });
  put(rt.state, '{"cursor":"abc","sequence":12,"unan');

  const told = await doctorCommand(home, [], { get: none });
  assert.deepEqual(told.problems.map((p) => [p.case, p.subject, p.repair]).sort(), [['dead-lock', A, 'fix'], ['state-damaged', A, 'fix']]);
  assert.match(told.problems.find((p) => p.case === 'state-damaged').say, /^Mira \(s_.*\)'s saved client state \(runtime\/daemon\.json\) is damaged/);
  assert.ok(existsSync(rt.state), 'doctor alone removes nothing');

  // The client does not start: never healthy, and the reason is given.
  const asked = [];
  const failing = await doctorCommand(home, ['--fix'], { get: none, start: async (soul) => { asked.push(soul); throw Object.assign(new Error('the daemon ended as it started (1): v22.18.0'), { code: 'daemon-not-started' }); } });
  assert.deepEqual(failing.fixed.map((f) => [f.case, f.soul]).sort(), [['dead-lock', A], ['state-damaged', A]]);
  assert.deepEqual(asked, [A], 'the repaired Soul is started once');
  assert.equal(failing.healthy, false);
  assert.deepEqual(failing.problems.map((p) => [p.case, p.subject]), [['client-not-starting', A]]);
  assert.match(failing.say, /still does not start after the repair: the daemon ended as it started \(1\): v22\.18\.0/);
  assert.ok(!existsSync(rt.state));
  assert.equal(readFileSync(join(dirname(home), failing.kept, `${A}.daemon.json`), 'utf8'), '{"cursor":"abc","sequence":12,"unan');
  assert.deepEqual(ownerData(home), data);

  // The same repair with the real client: it starts, and only then is the home healthy.
  json(rt.lock, { pid: 2 ** 30, soul: A });
  put(rt.state, '');
  const fixed = await doctorCommand(home, ['--fix'], { get: none });
  t.after(() => stopClient(rt));
  assert.equal(fixed.healthy, true, JSON.stringify(fixed.problems));
  assert.deepEqual(fixed.fixed.map((f) => f.case).sort(), ['dead-lock', 'state-damaged']);
  const status = await request(rt.socket, { op: 'status' });
  assert.equal(status.soul, A);
  assert.equal(status.recovered, undefined, 'doctor took the file away first: the client had nothing to set aside');
  assert.equal((await stopClient(rt)).ok, true);

  // A Soul doctor did not repair is not started.
  const quiet = await doctorCommand(home, ['--fix'], { get: none, start: async () => assert.fail('started a Soul it did not repair') });
  assert.equal(quiet.healthy, true);
});

test('soulsimulation/soulsimulation#9898: doctor names a cut-off last memory line, and says what to do about a damaged one', async (t) => {
  const { home } = fixture(t), dir = join(home, 'souls', A, 'memory', 'log'), log = join(dir, 'memory-events.jsonl');
  const line = (n) => JSON.stringify({ version: 'eden-memory-folder/1', kind: 'event', value: { id: `ev:${n}`, type: 'gazetteer', at: '2026-12-01T10:00:00.000Z', places: [{ id: `place-${n}`, name: `Place ${n}`, goodFor: ['reading'] }] } });
  const ask = () => doctorCommand(home, ['--fix'], { get: none, start: async () => assert.fail('nothing was repaired') });
  put(log, `${line(1)}\n${line(2)}\n`);
  assert.equal((await ask()).healthy, true);

  const cut = `${line(1)}\n${line(2)}\n${line(3).slice(0, -40)}`; put(log, cut);
  const [first] = (await ask()).problems;
  assert.deepEqual([first.case, first.subject, first.repair], ['memory-cut', A, 'none']);
  assert.match(first.say, /^The last line of Mira \(s_.*\)'s memory log \(.*memory-events\.jsonl\) was cut off as it was written/);
  assert.match(first.fix, /^Nothing to do/);
  assert.equal(bytes(log).toString(), cut, 'doctor changes nothing');

  // The Soul's client sets it aside: no fault any more, and doctor says where the line is.
  openMemoryFolder(join(home, 'souls', A), { logs: join('memory', 'log'), mayMend: () => true });
  const after = await ask();
  assert.equal(after.healthy, true);
  assert.deepEqual(after.also.map((a) => [a.case, a.soul, a.files.length]), [['memory-line-kept', A, 1]]);
  assert.equal(readFileSync(join(home, after.also[0].files[0]), 'utf8'), line(3).slice(0, -40));

  const broken = `${line(1)}\n${line(2).slice(0, -20)}\n${line(3)}\n`; put(log, broken);
  const [damaged] = (await ask()).problems;
  assert.deepEqual([damaged.case, damaged.subject, damaged.repair, damaged.line], ['memory-damaged', A, 'owner', 2]);
  assert.match(damaged.say, /^Line 2 of Mira .* is damaged, so the Soul remembers nothing and nothing new is recorded/);
  assert.match(damaged.fix, /put the file back from a backup; or stop the Soul's client .*, keep a copy of the file, take line 2 out/);
  assert.equal(bytes(log).toString(), broken);
  put(log, `${line(1)}\n${line(3)}\n`);
  assert.equal((await ask()).healthy, true, 'as doctor said: with the line taken out, the memory reads');

  // Another version, and an event type and a field added to this one: whole lines, never to be taken out.
  for (const [from, to] of [['eden-memory-folder/1', 'eden-memory-folder/2'], ['"gazetteer"', '"dream"'], ['"places"', '"weather":"rain","places"']]) {
    assert.ok(line(2).includes(from));
    put(log, `${line(1)}\n${line(2).replace(from, to)}\n${line(3)}\n`);
    const [newer] = (await ask()).problems;
    assert.match(newer.say, /^Line 2 .* of a form this client does not know.*A newer client may have written it/);
    assert.match(newer.fix, /upgrade/); assert.doesNotMatch(newer.fix, /take line/);
  }
  put(log, `${line(1)}\n5\n${line(3)}\n`);
  assert.match((await ask()).problems[0].say, /^Line 2 .* is damaged/, 'no record at all is no newer form');
});

test('souls#6346: a world in use with no history is named; --fix writes what the world names and keeps the old settings', async (t) => {
  const { home } = fixture(t);
  const config = join(home, 'config.json'), before = bytes(config), data = ownerData(home);
  const asked = [];
  const get = async (url) => {
    asked.push(url);
    if (url === 'http://127.0.0.1:9/w/eden/v1/bootstrap') return { ok: true, status: 200, json: async () => ({ world: 'eden', history: '/s/w/abc/history' }) };
    throw new Error('refused');
  };
  const told = await doctorCommand(home, [], { get });
  assert.deepEqual(told.problems.map((p) => [p.case, p.subject, p.found, p.repair]), [['no-history', 'eden', 'http://127.0.0.1:9/s/w/abc/history/', 'fix']]);
  assert.equal(told.then, 'doctor --fix');
  assert.deepEqual(bytes(config), before, 'doctor alone changes nothing');

  const fixed = await doctorCommand(home, ['--fix'], { get });
  assert.deepEqual(fixed.fixed.map((f) => [f.case, f.world]), [['no-history', 'eden']]);
  assert.equal(read(config).worlds.eden.history, 'http://127.0.0.1:9/s/w/abc/history/');
  assert.equal(read(config).worlds.eden.gateway, EDEN.gateway);
  assert.deepEqual(bytes(join(home, fixed.kept.replace(/^\.souls\//, ''), 'config.json')), before, 'the old settings are kept');
  assert.equal(fixed.healthy, true);
  assert.deepEqual(ownerData(home), data);

  // A world that publishes none is a note, never a problem.
  const { home: bare } = fixture(t);
  const quiet = await doctorCommand(bare, [], { get: none });
  assert.equal(quiet.healthy, true);
  // On Windows doctor also notes it cannot check that credentials.json is private (souls#6347).
  assert.deepEqual(quiet.notes.map((n) => [n.case, n.world]), [...(KEEPS_MODES ? [] : [['credentials-unchecked', undefined]]), ['no-history', 'eden']]);
});

test('soulsimulation/soulsimulation#8243: doctor says how a client started from this home keeps its copy', () => {
  assert.equal(copiesSaid({}).kept, 'applied');
  assert.equal(copiesSaid({ SOULS_APPLY_ENTRIES: '1' }).kept, 'applied');
  assert.equal(copiesSaid({ SOULS_APPLY_ENTRIES: '0' }).kept, 'by-hash');
  assert.match(copiesSaid({ SOULS_APPLY_ENTRIES: '0' }).say, /SOULS_APPLY_ENTRIES=0/);
});

// soulsimulation/soulsimulation#9556: a computer whose rules keep the client from files named `credentials.*` (a
// sandbox, an agent's file rules) lets pairing reach the owner's approval and no further. Doctor names the file the
// login is kept in, by its name alone, and is not healthy; it leaves nothing behind. Here the file system refuses
// those names by a module loaded before the client, on every system.
const REFUSE_CREDENTIALS = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { basename } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
for (const name of ['openSync', 'readFileSync', 'writeFileSync', 'mkdirSync', 'renameSync', 'rmSync', 'rmdirSync', 'chmodSync']) {
  const real = fs[name];
  fs[name] = function (...args) {
    if (typeof args[0] === 'string' && basename(args[0]).startsWith('credentials.')) throw Object.assign(new Error('EPERM: refused by the test'), { code: 'EPERM', syscall: name, path: args[0] });
    return real.apply(this, args);
  };
}
syncBuiltinESMExports();
`)}`;

test('credentials refused by this computer: doctor names the file and the owner\'s step, is not healthy, and leaves nothing', async (t) => {
  const { home, dir } = fixture(t);
  mkdirSync(join(home, 'locks'), { recursive: true });
  const before = (await cli(home, ['doctor'])).value;
  assert.ok(!before.problems.some((p) => p.case === 'credentials-refused'), 'a home that can write its logins has no such problem');
  const listed = () => JSON.stringify([...readdirSync(home), ...readdirSync(join(home, 'locks'))].sort());
  const files = listed(), data = ownerData(home);

  const child = spawn(process.execPath, ['--import', REFUSE_CREDENTIALS, CLI, 'doctor'], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.resume();
  await new Promise((ok) => child.on('close', ok));
  const told = JSON.parse(out.trim().split('\n').at(-1));
  assert.equal(told.healthy, false, out);
  const p = told.problems.find((x) => x.case === 'credentials-refused');
  assert.ok(p, out);
  assert.equal(p.repair, 'owner');
  assert.match(p.subject, /^credentials\.(json|lock)$/);
  assert.match(p.say, /credentials\.(json|lock) cannot be (read|written) \(EPERM\)/);
  assert.match(p.fix, /rules/);
  assert.ok(!out.includes(dir), 'no path of this computer is printed');
  assert.equal(listed(), files, 'doctor leaves no file behind');
  assert.deepEqual(ownerData(home), data);
});

test('a file doctor made to try the login\'s place, held for a moment as it goes, is gone when doctor answers', async (t) => {
  const { home, dir } = fixture(t);
  mkdirSync(join(home, 'locks'), { recursive: true });
  const listed = () => [...readdirSync(home), ...readdirSync(join(home, 'locks'))].sort();
  await cli(home, ['doctor']);
  const files = listed();
  // the first removal of each name is refused, as Windows refuses one while another program reads the file
  const HELD_ONCE = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { basename } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const seen = new Set();
for (const name of ['rmSync', 'rmdirSync']) {
  const real = fs[name];
  fs[name] = function (...args) {
    const file = basename(String(args[0]));
    if (file.startsWith('credentials.') && !seen.has(file)) { seen.add(file); throw Object.assign(new Error('EBUSY: held by the test'), { code: 'EBUSY', syscall: name, path: args[0] }); }
    return real.apply(this, args);
  };
}
syncBuiltinESMExports();
`)}`;
  const child = spawn(process.execPath, ['--import', HELD_ONCE, CLI, 'doctor'], { cwd: dir, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.resume();
  await new Promise((ok) => child.on('close', ok));
  assert.ok(!JSON.parse(out.trim().split('\n').at(-1)).problems.some((p) => p.case === 'credentials-refused'), out);
  assert.deepEqual(listed(), files, 'nothing doctor made is left');
});

test('a login file its owner made read-only is no fault: the client renames a new one over it', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const { home } = fixture(t), file = join(home, 'credentials.json');
  chmodSync(file, 0o400);
  const told = (await cli(home, ['doctor'])).value;
  assert.ok(!told.problems.some((p) => p.case === 'credentials-refused'), JSON.stringify(told));
  chmodSync(file, 0o600);
});

// soulsimulation/soulsimulation#9910: what a power cut leaves: a lock whose process number is another program's now, and a move's lock.
/** A process that runs and is no Souls one, killed at the test's end; `named` gives it a client's file name. */
function stranger(t, ...named) {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', ...named], { stdio: 'ignore' });
  t.after(() => child.kill());
  return child.pid;
}
const before = (file) => { const at = Date.now() / 1000 - 3600; utimesSync(file, at, at); };   // the lock is from before that process started
const ended = () => spawnSync(process.execPath, ['-e', '0']).pid;

test('#9910: a daemon.lock whose process number another program has now is found and removed; a live client\'s or move\'s is never touched', async (t) => {
  const { dir, home } = fixture(t), rt = runtimeOf(home, A), data = ownerData(home);
  json(rt.lock, { pid: stranger(t), soul: A });
  assert.deepEqual(deadLocks(home), [], 'a holder that started before its lock was written holds it');
  before(rt.lock);
  assert.deepEqual(deadLocks(home).map((d) => [d.soul, d.why]), [[A, 'other']]);
  await assert.rejects(exportSoul(home, A, join(dir, 'transit')), { code: 'home-busy', message: /run doctor --fix, then this command again/ });
  const told = await doctorCommand(home, [], { get: none });
  assert.match(told.problems.find((p) => p.case === 'dead-lock').say, /left its lock, and another program has its process number now\.$/);
  const fixed = await doctorCommand(home, ['--fix'], { get: none, start: async () => ({ ok: true }) });
  assert.deepEqual([fixed.healthy, fixed.fixed.map((f) => f.case), existsSync(rt.lock)], [true, ['dead-lock'], false]);
  assert.deepEqual(ownerData(home), data);
  // In doubt it is held: a Souls process by its name (a clock set back or forward makes its times no proof), or a system that says nothing.
  if (process.platform !== 'win32') {
    json(rt.lock, { pid: stranger(t, 'soul.mjs', 'export'), soul: A }); before(rt.lock);
    assert.deepEqual(deadLocks(home), []);
  }
  json(rt.lock, { pid: stranger(t), soul: A }); before(rt.lock);
  assert.equal(holding(rt.lock, read(rt.lock).pid, { exec: () => { throw new Error('no ps here'); } }), 'held');
});

test('#9910: a move cut short: doctor says where the Soul is whole, --fix removes its locks and keeps them, and the next move runs', async (t) => {
  const { dir, home } = fixture(t), lock = join(home, '.move.lock'), transit = join(dir, 'transit'), quiet = { get: none, start: async () => ({ ok: true }) };
  const data = ownerData(home), problem = async (at) => (await doctorCommand(at, [], quiet)).problems.find((p) => p.case === 'move-lock');
  // one that runs is no problem of doctor's, and is not told to run it to be freed
  json(lock, { pid: process.pid, move: 'export', soul: A, folder: transit });
  assert.equal(await problem(home), undefined);
  await assert.rejects(exportSoul(home, A, transit), { code: 'home-busy', message: /^home-busy: another move holds this folder: try again when it ends/ });
  await doctorCommand(home, ['--fix'], quiet);
  assert.ok(existsSync(lock));
  // an earlier client's lock names no Soul
  for (const pid of [ended(), stranger(t)]) {
    json(lock, { pid }); before(lock);
    await assert.rejects(exportSoul(home, A, transit), { code: 'home-busy', message: /cut short left its lock, \.souls\/\.move\.lock: run doctor --fix/ });
    assert.match((await problem(home)).say, /^A move of a Soul was cut short .* does not say where that Soul is whole/);
    const fixed = await doctorCommand(home, ['--fix'], quiet);
    assert.deepEqual([fixed.healthy, fixed.fixed.map((f) => f.case), existsSync(lock)], [true, ['move-lock'], false]);
    assert.equal(read(join(dir, fixed.kept, 'home.move.lock')).pid, pid);
  }
  // an export cut after its copy got the login: whole here, a spare there
  json(lock, { pid: ended(), move: 'export', soul: A, folder: transit });
  json(join(transit, 'credentials.json'), { souls: { [A]: { eden: { token: token(A) } } } });
  const spare = await problem(home);
  assert.match(spare.say, /^The export of Mira \(s_\w+-1\) was cut short .* The Soul is whole here; .*transit holds a copy with the same login\.$/);
  assert.match(spare.fix, /into no other home: delete .*transit once the Soul runs here/);
  await doctorCommand(home, ['--fix'], quiet);
  assert.deepEqual(ownerData(home), data); assert.ok(existsSync(join(transit, 'credentials.json')), 'doctor deletes no copy');
  rmSync(transit, { recursive: true });
  assert.equal((await exportSoul(home, A, transit)).ok, true, 'the next move runs');

  // an import cut while it copied: both locks, found from the home; whole in the folder
  const next = join(dir, 'other', '.souls');
  json(join(next, '.move.lock'), { pid: ended(), move: 'import', soul: A, folder: transit });
  json(join(transit, '.move.lock'), { pid: ended() }); put(join(next, 'souls', A, 'MEMORY.md'), 'half');
  assert.throws(() => importSoul(next, transit), { code: 'home-busy', message: /run doctor --fix/ });
  json(join(next, 'config.json'), { worlds: {}, souls: {} });
  const half = await problem(next);
  assert.match(half.say, /The Soul is whole in .*transit; \.souls\/souls\/s_\w+-1 here is an unfinished copy\.$/);
  assert.match(half.fix, /Then rename \.souls\/souls\/s_\w+-1 and run `.* import .*transit` again\.$/);
  const fixed = await doctorCommand(next, ['--fix'], quiet);
  for (const f of ['home.move.lock', 'folder.move.lock']) assert.ok(existsSync(join(dirname(next), fixed.kept, f)), f);
  rmSync(join(next, 'souls', A), { recursive: true });
  assert.equal(importSoul(next, transit).ok, true);
  assert.deepEqual([existsSync(transit), existsSync(join(next, '.move.lock'))], [false, false]);
});

test('#9910: a transit folder locked by an earlier client\'s cut import says what to look for', async (t) => {
  const { dir, home } = fixture(t), transit = join(dir, 'transit');
  await exportSoul(home, A, transit);
  json(join(transit, '.move.lock'), { pid: ended() });
  assert.throws(() => importSoul(home, transit), { code: 'home-busy', message: /left \.move\.lock in that folder: if no other home holds this Soul, delete that file/ });
  assert.equal(existsSync(join(home, '.move.lock')), false, 'its own lock is given back');
  rmSync(join(transit, '.move.lock'));
  assert.equal(importSoul(home, transit).ok, true);
});
