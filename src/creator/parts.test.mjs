// K15 (#6065): a labelled part's batch, made on a copy's export with no world (parts.mjs). The world run is
// parts.world.test.mjs.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asOf, boxOf, partOps, partVerbOf, standOf } from './parts.mjs';
import { requestOf } from './souls-god.mjs';
import { withRiders } from './places.mjs';
import { offersOf } from '../check/offers.mjs';
import { chainOf, find, partAway } from '../find/find.mjs';
import { checkRows } from './names.mjs';

const nodes = [
  { id: 'aa-0', kind: 'souls:place', parent: null },
  { id: 'aa-1', kind: 'eden:ground@g', parent: 'aa-0', pose: { at: [0, 0, 0] } },
  { id: 'aa-2', kind: 'eden:hall@h', parent: 'aa-1', pose: { at: [10e6, 0, 0] } },
  { id: 'aa-3', kind: 'eden:floor@f', parent: 'aa-2', pose: { at: [0, 0, 0] }, fields: { 5: 0 } },
  { id: 'aa-4', kind: 'eden:chair@c', parent: 'aa-3', pose: { at: [1e6, 0, 1e6] } },
];
// A Soul standing on the hall's floor, turned a quarter (a quaternion [w, x, y, z] about y), and one seated.
const q = Math.SQRT1_2;
const rows = [
  { id: 'aa-9', soul: 's_ab', name: 'Ada', parent: 'aa-3', pos: [2e6, 0, 3e6], rot: [q, 0, q, 0] },
  { id: 'aa-10', soul: 's_cd', name: 'Bo', parent: 'aa-4', pos: [0, 450e3, 0] },
];
const entries = {
  'eden:television': { kind: 'eden:television', forms: { switch_on: {} } },
  'eden:chair': { kind: 'eden:chair', slots: { 1: { admits: 'body', posture: 'sit' } } },
  'eden:swap_shelf': { kind: 'eden:swap_shelf', slots: { shelf: { admits: 'thing', most: 3, at_mm: [0, 1015, -10] } } },
};

test('label reads its words; the god command sends it as a world verb', () => {
  assert.deepEqual(partVerbOf('label', ['Cinema screen', '--here', 'Ada', '--box', '8,4,0.2', '--ahead', '6', '--alias', 'big screen', '--alias', 'the screen', '--as', 'eden:television']),
    { verb: 'label', here: 'Ada', box: '8,4,0.2', ahead: '6', as: 'eden:television', aliases: ['big screen', 'the screen'], name: 'Cinema screen' });
  for (const bad of [[], ['a', 'b'], ['--here', 'Ada']]) assert.throws(() => partVerbOf('label', bad), (e) => e.code === 'usage', bad.join(' '));
  assert.deepEqual(requestOf(['label', 'Screen', '--at', '1,0,2', '--in', 'aa-3']).req, { op: 'edit', world: { verb: 'label', at: '1,0,2', in: 'aa-3', name: 'Screen' } });
  assert.equal(requestOf(['check', 'label', 'Screen', '--at', '1,0,2', '--in', 'aa-3']).req.op, 'check');
});

test('where one stands: a Soul on its floor, facing its way, or coordinates on a floor, a room or the ground', () => {
  assert.deepEqual(standOf({ here: 'Ada' }, { nodes, rows }), { in: 'aa-3', at: [2000, 0, 3000], yaw: 90_000 });
  assert.deepEqual(standOf({ here: 's_ab' }, { nodes, rows }).in, 'aa-3');
  assert.equal(standOf({ here: 'Bo' }, { nodes, rows }).code, 'label.not-standing');
  assert.equal(standOf({ here: 'Cy' }, { nodes, rows }).code, 'label.no-soul');
  assert.deepEqual(standOf({ at: '1,0,-2.5', in: 'aa-3', yaw: String(-Math.PI / 2) }, { nodes }), { in: 'aa-3', at: [1000, 0, -2500], yaw: 270_000 });
  assert.equal(standOf({ at: '1,0,2', in: 'aa-4' }, { nodes }).code, 'label.where', 'not on a chair');
  assert.equal(standOf({ at: '1,0,2', in: 'aa-77' }, { nodes }).code, 'label.where');
  for (const w of [{}, { here: 'Ada', at: '1,0,2' }, { at: '1,2', in: 'aa-3' }, { at: '1,0,2' }, { here: 'Ada', yaw: '1' }]) assert.equal(standOf(w, { nodes, rows }).code, 'label.point', JSON.stringify(w));
});

