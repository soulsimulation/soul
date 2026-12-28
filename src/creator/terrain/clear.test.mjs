// soulsimulation/soulsimulation#11633: a hill or a lake whose edge reaches a house. What counts as a building and which ground is
// under one is read as the world reads it; what is made instead is the largest that keeps clear, or the nearest beside it.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { decode } from '../../brief/copy.mjs';
import { encode } from '../../history/day.mjs';
import { buildingsAmong, chosen, clearOf, farFrom, onChanged, sizeIn, waysOut } from './clear.mjs';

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
      put(node(60, 'eden:courtyard', at(40, 0), { children: [put(node(61, 'eden:house', at(0, 20, quarter), { children: [floor(put, 62, [room(63)])] }))] })),
      put(node(50, 'eden:place', at(0, 0), { children: [floor(put, 51, [room(52)])] })),
    ];
  });
  const found = buildingsAmong(copy, tops, read), id = (n) => `${'4d'.repeat(16)}-${n}`;
  assert.deepEqual(found.map((b) => [b.id, b.kind, b.box.map((v) => Math.round(v * 100) / 100)]), [[id(10), 'eden:house', [14, -2, 26, 2]], [id(20), 'eden:house', [-2, 44, 2, 56]], [id(60), 'eden:courtyard', [38, 14, 42, 26]]], 'a house in a courtyard too, however deep');
  // one of them on a changed cell of 3 m, the other a cell away
  const ground = (...cells) => ({ cells: new Set(cells), cellUm: 3e6 });
  assert.deepEqual(onChanged(ground('4,-1'), found).map((b) => b.id), [id(10)], 'its box begins in cell 4');
  assert.deepEqual([onChanged(ground('3,-1'), found), onChanged(ground(), found), onChanged(ground('4,-1'), [])], [[], [], []]);
});

test('how large it is, however it was asked for, and the same words at another size', () => {
  const ring = [[-4, -3], [4, -3], [4, 3], [-4, 3]], of = (a) => { const s = sizeIn(a, ring); return s && [s.middle, s.reach, s.round, s.at(0.5), s.size(0.5)]; }, from = (r) => `${r} m from its middle to its edge`;
  assert.deepEqual(of({ circle: '3,4,9' }), [[3, 4], 9, true, { circle: '3,4,4.5' }, from(4.5)]);
  assert.deepEqual(of({ at: '3,4', radius: '12', height: 6 }), [[3, 4], 12, true, { at: '3,4', radius: 6, height: 6 }, from(6)]);
  assert.deepEqual(of({ at: '3,0,4', width: '12' }), [[3, 4], 6, true, { at: '3,0,4', width: 6 }, from(3)]);
  assert.deepEqual(of({ near: '3,4' }), [[3, 4], 4, true, { near: '3,4', radius: 2 }, from(2)], 'nobody gave a size: its own');
  assert.deepEqual(of({ at: '3,4', size: '20x8' }), [[3, 4], 10, false, { at: '3,4', size: '10x4' }, '10 by 4 m']);
  assert.deepEqual(of({ rect: '3,4,20,8' }), [[3, 4], 10, false, { rect: '3,4,10,4' }, '10 by 4 m']);
  assert.deepEqual(of({ area: '[[0,0],[20,0],[20,8],[0,8]]' }), [[10, 4], 10, false, { area: '[[5,2],[15,2],[15,6],[5,6]]' }, '10 by 4 m']);
  assert.deepEqual([of({ path: '[[0,0],[9,0]]' }), of({ area: 'here' })], [null, null]);
  assert.deepEqual([farFrom([0, 0], [3, 4, 9, 9]), farFrom([5, 5], [3, 4, 9, 9])], [5, 0]);
});

const house = { id: 'h-1', kind: 'eden:house', box: [20, -5, 30, 5] };
/** A landform that changes the ground up to a metre past its radius, among `buildings`. */
const lies = (buildings) => {
  const asked = [], round = (a) => a.circle.split(',').map(Number), judge = (a) => { const [x, z, r] = round(a); asked.push(a.circle); return { hit: buildings.filter((b) => farFrom([x, z], b.box) <= r + 1) }; };
  const further = (a, dx, dz) => { const [x, z, r] = round(a), words = { circle: [x + dx, z + dz, r].join(',') }; return [words, () => `land hill --circle ${words.circle}`]; };
  return { judge, further, asked };
};

test('a little smaller about the same middle, the largest that keeps clear', () => {
  const how = lies([house]), a = { circle: '0,0,25' }, found = clearOf(a, how.judge(a).hit, how);
  assert.deepEqual([found.smaller.words, found.beside, chosen(found)], [{ circle: '0,0,18.5' }, null, found.smaller]);
  assert.equal(found.smaller.differs, '18.5 m from its middle to its edge, not 25: eden:house h-1 stands 20 m from its middle');
  assert.equal(found.smaller.made.hit.length, 0);
});

test('where too little of it would be left, as large as asked at the nearest free middle', () => {
  const how = lies([house]), a = { circle: '12,0,20' }, found = clearOf(a, how.judge(a).hit, how), [x, z, r] = found.beside.words.circle.split(',').map(Number);
  assert.deepEqual([Number(found.smaller.words.circle.split(',')[2]) < 7.5, r, chosen(found)], [true, 20, found.beside]);
  assert.ok(farFrom([x, z], house.box) > 21 && Math.hypot(x - 12, z) <= 20, `${x},${z}`);
  assert.match(found.beside.differs, /^\d+(\.\d+)? m further on \(.*west.*\): eden:house h-1 stands where the ground would change$/);
  assert.match(waysOut(found), /^smaller: `land hill --circle 12,0,\d(\.5)?`; or beside it: `land hill --circle -?\d+,-?\d+,20`$/);
  // a middle that something else keeps from it is not one of them, and one along a path is not looked for a size
  const other = clearOf(a, [house], { ...how, free: (w) => w.circle !== found.beside.words.circle });
  assert.notEqual(other.beside.words.circle, found.beside.words.circle);
  // nor is one where a Soul stands on the ground that would change
  const met = clearOf(a, [house], { ...how, judge: (w) => ({ ...how.judge(w), souls: w.circle === found.beside.words.circle ? 1 : 0 }) });
  assert.notEqual(met.beside.words.circle, found.beside.words.circle);
  // free ground only further off than it is wide: a smaller one there, unless next to nothing would be left of it
  const far = clearOf(a, [house], { ...how, least: 44 }), little = clearOf({ circle: '15,0,20' }, [house], { ...how, least: 44 });
  assert.deepEqual([far.smaller.keeps > 0.25, chosen(far), little.smaller.keeps < 0.25, chosen(little)], [true, far.smaller, true, little.beside]);
  assert.equal(chosen({ smaller: little.smaller, beside: null }), null, 'and with none, it is said and nothing is made');
  // no way beside it is looked for where the shape is about its very ground
  assert.equal(clearOf(a, [house], { ...how, most: 0 }).beside, null);
});

test('a middle inside the house has no smaller one; with no free ground near there is neither, and the search ends', () => {
  const inside = lies([house]), a = { circle: '25,0,8' }, found = clearOf(a, [house], inside);
  assert.equal(found.smaller, null); assert.ok(found.beside);
  const town = lies([{ ...house, box: [-500, -500, 500, 500] }]), none = clearOf(a, [house, house, house], town);
  assert.deepEqual([none, chosen(none), waysOut(none)], [{ smaller: null, beside: null }, null, '']);
  assert.ok(town.asked.length <= 340, `${town.asked.length} tries`);
});
