// souls#7976: a member is woken by what its lead does: the thing starting, its lead speaking, its lead acting on it.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { movesHeld } from './join.mjs';
import { leadNotes, leadsWatched, ledBy } from './lead-wakes.mjs';
import { moveNotes } from './members.mjs';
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

// ---- soulsimulation/soulsimulation#9535: a role with a move of its own is called by that move -------------------------
const kindOf = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
/** What a holder of `role` hears as the thing's `states` follow one another, its lead held by Nell: each note's word, `quiet`
 *  ones in brackets. `links`: more of the thing's links. */
function hears(entry, role, states, links = {}) {
  const lead = Object.keys(entry.roles).find((k) => ['required', 'replaceable'].includes(entry.roles[k].need)), of = () => entry, out = [];
  let before = null, open = new Map();
  for (const s of states) {
    const rows = rowsWith({ [`w:${lead}`]: [nellBody], [`w:${role}`]: [meBody], ...links }, new Map(Object.entries(s).map(([k, v]) => [entry.state[k].n, v])));
    for (const r of rows.values()) if (r.id !== talk) r.linked = undefined;
    const now = leadsWatched(rows, { mine, entryOf: of }), moves = movesHeld(rows, { mine, entryOf: of });
    if (before) out.push([...moveNotes(rows, open, moves, of).map((n) => n.what), ...leadNotes(rows, before, now, of).map((n) => { assert.equal(Boolean(lineOf(n).try), !n.quiet); return n.quiet ? `(${n.what})` : n.what; })].join(' '));
    before = now; open = moves;
  }
  return out;
}
const laid = { served: false, bread_to_lay: false }, served = { served: true, bread_to_lay: true }, bread = { served: true, bread_to_lay: false }, eaten = { ...laid, eaten: true };

test('#9535: a diner is called by her move; the bread laid is news; the meal\'s end wakes her once, with what changed', () => {
  const ends = kindOf('food/shared_meal'), meal = structuredClone(ends);
  delete meal.forms.finish.ends; // an entry that leaves its end to be seen
  assert.deepEqual(hears(meal, 'diner', [laid, served, bread, laid, laid]), ['your-move (showed)', '(showed)', 'no-move-left', '']);
  const rows = (s) => rowsWith({ 'w:cook': [nellBody], 'w:diner': [meBody] }, new Map(Object.entries(s).map(([k, v]) => [meal.state[k].n, v]))), at = (s) => leadsWatched(rows(s), { mine, entryOf: () => meal });
  const [over] = leadNotes(rows(laid), at(bread), at(laid), () => meal), line = lineOf(over);
  assert.deepEqual([line.what, line.changed], ['no-move-left', { served: false }]);
  assert.match(line.try, new RegExp(`leave ${talk}`));
  assert.equal(new NextQueue().add(line, 0), true, 'queued for `next`');
  assert.equal(new NextQueue().add(lineOf(leadNotes(rows(bread), at(served), at(bread), () => meal)[0]), 0), false, 'the bread laid is not');
  // an entry whose own form says it is over (`ends`): the world tells every holder, so this line is not a second wake
  assert.equal(ends.forms.finish.ends, 'meal_is_over');
  assert.deepEqual(hears(ends, 'diner', [served, bread, eaten]), ['(showed)', '(showed)']);
});

test('#9535: a move that counts: news until the last can be sent, then one wake; the second picker is in no role a lead is watched at', () => {
  const basket = { ...ENTRY, state: { picked: { n: 34, type: 'int', default: 0, audience: { rule: 'everyone' } } },
    forms: { ...ENTRY.forms, pick: { who: { link: 'listener' }, starts: 'act', needs: [{ need: 'state', field: 'picked', at_most: 11 }], effects: [{ change: 'set', field: 'picked', by: 1 }] } } };
  const fruits = [0, 1, 2, 11, 12, 12].map((picked) => ({ picked }));
  assert.deepEqual(hears(basket, 'listener', fruits), ['(showed)', '(showed)', '(showed)', 'no-move-left', '']);
  const harvest = kindOf('together/harvest_together'); // joined by an offer, never by an enter form: nothing here before or now
  assert.deepEqual(hears(harvest, 'other', fruits), ['', '', '', '', '']);
});

test('#9535: a panel\'s moderator is called when the floor is held, not by each change of its state; a listener as before', () => {
  const panel = kindOf('hall/panel'), field = 'topic', [a, b] = ['w:roads', 'w:rivers'].map((v) => ({ [field]: v }));
  panel.state[field] = { n: 40, type: 'enum', values: ['roads', 'rivers'], default: 'roads', audience: { rule: 'everyone' } }; // the kit's own says nothing to everybody
  assert.deepEqual(hears(panel, 'moderator', [a, b], { 'w:floor': [nellBody] }), ['(showed)']);
  assert.deepEqual(hears(panel, 'listener', [a, b]), ['showed']);
  assert.deepEqual(hears(ENTRY, 'listener', [{ slide: 'One' }, { slide: 'Two' }]), ['showed']);
});
