// soulsimulation/soulsimulation#8101: a first day asks the person nothing they did not ask about. Until the owner has
// spoken (an act or a say sent with `--for <message id>`, or any act or say two minutes after pairing), `pending`
// carries no offer; after it each offer is made once per home.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from './home.mjs';
import { SPOKE_AFTER_MS, firstDayOf, offerOnce, sawOwnerAct, sawPaired } from './first-day.mjs';
import { pendingOffers } from '../cli/souls.mjs';
import { setListening } from '../daemon/stream-lines.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { hookAnswer } from '../wake/hooks.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const cli = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
const root = join(tmpdir(), 'souls-first-day');
mkdirSync(root, { recursive: true });
/** The fields an answer carries when it invites the agent to ask its owner something. */
const OFFERS = ['offer', 'skillOffer', 'startup', 'awake'];
const offersIn = (a) => OFFERS.filter((k) => a && typeof a === 'object' && k in a);

test('the record: pairing kept once; spoken only with --for or two minutes after pairing; each offer once', () => {
  const home = mkdtempSync(join(root, 'unit-'));
  try {
    const t0 = 1_000_000;
    assert.equal(sawOwnerAct(home, { now: t0 }), false, 'before pairing finished nothing is the owner speaking');
    sawPaired(home, { now: t0 });
    sawPaired(home, { now: t0 + 5000 });
    assert.equal(firstDayOf(home).paired, t0, 'the first time only');
    assert.deepEqual(offerOnce(home, 'listening', { offer: 'x' }, { now: t0 }), {}, 'no offer before the owner has spoken');
    assert.equal(sawOwnerAct(home, { now: t0 + SPOKE_AFTER_MS - 1 }), false, 'an act inside two minutes, not for a message: the agent\'s own');
    assert.equal(sawOwnerAct(home, { forId: 'm1', now: t0 + 1000 }), true, 'a say for the owner\'s message: spoken');
    assert.equal(firstDayOf(home).spoke, t0 + 1000);
    assert.deepEqual(offerOnce(home, 'listening', { offer: 'x' }), { offer: 'x' }, 'after it, offered');
    assert.deepEqual(offerOnce(home, 'listening', { offer: 'x' }), {}, 'and once only');
    assert.deepEqual(offerOnce(home, 'skill', {}), {}, 'nothing to offer is not marked made');
    assert.deepEqual(offerOnce(home, 'skill', { skillOffer: 'y' }), { skillOffer: 'y' });
    const late = mkdtempSync(join(root, 'unit-'));
    sawPaired(late, { now: t0 });
    assert.equal(sawOwnerAct(late, { now: t0 + SPOKE_AFTER_MS }), true, 'any act two minutes after pairing: spoken');
    rmSync(late, { recursive: true, force: true });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('pending\'s offers come one at a time after the owner has spoken, startup among them, each once; the start hook\'s too', async () => {
  const person = mkdtempSync(join(root, 'person-')), home = join(person, '.souls'), soul = 's_firstday';
  mkdirSync(home, { recursive: true });
  try {
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: 'soul-test-1.x' } } } }), { mode: 0o600 });
    const pend = () => pendingOffers(home, soul);
    sawPaired(home);
    assert.deepEqual(pend(), {}, 'not yet spoken: no offer');
    sawOwnerAct(home, { forId: 'm1' });
    assert.ok(pend().offer, 'listening first');
    // The skill stub is offered only in ~/.souls of the person's own home folder (`homedir()`): not this test's.
    setListening(soulDirOf(home, soul), 'yes');
    assert.ok(pend().startup, 'listening on: the startup question, once');
    assert.deepEqual(pend(), {}, 'every offer made: none again');
    const ask = async (_, req) => (req.list ? { ok: true, open: [{ id: 'm1' }] } : { ok: true, connected: true, due: true });
    const quiet = join(person, 'quiet');
    const hook = (h) => hookAnswer('start', { souls: [{ id: soul, name: 'Ivy', listening: null }], ask, offered: (extra) => offerOnce(h, 'listening', extra) });
    assert.doesNotMatch((await hook(quiet)).context, /"offer"/, 'the start hook, before the owner has spoken: no offer');
    sawPaired(quiet); sawOwnerAct(quiet, { forId: 'm2' });
    assert.match((await hook(quiet)).context, /"offer":"May I keep a live listener/, 'after it, once');
    assert.doesNotMatch((await hook(quiet)).context, /"offer"/, 'and not again');
  } finally { rmSync(person, { recursive: true, force: true }); }
});

