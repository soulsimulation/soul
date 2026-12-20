// soulsimulation/soulsimulation#8823: a creator's change near a Soul, from the world's notice (view item kind 11) to the
// line `events`, `next` and the next answer's `changed` say. The notices are the bytes soulsimulation#9100's hub sends
// (test/fixtures/world-creator-notice.txt), read before that change merged.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decode } from '../brief/copy.mjs';
import { CreatorTold, EXPLAINS_MS, Explained, NAMED_MOST, SETTLE_MOST_MS, SETTLE_MS, Using, changedWith, creatorEvent, creatorLine, creatorWords, readNotice } from './creator-told.mjs';
import { changedBlock } from '../brief/brief.mjs';
import { NextQueue } from './next-queue.mjs';
import { lineOf, needsTurn } from './stream-lines.mjs';

const FIXTURE = new URL('../../test/fixtures/world-creator-notice.txt', import.meta.url);
const items = Object.fromEntries(readFileSync(FIXTURE, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' ')).map(([n, hex]) => [n, decode(Buffer.from(hex, 'hex'))]));
const id = (n) => `${'88'.repeat(16)}-${n}`;
const NAMES = { [id(20)]: 'table', [id(21)]: 'chair', [id(22)]: 'stone' };
const names = (i) => NAMES[i] ?? null;
const all = () => true;

test('#8823: the world\'s notice reads as moved, added, removed and how many more', () => {
  assert.deepEqual(readNotice(items.added3), { first: 2, moved: [], added: [id(20), id(21), id(22)], removed: [], more: 0 });
  assert.deepEqual(readNotice(items.moved2removed1), { first: 3, moved: [id(20), id(21)], added: [], removed: [id(22)], more: 0 });
  const forty = readNotice(items.added40);
  assert.equal(forty.added.length, 16);
  assert.equal(forty.more, 24);
  // Any other item is not one; nor is a notice that names nothing.
  assert.equal(readNotice(new Map([[1, 9]])), null);
  assert.equal(readNotice(new Map([[1, 11], [2, 4]])), null);
});

test('#8823: one edit is one line, in plain words, the creator never named', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added3), 0, names, all);
  assert.equal(t.settle(SETTLE_MS - 1), null, 'not yet settled');
  const e = creatorEvent(t.settle(SETTLE_MS), { name: names, seen: all });
  assert.equal(creatorWords(e), 'The creator added table and 2 more things near you.');
  const l = lineOf(e);
  assert.equal(l.kind, 'creator');
  assert.equal(l.said, 'The creator added table and 2 more things near you.');
  assert.deepEqual(l.things.map((x) => x.id), [id(20), id(21), id(22)]);
  assert.equal(needsTurn(l), false, 'a change to nothing the Soul uses is news');
  assert.doesNotMatch(JSON.stringify(l), /-99/, 'no id of the creator');
  // A second edit later: moved two, removed one, its own line, the removed by its last name.
  t.add(readNotice(items.moved2removed1), 10_000, () => null, all);
  const e2 = creatorEvent(t.settle(10_000 + SETTLE_MS), { name: names, seen: all });
  assert.equal(creatorWords(e2), 'The creator moved table and 1 more thing and removed a thing near you.');
});

test('#8823: a drag of 20 steps and changes inside one burst are joined: what a thing ended as, once', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added3), 0, names, all);
  // Twenty moves of the table and the chair, a second apart: one burst, settled after the last.
  t.add(readNotice(items.moved2removed1), 500, names, all);
  const drag = { first: 0, moved: [id(20), id(21)], added: [], removed: [], more: 0 };
  for (let i = 1; i <= 20; i++) { t.add({ ...drag, first: 3 + i }, i * 1000, names, all); assert.equal(t.settle(i * 1000 + 999), null); }
  const b = t.settle(20_000 + SETTLE_MS);
  assert.ok(b);
  const e = creatorEvent(b, { name: names, seen: all });
  // Added then moved is added; added then removed is nothing to say.
  assert.deepEqual(e.things.map((x) => [x.name, x.how]), [['table', 'added'], ['chair', 'added']]);
  assert.equal(e.edits.length, 22, 'the edits joined');
  // A drag that goes on for longer than a minute is said once a minute at most.
  const d = new CreatorTold();
  for (let i = 0; i <= 70; i++) d.add({ ...drag, first: i }, i * 1000, names, all);
  assert.equal(d.due(), SETTLE_MOST_MS);
});

