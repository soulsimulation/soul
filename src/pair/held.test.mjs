// soulsimulation/soulsimulation#8757: a pairing file that is there and that another process holds just now is not "no
// request waiting". On Windows a read during a rename, or a rename during a read, is refused for that moment (EPERM,
// EACCES, EBUSY); a waiting `start` replaces `pairing.json` at each poll, so another command of the home met it by
// chance. Here the file system refuses by order, on every system: a module loaded before the client counts the calls.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { whileHeld } from '../home/held.mjs';
import { newsCommand } from '../home/news.mjs';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-held-')), grant = `soul-${'ab'.repeat(16)}-0`, token = `${grant}.${'cd'.repeat(32)}`;
after(() => removeDir(dir));

/** HELD=`<fs function> <file name> <code> <calls let through first> <calls refused after them>`. */
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { basename } from 'node:path';
import { syncBuiltinESMExports } from 'node:module';
const [name, file, code, first, most] = process.env.HELD.split(' '), real = fs[name];
let calls = 0;
fs[name] = function (...args) {
  const on = name === 'renameSync' ? args[1] : args[0];
  if (basename(String(on)) === file && ++calls > Number(first) && calls <= Number(first) + Number(most)) throw Object.assign(new Error(code + ': held by the test'), { code, syscall: name, ...(name === 'renameSync' ? { path: String(args[0]), dest: String(args[1]) } : { path: String(on) }) });
  return real.apply(this, args);
};
syncBuiltinESMExports();
`)}`;
const ALWAYS = 1e9;

/** A stand-in directory whose next poll answers `state.answer`. */
async function directory(t) {
  const state = { answer: 'pending', requests: 0, polls: [] };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: `BCDF-GHJ${++state.requests}`, link: 'http://127.0.0.1/pair', interval: 1 }));
      if (req.url === '/v1/pair/poll') {
        state.polls.push(JSON.parse(body).secret);
        return res.end(JSON.stringify(state.answer === 'pending' ? { pending: 'authorization_pending' } : state.answer === 'approved' ? { token, grant } : { refused: state.answer }));
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  return { state, url: `http://127.0.0.1:${server.address().port}/w?gateway=ws://127.0.0.1:1/v2/ws` };
}

/** The client's own command line, run to its end; `held` is what the file system refuses it. */
function cli(home, args, held) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [...(held ? ['--import', STUB] : []), CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, BRAIN_MODE: 'fake', ...(held ? { HELD: held } : {}), ...(process.env.SOULS_REPLICA_PKG ? { SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG } : {}) } });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (status) => ok({ status, last: out.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).at(-1) ?? {}, all: out + err }));
  });
}
const requestIn = (home) => JSON.parse(readFileSync(join(home, 'pairing.json'), 'utf8'));
/** A home that asked for Fern, and its request. */
async function asked(t, name) {
  const d = await directory(t), home = join(dir, name, '.souls');
  const r = await cli(home, ['pair', d.url, '--name', 'Fern']);
  assert.equal(r.status, 0, r.all);
  return { d, home, request: requestIn(home) };
}
/** Approved, whether or not the daemon's library is here to start its client; and the client stopped again. */
async function approved(home, r) {
  assert.equal(r.last.approved, true, r.all);
  assert.equal(r.last.soul, `s_${'ab'.repeat(16)}-0`, r.all);
  assert.equal(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls[r.last.soul].w.token, token);
  if (r.last.step === 'started') assert.equal((await cli(home, ['quit'])).status, 0);
}

test('a request held for a moment while a start waits on it is still that request: pairing-busy, never "pair first"', async (t) => {
  const { d, home, request } = await asked(t, 'busy');
  writeFileSync(join(home, 'pairing.json'), JSON.stringify({ ...request, pid: process.pid })); // a start that waits: this process
  for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
    const r = await cli(home, ['start'], `readFileSync pairing.json ${code} 0 1`);
    assert.equal(r.last.code, 'pairing-busy', `${code}: ${r.all}`);
  }
  const again = await cli(home, ['pair', d.url, '--name', 'Fern'], 'readFileSync pairing.json EBUSY 0 1');
  assert.equal(again.last.code, 'pairing-busy', again.all);
  assert.equal(d.state.requests, 1, 'the world is not asked a second time');
});