test('the box is in the node frame, ahead of where one stands, resting on the floor; --as never borrows a seat', () => {
  assert.equal(boxOf({}), undefined);
  assert.deepEqual(boxOf({ box: '8,4,0.2', ahead: '6' }), [0, 2000, 6000, 4000, 2000, 100]);
  assert.deepEqual(boxOf({ box: '1,1,1' }), [0, 500, 1000, 500, 500, 500]);
  for (const w of [{ ahead: '2' }, { box: '1,1' }, { box: '0,1,1' }, { box: '1,1,1', ahead: '-1' }]) assert.equal(boxOf(w).code, 'label.box', JSON.stringify(w));
  assert.equal(asOf(undefined, entries), undefined);
  assert.equal(asOf('eden:television@ab12', entries), 'eden:television');
  assert.equal(asOf('eden:chair', entries).code, 'label.seat');
  assert.equal(asOf('eden:fridge', entries).code, 'label.as', 'not a kind of this world');
  assert.equal(asOf('eden:fridge', {}).code, 'label.as', 'no kinds in the home: a seat could not be told, so refused');
  assert.equal(asOf('eden:chair', {}).code, 'label.as', 'nor a chair');
  for (const bad of ['fridge', 'eden:part', 'Eden:TV']) assert.equal(asOf(bad, entries).code, 'label.as', bad);
});

test('a part is one place of eden:part: its words, its box, and what it borrows with no walk box and no slots', () => {
  const out = partOps('eden:part@p', { verb: 'label', name: ' Cinema screen ', at: '2,0,3', in: 'aa-3', yaw: String(Math.PI / 2), box: '8,4,0.2', ahead: '6', aliases: ['big screen', 'big screen'], what: 'Films are shown on it.', as: 'eden:television' }, { nodes, rows, entries });
  assert.deepEqual(out.ops, [{
    op: 'place', name: 1, kind: 'eden:part@p', in: 'aa-3', at: [2000, 0, 3000], yaw: 90_000,
    fields: { 4: { words: 'Cinema screen' }, 101: { words: 'big screen' }, 106: { words: 'Films are shown on it.' }, 108: [0, 2000, 6000, 4000, 2000, 100], 27: 'eden:television', 12: [], 13: [] },
  }]);
  assert.deepEqual(out.part, { in: 'aa-3', at: [2, 0, 3], yaw: 1.57, box: [0, 2, 6, 4, 2, 0.1], as: 'eden:television' });
  assert.equal(partOps('eden:part', { verb: 'label', name: 'Remote', here: 'Ada', as: 'eden:television' }, { nodes, rows, entries }).code, 'label.here-as', 'the world would judge the borrowed bounds over the Soul');
  const plainPart = partOps('eden:part@p', { verb: 'label', name: 'Ticket window', at: '0,0,0', in: 'aa-1' }, { nodes, rows });
  assert.deepEqual(plainPart.ops[0].fields, { 4: { words: 'Ticket window' } }, 'no box, no borrowed kind, no field 12');
  for (const w of [{ name: '' }, { name: 'a\nb' }, { name: 'x'.repeat(121) }, { name: 'ok', aliases: [''] }, { name: 'ok', what: 'x'.repeat(2001) }]) {
    assert.equal(partOps('eden:part', { verb: 'label', at: '0,0,0', in: 'aa-1', ...w }, { nodes }).code, 'label.words', JSON.stringify(w).slice(0, 40));
  }
});

