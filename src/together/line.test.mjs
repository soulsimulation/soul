// soulsimulation/soulsimulation#9143: the line for a full role, as this client sends it and hears of it.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DONE, LAPSED, LASTS_US, ORDER, ORDER_ENDED, PLACE, QUEUE, TAKE, lineIntent, lineLine, lineNotes, nth } from './line.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, [me, body, other, thing] = [1, 2, 3, 4].map(id), order = id(9);

test('the order names the role\'s own join, its link and how many it takes, in the kind\'s namespace', () => {
  assert.deepEqual(lineIntent({ thing, kind: 'test:round_table', enter: 'sit_in', role: 'member', most: 4, nowUs: 5_000_000.4 }),
    { verb: QUEUE, target: thing, params: { 1: 'test:sit_in', 2: 'test:member', 3: 4 }, expiry: 5_000_000 + LASTS_US });
  assert.equal(lineIntent({ thing, kind: 'test:round_table', enter: 'sit_in', role: 'member', most: 4, nowUs: NaN }).code, 'clock-unknown');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(nth), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
});

test('its own line is told: each place, the offer with the join that takes it, a lost turn with why; another body\'s line says nothing', () => {
  const state = { orders: new Map(), places: new Map(), roles: new Map([[thing, 'member']]) }, mine = [me, body];
  const opened = { name: ORDER, fields: { 1: order, 2: QUEUE, 3: thing } };
  assert.deepEqual(lineNotes(other, [opened, { name: PLACE, fields: { 1: order, 2: 1 } }], mine, state), [], 'another body\'s line');
  assert.equal(state.orders.size, 0);
  // the order, then this Soul's place, twice as the line moves up
  assert.deepEqual(lineNotes(body, [opened, { name: PLACE, fields: { 1: order, 2: 3 } }], mine, state), [{ what: 'place', thing, place: 3, role: 'member' }]);
  assert.deepEqual(lineNotes(body, [{ name: PLACE, fields: { 1: order, 2: 1 } }], mine, state), [{ what: 'place', thing, place: 1, role: 'member' }]);
  assert.equal(state.places.get(thing), 1);
  // an order this client does not know (a seat's own line, a follow) says nothing; nor does a seat's take, which has no until
  assert.deepEqual(lineNotes(body, [{ name: PLACE, fields: { 1: id(77), 2: 1 } }, { name: TAKE, fields: { 1: order, 2: thing, 3: 'eden:sit' } }], mine, state), []);
  const offer = lineNotes(body, [{ name: TAKE, fields: { 1: order, 2: thing, 3: 'test:sit_in', 5: 99_000_000 } }], mine, state);
  assert.deepEqual(offer, [{ what: 'offered', thing, act: 'sit_in', role: 'member', until_us: 99_000_000 }]);
  const told = lineLine(offer[0]);
  assert.deepEqual({ kind: told.kind, what: told.what, activity: told.activity, role: told.role }, { kind: 'member', what: 'place-free', activity: thing, role: 'member' });
  assert.equal(told.try, `it is kept for you for 20 s: \`join ${thing} member\` now`);
  // not taken in time: told why, with the way back into the line
  const lost = lineNotes(body, [{ name: ORDER_ENDED, fields: { 1: order, 2: LAPSED } }], mine, state);
  assert.deepEqual(lost, [{ what: 'ended', thing, why: LAPSED, role: 'member' }]);
  assert.match(lineLine(lost[0]).note, /^you lost your turn: the place was offered to you and not taken within 20 s$/);
  assert.equal(lineLine(lost[0]).try, `to wait again, from the back: \`join ${thing} member --wait-in-line\`; or end the turn`);
  assert.deepEqual([state.orders.size, state.places.size, state.roles.size], [0, 0, 0]);
  // taken: the join's own answer says it; the line's end says nothing
  state.roles.set(thing, 'member');
  lineNotes(body, [opened], mine, state);
  assert.deepEqual(lineNotes(body, [{ name: ORDER_ENDED, fields: { 1: order, 2: DONE } }], mine, state), []);
  // a place is news (no turn); one who walked off left the line; a role this client did not ask for names the act
  assert.equal(lineLine({ what: 'place', thing, place: 2 }).try, undefined);
  assert.equal(lineLine({ what: 'place', thing, place: 2 }).note, 'you are 2nd in line');
  assert.deepEqual([lineLine({ what: 'ended', thing, why: 'souls:order-displaced' }).note, lineLine({ what: 'ended', thing, why: 'souls:order-displaced' }).try], ['you left the line', undefined]);
  assert.equal(lineLine({ what: 'offered', thing, act: 'post_question' }).try, `it is kept for you for 20 s: \`act post_question:${thing}\` now`);
});
