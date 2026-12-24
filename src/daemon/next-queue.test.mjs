// K25 (#6076): the queue `next` reads: nothing lost between runs or across a restart, nothing handed again once taken.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { movesHeld } from '../together/join.mjs';
import { moveNotes } from '../together/members.mjs';
import { GATHERING_WAKE_MS, HAND_AGAIN_MS, MOST, NextQueue, moveOver, turnOver } from './next-queue.mjs';
import { lineOf } from './stream-lines.mjs';

const mail = (id) => ({ kind: 'mail', id, text: `hello ${id}`, at: '2026-12-05T10:00:00Z', serving: false });
const called = (words) => ({ kind: 'called', from: 'Otto', words, whisper: false, untrusted: true, n: 7 });
const invite = { kind: 'invite', what: 'offered', word: 'carry', offer: 'o1', untrusted: true };

test('an invitation and a name called between two runs are handed to the next, in delivery order', () => {
  const q = new NextQueue();
  q.add(called('Wren, come here'), 0);
  q.add(invite, 0);
  q.add(mail('m1'), 0);
  const got = q.hand(1);
  assert.deepEqual(got.map((l) => l.kind), ['mail', 'invite', 'called']);
  assert.ok(got.every((l) => typeof l.qid === 'string' && !l.again && l.n === undefined));
});

test('taken is never handed again: a message an act serves, a hundred runs later', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0);
  assert.equal(q.hand(1).length, 1);
  q.take(2); // the turn's act --for m1, which serves it
  const serving = () => true;
  for (let k = 0; k < 100; k++) assert.deepEqual(q.hand(3 + k, { start: true, serving }), []);
  q.add(mail('m1'), 5); // given again at a sign-in: still the same, taken message
  assert.deepEqual(q.hand(HAND_AGAIN_MS * 2, { start: true, serving }), []);
  assert.equal(q.closed('m1'), true);
  assert.deepEqual(q.view(), { waiting: 0, handed: 0, taken: 0 });
});

test('a message is handed until taken: a new listener is given it at once, again; else after ten minutes; at most three hands', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0);
  assert.equal(q.hand(0).length, 1);
  assert.deepEqual(q.hand(1000), []); // the same listener's next read: not due yet
  const again = q.hand(2000, { start: true }); // the harness restarted
  assert.equal(again.length, 1); assert.equal(again[0].again, true);
  assert.equal(q.hand(2000 + HAND_AGAIN_MS).length, 1); // third hand, after ten minutes
  assert.deepEqual(q.hand(2000 + 2 * HAND_AGAIN_MS, { start: true }), []); // left to automation
});

test('souls#7405: a line with no message to close is handed once, to no new listener and never after ten minutes', () => {
  const q = new NextQueue();
  q.add(called('Wren?'), 0);
  q.add(invite, 0);
  assert.equal(q.hand(0).length, 2);
  // The chat read them and ran no command: each new `next` (a new listener) and every later read is handed nothing.
  for (let k = 1; k <= 200; k++) assert.deepEqual(q.hand(k * 2300, { start: true }), [], `read ${k}`);
  assert.deepEqual(q.hand(10 * HAND_AGAIN_MS, { start: true }), []);
  assert.equal(q.items.length, 0, 'taken as handed');
});

test('souls#7405: a line cut to fit a reader is not taken: the next read hands it', () => {
  const q = new NextQueue();
  q.add(called('Wren?'), 0);
  const [line] = q.hand(0);
  assert.equal(q.unhand([line.qid]), 1);
  assert.equal(q.hand(1).length, 1);
  assert.deepEqual(q.hand(2, { start: true }), []);
});

test('a message the world has not given this process yet is kept back, not dropped', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0);
  assert.deepEqual(q.hand(1, { open: () => false }), []);
  assert.equal(q.hand(2, { open: () => true }).length, 1);
});

