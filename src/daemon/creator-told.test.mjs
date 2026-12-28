// soulsimulation/soulsimulation#8823: a creator's change near a Soul, from the world's notice (view item kind 11) to the
// line `events`, `next` and the next answer's `changed` say. The notices are the bytes soulsimulation#9100's hub sends
// (test/fixtures/world-creator-notice.txt), read before that change merged.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../brief/copy.mjs';
import { CreatorTold, EVENT_EDITS_MOST, EVENT_THINGS_MOST, EXPLAINS_MS, Explained, NAMED_MOST, SETTLE_MOST_MS, SETTLE_MS, Using, changedWith, creatorEvent, creatorWords, ownChanged, ownEvent, ownNow, readNotice } from './creator-told.mjs';
import { changedBlock } from '../brief/brief.mjs';
import { NextQueue } from './next-queue.mjs';
import { STREAM_ALL, STREAM_KINDS, kindsOf, lineOf, needsTurn } from './stream-lines.mjs';

const FIXTURE = new URL('../../test/fixtures/world-creator-notice.txt', import.meta.url);
const items = Object.fromEntries(readFileSync(FIXTURE, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' ')).map(([n, hex]) => [n, decode(Buffer.from(hex, 'hex'))]));
const id = (n) => `${'88'.repeat(16)}-${n}`;
const NAMES = { [id(20)]: 'table', [id(21)]: 'chair', [id(22)]: 'stone' };
const names = (i) => NAMES[i] ?? null;
const all = () => true;
/** The event a settled burst makes (what the daemon logs). */
const eventOf = (b, ctx) => creatorEvent(b, ctx)?.event ?? null;
/** The fixture's item `name` again, as the world's next edit (its first sequence `first`). */
const again = (name, first) => new Map([...items[name], [2, first]]);

test('#8823: the world\'s notice reads as moved, added and removed; its count of the rest is not kept', () => {
  assert.deepEqual(readNotice(items.added3), { first: 2, moved: [], added: [id(20), id(21), id(22)], removed: [] });
  assert.deepEqual(readNotice(items.moved2removed1), { first: 3, moved: [id(20), id(21)], added: [], removed: [id(22)] });
  // The forty: sixteen named, and field 7 says 24 more near the body, through walls too.
  assert.equal(Number(items.added40.get(7)), 24, 'the control: the world counts 24 more');
  const forty = readNotice(items.added40);
  assert.equal(forty.added.length, 16);
  assert.equal('more' in forty, false, 'the count is not read');
  // Any other item is not one; nor is a notice that names nothing, whatever it counts.
  assert.equal(readNotice(new Map([[1, 9]])), null);
  assert.equal(readNotice(new Map([[1, 11], [2, 4]])), null);
  assert.equal(readNotice(new Map([[1, 11], [2, 4], [7, 30]])), null);
});

test('#8823: one edit is one line, in plain words, the creator never named', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added3), 0, names, all);
  assert.equal(t.settle(SETTLE_MS - 1), null, 'not yet settled');
  const e = eventOf(t.settle(SETTLE_MS), { name: names, seen: all });
  assert.equal(creatorWords(e), 'The creator added table and 2 more things near you.');
  const l = lineOf(e);
  assert.equal(l.kind, 'creator');
  assert.equal(l.said, 'The creator added table and 2 more things near you.');
  assert.deepEqual(l.things.map((x) => x.id), [id(20), id(21), id(22)]);
  assert.equal(needsTurn(l), false, 'a change to nothing the Soul uses is news');
  assert.doesNotMatch(JSON.stringify(l), /-99/, 'no id of the creator');
  // A second edit later: moved two, removed one, its own line, the removed by its last name.
  t.add(readNotice(items.moved2removed1), 10_000, () => null, all);
  const e2 = eventOf(t.settle(10_000 + SETTLE_MS), { name: names, seen: all });
  assert.equal(creatorWords(e2), 'The creator moved table and 1 more thing and removed a thing near you.');
});

test('#8823: the world\'s count is never said: not for one edit, nor added up over a drag of twenty', () => {
  // One edit of forty: sixteen named, 24 counted by the world.
  const t = new CreatorTold();
  t.add(readNotice(items.added40), 0, () => 'stone', all);
  const e = eventOf(t.settle(SETTLE_MS), { name: () => 'stone', seen: all });
  assert.equal(creatorWords(e), 'The creator added stone and 15 more things near you.');
  const l = lineOf(e);
  assert.equal(l.things.length, NAMED_MOST);
  assert.equal(l.left, 16 - NAMED_MOST, 'only the things it was told of are counted');
  assert.equal('more' in l, false);
  assert.doesNotMatch(JSON.stringify(e) + JSON.stringify(l), /\b24\b/, 'the world\'s 24 is said nowhere');
  // The same notice twenty times over (a drag, each step counting 24 more): one line, the count not added up.
  const d = new CreatorTold();
  for (let i = 0; i < 20; i++) d.add(readNotice(again('added40', 100 + i)), i * 500, () => 'stone', all);
  const dragged = eventOf(d.settle(19 * 500 + SETTLE_MS), { name: () => 'stone', seen: all });
  assert.equal(creatorWords(dragged), 'The creator added stone and 15 more things near you.');
  assert.doesNotMatch(JSON.stringify(dragged) + JSON.stringify(lineOf(dragged)), /\b(24|480)\b/, 'nor 20 x 24');
});

