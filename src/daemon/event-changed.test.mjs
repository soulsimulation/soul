// soulsimulation/soulsimulation#10999: a guest is told once that an event it is coming to was changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventsChanged } from './event-changed.mjs';
import { NextQueue } from './next-queue.mjs';
import { lineOf } from './stream-lines.mjs';

const ME = 's-1', HOST = 's-2', ID = `${'ab'.repeat(16)}-20`;
const item = (more = {}, links = {}) => ({ id: ID, words: 'Supper by the pond', start: 0, end: 0, ...more, links: { poster: [HOST], interested: [ME], ...links } });
const seen = (items, known = {}) => eventsChanged(items, known, ME);

test('#10999: new words are told once, with what they were; the first sight and the same again tell nothing', () => {
  const first = seen([item()]);
  assert.deepEqual(first.changed, []);
  const moved = seen([item({ words: 'Supper at the bakery' })], first.known);
  assert.deepEqual(moved.changed.map((c) => [c.item.id, c.was.words, c.words, c.time]), [[ID, 'Supper by the pond', true, false]]);
  assert.deepEqual(seen([item({ words: 'Supper at the bakery' })], moved.known).changed, []);
});

test('#10999: a new time is told as a new time', () => {
  const { known } = seen([item({ start: 100, end: 200 })]);
  assert.deepEqual(seen([item({ start: 300, end: 400 })], known).changed.map((c) => [c.words, c.time, c.was.start]), [[false, true, 100]]);
});

test('#10999: words not yet in the copy are waited for, and then told', () => {
  const { known } = seen([item()]), late = seen([item({ words: null })], known);
  assert.deepEqual(late.changed, []);
  assert.equal(seen([item({ words: 'Supper at the bakery' })], late.known).changed.length, 1);
});

test('#10999: the host, one not coming, and one that dropped out are told nothing', () => {
  const { known } = seen([item()]), now = { words: 'Supper at the bakery' };
  assert.deepEqual(seen([item(now, { interested: [] })], known), { changed: [], known: {} });
  assert.deepEqual(seen([item(now, { poster: [ME] })], known).changed, []);
  assert.deepEqual(seen([item(now, { poster: [] })], known).changed, [], 'taken down');
});

test('#10999: its line says who changed what and how to drop out, and wakes a waiting Soul', () => {
  const line = lineOf({ kind: 'event-changed', what: 'changed', item: ID, title: 'Supper at the bakery', was: 'Supper by the pond', by: 'Tam' }, {});
  assert.deepEqual([line.kind, line.what, line.title, line.was, line.by, line.untrusted], ['member', 'event-changed', 'Supper at the bakery', 'Supper by the pond', 'Tam', true]);
  assert.match(line.try, /Tam changed the words of an event you said you will come to; you are still on it/);
  assert.ok(line.try.includes(`\`calendar not-coming ${ID}\``));
  assert.equal(new NextQueue().add(line), true);
});