test('the queue outlives the process: a snapshot restores waiting and handed items and the numbering', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0); q.add(called('Wren'), 0);
  q.hand(1);
  q.add(called('Wren again'), 2);
  const r = new NextQueue(JSON.parse(JSON.stringify(q.snapshot())));
  const got = r.hand(3, { start: true });
  // The message handed and not taken is given to the new listener again; the name called was taken as handed.
  assert.deepEqual(got.map((l) => [l.kind, Boolean(l.again)]), [['mail', true], ['called', false]]);
  r.add(called('Wren, third'), 4);
  assert.equal(new Set(r.items.map((i) => i.id)).size, r.items.length);
});

test('bounded: words of others go first, the owner\'s messages never', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0);
  for (let k = 0; k < MOST + 10; k++) q.add(called(`Wren ${k}`), k);
  assert.equal(q.items.length, MOST);
  assert.ok(q.items.some((i) => i.id === 'm1'));
  assert.equal(q.hand(100).at(-1).words, `Wren ${MOST + 9}`);
});

test('a message taken and neither served nor closed is handed again after ten minutes, three times in all', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0);
  assert.equal(q.hand(0).length, 1);
  q.take(1); // a `look`: the turn has it, and nothing serves it
  assert.deepEqual(q.hand(HAND_AGAIN_MS, { start: true }), []);
  const again = q.hand(HAND_AGAIN_MS + 1);
  assert.equal(again.length, 1); assert.equal(again[0].again, true);
  q.take(HAND_AGAIN_MS + 2);
  assert.equal(q.hand(2 * HAND_AGAIN_MS + 2).length, 1); // the third hand
  q.take(2 * HAND_AGAIN_MS + 3);
  assert.deepEqual(q.hand(10 * HAND_AGAIN_MS, { start: true }), []); // never a fourth
  q.add(mail('m1'), 10 * HAND_AGAIN_MS); // nor when the world gives it again
  assert.deepEqual(q.hand(11 * HAND_AGAIN_MS, { start: true }), []);
});

test('stream and next read one queue: a message is printed by one of them, once, until it is due again', () => {
  const q = new NextQueue();
  q.add(mail('m1'), 0); q.add(mail('m2'), 0);
  assert.equal(q.claim('m1', 1, { via: 'stream' }), true); // the stream printed m1
  assert.deepEqual(q.hand(2, { start: true }).map((l) => l.id), ['m2']); // next: only m2
  assert.equal(q.claim('m2', 3, { via: 'stream', start: true }), false); // a new stream: m2 is next's
  assert.equal(q.claim('m1', 3, { via: 'stream', start: true }), true); // and m1 again, its own, not taken
  q.take(4);
  assert.equal(q.claim('m1', 5, { via: 'stream', start: true }), false);
  assert.deepEqual(q.hand(6, { start: true }), []);
  assert.equal(q.claim('unknown', 7, { via: 'stream' }), true);
  // `next` handed m2 and its turn closed it: a stream that reads the old event later does not print it.
  q.closed('m2');
  assert.equal(q.claim('m2', 8, { via: 'stream', open: () => false }), false);
});

test('souls#7209: an activity this Soul joined ended (a member line with its try) wakes next; other member words do not', async () => {
  const { lineOf } = await import('./stream-lines.mjs');
  const q = new NextQueue();
  assert.equal(q.add(lineOf({ kind: 'activity', what: 'joined', activity: 'a-1', who: 'Ada' }), 0), false);
  assert.equal(q.add(lineOf({ kind: 'activity', what: 'ended', activity: 'a-1', next: 'it is over: `leave a-1`' }), 0), true);
  q.add(called('Wren!'), 0);
  const got = q.hand(1);
  assert.deepEqual(got.map((l) => [l.kind, l.try ?? null]), [['member', 'leave a-1'], ['called', null]]);
});

test('kinds that never need a turn are not queued', () => {
  const q = new NextQueue();
  for (const kind of ['heard', 'daemon', 'member', 'calendar', 'wake', 'error']) assert.equal(q.add({ kind }), false);
  assert.equal(q.items.length, 0);
});

