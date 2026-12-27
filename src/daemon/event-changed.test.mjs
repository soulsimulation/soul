// soulsimulation/soulsimulation#10999: a guest is told once that an event it is coming to was changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventsChanged } from './event-changed.mjs';
import { NextQueue } from './next-queue.mjs';
import { bind, startsSeen } from './ops-calendar.mjs';
import { lineOf } from './stream-lines.mjs';
import { encode } from '../history/day.mjs';
import { soulRows } from '../home/log-data.mjs';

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
  const out = seen([item(now, { interested: [] })], known);
  assert.deepEqual([out.changed, out.known], [[], {}]);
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

let now = Date.now(), version = 0; // the beat keeps when it last read, for the whole process
/** A daemon's calendar beat over `items`, with a real queue: `beat(items)` is one later look at the copy. */
function daemon(state = {}) {
  const queue = new NextQueue(), at = Date.now() - 60_000, world = encode(new Map([[1, [new Uint8Array(16).fill(1), 1]], [2, 'souls:world'], [6, new Map([[66, at * 1000], [67, at * 1000], [68, [1, 1]]])]]));
  let items = [];
  const beat = (is) => {
    items = is; now += 10_000; version++;
    bind({ copy: { roots: () => '{"root":"a"}', record: (h) => (h === 'a' ? world : null) }, copyAt: () => version, calendarNow: () => items, ME, nextQueue: queue, state,
      note: (e) => queue.add(lineOf(e, {})), quietly: new Set(), save: () => {}, saveNext: () => {} });
    startsSeen(now);
    return queue.items.filter((i) => i.state === 'waiting').map((i) => i.line);
  };
  return { beat, queue };
}
const LATER = (Date.now() + 5 * 3_600_000) * 1000, HOUR = 3_600_000_000;
const event = (more = {}, links = {}) => item({ start: LATER, end: LATER + HOUR, ...more }, links);

test('#10999: six changes while its agent is busy leave one line, the newest, with what it said yes to; back at the first words, none', () => {
  const { beat, queue } = daemon();
  assert.deepEqual(beat([event()]), []);
  for (const words of ['at the bakery', 'at the mill', 'at the inn', 'at the pier']) assert.deepEqual(beat([event({ words })]).map((l) => [l.title, l.was]), [[words, 'Supper by the pond']]);
  const both = beat([event({ words: 'at the pier', start: LATER + HOUR })]);
  assert.deepEqual(both.map((l) => [l.title, l.was]), [['at the pier', 'Supper by the pond']]);
  assert.match(both[0].try, /changed the words and the time of an event/, 'the older change is not lost in the newer');
  assert.deepEqual(beat([event()]), [], 'as it was when it said yes');
  // once read, a line is told; the next change is told from there
  beat([event({ words: 'at the mill' })]); queue.hand();
  assert.deepEqual(beat([event({ words: 'at the inn' })]).map((l) => [l.title, l.was]), [['at the inn', 'at the mill']]);
});

test('#10999: a waiting line goes when the guest drops out, or the notice is taken down', () => {
  for (const gone of [[event({ words: 'at the mill' }, { interested: [] })], [event({ words: 'at the mill' }, { poster: [] })], []]) {
    const { beat } = daemon();
    beat([event()]);
    assert.equal(beat([event({ words: 'at the mill' })]).length, 1);
    assert.deepEqual(beat(gone), []);
  }
});

test('#10999: a line that may be read later says no minutes until the start; an event that is over is not told', () => {
  const { beat } = daemon();
  beat([event()]);
  const [line] = beat([event({ start: LATER + HOUR, end: LATER + 2 * HOUR })]);
  assert.deepEqual([line.starts_in_minutes, line.for_minutes], [undefined, 60]);
  const past = (Date.now() - 3 * 3_600_000) * 1000;
  assert.deepEqual(beat([event({ start: past, end: past + HOUR })]), []);
});

test('#10999: the owner\'s log names the event', () => {
  const line = lineOf({ kind: 'event-changed', what: 'changed', item: ID, title: 'Supper at the bakery', was: 'Supper by the pond', by: 'Tam' }, {});
  const [row] = soulRows('s_mira', { startedAt: new Date(0).toISOString(), commands: [], events: [{ n: 1, at: 1, kind: 'member', line }] }, []);
  assert.deepEqual([row.title, row.text], ['event-changed · Supper at the bakery', 'Tam']);
});
