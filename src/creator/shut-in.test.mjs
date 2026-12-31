// soulsimulation/soulsimulation#12090: a house moved where nobody can walk in, as the world's note says it, and a thing put half into one.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { halfIn, INTO_M, shutIn } from './shut-in.mjs';

const S = `cd${'5'.repeat(30)}`, house = { id: `${S}-11491`, under: [`${S}-11492`, `${S}-11493`] }, other = { id: `${S}-7`, under: [`${S}-8`] };

test('a house whose own floor no walk reaches any more is named; what else the edit shuts off is not', () => {
  // the world's words of 29 Dec 2026, a cottage moved into a wood
  const note = 'it shuts off, open until now: a floor of the cottage cd:11491 with 12 things on it and the doorway of the room cd:11493; nearest change: the cottage cd:11491; next: put that elsewhere, or leave it';
  assert.equal(shutIn(note, [other, house]), house.id);
  assert.equal(shutIn(note, [other]), null, 'somebody else\'s house: the note says it, as before');
  assert.equal(shutIn(note.replaceAll('cd:11491', `${S}-11491`), [house]), house.id, 'by its whole id');
  // a window behind which no body can stand is no way in, and the nearest change is nothing shut off
  assert.equal(shutIn('it shuts off, open until now: the window cd:11498; nearest change: a floor of the cottage cd:11491; next: leave it', [house]), null);
  assert.equal(shutIn('it shuts off, open until now: a floor of the shop cd:99 (nearest change: a floor of the cottage cd:11491) and the window cd:3; next: leave it', [house]), null);
  assert.equal(shutIn('it shuts off, open until now: a floor of the shop cd:1149; next: leave it', [house]), null, 'another number that begins the same');
  for (const none of [undefined, '', 'with it went 25 things']) assert.equal(shutIn(none, [house]), null);
});

test('a hull through a wall is half in a house; a bench too near one, a thing in the room and a thing outside are not', () => {
  const room = { id: 'r', outline: [[0, 0], [8, 0], [8, 6], [0, 6]] }, box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  assert.equal(halfIn(box(-6, 1, 3, 5), [room])?.id, 'r');
  assert.equal(halfIn(box(-1, 1, INTO_M - 0.1, 3), [room]), null);
  assert.equal(halfIn(box(1, 1, 7, 5), [room]), null);
  assert.equal(halfIn(box(-6, 1, -1, 5), [room]), null);
  assert.equal(halfIn(box(2, 1, 12, 5), [room, { id: 'q', outline: [[8, 0], [16, 0], [16, 6], [8, 6]] }]), null, 'in two rooms, through the wall between them: in no part outside');
});
