// R8b: one thing as a creator reads it (thing.mjs), from the copy's describe and fields answers and the kinds' entries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeThing, thingNow, worldWith } from './thing.mjs';

const d = {
  nodes: [
    { id: 'aa-0', kind: 'souls:place', parent: null },
    { id: 'aa-1', kind: 'eden:cottage', parent: 'aa-0', at: [44000, 2369, 10000], text: 'Rose cottage' },
    { id: 'aa-2', kind: 'eden:table', parent: 'aa-1', at: [0, 0, 5000], yaw: 90000, marks: { owner: 's_x-1', access: 2 } },
    { id: 'aa-3', kind: 'eden:cup', parent: 'aa-2', at: [0, 0, 0], slot: 1 },
    { id: 'aa-4', kind: 'eden:cup', parent: 'aa-2', at: [100, 0, 0] },
  ],
  kinds: { 'eden:table@1220ab': { admits: ['thing'], slots: { 1: { admits: 'thing' }, 2: { admits: 'thing' } } } },
};
const entries = { 'eden:table': { format: 'souls-entry/1', kind: 'eden:table', state: { clean: { n: 28, type: 'bool' } }, text: { card: 'A wooden table.' } } };

test('describe <id>: its kind and card, each frame it is in, its spot, its fields by name, its slots and holds, its marks', () => {
  const t = describeThing('aa-2', d, { 28: true, 7: 3 }, entries);
  assert.equal(t.ok, true);
  assert.equal(t.card, 'A wooden table.');
  assert.deepEqual(t.in, [{ id: 'aa-1', kind: 'eden:cottage', text: 'Rose cottage' }, { id: 'aa-0', kind: 'souls:place' }]);
  assert.deepEqual([t.at, t.yaw], [[0, 0, 5000], 90000]);
  assert.deepEqual([t.moving, t.now], [undefined, undefined]);
  const sails = describeThing('aa-9', { nodes: [...d.nodes, { id: 'aa-9', kind: 'eden:rowing_punt', parent: 'aa-0', at: [0, 0, 0], moving: true, now: [9000, 0, 0] }], kinds: {} }, {});
  assert.deepEqual([sails.at, sails.moving, sails.now], [[0, 0, 0], true, [9000, 0, 0]], 'on its course: where it was put and where it is');
  assert.deepEqual(t.fields, { clean: true, 7: 3 }, 'a state field by its name; any other number stays a number');
  const well = { nodes: [d.nodes[0], { id: 'aa-8', kind: 'mine:well', parent: 'aa-0', at: [0, 0, 0] }], kinds: {} }, its = { 'mine:well': { state: { answer: { n: 28, type: 'enum', values: ['still', 'glow'] }, art: { n: 29, type: 'text' } } } };
  assert.deepEqual(describeThing('aa-8', well, { 28: 'mine:still', 29: 'mine:glow' }, its).fields, { answer: 'still', art: 'mine:glow' }, 'one of a list as its record writes it');
  const gate = { 'mine:well': { state: { open: { n: 28, type: 'bool', default: false }, locked: { n: 29, type: 'bool', default: true }, at: { n: 30, type: 'timed', default: { value: 0, per_s: 1 } } } } };
  assert.deepEqual(describeThing('aa-8', well, { 28: 1 }, gate).fields, { open: true, locked: true }, 'yes or no as such, and what nobody has changed as it begins');
  assert.deepEqual(t.slots, { 1: { admits: 'thing', holds: ['aa-3'] }, 2: { admits: 'thing', holds: [] } });
  assert.deepEqual(t.holds, [{ id: 'aa-3', kind: 'eden:cup', slot: 1 }, { id: 'aa-4', kind: 'eden:cup' }]);
  // the world's kinds give a slot as the list of what it admits
  assert.deepEqual(describeThing('aa-2', { ...d, kinds: { 'eden:table@1220ab': { admits: ['thing'], slots: { 1: ['eden:cup'], 2: ['thing'] } } } }, {}, entries).slots, { 1: { admits: ['eden:cup'], holds: ['aa-3'] }, 2: { admits: ['thing'], holds: [] } });
  assert.deepEqual(t.marks, { owner: 's_x-1', access: 2 });
  const house = { kinds: {}, nodes: [{ id: 'h-1', kind: 'mine:house', parent: null, at: [25, 0, 38] }, { id: 'h-2', kind: 'eden:floor', parent: 'h-1' }, { id: 'h-3', kind: 'eden:room', parent: 'h-2', name: 'kitchen', at: [1.5, 0.1, 0] }, { id: 'h-4', kind: 'eden:door', parent: 'h-1' }] };
  assert.deepEqual(describeThing('h-1', house, {}).rooms, [{ id: 'h-3', name: 'kitchen', at: [1.5, 0.1, 0] }], 'the rooms of a house, by name and place');
  assert.equal(describeThing('h-4', house, {}).rooms, undefined);
  assert.deepEqual(thingNow(describeThing('h-1', house, {}), 0), { at: [25, 0, 38], faces: 'south', rooms: [{ id: 'h-3', name: 'kitchen', at: [1.5, 0.1, 0] }] }, 'with the answer that made it');
  assert.deepEqual([thingNow(t, Math.PI / 2).faces, thingNow(t).faces], ['east', undefined], 'the side it faces, where that is known');
  assert.deepEqual(thingNow(t).state, { clean: true }, 'its state by name, no bare number');
  assert.equal(thingNow(describeThing('zz-9', d, {})), null);
  assert.equal(describeThing('zz-9', d, {}).code, 'edit.node-missing');
  assert.equal(describeThing('aa-4', d, {}).card, undefined, 'no entry kept: no card, nothing invented');
});

test('describe <id> of a thing made just now, the copy here still behind the world: asked again, and else said to be behind, never that the thing is gone', async () => {
  const before = { ok: true, nodes: d.nodes.slice(0, 2), kinds: {}, stale: true, gap: { ms: 2001, why: 'no-answer' } }, reads = [before, before, { ...d, ok: true }];
  let asked = 0;
  const there = await worldWith('aa-2', async () => reads[asked++]);
  assert.deepEqual([asked, describeThing('aa-2', there, {}, entries).ok, describeThing('aa-2', there, {}, entries).stale], [3, true, undefined]);
  asked = 0;
  const behind = await worldWith('aa-2', async () => { asked++; return before; });
  assert.equal(asked, 4, 'and it ends');
  const t = describeThing('aa-2', behind, {}, entries);
  assert.deepEqual([t.code, t.stale, t.fix], ['edit.node-missing', true, 'the same command again']);
  assert.match(t.detail, /older than the world: a thing made just now is not in it yet$/);
  assert.equal(describeThing('aa-1', behind, {}, entries).stale, true, 'one that is there, told off that copy, says so too');
  // a copy that is current is asked once, and an unknown id is as before
  asked = 0;
  assert.equal((await worldWith('aa-77', async () => { asked++; return { ...d, ok: true }; })).nodes.length, 5);
  assert.equal(asked, 1);
  assert.deepEqual(describeThing('aa-77', d, {}), { ok: false, code: 'edit.node-missing', detail: 'aa-77 is not in the copy' });
});
