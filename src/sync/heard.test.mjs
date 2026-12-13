// soulsimulation/soulsimulation#7278: the apply audit's entries heard of each node are kept back to the oldest entry the node
// waits on, so a busy node's entry the stream delivered is still found when the audit asks, many entries later.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Heard } from './heard.mjs';

test('an entry heard before a compare is still found after hundreds more of the same node', () => {
  const h = new Heard();
  const floor = 100; // the node was applied from entry 100 and waits on its audit
  h.hear('n', 105, floor); // its stop, which the copy covered by a sync and did not apply
  for (let s = 106; s < 600; s++) h.hear('n', s, floor); // a walking body, hundreds of entries
  assert.ok(h.between('n', 100, 110), 'the stream brought an entry for it before the compare at 110');
  assert.ok(!h.between('n', 105, 106), 'none strictly between');
});

test('a node keeps nothing at or before its floor, and nothing at all with none', () => {
  const h = new Heard();
  h.hear('n', 7, undefined);
  h.hear('n', 7, 7);
  assert.ok(!h.between('n', 0, 100));
  assert.deepEqual([...h.of.keys()], []);
});

test('trim cuts each node to its floor now, and drops a node that waits on nothing', () => {
  const h = new Heard();
  for (const s of [11, 12, 13]) h.hear('a', s, 10);
  for (const s of [21, 22]) h.hear('b', s, 20);
  h.trim((node) => (node === 'a' ? 12 : undefined));
  assert.deepEqual(h.last('a', 4), [13]);
  assert.deepEqual([...h.of.keys()], ['a']);
  h.trim(() => 13);
  assert.deepEqual([...h.of.keys()], []);
});