test('a part never has slots: a borrowed shelf is lent its forms, not its shelf; its offers never sit or lie', () => {
  const shelf = partOps('eden:part@p', { verb: 'label', name: 'Swap shelf', at: '0,0,0', in: 'aa-3', as: 'eden:swap_shelf' }, { nodes, entries });
  assert.deepEqual(shelf.ops[0].fields, { 4: { words: 'Swap shelf' }, 27: 'eden:swap_shelf', 12: [], 13: [] });
  // A row whose kind is eden:part leaves out the moves its (borrowed) entry's slots would offer; another kind keeps them.
  const bench = { kind: 'eden:bench', slots: { 1: { posture: 'sit' }, 2: { posture: 'lie' } }, forms: { polish: {} } };
  assert.deepEqual(offersOf('aa-5', bench, { part: true }).map((o) => o.name), ['walk', 'polish']);
  assert.deepEqual(offersOf('aa-5', bench).map((o) => o.name), ['walk', 'sit', 'lie', 'polish']);
});

// #6450: a part of a thing. A long table turned a quarter on the hall's floor, a crate with no stand point, a book in
// the table's slot and a cup in Ada's hand (a body and what it holds are never in an export).
const turned = [Math.round(Math.SQRT1_2 * 2 ** 30), 0, Math.round(Math.SQRT1_2 * 2 ** 30), 0];
const things = [
  ...nodes,
  { id: 'aa-5', kind: 'eden:long_table@t', parent: 'aa-3', pose: { at: [1e6, 0, 4e6], orientation: turned, support: { which: 1, node: 'aa-3', height: 0 } } },
  { id: 'aa-6', kind: 'eden:book@b', parent: 'aa-5', pose: { at: [0, 760e3, 0], slot: 2 } },
  { id: 'aa-8', kind: 'eden:crate@c', parent: 'aa-1', pose: { at: [3e6, 250e3, 0] } },
];
const thingRows = [...rows, { id: 'aa-20', kind: 'eden:cup', parent: 'aa-9' }];
const thingKinds = {
  ...entries,
  'eden:long_table': { kind: 'eden:long_table', geometry: { bounds_mm: [2770, 745, 870] }, points: { top: { role: 'contact', at_mm: [0, 760, 0] }, side: { role: 'stand', at_mm: [0, 0, 850], yaw_mdeg: 180000 } }, card: { parts: [{ name: 'part_end', aka: [] }] }, text: { part_end: 'Window end' } },
  'eden:crate': { kind: 'eden:crate', geometry: { bounds_mm: [1000, 500, 800] } },
};

