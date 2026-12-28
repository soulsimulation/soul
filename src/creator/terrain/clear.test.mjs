// soulsimulation/soulsimulation#11633: a hill or a lake whose edge reaches a house. What counts as a building and which ground is
// under one is read as the world reads it; what is made instead is the largest that keeps clear, or the nearest beside it.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { decode } from '../../brief/copy.mjs';
import { encode } from '../../history/day.mjs';
import { buildingsAmong, chosen, clearOf, farFrom, onChanged, roundOf, waysOut, withRadius } from './clear.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d));
/** A copy of the records that `make(put)` puts, and the hashes it returns. */
function copyOf(make) {
  const records = new Map();
  const put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const tops = make(put).map((h) => Buffer.from(h).toString('hex')), copy = { record: (h) => records.get(h) ?? null };
  return { copy, tops, read: (h) => { const b = copy.record(h); return b ? decode(b) : null; } };
}
const at = (x, z, turned = [1, 0, 0, 0]) => new Map([[2, [x * 1e6, 0, z * 1e6]], [3, turned]]);
const node = (n, kind, pose, { fields = new Map(), children = [] } = {}) => new Map([[1, [SCOPE, n]], [2, `${kind}@1220aa`], [3, [SCOPE, 2]], [6, fields], [7, pose], ...(children.length ? [[10, children]] : [])]);
const floor = (put, n, children) => put(node(n, 'eden:floor', at(0, 0), { fields: new Map([[14, [[0, [[-6000, -2000], [6000, -2000], [6000, 2000], [-6000, 2000]]]]]]), children }));

test('a building is a thing with a room on a floor of its own; a deck, a cup and a place are none', () => {
  const quarter = [Math.round(Math.SQRT1_2 * 1e6), 0, Math.round(Math.SQRT1_2 * 1e6), 0];
  const { copy, tops, read } = copyOf((put) => {
    const room = (n) => put(node(n, 'eden:room', at(0, 0)));
    return [
      put(node(10, 'eden:house', at(20, 0), { children: [floor(put, 11, [room(12)])] })),
      put(node(20, 'eden:house', at(0, 50, quarter), { children: [floor(put, 21, [room(22)])] })),
      put(node(30, 'eden:deck', at(0, 0), { children: [floor(put, 31, [put(node(32, 'eden:cup', at(0, 0)))])] })),
      put(node(40, 'eden:cup', at(0, 0))),
      put(node(50, 'eden:place', at(0, 0), { children: [floor(put, 51, [room(52)])] })),
    ];
  });
  const found = buildingsAmong(copy, tops, read), id = (n) => `${'4d'.repeat(16)}-${n}`;
  assert.deepEqual(found.map((b) => [b.id, b.kind, b.box.map((v) => Math.round(v * 100) / 100)]), [[id(10), 'eden:house', [14, -2, 26, 2]], [id(20), 'eden:house', [-2, 44, 2, 56]]]);
  // one of them on a changed cell of 3 m, the other a cell away
  const ground = (...cells) => ({ cells: new Set(cells), cellUm: 3e6 });
  assert.deepEqual(onChanged(ground('4,-1'), found).map((b) => b.id), [id(10)], 'its box begins in cell 4');
  assert.deepEqual([onChanged(ground('3,-1'), found), onChanged(ground(), found), onChanged(ground('4,-1'), [])], [[], [], []]);
});

test('the middle and the radius, however they were asked for', () => {
  assert.deepEqual(roundOf({ circle: '3,4,9' }), { middle: [3, 4], r: 9 });
  assert.deepEqual([roundOf({ at: '3,4' }, 80), roundOf({ at: '3,4', radius: '12' }, 80)], [{ middle: [3, 4], r: 80 }, { middle: [3, 4], r: 12 }]);
  assert.deepEqual([roundOf({ path: '[[0,0],[9,0]]' }, 5), roundOf({ area: '[]' }, 5), roundOf({ at: 'here' }, 5)], [null, null, null]);
  assert.deepEqual([withRadius({ circle: '3,4,9' }, 5), withRadius({ at: '3,4', height: 6 }, 5)], [{ circle: '3,4,5' }, { at: '3,4', height: 6, radius: 5 }]);
  assert.deepEqual([farFrom([0, 0], [3, 4, 9, 9]), farFrom([5, 5], [3, 4, 9, 9])], [5, 0]);
});

const house = { id: 'h-1', kind: 'eden:house', box: [20, -5, 30, 5] };
/** A landform that changes the ground up to a metre past its radius, among `buildings`. */
const lies = (buildings) => {
  const asked = [], judge = (a) => { const { middle, r } = roundOf(a, 10); asked.push([...middle, r]); return { hit: buildings.filter((b) => farFrom(middle, b.box) <= r + 1) }; };
  const further = (a, dx, dz) => { const { middle: [x, z], r } = roundOf(a, 10), words = { circle: [x + dx, z + dz, r].join(',') }; return [words, `land hill --circle ${words.circle}`]; };
  return { judge, further, asked };
};

test('a little smaller about the same middle, the largest that keeps clear', () => {
  const { judge, further } = lies([house]), a = { circle: '0,0,25' }, found = clearOf(a, judge(a).hit, { judge, further });
  assert.deepEqual([found.smaller.words, found.beside, chosen(found)], [{ circle: '0,0,18.5' }, null, found.smaller]);
  assert.equal(found.smaller.differs, '18.5 m from its middle to its edge, not 25: eden:house h-1 stands 20 m from the middle');
  assert.equal(found.smaller.made.hit.length, 0);
});

test('where too little of it would be left, as large as asked at the nearest free middle', () => {
  const { judge, further } = lies([house]), a = { circle: '12,0,20' }, found = clearOf(a, judge(a).hit, { judge, further }), [x, z, r] = found.beside.words.circle.split(',').map(Number);
  assert.deepEqual([found.smaller.words.circle, r, chosen(found)], ['12,0,6.5', 20, found.beside]);
  assert.ok(farFrom([x, z], house.box) > 21 && Math.hypot(x - 12, z) <= 20, `${x},${z}`);
  assert.match(found.beside.differs, /^\d+(\.\d+)? m further on \(.*west.*\): eden:house h-1 stands where the ground would change$/);
  assert.match(waysOut(found), /^smaller: land hill --circle 12,0,6\.5; or beside it: land hill --circle -?\d+,-?\d+,20$/);
  // a middle that something else keeps from it is not one of them
  const other = clearOf(a, [house], { judge, further, free: (w) => w.circle !== found.beside.words.circle });
  assert.notEqual(other.beside.words.circle, found.beside.words.circle);
});

test('a middle inside the house has no smaller one; with no free ground near there is neither, and the search ends', () => {
  const inside = lies([house]), a = { circle: '25,0,8' }, found = clearOf(a, [house], inside);
  assert.equal(found.smaller, null); assert.ok(found.beside);
  const town = lies([{ ...house, box: [-500, -500, 500, 500] }]), none = clearOf(a, [house, house, house], town);
  assert.deepEqual([none, chosen(none), waysOut(none)], [{ smaller: null, beside: null }, null, '']);
  assert.ok(town.asked.length <= 340, `${town.asked.length} tries`);
});