test('#8823: a drag of 20 steps and changes inside one burst are joined: what a thing ended as, once', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added3), 0, names, all);
  // Twenty moves of the table and the chair, a second apart: one burst, settled after the last.
  t.add(readNotice(items.moved2removed1), 500, names, all);
  const drag = { first: 0, moved: [id(20), id(21)], added: [], removed: [] };
  for (let i = 1; i <= 20; i++) { t.add({ ...drag, first: 3 + i }, i * 1000, names, all); assert.equal(t.settle(i * 1000 + 999), null); }
  const b = t.settle(20_000 + SETTLE_MS);
  assert.ok(b);
  const e = eventOf(b, { name: names, seen: all });
  // Added then moved is added; added then removed is nothing to say.
  assert.deepEqual(e.things.map((x) => [x.name, x.how]), [['table', 'added'], ['chair', 'added']]);
  assert.equal(b.edits.length, 22, 'the edits joined');
  assert.equal(e.edits.length, EVENT_EDITS_MOST, 'the event keeps the last few');
  // A drag that goes on for longer than a minute is said once a minute at most.
  const d = new CreatorTold();
  for (let i = 0; i <= 70; i++) d.add({ ...drag, first: i }, i * 1000, names, all);
  assert.equal(d.due(), SETTLE_MOST_MS);
});

test('#8823: a 600-thing edit is one small event', () => {
  const t = new CreatorTold(), many = Array.from({ length: 600 }, (_, i) => id(1000 + i));
  for (let k = 0; k < 40; k++) t.add({ first: k, moved: [], added: k ? [] : many, removed: [], }, k * 100, () => 'brick', all);
  const told = creatorEvent(t.settle(3900 + SETTLE_MS), { name: () => 'brick', seen: all });
  assert.equal(told.told.length, 600, 'all told, for the compare');
  assert.equal(told.event.things.length, EVENT_THINGS_MOST);
  assert.equal(told.event.left, 600 - EVENT_THINGS_MOST);
  assert.ok(Buffer.byteLength(JSON.stringify(told.event)) < 4000, `${Buffer.byteLength(JSON.stringify(told.event))} bytes`);
  assert.equal(creatorWords(told.event), `The creator added brick and 23 more things near you. It changed ${600 - EVENT_THINGS_MOST} more you can see.`);
});

test('#8823: what the Soul uses costs one turn; what it cannot see is not said', () => {
  const t = new CreatorTold();
  // The chair is where it walks to, the table in the room, the stone behind a wall: not seen and not used.
  const seenNow = new Set([id(20)]), using = new Set([id(21)]);
  t.add(readNotice(items.added3), 0, names, (i) => seenNow.has(i), (i) => using.has(i));
  const e = eventOf(t.settle(SETTLE_MS), { name: names, seen: (i) => seenNow.has(i), using: (i) => using.has(i) });
  assert.deepEqual(e.things.map((x) => x.name), ['chair', 'table']);
  assert.equal(creatorWords(e), 'The creator added chair and 1 more thing near you.');
  const l = lineOf(e);
  assert.equal(needsTurn(l), true, 'the chair it walks to is worth a turn');
  assert.deepEqual(l.things[0], { id: id(21), name: 'chair', how: 'added', using: true });
  const q = new NextQueue();
  assert.equal(q.add(l), true, '`next` is handed it');
  const news = new CreatorTold();
  news.add({ first: 7, moved: [id(20)], added: [], removed: [] }, 0, names, all);
  assert.equal(q.add(lineOf(eventOf(news.settle(SETTLE_MS), { name: names }))), false, 'news is not');
  // Nothing seen and nothing used: no event at all.
  const hidden = new CreatorTold();
  hidden.add(readNotice(items.added3), 0, names, () => false);
  assert.equal(creatorEvent(hidden.settle(SETTLE_MS), { name: names }), null);
});

