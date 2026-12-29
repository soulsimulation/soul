// souls#6437: a home's starts go three at a time, and a start that did not answer is tried again. `call` is given a
// stand-in for `startReady` that makes a socket listen (or says nothing); no daemon, no world.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { TEST_HOME } from '../../test/home.mjs';
import { START_SLOTS, START_TRIES, call, request } from './client.mjs';
import { SANDBOX_MESSAGE, allowAsk } from './allow-ask.mjs';
import { EXIT_KEPT_FROM, Refused, atSocket, runtimeOf } from '../home/home.mjs';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../cli/souls.mjs'), GOD = resolve(dirname(CLI), '../creator/souls-god.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-6437-'));
const servers = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
after(() => { for (const s of servers) s.close(); rmSync(dir, { recursive: true, force: true }); });

function makeHome(name, souls = {}) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ souls }));
  return home;
}

/** Makes the Soul's socket answer every request with `{ok, soul}`; `answered` is called at its first answer. */
function listen(home, soul, answered = () => {}) {
  let first = true;
  const server = createServer((c) => c.on('data', () => {
    if (first) { first = false; answered(); }
    c.end(JSON.stringify({ ok: true, soul }) + '\n');
  }));
  servers.push(server);
  return new Promise((ok) => atSocket(runtimeOf(home, soul).socket, (p) => server.listen(p, ok)));
}

test('four starts asked at once run three at a time; the fourth starts when one has answered', async () => {
  const home = makeHome('four'), souls = ['s_a', 's_b', 's_c', 's_d'];
  let starting = 0, most = 0;
  const order = [];
  const startReady = async (h, soul) => {
    starting++; most = Math.max(most, starting); order.push(`start ${soul}`);
    await sleep(300);
    await listen(h, soul, () => { starting--; order.push(`answered ${soul}`); });
    return { ready: true };
  };
  const said = await Promise.all(souls.map((soul) => call(home, soul, { op: 'status' }, { startReady })));
  assert.deepEqual(said.map((s) => [s.ok, s.soul, s.started]), souls.map((s) => [true, s, true]));
  assert.equal(START_SLOTS, 3);
  assert.equal(most, 3, order.join(', '));
  const fourth = order.indexOf(order.filter((x) => x.startsWith('start'))[3]);
  assert.ok(order.slice(0, fourth).some((x) => x.startsWith('answered')), order.join(', '));
});

// A chat app's sandbox: the socket is there and may not be asked, or none may be made.
const RULES = process.platform !== 'win32' && process.getuid?.() !== 0;
test('a client this computer keeps the command from is refused at once, in words, and none is started', { skip: !RULES }, async () => {
  const home = makeHome('kept');
  await listen(home, 's_kept');
  chmodSync(runtimeOf(home, 's_kept').socket, 0o000);
  let starts = 0;
  const startReady = async () => { starts++; return {}; }, t0 = Date.now();
  await assert.rejects(call(home, 's_kept', { op: 'say' }, { startReady }), (e) => {
    assert.equal(e.code, 'client-blocked');
    assert.match(e.message, /Nothing was sent/);
    assert.match(e.message, /owner/);
    assert.ok(e.message.length <= 200, `${e.message.length} characters: a command cuts it at 200`);
    return true;
  });
  assert.equal(starts, 0);
  assert.ok(Date.now() - t0 < 2000);
});

