// soulsimulation/soulsimulation#11484: `define ... --instead <id>`: what the one edit holds and what its answer says. No
// world, no daemon: the batches are read as they are sent (the real world: under-ground.world.test.mjs).
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { definedInstead } from './define-instead.mjs';
import { definitionOf, requestOf } from './souls-god.mjs';

const Q = 2 ** 30, FLAT = [Q, 0, 0, 0], KIT = (h) => JSON.stringify({ name: 'dish', shapes: [{ kind: 'cyl', at: [0, h / 2, 0], r: 1, h, tint: 'base' }], palette: { base: '#aabbcc' } });
const ENTRY = definitionOf('define-kit', [KIT(1), '--ns', 'mine']).entry, entry = typeof ENTRY === 'string' ? ENTRY : JSON.stringify(ENTRY), record = JSON.parse(entry);
/** The definition of the old one in the world, `y` mm high. */
const box = (y) => ({ kind: 'mine:dish', geometry: { solids_mm: [[0, 0, 1000, 1000, 0, 0, y]] } }), defined = (y) => thing('0-9', 'souls:kind@1', '1-1', at(0, 0, 0), { 1: OLD, 2: { hex: Buffer.from(JSON.stringify(box(y))).toString('hex') } });
const OLD = 'mine:dish@1220aa', at = (x, y, z, more = {}) => ({ at: [x * 1e6, y * 1e6, z * 1e6], orientation: FLAT, support: { which: 0 }, ...more });
const thing = (id, kind, parent, pose, fields = {}, more = {}) => ({ id, kind, parent, fields, pose, ...more });
const GROUND = { id: '1-1', kind: 'eden:ground@1', parent: null, fields: {} };
/** `definedInstead` on `nodes`, the world's answers given by `say(ops, k)` (taken, when it says none). */
async function run(id, nodes, { say = () => undefined, under, world } = {}) {
  const sent = [], ask = async (r) => {
    sent.push(r);
    const names = Object.fromEntries(r.ops.filter((o) => o.name).map((o) => [o.name, `9-${o.name}`]));
    return say(r.ops, sent.length) ?? { ok: true, names, defines: ['mine:dish@1220bb'] };
  };
  const said = await definedInstead(id, entry, { ask, world: world ?? (async () => ({ at: 7, nodes: [GROUND, ...nodes], words: {} })), under });
  return { said, sent };
}
const short = (ops) => ops.map((o) => [o.op, o.op === 'remove' ? o.node : o.op === 'define' ? o.name : `${o.name}:${typeof o.kind === 'object' ? 'new' : o.kind.split('@')[0]} in ${o.in}`]);

test('one edit: the kind, the old out, the new at its spot as it stood, with its words, state and colour', async () => {
  const pose = at(3, 0.5, -4, { orientation: [759250125, 0, 759250125, 0], support: { which: 1, node: '1-1', height: '500000' } });
  const { said, sent } = await run('1-7', [thing('1-7', OLD, '1-1', pose, { 4: 'The dish', 23: 1500000, 143: 5, 145: [['tint:whole', 255], ['part:base', 1], ['part:mast', 2]] })], { under: { claim: '12', build: 'b', step: 's' } });
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].op, sent[0].at, sent[0].claim, sent[0].build, sent[0].step], ['edit', 7, '12', 'b', 's'], 'an edit of the world as the export has it');
  const [define, remove, place] = sent[0].ops;
  assert.deepEqual([define, remove], [{ op: 'define', name: 1, entry }, { op: 'remove', node: '1-7' }]);
  assert.deepEqual([place.name, place.kind, place.in, place.atUm, place.support], [2, { defined: 1 }, '1-1', [3e6, 5e5, -4e6], { which: 1, node: '1-1', height: 500000 }]);
  assert.ok(place.orientation.every((v, k) => Math.abs(v - pose.orientation[k]) < 8), 'as it faced');
  assert.deepEqual(place.fields, { 4: 'The dish', 143: 5, 145: [['tint:whole', 255], ['part:base', 1]] });
  assert.deepEqual([said.ok, said.now, said.replaced, said.not_kept], [true, '9-2', { '1-7': '9-2' }, ['its size', 'a colour of a part the new one has not']]);
  assert.match(said.says, /^mine:dish stands where 1-7 stood, as 9-2; one undo/);
  assert.equal(said.stayed, undefined);
});