test('#8823: an undo of a removal is told as the thing added again', () => {
  const t = new CreatorTold();
  t.add({ first: 5, moved: [], added: [], removed: [id(22)], more: 0 }, 0, names, all);
  t.add({ first: 6, moved: [], added: [id(22)], removed: [], more: 0 }, 500, names, all);
  const e = creatorEvent(t.settle(500 + SETTLE_MS), { name: names, seen: all });
  assert.deepEqual(e.things.map((x) => [x.id, x.how]), [[id(22), 'added']]);
});

test('#8823: forty things in one edit are one line, the rest counted', () => {
  const t = new CreatorTold();
  t.add(readNotice(items.added40), 0, () => 'stone', all);
  const e = creatorEvent(t.settle(SETTLE_MS), { name: () => 'stone', seen: all });
  assert.equal(creatorWords(e), 'The creator added stone and 15 more things near you. 24 more things changed near you too.');
  const l = creatorLine(e);
  assert.equal(l.things.length, NAMED_MOST);
  assert.equal(l.left, 16 - NAMED_MOST);
  assert.equal(l.more, 24);
  assert.ok(Buffer.byteLength(JSON.stringify(l)) < 1200, 'a line stays small');
});

test('#8823: what the Soul uses costs one turn; what it cannot see is not said, not even as a count', () => {
  const t = new CreatorTold();
  // The chair is where it walks to, the table in the room, the stone behind a wall: not seen and not used.
  const seenNow = new Set([id(20)]), using = new Set([id(21)]);
  t.add(readNotice(items.added3), 0, names, (i) => seenNow.has(i));
  const e = creatorEvent(t.settle(SETTLE_MS), { name: names, seen: (i) => seenNow.has(i), using: (i) => using.has(i) });
  assert.deepEqual(e.things.map((x) => x.name), ['table', 'chair']);
  assert.equal(creatorWords(e), 'The creator added table and 1 more thing near you.');
  const l = lineOf(e);
  assert.equal(needsTurn(l), true, 'the chair it walks to is worth a turn');
  assert.deepEqual(l.things[0], { id: id(21), name: 'chair', how: 'added', using: true });
  const q = new NextQueue();
  assert.equal(q.add(l), true, '`next` is handed it');
  assert.equal(q.add(lineOf(creatorEvent({ things: new Map([[id(20), { how: 'moved', name: 'table', seen: true }]]), more: 0, edits: [7] }, {}))), false, 'news is not');
  // Nothing seen and nothing used: no event at all.
  const hidden = new CreatorTold();
  hidden.add(readNotice(items.added3), 0, names, () => false);
  assert.equal(creatorEvent(hidden.settle(SETTLE_MS), { name: names }), null);
  // The thing it used removed: a turn that says so.
  const gone = creatorLine({ things: [{ id: id(21), name: 'chair', how: 'removed', using: true }], edits: [9] });
  assert.match(gone.try, /removed what you were using/);
});

test('#8823: the next answer\'s compare names a creator\'s change as the creator\'s, not again as unexplained', () => {
  const t = new CreatorTold(), explained = new Explained();
  t.add(readNotice(items.moved2removed1), 0, names, all);
  // While the burst is open the compare leaves its things to the line to come.
  const changes = [{ id: id(20), name: 'table' }, { id: id(21), name: 'chair' }, { id: id(22), name: 'stone', removed: true }, { id: id(30), name: 'cup' }];
  assert.deepEqual(changedWith(changes, changedBlock, { explained, open: (i) => t.has(i), now: 0 }).changed, { names: ['cup'] });
  const b = t.settle(SETTLE_MS), e = creatorEvent(b, { name: names, seen: all });
  explained.add(b.things.keys(), SETTLE_MS);
  // Said: under `creator`, and the cup (moved by nobody the Soul was told of) still listed.
  const { changed, unexplained } = changedWith(changes, changedBlock, { said: [e], explained, open: (i) => t.has(i), now: SETTLE_MS + 1 });
  assert.deepEqual(changed, { names: ['cup'], creator: ['The creator moved table and 1 more thing and removed stone near you.'] });
  assert.deepEqual(unexplained.map((c) => c.id), [id(30)]);
  // A compare that comes later (the copy followed the change) still does not list them; after EXPLAINS_MS it would.
  assert.deepEqual(changedWith(changes, changedBlock, { explained, now: SETTLE_MS + 60_000 }).changed, { names: ['cup'] });
  assert.equal(changedWith(changes, changedBlock, { explained, now: SETTLE_MS + EXPLAINS_MS + 1 }).changed.names.length, 4);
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
