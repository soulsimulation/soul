// soulsimulation/soulsimulation#7183: `follow`'s intent, its words, and the stream lines a follow makes. No world, no daemon.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { FOLLOW, LASTS_US, ORDER, ORDER_ENDED, followArgs, followIntent, followNext, followNotes, followSaid, followsOver, OUT_OF_SIGHT } from './follow.mjs';
import { requestOf } from '../cli/souls.mjs';
import { NextQueue } from '../daemon/next-queue.mjs';
import { lineOf, needsTurn } from '../daemon/stream-lines.mjs';
import { unchargedWhy } from '../wake/turns.mjs';

test('follow sends the world\'s souls:follow on the body named: the gap and the bound past it, in µm, for under an hour', () => {
  assert.deepEqual(followIntent({ to: 'b_ada', nowUs: 5e9 }),
    { verb: FOLLOW, target: 'b_ada', params: { 1: 1_200_000, 2: 2_500_000 }, expiry: 5e9 + LASTS_US });
  assert.deepEqual(followIntent({ to: 'b_ada', gap: '2', nowUs: 0 }).params, { 1: 2_000_000, 2: 3_300_000 });
  assert.ok(LASTS_US < 3_600_000_000, 'within the world\'s longest order');
  assert.equal(followIntent({ to: 'b_ada', gap: '0.2', nowUs: 0 }).code, 'follow-gap', 'under the walking clearance');
  assert.equal(followIntent({ to: 'b_ada', gap: 'near', nowUs: 0 }).code, 'follow-gap');
  assert.equal(followIntent({ to: 'b_ada', nowUs: NaN }).code, 'follow-no-clock');
});

test('follow <name> [--gap <m>] parses; anything else is refused with its form', () => {
  assert.deepEqual(followArgs(['Ada']), { to: 'Ada' });
  assert.deepEqual(followArgs(['Ada', '--gap', '1.5']), { to: 'Ada', gap: '1.5' });
  assert.equal(followArgs([]).refused, 'follow-usage');
  assert.equal(followArgs(['Ada', 'Bo']).refused, 'follow-usage');
  assert.deepEqual(requestOf(['follow', 'Ada', '--gap', '1.5']).req, { op: 'follow', to: 'Ada', gap: '1.5' });
  assert.equal(requestOf(['follow', 'Ada', '--fast']).refused, 'unknown-flag');
});

test('the followed Soul is told who follows it and when they stop; the follower is told why its follow ended', () => {
  const follows = new Map();
  const start = [{ name: ORDER, fields: { 1: 'i_9', 2: FOLLOW, 3: 'b_me' } }];
  assert.deepEqual(followNotes('b_bo', start, ['s_me', 'b_me'], follows), [{ what: 'follows', who: 'b_bo' }]);
  const end = [{ name: ORDER_ENDED, fields: { 1: 'i_9', 2: 'souls:order-cancelled' } }];
  assert.deepEqual(followNotes('b_bo', end, ['s_me', 'b_me'], new Map(follows)), [{ what: 'stopped', who: 'b_bo', why: 'souls:order-cancelled' }]);
  // The follower's own: its end and why.
  assert.deepEqual(followNotes('b_bo', [{ name: ORDER_ENDED, fields: { 1: 'i_9', 2: 'souls:no-way' } }], ['b_bo'], follows),
    [{ what: 'ended', whom: 'b_me', why: 'souls:no-way' }]);
  // Another order (a held stance) and a follow of someone else say nothing here.
  assert.deepEqual(followNotes('b_bo', [{ name: ORDER, fields: { 1: 'i_1', 2: 'souls:hold', 3: 'b_bo' } }], ['b_me'], new Map()), []);
  assert.deepEqual(followNotes('b_bo', [{ name: ORDER, fields: { 1: 'i_2', 2: FOLLOW, 3: 'b_cy' } }], ['b_me'], new Map()), []);
  assert.deepEqual(lineOf({ kind: 'followed', what: 'follows', who: 'b_bo' }), { kind: 'followed', what: 'follows', who: 'b_bo', untrusted: true });
});

test('soulsimulation#10059: a follow says in words who and why it ended, its ids and the world\'s code beside them', () => {
  const nameOf = (id) => ({ b_bo: 'Bo' })[id] ?? null, line = (n) => lineOf({ kind: 'followed', ...followSaid(n, nameOf) });
  assert.deepEqual(line({ what: 'ended', whom: 'b_bo', why: 'souls:order-replaced' }),
    { kind: 'followed', what: 'ended', whom: 'b_bo', name: 'Bo', why: 'souls:order-replaced', note: 'you follow Bo no more: another act took its place', untrusted: true });
  assert.equal(line({ what: 'ended', whom: 'b_bo', why: 'souls:order-cancelled' }).note, 'you follow Bo no more: it was stopped');
  assert.equal(line({ what: 'stopped', who: 'b_bo', why: 'souls:no-way' }).note, 'Bo follows you no more: there is no way to walk there');
  const shut = line({ what: 'ended', whom: 'b_bo', why: 'goal-unreachable' });
  assert.deepEqual([shut.note, shut.why], ['you follow Bo no more: people stood in the way, with no getting past them', 'goal-unreachable']); // #12134
  assert.equal(line({ what: 'follows', who: 'b_bo' }).note, 'Bo follows you');
  const unknown = line({ what: 'ended', whom: 'b_cy', why: 'souls:new-reason' });
  assert.deepEqual([unknown.note, unknown.name], ['you follow somebody no more: the world ended it (souls:new-reason)', undefined]);
  assert.equal(line({ what: 'ended', whom: 'b_bo', why: null }).note, 'you follow Bo no more: the world does not say why');
});