test('all of its revision change with it; one of another revision, and one of another kind, stay', async () => {
  const nodes = [thing('1-7', OLD, '1-1', at(0, 0, 0)), thing('1-8', OLD, '1-1', at(5, 0, 0)), thing('1-9', 'mine:dish@1220cc', '1-1', at(9, 0, 0)), thing('1-10', 'eden:bench@1', '1-1', at(12, 0, 0))];
  const { said, sent } = await run('1-7', nodes);
  assert.deepEqual(short(sent[0].ops), [['define', 1], ['remove', '1-7'], ['place', '2:new in 1-1'], ['remove', '1-8'], ['place', '3:new in 1-1']]);
  assert.deepEqual([said.replaced, said.stayed], [{ '1-7': '9-2', '1-8': '9-3' }, [{ id: '1-9', why: 'of another revision' }]]);
  assert.match(said.says, /and 1 more of it changed too/);
  const other = await run('1-10', [...nodes, thing('1-11', 'eden:bench@1', '1-1', at(15, 0, 0), { 23: 2 })]);
  assert.deepEqual(short(other.sent[0].ops), [['define', 1], ['remove', '1-10'], ['place', '2:new in 1-1']], 'a bench made a dish: that bench alone');
});

test('what is in it goes into the new one at its spot, however deep, under a new id', async () => {
  const nodes = [thing('1-7', OLD, '1-1', at(0, 0, 0)), thing('1-20', 'eden:tray@1', '1-7', at(0.2, 1, 0, { support: { which: 1, node: '1-7', height: 0 } }), { 4: 'Tray', 23: 900000 }), thing('1-21', 'eden:cup@1', '1-20', at(0, 0.03, 0))];
  const { said, sent } = await run('1-7', [...nodes, defined(1000)]);
  assert.deepEqual(short(sent[0].ops), [['define', 1], ['remove', '1-7'], ['place', '2:new in 1-1'], ['place', '3:eden:tray in 2'], ['place', '4:eden:cup in 3']]);
  const tray = sent[0].ops[3];
  assert.deepEqual([tray.atUm, tray.support, tray.fields], [[2e5, 1e6, 0], undefined, { 4: 'Tray' }], 'what it stood on is gone');
  assert.deepEqual(said.not_kept, ['its size']);
  assert.deepEqual(said.contents, { '1-20': '9-3', '1-21': '9-4' });
  assert.equal(said.off_top, undefined, 'the new one is 1 m high too');
});

test('what is in it is set on the new top, higher or lower; what stood on it beside it and is over it or sunk in it is named', async () => {
  const on = { support: { which: 1, node: '1-7', height: 0 } };
  const nodes = [thing('1-7', OLD, '1-1', at(10, 0, 0)), thing('1-20', 'eden:cup@1', '1-7', at(0, 2, 0)), thing('1-21', 'eden:cup@1', '1-1', at(10.3, 2, 0, on)), thing('1-22', 'eden:cup@1', '1-1', at(14, 2, 0))];
  const { said, sent } = await run('1-7', [...nodes, defined(2000)]);
  assert.deepEqual([said.off_top, sent[0].ops[3].atUm], [['1-21'], [0, 1e6, 0]]);
  assert.ok(!sent[0].ops.some((o) => o.node === '1-21'), 'what stands on it beside it is not touched');
  const low = [thing('1-7', OLD, '1-1', at(10, 0, 0)), thing('1-20', 'eden:cup@1', '1-7', at(0, 0.9, 0)), thing('1-21', 'eden:cup@1', '1-1', at(10.3, 0.9, 0, on))], up = await run('1-7', [...low, defined(900)]);
  assert.deepEqual([up.said.off_top, up.sent[0].ops[3].atUm], [['1-21'], [0, 1e6, 0]], '10 cm lower than the new top: sunk in it');
  assert.equal((await run('1-7', [...low.map((n) => (n.id === '1-7' ? n : { ...n, pose: { ...n.pose, at: [n.pose.at[0], 1e6, 0] } })), defined(1000)])).said.off_top, undefined, 'as high as before: nothing to say');
});

