// soulsimulation/soulsimulation#11583: a thing put in the air over the open ground, with nothing that holds it, is said in the
// answer with its height and the command that stands it there; one that something may hold says nothing.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { commandPrefix } from '../cli/help-text.mjs';
import { inAir, withInAir } from './in-air.mjs';

const S = '4d'.repeat(16), id = (n) => `${S}-${n}`, M = 1e6, Q = 2 ** 30, G = id(1);
const box = (w, h, d) => ({ geometry: { bounds_mm: [w, h, d] } });
const kinds = { 'eden:chair': box(440, 915, 418), 'eden:table': box(1200, 735, 800), 'eden:house': box(8000, 6000, 6000), 'eden:duck': { roams: {}, ...box(400, 500, 400) }, 'eden:tray': box(400, 30, 300),
  'eden:hill': { owner: 'place', ...box(200_000, 40_000, 200_000) }, 'eden:lawn': { owner: 'thing', ...box(6000, 100, 6000) }, 'eden:woodland': { owner: 'thing', ...box(10_000, 8000, 10_000) } };
const node = (n, kind, at, more = {}) => ({ id: id(n), parent: G, kind, pose: { at: at.map((v) => v * M), orientation: [Q, 0, 0, 0] }, fields: {}, ...more });
/** The ground rises by 1 m for each 10 m of x east of 100. */
const lift = (x) => (Math.abs(x) > 500 * M ? null : Math.max(0, (x - 100 * M) / 10));
const read = (ops, things = [], more = {}) => inAir(ops, { ground: G, lift, entryOf: (k) => kinds[k], rowOf: (k) => { const n = things.find((t) => t.id === k); return n && { parent: n.parent, kind: n.kind, fields: n.fields, pos: n.pose.at, rot: n.pose.orientation }; }, things: () => things, waters: () => [], ...more });
const place = (at, o = {}) => ({ op: 'place', name: 7, in: G, kind: 'eden:chair', at: at.map((v) => v * M), ...o });
const move = (n, at, o = {}) => ({ op: 'move', node: id(n), at: at.map((v) => v * M), ...o });

test('#11583: a chair 3 m in the air is told with its height; on the ground, or on a slope, it is not', () => {
  assert.deepEqual(read([place([30, 3, -74])]), { things: [{ name: 7, metres: 3, at: [30, -74] }], more: 0 });
  assert.deepEqual(read([move(5, [30, 3, -74])], [node(5, 'eden:chair', [0, 0, 0])]).things, [{ id: id(5), metres: 3, at: [30, -74] }]);
  const quiet = (...ops) => assert.deepEqual(read(ops).things, []);
  quiet(place([30, 0, -74]));
  quiet(place([30, 0.25, -74]));                               // a step's height: a plinth, a kerb, a doubt
  quiet(place([130, 3, 0]));                                   // on the slope there
  quiet(place([30, 3, 0], { support: { node: G } }), place([30, 3, 0], { slot: 2 }), place([30, 3, 0], { in: id(9) }));
  quiet(place([30, 3, 0], { kind: 'eden:duck' }));             // goes about by itself
  quiet(place([30, 3, 0], { kind: 'mine:unknown' }));          // of a kind nobody here holds: how low it reaches is not known
  quiet(place([30, 3, 0], { orientation: [Q / 2, Q / 2, Q / 2, Q / 2] })); // laid so on purpose
  quiet(place([600, 3, 0]));                                   // off the ground
  quiet(place([30, 3, 0]), { op: 'set', node: G, field: 25, value: [] });  // with the ground itself
});

