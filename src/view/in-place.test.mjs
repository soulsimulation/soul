// #5946: a walk to a place says whether this Soul is in it, and, not in a raised place, its way up or why none.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { placeCheck, onOrBeside, standsAt } from './in-place.mjs';

const M = 1e6;
/** A camp's ground with a 2 m deck (placed by its outline: at the ground's origin), its floor, a building with a
 *  ground floor, a chair, and `extra` rows; my body where `at` says (a parent id and a point, metres). */
function camp({ at = ['g', [10, 0, 0]], extra = [] } = {}) {
  const rows = new Map();
  const add = (r) => rows.set(r.id, { children: 0, ...r });
  add({ id: 'g', name: 'ground 1', kind: 'eden:ground', parent: null });
  add({ id: 'd', name: 'lookout-bay', kind: 'eden:deck', parent: 'g' });
  add({ id: 'df', name: 'floor 98', kind: 'eden:floor', parent: 'd', level: 1, surfaces: [[2000, [[9000, -1000], [12000, -1000], [12000, 1000], [9000, 1000]]]] });
  add({ id: 'h', name: 'kitchen', kind: 'eden:building', parent: 'g', pos: [30 * M, 0, 0] });
  add({ id: 'hf', name: 'floor 1', kind: 'eden:floor', parent: 'h', level: 0, surfaces: [[0, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]] });
  add({ id: 'c', name: 'chair', kind: 'eden:chair', parent: 'g', pos: [5 * M, 0, 0] });
  for (const r of extra) add(r);
  add({ id: 'b', name: 'Ada', kind: 'souls:body', soul: 's_ada', parent: at[0], pos: at[1].map((c) => c * M) });
  return rows;
}
const FLIGHT = { 'eden:stair_flight': { forms: { go_up: { steps: [{ step: 'walk_to', point: 'top' }] } } } };

test('A2: in a place by the node tree; a thing walked to is no place', () => {
  // On the deck's floor: in the floor and in the deck; not in the kitchen.
  const on = camp({ at: ['df', [10, 2, 0]] });
  assert.deepEqual(placeCheck(on, {}, 's_ada', 'df'), { in_place: true });
  assert.deepEqual(placeCheck(on, {}, 's_ada', 'd'), { in_place: true });
  assert.equal(placeCheck(on, {}, 's_ada', 'h').in_place, false);
  // A building walked into at its ground floor is not raised: no way up named.
  assert.deepEqual(placeCheck(camp({ at: ['g', [26, 0, 0]] }), {}, 's_ada', 'h'), { in_place: false });
  assert.deepEqual(placeCheck(camp({ at: ['hf', [0, 0, 0]] }), {}, 's_ada', 'h'), { in_place: true });
  // A chair, an unknown id, a copy without my body: nothing said.
  assert.equal(placeCheck(on, {}, 's_ada', 'c'), null);
  assert.equal(placeCheck(on, {}, 's_ada', 'nope'), null);
  assert.equal(placeCheck(on, {}, 's_bo', 'd'), null);
});

test('A3: under a raised deck, the way up a flight offers (`go_up`), as acts to send', () => {
  const rows = camp({ extra: [{ id: 's', name: 'stair-flight', kind: 'eden:stair_flight', parent: 'g', pos: [13 * M, 0, 0] }] });
  for (const target of ['d', 'df']) {
    const said = placeCheck(rows, FLIGHT, 's_ada', target);
    assert.deepEqual(said, { in_place: false, try: `act go_up:s, then act ${target}` }, target);
  }
});

test('A3: a stair the walk did not climb, or none, is named in why', () => {
  const stair = { id: 's', name: 'lookout-stair', kind: 'eden:mars_lookout_stair', parent: 'g', pos: [13 * M, 0, 0] };
  const said = placeCheck(camp({ extra: [stair] }), {}, 's_ada', 'df');
  assert.equal(said.in_place, false);
  assert.equal(said.try, undefined);
  assert.match(said.why, /lookout-bay is raised \(2\.0 m up\)\. lookout-stair \(s\) stands beside it, but the walk did not climb it/);
  // A stair far off is not beside it; with none, why says nothing leads up.
  const far = placeCheck(camp({ extra: [{ ...stair, pos: [60 * M, 0, 0] }] }), {}, 's_ada', 'df');
  assert.match(far.why, /^lookout-bay is raised \(2\.0 m up\) and nothing beside it leads up/);
  // A flight with `go_up` comes before a plain stair nearer by.
  const both = camp({ extra: [stair, { id: 'f2', name: 'flight', kind: 'eden:stair_flight', parent: 'g', pos: [16 * M, 0, 0] }] });
  assert.equal(placeCheck(both, FLIGHT, 's_ada', 'd').try, 'act go_up:f2, then act d');
});

test('soulsimulation#11820: a deck walked to by its own id, and the walk ended beneath it: its one floor is the next step, never "no way up"', () => {
  const stair = { id: 's', name: 'lookout-stair', kind: 'eden:mars_lookout_stair', parent: 'g', pos: [13 * M, 0, 0] };
  for (const extra of [[stair], []]) {
    const said = placeCheck(camp({ extra }), {}, 's_ada', 'd');
    assert.deepEqual([said.in_place, said.try], [false, 'act df']);
    assert.match(said.why, /^lookout-bay is raised \(2\.0 m up\) and you stand on the ground by it: walk to its floor to go up$/);
  }
  // A raised building with a room on its floor is gone into, not up on.
  assert.equal(placeCheck(camp({ extra: [{ id: 'r', name: 'hall', kind: 'eden:room', parent: 'df' }] }), {}, 's_ada', 'd').try, undefined);
  // Two floors: which one is the Soul's to say.
  const two = placeCheck(camp({ extra: [stair, { id: 'df2', name: 'floor 99', kind: 'eden:floor', parent: 'd', level: 2, surfaces: [[4000, []]] }] }), {}, 's_ada', 'd');
  assert.equal(two.try, undefined);
  assert.match(two.why, /stands beside it, but the walk did not climb it/);
});