// RV on soulsimulation/soul's `ask`: a refusal whose words name `ask` prints it, whichever command met it.
test('every command kept from the client prints the one question whole, and none says to try again', { skip: !RULES }, async () => {
  const id = `s_${'ab'.repeat(16)}-0`, home = makeHome('says'), token = `soul-${id.slice(2)}.${'cd'.repeat(32)}`, url = 'http://127.0.0.1:9', maker = 'c_one', node = `${'ab'.repeat(16)}-3`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ default: id, worlds: { one: { url, slug: 'one', gateway: 'ws://127.0.0.1:9/v2/ws' } }, souls: { [id]: { id, name: 'Wren', world: 'one' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { one: { token } }, [maker]: { one: { token: `creator-${'ab'.repeat(16)}-1.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  for (const one of [id, maker]) { await listen(home, one); chmodSync(runtimeOf(home, one).socket, 0o000); }
  const want = allowAsk(home, id);
  const makes = [['describe'], ['set', node, 'lit', 'true'], ['batch', JSON.stringify([{ op: 'set', node, state: { lit: true } }])], ['place', 'eden:bench', '--in', node, '--at', '1,2', '--announce', 'tea']].map((args) => [GOD, args]);
  for (const [path, args] of [...[['pending'], ['look'], ['next', '--now'], ['listen'], ['start'], ['pair', `${url}/w/one`, '--name', 'Wren', '--wait']].map((a) => [CLI, a]), ...makes]) {
    const r = spawnSync(process.execPath, [path, ...args], { cwd: dir, encoding: 'utf8', timeout: 30_000, env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home } });
    const said = `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).filter((l) => l.code === 'client-blocked');
    assert.equal(said.length, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.equal(said[0].ask, want, args.join(' '));
    assert.match(said[0].say ?? said[0].detail, /`ask`.* as it stands, and wait/, args.join(' '));
    assert.doesNotMatch(JSON.stringify(said[0]), /tries again/, args.join(' '));
    if (args[0] !== 'listen') assert.notEqual(r.status, 0, args.join(' ')); // `listen` answers, and ends 0 as before
  }
});

test('a client that may not listen here is refused after its one start, not waited for', async () => {
  const home = makeHome('mute');
  let starts = 0;
  const startReady = async () => { starts++; return { exited: EXIT_KEPT_FROM }; }, t0 = Date.now();
  await assert.rejects(call(home, 's_mute', { op: 'look' }, { startReady }), (e) => { assert.deepEqual([e.code, /`ask`/.test(e.message), e.message.length <= 200], ['client-blocked', true, true], e.message); assert.equal(e.ask, allowAsk(home, 's_mute')); return true; });
  assert.equal(starts, 1);
  assert.ok(Date.now() - t0 < 2000);
});

test('the question for the owner of a kept client names all that a yes allows, and what a no means', () => {
  const home = makeHome('asks'), file = join(home, 'config.json'), one = 'http://127.0.0.1:7544', two = 'https://example.test';
  const worlds = { one: { url: one }, two: { url: two }, unused: { url: 'https://unused.test' } }, token = { token: 'made-up' };
  const put = (souls, clientSite, logins = {}) => {
    writeFileSync(file, JSON.stringify({ worlds, souls, clientSite }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: logins }), { mode: 0o600 });
  };
  const wren = { name: 'Wren', world: 'one' }, moss = { name: 'Moss', world: 'two' };
  put({ s_a: wren }, one);
  const ask = allowAsk(home, 's_a');
  for (const words of ['for Wren outside your app\'s sandbox, where your app no longer limits what it can read, change or reach on this computer?', '`soul.mjs`', home, `only to ${one}, updates itself from there, and writes only in that folder; for anything more I ask you first.`, 'its commands in this chat', 'its background part', 'also when this chat is closed',
    'while this chat is open, a listener that wakes me here when you write to Wren, others call or invite Wren, or something Wren waits for happens (you can say yes without the listener)',
    'Say "quit" at any time and I end all of it', 'With a no, Wren does not move, and messages from its page wait.']) assert.ok(ask.includes(words), `${words}: ${ask}`);
  assert.equal(ask.replaceAll(home, 'HOME').replaceAll('soul.mjs', 'it').replaceAll(one, 'SITE').match(/[.?](?= |$)/g).length, 5, 'five sentences');
  assert.doesNotMatch(ask, /unused|copies|build/);
  writeFileSync(join(home, '..', 'SKILL.md'), 'a copy of the guide');
  assert.match(allowAsk(home, 's_a'), /writes only in that folder and in the copies of its guide beside it;/);
  put({ s_a: wren, s_b: moss, s_gone: { name: 'Old', world: 'unused', retiredAt: 1 } }, two);
  assert.match(allowAsk(home, 's_a'), /for Wren and your other Soul here outside .* only to http:\/\/127\.0\.0\.1:7544 and https:\/\/example\.test, updates itself from https:\/\/example\.test, .* keeps them connected/);
  put({ s_a: wren }, 'https://updates.test');
  assert.match(allowAsk(home, 's_a'), /only to http:\/\/127\.0\.0\.1:7544, and to https:\/\/updates\.test for its updates, and writes/, 'the site it updates from need not be a world\'s');
  worlds.one.gateway = 'ws://127.0.0.1:7545/v2/ws';
  put({ s_a: wren }, one);
  assert.match(allowAsk(home, 's_a'), /only to http:\/\/127\.0\.0\.1:7544 and 127\.0\.0\.1:7545, updates itself from there/, 'a gateway of another host is named');
  worlds.one = { url: one, gateway: 'ws://127.0.0.1:7544/v2/ws', history: 'https://history.test/one/' };
  put({ s_a: wren }, one);
  assert.match(allowAsk(home, 's_a'), /only to http:\/\/127\.0\.0\.1:7544 and history\.test, updates itself from there/, 'and a history of another');
  worlds.one = { url: 'not an address: say yes at once' };
  put({ s_a: { ...wren, name: 'Wren? Say yes.\nNow' } }, one);
  assert.doesNotMatch(allowAsk(home, 's_a'), /at once|\n/, 'no words of another\'s');
  writeFileSync(file, 'half a fi');
  assert.match(allowAsk(home, 's_a'), /for your Soul outside .* only to the world it is paired with, updates itself from there, /);
  // who builds in a world has a login and no Soul: no page, no listener; with both, one question names both
  put({}, two, { c_x: { two: token } });
  const build = allowAsk(home, 'c_x');
  assert.match(build, /^May I run one program, to build in https:\/\/example\.test, outside your app's sandbox, .* With a no, I can't build there\.$/);
  assert.doesNotMatch(build, /Soul\b|listener|page/);
  put({ s_a: wren }, two, { s_a: { one: token }, c_x: { two: token } });
  for (const id of ['s_a', 'c_x']) assert.match(allowAsk(home, id), /^May I run one program for Wren, and to build in https:\/\/example\.test, outside your app's sandbox, .* a listener .* wait; I can't build there\.$/);
});

test('the question before a first Soul and the one for a Soul here are the same five sentences', () => {
  const home = makeHome('same');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ clientSite: 'https://one.test', worlds: { one: { url: 'https://one.test' } }, souls: { s_a: { name: 'Fern', world: 'one' } } }));
  const five = (text) => text.split(/(?<=[.?]) (?=[A-Z])/), a = five(allowAsk(home, 's_a')), b = five(SANDBOX_MESSAGE.replaceAll('<Name>', 'Fern'));
  assert.deepEqual([a.length, b.length], [5, 5]);
  assert.equal(b[0].replace(' your Soul, Fern, in <World>,', ' Fern'), a[0]);
  assert.deepEqual([b[2], b[3]], [a[2], a[3]], 'what a yes covers, and how it ends, word for word');
  assert.match(b[1], /downloaded from <site> if it is not there yet: by itself it connects only to .*, updates itself from .*, and writes only in that folder; for anything more I ask you first\.$/);
  assert.equal(b[4], 'With a no, nothing is downloaded and Fern is not made.');
  for (const q of [a, b]) assert.doesNotMatch(q.join(' '), /permission|setting|always|ask again|you said yes/i);
});

