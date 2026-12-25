// Many things lined up, spread or turned by one sentence; a count said before many change; a Soul's own left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrangeOps, straightened, wayOf } from './arrange.mjs';
import { countRefusal, markOf, nodeOfOp, replaceOps, roomsSaid, SELECT_LARGE, soulsOf, spotsOf } from './things.mjs';
import { requestOf, withFix } from './souls-god.mjs';

const turned = (yaw) => [Math.round(Math.cos(yaw / 2) * 2 ** 30), 0, Math.round(Math.sin(yaw / 2) * 2 ** 30), 0];
const at = (x, z, yaw = 0, extra = {}) => ({ frame: null, at: [Math.round(x * 1e6), 0, Math.round(z * 1e6)], orientation: turned(yaw), support: { which: 1, node: 'g', height: 0 }, ...extra });
const bench = (id, x, z, more = {}) => ({ id, kind: 'eden:bench@1', parent: 'g', fields: {}, pose: at(x, z), ...more });
const world = (...more) => [{ id: 'w', kind: 'eden:world@1', parent: null, fields: {} }, { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: { 25: [] } }, ...more];
/** Where the ops leave each thing, metres on the open ground: [x, z, yaw]. */
const after = (nodes, ops) => {
  const by = new Map(ops.map((o) => [o.node, o]));
  const spots = spotsOf(nodes.map((n) => (by.has(n.id) ? { ...n, pose: { ...n.pose, at: by.get(n.id).atUm, orientation: by.get(n.id).orientation } } : n)));
  return (id) => { const s = spots.get(id); return [s.x, s.z, s.yaw].map((v) => Math.round(v * 100) / 100 + 0); };
};

test('--line-up: onto the line that fits them, each at its own place along it, its facing and height kept', () => {
  const nodes = world(bench('a', 0, 0.2), bench('b', 2, -0.2), bench('c', 5, 0.1), bench('d', 9, -0.1));
  const out = arrangeOps(nodes, ['a', 'b', 'c', 'd'], { lineUp: true });
  const s = after(nodes, out.ops);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(s), [[0, 0, 0], [2, 0, 0], [5, 0, 0], [9, 0, 0]], 'nearly along the ground\'s own way: laid along it');
  assert.equal(out.says, 'lined up 4 eden:bench, the farthest moved 0.2 m');
  assert.deepEqual(out.ops[0].support, { which: 1, node: 'g', height: 0 });
  // a row that slants stays slanted
  const slant = world(bench('a', 0, 0), bench('b', 1, 1.1), bench('c', 2, 1.9), bench('d', 3, 3));
  const t = after(slant, arrangeOps(slant, ['a', 'b', 'c', 'd'], { lineUp: true }).ops), [x0, z0] = t('a'), [x3, z3] = t('d');
  for (const id of ['b', 'c']) { const [x, z] = t(id); assert.ok(Math.abs((x3 - x0) * (z - z0) - (z3 - z0) * (x - x0)) < 0.05, `${id} is on the line`); }
});

test('--spread: the first and the last stay, the others as far apart as each other; --gap from the first; --between both ends', () => {
  const nodes = world(bench('a', 0, 0.3), bench('b', 1, 0), bench('c', 2, 0), bench('d', 9, 0.3)), ids = ['d', 'b', 'a', 'c'];
  let s = after(nodes, arrangeOps(nodes, ids, { spread: true }).ops);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((i) => s(i)[0]), [0, 3, 6, 9]);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((i) => s(i)[1]), [0.3, 0, 0, 0.3], 'none is moved off its side of the line');
  s = after(nodes, arrangeOps(nodes, ids, { spread: true, lineUp: true, gap: 2 }).ops);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((i) => s(i)[0]), [0, 2, 4, 6]);
  const out = arrangeOps(nodes, ids, { between: [0, 10, 0, 4] });
  s = after(nodes, out.ops);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((i) => s(i)[0]), [0, 0, 0, 0]);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((i) => s(i)[1]).sort((x, y) => y - x), [10, 8, 6, 4]);
  assert.match(out.says, /^lined up and spread 2 m apart 4 eden:bench, the farthest moved /);
});

