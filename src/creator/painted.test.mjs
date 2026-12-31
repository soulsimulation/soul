// `recolor --part`: a part the page does not paint is refused with the ones it does, before anything is sent.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { byParts, colours, houseParts, paintedOps, partsOf } from './painted.mjs';
import { F_TINT, WHOLE } from './recolor.mjs';
import { varyOps } from './vary.mjs';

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

test('soulsimulation/soulsimulation#12090: a house takes its colours by part from 0.206 on, and a red cottage is one with red walls', () => {
  const now = (kind, value, more) => on(kind, value, { release: '0.206.0@1220ab', ...more });
  assert.deepEqual(['0.205.9', '0.206.0@1220ab', '1.0', undefined, 'x'].map(byParts), [false, true, true, null, null]);
  for (const name of [WHOLE, 'part:walls', 'part:wall', 'part:outer-walls']) assert.deepEqual(now('eden:cottage@5', [[name, 5]]), { ops: set([['part:outer-walls', 5]]), tint: [['part:outer-walls', 5]] }, name);
  assert.deepEqual(now('eden:cottage', [['part:frames', 5], ['part:floors', 6], ['part:roof', 7], ['part:shutter', 8]]).ops, set([['part:floor', 6], ['part:roof', 7], ['part:shutters', 8], ['part:trim', 5]]));
  // all of it, frames and floors too, when that is said; a storey by its name goes on as it was
  assert.deepEqual(now('eden:cottage', [['part:all', 5]]).ops, set([[WHOLE, 5]]));
  assert.deepEqual(now('eden:house', [['part:level-1', 5]]).ops, set([['part:level-1', 5]]));
  // a colour from before on the whole or a storey would mix into the new walls: it makes room for them, the roof's stays
  const was = [[WHOLE, 1], ['part:level-0', 2], ['part:roof', 3]];
  assert.deepEqual(now('eden:cottage', [...was, ['part:walls', 5]], { heldOf: () => was }).ops, set([['part:outer-walls', 5], ['part:roof', 3]]));
  assert.deepEqual(now('eden:cottage', [...was, ['part:trim', 5]], { heldOf: () => was }).ops, set([...was, ['part:trim', 5]]));
  // one plain colour after another: the last is the one, over storeys coloured before too, and `all` leaves nothing of what was
  const then = (had, rows) => now('eden:cottage', [...had, ...rows].sort((a, b) => (a[0] === WHOLE ? -1 : b[0] === WHOLE ? 1 : a[0] < b[0] ? -1 : 1)), { heldOf: () => had }).ops[0].value;
  assert.deepEqual(then([['part:outer-walls', 1]], [[WHOLE, 5]]), [['part:outer-walls', 5]]);
  assert.deepEqual(then([['part:level-0', 1], ['part:roof', 3]], [[WHOLE, 5]]), [['part:outer-walls', 5], ['part:roof', 3]]);
  assert.deepEqual(then([['part:outer-walls', 1], ['part:trim', 2], ['part:level-0', 4]], [['part:all', 5]]), [[WHOLE, 5]]);
  assert.deepEqual(then([[WHOLE, 1]], [['part:roof', 5]]), [[WHOLE, 1], ['part:roof', 5]], 'the page keeps the whole off a part named');
  // what a kind has not is refused with what it has; a door is a thing of its own; what is no house is as it was
  assert.deepEqual([now('eden:pavilion', [['part:shutters', 5]]).code, now('eden:pavilion', [['part:shutters', 5]]).names], ['recolor.no-part', ['floor', 'roof', 'trim', 'base', 'level-0']]);
  assert.match(now('eden:cottage', [['part:door', 5]]).detail, /things of their own: select --kind eden:door --in a-1 --recolor/);
  assert.deepEqual(now('eden:bench', [[WHOLE, 5]], { entryOf: () => null }).ops, set([[WHOLE, 5]]));
  assert.deepEqual([houseParts('eden:stair_flight'), houseParts('eden:crate')], [[], []]);
});

