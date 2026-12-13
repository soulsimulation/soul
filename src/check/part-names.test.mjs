// soulsimulation/soulsimulation#7195: a `part` argument's names in a thing's offers (`inspect`, `object`), from its kind entry.
// Pure: no daemon, no file of soulsimulation/soulsimulation (offers.test.mjs reads some, so it is set aside here).
//   node --test src/check/part-names.test.mjs

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { offersOf } from './offers.mjs';

const ID = `${'ab'.repeat(16)}-7`;

test('souls#7195: a part argument lists the names it takes: the places its steps go by, narrowed to a field it sets', () => {
  // A house's rooms are its areas (its `go_to_room` walks to the one named).
  const house = { kind: 'eden:house', areas: { living: { at_mm: [0, 100, 1520], radius_mm: 2260 }, kitchen: { at_mm: [0, 100, -2320], radius_mm: 1460 } },
    forms: { go_to_room: { who: 'anyone', takes: { room: { type: 'part' } }, steps: [{ step: 'walk_to', point: { arg: 'room' } }] } } };
  const room = offersOf(ID, house).find((o) => o.name === 'go_to_room');
  assert.deepEqual(room.params.room, { type: 'part', of: ['living', 'kitchen'] });
  assert.equal(room.usage, `act go_to_room:${ID} room=<living|kitchen>`);
  // A dresser's drawer is a point its slide goes to and a value of the `open` field it sets: not its stand or shelf.
  const dresser = { kind: 'eden:dresser', state: { open: { type: 'enum', values: ['shut', 'top', 'bottom'] } },
    points: { stand: { at_mm: [0, 0, 702] }, top: { at_mm: [0, 660, 270] }, bottom: { at_mm: [0, 200, 270] } }, slots: { on_top: { admits: 'thing', at_mm: [0, 785, 0] } },
    forms: { open: { who: 'anyone', takes: { drawer: { type: 'part' } }, steps: [{ step: 'walk_to', point: 'stand' }, { step: 'move', move: 'slide', at: { arg: 'drawer' } }],
      effects: [{ change: 'set', field: 'open', to: { arg: 'drawer' } }] } } };
  assert.equal(offersOf(ID, dresser).find((o) => o.name === 'open').usage, `act open:${ID} drawer=<top|bottom>`);
  // The entry's own choices win; a part no step goes by keeps its type.
  const own = { kind: 'x:k', areas: { a: { at_mm: [0, 0, 0] } }, forms: { go: { takes: { p: { type: 'part', of: ['b'] }, q: { type: 'part' } }, steps: [{ step: 'walk_to', point: { arg: 'p' } }] } } };
  assert.equal(offersOf(ID, own).find((o) => o.name === 'go').usage, `act go:${ID} p=<b> q=<part>`);
});
