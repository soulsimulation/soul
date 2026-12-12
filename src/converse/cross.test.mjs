// souls#7903 follow-up: one conversation between two Souls who offer each other one (./cross.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { crossings, earlier, invitationFrom, ownOffer, UNSEEN_MS } from './cross.mjs';

const id = (n) => `${'cd'.repeat(16)}-${n}`;
const [ivy, rook, ivySoul, rookSoul] = [id(2), id(3), id(902), id(903)];
const conv = (n, ...bodies) => [id(n), { id: id(n), kind: 'souls:conversation', parent: id(1),
  members: bodies.map((b, k) => ({ role: k ? 'souls:member' : 'souls:opener', body: b })) }];
const rowsOf = (...rows) => new Map([[ivy, { id: ivy, soul: ivySoul }], [rook, { id: rook, soul: rookSoul }], ...rows]);
const invited = (n, from) => ({ kind: 'conversation', what: 'invited', conversation: id(n), from });

test('start to a Soul whose offer is open: that offer is the one to accept; none once declined, lapsed, joined or gone', () => {
  const rows = rowsOf(conv(40, rook)), mine = [ivySoul, ivy];
  assert.equal(invitationFrom([invited(40, rook)], rows, mine, rook), id(40));
  assert.equal(invitationFrom([invited(40, rook)], rows, mine, id(4)), null, 'another Soul\'s offer is not this one');
  assert.equal(invitationFrom([], rows, mine, rook), null, 'never told of one: a start makes one');
  for (const what of ['declined', 'lapsed']) {
    assert.equal(invitationFrom([invited(40, rook), { kind: 'conversation', what, conversation: id(40) }], rows, mine, rook), null, what);
  }
  assert.equal(invitationFrom([invited(40, rook)], rowsOf(conv(40, rook, ivy)), mine, rook), null, 'already in it');
  assert.equal(invitationFrom([invited(40, rook)], rowsOf(), mine, rook), null, 'gone from the copy: over');
  // two offers from the same Soul: the newest
  assert.equal(invitationFrom([invited(40, rook), invited(41, rook)], rowsOf(conv(40, rook), conv(41, rook)), mine, rook), id(41));
});

test('earlier is the world\'s order of its nodes, by number, not by text', () => {
  assert.equal(earlier(id(9), id(10)), true);
  assert.equal(earlier(id(10), id(9)), false);
  assert.equal(earlier(id(10), id(10)), false);
});

test('an own offer is found in the copy once there, kept to its id, and let go once another joins it', () => {
  const mine = [ivySoul, ivy], rec = { to: rook, before: [id(30)] };
  assert.equal(ownOffer(rowsOf(conv(30, ivy)), mine, rec), null, 'one there before it was sent is not it');
  assert.equal(ownOffer(rowsOf(conv(30, ivy), conv(31, ivy)), mine, rec), id(31));
  assert.equal(ownOffer(rowsOf(conv(31, ivy)), mine, rec, new Set([id(31)])), null, 'another own offer\'s');
  assert.equal(ownOffer(rowsOf(conv(31, ivy, rook)), mine, { ...rec, seen: id(31) }), null, 'joined: open no more');
});

// Both clients read the same copy; each was told of the other's offer. Ivy offered first (node 10), Rook second (11).
const crossed = (ivyN, rookN) => {
  const rows = rowsOf(conv(ivyN, ivy), conv(rookN, rook)), now = 1000;
  const ivySide = crossings({ logged: [invited(rookN, rook)], rows, mine: [ivySoul, ivy], offers: [{ to: rook, before: [], at: now }], now });
  const rookSide = crossings({ logged: [invited(ivyN, ivy)], rows, mine: [rookSoul, rook], offers: [{ to: ivy, before: [], at: now }], now });
  return { ivySide, rookSide };
};

test('two offers that crossed end as one conversation, the earlier: the later\'s Soul joins it and takes its own back', () => {
  const { ivySide, rookSide } = crossed(10, 11);
  assert.deepEqual(ivySide.mend, [], 'the earlier offer stays: its Soul does nothing');
  assert.deepEqual(ivySide.keep, [], 'and stops watching it');
  assert.deepEqual(rookSide.mend, [{ accept: id(10), leave: id(11), from: ivy }]);
  // the other order, and numbers whose text sorts the other way: the same rule, the other side mends
  const other = crossed(100, 99);
  assert.deepEqual(other.ivySide.mend, [{ accept: id(99), leave: id(100), from: rook }]);
  assert.deepEqual(other.rookSide.mend, []);
  // run again on either side's result, nothing more is sent: exactly one accept between them
  const all = [...crossed(10, 11).ivySide.mend, ...crossed(10, 11).rookSide.mend];
  assert.equal(all.length, 1);
});

test('an own offer not crossed is watched until it is seen and answered, and an unseen one not past its time', () => {
  const mine = [ivySoul, ivy], rec = { to: rook, before: [], at: 0 };
  // not in the copy yet: kept
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(), mine, offers: [rec], now: 5 }).keep, [rec]);
  // never seen, past its time: let go
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(), mine, offers: [rec], now: UNSEEN_MS + 1 }).keep, []);
  // in the copy, no invitation back: kept with its id
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(conv(20, ivy)), mine, offers: [rec], now: 5 }).keep, [{ ...rec, seen: id(20) }]);
  // Rook accepted it: done with
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(conv(20, ivy, rook)), mine, offers: [{ ...rec, seen: id(20) }], now: 5 }), { mend: [], keep: [] });
});
