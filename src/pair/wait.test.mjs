// souls#6416: `pair <world> --name "<Name>" --wait` is pair then start in one process, and the same call at every
// stage: asked, waiting, approved, started, and run again after. Against a stand-in directory (here.test.mjs's, which
// hands a token over once as directoryd does), the client's own CLI; the Soul's client is started from the kit's
// library where tools/test.mjs names it (SOULS_REPLICA_PKG).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PAIR_ANSWER_MOST, WHERE_WITHIN_MS, pairAnswer, startedAnswer } from '../cli/souls.mjs';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(here, '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-wait-'));
const homes = [];
after(async () => {
  for (const home of homes) await cli(home, ['quit']).done.catch(() => {}); // every client this file started
  await removeDir(dir);
});
const grant = `soul-${'ab'.repeat(16)}-0`, id = `s_${'ab'.repeat(16)}-0`;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// The library the client loads: SOULS_REPLICA_PKG, else the checkout's kit (DEFAULT_PKG), as the client itself chooses. A
// kit fetched by an earlier `npm run check` is found with no SOULS_REPLICA_PKG set, so whether it is there decides, not the env.
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const library = existsSync(join(PKG, 'replica.js'));

/**
 * A directory whose polls answer `state.answer` ('pending', 'approved' or a refusal) and hand the token over once
 * (later polls: `delivered`). Anything else (the history address, the world's name, the kinds, the profile, the
 * gateway) answers 404, or nothing while `state.hang`.
 */
async function directory() {
  const state = { answer: 'pending', requests: [], polls: 0, delivered: null, hang: false };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') {
        state.requests.push(JSON.parse(body));
        return res.end(JSON.stringify({ code: `BCDF-GHJ${state.requests.length}`, link: `http://127.0.0.1/pair?code=${state.requests.length}`, interval: 1 }));
      }
      if (req.url === '/v1/pair/poll') {
        state.polls++;
        const a = state.answer;
        if (a === 'pending') return res.end(JSON.stringify({ pending: 'authorization_pending' }));
        if (a !== 'approved') return res.end(JSON.stringify({ refused: a }));
        if (state.delivered) return res.end(JSON.stringify({ refused: 'delivered' }));
        state.delivered = Date.now();
        return res.end(JSON.stringify({ token: `${grant}.${'cd'.repeat(32)}`, grant }));
      }
      if (state.hang) return;
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  return { state, directory: `http://127.0.0.1:${port}`, url: `http://127.0.0.1:${port}/w?gateway=ws://127.0.0.1:${port}/v2/ws` };
}

