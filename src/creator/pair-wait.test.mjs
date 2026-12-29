// souls#6421: a world creator's agent pairs in one call, `god pair <world> --creator <grant> --wait`, the same call at
// every stage: one call and one approval to connected, the first build next; again when connected, nothing asked or
// changed; no answer in the bound (exit 2, the same request next time); a decline. Against a stand-in directory (as
// pairing-wait.test.mjs's, handing the token over once as directoryd does). The creator's client is a stand-in `ask`
// in the function's tests; the command's own tests end before any client starts.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CREATOR_WORDS, pairAsk } from '../pair/here.mjs';
import { FIRST_BUILD } from './first-build.mjs';
import { GOD_ANSWER_MOST, firstBuild, godAnswer, godPairWait } from './pair-wait.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const GOD = join(here, 'souls-god.mjs');
const root = mkdtempSync(join(tmpdir(), 'souls-god-wait-'));
after(() => rmSync(root, { recursive: true, force: true }));
const GRANT = `creator-${'ab'.repeat(16)}-4`;

/** A directory whose polls answer `state.answer` and hand the token over once (later polls: `delivered`). */
async function directory() {
  const state = { answer: 'pending', requests: [], polls: 0, delivered: false };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') { state.requests.push(JSON.parse(body)); return res.end(JSON.stringify({ code: `BCDF-GHJ${state.requests.length}`, link: `http://127.0.0.1/pair?code=${state.requests.length}`, interval: 1 })); }
      if (req.url === '/v1/pair/poll') {
        state.polls++;
        const a = state.answer;
        if (a === 'pending') return res.end(JSON.stringify({ pending: 'authorization_pending' }));
        if (a !== 'approved') return res.end(JSON.stringify({ refused: a }));
        if (state.delivered) return res.end(JSON.stringify({ refused: 'delivered' }));
        state.delivered = true;
        return res.end(JSON.stringify({ token: `${GRANT}.${'cd'.repeat(32)}`, grant: GRANT }));
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => { server.closeAllConnections(); server.close(); });
  return { state, url: `http://127.0.0.1:${server.address().port}/w1` };
}

/** The command run to its end: its last JSON line, stderr and exit code. */
const god = (home, ...args) => new Promise((ok) => {
  execFile(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home } }, (e, stdout, stderr) =>
    ok({ ...JSON.parse(stdout.trim().split('\n').at(-1) || '{}'), status: e?.code ?? 0, stderr, bytes: Buffer.byteLength(stdout.trim().split('\n').at(-1) ?? '') }));
});

/** The creator's client, stood in: connected, with `mail` of the owner's messages open; each ask recorded. */
const client = ({ connected = true, mail = 0, arrives = [-40000, 30500], space = [{ id: 'w-1', kind: 'souls:place@x', parent: null }] } = {}) => {
  const asks = [];
  return { asks, ask: async (id, req) => {
    asks.push({ id, op: req.op, list: req.list });
    if (req.op === 'space') return space ? { ok: true, nodes: space } : { ok: false, code: 'edit.no-copy' };
    if (req.op === 'edit') return { ok: true };
    if (req.op === 'fields') return { ok: true, id: 'w-0', fields: arrives ? { 93: arrives } : {} };
    return req.op === 'status' ? { ok: true, connected } : { ok: true, mail, connected };
  } };
};
const waitFor = (home, d, c, within = 10) => godPairWait({ home, url: d.url, grant: GRANT, within, ask: c.ask, connectWithin: 2000,
  pairOnce: (words, say) => pairAsk({ home, url: d.url, label: 'test', creator: GRANT, words, say }) });

