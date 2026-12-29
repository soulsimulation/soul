import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PKG } from './client.mjs';
import { engineLacks } from './engine-lacks.mjs';

const thrown = (f) => { try { f(); } catch (e) { return e; } throw new Error('nothing was thrown'); };

test('a request the library has no function for is refused by its name', () => {
  const wire = {}, said = engineLacks(thrown(() => wire.wireNewThing(1)), { op: 'sing' });
  assert.equal(said.code, 'engine-lacks'); assert.equal(said.ok, false);
  assert.match(said.detail, /older than this client and does not have what `sing` needs/);
  assert.equal(engineLacks(thrown(() => new wire.NewCopy()), { op: 'look' }).code, 'engine-lacks');
});

test('an edit the library does not know is named, with those it knows', () => {
  const e = new Error('edit-batch: op is place, move, set, remove, doorway or link');
  const said = engineLacks(e, { op: 'edit', ops: [{ op: 'place' }, { op: 'rows' }, { op: 'rows' }] });
  assert.equal(said.sent, false);
  assert.match(said.detail, /^This world's engine knows no edit "rows"; it knows place, move, set, remove, doorway, link\. Nothing of this edit was sent/);
});

test('a word no client sends is a slip in any world; the list is the library\'s own', async () => {
  const wire = await import(pathToFileURL(join(DEFAULT_PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(DEFAULT_PKG, 'replica_bg.wasm')) });
  const { code, detail } = JSON.parse(wire.editCheck(new wire.Copy(), JSON.stringify([{ op: 'tint' }]), '{}'));
  assert.equal(code, 'edit.batch');
  assert.equal(engineLacks({ message: detail }, { ops: [{ op: 'tint' }] }), null);
  const all = /^op is (.+)$/.exec(detail)[1].split(/, | or /);
  for (const op of all) assert.equal(engineLacks({ message: 'op is paint or draw' }, { ops: [{ op }] })?.code, 'engine-lacks', op);
  assert.equal(engineLacks({ message: 'op is paint or draw' }, { ops: all.map((op) => ({ op })) }).detail.split('; it knows')[0].split(', ').length, all.length);
});

test('any other error is left as it was', () => {
  const other = {};
  assert.equal(engineLacks(thrown(() => other.fly()), { op: 'look' }), null);
  assert.equal(engineLacks(new Error('edit-batch: a place needs a kind'), { op: 'edit', ops: [{ op: 'place' }] }), null);
  assert.equal(engineLacks(new Error('edit-batch: op is place, move or set'), { op: 'edit', ops: [{ op: 'place' }] }), null);
  assert.equal(engineLacks(undefined, null), null);
});