/** The CLI from `cwd`: `p`, and `done`, its JSON lines, stderr, exit code and signal. */
function cli(home, args, { cwd = dir, env = {} } = {}) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (status, signal) => ok({ status, signal, lines: out.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)), err, out })));
  return { p, done, err: () => err };
}
const until = async (f, ms = 20_000) => { for (const end = Date.now() + ms; !f(); await sleep(20)) if (Date.now() > end) throw new Error('timed out'); };
/** The Souls in a home: one folder each (memory, runtime) and one token each. */
const soulsOf = (home) => Object.keys(JSON.parse(readFileSync(join(home, 'credentials.json'), 'utf8')).souls ?? {});
const runtimes = (home) => (existsSync(join(home, 'souls')) ? readdirSync(join(home, 'souls')).filter((s) => existsSync(join(home, 'souls', s, 'runtime'))) : []);
/** Every command an answer names, in back-ticks or as a field: each is a whole command line. */
const commandsOf = (answer) => [answer.listen, answer.help, ...(answer.try ? [answer.try] : []), ...[...String(answer.say).matchAll(/`([^`]+)`/g)].map((m) => m[1])];

/** A world's address as a printed command has it here. */
const typed = (url) => (process.platform === 'win32' ? `"${url}"` : `'${url}'`);

test('A1, A2, A5: one call: the link and code at once on stderr, nothing runs while it waits, approved it starts the Soul and answers once, under 1,280 bytes', async () => {
  const d = await directory(), home = join(dir, 'one', '.souls');
  homes.push(home);
  const run = cli(home, ['pair', d.url, '--name', 'Fern', '--wait'], { env: { CLAUDECODE: '1' } });
  await until(() => d.state.polls >= 1);
  // The code and the link are on stderr before any answer, with the approve line the first-day readers look for.
  assert.match(run.err(), /^Approve this Soul: open this link while signed in to 127\.0\.0\.1, and check it shows the code BCDF-GHJ1:\nhttp:\/\/127\.0\.0\.1\/pair\?code=1\n/);
  assert.match(run.err(), /"step":"approve".*"code":"BCDF-GHJ1"/);
  assert.match(run.err(), /Waiting here up to 60 s for the answer on the page \(code BCDF-GHJ1\)/);
  assert.doesNotMatch(run.err(), /End your turn/);
  // A5: no client before the approval: no runtime folder, no token.
  assert.deepEqual(runtimes(home), []);
  assert.ok(!existsSync(join(home, 'credentials.json')));
  d.state.answer = 'approved';
  const r = await run.done;
  const answer = r.lines.at(-1);
  assert.equal(r.lines.length, 1, r.out);
  if (!library) return assert.deepEqual([answer.step, r.status], ['not-started', 1], r.out);
  assert.equal(r.status, 0, r.out + r.err);
  // A2: every field, in at most 1,280 bytes, each command whole.
  assert.deepEqual(Object.keys(answer), ['ok', 'you', 'step', 'soul', 'name', 'where', 'see', 'say', 'next', 'listen', 'help']);
  assert.deepEqual([answer.ok, answer.step, answer.soul, answer.name, answer.next], [true, 'started', id, 'Fern', []]);
  // souls#7892: it starts with who and where the Soul is, and its link, and say tells the agent to say that first
  assert.equal(answer.you, `You are Fern, in w: ${d.directory}/w/w/#soul/${id}`);
  assert.match(answer.say, /^Tell your user the line in you, as it is/);
  assert.ok(Buffer.byteLength(r.out.trim()) <= PAIR_ANSWER_MOST, `${Buffer.byteLength(r.out.trim())} bytes`);
  assert.equal(answer.see, `${d.directory}/w/w/#soul/${id}`);
  assert.equal(answer.listen, 'node soul.mjs next', 'under Claude Code, `next` as a background command (souls#7209)');
  assert.equal(answer.help, 'node soul.mjs help skill');
  for (const c of commandsOf(answer)) assert.match(c, /^node soul\.mjs /, c);
  assert.match(answer.say, /Fern is in the world/);
  // souls#7916: it says, once, to start the listener in the background and again before each turn ends
  assert.match(answer.say, /start the listen command in the background, and again before each turn ends/);
  // listening yes is kept, and the Soul is in the directory once.
  assert.equal(listeningOf(soulDirOf(home, id))?.answer, 'yes');
  assert.deepEqual([soulsOf(home), d.state.requests.length, d.state.requests[0].name], [[id], 1, 'Fern']);
  assert.deepEqual(runtimes(home), [id], 'its client, started after the approval');
  assert.ok(!existsSync(join(home, 'pairing.json')));

  // A3: again from another folder: here, nothing asked; another name: soul-here, nothing asked; --another: asked.
  const elsewhere = join(dir, 'elsewhere');
  mkdirSync(elsewhere, { recursive: true });
  const again = await cli(home, ['pair', d.url, '--name', 'fern', '--wait'], { cwd: elsewhere }).done;
  assert.equal(again.status, 0, again.out);
  assert.deepEqual([again.lines[0].step, again.lines[0].soul, again.lines[0].name, again.lines[0].running], ['here', id, 'Fern', true]);
  assert.ok(Buffer.byteLength(again.out.trim()) <= PAIR_ANSWER_MOST);
  for (const c of commandsOf(again.lines[0])) assert.match(c, /^node soul\.mjs /, c);
  const unnamed = await cli(home, ['pair', d.url], { cwd: elsewhere }).done;
  assert.deepEqual([unnamed.status, unnamed.lines[0].step], [0, 'here'], 'no name asked: the Soul here');
  for (const args of [['pair', d.url, '--name', 'Oriel', '--wait'], ['pair', d.url, '--name', 'Oriel']]) {
    const other = await cli(home, args, { cwd: elsewhere }).done;
    assert.deepEqual([other.status, other.lines[0].code], [1, 'soul-here'], other.out);
    assert.match(other.lines[0].detail, /^soul-here: Fern already lives here in w, so Oriel was not asked for; .*the same command with --another asks for it$/);
  }
  assert.deepEqual([d.state.requests.length, soulsOf(home)], [1, [id]], 'nothing asked, one Soul');
  const another = await cli(home, ['pair', d.url, '--name', 'Oriel', '--another'], { cwd: elsewhere }).done;
  assert.deepEqual([another.status, another.lines[0].step, d.state.requests.length, d.state.requests[1].name], [0, 'approve', 2, 'Oriel'], another.out);
});