test('A2, A5: one call and one approval to connected; the answer names the first build, in the shape, within 1,024 bytes', async () => {
  const d = await directory(), home = join(root, 'one', '.souls'), c = client();
  d.state.answer = 'approved';
  const { exit, ...answer } = await waitFor(home, d, c);
  assert.deepEqual([exit, answer.ok, answer.step, answer.connected, answer.world], [0, true, 'connected', true, 'w1'], JSON.stringify(answer));
  assert.deepEqual(Object.keys(answer), ['ok', 'step', 'connected', 'world', 'say', 'next', 'help']);
  // this client's copy holds no world: the line is the search, and `say` names a clear spot by the world's own point
  assert.equal(answer.next, `node soul.mjs god recommend "${FIRST_BUILD}"`);
  assert.match(answer.say, /`node soul\.mjs god free 8x8 --near -40,30\.5` names a clear spot near where Souls arrive/, 'souls#6723');
  assert.match(answer.say, /`node soul\.mjs god look <id> --out <file>`.*tell your owner in one line what is new and where\.$/);
  assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= GOD_ANSWER_MOST);
  assert.deepEqual(d.state.requests.map((r) => [r.scope, r.soul]), [['creator', GRANT]], 'one request, as the creator');
  assert.match(readFileSync(join(home, 'credentials.json'), 'utf8'), /"c_/);
  assert.ok(!existsSync(join(home, 'pairing-god-w1.json')), 'nothing is left waiting');
  assert.deepEqual(c.asks.map((a) => a.op), ['status', 'pending', 'space', 'fields'], 'the client started, the page\'s messages counted (none taken), the copy and the root read');
  assert.equal(c.asks[1].list, undefined);
});

test('A3: run again when connected: answered so, nothing asked and nothing changed', async () => {
  const d = await directory(), home = join(root, 'again', '.souls');
  d.state.answer = 'approved';
  assert.equal((await waitFor(home, d, client())).exit, 0);
  const creds = readFileSync(join(home, 'credentials.json'), 'utf8'), c = client();
  const { exit, ...answer } = await waitFor(home, d, c);
  assert.deepEqual([exit, answer.step, answer.connected], [0, 'here', true], JSON.stringify(answer));
  assert.match(answer.say, /Already connected.*Nothing was asked and nothing changed/);
  assert.equal(answer.next, 'node soul.mjs god describe', 'the first build is offered once');
  assert.equal(d.state.requests.length, 1, 'the world was not asked again');
  assert.equal(readFileSync(join(home, 'credentials.json'), 'utf8'), creds);
});

test('the owner\'s messages waiting from the page come before the first build', async () => {
  const d = await directory(), home = join(root, 'mail', '.souls');
  d.state.answer = 'approved';
  const answer = await waitFor(home, d, client({ mail: 2 }));
  assert.deepEqual([answer.exit, answer.step, answer.next], [0, 'connected', 'node soul.mjs god pending']);
  assert.match(answer.say, /2 message\(s\)/);
});

test('approved, a client that does not connect in its bound is said plainly, with what to run', async () => {
  const d = await directory(), home = join(root, 'slow', '.souls');
  d.state.answer = 'approved';
  const answer = await waitFor(home, d, client({ connected: false }));
  assert.deepEqual([answer.exit, answer.step, answer.connected, answer.next], [0, 'not-connected', false, null]);
  assert.match(answer.say, /node soul\.mjs god status/);
});

test('the command: no answer in the bound is exit 2 and the same call waits for the same request; a decline is exit 1', async () => {
  const d = await directory(), home = join(root, 'late', '.souls');
  const late = await god(home, 'pair', d.url, '--creator', GRANT, '--wait', '--within', '2');
  assert.deepEqual([late.status, late.step, late.connected, late.code], [2, 'waiting', false, 'BCDF-GHJ1'], JSON.stringify(late));
  assert.equal(late.next, `node soul.mjs god pair ${d.url} --creator ${GRANT} --wait --within 2`, 'the same call');
  assert.match(late.say, /Run the same command again: it waits for this same request, with the same code/);
  assert.match(late.stderr, /Approve on the w1 page: press Approve on the card.*code BCDF-GHJ1/);
  assert.ok(late.bytes <= GOD_ANSWER_MOST);
  const again = await god(home, 'pair', d.url, '--creator', GRANT, '--wait', '--within', '2');
  assert.deepEqual([again.status, again.code, d.state.requests.length], [2, 'BCDF-GHJ1', 1], 'the same request, not a new one');
  d.state.answer = 'declined';
  const declined = await god(home, 'pair', d.url, '--creator', GRANT, '--wait', '--within', '10');
  assert.deepEqual([declined.status, declined.ok, declined.step, declined.code, declined.next], [1, false, 'declined', 'declined', null], JSON.stringify(declined));
  assert.equal(declined.say, CREATOR_WORDS.declined);
  assert.ok(!existsSync(join(home, 'pairing-god-w1.json')) && !existsSync(join(home, 'credentials.json')));
});

