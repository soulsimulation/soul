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
import { actEnd, FOLLOW_LONGEST_MS, standThere } from './act-wait.mjs';
import { requestOf } from './request.mjs';

// The world's fixture (replica fixtures/intents/stand.txt, copied verbatim to test/fixtures/world-stand.txt, soul#432):
// a set-down refused out-of-reach with no field 9, then with field 9 (node, point, 3: 1), then a rider's refusal
// (`setdown.frame`) from a real ride, with 4 alone and with 3 and 4.
const FIXTURE = readFileSync(new URL('../../test/fixtures/world-stand.txt', import.meta.url), 'utf8').trim().split('\n');
const BARE = 'a2010402a601a20101028250111111111111111111111111111111110302090302046c6f75742d6f662d726561636805040858353132353030206d6d20746f20776865726520697420776f756c642062652070757420646f776e2c2072656163682031353030206d6d';
const HEAD = 'a2010402a701a20101028250111111111111111111111111111111110302090302046c6f75742d6f662d726561636805040858353132353030206d6d20746f20776865726520697420776f756c642062652070757420646f776e2c2072656163682031353030206d6d09';
const PLACE = '0182505a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a0702831a001312d0003a00d59f7f';
const bytes = (hex) => Uint8Array.from(Buffer.from(hex, 'hex'));
// Field 9 as the world sends it: with 3 (ask again), without it (standing there is the whole step), and with 3 and 4
// (a rider: its seat carries it there), the last two the same value with its keys as `Stand::to_value` writes them.
const AGAIN = bytes(`${HEAD}a3${PLACE}0301`), ONLY = bytes(`${HEAD}a2${PLACE}`), CARRIED = bytes(`${HEAD}a4${PLACE}03010401`);
const NODE = `${'5a'.repeat(16)}-7`, AT = [1_250_000, 0, -14_000_000];
test('soul#432: the bytes written here are the world\'s own fixture lines', () => {
  assert.equal(FIXTURE.length, 4);
  assert.deepEqual([FIXTURE[0], FIXTURE[1]], [BARE, `${HEAD}a3${PLACE}0301`]);
});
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
// A rider's wait reads the newest receipt quietly: `poll(k)` says what the k-th read finds (by default its own act,
// still aboard, no message). Its clock moves only by its waits.
const refused = (b, more = {}) => [{ answer: 'refused', reason: 'out-of-reach', detail: WORDS, stand: standOf(b) }, more];
const done = [{ answer: 'receipt' }, {}];
function world(ends, { poll = () => ({}) } = {}) {
  const sent = [], slept = [], walks = [];
  let clock = 0, polls = 0;
  const ask = async (r) => {
    if (r.op === 'act' || r.op === 'set-down') { sent.push(r.op === 'act' ? { walk: r.acts.join(' '), params: r.params } : `set-down ${r.this}`); return { ok: true, sequence: sent.length, sent: true }; }
    if (r.sequence === undefined) {
      const p = poll(++polls);
      return { ok: true, receipt: { sequence: p.sequence ?? 1, stand: { ...ends[0][0].stand, aboard: p.aboard ?? true } }, mail: p.mail ?? [], listener: false };
    }
    const [answer, extra] = ends[r.sequence - 1];
    return { ok: true, receipt: { sequence: r.sequence, answers: [answer], ...(r.quiet ? {} : extra) } };
  };
  return { sent, slept, walks, ask, now: () => clock, sleep: async (ms) => { slept.push(ms); clock += ms; } };
}
const { req } = requestOf(['set-down', 'ab-5', 'here', '--wait']);
const run = async (w, o = {}) => {
  const end = (ask, s, e) => { if (s?.ok && s.sequence > 1) w.walks.push(e?.ms); return actEnd(ask, s, { ...e, sleep: async () => {} }); };
  return standThere(w.ask, req, await actEnd(w.ask, await w.ask(req), { sleep: async () => {} }), { end, sleep: w.sleep, now: w.now, ...o });
};
const PUT = 'set-down ab-5', WALK = { walk: NODE, params: { 1: AT } };
const offer = { try: { act: 'walk:ab-7', then: 'set-down ab-5 here' } };

test('soul#424 key 3: walks to the node and point as given, then asks the same act again, once', async () => {
  const near = world([refused(AGAIN, offer), done, done]), out = await run(near);
  assert.deepEqual(near.sent, [PUT, WALK, PUT], 'the walk to field 1 with field 2, no conversion, then the set-down');
  assert.deepEqual([out.ok, out.phase, out.walked, out.stand], [true, 'done', { to: NODE, at: AT, sequence: 2 }, undefined]);
  assert.equal(near.walks[0], FOLLOW_LONGEST_MS, 'the walk is waited for inside a command\'s two minutes');
  const still = world([refused(AGAIN), done, refused(AGAIN, offer)]), no = await run(still);
  assert.equal(still.sent.length, 3, 'refused again: no second walk');
  assert.deepEqual([no.ok, no.code, no.stand, no.try], [false, 'out-of-reach', undefined, undefined], 'nothing left to follow again');
  const stuck = world([refused(AGAIN, offer), [{ answer: 'refused', reason: 'goal-unreachable' }, {}]]), held = await run(stuck);
  assert.deepEqual(stuck.sent, [PUT, WALK], 'the walk did not get there: nothing asked again');
  assert.deepEqual([held.code, held.walked.arrived, held.walked.reason, held.try], ['out-of-reach', false, 'goal-unreachable', undefined]);
});