test('--face turns each towards a point, in a turned room too; its spot stays', () => {
  const quarter = Math.PI / 2;
  const nodes = world(bench('a', 0, -5), bench('b', 5, 0), { id: 'r', kind: 'eden:room@1', parent: 'g', fields: {}, pose: at(20, 0, quarter) }, { ...bench('c', 0, 3), parent: 'r' });
  const s = after(nodes, arrangeOps(nodes, ['a', 'b', 'c'], { face: [0, 0] }).ops);
  assert.deepEqual(s('a'), [0, -5, 0], 'a thing\'s front is +z');
  assert.deepEqual(s('b'), [5, 0, -1.57]);
  const [x, z, yaw] = s('c'), [x0, z0] = [spotsOf(nodes).get('c').x, spotsOf(nodes).get('c').z];
  assert.deepEqual([x, z], [Math.round(x0 * 100) / 100, Math.round(z0 * 100) / 100 + 0]);
  assert.ok(Math.abs(Math.sin(yaw) - -x0 / Math.hypot(x0, z0)) < 0.01, 'towards the point on the ground, not in its room\'s frame');
});

test('a line in a turned room is laid along the room, and moves are made in the room\'s frame', () => {
  const nodes = world({ id: 'r', kind: 'eden:room@1', parent: 'g', fields: {}, pose: at(20, 0, 0.5) }, ...[[0, 0.1], [2, -0.1], [4, 0]].map(([x, z], k) => ({ ...bench(`t${k}`, x, z), parent: 'r' })));
  const { ops } = arrangeOps(nodes, ['t0', 't1', 't2'], { lineUp: true });
  assert.deepEqual(ops.map((o) => [Math.round(o.atUm[0] / 1e4) / 100, Math.round(o.atUm[2] / 1e4) / 100 + 0]), [[0, 0], [2, 0], [4, 0]]);
});

test('what can\'t be arranged is refused whole, by its name', () => {
  const called = (id) => `bench ${id}`, slotted = { ...bench('s', 1, 0), parent: 'a', pose: at(0, 0, 0, { slot: 2 }) };
  const nodes = world(bench('a', 0, 0), bench('b', 3, 0), slotted);
  const no = arrangeOps(nodes, ['b', 's'], { lineUp: true }, { called });
  assert.deepEqual([no.ok, no.code, no.ops], [false, 'select.in-slot', undefined]);
  assert.match(no.detail, /^bench s is in a place of its own in bench a, .*Nothing changed$/);
  assert.equal(arrangeOps(nodes, ['a'], { spread: true }, { called }).code, 'select.too-few');
  assert.equal(arrangeOps(world(bench('a', 1, 1), bench('b', 1, 1)), ['a', 'b'], { lineUp: true }).code, 'select.one-spot');
  const off = arrangeOps(nodes, ['a', 'b'], { between: [0, 0, 900, 0] }, { called, ground: 'g', lift: (x) => (x > 5e8 ? null : 0) });
  assert.deepEqual([off.code, /^bench [ab] would be off .*Nothing changed$/.test(off.detail)], ['move.off-the-ground', true], off.detail);
  assert.equal(arrangeOps(nodes, ['a', 'b'], { lineUp: true, gap: 2 }).code, 'select.flag');
});

test('the line that fits: its way, and laid straight within five degrees only', () => {
  assert.equal(wayOf([{ x: 1, z: 1 }, { x: 1, z: 1 }]), null);
  assert.ok(Math.abs(wayOf([{ x: 0, z: 0 }, { x: 2, z: 2 }]) - Math.PI / 4) < 1e-9);
  assert.equal(straightened(0.05, 0), 0);
  assert.equal(straightened(0.2, 0), 0.2);
});

test('many things change only once a yes to these things is given, and a bare number is no such yes', () => {
  assert.equal(countRefusal(SELECT_LARGE), null);
  const mark = 'ab12cd34', first = countRefusal(57, undefined, { kinds: ['eden:bench'], under: 3, mark });
  assert.deepEqual([first.code, first.count, first.detail], ['select.how-many', 57, 'this would change 57 things (eden:bench), and 3 in them. Nothing changed yet']);
  assert.deepEqual([first.expect, first.in_them], ['57-ab12cd34', 3]);
  assert.match(withFix(first).fix, /--expect 57-ab12cd34,/);
  assert.equal(countRefusal(57, '57-ab12cd34', { mark }), null);
  assert.equal(countRefusal(57, '57', { mark }).code, 'select.how-many', 'as many, and nobody said which');
  const others = countRefusal(57, '57-ab12cd34', { mark: 'ffffffff', kinds: ['56 eden:bench', '1 eden:chair'] });
  assert.deepEqual([others.code, others.expect], ['select.count-changed', '57-ffffffff']);
  assert.match(others.detail, /^not the things, or not the change, that --expect 57-ab12cd34 stands for: now it is 57 things \(56 eden:bench, 1 eden:chair\)\. Nothing changed$/);
  assert.equal(countRefusal(3, '4').code, 'select.count-changed', 'a number that was said binds a small change too');
  assert.equal(countRefusal(3, '3'), null);
  assert.equal(countRefusal(1, undefined, { under: 20, mark }).detail, 'this would change 1 thing, and 20 in it. Nothing changed yet', 'what is in it is counted');
  assert.equal(countRefusal(1, undefined, { under: 19, mark }), null);
});