test('a walk that ends just outside an area gives the walk to a point in it; one to a pond gives none', () => {
  const ring = [[64_000, 42_000], [76_000, 42_000], [76_000, 56_000], [64_000, 56_000]], F = new Map(), garden = (kind, fields = F) => ({ id: 'l', name: 'the flowers', kind, parent: 'g', outline: ring, fields });
  const at = (x, z, r = garden('eden:woodland')) => placeCheck(camp({ at: ['g', [x, 0, z]], extra: [r] }), {}, 's_ada', 'l');
  assert.deepEqual(at(63.4, 50), { in_place: false, try: 'act walk:65.5,50' }, '0.6 m from its west edge');
  assert.deepEqual(at(63.5, 41.5), { in_place: false, try: 'act walk:65.1,43.1' }, 'at a corner');
  assert.deepEqual(at(20, 50), { in_place: false }, 'far off, a walk that was refused has its own next step');
  assert.deepEqual(at(65.5, 50), { in_place: true }, 'and there it is in it');
  assert.deepEqual(at(63.4, 50, garden('eden:place')), { in_place: false, try: 'act walk:65.5,50' }, 'its place too');
  assert.deepEqual(at(63.4, 50, garden('eden:pond', new Map([[18, -450]]))), { in_place: false }, 'nobody is sent into the water');
});

test('in an area of its name: its place as well as the thing; an upper storey drawn as an area is not said to be reached', () => {
  const ring = [[64_000, 42_000], [76_000, 42_000], [76_000, 56_000], [64_000, 56_000]], area = (id, kind, outline = ring) => ({ id, name: 'the flowers', kind, parent: 'g', outline, fields: new Map() });
  const rows = camp({ at: ['g', [64.499, 0.05, 42.333]], extra: [area('l', 'eden:flower_garden'), area('p', 'eden:place')] });
  for (const one of ['l', 'p']) { assert.deepEqual(placeCheck(rows, {}, 's_ada', one), { in_place: true }); assert.equal(onOrBeside(rows, 's_ada', one), 'you stand there'); }
  const up = { id: 'h2', name: 'floor 2', kind: 'eden:floor', parent: 'h', level: 1, surfaces: [[3000, [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]]]] };
  const office = camp({ at: ['g', [30, 0, 0]], extra: [up, area('l', 'eden:zone', [[27_000, -3000], [33_000, -3000], [33_000, 3000], [27_000, 3000]])] });
  assert.equal(placeCheck(office, {}, 's_ada', 'l'), null);
  assert.equal(onOrBeside(office, 's_ada', 'l'), null);
});

test('a walk to a thing with an area says whether this Soul stands on it or beside it, and how far from its edge', () => {
  const ring = [[0, 0], [20_000, 0], [20_000, 10_000], [0, 10_000]], lawn = (extra = {}) => ({ id: 'l', name: 'lawn', kind: 'eden:lawn', parent: 'g', outline: ring, ...extra });
  const says = (at, ...extra) => onOrBeside(camp({ at: ['g', at], extra: [lawn(), ...extra] }), 's_ada', 'l');
  assert.equal(says([10, 0, 5]), 'you stand there');
  assert.equal(says([10, 0, 12.1]), 'you stand beside it, 2.1 m from its edge');
  assert.equal(says([10, 0, 10.02]), 'you stand beside it, 0.1 m from its edge');
  assert.equal(says([10, 0, 13]), 'you stand beside it, 3.0 m from its edge');
  assert.equal(says([10, 0, 52.6]), 'you stand 42.6 m from its edge', 'a sea whose place starts far from the shore: not beside it');
  const floor = (level, y) => ({ id: 'lf', name: 'floor 7', kind: 'eden:floor', parent: 'l', level, surfaces: [[y, ring]] });
  assert.deepEqual(placeCheck(camp({ at: ['g', [10, 0, 5]], extra: [lawn(), floor(0, 50)] }), {}, 's_ada', 'l'), { in_place: true });
  // Under a deck at 2 m it stands neither on it nor beside it: the way up is what is said.
  assert.equal(says([10, 0, 5], floor(1, 2000)), null);
  assert.equal(placeCheck(camp({ at: ['g', [10, 0, 5]], extra: [lawn(), floor(1, 2000)] }), {}, 's_ada', 'l').in_place, false);
  // In a house that stands on the lawn it is on the house's floor.
  assert.equal(onOrBeside(camp({ at: ['hf', [0, 0, 0]], extra: [lawn({ outline: [[20_000, -10_000], [40_000, -10_000], [40_000, 10_000], [20_000, 10_000]] })] }), 's_ada', 'l'), null);
  assert.equal(onOrBeside(camp(), 's_ada', 'c'), null, 'a chair has no area');
});

test('a done walk says the point, the height and the room this Soul stands in', () => {
  assert.deepEqual(standsAt(camp(), 's_ada'), { at: [10, 0, 0] });
  assert.deepEqual(standsAt(camp({ at: ['df', [10, 2, 0]] }), 's_ada').at, [10, 2, 0], 'up on the deck');
  const attic = { id: 'r', name: 'attic', kind: 'eden:room', parent: 'hf' };
  assert.deepEqual(standsAt(camp({ at: ['r', [1, 0, 1]], extra: [attic] }), 's_ada'), { at: [31, 0, 1], room: 'attic' });
  assert.equal(standsAt(camp(), 's_bo'), null);
});
