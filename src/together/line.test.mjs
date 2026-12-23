// soulsimulation/soulsimulation#9143: the line for a full role, as this client sends it and hears of it.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DONE, LAPSED, LASTS_US, ORDER, ORDER_ENDED, PLACE, QUEUE, TAKE, holdsBack, keptLines, lagging, lineIntent, lineLine, lineNotes, linesOf, nth } from './line.mjs';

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
  assert.deepEqual(lineNotes(body, [{ name: ORDER_ENDED, fields: { 1: order, 2: DONE } }], mine, state), [{ what: 'done', thing }]);
  // a place is news (no turn); one who walked off left the line; a role this client did not ask for names the act
  assert.equal(lineLine({ what: 'place', thing, place: 2 }).try, undefined);
  assert.equal(lineLine({ what: 'place', thing, place: 2 }).note, 'you are 2nd in line');
  assert.deepEqual([lineLine({ what: 'ended', thing, why: 'souls:order-displaced' }).note, lineLine({ what: 'ended', thing, why: 'souls:order-displaced' }).try], ['you left the line', undefined]);
  assert.equal(lineLine({ what: 'offered', thing, act: 'post_question' }).try, `it is kept for you for 20 s: \`act post_question:${thing}\` now (any words it takes: \`inspect ${thing}\`)`);
});

// The place is kept for 20 s, less than an agent's turn, and the Soul said yes when it asked to wait: the client sends
// the role's join itself when the place is offered, and wakes the Soul with what came of it.
test('the client takes an offered place itself: a role it asked for, nothing else of the Soul\'s under way, not told to stop', () => {
  assert.equal(holdsBack({ role: 'member', others: [], stopped: false }), null);
});

test('it does not take the place for a Soul that has left the line: an offer for an order that has ended says nothing', () => {
  const state = { orders: new Map(), places: new Map(), roles: new Map([[thing, 'member']]) }, mine = [me, body];
  lineNotes(body, [{ name: ORDER, fields: { 1: order, 2: QUEUE, 3: thing } }, { name: PLACE, fields: { 1: order, 2: 1 } }], mine, state);
  assert.deepEqual(lineNotes(body, [{ name: ORDER_ENDED, fields: { 1: order, 2: 'souls:order-cancelled' } }], mine, state).map((n) => n.what), ['ended']);
  assert.deepEqual(lineNotes(body, [{ name: TAKE, fields: { 1: order, 2: thing, 3: 'test:sit_in', 5: 99_000_000 } }], mine, state), []);
});

test('a client started again knows its lines from its saved state, until the order is over; an offer whose order it did not see begin is its own too', () => {
  const state = { orders: new Map([[order, thing]]), places: new Map([[thing, 2]]), roles: new Map([[thing, 'member'], [other, 'player']]), sequences: new Map([[thing, 12], [other, 13]]) };
  const kept = JSON.parse(JSON.stringify(keptLines(state, [], 1000)));
  const until = 1000 + LASTS_US / 1000;
  assert.deepEqual(kept, [{ thing, role: 'member', order, place: 2, sequence: 12, until }, { thing: other, role: 'player', sequence: 13, until }]);
  assert.deepEqual(keptLines(state, kept, 9000), kept, 'the time it is over by is the first one kept');
  assert.deepEqual(linesOf(kept, 2000), state);
  for (const none of [linesOf(kept, until), linesOf(undefined), linesOf([null, {}])]) assert.equal(none.roles.size, 0);
  assert.equal(lineLine({ what: 'place', thing, place: 2, again: true }).note, 'your client started again: you were 2nd in line, and it still takes the place for you when it is yours');
  const away = lineLine({ what: 'place', thing, role: 'member', place: 2, again: true, off_s: 75 });
  assert.equal(away.note, 'your client was away from the world for 75 s: you were 2nd in line then. If you still are, it takes the place for you when it is yours; if your turn came meanwhile, the place was passed on');
  assert.match(away.try, /`look .*`; to wait again, from the back: `join .* member --wait-in-line`/);
  // the order began while the client was away: its offer names the thing, and the role asked for there is known
  const again = linesOf([kept[1]], 2000);
  assert.deepEqual(lineNotes(body, [{ name: TAKE, fields: { 1: order, 2: other, 3: 'test:sit_in', 5: 99 } }], [me, body], again), [{ what: 'offered', thing: other, act: 'sit_in', role: 'player', until_us: 99 }]);
});

test('it does not take the place while another act or order of the Soul\'s own is under way: the Soul is told the offer, and why', () => {
  assert.equal(holdsBack({ role: 'member', others: [12] }), 'busy');
  assert.equal(holdsBack({ role: 'member', others: ['plan'] }), 'busy');
  const l = lineLine({ what: 'offered', thing, act: 'sit_in', role: 'member', held: 'busy' });
  assert.equal(l.note, 'the place you waited in line for is free, and yours to take (your client did not take it for you: another act of yours is under way)');
  assert.equal(l.try, `it is kept for you for 20 s: \`join ${thing} member\` now`);
});

test('it does not take the place when it has been told to stop; nor for an order it did not send by join', () => {
  assert.equal(holdsBack({ role: 'member', stopped: true }), 'stopped');
  assert.equal(holdsBack({ role: 'member', others: [12], stopped: true }), 'stopped');
  assert.match(lineLine({ what: 'offered', thing, act: 'sit_in', role: 'member', held: 'stopped' }).note, /your client did not take it for you: it was told to stop\)$/);
  assert.equal(holdsBack({ role: undefined }), 'no-role');
  assert.equal(lineLine({ what: 'offered', thing, act: 'post_question', held: 'no-role' }).note, 'the place you waited in line for is free, and yours to take');
});

test('what came of the client\'s own join wakes the Soul: it has the place, or the refusal with its next step', () => {
  const took = lineLine({ what: 'taken', thing, role: 'member' });
  assert.deepEqual({ kind: took.kind, what: took.what, activity: took.activity, role: took.role, note: took.note }, { kind: 'member', what: 'place-taken', activity: thing, role: 'member', note: 'you have the place you waited in line for: your client took it for you' });
  assert.equal(took.try, `you are in: \`look ${thing}\` for your moves`);
  const not = lineLine({ what: 'not-taken', thing, role: 'member', code: 'place-way-taken', detail: 'somebody stands in the way', next: 'ask again once it has moved' });
  assert.deepEqual({ what: not.what, code: not.code }, { what: 'place-not-taken', code: 'place-way-taken' });
  assert.equal(not.note, 'the place you waited in line for came free and your client sent your join; it was refused: somebody stands in the way');
  assert.equal(not.try, `ask again once it has moved; you are out of the line: to wait again, from the back: \`join ${thing} member --wait-in-line\``);
});

test("a join the client's own copy refuses while it lags is asked again; one the world refused is not", () => {
  // the offer came before the entry in which the place was left: the copy still shows it held, nothing was sent
  assert.equal(lagging({ ok: false, code: 'role-taken', detail: 'white by Ada' }), true);
  assert.equal(lagging({ ok: false, code: 'seats-full' }), true);
  // sent and refused by the world, or refused for another reason, or done: the one send is used
  assert.equal(lagging({ ok: false, code: 'role-taken', sent: true, sequence: 7 }), false);
  assert.equal(lagging({ ok: false, code: 'place-line-waits', sequence: 7 }), false);
  assert.equal(lagging({ ok: false, code: 'too-far' }), false);
  assert.equal(lagging({ ok: true, joined: 't' }), false);
});