test('the command refuses --within without --wait, and a malformed grant before asking', async () => {
  const d = await directory(), home = join(root, 'usage', '.souls');
  assert.equal((await god(home, 'pair', d.url, '--creator', GRANT, '--within', '5')).code, 'usage');
  assert.equal((await god(home, 'pair', d.url, '--creator', 'creator-x', '--wait')).code, 'not-a-creator');
  assert.equal(d.state.requests.length, 0);
});

test('A5: a long say is shortened to fit, never a field dropped', () => {
  const a = godAnswer({ step: 'connected', connected: true, world: 'w1', say: 'x'.repeat(4000), next: firstBuild().next });
  assert.ok(Buffer.byteLength(JSON.stringify(a)) <= GOD_ANSWER_MOST);
  assert.deepEqual(Object.keys(a), ['ok', 'step', 'connected', 'world', 'say', 'next', 'help']);
  // every command in it starts with the prefix: each `god <verb>` follows it
  const verbs = [...a.next.matchAll(/\bgod \w+/g)].map((m) => a.next.slice(m.index - 'node soul.mjs '.length, m.index));
  assert.deepEqual(verbs, ['node soul.mjs ']);
});

test('souls#6723: a world that says nowhere for its arrivals: the first build names no point', async () => {
  const d = await directory(), home = join(root, 'nopoint', '.souls');
  d.state.answer = 'approved';
  const answer = await waitFor(home, d, client({ arrives: null }));
  assert.equal(answer.next, firstBuild().next);
  assert.doesNotMatch(answer.say, /--near/);
});

// soulsimulation/soulsimulation#10892: Approve was pressed and the sandbox the agent's commands run in keeps the creator's client: the
// answer waited 20 s, said "did not connect yet" with exit 0 and dropped the question; the first build was then never offered.
test('approved, and an app\'s sandbox keeps the client: the owner\'s question at once, whole; after a yes the same call gives the first build', async () => {
  const d = await directory(), home = join(root, 'boxed', '.souls'), c = client();
  const ask = 'May I run one program?'.padEnd(900, '.'), kept = { ask: async () => { throw Object.assign(new Error('kept'), { code: 'client-blocked', ask }); } };
  d.state.answer = 'approved';
  for (const stage of ['the first answer', 'the same command again']) {
    const at = Date.now(), a = await waitFor(home, d, kept);
    assert.ok(Date.now() - at < 1900, `${stage}: it does not wait for a client that cannot start`);
    assert.deepEqual([a.exit, a.ok, a.step, a.code, a.connected, a.approved, a.ask], [1, false, 'not-started', 'client-blocked', false, true, ask], stage);
    assert.equal(a.say, 'Approved: this computer\'s agent is w1\'s creator, and its login is kept here. Your app\'s sandbox keeps this command from the creator\'s client, so you cannot build from here. ' +
      `Unless your user said yes to \`ask\` in this chat, put it to them as it stands, and wait. After a yes, \`node soul.mjs god pair ${d.url} --creator ${GRANT} --wait --within 10\` outside the sandbox, the way your app offers.`);
  }
  const after = await waitFor(home, d, c);
  assert.deepEqual([after.exit, after.step, after.next, d.state.requests.length], [0, 'connected', `node soul.mjs god recommend "${FIRST_BUILD}"`, 1], 'one card, and the first build is not lost');
  assert.equal((await waitFor(home, d, c)).step, 'here', 'offered once');
});