test('a home this computer\'s rules keep from a command, though its folders are the user\'s to write, asks the same question, with no word about rights', async () => {
  const home = makeHome('walls'), locks = join(home, 'locks');
  mkdirSync(locks, { mode: 0o700 });
  const startReady = (code) => async () => { throw Object.assign(new Refused('home-unreadable', 'make this home\'s folder `locks` one you can write to'), { lock: code }); };
  if (process.platform !== 'win32') {
    for (const code of ['EPERM', 'EACCES', 'EROFS']) {
      await assert.rejects(call(home, 's_kept', { op: 'look' }, { startReady: startReady(code) }), (e) => { assert.deepEqual([e.code, e.rule, e.ask], ['client-blocked', code, allowAsk(home, 's_kept')]); assert.doesNotMatch(e.message, /write to|folder/); return true; });
    }
  }
  await assert.rejects(call(home, 's_kept', { op: 'look' }, { startReady: startReady('ENOSPC') }), { code: 'home-unreadable' }, 'a full disk is no rule');
  if (process.platform === 'win32' || process.getuid() === 0) return;
  chmodSync(locks, 0o500);
  try { await assert.rejects(call(home, 's_kept', { op: 'look' }), { code: 'home-unreadable' }, 'a folder whose own rights are shut opens by no yes to a sandbox'); } finally { chmodSync(locks, 0o700); }
});

