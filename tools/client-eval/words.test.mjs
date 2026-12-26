// The number that must not fall, and how a question set follows a world whose template changed (words.mjs, follow.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { bigTemplate } from './names/big.mjs';
import { costOf, followed, moveOf, originsOf } from './follow.mjs';
import { fallen, heldOf } from './words.mjs';

const w = 'a'.repeat(32), id = (n) => `${w}-${n}`;
const rows = (...r) => new Map(r.map(([n, name, origin]) => [id(n), { id: id(n), name, origin }]));

test('one question fewer right, or an answer a tenth longer, is a fall; a gain or another machine\'s time is none', () => {
  const run = (hits, mean, ms) => heldOf({ eden: { score: { hits, of: 40, oneCall: { n: 38 }, tokens: { mean }, ms: { median: ms } }, queries: [{ rank: 1 }, { rank: 3 }, { rank: 4 }, { rank: null }] } });
  const held = run(35, 200, 5);
  assert.deepEqual(held.eden, { right: 35, of: 40, three: 2, oneCall: 38, tokens: 200 });
  assert.deepEqual(fallen(run(35, 215, 90), held), []);
  assert.equal(fallen(run(34, 200, 5), held).length, 1);
  assert.equal(fallen(run(36, 230, 5), held).length, 1);
});
test('an answer follows its thing by import origin when ids move; one that is gone is left out and named', () => {
  const before = rows([5, 'bench', 'e_1'], [6, 'sink', 'e_2'], [7, 'gone', 'e_3']), kept = originsOf([id(5), id(6), id(7)], before);
  const move = moveOf([id(5), id(6), id(7)], kept, rows([8, 'bench', 'e_1'], [5, 'lamp', 'e_9'], [6, 'the sink', 'e_2']));
  assert.equal(move.to.get(id(5)), id(8));
  assert.equal(move.to.get(id(6)), id(6));
  const { queries, unasked } = followed([{ id: 'q1', accept: [{ id: id(5), name: 'bench' }] }, { id: 'q2', accept: [{ id: id(7), name: 'gone' }] }, { id: 'q3', accept: [{ origin: 'e_2', name: 'sink' }] }], move);
  assert.deepEqual(queries.map((q) => [q.id, q.accept[0]?.id]), [['q1', id(8)], ['q2', undefined], ['q3', id(6)]]);
  assert.deepEqual(unasked, ['q2']);
});
test('an answer\'s tokens are its printed bytes by four', () => {
  const a = { ok: true, found: [{ id: id(5) }] }, c = costOf(a);
  assert.equal(c.bytes, JSON.stringify(a).length + 1);
  assert.equal(c.tokens, Math.round(c.bytes / 4));
});
test('the large world keeps the first template\'s batches first, and the town\'s own named landmarks out', () => {
  const eden = { name: 'E', constants: {}, batches: [{ ops: [{ op: 'place', def: 'core/bench@1', name: 'bench', p: [1, 2] }] }] };
  const town = { constants: {}, batches: [{ group: 'town', ops: [{ op: 'define', def: { name: 'hut', version: 1 } }, { op: 'place', def: 'hut@1', p: [-900, 4] }, { op: 'place', def: 'hut@1', name: 'bench', p: [-900, 9] },
    { op: 'place', def: 'cafe@1', name: 'cafe', p: [-900, 5], about: { title: 'The Café' } }, { op: 'place', def: 'hut@1', p: [100, 5] }] }] };
  const big = bigTemplate(eden, town), ops = big.batches.flatMap((b) => b.ops);
  assert.deepEqual(big.batches[0], eden.batches[0]);
  assert.deepEqual(ops.filter((o) => o.op === 'place').map((o) => [o.name, o.p]), [['bench', [1, 2]], [undefined, [2300, 4]], ['bench-east', [2300, 9]]]);
});
