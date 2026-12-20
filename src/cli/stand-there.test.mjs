// soul#424: a refusal that says where to stand as a fact (the answer's field 9, soulsimulation/soulsimulation#8833):
// read from the refusal's own bytes, then `--wait` walks there and asks again once, or, carried by a seat, waits for
// its stop and asks again, never walking. The bytes are the world's own (replica fixtures/intents/stand.txt).
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { standOf, stopInS } from '../daemon/stand-at.mjs';
import { actEnd, standThere } from './act-wait.mjs';
import { requestOf } from './request.mjs';

// The world's fixture: a set-down refused out-of-reach with no field 9, then with field 9 (node, point, 3: 1).
const BARE = 'a2010402a601a20101028250111111111111111111111111111111110302090302046c6f75742d6f662d726561636805040858353132353030206d6d20746f20776865726520697420776f756c642062652070757420646f776e2c2072656163682031353030206d6d';
const HEAD = 'a2010402a701a20101028250111111111111111111111111111111110302090302046c6f75742d6f662d726561636805040858353132353030206d6d20746f20776865726520697420776f756c642062652070757420646f776e2c2072656163682031353030206d6d09';
const PLACE = '0182505a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a0702831a001312d0003a00d59f7f';
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
// Field 9 as the world sends it: with 3 (ask again), without it (standing there is the whole step), and with 3 and 4
// (a rider: its seat carries it there), the last two the same value with its keys as `Stand::to_value` writes them.
const AGAIN = bytes(`${HEAD}a3${PLACE}0301`), ONLY = bytes(`${HEAD}a2${PLACE}`), CARRIED = bytes(`${HEAD}a4${PLACE}03010401`);
const NODE = `${'5a'.repeat(16)}-7`, AT = [1_250_000, 0, -14_000_000];
const WORDS = '12500 mm to where it would be put down, reach 1500 mm';

test('soul#424: field 9 is read from the refusal\'s bytes, whatever the kit\'s library knows of it', async () => {
  const wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  for (const b of [bytes(BARE), AGAIN, ONLY, CARRIED]) assert.equal(wire.wireFrame(b), `answer 9 04 2 out-of-reach - - ${WORDS}`, 'a refusal the library reads, field 9 or none');
  assert.equal(standOf(bytes(BARE)), null, 'none: nothing new');
  assert.deepEqual(standOf(AGAIN), { on: NODE, at: AT, again: true, carried: false });
  assert.deepEqual(standOf(ONLY), { on: NODE, at: AT, again: false, carried: false });
  assert.deepEqual(standOf(CARRIED), { on: NODE, at: AT, again: true, carried: true });
});

// A daemon: each act or set-down gets the next sequence; each receipt is the next scripted end. A refusal's answer
// holds its place as the daemon keeps it (`standOf` of its bytes); a rider's receipt adds when its seat stops there.
const refused = (b, more = {}) => [{ answer: 'refused', reason: 'out-of-reach', detail: WORDS, stand: standOf(b) }, more];
const done = [{ answer: 'receipt' }, {}];
function world(...ends) {
  const sent = [], slept = [];
  const ask = async (r) => {
    if (r.op === 'act' || r.op === 'set-down') { sent.push(r.op === 'act' ? { walk: r.acts.join(' '), params: r.params } : `set-down ${r.this}`); return { ok: true, sequence: sent.length, sent: true }; }
    const [answer, extra] = ends[r.sequence - 1];
    return { ok: true, receipt: { sequence: r.sequence, answers: [answer], ...(r.quiet ? {} : extra) } };
  };
  return { sent, slept, ask, sleep: async (ms) => { slept.push(ms); } };
}
const { req } = requestOf(['set-down', 'ab-5', 'here', '--wait']);
const end = (ask, s, o) => actEnd(ask, s, { ...o, sleep: async () => {} });
const run = async (w) => standThere(w.ask, req, await end(w.ask, await w.ask(req)), { end, sleep: w.sleep });
const PUT = 'set-down ab-5', WALK = { walk: NODE, params: { 1: AT } };