test('#6450: --on stands the part where one uses the thing, on the floor the thing stands on, facing it', () => {
  assert.deepEqual(partVerbOf('label', ['window end', '--on', 'aa-5', '--at', '1.2,0,0.8', '--use', 'sit with a view']), { verb: 'label', at: '1.2,0,0.8', on: 'aa-5', uses: ['sit with a view'], name: 'window end' });
  assert.deepEqual(requestOf(['label', 'window end', '--on', 'aa-5']).req, { op: 'edit', world: { verb: 'label', on: 'aa-5', name: 'window end' } });
  // Its entry's stand point (850 mm in front, facing it), in the table's turned frame, then in the floor's.
  assert.deepEqual(standOf({ on: 'aa-5' }, { nodes: things, rows: thingRows, entries: thingKinds }), { in: 'aa-3', at: [1850, 0, 4000], yaw: 270_000, on: 'aa-5' });
  // --at in the table's frame (its far end), facing the table's middle.
  const end = standOf({ on: 'aa-5', at: '1.8,0,0' }, { nodes: things, rows: thingRows, entries: thingKinds });
  assert.deepEqual(end, { in: 'aa-3', at: [1000, 0, 2200], yaw: 0, on: 'aa-5' });
  // No stand point: 0.6 m in front of its bounds, on the open ground at the crate's height.
  assert.deepEqual(standOf({ on: 'aa-8' }, { nodes: things, rows: thingRows, entries: thingKinds }), { in: 'aa-1', at: [3000, 250, 1000], yaw: 180_000, on: 'aa-8' });
  assert.deepEqual(standOf({ on: 'aa-8' }, { nodes: things, rows: thingRows }).at, [3000, 250, 600], 'no entry here: 0.6 m in front of where it stands');
  // A thing in a hand or in another thing's slot is refused; so is a floor, a part, a name it does not know, or a way
  // of pointing that goes with --at --in.
  assert.equal(standOf({ on: 'aa-20' }, { nodes: things, rows: thingRows }).code, 'label.held');
  assert.equal(standOf({ on: 'aa-6' }, { nodes: things, rows: thingRows }).code, 'label.held');
  for (const on of ['aa-3', 'aa-1', 'aa-0', 'aa-77']) assert.equal(standOf({ on }, { nodes: things, rows: thingRows }).code, 'label.on', on);
  for (const w of [{ on: 'aa-5', in: 'aa-3' }, { on: 'aa-5', here: 'Ada' }, { on: 'aa-5', yaw: '1' }, { on: 'aa-5', at: '1,2' }]) assert.equal(standOf(w, { nodes: things, rows: thingRows }).code, 'label.point', JSON.stringify(w));
});

test('#6450: the part names its thing in field 107, and says when the kind\'s card names that part already', () => {
  const out = partOps('eden:part@p', { verb: 'label', name: 'window end', on: 'aa-5', uses: ['sit with a view'] }, { nodes: things, rows: thingRows, entries: thingKinds });
  assert.deepEqual(out.ops, [{ op: 'place', name: 1, kind: 'eden:part@p', in: 'aa-3', at: [1850, 0, 4000], yaw: 270_000, fields: { 4: { words: 'window end' }, 109: { words: 'sit with a view' }, 107: [[{ hex: 'aa' }, 5]] } }]);
  assert.equal(out.part.on, 'aa-5');
  assert.match(out.says, /of aa-5.*card names a window end already/);
  assert.doesNotMatch(partOps('eden:part', { verb: 'label', name: 'Leg', on: 'aa-5' }, { nodes: things, rows: thingRows, entries: thingKinds }).says, /card/);
  assert.equal(partOps('eden:part', { verb: 'label', name: 'Rim', on: 'aa-20' }, { nodes: things, rows: thingRows }).code, 'label.held');
});

test('#6450: a part goes with its thing: moved rigidly, removed with it; one under what moves rides by itself', () => {
  const part = { id: 'aa-7', kind: 'eden:part@p', parent: 'aa-3', pose: { at: [1850e3, 0, 4000e3], orientation: [Math.round(Math.cos(3 * Math.PI / 4) * 2 ** 30) * -1, 0, Math.round(Math.sin(3 * Math.PI / 4) * 2 ** 30) * -1, 0], support: { which: 1, node: 'aa-3', height: 0 } }, fields: { 107: [{ id: 'aa-5' }] } };
  const all = [...things, part];
  // Over by 2 m, as move --by writes it: the part the same 2 m, turned as it was.
  const by = withRiders(all, [{ op: 'move', node: 'aa-5', atUm: [3e6, 0, 4e6], orientation: turned }]);
  assert.equal(by.length, 2);
  assert.deepEqual(by[1].atUm, [3850e3, 0, 4000e3]);
  assert.deepEqual(by[1].support, { which: 1, node: 'aa-3', height: 0 });
  assert.equal(by[1].orientation[0], part.pose.orientation[0]);
  // Turned back a quarter about its own middle: the part swings round with it, still facing it.
  const turn = withRiders(all, [{ op: 'move', node: 'aa-5', atUm: [1e6, 0, 4e6], orientation: [2 ** 30, 0, 0, 0] }]);
  assert.deepEqual(turn[1].atUm, [1e6, 0, 4850e3]);
  assert.deepEqual(turn[1].orientation, [0, 0, 2 ** 30, 0]);
  assert.deepEqual(withRiders(all, [{ op: 'remove', node: 'aa-5' }]), [{ op: 'remove', node: 'aa-5' }, { op: 'remove', node: 'aa-7' }]);
  // The hall or its floor: the part is under it already. A part moved in the same batch is left as asked.
  assert.equal(withRiders(all, [{ op: 'move', node: 'aa-2', atUm: [20e6, 0, 0] }]).length, 1);
  assert.equal(withRiders(all, [{ op: 'remove', node: 'aa-3' }]).length, 1);
  assert.equal(withRiders(all, [{ op: 'move', node: 'aa-5', atUm: [3e6, 0, 4e6] }, { op: 'move', node: 'aa-7', atUm: [0, 0, 0] }]).length, 2);
});

