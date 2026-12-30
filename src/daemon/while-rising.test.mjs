// soulsimulation/soulsimulation#11857: what is asked of a Soul that is still getting up goes once it stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RISING_MOST_MS, getsUp, needsLegs, untilStanding } from './while-rising.mjs';

const forms = { t: { leave_black: { steps: [{ step: 'rise' }] }, sit_black: { steps: [{ step: 'walk_to' }, { step: 'sit' }] } } };
const formOf = (id, form) => forms[id]?.[form];

test('which acts get a body up: the rise, and a form that begins with one', () => {
  assert.equal(getsUp({ verbs: ['eden:rise'] }, formOf), true);
  assert.equal(getsUp({ verbs: ['eden:leave_black'], target: 't' }, formOf), true);
  assert.equal(getsUp({ verbs: ['eden:sit_black'], target: 't' }, formOf), false);
  assert.equal(getsUp({ verbs: ['eden:walk'], target: 'x' }, formOf), false);
  assert.equal(getsUp(undefined, formOf), false);
});

test('which acts wait for it: a walk, a sit and a lie; not the rise, not a form or a word', () => {
  const of = (...verbs) => needsLegs(verbs.map((verb) => ({ verb })));
  assert.deepEqual([of('eden:walk'), of('eden:sit', 'eden:lie'), of('eden:rise'), of('eden:walk', 'eden:pour'), of()], [true, true, false, false, false]);
});

/** A clock that only `sleep` moves. */
function world({ stands = Infinity, newer = Infinity } = {}) {
  let t = 0;
  return { at: () => t, now: () => t, sleep: async (ms) => { t += ms; }, held: () => t < stands, newest: () => (t >= newer ? 8 : 7) };
}

test('it waits until the Soul stands, never past the most, and not at all for one who is not getting up', async () => {
  for (const [stands, waited] of [[1700, 1700], [0, 0], [Infinity, RISING_MOST_MS]]) {
    const w = world({ stands });
    assert.equal(await untilStanding(w), false);
    assert.equal(w.at(), waited);
  }
});

test('a newer act that went meanwhile: this one is not sent after it', async () => {
  const w = world({ stands: 1700, newer: 400 });
  assert.equal(await untilStanding(w), true);
  assert.equal(w.at(), 400);
});