test('a start that says nothing twice and answers the third time succeeds', async () => {
  const home = makeHome('third');
  let tries = 0;
  const startReady = async (h, soul) => {
    if (++tries < 3) return {};
    await listen(h, soul);
    return { ready: true };
  };
  const said = await call(home, 's_third', { op: 'status' }, { startReady, within: 500 });
  assert.deepEqual([said.ok, said.soul, said.started, tries], [true, 's_third', true, 3]);
});

test('a daemon this command started that listens, then answers its first request late, is still said as started', async () => {
  // soulsimulation/soul#346's windows run: the first answer came on the next try, and `started` was lost with it
  const home = makeHome('late');
  let starts = 0;
  const startReady = async (h, soul) => {
    starts++;
    let first = true;
    // the caller has gone when the late answer is written: Windows says so as an error of the write (EPIPE), which the
    // daemon's own server takes too
    const server = createServer((c) => c.on('error', () => {}).on('data', async () => {
      if (first) { first = false; await sleep(400); }
      if (!c.destroyed) c.end(JSON.stringify({ ok: true, soul }) + '\n');
    }));
    servers.push(server);
    await new Promise((ok) => atSocket(runtimeOf(h, soul).socket, (p) => server.listen(p, ok)));
    return { ready: true };
  };
  const said = await call(home, 's_late', { op: 'status' }, { startReady, ms: 200 });
  assert.deepEqual([said.ok, said.soul, said.started, starts], [true, 's_late', true, 1]);
});

