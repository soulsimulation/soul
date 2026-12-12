// souls#7892: the line the first answer after pairing starts with: which Soul is the owner's, where, in which world,
// and its link, in the world's own words.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { placeWords, spotOfLook, spotWords, whereLine } from './where-line.mjs';

const see = 'https://soul.game/w/eden/#soul/s_abababababababababababababababab-0';

test('souls#7892: name, the named place holding the body, the world and the link, in one line', () => {
  assert.equal(whereLine({ name: 'Ash', spot: { place: 'Fountain Square' }, world: 'Eden', see }), `You are Ash, at Fountain Square in Eden: ${see}`);
  // no place holds it: the nearest named place around it, then its room
  assert.equal(whereLine({ name: 'Ash', spot: { near: 'the fountain' }, world: 'Eden', see }), `You are Ash, by the fountain in Eden: ${see}`);
  assert.equal(whereLine({ name: 'Ash', spot: { room: 'Reading room' }, world: 'Eden' }), 'You are Ash, in Reading room in Eden.');
  // a room named by its kind and counter says nothing: the world alone
  assert.equal(whereLine({ name: 'Ash', spot: { room: 'ground 1' }, world: 'Eden', see }), `You are Ash, in Eden: ${see}`);
  assert.equal(whereLine({ spot: {}, world: 'Eden', see }), `Your Soul is in Eden: ${see}`);
  assert.equal(whereLine({ name: 'Ash' }), 'You are Ash.');
});

test('souls#7892: a name written as an id reads as words; a title stays as the world wrote it', () => {
  assert.equal(placeWords('commons-mown-lawn'), 'the commons mown lawn');
  assert.equal(placeWords('place-commons'), 'the commons');
  assert.equal(placeWords('The Fountain'), 'The Fountain');
  assert.equal(placeWords('  '), null);
  assert.equal(spotWords({ place: '', near: 'place-commons-kitchen' }), 'by the commons kitchen');
});

test('souls#7892: a look gives the place, the nearest card with a distance and the room; none while not in the world', () => {
  const look = { room: { name: 'ground 1' }, place: { name: 'commons-mown-lawn' },
    outward: [{ name: 'place 0', kind: 'souls:place' }, { name: 'trees-meadow-tufts-1', away: '1 m' }, { name: 'place-commons', away: '5.2 m' }] };
  assert.deepEqual(spotOfLook(look), { place: 'commons-mown-lawn', near: 'trees-meadow-tufts-1', room: 'ground 1' });
  assert.deepEqual(spotOfLook({ ...look, not_in_world: 'arriving' }), {});
  assert.deepEqual(spotOfLook(null), {});
});