test('one that stands on another of them, both changed: put again on no thing that is gone', async () => {
  const { sent } = await run('1-7', [thing('1-7', OLD, '1-1', at(0, 0, 0)), thing('1-8', OLD, '1-1', at(0, 1, 0, { support: { which: 1, node: '1-7', height: 0 } })), defined(1000)]);
  assert.deepEqual([sent[0].ops[4].atUm, sent[0].ops[4].support], [[0, 1e6, 0], undefined]);
});

test('how worn and overgrown it is stays with the thing', async () => {
  const { said, sent } = await run('1-7', [thing('1-7', OLD, '1-1', at(0, 0, 0), { 175: [40, 60] }), defined(1000)]);
  assert.deepEqual([said.ok, sent[0].ops[2].fields[175], said.not_kept], [true, [40, 60], undefined]);
});

test('something changed since the export: read and planned again, never placed twice; what it did by itself is said', async () => {
  const table = thing('1-7', OLD, '1-1', at(0, 0, 0), { 114: { map: [[3, 1]] } }), cup = thing('1-20', 'eden:cup@1', '1-7', at(0, 1, 0)), reads = [[table, cup], [table]];
  let k = 0;
  const world = async () => ({ at: 7 + k, nodes: [GROUND, ...reads[Math.min(k++, 1)]], words: {} }), stale = { ok: false, code: 'edit.stale', op: 1, detail: '1-7 changed after version 7' };
  const { said, sent } = await run('1-7', [], { world, say: (ops, n) => (n === 1 ? stale : undefined) });
  assert.deepEqual([sent.map((r) => r.at), short(sent[1].ops)], [[7, 8], [['define', 1], ['remove', '1-7'], ['place', '2:new in 1-1']]]);
  assert.deepEqual([said.ok, said.contents, said.not_kept], [true, undefined, ['its stops']]);
  k = 0;
  const never = await run('1-7', [], { world, say: () => stale });
  assert.deepEqual([never.sent.length, never.said.code], [3, 'edit.stale']);
});

test('a room in it: refused with nothing sent; in another of its kind: that one stays', async () => {
  const room = (p) => thing(`${p}0`, 'eden:room@1', p, at(0, 0, 0)), pair = [thing('1-7', OLD, '1-1', at(0, 0, 0)), thing('1-8', OLD, '1-1', at(5, 0, 0))];
  const no = await run('1-7', [...pair, room('1-7')]);
  assert.deepEqual([no.said.ok, no.said.code, no.sent.length], [false, 'move.has-contents', 0]);
  const { said } = await run('1-7', [...pair, room('1-8')]);
  assert.deepEqual([said.replaced, said.stayed], [{ '1-7': '9-2' }, [{ id: '1-8', why: 'holds eden:room, which cannot be put into the new one' }]]);
  for (const [id, code] of [['1-99', 'edit.node-missing'], ['1-1', 'select.replace-shape']]) assert.equal((await run(id, pair)).said.code, code);
});