test('#8306: the end of a gathering whose time is up waits a moment for the world to let this Soul out, or goes with anything else', () => {
  const q = new NextQueue(), end = { kind: 'member', what: 'ended', activity: 'a-1', over: true, try: 'leave a-1' };
  assert.equal(q.add(end, 1000), true);
  assert.deepEqual(q.hand(1000), [], 'not at once: the exit starts after the word');
  assert.equal(q.wakeAt(1000), 1000 + GATHERING_WAKE_MS);
  assert.equal(q.hand(1000 + GATHERING_WAKE_MS).length, 1, 'then handed once');
  assert.deepEqual(q.hand(9000), []);
  q.add(end, 10_000);
  q.add({ kind: 'mail', id: 'm_1', text: 'hi' }, 10_100);
  assert.deepEqual(q.hand(10_100).map((l) => l.kind), ['mail', 'member'], 'with the owner\'s message, at once');
  q.add(end, 20_000);
  assert.equal(q.hand(20_000, { all: true }).length, 1, 'a turn\'s read takes it at once');
});

test('#8472: a line keeps its own item; the queue\'s id is its qid, and a line cut to fit goes back by it', () => {
  const q = new NextQueue();
  // any queued line with an item of its own (an invite naming the calendar item it is for)
  q.add({ ...invite, item: 'cd5c-80' }, 0);
  const [line] = q.hand(0);
  assert.equal(line.item, 'cd5c-80', 'the line\'s own item, as the line had it');
  assert.equal(typeof line.qid, 'string');
  assert.notEqual(line.qid, line.item);
  assert.equal(q.unhand([line.qid]), 1);
  const [again] = q.hand(1);
  assert.deepEqual([again.item, again.qid], ['cd5c-80', line.qid]);
});

test('#8472: a handed calendar line keeps its own item beside the queue\'s qid, and a cut one goes back by its qid', async () => {
  const { lineOf } = await import('./stream-lines.mjs');
  const { cutToFit } = await import('./next-queue.mjs');
  const cal = lineOf({ kind: 'calendar', what: 'posted', item: 'cd5c-80' }, {});
  assert.deepEqual(cal, { kind: 'calendar', what: 'posted', item: 'cd5c-80' });
  // As the daemon logs it, a calendar line needs no turn: `add` refuses it, so `next` never hands it on this path.
  assert.equal(new NextQueue().add(cal, 0), false);
  // `hand` and `cutToFit` read no kind: a calendar line in a saved queue is handed as any line is.
  const q = new NextQueue({ items: [{ id: 'calendar-1', kind: 'calendar', line: cal, state: 'waiting', at: 0, hands: 0 }], n: 1 });
  q.add(mail('m1'), 0);
  const handed = q.hand(1);
  const line = handed.find((l) => l.kind === 'calendar');
  assert.deepEqual([line.item, line.qid], ['cd5c-80', 'calendar-1'], 'its own item, and the queue\'s id beside it');
  // A reader's budget that fits only the owner's message: the calendar line is cut and unhanded by its qid.
  const fit = cutToFit(handed, 1, 's_me', { queue: q, wakes: null });
  assert.deepEqual(fit.lines.map((l) => l.kind), ['mail']);
  assert.deepEqual(fit.left, { calendar: 1 });
  assert.deepEqual(q.view(), { waiting: 1, handed: 1, taken: 0 });
  const [again] = q.hand(2);
  assert.deepEqual([again.kind, again.item, again.qid], ['calendar', 'cd5c-80', 'calendar-1']);
});

test('soulsimulation#9215: a `your turn` a listener has not read is dropped once that turn is over; one still held stays', () => {
  const q = new NextQueue(), turn = (activity) => ({ kind: 'member', what: 'your-turn', activity, note: 'your turn', try: 'look' });
  for (const t of ['t1', 't2']) q.add(turn(t), 0);
  q.add(mail('m1'), 0);
  assert.equal(q.drop(turnOver(new Set(['t2']))), 1);
  assert.equal(q.drop(turnOver(new Set(['t2']))), 0, 'nothing more to drop');
  assert.deepEqual(q.hand(1).map((l) => l.activity ?? l.id), ['m1', 't2']);
});

