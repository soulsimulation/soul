// soulsimulation/soulsimulation#6480: an activity thing takes its size from where it is placed. `place <kind> --at x,y,z --size
// <w>x<d>` (metres) is the rectangle `--rect` writes round --at, the thing's outline; a size under one place's is refused
// here. The world lays the thing's places out in that outline and its slot rows (field 13) say how many fit, which is
// what an agent counts as its free places, not the entry's `most`.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestOf, SIZE_LEAST_M } from './souls-god.mjs';
import { rolePlaces } from '../together/join.mjs';

test('place --at --size is the rectangle round --at; a size under one place, a lone flag or another shape is usage', () => {
  assert.deepEqual(requestOf(['place', 'eden:dance_floor', '--at', '10,0,5', '--size', '4x4']).req.world,
    { verb: 'place', kind: 'eden:dance_floor', rect: '10,5,4,4' });
  assert.equal(requestOf(['place', 'eden:dance_floor', '--at', '-3.5,0,2', '--size', '16x12.5', '--in', 'g-1']).req.world.rect, '-3.5,2,16,12.5');
  assert.equal(requestOf(['place', 'eden:dance_floor', '--at', '-60,-60', '--size', '8x6']).req.world.rect, '-60,-60,8,6', 'x,z is enough here too');
  for (const bad of [['place', 'k', '--size', '4x4'], ['place', 'k', '--at', '1,0,1', '--size', `${SIZE_LEAST_M / 2}x4`],
    ['place', 'k', '--at', '1,0,1', '--size', '4x'], ['place', 'k', '--at', '1,0,1', '--size', '4'], ['place', 'eden:oak_tree', '--at', '1,0,1', '--size', '8', 'm'], ['place', 'eden:oak_tree', '--size=8m', '--at', '1,0,1'], ['place', 'k', '--at', '1', '--size', '4x4'], ['place', 'k', '--at', '1,0,1', '--size', '4x4', '--rect', '0,0,1,1']]) {
    assert.throws(() => requestOf(bad), (e) => e.code === 'usage', bad.join(' '));
  }
});

/** A floor whose dancers stand in one slot of several places (the dance floor's shape). */
const FLOOR = {
  links: { dancer: { n: 2, from: 'body', most: 120 } },
  slots: { at_the_deck: { admits: 'body', most: 1 }, on_the_floor: { admits: 'body', most: 120 } },
  roles: { dancer: { need: 'optional', places: { in: 'this', slots: ['on_the_floor'] } } },
  forms: {
    join_the_dance: { who: 'anyone', effects: [{ change: 'link', link: 'dancer', from: 'actor' }] },
    stop_dancing: { who: { link: 'dancer' }, effects: [{ change: 'unlink', link: 'dancer', from: 'actor' }] },
  },
};

test('a thing\'s free places are its slot row\'s capacity where it has one, else its entry\'s most', () => {
  const thing = (slots) => {
    const r = { id: 't-1', kind: 'eden:dance_floor' };
    if (slots) Object.defineProperty(r, 'slots', { value: slots });
    return r;
  };
  const free = (r, rows = []) => rolePlaces(new Map([[r.id, r], ...rows.map((x) => [x.id, x])]), r, { entryOf: () => FLOOR, at: () => null })
    .find((x) => x.role === 'dancer').free;
  assert.equal(free(thing(null)), 120, 'no rows: the entry says');
  const small = thing([[1, 0, 0, -1500, 0, 1], [2, 0, 0, 0, 180000, 13]]);
  assert.equal(free(small), 13, 'a 4 by 4 m floor holds 13');
  const dancing = { id: 'b-1', kind: 'souls:body', parent: 't-1', slot: 2 };
  assert.equal(free(small, [dancing]), 12, 'one dancing: 12 free');
});
