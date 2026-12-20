// soul#424 through the tool server's door (./door.mjs), where many owners' agents act: an act waited for and refused
// with a place to stand as a fact (field 9, the world's own bytes) walks there and asks again once, or, carried by its
// seat, waits for the stop and asks again once, never walking: the command line's path (`reachAgain`), against a
// stand-in daemon on the Soul's socket that numbers each act and answers each receipt from a script.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { standOf } from '../daemon/stand-at.mjs';
import { runFast } from './door.mjs';

// The world's refusal (replica fixtures/intents/stand.txt), its field 9 with 3, and with 3 and 4 (a rider's).
const HEAD = 'a2010402a701a20101028250111111111111111111111111111111110302090302046c6f75742d6f662d726561636805040858353132353030206d6d20746f20776865726520697420776f756c642062652070757420646f776e2c2072656163682031353030206d6d09';
const PLACE = '0182505a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a0702831a001312d0003a00d59f7f';
const fact = (hex) => standOf(Uint8Array.from(Buffer.from(`${HEAD}${hex}`, 'hex')));
const AGAIN = fact(`a3${PLACE}0301`), CARRIED = fact(`a4${PLACE}03010401`);
const NODE = `${'5a'.repeat(16)}-7`, AT = [1_250_000, 0, -14_000_000];

const SOUL = 's_door424';
const root = fileURLToPath(new URL('../../.local/424/', import.meta.url)); mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, 'door-')), home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home };
let server, acts = [], ends = [];

before(async () => {
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'https://world.invalid/', gateway: 'wss://world.invalid/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'ab'.repeat(16)}-2.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  mkdirSync(join(home, 'souls', SOUL, 'memory'), { recursive: true });
  server = createServer((c) => {
    let buf = '';
    c.on('data', (d) => {
      buf += d; const k = buf.indexOf('\n'); if (k < 0) return;
      const req = JSON.parse(buf.slice(0, k));
      let out = { ok: true };
      if (req.op === 'act') { acts.push(req.acts.length === 1 && req.params ? { walk: req.acts[0], params: req.params } : req.acts.join(' ')); out = { ok: true, sequence: acts.length, sent: true }; }
      // a rider's wait reads the newest receipt: its own act, still aboard, no message
      if (req.op === 'receipt' && req.sequence === undefined) out = { ok: true, receipt: { sequence: acts.length, stand: { aboard: true } }, mail: [], listener: false };
      else if (req.op === 'receipt') { const [answer, extra = {}] = ends[req.sequence - 1]; out = { ok: true, receipt: { sequence: req.sequence, answers: [answer], ...(req.quiet ? { } : extra) }, ...(req.quiet ? { mail: [], listener: false } : {}) }; }
      c.end(JSON.stringify(out) + '\n');
    });
  });
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => server.listen(p, ok)));
});
after(() => { server?.close(); rmSync(dir, { recursive: true, force: true }); });

const refused = (stand, more = {}) => [{ answer: 'refused', reason: 'out-of-reach', detail: 'out of reach', stand }, more];
// a rider's: the world's reason while its seat runs
const rider = (more = {}) => [{ answer: 'refused', reason: 'setdown.frame', detail: 'under way with you on it', stand: CARRIED }, more];
const done = [{ answer: 'receipt' }, {}];
async function door(script, signal = null) {
  acts = []; ends = script;
  const r = await runFast(['act', 'use:ab-5', '--wait'], { home, env, signal, slow: async () => { throw new Error('not the fast path'); } });
  assert.equal(r.fast, true);
  return r.answer;
}

test('soul#424 door, key 3: an act waited for walks to the place as given, then is asked again once', async () => {
  const out = await door([refused(AGAIN), done, done]);
  assert.deepEqual(acts, ['use:ab-5', { walk: NODE, params: { 1: AT } }, 'use:ab-5']);
  assert.deepEqual([out.ok, out.phase, out.walked], [true, 'done', { to: NODE, at: AT, sequence: 2 }]);
  const again = await door([refused(AGAIN), done, refused(AGAIN)]);
  assert.equal(acts.length, 3, 'refused again: no second walk');
  assert.deepEqual([again.ok, again.stand, again.try], [false, undefined, undefined]);
});

test('soul#424 door, key 4: a rider never walks; it waits for its seat\'s stop, then asks again once', async () => {
  const out = await door([rider({ stand: { ...CARRIED, aboard: true, stop_in_s: 0 } }), done]);
  assert.deepEqual(acts, ['use:ab-5', 'use:ab-5'], 'no walk');
  assert.deepEqual([out.ok, out.waited], [true, { for_s: 1, on: NODE }]);
  // the tool call cancelled while it waits: nothing is sent again
  const cancel = new AbortController();
  setTimeout(() => cancel.abort(), 300);
  const gone = await door([rider({ stand: { ...CARRIED, aboard: true, stop_in_s: 30 } })], cancel.signal);
  assert.deepEqual([acts, gone.waited?.ended], [['use:ab-5'], 'cancelled']);
});
