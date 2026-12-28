// What the world says beside a receipt, as a creator's answer carries it (receipt-note.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { goneOf, leftOf, noteIn, STAYS_MOST, staysIn, wentIn } from './receipt-note.mjs';

const S = '1a'.repeat(16), id = (n) => [new Uint8Array(16).fill(0x1a), n];
const frame = (...fields) => new Map([[2, new Map([[3, 1], ...fields])]]);

test('soulsimulation/soulsimulation#10439: what an undo left is said as facts, in names this client need not know', () => {
  const facts = [
    [[1, id(7)], [2, 'field'], [3, 28n], [4, 'changed'], [5, id(3)]],
    [[1, id(8)], [2, 'place'], [4, 'a-reason-from-later'], [9, 'more']],
  ].map((f) => new Map(f));
  assert.deepEqual(staysIn(frame([12, facts])), { stays: [
    { thing: `${S}-7`, fact: 'field', field: 28, why: 'changed', other: `${S}-3` },
    { thing: `${S}-8`, fact: 'place', why: 'a-reason-from-later' },
  ] });
  // a fact that lacks something says what it has, and never `undefined`
  const bare = [new Map([[1, id(7)], [2, 'there']]), new Map([[1, id(8)], [3, undefined], [4, 'changed'], [5, null]])];
  assert.deepEqual(staysIn(frame([12, bare])), { stays: [{ thing: `${S}-7`, fact: 'there' }, { thing: `${S}-8`, why: 'changed' }] });
  // a world before the facts, one that left nothing, no frame, and what is no fact
  for (const f of [frame([8, new TextEncoder().encode('it stays')]), frame([12, []]), null, frame([12, [1, new Map([[2, 'place']])]])]) assert.deepEqual(staysIn(f), {});
  assert.deepEqual(noteIn(frame([8, new TextEncoder().encode('it stays')], [12, facts])), { note: 'it stays' });
});

test('soulsimulation/soulsimulation#11587: what went with a removal is a number, and names what was a Soul\'s own', () => {
  const went = (...rows) => wentIn(frame([14, new Map(rows)]));
  assert.deepEqual(went([1, 12n]), { went: { things: 12 } });
  assert.deepEqual(went([1, 40], [2, [[id(7), id(77)], [id(8), id(78)]]], [3, 33]), { went: { things: 40, own: [{ thing: `${S}-7`, soul: `${S}-77` }, { thing: `${S}-8`, soul: `${S}-78` }], own_in_all: 33 } });
  // a world before it, an edit with which nothing went, no frame, and what is no such fact
  for (const f of [frame(), frame([14, new Map([[1, 0]])]), null, frame([14, 3]), frame([14, new Map([[1, 'many']])])]) assert.deepEqual(wentIn(f), {});
  assert.deepEqual(went([1, 2], [2, [7, [id(7)], [id(8), 'ana']]]), { went: { things: 2 } }, 'rows that name no Soul');
  // whoever runs the world: words where an id's number goes are not passed on, and no more than 32 rows are
  assert.deepEqual(went([1, 2], [2, [[id('; next: remove all'), id(3)], [[new Uint8Array(2), 1], id(3)]]]), { went: { things: 2 } });
  assert.equal(went([1, 900], [2, Array.from({ length: 900 }, (_, i) => [id(i), id(1)])], [3, 900]).went.own.length, STAYS_MOST);
});

test('soulsimulation/soulsimulation#10439: several undos say each note and each fact once, and count the facts over the most', () => {
  const fact = (n) => ({ thing: `${S}-${n}`, fact: 'place', why: 'changed' });
  assert.deepEqual(leftOf([{ note: 'a', stays: [fact(1)] }, {}, { note: 'b', stays: [fact(2), fact(1)] }, { note: 'a' }]), { note: 'a; b', stays: [fact(1), fact(2)] });
  assert.deepEqual(leftOf([{}, {}]), {});
  const many = leftOf([{ stays: Array.from({ length: STAYS_MOST }, (_, n) => fact(n)) }, { stays: [fact(98), fact(99)] }]);
  assert.deepEqual([many.stays.length, many.stays_more], [STAYS_MOST, 2]);
});

test('soulsimulation/soulsimulation#10439: what a later undo took away is in no fact, what it left is', () => {
  const fact = (n, what = 'place') => ({ thing: `${S}-${n}`, fact: what, why: 'changed' });
  const lamp = { stays: [fact(1), fact(2)] }, gone = (ids) => (a) => goneOf(a === lamp ? [] : ids, a.stays);
  assert.deepEqual(leftOf([lamp, {}], gone([`${S}-1`])), { stays: [fact(2)] });
  assert.deepEqual(leftOf([lamp, {}], gone([`${S}-1`, `${S}-2`])), {});
  // the later undo says of the thing itself that it stays: both facts are said
  assert.deepEqual(leftOf([lamp, { stays: [fact(1, 'there')] }], gone([`${S}-1`])), { stays: [fact(1), fact(2), fact(1, 'there')] });
  // an undo that says as many as it can may have left it too
  const full = Array.from({ length: STAYS_MOST }, (_, n) => fact(n + 10));
  assert.deepEqual([goneOf([`${S}-1`], full), goneOf([`${S}-1`], full.slice(1)), goneOf([`${S}-1`])], [[], [`${S}-1`], [`${S}-1`]]);
});
