// soulsimulation/soulsimulation#11676: one who sleeps is said so, with since when on the world's own clock, and what becomes
// of words said to them. soulsimulation/soulsimulation#11528: one the world walked aside in its sleep is told.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asleepAt, asleepSaid, hourOf, movedAsleepNote, movedAsleepOf, wordsWait } from './asleep.mjs';
import { find } from './find.mjs';
import { aroundOf, doingOf, stateOf, stateWordsOf } from './state.mjs';
import { brief } from '../brief/brief.mjs';
import { asideEndOf } from '../together/asked-aside.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';

const HOUR = 3_600_000_000;
// A calendar whose world time is its own local time: a day of 24 hours (86,400 s), from its first midnight.
const cal = { day: 86_400n, origin: 0n, offsets: [[0n, 0n]] };
const at = (day, hour, minute = 0) => (day * 24 + hour) * HOUR + minute * 60_000_000;
const row = (id, name, fields, { kind = 'souls:body', scale = 'soul', ...rest } = {}) => {
  const r = { id, name, kind, scale, parent: null, path: [], ...rest };
  Object.defineProperty(r, 'fields', { value: new Map(fields) });
  return r;
};
const wren = row('w', 'Wren', [[171, [3, at(2, 18, 43)]]], { soul: 'soul-w' });
const ash = row('a', 'Ash', [[171n, [0n, 0n]]], { soul: 'soul-a' });
const rows = new Map([[wren.id, wren], [ash.id, ash]]);

test('since when a body\'s Soul sleeps, by the world\'s own field; nobody else sleeps', () => {
  assert.equal(asleepAt(wren), at(2, 18, 43));
  assert.equal(asleepAt(row('b', 'Bo', [[171n, [3n, 5n]]])), 5, 'held as big integers too');
  for (const r of [ash, row('b', 'Bo', []), row('b', 'Bo', [[171, [2, 5]]]), { id: 'x' }, null]) assert.equal(asleepAt(r), null);
});

test('the hour is the world\'s; its date is said when that is another day; without a clock nothing is made up', () => {
  assert.equal(asleepSaid(at(2, 18, 43), hourOf(cal, at(2, 20))), 'asleep since 18:43');
  assert.equal(asleepSaid(at(2, 18, 43), hourOf(cal, at(3, 1))), 'asleep since 1970-01-03 18:43');
  assert.equal(asleepSaid(at(2, 18, 43), hourOf(null)), 'asleep');
  assert.equal(asleepSaid(at(2, 18, 43)), 'asleep');
  assert.equal(asleepSaid(null, hourOf(cal)), null);
});

test('`find` says who sleeps and since when, and finds them by it', () => {
  const hour = hourOf(cal, at(2, 20)), of = (words, more = {}) => find(rows, words, { kinds: {}, hour, ...more }).found;
  assert.match(of('Wren')[0].doing, /^asleep since 18:43/);
  assert.doesNotMatch(of('Ash')[0].doing ?? '', /asleep/);
  assert.deepEqual(of('who is asleep').map((r) => r.id), ['w']);
  assert.deepEqual(of('who', { state: 'asleep' }).map((r) => r.id), ['w']);
  const s = stateOf(wren, [], rows, aroundOf(rows));
  assert.equal(doingOf(s).split(';')[0], 'asleep', 'no clock: no hour');
  assert.ok(stateWordsOf(s).some((w) => w.word === 'asleep'));
  // whoever looks for a place to sleep finds the mat, not those who sleep
  const mats = new Map([...rows, ['m', row('m', 'mat 1', [], { kind: 'eden:sleeping_mat', scale: 'thing' })]]);
  assert.deepEqual(find(mats, 'a sleeping place', { kinds: {}, hour }).found.map((r) => r.id), ['m']);
});

test('`look` says it beside the names of the Souls near', () => {
  const b = brief(rows, { me: 'soul-a', souls: [{ name: 'Wren', m: 1.2, asleep: 'asleep since 18:43' }, { name: 'Bo', m: 3 }] });
  assert.match(b.souls_near[0], /^Wren \(1(\.2)? m, asleep since 18:43\)$/);
  assert.equal(b.souls_near[1], 'Bo (3 m)');
});

test('what becomes of the words: kept for an agent back within a day of leaving, and no promise after that', () => {
  const day = 86_400_000, late = 22 * 3_600_000; // asleep for 22 hours, it may have been gone for a day
  assert.match(wordsWait('asleep since 18:43', 0, late - 1), /^asleep since 18:43: no answer comes now\. Your words are kept, .* within a day of leaving$/);
  assert.match(wordsWait('asleep', null), /Your words are kept/);
  for (const t of [late, day]) assert.match(wordsWait('asleep since 18:43', 0, t), /say it again when they are awake$/);
  for (const heard of [null, false]) assert.doesNotMatch(wordsWait('asleep since 18:43', 0, 1, heard), /kept/, 'not known to be heard: nothing promised');
  assert.doesNotMatch(wordsWait('asleep since 18:43', 0, day), /Your words are kept/);
});

test('soulsimulation#11528: one walked aside in its sleep is told why and for whom, once, and it wakes nobody', () => {
  const mine = ['soul-w', 'w'], step = (fields) => ({ name: 'souls:step-aside', fields: { 1: 'a', 2: 'i-1', 3: 'w', ...fields } });
  const moved = movedAsleepOf(step({ 7: 'door-1' }), mine);
  assert.deepEqual(moved, { walker: 'a' });
  assert.equal(asideEndOf(step({ 7: 'door-1' }), mine), null, 'no build asked for it');
  const n = movedAsleepNote(moved, rows, 7);
  assert.match(n.note, /slept on the floor before a way through, and Ash had no other/);
  assert.equal(lineOf(n).try, undefined);
  assert.equal(lineOf(n).note, n.note);
  assert.equal(movedAsleepOf(step({}), mine), null, 'a step aside of one awake');
  assert.equal(movedAsleepOf(step({ 6: 'why', 7: 'door-1' }), mine), null, 'a build\'s');
  assert.equal(movedAsleepOf({ ...step({ 7: 'door-1' }), name: 'souls:walk' }, mine), null);
  assert.equal(movedAsleepOf(step({ 3: 'b', 7: 'door-1' }), mine), null, 'somebody else');
});