test('a request that stays held is refused by a name of its own that says to run the same command again; it is kept, and none is asked beside it', async (t) => {
  const { d, home, request } = await asked(t, 'stays');
  for (const args of [['start'], ['pair', d.url, '--name', 'Fern'], ['pair', '--wait']]) {
    const r = await cli(home, args, `readFileSync pairing.json EBUSY 0 ${ALWAYS}`);
    assert.equal(r.status, 1, r.all);
    assert.equal(r.last.code, 'pairing-unread', `${args[0]}: ${r.all}`);
    assert.match(JSON.stringify(r.last), /could not be read just now \(EBUSY: .*run the same command again/);
    assert.ok(!r.all.includes(request.secret), 'the secret is never printed');
  }
  // A start that cannot note itself as the one waiting waits for nothing.
  const written = await cli(home, ['start'], `renameSync pairing.json EPERM 0 ${ALWAYS}`);
  assert.equal(written.last.code, 'pairing-unread', written.all);
  assert.match(JSON.stringify(written.last), /could not be written just now \(EPERM: .*run the same command again/);
  assert.deepEqual([d.state.requests, d.state.polls.length], [1, 0]);
  assert.deepEqual(requestIn(home), request, 'the request is as it was');
  d.state.answer = 'approved';
  await approved(home, await cli(home, ['start']));
});

test('a waiting start that cannot write its polls down goes on waiting, and the approval arrives', async (t) => {
  const { d, home } = await asked(t, 'polls');
  // Its first write (this start waits) goes through, and none after it.
  const waiting = cli(home, ['start', '--within', '60'], `renameSync pairing.json EPERM 1 ${ALWAYS}`);
  for (const until = Date.now() + 40_000; d.state.polls.length < 2;) { assert.ok(Date.now() < until, 'it polls again after a write that failed'); await new Promise((ok) => setTimeout(ok, 50)); }
  assert.ok(existsSync(join(home, 'pairing.json')), 'the request is kept');
  d.state.answer = 'approved';
  await approved(home, await waiting);
  assert.ok(!existsSync(join(home, 'pairing.json')));
});

test('approved is said though the request cannot be removed; the next start finds the same Soul', async (t) => {
  const { d, home } = await asked(t, 'removed');
  d.state.answer = 'approved';
  await approved(home, await cli(home, ['start'], `rmSync pairing.json EBUSY 0 ${ALWAYS}`));
  assert.ok(existsSync(join(home, 'pairing.json')));
  d.state.answer = 'delivered'; // the directory hands a token over once
  await approved(home, await cli(home, ['start']));
  assert.ok(!existsSync(join(home, 'pairing.json')));
});

test('the token is kept though config.json and credentials.json are held as it arrives', async (t) => {
  for (const [name, held] of [['config-read', 'readFileSync config.json EBUSY 0 5'], ['config-moved', 'renameSync config.json EPERM 0 5'], ['credentials-moved', 'renameSync credentials.json EACCES 0 5']]) {
    const { d, home } = await asked(t, name);
    writeFileSync(join(home, 'config.json'), '{"worlds":{}}');
    d.state.answer = 'approved';
    await approved(home, await cli(home, ['start'], held));
  }
});

test('a home file that stays held as the token arrives ends no request: the directory did not refuse it', async (t) => {
  const { d, home, request } = await asked(t, 'kept');
  d.state.answer = 'approved';
  const r = await cli(home, ['start'], `renameSync credentials.json EPERM 0 ${ALWAYS}`);
  assert.deepEqual([r.status, r.last.code], [1, 'home-unreadable'], r.all);
  assert.match(JSON.stringify(r.last), /run the same command again/);
  // which file, and what a second refusal of it means: this computer's rules may keep the client from it for good
  assert.match(r.last.detail, /^home-unreadable: credentials\.json could not be read or written/);
  assert.match(r.last.detail, /Refused again: this computer's rules likely block it; tell your owner$/);
  assert.ok(!r.all.includes(dir), 'no path of this computer is printed');
  assert.ok(!r.all.includes(request.secret) && !r.all.includes(token), 'no secret and no token is printed');
  assert.equal(requestIn(home).secret, request.secret);
});

test('news never writes over a config.json it could not read', async () => {
  const home = join(dir, 'news'), file = join(home, 'config.json'), text = '{"worlds":{"w":{"url":"http://127.0.0.1:1/"}}, damaged';
  mkdirSync(home, { recursive: true });
  writeFileSync(file, text);
  await assert.rejects(newsCommand(home), { code: 'home-unreadable' });
  assert.equal(readFileSync(file, 'utf8'), text);
});

test('a held file is tried 15 times, any other failure once', () => {
  for (const [code, most] of [['EPERM', 15], ['EACCES', 15], ['EBUSY', 15], ['ENOENT', 1], ['EISDIR', 1]]) {
    let calls = 0;
    assert.throws(() => whileHeld(() => { calls++; throw Object.assign(new Error(code), { code }); }), { code });
    assert.equal(calls, most, code);
  }
});
