// N13: `pair` asks and returns, leaving nothing running; `start` waits in the foreground for the person's answer and
// only then starts the Soul's client; a second pair or start while one waits, and a start with nothing, are refused. Against a
// stand-in directory (the real one's poll rules: interval from the request, slow_down sooner), the client's own CLI.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertMode } from '../../tools/lib/mode.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-n13-'));
after(() => removeDir(dir));
const grant = `soul-${'ab'.repeat(16)}-0`;

/** A directory whose next poll answer is `state.answer` ('pending', 'approved' or a refusal name). */
async function directory() {
  const state = { answer: 'pending', requests: [], polls: [], accountPairs: [] };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/v1/pair/request') {
        const asked = JSON.parse(body); state.requests.push(asked);
        // souls#7561: a look the directory refuses is named in the answer; the request stands
        const look = asked.look === undefined || state.ignoreLook ? {} : state.lookRefused ? { look_refused: state.lookRefused } : { look: 'kept' };
        return res.end(JSON.stringify({ code: `BCDF-GHJ${state.requests.length}`, link: `http://127.0.0.1/pair?code=${state.requests.length}`, interval: 1, ...look }));
      }
      if (req.url === '/v1/agent/account/login') return res.end(JSON.stringify({ request: { id: 'aq_test', confirm: 'ABCD' }, approvalURL: `http://127.0.0.1:${server.address().port}/pair?request=aq_test`, intervalSeconds: 1 }));
      if (req.url === '/v1/agent/account/requests/poll') return res.end(JSON.stringify({ request: { status: 'ready' }, token: `sacct_${'a'.repeat(43)}`, account: { id: 'acct_test' } }));
      if (req.url === '/v1/agent/account') return res.end(JSON.stringify({ account: { id: 'acct_test' }, souls: [] }));
      if (req.url === '/v1/agent/account/pair') {
        state.accountPairs.push(JSON.parse(body));
        return res.end(JSON.stringify({ grant, token: `${grant}.${'cd'.repeat(32)}` }));
      }
      if (req.url === '/v1/pair/poll') {
        state.polls.push(JSON.parse(body).secret);
        const a = state.answer;
        return res.end(JSON.stringify(a === 'pending' ? { pending: 'authorization_pending' } : a === 'approved' ? { token: `${grant}.${'cd'.repeat(32)}`, grant } : { refused: a }));
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => server.close());
  return { state, url: `http://127.0.0.1:${server.address().port}/w?gateway=ws://127.0.0.1:1/v2/ws` };
}

/** The CLI run to its end: its JSON lines, stderr and exit code; `onLine` sees each line as it comes. */
function cli(home, args, onLine = () => {}) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, ...(process.env.SOULS_REPLICA_PKG ? { SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; for (const l of String(d).split('\n')) if (l.startsWith('{')) onLine(JSON.parse(l)); });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (status) => ok({ status, lines: out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)), err, pid: p.pid }));
  });
}
const running = (home) => spawnSync('ps', ['-Ao', 'command='], { encoding: 'utf8', maxBuffer: 256 << 20 }).stdout.split('\n').filter((l) => l.includes(home));

/** A world's address as a printed command has it here. */
const typed = (url) => (process.platform === 'win32' ? `"${url}"` : `'${url}'`);

