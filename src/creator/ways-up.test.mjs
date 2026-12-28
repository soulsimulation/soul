// A maker is told when Souls can do nothing with the thing it defines, with the way up written out for that record.
//   node --test src/creator/ways-up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLOOR_LEAST_MM, nothingToDo, STEP_UP_MM, wayUp } from './ways-up.mjs';

const thing = (bounds_mm, solids_mm, more = {}) => ({ format: 'souls-entry/1', owner: 'thing', kind: 'mine:it', geometry: { bounds_mm, ...(solids_mm ? { solids_mm } : {}), ...more.geometry }, ...more.top });
// a hull with a house on its rear half, as an agent wrote its ship: the free top is the fore deck
const SHIP = thing([10_000, 9000, 6000], [[2500, 0, 2500, 3000, 0, 0, 9000], [-2500, 0, 2500, 3000, 0, 0, 4000]]);

test('a ship nobody can board is told so, and the rows are for its own deck', () => {
  const { use } = nothingToDo([SHIP], { god: 'G' });
  assert.match(use.say, /^Souls can walk up to it, no more; one only to look at is complete so$/);
  assert.match(use.more, /G help ways/);
  // what it advises is JSON that goes into the record as it stands, and then nothing more is said
  const rows = JSON.parse(`{${use.up.slice(use.up.indexOf('"floors"'))}}`);
  assert.deepEqual(rows, { floors: [{ top_mm: 4000, size_mm: [5000, 6000], at_mm: [-2500, 0] }], ladders: [{ face: 'front', at_mm: -2500, bottom_mm: 0, top_mm: 4000 }] });
  assert.deepEqual(nothingToDo([{ ...SHIP, geometry: { ...SHIP.geometry, ...rows } }]), {});
});

test('a top with something over it is not offered; with room for a body under it, it is', () => {
  const under = (from) => wayUp(thing([6000, 6000, 6000], [[0, 0, 3000, 3000, 0, 0, 1000], [0, 0, 1000, 1000, 0, from, 6000]]));
  assert.equal(under(1000).floors[0].top_mm, 6000);
  assert.equal(under(2799).floors[0].top_mm, 6000);
  assert.equal(under(2800).floors[0].top_mm, 1000);
});

test('a low top needs no ladder; the ladder stands at the nearer face', () => {
  assert.equal(wayUp(thing([4000, STEP_UP_MM, 4000])).ladders, undefined);
  assert.equal(wayUp(thing([4000, STEP_UP_MM + 1, 4000])).ladders.length, 1);
  assert.equal(wayUp(thing([4000, 2000, 9000], [[0, -3000, 2000, 1500, 0, 0, 2000]])).ladders[0].face, 'back');
});

test('silent for what is made to be looked at, for what can be used, and for many kinds at once', () => {
  assert.deepEqual(nothingToDo([thing([1000, 3000, 1000])]), {}, 'a statue');
  assert.deepEqual(nothingToDo([thing([9000, 1500, 200])]), {}, 'a fence');
  assert.deepEqual(nothingToDo([thing([FLOOR_LEAST_MM - 1, 3000, 9000])]), {}, 'narrower than the limit');
  assert.deepEqual(nothingToDo([SHIP, SHIP]), {}, 'the parts of a scene');
  assert.deepEqual(nothingToDo([{ ...SHIP, owner: 'place' }]), {}, 'a place');
  assert.deepEqual(nothingToDo([]), {}, 'an edit that defines nothing');
  assert.deepEqual(nothingToDo([null, undefined]), {}, 'a record that cannot be read');
});

test('no rows where no box gives a level top: the page is named alone', () => {
  for (const solids of [[], [[0, 0, 100, 3000, 0, 0, 4000]], [[0, 0, 3000, 3000, 45_000, 0, 4000]]]) {
    const { use } = nothingToDo([thing([6000, 4000, 6000], solids)]);
    assert.ok(use.say && !use.up, JSON.stringify(solids));
  }
});

test('a record that is not as it should be never throws', () => {
  for (const g of [undefined, null, {}, { bounds_mm: 'x' }, { bounds_mm: [1, 2] }, { bounds_mm: [6000, 4000, 6000], solids_mm: 7 }, { bounds_mm: [6000, 4000, 6000], solids_mm: [null, [1], ['a', 0, 0, 0, 0, 0, 0]] }]) {
    assert.doesNotThrow(() => { nothingToDo([{ owner: 'thing', kind: 'mine:it', geometry: g }]); wayUp({ owner: 'thing', geometry: g }); }, JSON.stringify(g));
  }
});
