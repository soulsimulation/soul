import test from 'node:test';
import assert from 'node:assert/strict';
import { madeInFull, madeShort } from './made-kinds.mjs';

const APPLE = `eden:apple@1220${'a'.repeat(64)}`, record = (kind) => ({ kind: 'town:stall', forms: { buy: { effects: [{ change: 'transfer', field: 'coins' }, { change: 'create', kind }] }, fade: {} } });
const define = (r) => ({ op: 'define', name: 1, entry: JSON.stringify(r) });

test('a definition that makes a kind named short is sent with the full name the world has for it', () => {
  const ops = [define(record('eden:apple')), { op: 'place', kind: 'eden:apple' }];
  assert.deepEqual(madeShort([...ops, ...ops]), ['eden:apple']);
  const said = madeInFull(ops, { 'eden:apple': APPLE });
  assert.deepEqual([JSON.parse(said.ops[0].entry), said.ops[1], said.filled], [record(APPLE), ops[1], { 'eden:apple': APPLE }]);
});

test('a name the world has no one kind for, a full name and words that are no record stay as written, for the world to answer', () => {
  const ops = [define(record('eden:apple'))];
  assert.deepEqual(madeInFull(ops, {}), { ops, filled: {} });
  for (const op of [define(record(APPLE)), { op: 'define', entry: '{' }, { op: 'define' }, { op: 'remove', node: 'x' }]) assert.deepEqual(madeShort([op]), []);
});