test('soulsimulation#12136: an end the world made by itself comes with the next step and wakes the listener; one the Soul made is news', () => {
  const q = new NextQueue(), line = (why, goneOn = () => false, what = 'ended') => {
    const n = { what, whom: 'b-bo', why }, next = followNext(n);
    return lineOf({ kind: 'followed', ...followSaid(n, () => 'Bo'), ...(next ? { order: 7, try: next } : {}) }, { goneOn });
  };
  for (const why of ['souls:no-way', 'souls:order-expired', 'souls:order-target-gone', 'souls:new-reason', null]) {
    const l = line(why);
    assert.deepEqual([needsTurn(l), l.order, q.add(l), unchargedWhy([l])], [true, 7, true, 'the world ended its follow'], why);
    assert.deepEqual(q.hand().map((x) => x.kind), ['followed'], why);
  }
  for (const why of ['souls:order-cancelled', 'souls:order-replaced', 'souls:order-displaced']) assert.deepEqual([needsTurn(line(why)), q.add(line(why))], [false, false], why);
  assert.equal(line('souls:no-way', (s) => s === 7).try, undefined, 'it has gone on by itself since');
  assert.equal(followNext({ what: 'stopped', who: 'b-bo', why: 'souls:no-way' }), null, 'another\'s follow of it');
});

const ME_ALONE = ['s-me', 'b-me'];
const began = (until) => [{ name: 'souls:order', fields: { 1: 'i-1', 2: 'souls:follow', 3: 'b-me', 5: until, 8: 'b-me' } }];
const over = (fields = {}) => [{ name: 'souls:order-ended', fields: { 1: 'i-1', 2: 'souls:order-cancelled', ...fields } }];

test('soulsimulation#11754: an end that names whom it was is told without its beginning; one that names nobody is not', () => {
  assert.deepEqual(followNotes('b-ada', over({ 8: 'b-me' }), ME_ALONE, new Map()), [{ what: 'stopped', who: 'b-ada', why: 'souls:order-cancelled' }]);
  assert.deepEqual(followNotes('b-me', over({ 8: 'b-ada' }), ME_ALONE, new Map()), [{ what: 'ended', whom: 'b-ada', why: 'souls:order-cancelled' }]);
  assert.deepEqual(followNotes('b-ada', over({ 8: 'b-bo' }), ME_ALONE, new Map()), []);
  assert.deepEqual(followNotes('b-ada', over(), ME_ALONE, new Map()), []);
});

test('soulsimulation#11754: one who follows and is gone from sight follows no more, once; in sight again, again', () => {
  const follows = new Map(), look = (seen, now = 0) => followsOver(follows, ME_ALONE, () => seen, now);
  followNotes('b-ada', began(60_000_000), ME_ALONE, follows);
  const gone = [{ what: 'stopped', who: 'b-ada', why: OUT_OF_SIGHT }], S = 1_000_000;
  assert.deepEqual([look(false, 0), look(false, 11 * S)], [[], []], 'not in the copy yet as it begins');
  assert.deepEqual(look(true, 12 * S), []);
  assert.deepEqual([look(false, 15 * S), look(true, 21 * S)], [[], []], 'out of sight for some seconds: nothing is said');
  assert.deepEqual([look(false, 30 * S), look(false, 32 * S), look(false, 33 * S)], [[], gone, []]);
  assert.deepEqual([look(true, 34 * S), look(true, 35 * S)], [[{ what: 'follows', who: 'b-ada' }], []]);
  assert.deepEqual(look(false, 46 * S), gone);
  assert.deepEqual(followNotes('b-ada', over({ 8: 'b-me' }), ME_ALONE, follows), [], 'its end was told as it went');
  assert.equal(follows.size, 0);
});

test('soulsimulation#11754: a follow whose time is over is over with no end told; an own one is left to the world', () => {
  const follows = new Map();
  followNotes('b-ada', began(60_000_000), ME_ALONE, follows);
  followNotes('b-me', [{ name: 'souls:order', fields: { 1: 'i-2', 2: 'souls:follow', 3: 'b-ada', 5: 60_000_000 } }], ME_ALONE, follows);
  assert.deepEqual(followsOver(follows, ME_ALONE, () => true, 64_000_000), [], 'its end may be on its way');
  const [gone] = followsOver(follows, ME_ALONE, () => true, 66_000_000);
  assert.deepEqual(gone, { what: 'stopped', who: 'b-ada', why: 'souls:order-expired' });
  assert.equal(followSaid(gone, () => 'Ada').note, 'Ada follows you no more: its time was over (an hour at most)');
  assert.deepEqual(followsOver(follows, ME_ALONE, () => true, 67_000_000), [], 'once');
  assert.deepEqual(followNotes('b-ada', over({ 8: 'b-me' }), ME_ALONE, follows), [], 'its end, come late, is not told again');
  assert.deepEqual([...follows.keys()], ['i-2']);
});