test('pair asks and returns at once, nothing running; start waits for the answer, then starts the client', async () => {
  const d = await directory(), home = join(dir, 'approved', '.souls');
  const r = await cli(home, ['pair', d.url, '--name', 'Fern']);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.lines.map((l) => l.step), ['approve']);
  const [asked] = r.lines;
  assert.equal(asked.code, 'BCDF-GHJ1');
  assert.match(r.err, /^Approve this Soul: open this link while signed in/);
  // What comes next is told before it runs: the link for a person with no page open, the one command that waits
  // (soulsimulation/soulsimulation#12300), then the client in the background, where it writes, how to stop.
  assert.match(asked.say, /^Waiting for your user's approval on the page; nothing is running\. Give them the whole link and the code in a message of your own/);
  assert.match(asked.say, /Then run `node soul\.mjs pair \S+ --name "Fern" --wait`: it waits for their answer and starts Fern's client in the background here, which writes only in `\.souls` and runs until `node soul\.mjs quit` or Disconnect on Fern's card\.$/);
  assert.equal(d.state.polls.length, 0, 'pair does not wait');
  assertMode(join(home, 'pairing.json'), 0o600);
  assert.deepEqual(running(home), [], 'nothing of this home runs after pair');
  // Not approved yet, look says where the pairing stands.
  assert.match((await cli(home, ['look'])).lines[0].say, /waiting for your owner to approve.*BCDF-GHJ1.*`node soul.mjs start`/);

  // start waits here for the answer; a pair or a second start meanwhile is refused by name.
  let pending = true, ended = null;
  const waiting = cli(home, ['start', '--within', '30']).then((r) => { pending = false; ended = r; return r; });
  // Busy once start has written its pid into pairing.json (here.mjs `startWait`), not after a fixed sleep: a slow
  // start under a full run's load was still before that write at 700 ms.
  const holder = () => { try { return JSON.parse(readFileSync(join(home, 'pairing.json'), 'utf8')).pid; } catch { return undefined; } };
  while (pending && !Number.isInteger(holder())) await new Promise((ok) => setTimeout(ok, 20));
  // A start that ended here says why (a Windows run once saw it end within this wait, its output not kept).
  assert.ok(pending, `start is still waiting for the answer: ${JSON.stringify({ status: ended?.status, lines: ended?.lines, err: ended?.err?.slice(-800) })}`);
  assert.deepEqual((await cli(home, ['start'])).lines[0].code, 'pairing-busy');
  assert.deepEqual((await cli(home, ['pair', d.url, '--name', 'Fern'])).lines[0].code, 'pairing-busy');
  d.state.answer = 'approved';
  const w = await waiting;
  assert.match(w.err, /Waiting here up to 30 s for the answer on the page \(code BCDF-GHJ1\)/);
  // No gateway here: the client is started (the daemon), and start says what it is, whatever it then reaches. Where the
  // daemon's library is not built (SOULS_REPLICA_PKG unset, no kit/), it says plainly that the client did not start.
  const started = w.lines.at(-1);
  assert.deepEqual([started.approved, started.soul, started.name], [true, `s_${'ab'.repeat(16)}-0`, 'Fern'], w.err);
  if (started.step === 'started') assert.match(started.say, /^Approved: Fern is your user's\. Started: Fern's client runs in the background on this computer\..*`node soul.mjs quit`.* Tell your user the line in you first/);
  // souls#7892: approved here, the answer starts with who the Soul is, in which world, and its link
  if (started.step === 'started') assert.deepEqual([Object.keys(started).slice(0, 2), started.you], [['ok', 'you'], `You are Fern, in w: ${new URL(d.url).origin}/w/w/#soul/s_${'ab'.repeat(16)}-0`]);
  else assert.deepEqual([started.step, w.status, /`node soul.mjs start` tries again/.test(started.say)], ['not-started', 1, true], JSON.stringify(started));
  assertMode(join(home, 'credentials.json'), 0o600);
  assert.ok(!existsSync(join(home, 'pairing.json')), 'nothing is left waiting');
  assert.equal(new Set(d.state.polls).size, 1, 'every poll is the one request\'s');
  const secret = d.state.polls[0];
  assert.ok(![...r.lines, ...w.lines].some((l) => JSON.stringify(l).includes(secret)) && !w.err.includes(secret), 'the secret is never printed');
  if (started.step === 'started') { const quit = await cli(home, ['quit']); assert.equal(quit.status, 0, JSON.stringify(quit.lines)); }
});