test('A4: no answer within the bound exits 2 with the same command to try; it waits for the same request, the same code', async () => {
  const d = await directory(), home = join(dir, 'bound', '.souls');
  const first = await cli(home, ['pair', d.url, '--name', 'Fern', '--wait', '--within', '2']).done;
  assert.equal(first.status, 2, first.out + first.err);
  const [w] = first.lines;
  assert.deepEqual([w.step, w.code, w.try], ['waiting', 'BCDF-GHJ1', `node soul.mjs pair ${typed(d.url)} --name "Fern" --wait --within 2`]);
  assert.match(w.say, /^No answer yet after 2 s; nothing is running\. Run the same command again/);
  assert.deepEqual(runtimes(home), []);
  const second = await cli(home, ['pair', d.url, '--name', 'Fern', '--wait', '--within', '2']).done;
  assert.deepEqual([second.status, second.lines[0].code, d.state.requests.length], [2, 'BCDF-GHJ1', 1]);
  assert.match(second.err, /check it shows the code BCDF-GHJ1/);
  // The same name in another case is the same Soul: its request again.
  const lower = await cli(home, ['pair', d.url, '--name', 'fern']).done;
  assert.deepEqual([lower.status, lower.lines[0].code, lower.lines[0].resumed, d.state.requests.length], [0, 'BCDF-GHJ1', true, 1], lower.out);
  // Another Soul's name while Fern's request waits: refused in the owner's words, nothing asked. Another world, too.
  const oriel = await cli(home, ['pair', d.url, '--name', 'Oriel', '--wait']).done;
  assert.deepEqual([oriel.status, oriel.lines[0].code, d.state.requests.length], [1, 'pairing-other-soul', 1]);
  const mars = await cli(home, ['pair', d.url.replace('/w?', '/mars?'), '--name', 'Fern', '--wait']).done;
  assert.deepEqual([mars.status, mars.lines[0].code], [1, 'pairing-other-world']);
  assert.match(mars.lines[0].detail, /a request for Fern in w is waiting for your approval \(code BCDF-GHJ1\): answer it on the page first/);
});

test('A4: a decline ends the wait at once: exit 1, and nothing runs', async () => {
  const d = await directory(), home = join(dir, 'declined', '.souls');
  d.state.answer = 'declined';
  const began = Date.now(), r = await cli(home, ['pair', d.url, '--name', 'Fern', '--wait']).done;
  assert.deepEqual([r.status, r.lines[0].step, d.state.polls], [1, 'declined', 1], r.out);
  assert.ok(Date.now() - began < 30_000);
  assert.match(r.lines[0].say, /Do not ask again unless they tell you to/);
  assert.deepEqual(runtimes(home), []);
});