test('the mark is of the things in any order, and of what is done to them', () => {
  const m = markOf(['a', 'b'], { remove: true, kind: 'eden:stool' });
  assert.match(m, /^[0-9a-f]{8}$/);
  assert.equal(markOf(['b', 'a'], { remove: true, name: 'stool', expect: '2' }), m, 'however they were chosen');
  const set = (v) => markOf(['a'], { set: { 28: v } });
  for (const [x, y] of [[markOf(['a', 'c'], { remove: true }), m], [markOf(['a'], { remove: true }), m], [markOf(['a', 'b'], { recolor: '#ff0000' }), m], [set(1), set(2)],
    [markOf(['a'], { replace: 'eden:log' }), markOf(['a'], { replace: 'eden:log', dropContents: true })]]) assert.notEqual(x, y);
});

test('where they stand is said when it is more than one room', () => {
  const at = { a: { id: 'k', name: 'Kitchen' }, b: { id: 'k', name: 'Kitchen' }, c: { id: 'h', name: 'Hall' }, d: null };
  assert.equal(roomsSaid(['a', 'b'], (id) => at[id]), '');
  assert.equal(roomsSaid(['d'], (id) => at[id]), '');
  assert.equal(roomsSaid(['a', 'b', 'c', 'd'], (id) => at[id]), ' in 2 rooms and outside: Kitchen 2, Hall 1, outside 1');
});

test('a Soul\'s own things: by their own mark, by the house they stand in, and by what is in them', () => {
  const ada = { id: 'ada-0' }, house = { id: 'h', kind: 'eden:house@1', parent: 'g', fields: { 143: ada }, pose: at(9, 9) };
  const nodes = world(bench('a', 0, 0), bench('b', 1, 0, { fields: { 143: ada } }), house, { ...bench('c', 0, 0), parent: 'h' }, { ...bench('cup', 0, 0), parent: 'a', fields: { 143: ada } }, bench('d', 5, 5, { fields: { 143: 'owner:god' } }));
  assert.deepEqual([...soulsOf(nodes, ['a', 'b', 'c', 'd'])], [['b', 'ada-0'], ['c', 'ada-0']]);
  assert.deepEqual([...soulsOf(nodes, ['a', 'd'], { inside: true })], [['a', 'ada-0']], 'taking the bench away would take the cup on it');
});

test('a refusal\'s operation number is the thing it was for, a replaced one too', () => {
  const nodes = world(bench('a', 0, 0), bench('b', 2, 0));
  const { ops } = replaceOps(nodes, ['a', 'b'], 'eden:log');
  assert.deepEqual([0, 1, 2, 3].map((k) => nodeOfOp(ops, k)), ['a', 'a', 'b', 'b']);
  assert.equal(nodeOfOp([{ op: 'place', kind: 'eden:log' }], 0), null);
});

test('the words of select that arrange, count and take a Soul\'s own', () => {
  const w = (...words) => requestOf(['select', '--kind', 'eden:bench', ...words]).req.world;
  assert.deepEqual(w('--line-up', '--spread', '--gap', '2'), { verb: 'select', lineUp: true, spread: true, kind: 'eden:bench', gap: '2' });
  assert.deepEqual(w('--remove', '--expect', '57-ab12cd34', '--owned'), { verb: 'select', remove: true, owned: true, kind: 'eden:bench', expect: '57-ab12cd34' });
  for (const bad of [['--gap', '2'], ['--between', '0,0,1,1', '--gap', '2'], ['--face', '0,0', '--yaw', '1'], ['--remove', '--expect', 'many'], ['--yaw', '1']]) assert.throws(() => w(...bad), (e) => e.code === 'usage', bad.join(' '));
  assert.throws(() => requestOf(['select', '--line-up']), /select --line-up needs a filter/);
});
