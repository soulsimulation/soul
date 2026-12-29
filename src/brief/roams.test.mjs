// soulsimulation/soulsimulation#10179: a thing the world itself moves is told where it is now, not where a creator put
// it, by the replica's own reading of its walk; with a replica that has none, at its home.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { after, beforeEach, test } from 'node:test';
import { placer } from '../carry/carry.mjs';
import { metresFrom, placeOf, query } from '../daemon/reads.mjs';
import { find } from '../find/find.mjs';
import { encode } from '../history/day.mjs';
import { decode, rowsOf } from './copy.mjs';
import { insideOf, placesAround } from './inside.mjs';
import { F_ROAM, F_ROAM_NOW, roamOf, roamsBy } from './roams.mjs';

const scope = Buffer.from('scope'), id = (n) => `73636f7065-${n}`, M = 1_000_000;
const WALK = new Map([[1, [[[10 * M, 0, 0], 3 * M]]], [2, 250_000], [3, [3 * M, 9 * M]], [4, 0], [5, 101]]);
const CHANGE = new Map([[1, 5 * M], [2, [10 * M, 0, 0]], [4, -7]]);
/** A copy of a yard at 100 m east: a Soul and two animals put 10 m from it, one of which the world walks. */
function copy() {
  const held = new Map(), put = (m) => { const raw = encode(m), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, up, at, fields, inIt = []) => put(new Map([[1, [scope, n]], [2, kind], ...(up ? [[3, [scope, up]]] : []), [7, new Map([[2, at]])], ...(fields ? [[6, fields]] : []), [10, inIt]]));
  const things = [
    node(2, 'souls:body', 1, [0, 0, 0]),
    node(3, 'yard:small', 1, [10 * M, 0, 0], new Map([[F_ROAM, WALK], [F_ROAM_NOW, CHANGE]])),
    node(4, 'yard:small', 1, [10 * M, 0, 0]),
  ];
  const root = node(1, 'eden:ground', null, [100 * M, 0, 0], null, things);
  return { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
}
const rows = () => rowsOf(copy());
let now = 0, asked = [];
const roamAt = (walk, change, from, step, count) => {
  asked.push([decode(walk), decode(change), from, step, count]);
  return BigInt64Array.from([13n * 1_000_000n, 0n, BigInt(from) / 10n, 0n, 1n, 0n, 0n, 0n, 0n, 0n]);
};
beforeEach(() => { asked = []; now = 40 * M; roamsBy({ roamAt, now: () => now }); });
after(() => roamsBy(null));

test('its place, how far it is and what is near are read from its walk at the world\'s time', () => {
  const r = rows();
  assert.deepEqual(placeOf(r, id(3)).pos, [113 * M, 0, 4 * M], 'in its yard\'s frame');
  assert.deepEqual(asked[0], [WALK, CHANGE, 40_000_000n, 1n, 1], 'the replica reads the record\'s own values');
  assert.equal(metresFrom(r, id(2))(r.get(id(3))), Math.hypot(13, 4));
  assert.equal(metresFrom(r, id(2))(r.get(id(4))), 10, 'the other is where it was put');
  assert.deepEqual(placer(r, () => null, () => null)(id(3)).pos, [113 * M, 0, 4 * M]);
  const near = () => query(r, [{ kind: 'yard:small', near: id(2) }]).answers[0].found.map((f) => [f.id, f.metres]);
  assert.deepEqual(near(), [[id(4), 10], [id(3), 13.6]]);
  now = 0;
  assert.deepEqual(near(), [[id(4), 10], [id(3), 13]], 'as the time goes, nothing of the copy changed');
  assert.deepEqual(r.get(id(3)).pos, [10 * M, 0, 0], 'its row keeps the home its creator gave it');
  assert.ok(!JSON.stringify(r.get(id(3))).includes('roam'), 'and prints nothing more');
  assert.deepEqual(insideOf(r).point(id(3)), [110_000, 0], 'the places it is in are its home\'s');
});

test('it is a thing by its kind, and nobody', () => {
  const r = rows(), metres = metresFrom(r, id(2));
  for (const words of ['who is near me', 'anyone', 'another Soul']) assert.ok(!(find(r, words, { self: id(2), metres }).found ?? []).some((f) => f.id === id(3)), words);
  assert.ok(find(r, 'small', { self: id(2), metres }).found.some((f) => f.id === id(3)), 'by its own name it is found');
});

test('an older replica, or one that refuses the walk, has it at its home', () => {
  for (const by of [null, {}, { roamAt: () => { throw new Error('roam-malformed'); }, now: () => now }]) {
    roamsBy(by);
    assert.deepEqual(placeOf(rows(), id(3)).pos, [110 * M, 0, 0]);
  }
});

test('a node with no walk, or an emptied one, is not moved by the world', () => {
  assert.equal(roamOf(new Map()), null);
  assert.equal(roamOf(new Map([[F_ROAM, new Map()]])), null);
  assert.deepEqual(decode(roamOf(new Map([[BigInt(F_ROAM), WALK]])).walk), WALK);
  assert.equal(roamOf(new Map([[F_ROAM, WALK]])).change.length, 0);
});

// soulsimulation/soulsimulation#11169: a boat's node stays at its mooring while it is rowed; `look` told a Soul in it how far
// everything was from there, all the way out.
const COURSE = new Map([[1, [[[10 * M, 0, 0], 0]]], [2, 1]]);
const area = (n, name, x0, x1) => ({ id: n, name, kind: 'eden:place', titled: true, parent: 'g', own: n, outline: [[x0, -5_000], [x1, -5_000], [x1, 5_000], [x0, 5_000]] });
/** A boat 10 m from the ground's middle with a Soul in it, one ashore, a jetty by the boat and an island 40 m on. */
const lake = () => new Map([
  { id: 'g', name: 'ground', kind: 'eden:ground', parent: null },
  Object.defineProperty({ id: 'boat', name: 'boat', kind: 'yard:boat', parent: 'g', pos: [10 * M, 0, 0], moving: true }, 'course', { value: COURSE }),
  { id: 'me', name: 'Ada', kind: 'souls:body', parent: 'boat', soul: 'ada', pos: [0, 0, M] },
  { id: 'other', name: 'Bo', kind: 'souls:body', parent: 'g', soul: 'bo', pos: [0, 0, 0] },
  { id: 'post', name: 'post', kind: 'yard:post', parent: 'g', pos: [50 * M, 0, 0] },
  area('jetty', 'Jetty', 5_000, 15_000), area('island', 'Island', 45_000, 60_000),
].map((r) => [r.id, r]));

test('aboard a thing under way one is where that is by now: its place, every distance and the places around', () => {
  let read = 0;
  const courseAt = (bytes, at) => { read++; assert.deepEqual(decode(bytes), COURSE); return [10 * M + Number(at), 0, 0, 1, 0, 0]; };
  roamsBy({ courseAt, now: () => now });
  now = 0;
  const r = lake(), far = (from, to) => metresFrom(r, from, { placed: true })(r.get(to)), around = () => placesAround(r, 'me').map((p) => [p.place.id, Math.round(p.m)]);
  assert.deepEqual([placeOf(r, 'me').pos, Math.round(far('me', 'post')), Math.round(far('other', 'boat'))], [[10 * M, 0, M], 40, 10]);
  assert.deepEqual([insideOf(r).of('me').map((p) => p.id), around()], [['jetty'], [['jetty', 0], ['island', 35]]]);
  const inIt = (id) => insideOf(r).holds(id).includes('me'), found = (words) => find(r, words).found.map((x) => x.id);
  assert.deepEqual([inIt('jetty'), inIt('island'), found('Ada at the Jetty')[0]], [true, false, 'me']);
  now = 38 * M;
  assert.deepEqual([placeOf(r, 'me').pos, Math.round(far('me', 'post')), Math.round(far('other', 'boat'))], [[48 * M, 0, M], 2, 48], 'nothing of the copy changed, only the time');
  assert.deepEqual([insideOf(r).of('me').map((p) => p.id), around()], [['island'], [['island', 0], ['jetty', 33]]]);
  assert.deepEqual([insideOf(r).of('boat').map((p) => p.id), insideOf(r).of('other'), r.get('boat').pos], [['jetty'], [], [10 * M, 0, 0]], 'the boat is still one of the jetty\'s, as it was put');
  assert.deepEqual([inIt('jetty'), inIt('island'), found('Ada in Island')[0]], [false, true, 'me'], 'and each place holds who is in it by now');
  assert.ok(insideOf(r).holds('jetty').includes('boat'));
  assert.ok(read > 0);
  for (const by of [null, { now: () => now }, { courseAt: () => { throw new Error('course'); }, now: () => now }]) {
    roamsBy(by);
    assert.deepEqual(placeOf(r, 'me').pos, [10 * M, 0, M], 'with no reading, where it was put');
  }
});
