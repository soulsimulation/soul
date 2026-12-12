// souls#7976: a member is woken by what its lead does: the thing starting, its lead speaking, its lead acting on it.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { leadNotes, leadsWatched, ledBy } from './lead-wakes.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';
import { NextQueue } from '../daemon/next-queue.mjs';

const id = (n) => `${'cd'.repeat(16)}-${n}`;
const [me, meBody, nell, nellBody, talk, ground] = [1, 2, 3, 4, 5, 6].map(id), mine = [me, meBody];
// a talk's entry as the world writes it: a lead role (the first it cannot run without) and an open one
const ENTRY = {
  kind: 'w:talk', links: { speaker: { n: 1, from: 'body', most: 1 }, listener: { n: 2, from: 'body', most: 120 } },
  roles: { speaker: { need: 'required', places: { in: 'this', slots: ['lectern'] } }, listener: { need: 'optional', places: { in: 'here', posture: 'sit' } } },
  state: { slide: { n: 34, type: 'text', default: null, audience: { rule: 'everyone' } }, notes: { n: 35, type: 'text', audience: { rule: 'listed' } } },
  forms: {
    take: { who: 'anyone', effects: [{ change: 'link', link: 'speaker', from: 'actor' }] },
    attend: { who: 'anyone', effects: [{ change: 'link', link: 'listener', from: 'actor' }] },
    show: { who: { link: 'speaker' }, effects: [{ change: 'set', field: 'slide' }] },
    step_down: { who: { link: 'speaker' }, effects: [{ change: 'unlink', link: 'speaker', from: 'actor' }] },
    leave: { who: { link: 'listener' }, effects: [{ change: 'unlink', link: 'listener', from: 'actor' }] },
  },
};
const rowsWith = (linked, fields = new Map()) => new Map([
  [meBody, { id: meBody, name: 'Ezra', kind: 'souls:body', soul: me, parent: ground }],
  [nellBody, { id: nellBody, name: 'Nell', kind: 'souls:body', soul: nell, parent: ground }],
  [talk, { id: talk, name: 'Lecture hall talk', kind: 'w:talk', parent: ground, linked, fields }],
]);
const entryOf = (r) => (r?.kind === 'w:talk' ? ENTRY : null);

test('a listener watches the talk it holds a role at; the speaker, or one at no role there, watches nothing', () => {
  assert.deepEqual([...leadsWatched(rowsWith({ 'w:listener': [meBody] }), { mine, entryOf })], [[talk, { role: 'speaker', held: [], shown: '[["slide",null]]' }]]);
  const on = leadsWatched(rowsWith({ 'w:listener': [meBody], 'w:speaker': [nellBody] }), { mine, entryOf });
  assert.deepEqual(on.get(talk).held, [nellBody, nell], 'its speaker by body and by Soul');
  assert.equal(ledBy(on, nell), talk);
  assert.equal(ledBy(on, nellBody), talk);
  assert.equal(ledBy(on, meBody), null);
  assert.equal(leadsWatched(rowsWith({ 'w:speaker': [meBody], 'w:listener': [nellBody] }), { mine, entryOf }).size, 0, 'the speaker leads it');
  assert.equal(leadsWatched(rowsWith({ 'w:speaker': [nellBody] }), { mine, entryOf }).size, 0, 'no role there');
  const game = { ...ENTRY, roles: { ...ENTRY.roles, listener: { ...ENTRY.roles.listener, turn: { field: 'turn' } } } };
  assert.equal(leadsWatched(rowsWith({ 'w:listener': [meBody], 'w:speaker': [nellBody] }), { mine, entryOf: () => game }).size, 0, 'a side whose turn comes is woken by its turn');
});

test('the talk starting, a slide shown and the speaker stepping down are each one note, a member line that wakes `next`', () => {
  const watch = (linked, slide) => { const rows = rowsWith(linked, new Map(slide === undefined ? [] : [[34, slide]])); return [rows, leadsWatched(rows, { mine, entryOf })]; };
  const [, before] = watch({ 'w:listener': [meBody] });
  const [rows, started] = watch({ 'w:listener': [meBody], 'w:speaker': [nellBody] });
  const notes = leadNotes(rows, before, started);
  assert.deepEqual(notes, [{ kind: 'lead', what: 'started', thing: talk, name: 'Lecture hall talk', role: 'speaker' }]);
  assert.deepEqual(leadNotes(rows, started, started), [], 'once');
  assert.deepEqual(leadNotes(rows, new Map(), started), [], 'joined after it began: the join says so');
  const [, shown] = watch({ 'w:listener': [meBody], 'w:speaker': [nellBody] }, 'Slide 1');
  assert.deepEqual(leadNotes(rows, started, shown).map((n) => n.what), ['showed']);
  const [, unled] = watch({ 'w:listener': [meBody] }, 'Slide 2');
  assert.deepEqual(leadNotes(rows, shown, unled).map((n) => n.what), ['stopped']);
  assert.deepEqual(leadNotes(rows, before, watch({ 'w:listener': [meBody] }, 'set up early')[1]), [], 'what it shows while nobody leads it is not news');
  const q = new NextQueue();
  for (const n of [notes[0], ...leadNotes(rows, started, shown), ...leadNotes(rows, shown, unled)]) {
    const line = lineOf(n);
    assert.equal(line.kind, 'member');
    assert.ok(line.try, `${n.what} says what to do`);
    assert.equal(q.add(line, 0), true, `${n.what} is queued for \`next\``);
  }
  assert.match(lineOf(notes[0]).try, /it has begun/);
});

test('words of the speaker are said to its members: a `called` line every time; another Soul\'s are only heard', () => {
  const leads = leadsWatched(rowsWith({ 'w:listener': [meBody], 'w:speaker': [nellBody] }), { mine, entryOf });
  const ctx = { name: 'Ezra', leads: (from) => ledBy(leads, from) !== null };
  for (const words of ['Welcome, everyone.', 'Questions after.']) assert.equal(lineOf({ kind: 'heard', from: nellBody, words }, ctx).kind, 'called', words);
  assert.equal(lineOf({ kind: 'heard', from: id(9), words: 'Nice hall.' }, ctx).kind, 'heard');
});
