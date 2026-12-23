// soulsimulation/soulsimulation#7183: `follow`'s intent, its words, and the stream lines a follow makes. No world, no daemon.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { FOLLOW, LASTS_US, ORDER, ORDER_ENDED, followArgs, followIntent, followNotes, followSaid } from './follow.mjs';
import { requestOf } from '../cli/souls.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';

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
  assert.equal(line({ what: 'follows', who: 'b_bo' }).note, 'Bo follows you');
  const unknown = line({ what: 'ended', whom: 'b_cy', why: 'souls:new-reason' });
  assert.deepEqual([unknown.note, unknown.name], ['you follow somebody no more: the world ended it (souls:new-reason)', undefined]);
  assert.equal(line({ what: 'ended', whom: 'b_bo', why: null }).note, 'you follow Bo no more: the world does not say why');
});
