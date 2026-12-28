// Who is in the room with me: a Soul that sits, lies or is held by a thing is in the room as one that stands there is.
// In a house's kitchen, a friend on a chair beside the table was "0 bodies" to `look`, and so was one standing there to
// the friend whose own chair stood on the floor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brief, inSight, whereOf } from './brief.mjs';

const square = [[-2000, -2000], [2000, -2000], [2000, 2000], [-2000, 2000]];
/** A house: a kitchen and a hall side by side on the ground floor, a loft with the kitchen's very outline above it. */
function house(more = {}) {
  const at = (x, z = 0) => [x * 1e6, 0, z * 1e6];
  const rows = [
    { id: 'g', kind: 'eden:ground', parent: null }, { id: 'h', kind: 'eden:house', parent: 'g', pos: at(20) },
    { id: 'low', kind: 'eden:floor', parent: 'h', pos: at(0) }, { id: 'up', kind: 'eden:floor', parent: 'h', pos: [0, 2.8e6, 0] },
    { id: 'kitchen', kind: 'eden:room', parent: 'low', pos: at(0), outline: square }, { id: 'hall', kind: 'eden:room', parent: 'low', pos: at(6), outline: square },
    { id: 'loft', kind: 'eden:room', parent: 'up', pos: at(0), outline: square },
    // chairs a room's own; one set down on the floor in the kitchen; a sofa with a cushion that is a seat of its own
    { id: 'chair', kind: 'eden:chair', parent: 'kitchen', pos: at(1) }, { id: 'chair2', kind: 'eden:chair', parent: 'kitchen', pos: at(-1) },
    { id: 'stool', kind: 'eden:stool', parent: 'low', pos: at(0, 1) }, { id: 'sofa', kind: 'eden:sofa', parent: 'low', pos: at(0, -1) },
    { id: 'cushion', kind: 'eden:cushion', parent: 'sofa', pos: at(0) }, { id: 'hallchair', kind: 'eden:chair', parent: 'hall', pos: at(0) },
    { id: 'hallstool', kind: 'eden:stool', parent: 'low', pos: at(6) }, { id: 'loftbed', kind: 'eden:bed', parent: 'loft', pos: at(0) },
    { id: 'bench', kind: 'eden:bench', parent: 'g', pos: at(0) },
    { id: 'me', kind: 'souls:body', soul: 'soul-me', parent: 'low', pos: at(0.5) }, { id: 'bo', kind: 'souls:body', soul: 'soul-bo', parent: 'low', pos: at(-0.5) },
  ].map((r) => ({ name: r.id, path: [], children: 0, ...r, ...more[r.id] }));
  return new Map(rows.map((r) => [r.id, r]));
}
const look = (rows, me = 'soul-me') => brief(rows, { me });
const HERE = ['low', 'chair', 'chair2', 'stool', 'cushion'];

test('sitting down changes no count: both in the kitchen, each counts the other, whoever stands or sits and on what', () => {
  for (const mine of HERE) for (const his of HERE) {
    const rows = house({ me: { parent: mine, pos: [0, 0, 0] }, bo: { parent: his, pos: [0, 0, 0] } });
    assert.equal(look(rows).bodies, 1, `I in ${mine}, Bo in ${his}`);
    assert.equal(look(rows, 'soul-bo').bodies, 1, `Bo in ${his}, I in ${mine}`);
    assert.equal(look(rows).room.name, 'kitchen', `I in ${mine}`);
  }
});

test('one in the next room, upstairs in a room of the same outline, or outside is not in mine, standing or seated', () => {
  const away = [['low', [6e6, 0, 0]], ['hallchair'], ['hallstool'], ['up'], ['loftbed'], ['bench'], ['g'], ['not in the copy']];
  for (const mine of HERE) for (const [his, pos = [0, 0, 0]] of away) {
    const rows = house({ me: { parent: mine, pos: [0, 0, 0] }, bo: { parent: his, pos } });
    assert.equal(look(rows).bodies, 0, `I in ${mine}, Bo in ${his}`);
    if (rows.has(his)) assert.equal(look(rows, 'soul-bo').bodies, 0, `Bo in ${his}, I in ${mine}`);
  }
});

test('I am never counted, two on one seat are two, and one who is counted is counted once', () => {
  const rows = house({ me: { parent: 'sofa' }, bo: { parent: 'sofa' } });
  assert.equal(look(rows).bodies, 1);
  rows.set('cy', { ...rows.get('bo'), id: 'cy', name: 'cy', soul: 'soul-cy', parent: 'low', pos: [0, 0, 0] });
  assert.equal(look(rows).bodies, 2);
  rows.delete('bo'); rows.delete('cy');
  assert.equal(look(rows).bodies, 0);
});

test('on a chair set down on the floor I am in the room the chair stands in, and see what is in it', () => {
  const rows = house({ me: { parent: 'stool', pos: [0, 0, 0] } }), at = whereOf(rows, 'soul-me');
  assert.deepEqual([at.seat.id, at.room.id, at.floor.id], ['stool', 'kitchen', 'low']);
  assert.deepEqual(look(rows).here.sort(), ['chair', 'chair2', 'sofa']);
  assert.ok(inSight(rows, 'soul-me').has('chair') && inSight(rows, 'soul-me').has('stool') && !inSight(rows, 'soul-me').has('hallstool'));
  // On a landing, in no room's outline: the floor, as for one who stands there.
  rows.set('stool', { ...rows.get('stool'), pos: [0, 0, 9e6] });
  assert.equal(whereOf(rows, 'soul-me').room.id, 'low');
});

test('out of doors one who sits counts as one who stands', () => {
  const rows = house({ me: { parent: 'g', pos: [0, 0, 0] }, bo: { parent: 'g', pos: [1e6, 0, 0] } }), standing = look(rows).bodies;
  rows.set('bo', { ...rows.get('bo'), parent: 'bench', pos: [0, 0, 0] });
  assert.equal(standing, 1);
  assert.equal(look(rows).bodies, standing);
});