test('past its bound start says to run it again, and waits for the same request; pair again gives the same code', async () => {
  const d = await directory(), home = join(dir, 'bound', '.souls');
  assert.equal((await cli(home, ['pair', d.url, '--name', 'Fern'])).status, 0);
  const r = await cli(home, ['start', '--within', '2']);
  assert.equal(r.status, 2, r.err);
  assert.deepEqual([r.lines[0].step, r.lines[0].code], ['waiting', 'BCDF-GHJ1']);
  assert.match(r.lines[0].say, /No answer yet after 2 s; nothing is running\..*run `node soul.mjs start` again/);
  assert.ok(d.state.polls.length >= 1, 'it polled while waiting');
  assert.deepEqual(running(home), []);
  // The same world again within ten minutes: the same request, its code, no second card.
  const again = await cli(home, ['pair', d.url, '--name', 'Fern']);
  assert.deepEqual([again.status, again.lines[0].code, again.lines[0].resumed, d.state.requests.length], [0, 'BCDF-GHJ1', true, 1]);
  d.state.answer = 'soul-connected';
  const refused = await cli(home, ['start', '--within', '30']);
  assert.equal(refused.status, 1, refused.err);
  assert.deepEqual([refused.lines[0].step, refused.lines[0].code], ['refused', 'soul-connected']);
  assert.match(refused.lines[0].say, /nothing joined the world and nothing is running/);
  assert.ok(!existsSync(join(home, 'pairing.json')) && !existsSync(join(home, 'credentials.json')));
  assert.match(readFileSync(join(home, 'pairing.log'), 'utf8'), /"code":"soul-connected"/);
  assert.equal(new Set(d.state.polls).size, 1);
});

test('souls#6778: a card older than ten minutes has left the page: start asks once, says so in one line with the command that asks again, and never says wait', async () => {
  const d = await directory(), home = join(dir, 'expired', '.souls'), file = join(home, 'pairing.json');
  assert.equal((await cli(home, ['pair', d.url, '--name', 'Fern'])).status, 0);
  const age = () => { const held = JSON.parse(readFileSync(file, 'utf8')); writeFileSync(file, JSON.stringify({ ...held, asked: held.asked - 11 * 60_000, polled: held.polled - 11 * 60_000 })); };
  age();
  const began = Date.now(), r = await cli(home, ['start', '--within', '90']);
  assert.deepEqual([r.status, r.lines[0].step, r.lines[0].code, d.state.polls.length], [1, 'expired', 'pairing-expired', 1], r.err);
  assert.ok(Date.now() - began < 60_000, 'it did not wait its 90 s out');
  assert.equal(r.lines[0].say, `Fern's card left the world page after ten minutes with no answer, so nothing joined the world and nothing is running. ` +
    `\`node soul.mjs pair ${typed(d.url)} --name "Fern" --wait\` asks again: a new card on the page, with a new code.`);
  assert.doesNotMatch(r.lines[0].say + r.err, /wait(s|ing) (here|for)|No answer yet/i);
  assert.deepEqual(running(home), []);
  assert.match((await cli(home, ['look'])).lines[0].say, /the pairing ended \(pairing-expired\)\. Run pair again/);
  // approved by its link meanwhile (a request never ends at the directory): the one poll takes it, and the Soul is here
  d.state.answer = 'approved';
  const late = await cli(home, ['start']);
  assert.deepEqual([late.lines.at(-1).approved, late.lines.at(-1).name, existsSync(file)], [true, 'Fern', false], late.err);
  if (late.lines.at(-1).step === 'started') await cli(home, ['quit']);
  // asked again: a new request, which names the old one, so the directory supersedes it
  const again = join(dir, 'expired-again', '.souls'), kept = join(again, 'pairing.json');
  d.state.answer = 'pending';
  assert.equal((await cli(again, ['pair', d.url, '--name', 'Moss'])).status, 0);
  const held = JSON.parse(readFileSync(kept, 'utf8'));
  writeFileSync(kept, JSON.stringify({ ...held, asked: held.asked - 11 * 60_000, polled: held.polled - 11 * 60_000 }));
  assert.equal((await cli(again, ['start'])).lines[0].step, 'expired');
  const fresh = await cli(again, ['pair', d.url, '--name', 'Moss']);
  assert.deepEqual([fresh.status, fresh.lines[0].code !== held.code, fresh.lines[0].resumed], [0, true, undefined], fresh.err);
  assert.ok(d.state.requests.at(-1).replaces, 'the new request names the old one');
});

