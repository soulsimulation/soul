// What the world says beside a receipt, as a creator's answer carries it (receipt-note.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { leftOf, noteIn, STAYS_MOST, staysIn } from './receipt-note.mjs';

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
  // a world before the facts, one that left nothing, no frame, and what is no fact
  for (const f of [frame([8, new TextEncoder().encode('it stays')]), frame([12, []]), null, frame([12, [1, new Map([[2, 'place']])]])]) assert.deepEqual(staysIn(f), {});
  assert.deepEqual(noteIn(frame([8, new TextEncoder().encode('it stays')], [12, facts])), { note: 'it stays' });
});

test('soulsimulation/soulsimulation#10439: several undos say each note and each fact once, and count the facts over the most', () => {
  const fact = (n) => ({ thing: `${S}-${n}`, fact: 'place', why: 'changed' });
  assert.deepEqual(leftOf([{ note: 'a', stays: [fact(1)] }, {}, { note: 'b', stays: [fact(2), fact(1)] }, { note: 'a' }]), { note: 'a; b', stays: [fact(1), fact(2)] });
  assert.deepEqual(leftOf([{}, {}]), {});
  const many = leftOf([{ stays: Array.from({ length: STAYS_MOST }, (_, n) => fact(n)) }, { stays: [fact(98), fact(99)] }]);
  assert.deepEqual([many.stays.length, many.stays_more], [STAYS_MOST, 2]);
});