test('another of its kind the world refuses stays and is said; the thing itself refused changes nothing', async () => {
  const pair = [thing('1-7', OLD, '1-1', at(0, 0, 0)), thing('1-8', OLD, '1-1', at(5, 0, 0)), thing('1-9', OLD, '1-1', at(9, 0, 0))];
  const seat = (id) => (ops) => { const op = ops.findIndex((o) => o.node === id); return op < 0 ? undefined : { ok: false, code: 'edit.body-support-changed', op, detail: 'a Soul sits on it' }; };
  const { said, sent } = await run('1-7', pair, { say: seat('1-8') });
  assert.equal(sent.length, 2);
  assert.deepEqual([said.ok, said.replaced, said.stayed], [true, { '1-7': '9-2', '1-9': '9-3' }, [{ id: '1-8', why: 'the world refused it: a Soul sits on it' }]]);
  // many refused: the thing itself is done all the same
  const row = Array.from({ length: 20 }, (_, k) => thing(`2-${k}`, OLD, '1-1', at(k * 3, 0, 0))), sat = (ops) => { const op = ops.findIndex((o) => o.op === 'remove' && Number(o.node.slice(2)) >= 8); return op < 0 ? undefined : { ok: false, code: 'edit.in-use', op, detail: 'a Soul sits on it' }; };
  const some = await run('2-0', row, { say: sat });
  assert.deepEqual([some.sent.length, some.said.ok, some.said.replaced, some.said.stayed.length + some.said.stayed_more], [9, true, { '2-0': '9-2' }, 19]);
  const no = await run('1-7', pair, { say: seat('1-7') });
  assert.deepEqual([no.sent.length, no.said.ok, no.said.code], [1, false, 'edit.body-support-changed']);
  assert.match(no.said.detail, /a Soul sits on it\. Nothing changed/);
  const lost = { ok: false, code: 'edit.unanswered', sent: true, detail: 'no answer' };
  assert.equal((await run('1-7', pair, { say: () => lost })).said, lost, 'nobody knows whether it went in: said as it came');
});

test('a record the world has already goes in by its full name; the very one that stands there changes nothing', async () => {
  const has = (full) => (ops) => (ops[0].op === 'define' ? { ok: false, code: 'kind.collision', op: 0, detail: `${full} is defined already: place it by that name` } : undefined);
  const { said, sent } = await run('1-7', [thing('1-7', OLD, '1-1', at(0, 0, 0))], { say: has('mine:dish@1220bb') });
  assert.deepEqual([said.ok, short(sent[1].ops), sent[1].ops[1].kind], [true, [['remove', '1-7'], ['place', '2:mine:dish in 1-1']], 'mine:dish@1220bb']);
  const same = await run('1-7', [thing('1-7', OLD, '1-1', at(0, 0, 0))], { say: has(OLD) });
  assert.deepEqual([same.said.ok, same.said.sent, same.sent.length], [true, false, 1]);
  const sat = await run('1-7', [thing('1-7', OLD, '1-1', at(0, 0, 0))], { say: (ops) => has('mine:dish@1220bb')(ops) ?? { ok: false, code: 'edit.in-use', op: 0, detail: 'a Soul sits on it' } });
  assert.match(sat.said.detail, /stands as it was$/, 'the kind was there before, and is');
});

test('what is past one edit stays; a place that goes with it, a kind that makes the old one: said', async () => {
  const many = Array.from({ length: 150 }, (_, k) => thing(`2-${k}`, OLD, '1-1', at(k * 3, 0, 0))), hex = Buffer.from(`{"kind":"mine:shop","make":"${OLD}"}`).toString('hex');
  const { said, sent } = await run('2-0', [...many, thing('3-1', 'eden:place@1', '1-1', at(0, 0, 0), { 107: [{ id: '2-0' }] }), thing('3-2', 'souls:kind@1', '1-1', at(0, 0, 0), { 1: 'mine:shop@1220dd', 2: { hex } })]);
  assert.ok(sent[0].ops.length <= 240);
  assert.equal(Object.keys(said.replaced).length + said.stayed.length + said.stayed_more, 150);
  assert.deepEqual([said.went_with_it, said.still_make_the_old], [['3-1'], ['mine:shop']]);
});

test('--instead takes an id alone, for define and define-kit', () => {
  const r = requestOf(['define-kit', KIT(2), '--ns', 'mine', '--instead', '1-7']);
  assert.deepEqual([r.req.ops.length, r.put.where], [1, { instead: '1-7' }]);
  for (const more of [['--place'], ['--at', '1,2'], ['--near', '1-3'], ['--facing', 'n']]) assert.throws(() => requestOf(['define-kit', KIT(2), '--ns', 'mine', '--instead', '1-7', ...more]), (e) => /--instead <id> alone/.test(e.message));
});
