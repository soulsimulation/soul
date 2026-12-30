// A stop names the act it ends by the number the world has it under, also when that act was held for a sign-in and went
// under a later number than its agent was told.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bind, sendIntent } from './intents.mjs';
import { noneToStop, unsentActs, worldNumbers } from './numbers.mjs';

/** A client that sent 3 intents and lost its connection: what it holds, and what it hands to the wire. */
function client() {
  const queued = [], sent = [], state = { sequence: 3, alias: {} }, daemon = { signedIn: false }, numbers = worldNumbers();
  bind({ queued, state, daemon, nextNumber: () => state.sequence + 1, worldNumber: numbers.of, heldKinds: () => ({}), movesOf: new Map(), joinsOf: new Set(), seat: { grant: { counter: 1 } }, save() {},
    awayControl: { authorize() {}, sent() {} }, receiptSent() {}, send: (b) => sent.push(b), requestAuthority: { getStore: () => null },
    wire: { wireIntent: (...a) => ({ verb: a[2], number: Number(a[3]), ...(a[11] === undefined ? {} : { stops: Number(a[11]) }) }) } });
  const signIn = (newest) => { if (newest > 3) state.sequence = numbers.after(newest, queued, state.alias); daemon.signedIn = true; sent.push(...queued.splice(0).map((q) => q.bytes)); };
  return { sent, signIn, state, follow: () => sendIntent(['souls:follow'], {}).sequence, stop: (replaces) => sendIntent(['souls:cancel'], { replaces }) };
}

test('a stop of an act that went under a later number names that number', () => {
  const c = client(), told = c.follow();
  c.signIn(8);
  c.stop(told);
  assert.equal(told, 4);
  assert.deepEqual(c.sent, [{ verb: 'souls:follow', number: 9 }, { verb: 'souls:cancel', number: 10, stops: 9 }]);
  assert.deepEqual(c.state.alias, { 9: 4 });
});

test('a stop held behind its act names the act\'s new number too', () => {
  const c = client();
  c.stop(c.follow());
  c.signIn(8);
  assert.deepEqual(c.sent, [{ verb: 'souls:follow', number: 9 }, { verb: 'souls:cancel', number: 10, stops: 9 }]);
});

test('without another client the numbers stay as told', () => {
  const c = client(), told = c.follow();
  c.signIn(3);
  c.stop(told);
  assert.deepEqual(c.sent, [{ verb: 'souls:follow', number: 4 }, { verb: 'souls:cancel', number: 5, stops: 4 }]);
});

test('numbered twice, a connection dropped between: the last number counts, and the first is let go', () => {
  const numbers = worldNumbers(), alias = {}, queued = [{ sequence: 4, build: (n) => n }];
  assert.equal(numbers.after(8, queued, alias), 9);
  assert.equal(numbers.after(12, queued, alias), 13);
  assert.equal(numbers.of(4), 13);
  assert.deepEqual(alias, { 13: 4 });
});

const MIN = 60_000;
/** A client that started 5 minutes ago; the one before it had sent 9 acts and last wrote its state 6 minutes ago. */
const started = { before: 9, startedAt: 100 * MIN, lastAt: 99 * MIN, now: 105 * MIN };

test('started again: `stop` says that it cannot end an act from before, and what does', () => {
  assert.match(noneToStop({ ...started, which: 4 }), /^4 was sent before this client started \(5 minutes ago\), so `stop` cannot end it\. A follow that still goes on ends with a walk of your own: act walk:/);
  assert.match(noneToStop(started), /^no act of yours is going that was sent since this client started \(5 minutes ago\)\. A follow from before that still goes on ends with a walk of your own: act walk:/);
});

test('with nothing from before that can still go on, `stop` says only that nothing goes', () => {
  const plain = 'no act of yours is going';
  assert.equal(noneToStop({ ...started, before: 0 }), plain, 'the Soul\'s first client');
  assert.equal(noneToStop({ ...started, lastAt: 30 * MIN }), plain, 'an order lasts an hour at most');
  assert.equal(noneToStop({ ...started, which: 12 }), `${plain} as 12`, 'sent by this client, and over');
});