test('soul#424 no key 3: standing there is the whole step, so it walks there, asks nothing again, and says so', async () => {
  const w = world([refused(ONLY, offer), done]), out = await run(w);
  assert.deepEqual(w.sent, [PUT, WALK]);
  assert.deepEqual([out.ok, out.code, out.walked, out.try, out.stand], [false, 'out-of-reach', { to: NODE, at: AT, sequence: 2, arrived: true }, undefined, undefined]);
  assert.match(out.next, /^this Soul now stands where the world named; the act was not asked again/);
});

// A rider refused while its seat runs: the world's fixture lines, its reason (`setdown.frame`), field 9 with 4 alone
// and with 3 and 4.
const RIDER_ONLY = bytes(FIXTURE[2]), RIDER = bytes(FIXTURE[3]);
const RIDE = `${'7d'.repeat(16)}-22`, SEAT_AT = [-2_000_000, 0, 2_400_000];
const UNDER_WAY = '7d:22 is under way with you on it; next: get off at its next stop, by (-41000, 36400) mm, then ask again';
const rider = (more = {}) => [{ answer: 'refused', reason: 'setdown.frame', detail: UNDER_WAY, stand: standOf(RIDER) }, more];
const stopIn = (n) => ({ stand: { ...standOf(RIDER), aboard: true, stop_in_s: n }, ...offer });

test('soul#424 key 4: a rider never walks; it waits for its seat\'s stop, then asks again once', async () => {
  const wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  for (const b of [RIDER_ONLY, RIDER]) assert.equal(wire.wireFrame(b), `answer 9 04 2 setdown.frame - - ${UNDER_WAY}`, 'the world\'s reason and words, in a frame the library reads');
  assert.deepEqual(standOf(RIDER), { on: RIDE, at: SEAT_AT, again: true, carried: true });
  assert.deepEqual(standOf(RIDER_ONLY), { on: RIDE, at: SEAT_AT, again: false, carried: true });
  const w = world([rider(stopIn(2)), done]), out = await run(w);
  assert.deepEqual(w.sent, [PUT, PUT], 'no walk: the seat carries it there');
  assert.equal(w.now(), 3000, 'the stop, and a second more');
  assert.deepEqual([out.ok, out.phase, out.waited, out.walked], [true, 'done', { for_s: 3, on: RIDE }, undefined]);
  // No stop the copy can say, or one past what a command waits: no walk and nothing asked; the answer says to wait.
  for (const more of [{ ...offer }, stopIn(600)]) {
    const later = world([rider(more)]), told = await run(later);
    assert.deepEqual([later.sent, later.slept, told.code, told.try], [[PUT], [], 'setdown.frame', undefined]);
    assert.match(told.next, /stay seated, then ask again there; don't walk/);
  }
  // An older world: no field 9, nothing new
  const old = world([[{ answer: 'refused', reason: 'setdown.frame', detail: UNDER_WAY }, {}]]), same = await run(old);
  assert.deepEqual([old.sent, same.walked, same.waited], [[PUT], undefined, undefined]);
});

test('soul#424 key 4: the human stays in charge of the wait; a cancelled call, a message, a newer act or leaving the seat ends it, nothing asked again', async () => {
  const ended = async (o, poll) => {
    const w = world([rider(stopIn(30))], { poll }), out = await run(w, o);
    assert.deepEqual(w.sent, [PUT], 'never asked again');
    assert.ok(w.now() < 31_000, 'ended before the stop');
    assert.equal(out.try, undefined);
    return out;
  };
  const cancel = new AbortController();
  const cancelled = await ended({ signal: cancel.signal }, (k) => { if (k === 3) cancel.abort(); return {}; });
  assert.equal(cancelled.waited.ended, 'cancelled');
  const told = await ended({}, (k) => (k === 4 ? { mail: [{ id: 'm9', text: 'stop, come here', at: 'x', since_act: true }] } : {}));
  assert.deepEqual([told.waited.ended, told.message.id], ['message', 'm9']);
  assert.match(told.next, /--for m9/);
  const newer = await ended({}, (k) => (k === 5 ? { sequence: 7 } : {}));
  assert.deepEqual([newer.waited.ended, newer.next], ['replaced', 'a newer act (7) was sent while waiting for the stop: nothing was asked again']);
  const off = await ended({}, (k) => (k === 2 ? { aboard: false } : {}));
  assert.equal(off.waited.ended, 'left');
  // An open message at the first look is no reason to end it
  const w = world([rider(stopIn(2)), done], { poll: () => ({ mail: [{ id: 'm1', text: 'earlier', at: 'x' }] }) });
  assert.equal((await run(w)).ok, true);
  assert.deepEqual(w.sent, [PUT, PUT]);
});

test('soul#424: a place whose node is no id the engine reads is no place', () => {
  assert.equal(standOf(bytes(`${HEAD}a301824f${'5a'.repeat(15)}0702831a001312d0003a00d59f7f0301`)), null, 'a 15-byte scope');
  assert.equal(standOf(bytes(`${HEAD}a3${PLACE.replace('5a5a07', '5a5a1b0020000000000001')}0301`)), null, 'a counter past 2^53');
  assert.deepEqual(standOf(bytes(`${HEAD}a3${PLACE.replace('5a5a07', '5a5a1b001fffffffffffff')}0301`))?.on, `${'5a'.repeat(16)}-${Number.MAX_SAFE_INTEGER}`);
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