test('#8823: the seat as it was when the notice came: removed, it gives a turn; removed and brought back, it is put back', () => {
  // The Soul sits on the stone; the creator removes it. When the burst settles the Soul sits on nothing.
  const u = new Using(), body = { id: 'b-1' }, rows = new Map([[body.id, body]]);
  const t = new CreatorTold();
  const usedThen = u.now(rows, body, { seat: id(22) });
  t.add(readNotice(items.moved2removed1), 0, names, all, (i) => usedThen.has(i));
  const usedLater = u.now(rows, body, { seat: null });
  const e = eventOf(t.settle(SETTLE_MS), { name: names, seen: () => false, using: (i) => usedLater.has(i) });
  const l = lineOf(e);
  assert.equal(needsTurn(l), true);
  assert.match(l.try, /removed what you were using/);
  assert.deepEqual(l.things[0], { id: id(22), name: 'stone', how: 'removed', using: true });
  // The chair it sits on, removed and brought back (an undo) in one burst: put back, a turn, as it is in use.
  const back = new CreatorTold();
  const sat = u.now(rows, body, { seat: id(21) });
  back.add({ first: 8, moved: [], added: [], removed: [id(21)] }, 0, names, all, (i) => sat.has(i));
  back.add({ first: 9, moved: [], added: [id(21)], removed: [] }, 500, names, all, () => false);
  const put = lineOf(eventOf(back.settle(500 + SETTLE_MS), { name: names, using: () => false }));
  assert.equal(put.said, 'The creator put back chair near you.');
  assert.equal(needsTurn(put), true);
  assert.deepEqual(put.things[0], { id: id(21), name: 'chair', how: 'back', using: true });
  // One nobody used, removed and brought back, is news.
  const news = new CreatorTold();
  news.add({ first: 10, moved: [], added: [], removed: [id(20)] }, 0, names, all);
  news.add({ first: 11, moved: [], added: [id(20)], removed: [] }, 500, names, all);
  assert.equal(needsTurn(lineOf(eventOf(news.settle(500 + SETTLE_MS), { name: names }))), false);
});

test('#8823: a default stream shows a creator\'s line only with `try`; `next` holds one creator line, the newest', () => {
  assert.equal(STREAM_KINDS.includes('creator'), false, 'not in the kinds a stream reads by default');
  assert.equal(STREAM_ALL.includes('creator'), true, '`--all` has it');
  assert.equal(kindsOf(undefined).kinds.includes('creator'), false);
  assert.equal(kindsOf(undefined, true).kinds.includes('creator'), true);
  // Two lines with `try` before `next` hands either: the newer takes the older's place.
  const q = new NextQueue(), line = (n) => ({ kind: 'creator', said: `edit ${n}`, things: [], try: '`look`' });
  assert.equal(q.add(line(1), 0), true);
  assert.equal(q.add(line(2), 1), true);
  const handed = q.hand(2).filter((i) => i.kind === 'creator');
  assert.deepEqual(handed.map((i) => i.said), ['edit 2']);
  // Once one is handed, a newer one waits beside it.
  assert.equal(q.add(line(3), 3), true);
  assert.deepEqual(q.hand(4).filter((i) => i.kind === 'creator').map((i) => i.said), ['edit 3']);
});

test('#8823: the next answer\'s compare names a creator\'s change as the creator\'s, not again as unexplained', () => {
  const t = new CreatorTold(), explained = new Explained();
  // The table and the chair in sight; the stone behind a wall.
  const seenNow = (i) => i !== id(22);
  t.add(readNotice(items.moved2removed1), 0, names, seenNow);
  // While the burst is open the compare leaves what its line will say to that line; the stone it will not say stays.
  const changes = [{ id: id(20), name: 'table' }, { id: id(21), name: 'chair' }, { id: id(22), name: 'stone', removed: true }, { id: id(30), name: 'cup' }];
  assert.deepEqual(changedWith(changes, changedBlock, { explained, open: (i) => t.has(i), now: 0 }).unexplained.map((c) => c.id), [id(22), id(30)]);
  const told = creatorEvent(t.settle(SETTLE_MS), { name: names, seen: seenNow });
  explained.add(told.told, SETTLE_MS);
  // Said: under `creator`; the stone (not told) and the cup (moved by nobody the Soul was told of) still listed.
  const { changed, unexplained } = changedWith(changes, changedBlock, { said: [told.event], explained, open: (i) => t.has(i), now: SETTLE_MS + 1 });
  assert.deepEqual(changed.creator, ['The creator moved table and 1 more thing near you.']);
  assert.deepEqual(unexplained.map((c) => c.id), [id(22), id(30)]);
  // A compare that comes later (the copy followed the change) still does not list them; after EXPLAINS_MS it would.
  assert.deepEqual(changedWith(changes, changedBlock, { explained, now: SETTLE_MS + 60_000 }).unexplained.map((c) => c.id), [id(22), id(30)]);
  assert.equal(changedWith(changes, changedBlock, { explained, now: SETTLE_MS + EXPLAINS_MS + 1 }).unexplained.length, 4);
});