test('soulsimulation#9249: the shipped card table: a `your move: deal` not read before the deal is dropped by it, for every player and the dealer', () => {
  const entry = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/games/card_table.json', import.meta.url), 'utf8')), T = 'cd5c-9';
  const table = (linked, state) => new Map([[T, { id: T, kind: 'eden:card_table', name: 'Card table', linked, state }]]), at = { 'eden:player': ['cd5c-1', 'cd5c-2', 'cd5c-3'] };
  const before = table(at), after = table({ ...at, 'eden:turn': ['cd5c-1'] });
  for (const me of at['eden:player']) {
    const open = (rows) => movesHeld(rows, { mine: [me], entryOf: () => entry }), q = new NextQueue();
    const told = moveNotes(before, new Map(), open(before), () => entry);
    assert.deepEqual(told.map((n) => n.command), [`act deal:${T}`], 'before the deal it is told');
    for (const n of told) q.add(lineOf(n), 0);
    assert.equal(q.drop(moveOver(open(before))), 0, 'nobody has dealt: kept');
    assert.ok(moveOver(open(after))(told[0]), 'the note `wait` keeps goes too');
    assert.equal(q.drop(moveOver(open(after))), 1);
    assert.deepEqual(q.hand(1), [], 'nobody is told to deal');
    assert.deepEqual(moveNotes(after, open(before), open(after), () => entry), []);
    // the round over and a new hand to deal: told again, and a line that waits then is about a move that is open
    const again = moveNotes(before, open(after), open(before), () => entry);
    assert.deepEqual(again.map((n) => n.command), [`act deal:${T}`]);
    for (const n of again) q.add(lineOf(n), 2);
    assert.equal(q.drop(moveOver(open(before))), 0);
    assert.equal(q.hand(3).length, 1);
  }
});

test('soulsimulation#9249: a line of two moves goes with the one it names; other lines stay', () => {
  const over = moveOver(new Map([['t1', ['b']]])), move = (f) => ({ kind: 'member', what: 'your-move', activity: 't1', moves: ['a', 'b'], try: `your move: \`act ${f}:t1 x=<text>\`` });
  assert.deepEqual([over(move('a')), over(move('b')), over({ ...move('b'), activity: 't2' }), over({ kind: 'member', what: 'your-turn', activity: 't2' })], [true, false, true, false]);
});

test('soulsimulation#9110: where to stand to hold a part waits once for a crew, the newest, and goes when the hold is taken or the crew ends', () => {
  const q = new NextQueue(), out = (activity, x) => ({ kind: 'member', what: 'hold-out-of-reach', activity, stand_at: [x, 0], try: `stand at ${x},0` });
  q.add(out('crew-1', 1), 0);
  q.add(out('crew-2', 5), 1);
  q.add(out('crew-1', 2), 2);
  assert.deepEqual(q.hand(3).map((l) => [l.activity, l.stand_at[0]]), [['crew-2', 5], ['crew-1', 2]]);
  q.add(out('crew-1', 3), 4);
  q.add(mail('m1'), 4);
  assert.equal(q.drop((l) => l.activity === 'crew-1'), 1, 'its hands are on the part');
  assert.equal(q.drop(() => true), 0, 'an owner\'s message is never let go so');
  q.add(out('crew-1', 4), 5);
  q.add({ kind: 'member', what: 'ended', activity: 'crew-1', try: 'end the turn' }, 6);
  assert.deepEqual(q.hand(7).map((l) => l.what ?? l.id), ['m1', 'ended']);
});

