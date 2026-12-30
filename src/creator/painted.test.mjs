// `recolor --part`: a part the page does not paint is refused with the ones it does, before anything is sent.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { paintedOps, partsOf } from './painted.mjs';
import { F_TINT, WHOLE } from './recolor.mjs';

const set = (value, node = 'a-1') => [{ op: 'set', node, field: F_TINT, value }];
const on = (kind, value, more = {}) => paintedOps(set(value), { kindOf: () => kind, ...more });
const lantern = { kind: 'me:lantern', geometry: { bounds_mm: [300, 500, 300] }, looks: { shape: { palette: { glass: '#ffeeaa' }, shapes: [{ kind: 'box', tint: 'iron' }, { kind: 'box', tint: 'glass', role: 'Lid' }, { kind: 'box', role: 'leg.l' }] } } };

test('a library kind takes the parts its picture has, and any other name is refused with them', () => {
  assert.deepEqual(on('eden:crate@1f', [['part:band', 5]]).ops, set([['part:band', 5]]));
  const no = on('eden:cottage', [['part:chimney', 5]]);
  assert.deepEqual([no.ok, no.code, no.names, no.op], [false, 'recolor.no-part', ['walls', 'level-0', 'roof', 'slab-1'], 0]);
  assert.match(no.detail, /eden:cottage \(a-1\) has no part chimney that can be painted; it has walls, level-0, roof, slab-1; nothing changed/);
  assert.match(on('eden:bugbot', [['part:shell', 5]]).detail, /only the whole of it: leave --part out/);
  assert.deepEqual(on('eden:bugbot', [[WHOLE, 5]]).ops, set([[WHOLE, 5]]));
});

test('the walls of a building are its storeys, each of them, over what they had', () => {
  for (const name of ['walls', 'wall']) assert.deepEqual(on('eden:house', [['part:level-1', 9], ['part:roof', 7], [`part:${name}`, 5]], { heldOf: () => [['part:level-1', 9], ['part:roof', 7]] }).ops, set([['part:level-0', 5], ['part:level-1', 5], ['part:roof', 7]]));
  // an imported building can have more storeys than its kind comes with: `walls` is all of them; one it has not is refused
  const tall = { storeysOf: () => 4 };
  assert.deepEqual(on('eden:house', [['part:walls', 5]], tall).ops, set([0, 1, 2, 3].map((k) => [`part:level-${k}`, 5])));
  assert.deepEqual(on('eden:cottage', [['part:level-3', 5]], tall).ops, set([['part:level-3', 5]]));
  // the slabs over them too: a house of six has six; one with none (a greenhouse) gets none
  const six = { storeysOf: () => 6 };
  for (const k of [1, 3, 6]) assert.deepEqual(on('eden:house', [[`part:slab-${k}`, 5]], six).ops, set([[`part:slab-${k}`, 5]]));
  assert.deepEqual(on('eden:house', [['part:slab-7', 5]], six).names, ['walls', 'level-0', 'level-1', 'level-2', 'level-3', 'level-4', 'level-5', 'roof', 'slab-1', 'slab-2', 'slab-3', 'slab-4', 'slab-5', 'slab-6']);
  assert.equal(on('eden:house', [['part:slab-3', 5]]).code, 'recolor.no-part');
  assert.equal(on('eden:greenhouse', [['part:slab-1', 5]], six).code, 'recolor.no-part');
  const none = on('eden:cottage', [['part:level-1', 5]]);
  assert.deepEqual([none.code, none.names], ['recolor.no-part', ['walls', 'level-0', 'roof', 'slab-1']]);
  assert.deepEqual(on('eden:house', [['part:walls', 5]], { storeysOf: () => 1 }).ops.at(0).value.length, 2, 'never fewer than its kind is drawn with');
  // a thing with no storeys has no walls
  assert.equal(on('eden:bench', [['part:walls', 5]], { entryOf: () => ({ looks: { shape: { shapes: [{ tint: 'wood' }] } } }) }).code, 'recolor.no-part');
});