test('#8823: what a Soul uses: its seat, what it holds, what its acts name, what it put down itself', () => {
  const u = new Using(), body = { id: 'b-1' };
  const rows = (held) => new Map([[body.id, body], ...held.map((h) => [h, { id: h, parent: body.id }])]);
  assert.deepEqual([...u.now(rows(['cup-1']), body)], ['cup-1'], 'held');
  u.seen(rows([]), body);
  // Put down: no longer held, still its own to hear of; with the seat and a walk's goal.
  assert.deepEqual([...u.now(rows([]), body, { seat: 'bench-1', targets: ['chair-2', undefined] })].sort(), ['bench-1', 'chair-2', 'cup-1']);
  assert.deepEqual([...u.now(rows([]), null)].sort(), ['cup-1'], 'no body in the copy: only what it put down');
});

// An entry as the world addresses it (replica/effects.rs): 4 its actor (2: a creator), 7 its changes (2: a node removed,
// 3: put elsewhere, 6: a link let go).
const node = (n) => [Buffer.alloc(16, 0x88), n];
const entry = (actor, ...changes) => new Map([[1, 40], [4, new Map([[1, actor], [2, node(99)]])], [7, changes.map(([kind, n]) => new Map([[1, kind], [2, node(n)]]))]]);

test('soulsimulation#11585: a creator\'s entry at this Soul\'s own body is its own news; no other is', () => {
  const mine = [id(5), id(7)];
  assert.equal(ownChanged(entry(2, [3, 7]), mine), 'moved');
  assert.equal(ownChanged(entry(2, [6, 30], [2, 7]), mine), 'removed');
  assert.equal(ownChanged(entry(2, [3, 20]), mine), null, 'a thing');
  assert.equal(ownChanged(entry(1, [3, 7]), mine), null, 'a Soul\'s act');
  assert.equal(ownChanged(new Map([[1, 40], [4, new Map([[1, 2]])], [7, null]]), mine), null);
  assert.equal(ownChanged(null, mine), null);
});

test('soulsimulation#11585: the Soul is told where it is, or how it comes back, and it is a turn', () => {
  const said = (at) => lineOf(ownEvent(at));
  assert.equal(said({ body: true, place: 'square', by: 'by fountain', at_m: [12.3, -4] }).said, 'The creator moved you to square.');
  assert.equal(said({ body: true, by: 'by fountain', at_m: [12.3, -4] }).said, 'The creator moved you: you stand by fountain now.');
  assert.equal(said({ body: true, at_m: [12.3, -4] }).said, 'The creator moved you to 12.3,-4.');
  assert.equal(said({ body: true }).said, 'The creator moved you.');
  const out = said({ body: false });
  assert.equal(out.said, 'The creator took you out of the world; to come back in: `act life:join`.');
  for (const l of [out, said({ body: true })]) assert.equal(needsTurn(l), true);
});

test('soulsimulation#11585: while the copy does not hold the entry yet, only what the entry said is told: never "moved" to one taken out', () => {
  const t = new CreatorTold(), now = () => ({ body: true, place: 'square', at_m: [1, 2] });
  t.own(1000, 'removed', 41);
  const b = t.settle(1000 + SETTLE_MS), said = (holds) => creatorWords(ownEvent(ownNow(b, holds, now)));
  assert.match(said((v) => v < 41), /^The creator took you out of the world/);
  assert.equal(said((v) => v <= 41), 'The creator moved you to square.', 'put back since: as the copy has it');
  t.own(9000, 'moved', 50);
  assert.equal(creatorWords(ownEvent(ownNow(t.settle(9000 + SETTLE_MS), () => false, now))), 'The creator moved you.', 'not where it stood before');
});

test('soulsimulation#11585: it is said within SETTLE_MS while things near it go on changing, and waits beside their line', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added3), 0, names, all);
  t.own(1000);
  t.add(readNotice(again('added3', 9)), 2500, names, all);
  assert.equal(t.due(), 1000 + SETTLE_MS);
  assert.ok(t.settle(1000 + SETTLE_MS).own);
  const q = new NextQueue(), things = { kind: 'creator', said: 'x', things: [], try: 'look' };
  q.add(lineOf(ownEvent({ body: true })));
  q.add(things);
  q.add({ ...things, said: 'y' });
  assert.deepEqual(q.items.map((i) => i.line.said), ['The creator moved you.', 'y']);
  q.add(lineOf(ownEvent({ body: false })));
  assert.deepEqual(q.items.map((i) => i.line.own ?? i.line.said), ['y', 'removed'], 'the newest of its own');
});