test('#11583: nothing is said of one that something may hold, in the world or in the same edit', () => {
  const at = [30, 0.735, 0], told = (things, ops = [place(at)], more) => read(ops, things, more).things.length;
  assert.equal(told([]), 1);
  assert.equal(told([node(5, 'eden:table', [30, 0, 0])]), 0, 'on a table');
  assert.equal(told([node(5, 'eden:table', [40, 0, 0])]), 1, 'beside one 10 m off');
  assert.equal(told([node(5, 'eden:house', [25, 0, 0])], [place([29.3, 3, 0])]), 0, 'at a house\'s wall');
  assert.equal(told([node(5, 'eden:house', [25, 0, 0])], [place([29.3, 9, 0])]), 1, 'over its roof');
  assert.equal(told([node(5, 'own:thing', [32, 0, 0])]), 0, 'near something whose shape is not known');
  assert.equal(told([node(5, 'souls:body', [30, 0, 0], { soul: id(77) })]), 1, 'a Soul below it is no table');
  assert.equal(told([node(5, 'eden:deck', [30, 0, 0], { fields: { 14: [[735, [[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]]]] } })]), 0, 'on a deck');
  assert.equal(told([node(6, 'eden:house', [25, 0, 0]), node(5, 'own:thing', [5, 3, 0], { parent: id(6) })]), 0, 'something unknown in a house');
  assert.equal(told([], [place([30, 0, 0], { kind: 'eden:table', name: 1 }), place(at)]), 0, 'on a table of the same edit');
  assert.equal(told([], [place([30, 0, 0], { kind: 'eden:tray', name: 1 }), place([0, 0, 0], { in: 1, name: 2 }), place(at)]), 0, 'near one the same edit puts things in');
  assert.equal(told([node(5, 'eden:table', [30, 0, 0])], [move(5, [60, 0, 0]), place(at)]), 1, 'the table goes away in the same edit');
  assert.equal(told([], [place(at)], { waters: () => [{ 18: 700, 11: [[20_000, -9000], [40_000, -9000], [40_000, 9000], [20_000, 9000]] }] }), 0, 'over a water, where a boat lies');
});

test('#11583: the land is no thing that holds one; what is drawn over ground reaches as high as its kind, inside its outline or along its line', () => {
  const ring = [[0, -20_000], [60_000, -20_000], [60_000, 20_000], [0, 20_000]], at = (y, thing) => read([place([30, y, 0])], [thing]).things.length;
  assert.equal(at(3, node(5, 'eden:hill', [0, 0, 0])), 1, 'a hill, whose size is no box');
  assert.equal(at(3, node(5, 'eden:lawn', [0, 0, 0], { fields: { 11: ring } })), 1, 'over a lawn');
  assert.deepEqual([3, 9].map((y) => at(y, node(5, 'eden:woodland', [0, 0, 0], { fields: { 11: ring } }))), [0, 1], 'among trees, and over them');
  assert.deepEqual([0, 10].map((z) => read([place([30, 3, z])], [node(5, 'eden:woodland', [0, 0, 0], { fields: { 16: [[0, 0], [60_000, 0]], 17: 2000 } })]).things.length), [0, 1], 'by a row of trees, and 10 m from it');
});

test('#11583: what hung there already is moved without a word; what stood on something is told', () => {
  const things = [node(5, 'eden:chair', [0, 3, 0]), node(6, 'eden:table', [20, 0, 0]), node(7, 'eden:chair', [20, 0.735, 0]), node(8, 'eden:tray', [0, 0.5, 0], { parent: id(5) })];
  assert.deepEqual(read([move(5, [30, 3, 0])], things).things, []);
  assert.deepEqual(read([move(7, [23, 0.735, 0])], things).things, [{ id: id(7), metres: 0.74, at: [23, 0] }]);
});

test('#11583: four are named and all counted, in one sentence', () => {
  const { things, more } = read(Array.from({ length: 9 }, (_, k) => place([30 + 5 * k, 2, 0], { name: k + 1 })));
  assert.deepEqual([things.length, more], [4, 5]);
  const said = withInAir({ ok: true, warning: 'it was so', in_air: things.map((t, k) => ({ ...t, id: id(50 + k) })), in_air_more: more }, 'ada');
  assert.equal(said.in_air[1].fix, `${commandPrefix()} god move ${id(51)} --at 35,0 --creator ada`);
  assert.equal(said.in_air[1].name, undefined);
  assert.equal(said.warning, `it was so. 9 things hang in the air and nothing holds them, the first 2.0 m over the ground at 30,0; \`${commandPrefix()} god move ${id(50)} --at 30,0 --creator ada\` stands it there`);
  assert.equal(withInAir({ ok: true, in_air: [things[0]] }).warning, 'it hangs in the air and nothing holds it, 2.0 m over the ground at 30,0; --at 30,0 stands it there', 'a check placed nothing');
  assert.deepEqual(withInAir({ ok: true }), { ok: true });
});
