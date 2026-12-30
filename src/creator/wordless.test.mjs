import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wordless } from './wordless.mjs';

test('what asks the world has no words, and a row it names is the row that was meant', () => {
  const place = { op: 'place', name: 1, kind: 'eden:cottage', in: 'aa-1', at: [1, 0, 2], fields: { 21: { words: 'One' }, 20: 'eden:area', 101: [{ words: 'a' }, { words: 'b' }] } };
  const batch = [{ op: 'set', node: 'aa-2', field: 21, value: { words: 'its name' } }, place, { op: 'move', node: 'aa-3', at: [0, 0, 0] }], w = wordless(JSON.stringify(batch));
  assert.deepEqual(JSON.parse(w.batch), [{ ...place, fields: { 20: 'eden:area' } }, batch[2]]);
  assert.deepEqual([w.left, w.none, w.at(0), w.at(1)], [true, false, 1, 2]);
  const under = wordless(JSON.stringify({ claim: '7', through: [1, 2], ops: batch }));
  assert.deepEqual([JSON.parse(under.batch).claim, JSON.parse(under.batch).through, JSON.parse(under.batch).ops.length], ['7', [0, 1], 2]);
});

test('without words it is asked as it is; with nothing else there is nothing to ask', () => {
  const plain = '[{"op":"place","name":1,"kind":"r2:lamp","in":"aa-1","fields":{"4":{"hex":"00"}}},{"op":"set","node":"aa-1","field":30,"value":false}]';
  assert.deepEqual([wordless(plain).batch, wordless(plain).left], [plain, false]);
  assert.equal(wordless('[{"op":"set","node":"aa-1","field":30,"value":{"words":"market at nine"}}]').none, true);
});
