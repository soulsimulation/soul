// soulsimulation/soulsimulation#12149: a place refused for a reason that lies in the place is a `no` before the next try, and is offered no
// more, until something there has moved.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unreachedForms, noReachOf } from './no-reach.mjs';
import { ShutPlaces } from './shut.mjs';

const BENCH = 'ab-7', WALL = 'ab-8', entry = { slots: { left: { admits: 'body' }, right: { admits: 'body' }, shelf: { admits: 'thing' } } };
const copy = (more = []) => new Map([[BENCH, { id: BENCH, parent: 'ab-1', pos: [1, 0, 2] }], [WALL, { id: WALL, parent: 'ab-1', pos: [2, 0, 2] }], ...more]);
const no = (args, reason = 'place-no-ground') => ({ thing: BENCH, form: 'sit', args, reason, detail: `refused ${args?.seat ?? 'any'}` });
const sit = (args) => ({ thing: BENCH, form: 'sit', args });

test('the seat refused is a no; the other one is still asked of the world, with a warning; both refused, the bench is offered no more', () => {
  const s = new ShutPlaces(), rows = copy(), at = { rows, entry, beside: [WALL] };
  assert.equal(s.of(sit(), rows), null);
  s.refused(no({ seat: 'left' }), at);
  assert.deepEqual(s.of(sit({ seat: 'left' }), rows), { verdict: 'no', reason: 'place-no-ground', detail: 'refused left' });
  for (const args of [{ seat: 'right' }, undefined]) {
    const w = s.of(sit(args), rows);
    assert.deepEqual([w.verdict, w.why], [undefined, 'place-no-ground']);
    assert.match(w.detail, /just refused its left: nobody can stand .*`act sit:ab-7`/);
  }
  assert.equal(s.whole(rows).size, 0);
  assert.equal(s.of({ ...sit(), form: 'polish' }, rows), null, 'another act on it');
  s.refused(no({ seat: 'right' }), at);
  assert.deepEqual([s.of(sit(), rows).verdict, s.of(sit({ seat: 'left' }), rows).detail], ['no', 'refused left']);
  assert.deepEqual([...unreachedForms(s.whole(rows), BENCH)], ['sit']);
  assert.deepEqual(noReachOf(s.whole(rows), BENCH, 'sit'), { reason: 'place-no-ground', detail: 'refused right' });
});

test('asked for any place and refused, none of it can be taken, unless somebody sits in one', () => {
  const s = new ShutPlaces(), rows = copy(), full = copy([['ab-9', { id: 'ab-9', parent: BENCH, soul: 'ab-90' }]]);
  s.refused(no(), { rows, entry });
  assert.equal(s.of(sit({ seat: 'right' }), rows).verdict, 'no');
  s.taken(BENCH, { seat: 'right' });
  assert.equal(s.of(sit(), rows), null);
  // one of the two taken after all: the other stays shut, and the bench is offered again
  for (const seat of ['left', 'right']) s.refused(no({ seat }), { rows, entry });
  s.taken(BENCH, { seat: 'right' });
  assert.deepEqual([s.whole(rows).size, s.of(sit({ seat: 'left' }), rows).verdict, s.of(sit({ seat: 'right' }), rows).verdict], [0, 'no', undefined]);
  s.taken(BENCH, { seat: 'left' });
  s.refused(no({ seat: 'left', pose: 'low' }), { rows, entry });
  assert.equal(s.of(sit(), rows), null, 'arguments that are not plainly one place say nothing of the thing');
  s.refused(no(), { rows: full, entry });
  assert.equal(s.of(sit({ seat: 'right' }), full), null, 'the one that is sat in may be a good one');
  s.refused(no({ seat: 'left' }, 'place-overturned'), { rows, entry });
  assert.equal(s.of(sit({ seat: 'right' }), rows).verdict, 'no', 'a bench that lies on its back has no seat');
});

test('it is over when the thing or what is beside it has moved or gone, and after ten minutes; a refusal for the moment is never kept', () => {
  const at = { rows: copy(), entry, beside: [WALL], now: 0 };
  for (const rows of [copy([[BENCH, { id: BENCH, parent: 'ab-1', pos: [5, 0, 2] }]]), copy([[WALL, { id: WALL, parent: 'ab-1', pos: [9, 0, 2] }]]), new Map([...copy()].slice(0, 1))]) {
    const s = new ShutPlaces();
    s.refused(no(), at);
    assert.equal(s.of(sit(), rows, 1000), null);
    assert.equal(s.whole(rows, 1000).size, 0);
  }
  const s = new ShutPlaces();
  s.refused(no(), at);
  assert.equal(s.of(sit(), copy(), 599_000).verdict, 'no');
  assert.equal(s.of(sit(), copy(), 601_000), null);
  for (const reason of ['place-taken', 'place-judging', 'souls:no-way', null]) { s.refused(no({ seat: 'left' }, reason), at); assert.equal(s.of(sit({ seat: 'left' }), at.rows, 1), null, String(reason)); }
});