test('soulsimulation/soulsimulation#12090: on a page from before, a house is painted as one, and that is said', () => {
  const before = (value) => on('eden:cottage', value, { release: '0.205.0@1220ab' });
  const whole = before([[WHOLE, 5]]);
  assert.deepEqual(whole.ops, set([[WHOLE, 5]]));
  assert.match(whole.plainer, /^This world runs release 0\.205\.0; .*its frames, roof and floors take the colour too\. From 0\.206 on/);
  const no = before([['part:frames', 5]]);
  assert.deepEqual([no.code, no.names], ['recolor.no-part', ['walls', 'level-0', 'roof', 'slab-1']]);
  assert.match(no.detail, /takes a colour on trim from release 0\.206 on, and this world runs 0\.205\.0, .*nothing changed$/);
  assert.deepEqual(before([['part:walls', 5]]), { ops: set([['part:level-0', 5]]), tint: [['part:level-0', 5]] });
  // a world that does not say its release may have any page: it is sent, and what an older one shows is said
  const any = on('eden:cottage', [['part:trim', 5]]);
  assert.deepEqual(any.ops, set([['part:trim', 5]]));
  assert.match(any.plainer, /^This world did not say its release: .*shows no change/);
  assert.match(on('eden:cottage', [[WHOLE, 5]]).plainer, /did not say/);
  assert.equal(on('eden:crate', [[WHOLE, 5]]).plainer, undefined, 'only of a house');
});

test('soulsimulation/soulsimulation#12090: the world is asked for its release only when something gets a colour', () => {
  for (const req of [{ ops: set([[WHOLE, 5]]) }, { ops: [{ op: 'place', kind: 'eden:cottage', colour: 'red' }] }, { world: { verb: 'select', recolor: '#ff0000' } }, { world: { verb: 'select', colors: '#1,#2' } }, { world: { verb: 'select', shade: '0.5..0.8' } }, { world: { verb: 'place', colour: [[null, '#ff0000']] } }]) assert.equal(colours(req), true, JSON.stringify(req));
  for (const req of [{ op: 'describe' }, { ops: [{ op: 'move', node: 'a-1' }, { op: 'set', node: 'a-1', field: 28, value: 1 }] }, { world: { verb: 'select', by: '1,0' } }]) assert.equal(colours(req), false, JSON.stringify(req));
});

test('soulsimulation/soulsimulation#12090: a shade lies over a house as it is, its named parts with it, and does not paint its walls grey', () => {
  const shaded = (value, more) => paintedOps([{ ...set(value)[0], shade: 0.5 }], { kindOf: () => 'eden:shop', release: '0.206.0', ...more }).ops;
  assert.deepEqual(shaded([]), set([[WHOLE, 0x808080]]), 'yellow walls are a darker yellow');
  // the page draws a part named in exactly its colour: that is made darker itself
  const held = [[WHOLE, 0x808080], ['part:outer-walls', 0xb02020], ['part:level-0', 0xffffff]];
  assert.deepEqual(shaded(held, { heldOf: () => held }), set([[WHOLE, 0x404040], ['part:level-0', 0xffffff], ['part:outer-walls', 0x581010]]));
  // a colour and a shade in one: the new walls, darker
  assert.deepEqual(shaded([[WHOLE, 0xb02020]]), set([[WHOLE, 0x808080], ['part:outer-walls', 0x581010]]));
  assert.deepEqual(shaded([], { release: '0.205.0' }), set([[WHOLE, 0x808080]]), 'and so on an older page');
  const nodes = [{ id: 's', kind: 'eden:shop@1', parent: 'g', pose: { at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0] }, fields: {} }, { id: 'c', kind: 'eden:crate@1', parent: 'g', pose: { at: [9e6, 0, 0], orientation: [2 ** 30, 0, 0, 0] }, fields: {} }];
  const { ops } = varyOps(nodes, ['s', 'c'], { shade: '0.5' }), made = paintedOps(ops, { kindOf: (id) => nodes.find((n) => n.id === id).kind, release: '0.206.0' }).ops;
  assert.deepEqual(made.map((o) => [o.node, o.value, 'shade' in o]), [['s', [[WHOLE, 0x808080]], false], ['c', [[WHOLE, 0x808080]], false]]);
  assert.deepEqual(paintedOps([null, ...set([[WHOLE, 5]])], { kindOf: () => 'eden:crate' }).ops, [null, ...set([[WHOLE, 5]])], 'what reads as no edit is the world\'s to answer');
});