test('a kind of its own is read from its entry; one that is not known here, or an uploaded model, takes any name', () => {
  assert.deepEqual(partsOf('me:lantern', lantern), ['glass', 'iron', 'lid'], 'its palette, its shapes\' tints and roles; a name no --part can say is left out');
  assert.equal(on('me:lantern', [['part:wick', 5]], { entryOf: (k) => (k === 'me:lantern' ? lantern : null) }).code, 'recolor.no-part');
  assert.deepEqual(on('me:lantern', [['part:wick', 5]]).ops, set([['part:wick', 5]]));
  assert.equal(partsOf('me:robot', { ...lantern, looks: { ...lantern.looks, model: `upload:1220${'a'.repeat(64)}` } }), null);
  assert.deepEqual(paintedOps(set([['part:wick', 5]]), { kindOf: () => undefined }).ops, set([['part:wick', 5]]), 'a thing the copy has not: the world answers');
});

test('a part held from before stands in nobody\'s way, and other edits are left as they are', () => {
  const held = [['part:chimney', 5]];
  assert.deepEqual(on('eden:cottage', [...held, ['part:roof', 6]], { heldOf: () => held }).ops, set([...held, ['part:roof', 6]]));
  assert.equal(on('eden:cottage', [['part:chimney', 6]], { heldOf: () => held }).code, 'recolor.no-part', 'painted again, it is said');
  const other = [{ op: 'place', name: 1, kind: 'eden:cottage' }, { op: 'set', node: 1, field: 28, value: 1 }];
  assert.equal(paintedOps(other, { kindOf: () => { throw new Error('not asked'); } }).ops, other);
  assert.match(on('eden:garment', [[WHOLE, 5]], { entryOf: () => ({ looks: { shape: { shapes: [{ tint: 'cloth' }] } } }) }).detail, /not painted as a whole: name its part, cloth/);
});

test('another size is refused: the world would go by it and nobody would see it', async () => {
  const { requestOf, opsOf, withFix } = await import('./souls-god.mjs');
  const no = paintedOps(requestOf(['set', 'a-1', '23', '2000000']).req.ops, { kindOf: () => 'eden:crate' });
  assert.deepEqual([no.ok, no.code], [false, 'set.size']);
  assert.match(withFix(no).fix, /define.*`remove` this one and `place`/, 'never a change to every thing of its name');
  assert.equal(paintedOps(requestOf(['set', 'a-1', '23', '2000000']).req.ops, { kindOf: () => 'eden:crate', resizes: true }).ops.length, 1, 'select --size writes its boxes too');
  assert.throws(() => opsOf('place', ['eden:crate', '--in', 'a-0', '--at', '1,2', '--field', '23=2000000']), { code: 'set.size' });
  assert.equal(paintedOps([{ op: 'set', node: 'a-1', field: 28, value: 1 }, { op: 'place', name: 1, kind: 'eden:crate', fields: { 23: 5 } }], { kindOf: () => 'eden:crate' }).ops.length, 2, 'what an import brings is kept');
});

test('a size comes with the thing that brings it from another world, in the edit that places it', () => {
  const kindOf = () => 'eden:desert_tree', size = (node) => ({ op: 'set', node, field: 23, value: 1_050_000 });
  const brought = { op: 'place', name: 1, kind: 'eden:desert_tree', in: 'a-0', fields: { 1: { hex: '655f3637643761633665' } } }, own = { op: 'place', name: 2, kind: 'eden:desert_tree', in: 'a-0' };
  assert.equal(paintedOps([brought, size(1)], { kindOf }).ops.length, 2, 'the page draws a thing with an origin at its size');
  assert.equal(paintedOps([brought, own, size(1), size(2)], { kindOf }).code, 'set.size', 'one placed here has no size of its own');
  assert.equal(paintedOps([brought, size('a-1')], { kindOf }).code, 'set.size', 'nor does one that stands there already');
});