test('declined on the page, start ends at once: step declined, exit 1, and the agent is told not to ask again', async () => {
  const d = await directory(), home = join(dir, 'declined', '.souls');
  assert.equal((await cli(home, ['pair', d.url, '--name', 'Fern'])).status, 0);
  d.state.answer = 'declined';
  const began = Date.now(), r = await cli(home, ['start', '--within', '90']);
  // Ended at the first poll that saw it, not at its 90 s bound (wall time here depends on the machine's load).
  assert.deepEqual([d.state.polls.length, Date.now() - began < 60_000], [1, true]);
  assert.equal(r.status, 1, r.err);
  assert.deepEqual([r.lines[0].step, r.lines[0].code], ['declined', 'declined']);
  assert.equal(r.lines[0].say, 'Your user declined this request on the page: nothing joined the world and nothing is running. Do not ask again unless they tell you to.');
  assert.ok(!existsSync(join(home, 'pairing.json')) && !existsSync(join(home, 'credentials.json')));
  assert.match((await cli(home, ['look'])).lines[0].say, /declined the pairing\. Do not ask again unless they tell you to/);
  assert.deepEqual(running(home), []);
});

// #6304 G2/G4/A3, a world creator's agent (`god pair`, the same two steps).
const GOD = resolve(dirname(fileURLToPath(import.meta.url)), '../creator/souls-god.mjs');
const creator = `creator-${'cd'.repeat(16)}-1`;
const god = (home, args) => new Promise((ok) => {
  const p = spawn(process.execPath, [GOD, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('close', (status) => ok({ status, line: JSON.parse(out.trim().split('\n').at(-1) || 'null'), err }));
});
const sha = async (t) => (await import('node:crypto')).createHash('sha256').update(t).digest('hex');

const inWorld = (url, world) => url.replace('/w?', `/${world}?`);
const kept = (home, world) => JSON.parse(readFileSync(join(home, `pairing-god-${world}.json`), 'utf8'));

test('#6304 G4: godmode asked in two worlds from one folder keeps both waiting; asked again, the same world gives the same code', async () => {
  const eden = await directory(), mars = await directory(), home = join(dir, 'two-worlds', '.souls');
  const a = await god(home, ['pair', inWorld(eden.url, 'eden'), '--creator', creator]);
  const b = await god(home, ['pair', inWorld(mars.url, 'mars'), '--creator', creator]);
  assert.deepEqual([a.status, b.status, a.line.code, b.line.code], [0, 0, 'BCDF-GHJ1', 'BCDF-GHJ1'], a.err + b.err);
  assert.deepEqual([kept(home, 'eden').code, kept(home, 'mars').code], ['BCDF-GHJ1', 'BCDF-GHJ1'], 'both stand');
  // #6304 G2: --force no longer asks afresh: the same world's young request, the same code, no second card
  const again = await god(home, ['pair', inWorld(eden.url, 'eden'), '--creator', creator, '--force']);
  assert.deepEqual([again.status, again.line.code, again.line.resumed, eden.state.requests.length], [0, 'BCDF-GHJ1', true, 1]);
  // god start answers both: approved in Eden, still waiting in Mars
  eden.state.answer = 'approved';
  const started = await god(home, ['start', '--within', '4']);
  const by = Object.fromEntries(started.line.answers.map((x) => [x.world, x.step]));
  assert.deepEqual([started.status, by.eden, by.mars], [0, 'approved', 'waiting'], started.err + JSON.stringify(started.line));
  assert.ok(!existsSync(join(home, 'pairing-god-eden.json')) && existsSync(join(home, 'pairing-god-mars.json')));
});

test('#6304 A3: asked afresh for the same world, the new request names the old one\'s secret, so the directory supersedes it', async () => {
  const d = await directory(), home = join(dir, 'supersede', '.souls'), url = inWorld(d.url, 'eden');
  assert.equal((await god(home, ['pair', url, '--creator', creator])).status, 0);
  assert.equal(d.state.requests[0].replaces, undefined, 'a first request replaces nothing');
  // older than the ten minutes a request is given again for
  const held = kept(home, 'eden');
  writeFileSync(join(home, 'pairing-god-eden.json'), JSON.stringify({ ...held, asked: held.asked - 11 * 60_000 }));
  const fresh = await god(home, ['pair', url, '--creator', creator]);
  assert.deepEqual([fresh.status, fresh.line.code], [0, 'BCDF-GHJ2'], fresh.err);
  assert.equal(await sha(d.state.requests[1].replaces), d.state.requests[0].secret_hash);
});

test('soulsimulation#11909: the page\'s mark goes with the request, and with the one that asks again; never into the world\'s address', async () => {
  const { state, url } = await directory(), home = join(dir, 'marked'), mark = '0123456789abcdef';
  const r = await cli(home, ['pair', `${url}&for=${mark}`, '--name', 'Fern']);
  assert.equal(r.status, 0, r.err);
  assert.equal(state.requests[0].for, mark);
  const kept = () => JSON.parse(readFileSync(join(home, 'pairing.json'), 'utf8'));
  assert.deepEqual([kept().mark, /for=/.test(kept().url)], [mark, false]);
  assert.equal((await cli(home, ['pair', url, '--name', 'Fern'])).lines[0].resumed, true, 'the same address without it: the same request');
  // the card ran out: the command that asks again names the world alone, and the request is for the same page still
  writeFileSync(join(home, 'pairing.json'), JSON.stringify({ ...kept(), asked: Date.now() - 3600_000 }));
  await cli(home, ['pair', url, '--name', 'Fern']);
  assert.equal(state.requests.length, 2);
  assert.equal(state.requests[1].for, mark);
  // no mark, or none of a page's: none is sent
  for (const [i, end] of ['', '&for=', '&for=ABCD-EFGH', '&for=0123456789ABCDEF'].entries()) {
    await cli(join(dir, `unmarked-${i}`), ['pair', `${url}${end}`, '--name', 'Fern']);
    assert.equal('for' in state.requests.at(-1), false, end);
  }
});

test('#6304 A3: a Soul\'s pair for another world while this folder\'s Soul request waits is refused by name, never a silent overwrite', async () => {
  const eden = await directory(), mars = await directory(), home = join(dir, 'soul-two-worlds', '.souls');
  assert.equal((await cli(home, ['pair', inWorld(eden.url, 'eden'), '--name', 'Fern'])).status, 0);
  const second = await cli(home, ['pair', inWorld(mars.url, 'mars'), '--name', 'Fern']);
  assert.deepEqual([second.status, second.lines[0].code, mars.state.requests.length], [1, 'pairing-other-world', 0], second.err);
  assert.equal(JSON.parse(readFileSync(join(home, 'pairing.json'), 'utf8')).world, 'eden');
});

test('start with no request waiting and no Soul is refused pairing-none', async () => {
  const none = await cli(join(dir, 'none', '.souls'), ['start']);
  assert.deepEqual([none.status, none.lines[0].code], [1, 'pairing-none']);
});

test('souls#7561: pair --look sends a new Soul\'s look params with the request; a refused look is named and the pairing goes on', async () => {
  const d = await directory();
  const pairIn = (name, ...look) => cli(join(dir, `look-${name}`, '.souls'), ['pair', d.url, '--name', name, ...look]);
  // a preset, as `look set` takes it
  let r = await pairIn('Fern', '--look', 'punk');
  assert.equal(r.status, 0, r.err);
  assert.equal(r.lines[0].step, 'approve');
  assert.equal(r.lines[0].look, 'kept');
  assert.equal(d.state.requests.at(-1).look, '{"preset":"punk"}');
  assert.equal(d.state.requests.at(-1).new, true);
  // a params file: its params go, as one object
  const file = join(dir, 'look-moss.json');
  writeFileSync(file, JSON.stringify({ height: 1.82, hair: 'bob', hair1: '#3a2a1a' }, null, 2));
  r = await pairIn('Moss', '--look', file);
  assert.equal(r.lines[0].look, 'kept');
  // soulsimulation/soulsimulation#11487: with the rest drawn for it, so that it is not everybody's grey shirt
  const sent = JSON.parse(d.state.requests.at(-1).look);
  assert.deepEqual([sent.height, sent.hair, sent.hair1], [1.82, 'bob', '#3a2a1a']);
  assert.ok(sent.top && sent.top1 && sent.skin && sent.frame);
  // without --look, none is sent
  r = await pairIn('Ash');
  assert.equal(d.state.requests.at(-1).look, undefined);
  assert.equal(r.lines[0].look, undefined);
  // the directory refuses it: named, and the pairing goes on
  d.state.lookRefused = 'look-too-long';
  r = await pairIn('Reed', '--look', 'punk');
  assert.equal(r.status, 0, r.err);
  assert.equal(r.lines[0].step, 'approve');
  assert.match(r.lines[0].look_refused, /^look-too-long; it arrives with its seeded look/);
  // a file that is not a look: nothing is sent, the refusal is named, and the request is asked all the same
  const asked = d.state.requests.length;
  writeFileSync(join(dir, 'look-bad.json'), '[1, 2]');
  r = await pairIn('Wren', '--look', join(dir, 'look-bad.json'));
  assert.equal(r.status, 0, r.err);
  assert.equal(r.lines[0].step, 'approve');
  assert.equal(d.state.requests.length, asked + 1);
  assert.equal(d.state.requests.at(-1).look, undefined);
  assert.match(r.lines[0].look_refused, /^look-params: /);
  // A missing look value leaves the next pairing control intact and refuses only the look.
  r = await pairIn('Willow', '--look', '--another');
  assert.equal(r.status, 0, r.err);
  assert.equal(r.lines[0].step, 'approve');
  assert.equal(d.state.requests.length, asked + 2);
  assert.equal(d.state.requests.at(-1).look, undefined);
  assert.match(r.lines[0].look_refused, /^look-set-usage:/);
});

test('souls#7561: resumed pairing keeps its original kept or refused look receipt and asks only once', async () => {
  for (const mode of ['kept', 'refused', 'local', 'unacknowledged']) {
    const d = await directory(), home = join(dir, `resume-look-${mode}`, '.souls');
    d.state.lookRefused = mode === 'refused' ? 'look-field' : undefined;
    d.state.ignoreLook = mode === 'unacknowledged';
    const file = join(dir, `resume-${mode}.json`);
    writeFileSync(file, mode === 'local' ? '[]' : '{"height":1.82}');
    const first = await cli(home, ['pair', d.url, '--name', 'Fern', '--look', file]);
    assert.equal(first.status, 0, first.err);
    writeFileSync(file, '{"height":1.6}');
    const again = await cli(home, ['pair', d.url, '--name', 'Fern', '--look', file]);
    assert.equal(again.status, 0, again.err);
    assert.equal(again.lines[0].resumed, true);
    assert.match(again.lines[0].look_note, /original pairing; its look was not changed/);
    assert.equal(again.lines[0].code, first.lines[0].code);
    assert.equal(d.state.requests.length, 1, 'a changed file does not replace the waiting request');
    if (mode === 'kept') assert.equal(again.lines[0].look, 'kept');
    else {
      assert.equal(again.lines[0].look, undefined);
      if (mode === 'unacknowledged') assert.doesNotMatch(again.lines[0].look_refused, /seeded look/);
      assert.equal(again.lines[0].look_refused, first.lines[0].look_refused);
      assert.match(again.lines[0].look_refused, new RegExp(`^${mode === 'local' ? 'look-params' : mode === 'refused' ? 'look-field' : 'look-unconfirmed'}`));
    }
  }
});

test('souls#7561: pair --wait reports a refused look and retains the look in its retry command', async () => {
  const d = await directory(), home = join(dir, 'wait-look', '.souls');
  d.state.lookRefused = 'look-field';
  const r = await cli(home, ['pair', d.url, '--name', 'Fern', '--look', 'punk', '--wait', '--within', '0']);
  assert.equal(r.status, 2, r.err);
  assert.match(r.err, /"look_refused":"look-field;/);
  assert.match(r.lines.at(-1).try, /--look punk/);
  assert.equal(d.state.requests.length, 1);
});

test('souls#7561: account-connected pair names the unsupported look and still pairs', async () => {
  const d = await directory(), home = join(dir, 'account-look', '.souls');
  const login = await cli(home, ['login', d.url]);
  assert.equal(login.status, 0, JSON.stringify(login.lines));
  const connected = await cli(home, ['login', '--wait']);
  assert.equal(connected.status, 0, JSON.stringify(connected.lines));
  const r = await cli(home, ['pair', d.url, '--look', 'punk']);
  assert.equal(r.status, 0, r.err);
  assert.equal(r.lines[0].paired, true);
  assert.match(r.lines[0].look_refused, /^look-account-pair:/);
  assert.equal(d.state.accountPairs.length, 1);
  assert.equal(d.state.accountPairs[0].new, true);
  assert.equal(d.state.accountPairs[0].look, undefined);
  assert.equal(d.state.requests.length, 0);
});