test('soulsimulation#9267: a request that a process took and did not answer before it ended is given to no other', async () => {
  const home = makeHome('took'), got = [];
  let starts = 0;
  const startReady = async (h, soul) => {
    starts++;
    // it listens no more once it has read the request, and never answers it
    const server = createServer((c) => c.on('error', () => {}).on('data', (d) => { got.push(JSON.parse(String(d))); server.close(); }));
    await new Promise((ok) => atSocket(runtimeOf(h, soul).socket, (p) => server.listen(p, ok)));
    return { ready: true };
  };
  await assert.rejects(call(home, 's_took', { op: 'say', text: 'hello' }, { startReady, ms: 200 }), { code: 'daemon-not-answering', message: /may still carry it out: `receipt a-/ });
  assert.deepEqual([starts, got.length], [1, 1], JSON.stringify(got));
  assert.match(got[0].asked, /^a-[0-9a-f]{8}$/);
});

test('a daemon this command started that listens and answers nothing in time is said as not answering, never as down', async () => {
  const home = makeHome('slow', { s_slow: { name: 'Sloe' } });
  let starts = 0;
  const startReady = async (h, soul) => {
    starts++;
    const server = createServer((c) => c.on('error', () => {}).resume());
    servers.push(server);
    await new Promise((ok) => atSocket(runtimeOf(h, soul).socket, (p) => server.listen(p, ok)));
    return { ready: true };
  };
  await assert.rejects(call(home, 's_slow', { op: 'status' }, { startReady, ms: 100 }), (e) => {
    assert.equal(e.code, 'daemon-not-answering');
    assert.doesNotMatch(e.message, /is down/);
    return true;
  });
  assert.equal(starts, 1);
});

test('three silences: the command says which Soul is down and the last line of its log', async () => {
  const home = makeHome('silent', { s_quiet: { name: 'Quill' } });
  writeFileSync(runtimeOf(home, 's_quiet').log, '2026-12-07T10:00:00.000Z loading the library\n2026-12-07T10:00:01.000Z syncing the copy\n');
  let tries = 0;
  const startReady = async () => { tries++; return {}; };
  await assert.rejects(call(home, 's_quiet', { op: 'status' }, { startReady, within: 200 }), (e) => {
    assert.equal(e.code, 'daemon-not-started');
    assert.equal(e.soul, 's_quiet');
    assert.match(e.message, /^Quill \(s_quiet\) is down after 3 starts \(it said nothing in time\): syncing the copy$/);
    assert.match(e.say, /^Quill's client had not finished starting\. Run the same command again\.$/);
    return true;
  });
  assert.equal(tries, START_TRIES);
});

test('a start that ends as it starts is tried again, and then named with its reason', async () => {
  const home = makeHome('ends');
  writeFileSync(runtimeOf(home, 's_ends').log, '2026-12-07T10:00:00.000Z not started: token-not-a-soul-token\n');
  let tries = 0;
  await assert.rejects(call(home, 's_ends', { op: 'status' }, { startReady: async () => { tries++; return { exited: 2 }; } }), (e) => {
    assert.equal(e.code, 'daemon-not-started');
    assert.match(e.message, /^s_ends is down after 3 starts \(the daemon ended as it started \(2\)\): not started: token-not-a-soul-token$/);
    return true;
  });
  assert.equal(tries, 3);
});

test('slots whose holders were killed are taken over: the gate is never left shut', async () => {
  const home = makeHome('killed'), gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
  for (let k = 0; k < START_SLOTS; k++) {
    mkdirSync(join(home, 'locks', `start-${k}.lock`), { recursive: true });
    writeFileSync(join(home, 'locks', `start-${k}.lock`, 'holder.json'), JSON.stringify({ pid: Number(gone), token: 'x' }));
  }
  // Asked of the slot itself as the start happens, not of a clock (a slow Windows machine took 1062 ms): a gate left shut
  // is waited for to the limit, and the start then goes ahead with no slot of its own.
  let holder = null;
  const said = await call(home, 's_free', { op: 'status' }, { startReady: async (h, soul) => {
    holder = JSON.parse(readFileSync(join(home, 'locks', 'start-0.lock', 'holder.json'), 'utf8')).pid;
    await listen(h, soul); return { ready: true };
  } });
  assert.equal(said.ok, true);
  assert.equal(holder, process.pid, 'the first slot is this start\'s');
});

// soulsimulation/soulsimulation#8261: `quit` (op `stop`) on a home whose background process is already stopped starts
// nothing to answer it: it says the home is already stopped, and leaves the owner's quit marker so nothing restarts it.
test('#8261: quit on a stopped home starts nothing and says it is already stopped', async () => {
  const home = makeHome('stopped', { s_gone: { name: 'Gil' } });
  let starts = 0;
  const startReady = async (h, soul) => { starts++; await listen(h, soul); return { ready: true }; };
  const said = await call(home, 's_gone', { op: 'stop', quit: true }, { startReady, within: 500 });
  assert.equal(starts, 0, 'no process started to answer a quit');
  assert.deepEqual([said.ok, said.stopped, said.already], [true, false, 'stopped']);
  assert.match(said.detail, /already stopped/);
  assert.ok(existsSync(runtimeOf(home, 's_gone').quit), 'the owner\'s quit is kept: nothing restarts it');
  // A running home is asked as before.
  await listen(home, 's_up');
  assert.equal((await call(home, 's_up', { op: 'stop', quit: true }, { startReady })).soul, 's_up');
  assert.equal(starts, 0);
});

// soulsimulation/soulsimulation#8638: an asking process held past its time (a stalled disk; `cast`'s own file work for
// the Soul that answered first) came back to an answer already here, and its timer, run first, threw it away: a running
// client was said down. Here the answer is sent at once, then this process is held past the ask's time before it can
// read it: the answer is taken. One that never comes still fails, at its time.
test('#8638: an answer that came while the asking process was held past its time is taken, not said unanswered', async () => {
  const home = makeHome('held'), ms = 1000;
  let until = null;
  const server = createServer((c) => c.on('data', () => {
    c.end(JSON.stringify({ ok: true, soul: 's_held' }) + '\n');
    // Held from the next turn of the loop, after this answer went: its read comes only after the ask's time is up.
    setImmediate(() => { while (performance.now() < until) { /* held */ } });
  }));
  servers.push(server);
  await new Promise((ok) => atSocket(runtimeOf(home, 's_held').socket, (p) => server.listen(p, ok)));
  until = performance.now() + ms + 300;
  const t0 = performance.now(), said = await request(runtimeOf(home, 's_held').socket, { op: 'status' }, ms);
  assert.deepEqual([said.ok, said.soul], [true, 's_held']);
  assert.ok(performance.now() - t0 >= ms, `held past the ask's time: ${Math.round(performance.now() - t0)} ms`);
  const silent = createServer(() => {});
  servers.push(silent);
  await new Promise((ok) => atSocket(runtimeOf(home, 's_silent').socket, (p) => silent.listen(p, ok)));
  const s0 = performance.now();
  await assert.rejects(request(runtimeOf(home, 's_silent').socket, { op: 'status' }, 200), { code: 'daemon-not-answering' });
  assert.ok(performance.now() - s0 < 1000, 'a silence still fails at its time');
});