test('A4: stopped before the click, and stopped after it before the client starts: run again, each ends with one Soul, started', async () => {
  const d = await directory(), home = join(dir, 'stopped', '.souls'), args = ['pair', d.url, '--name', 'Fern', '--wait'];
  homes.push(home);
  // Stopped while it waits, before the click.
  const before = cli(home, args);
  await until(() => d.state.polls >= 1);
  before.p.kill('SIGTERM');
  assert.equal((await before.done).signal, 'SIGTERM');
  assert.deepEqual(runtimes(home), []);
  // Run again: the same request, the same code; the click; this time stopped after the token is kept, while the
  // world's later fetches have not answered, so before the client starts.
  d.state.hang = true;
  const after = cli(home, args);
  await until(() => d.state.polls >= 2);
  assert.match(after.err(), /check it shows the code BCDF-GHJ1/);
  d.state.answer = 'approved';
  // souls#6700: the token kept is the event waited for, not a time after it was handed (200 ms was short on Windows)
  await until(() => { try { return soulsOf(home).includes(id); } catch { return false; } });
  after.p.kill('SIGTERM');
  assert.equal((await after.done).signal, 'SIGTERM');
  assert.deepEqual([soulsOf(home), runtimes(home)], [[id], []], 'paired, and no client yet');
  // Run again: approved and not started, so it starts the Soul and gives the first answer it was owed; nothing asked.
  d.state.hang = false;
  const last = await cli(home, args).done;
  if (!library) return assert.deepEqual([last.lines[0].step, last.status], ['not-started', 1], last.out);
  assert.equal(last.status, 0, last.out + last.err);
  assert.deepEqual([last.lines[0].step, last.lines[0].soul, last.lines[0].name], ['started', id, 'Fern']);
  assert.deepEqual(Object.keys(last.lines[0]), ['ok', 'you', 'step', 'soul', 'name', 'where', 'see', 'say', 'next', 'listen', 'help']);
  assert.equal(listeningOf(soulDirOf(home, id))?.answer, 'yes');
  assert.deepEqual(runtimes(home), [id]);
  assert.deepEqual([d.state.requests.length, soulsOf(home)], [1, [id]]);
  // Once that answer is given, the same call again is answered here.
  const after2 = await cli(home, args).done;
  assert.deepEqual([after2.status, after2.lines[0].step, after2.lines[0].running], [0, 'here', true], after2.out);
});

test('the first look is bounded as a whole: a client that never answers a look costs at most the bound, not its patience', async () => {
  const asked = [];
  // as the client's call does: no answer within its ms, it fails
  const ask = (req, ms) => { asked.push(ms); return new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('no answer'), { code: 'daemon-not-answering' })), ms)); };
  const home = join(dir, 'silent', '.souls');
  mkdirSync(home, { recursive: true });
  const began = Date.now();
  const answer = await startedAnswer(home, { soul: id, name: 'Fern', world: 'w', within: WHERE_WITHIN_MS, ask });
  const took = Date.now() - began;
  assert.ok(took < WHERE_WITHIN_MS + 1500, `${took} ms`);
  assert.ok(asked.every((ms) => ms <= WHERE_WITHIN_MS), asked.join(','));
  assert.deepEqual([answer.step, answer.where], ['started', null]);
});

test('A2: an answer too long for 1,280 bytes keeps every field and shortens its say; listen outside Claude Code reads once', () => {
  const answer = pairAnswer({ soul: id, name: 'F'.repeat(60), where: 'W'.repeat(120), see: `https://soul.game/w/eden/#soul/${id}`, say: 'ä'.repeat(900), listen: 'node soul.mjs stream --next' });
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= PAIR_ANSWER_MOST);
  assert.deepEqual(Object.keys(answer), ['ok', 'step', 'soul', 'name', 'where', 'see', 'say', 'next', 'listen', 'help']);
  assert.ok(answer.say.endsWith('…') && answer.say.length > 100, answer.say);
});

test('A7: help skill prints the skill\'s bytes', async () => {
  const r = await cli(join(dir, 'skill', '.souls'), ['help', 'skill']).done;
  assert.equal(r.status, 0);
  assert.equal(r.out, readFileSync(resolve(here, '../../skill/SKILL.md'), 'utf8').replaceAll('node ~/.souls/soul.mjs', 'node soul.mjs'));
});