/** A client's start on what the one before it wrote: what it knows, and its state written down again (`daemon.mjs` raises `sent`). */
const starts = (file) => {
  const state = { sequence: 0, foreign: [], alias: {}, ...JSON.parse(JSON.stringify(file)) }, acts = unsentActs(state);
  if (state.sent !== undefined && state.sequence > state.sent) { state.foreign.push([state.sent + 1, state.sequence]); state.sent = state.sequence; }
  return { state, acts };
};
/** What a client that knows this from its first start wrote, with `more` of its own. */
const wrote = (more) => ({ ...starts({}).state, ...more });

test('an act that was only held stays unsent through any number of restarts, and those sent later are sent', () => {
  let { state, acts } = starts(wrote({ sent: 6, sequence: 8 }));
  for (let n = 0; n < 4; n++) {
    assert.deepEqual([5, 6, 7, 8].map(acts.sent), [true, true, false, false], `start ${n + 1}`);
    assert.equal(acts.before, n ? 8 : 6);
    ({ state, acts } = starts(state));
  }
  ({ state, acts } = starts({ ...state, sequence: 11, sent: 10 }));
  assert.deepEqual([8, 9, 10, 11].map(acts.sent), [false, true, true, false]);
  assert.deepEqual(state.unsent.spans, [[7, 8], [11, 11]]);
});

test('a Soul whose first acts were only held has sent nothing', () => {
  let { state, acts } = starts(wrote({ sequence: 2 }));
  ({ acts } = starts(state));
  assert.equal(acts.before, 0);
  assert.equal(acts.sent(1), false);
  assert.equal(noneToStop({ ...started, before: acts.before }), 'no act of yours is going');
});

test('an act refused here is kept as unsent, also after a restart', () => {
  const { state, acts } = starts(wrote({ sent: 3, sequence: 3 }));
  acts.add(4);
  assert.deepEqual([3, 4, 5].map(starts({ ...state, sent: 5, sequence: 5 }).acts.sent), [true, false, true]);
});

test('held under a later number: the one told counts, and another client\'s numbers are not called unsent', () => {
  // told 4 and 5, numbered 9 and 10 after another client's 4 to 8; 9 went, 10 did not
  const { acts } = starts(wrote({ sent: 9, sequence: 10, foreign: [[4, 8]], alias: { 9: 4, 10: 5 } }));
  assert.deepEqual([4, 5, 6].map(acts.sent), [true, false, true]);
  // numbered past another client's 4 to 8 with nothing held, then one held
  assert.deepEqual([6, 8, 9].map(starts(wrote({ sent: 3, sequence: 9, foreign: [[4, 8]] })).acts.sent), [true, true, false]);
});

test('a file of an older client: only its last start is known, and `stop` says so', () => {
  let { state, acts } = starts({ sent: 6, sequence: 8 });
  assert.deepEqual([4, 6, 7, 8].map(acts.sent), [null, null, false, false]);
  ({ state, acts } = starts({ ...state, sent: 9, sequence: 9 }));
  assert.deepEqual([6, 8, 9].map(acts.sent), [null, false, true], 'known from then on');
  ({ state, acts } = starts({ sequence: 5 }));
  assert.equal(acts.sent(5), null, 'one that never wrote what it sent');
  ({ acts } = starts(state));
  assert.deepEqual([acts.sent(5), acts.before], [null, 5], 'and it is no better known at the next start');
});

test('spans are kept in a bounded number: of what falls out nothing is known', () => {
  const { acts, state } = starts(wrote({ sent: 1000, sequence: 1000 }));
  for (let n = 2; n <= 140; n += 2) acts.add(n);
  assert.equal(state.unsent.spans.length, 64);
  assert.deepEqual([2, 13, 14, 15].map(acts.sent), [null, true, false, true]);
});

test('`stop` of an act that never reached the world says that, and of one it cannot know, that', () => {
  assert.equal(noneToStop({ ...started, which: 4, sent: false }), 'no act of yours is going as 4: it never reached the world');
  assert.match(noneToStop({ ...started, which: 4, sent: null }), /^4 is from before this client started \(5 minutes ago\), and it is not known whether it ever reached the world, so `stop` cannot end it\. A follow that still goes on ends with a walk of your own: act walk:/);
});