test('soul#424 key 3: walks to the node and point as given, then asks the same act again, once', async () => {
  const near = world(refused(AGAIN), done, done), out = await run(near);
  assert.deepEqual(near.sent, [PUT, WALK, PUT], 'the walk to field 1 with field 2, no conversion, then the set-down');
  assert.deepEqual([out.ok, out.phase, out.walked, out.stand], [true, 'done', { to: NODE, at: AT, sequence: 2 }, undefined]);
  const still = world(refused(AGAIN), done, refused(AGAIN)), no = await run(still);
  assert.equal(still.sent.length, 3, 'refused again: no second walk');
  assert.deepEqual([no.ok, no.code, no.stand, no.try], [false, 'out-of-reach', undefined, undefined], 'nothing left to follow again');
  const stuck = world(refused(AGAIN), [{ answer: 'refused', reason: 'goal-unreachable' }, {}]), held = await run(stuck);
  assert.deepEqual(stuck.sent, [PUT, WALK], 'the walk did not get there: nothing asked again');
  assert.deepEqual([held.code, held.walked.arrived, held.walked.reason], ['out-of-reach', false, 'goal-unreachable']);
});

test('soul#424 no key 3: standing there is the whole step, so it walks there and asks nothing again', async () => {
  const w = world(refused(ONLY), done), out = await run(w);
  assert.deepEqual(w.sent, [PUT, WALK]);
  assert.deepEqual([out.ok, out.code, out.walked], [false, 'out-of-reach', { to: NODE, at: AT, sequence: 2, arrived: true }]);
});

test('soul#424 key 4: a rider never walks; it waits for its seat\'s stop, then asks again once', async () => {
  const w = world(refused(CARRIED, { stand: { ...standOf(CARRIED), stop_in_s: 20 } }), done), out = await run(w);
  assert.deepEqual(w.sent, [PUT, PUT], 'no walk: the seat carries it there');
  assert.deepEqual(w.slept, [21_000], 'the stop, and a second more');
  assert.deepEqual([out.ok, out.phase, out.waited, out.walked], [true, 'done', { for_s: 21, on: NODE }, undefined]);
  // No stop the copy can say, or one past what a command waits: no walk and nothing asked; the answer says to wait.
  for (const more of [{}, { stand: { ...standOf(CARRIED), stop_in_s: 600 } }]) {
    const later = world(refused(CARRIED, more)), told = await run(later);
    assert.deepEqual([later.sent, later.slept, told.code], [[PUT], [], 'out-of-reach']);
    assert.match(told.next, /stay seated, then ask again there; don't walk/);
  }
  // An older world: no field 9, nothing new
  const old = world([{ answer: 'refused', reason: 'out-of-reach', detail: WORDS }, {}]), same = await run(old);
  assert.deepEqual([old.sent, same.walked, same.waited], [[PUT], undefined, undefined]);
});

test('soul#424: a rider\'s seat stops by its place when its course stands still within a reach over it', () => {
  const NOW = 1_000_000_000;
  // the seat's course (`courseAt`: x, y, z µm, then velocity): moving until 30 s, then still 1 m beside the stand point,
  // 0.5 m above it; a course of a seat that stops high above (a wheel's top) is no stop to get off at
  const courseAt = (high) => (_f, t) => (Number(t) - NOW >= 30e6 ? [AT[0] + 1e6, high ? 30e6 : 5e5, AT[2], 0, 0, 0] : [0, 0, 0, 1, 0, 0]);
  const courses = new Map([[3, [1]]]);
  assert.equal(stopInS({ courses, slot: 3, at: AT, courseAt: courseAt(false), now: NOW }), 30);
  assert.equal(stopInS({ courses, slot: 3, at: AT, courseAt: courseAt(true), now: NOW }), null, 'never at a stop by it');
  assert.equal(stopInS({ courses, slot: 4, at: AT, courseAt: courseAt(false), now: NOW }), null, 'no course for its seat');
});
