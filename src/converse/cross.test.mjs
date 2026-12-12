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
  // not in a copy still syncing: the one told of within its open time
  const fresh = { ...invited(40, rook), open_s: 60 }, told = { toldAt: () => 1000 };
  assert.equal(invitationFrom([fresh], rowsOf(), mine, rook, { ...told, now: 1000 + 59_000 }), id(40));
  assert.equal(invitationFrom([fresh], rowsOf(), mine, rook, { ...told, now: 1000 + 61_000 }), null, 'past its open time');
  assert.equal(invitationFrom([fresh, { kind: 'activity', what: 'ended', activity: id(40) }], rowsOf(), mine, rook, { ...told, now: 2000 }), null, 'in it, and it ended');
  assert.equal(invitationFrom([fresh], rowsOf(), mine, rook, { ...told, now: 2000, seen: (c) => c === id(40) }), null, 'in the copy once, gone since: withdrawn');
  // two offers from the same Soul: the newest
  assert.equal(invitationFrom([invited(40, rook), invited(41, rook)], rowsOf(conv(40, rook), conv(41, rook)), mine, rook), id(41));
});

test('earlier is the world\'s order of its nodes, by number, not by text', () => {
  assert.equal(earlier(id(9), id(10)), true);
  assert.equal(earlier(id(10), id(9)), false);
  assert.equal(earlier(id(10), id(10)), false);
});

test('an own offer is found in the copy once there and kept to its id', () => {
  const mine = [ivySoul, ivy], rec = { to: rook, before: [id(30)] };
  assert.equal(ownOffer(rowsOf(conv(30, ivy)), mine, rec), null, 'one there before it was sent is not it');
  assert.equal(ownOffer(rowsOf(conv(30, ivy), conv(31, ivy)), mine, rec), id(31));
  assert.equal(ownOffer(rowsOf(conv(31, rook, ivy)), mine, rec), null, 'one another opened is not it');
  assert.equal(ownOffer(rowsOf(conv(31, ivy)), mine, rec, new Set([id(31)])), null, 'another own offer\'s');
  assert.equal(ownOffer(rowsOf(conv(31, ivy, rook)), mine, { ...rec, seen: id(31) }), id(31), 'joined, still its own');
  assert.equal(ownOffer(rowsOf(), mine, { ...rec, seen: id(31) }), null, 'gone');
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
  assert.deepEqual(ivySide.mend, [], 'the earlier offer stays: its Soul sends nothing');
  assert.deepEqual(ivySide.keep, [{ to: rook, before: [], at: 1000, seen: id(10) }], 'and watches it');
  assert.deepEqual(rookSide.mend, [{ accept: id(10), leave: id(11), from: ivy }]);
  assert.deepEqual(rookSide.keep, [], 'mended: done with');
  // the other order, and numbers whose text sorts the other way: the same rule, the other side mends
  const other = crossed(100, 99);
  assert.deepEqual(other.ivySide.mend, [{ accept: id(99), leave: id(100), from: rook }]);
  assert.deepEqual(other.rookSide.mend, []);
  // exactly one accept between them
  assert.equal([...crossed(10, 11).ivySide.mend, ...crossed(10, 11).rookSide.mend].length, 1);
  // once Rook has joined Ivy's (his own gone or not yet), Ivy is told hers was the earlier, once, and lets it go
  for (const rows of [rowsOf(conv(10, ivy, rook)), rowsOf(conv(10, ivy, rook), conv(11, rook))]) {
    const told = crossings({ logged: [invited(11, rook)], rows, mine: [ivySoul, ivy], offers: [{ to: rook, before: [], seen: id(10) }] });
    assert.deepEqual(told, { mend: [], held: [{ kept: id(10), other: id(11), from: rook }], keep: [] });
  }
});

test('an own offer not crossed is watched until it is seen and answered, and an unseen one not past its time', () => {
  const mine = [ivySoul, ivy], rec = { to: rook, before: [], at: 0 };
  // not in the copy yet: kept
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(), mine, offers: [rec], now: 5 }).keep, [rec]);
  // never seen, past its time: let go
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(), mine, offers: [rec], now: UNSEEN_MS + 1 }).keep, []);
  // in the copy, no invitation back: kept with its id
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(conv(20, ivy)), mine, offers: [rec], now: 5 }).keep, [{ ...rec, seen: id(20) }]);
  // Rook accepted it, with no offer of his own: done with, nothing told
  assert.deepEqual(crossings({ logged: [], rows: rowsOf(conv(20, ivy, rook)), mine, offers: [{ ...rec, seen: id(20) }], now: 5 }), { mend: [], held: [], keep: [] });
  // an earlier invitation from Rook does not make it a crossing
  assert.deepEqual(crossings({ logged: [invited(5, rook)], rows: rowsOf(conv(20, ivy, rook)), mine, offers: [{ ...rec, seen: id(20) }], now: 5 }).held, []);
});