test('#6450: a Soul finds a part in its thing, and not once its thing is held, in a slot, gone or carried off', () => {
  const rowsOf = (table, spots = {}) => {
    const map = new Map([['aa-2', { id: 'aa-2', name: 'Cafe', kind: 'eden:hall', scale: 'building', parent: 'aa-1' }]]);
    if (table) map.set('aa-5', table);
    const part = { id: 'aa-7', name: 'window end', kind: 'eden:part', parent: 'aa-3', uses: ['sit with a view'] };
    Object.defineProperty(part, 'of', { value: 'aa-5' });
    map.set('aa-7', part);
    map.set('aa-9', { id: 'aa-9', name: 'Ada', kind: 'eden:body', scale: 'soul', soul: 's_ab', parent: 'aa-3' });
    return { map, spot: (id) => spots[id] ?? null };
  };
  const table = { id: 'aa-5', name: 'long table', kind: 'eden:long_table', scale: 'thing', parent: 'aa-3', up: [{ id: 'aa-2', name: 'Cafe', scale: 'building', by: 'tree' }] };
  const { map } = rowsOf(table);
  assert.deepEqual(chainOf(map, null, map.get('aa-7')).map((u) => [u.name, u.by]), [['long table', 'part'], ['Cafe', 'tree']]);
  const [hit] = find(map, 'window end').found;
  assert.deepEqual([hit.id, hit.in], ['aa-7', 'long table, Cafe']);
  const near = rowsOf(table, { 'aa-5': [1e6, 0, 4e6], 'aa-7': [1.85e6, 0, 4e6] });
  assert.equal(find(near.map, 'window end', { spot: near.spot }).found[0]?.id, 'aa-7', 'by its thing');
  const far = rowsOf(table, { 'aa-5': [11e6, 0, 4e6], 'aa-7': [1.85e6, 0, 4e6] });
  assert.equal(find(far.map, 'window end', { spot: far.spot }).found.length, 0, 'carried 9 m off');
  assert.equal(find(rowsOf({ ...table, parent: 'aa-9' }).map, 'window end').found.length, 0, 'in a hand');
  const slotted = { ...table };
  Object.defineProperty(slotted, 'slot', { value: 1 });
  assert.equal(find(rowsOf(slotted).map, 'window end').found.length, 0, 'in a slot');
  assert.equal(find(rowsOf(null).map, 'window end').found.length, 0, 'gone');
  assert.equal(partAway(map, map.get('aa-2')), false, 'a row that is no part');
  // names check with no file lists a part left behind as advice, never an error; with a file it is not the pass's
  const left = checkRows(far.map, {}, null, { spot: far.spot });
  assert.deepEqual(left.breaks.filter((b) => b.rule === 'part').map((b) => [b.id, Boolean(b.advice), Boolean(b.error)]), [['aa-7', true, false]]);
  assert.equal(left.ok, true);
  assert.equal(checkRows(near.map, {}, null, { spot: near.spot }).breaks.some((b) => b.rule === 'part'), false);
});