/** A home in a person's folder (so the skill stub is offered there), its Soul's process a fake that answers each op. */
async function firstDay(t) {
  const person = mkdtempSync(join(root, 'day-')), home = join(person, '.souls'), soul = 's_firstday';
  mkdirSync(home, { recursive: true });
  const seen = [], rt = runtimeOf(home, soul);
  const server = createServer((socket) => {
    let buffer = '';
    socket.on('data', (bytes) => {
      buffer += bytes;
      if (!buffer.includes('\n')) return;
      const req = JSON.parse(buffer.split('\n')[0]);
      seen.push(req);
      const answer = req.op === 'status' ? { ok: true, soul, connected: true }
        : req.op === 'look' ? { ok: true, here: { name: 'the square' } }
          : req.op === 'act' ? { ok: true, sent: true, sequence: seen.length }
            : req.op === 'say' ? { ok: true, said: req.words }
              : req.op === 'pending' ? { ok: true, open: [], due: false } : { ok: true };
      socket.end(JSON.stringify(answer) + '\n');
    });
  });
  await new Promise((resolve) => atSocket(rt.socket, (path) => server.listen(path, resolve)));
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await removeDir(person); });
  const run = (...args) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args, '--soul', soul], {
      // The person's folder is `os.homedir()` on every system: Windows reads USERPROFILE, not HOME (as elsewhere.test.mjs)
      cwd: home, env: { PATH: process.env.PATH, HOME: person, USERPROFILE: person, BRAIN_MODE: 'fake', SOULS_HOME: home, TMPDIR: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (b) => { out += b; }); child.stderr.on('data', (b) => { err += b; });
    child.on('error', reject);
    child.on('exit', () => { try { resolve(JSON.parse(out.trim().split('\n').at(-1))); } catch { reject(new Error(`no JSON from ${args.join(' ')}: ${err}`)); } });
  });
  return { home, run };
}

test('a scripted first day (approved, look, sit, say hello) carries no offer; the owner\'s first message answered, each offer comes once', async (t) => {
  const { home, run } = await firstDay(t);
  // Pairing finished and approved: the agent's own first steps, as a first day's errands.
  const day = [];
  for (const args of [['look'], ['pending'], ['act', 'sit:ab-1'], ['pending'], ['say', 'hello'], ['pending']]) {
    const a = await run(...args);
    assert.notEqual(a.ok, false, `${args.join(' ')}: ${JSON.stringify(a)}`);
    day.push({ command: args.join(' '), offers: offersIn(a) });
  }
  assert.deepEqual(day.filter((d) => d.offers.length), [], `no answer of the first day carries an offer: ${JSON.stringify(day)}`);
  assert.equal(firstDayOf(home).spoke, null, 'the agent\'s own acts inside two minutes are not the owner speaking');
  // The owner writes; the agent answers their message with a say for it: the owner has spoken.
  assert.equal((await run('say', 'on my way', '--for', 'm1')).ok, true);
  assert.ok(firstDayOf(home).spoke, 'spoken');
  const after = [];
  for (let k = 0; k < 4; k++) after.push(offersIn(await run('pending')));
  assert.deepEqual(after, [['offer'], ['skillOffer'], [], []], 'then each offer, one per pending, once');
});

test('any act two minutes after pairing is the owner speaking', async (t) => {
  const { home, run } = await firstDay(t);
  await run('look');
  const kept = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  kept.firstDay.paired -= SPOKE_AFTER_MS;
  writeFileSync(join(home, 'config.json'), JSON.stringify(kept));
  assert.deepEqual(offersIn(await run('pending')), [], 'not yet');
  await run('act', 'sit:ab-1');
  assert.deepEqual(offersIn(await run('pending')), ['offer']);
});