// soulsimulation/soulsimulation#10193: `next` says what it printed; until then nothing it was handed is taken.
test('a reader\'s hand that was not printed is no hand: every kind waits again, a message however often, and what may have been read says so', () => {
  const q = new NextQueue(), t = 1e12, start = { start: true, via: 'next', unprinted: true };
  q.add({ kind: 'mail', id: 'm1', text: 'hi' }, t); q.add({ kind: 'invite', from: 'Bo' }, t); q.add({ kind: 'called', from: 'Bo', words: 'Wren!' }, t);
  for (let k = 0; k < 5; k++) {
    const got = q.hand(t + k * 5000, start);
    assert.deepEqual(got.map((l) => [l.kind, l.again === true]), [['mail', k > 0], ['invite', k > 0], ['called', k > 0]]);
    assert.deepEqual(q.hand(t + k * 5000 + 1, start), [], 'another reader is not given them meanwhile');
    q.take(t + k * 5000 + 2); // a command of another turn takes nothing of it
    q.unhand(got.map((l) => l.qid), { again: true });
  }
  // The process ended before the word came: they wait again.
  q.hand(t + 30_000, start);
  const r = new NextQueue(q.snapshot()), got = r.hand(t + 31_000, start);
  assert.deepEqual(got.map((l) => [l.kind, l.again]), [['mail', true], ['invite', true], ['called', true]]);
  r.printed(got.map((l) => l.qid));
  assert.deepEqual(r.hand(t + 32_000, start).map((l) => l.kind), ['mail'], 'printed: only the open message comes again to a new listener, as before');
  // Left out for room: it was not read, and the line does not say again.
  const c = new NextQueue(); c.add({ kind: 'invite', from: 'Bo' }, t); c.unhand(c.hand(t, start).map((l) => l.qid));
  assert.deepEqual(c.hand(t, start).map((l) => l.again), [undefined]);
});

test('soulsimulation#10193: the rest of words cut in pieces waits until their start was printed; one not printed comes whole', () => {
  const t = 1e12, start = { start: true, via: 'next', unprinted: true }, words = 'abcdef';
  const cut = () => { const q = new NextQueue(); q.add({ kind: 'called', from: 'Bo', words }, t); const [l] = q.hand(t, start); q.keepRest(l.qid, 'def', 2); return [q, l.qid]; };
  const [q, id] = cut();
  assert.deepEqual(q.hand(t + 1, start), [], 'another reader is not given the rest before the start is out');
  q.unhand([id], { again: true });
  assert.deepEqual(q.hand(t + 2, start).map((l) => [l.words, l.part, l.again]), [[words, undefined, true]]);
  const [p, qid] = cut();
  p.printed([qid]);
  assert.deepEqual(p.hand(t + 2, start).map((l) => [l.words, l.part, l.again]), [['def', 2, undefined]]);
  const back = new NextQueue(cut()[0].snapshot()); // the process ended in between
  assert.deepEqual(back.hand(t + 2, start).map((l) => [l.words, l.again]), [[words, true]]);
});

test('soulsimulation#10193: a message held back is due again at its time, and is never let go', () => {
  const q = new NextQueue(), t = 1e12, start = { start: true, via: 'next', unprinted: true };
  q.add({ kind: 'mail', id: 'm1', text: 'hi' }, t);
  q.unhand(q.hand(t, start).map((l) => l.qid), { again: true }); q.holdBack(['m1'], t + HAND_AGAIN_MS);
  const kept = JSON.stringify(q.snapshot()), r = new NextQueue(JSON.parse(kept));
  assert.deepEqual([r.hand(t + HAND_AGAIN_MS - 1, start), r.heldUntil(t)], [[], t + HAND_AGAIN_MS]);
  assert.deepEqual(r.hand(t + HAND_AGAIN_MS, start).map((l) => [l.id, l.again]), [['m1', true]]);
  assert.equal(r.heldUntil(t + HAND_AGAIN_MS), null);
  // After a restart, one the gateway gives no more (not open here) ends no wait once its time is past.
  const gone = new NextQueue(JSON.parse(kept)), later = t + HAND_AGAIN_MS + 1;
  assert.equal(gone.heldUntil(t), t + HAND_AGAIN_MS);
  assert.deepEqual([gone.hand(later, { ...start, open: () => false }), gone.heldUntil(later)], [[], null]);
});
