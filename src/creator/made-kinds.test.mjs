import test from 'node:test';
import assert from 'node:assert/strict';
import { madeInFull, makesShort } from './made-kinds.mjs';

const APPLE = `eden:apple@1220${'a'.repeat(64)}`, record = (kind) => ({ kind: 'town:stall', forms: { buy: { effects: [{ change: 'transfer', field: 'coins' }, { change: 'create', kind }] }, fade: {} } });
const define = (r) => ({ op: 'define', name: 1, entry: JSON.stringify(r) });

test('a definition that makes a kind named short is sent with its full name, when one kind alone has it', () => {
  const ops = [define(record('eden:apple')), { op: 'place', kind: 'eden:apple' }];
  assert.equal(makesShort(ops), true);
  const said = madeInFull(ops, [APPLE, `eden:apple_tree@1220${'b'.repeat(64)}`]);
  assert.deepEqual([JSON.parse(said.ops[0].entry), said.ops[1], said.filled], [record(APPLE), ops[1], { 'eden:apple': APPLE }]);
});

test('two kinds of that name, none, a full name and words that are no record stay as written, for the world to answer', () => {
  const ops = [define(record('eden:apple'))];
  for (const names of [[], [APPLE, APPLE.replace('1220a', '1220c')]]) assert.deepEqual(madeInFull(ops, names), { ops, filled: {} });
  for (const op of [define(record(APPLE)), { op: 'define', entry: '{' }, { op: 'define' }, { op: 'remove', node: 'x' }]) assert.equal(makesShort([op]), false);
});
