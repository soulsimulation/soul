// souls#7175: `resolve` is `find` with each answer ready to act on: its place, what it is on and holds, its state and
// its acts as commands. On a small copy: a cafe with a counter holding a kettle, a bench with two seats, a Soul and a
// conversation.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { find } from './find.mjs';
import { ACTS_SHOWN, HOLDS_SHOWN, meantOf, resolved } from './resolve.mjs';

const kinds = {
  'eden:counter': { forms: {} },
  'eden:kettle': { forms: { switch_on: { takes: {} }, pour: { takes: { into: { type: 'thing', select: { held: true } } } } } },
  'eden:bench': { slots: { left: { posture: 'sit', admits: 'body' }, right: { posture: 'sit', admits: 'body' } }, forms: {} },
};
const rowsOf = (list) => new Map(list.map((r) => [r.id, r]));
const cafe = [
  { id: 'c-1', name: 'Cafe', kind: 'eden:room', scale: 'place', parent: null, path: ['Eden'] },
  { id: 'c-2', name: 'cafe-counter-1', kind: 'eden:counter', scale: 'thing', parent: 'c-1', path: ['Eden', 'Cafe'], children: 1 },
  { id: 'c-3', name: 'cafe-kettle', kind: 'eden:kettle', scale: 'thing', parent: 'c-2', path: ['Eden', 'Cafe', 'cafe-counter-1'] },
  { id: 'c-4', name: 'window bench', kind: 'eden:bench', scale: 'thing', parent: 'c-1', path: ['Eden', 'Cafe'] },
  { id: 'c-5', name: 'Ana', kind: 'souls:body', scale: 'soul', soul: 's_ana', parent: 'c-1', path: ['Eden', 'Cafe'] },
];
const ready = (words, list = cafe, opts = {}) => {
  const rows = rowsOf(list), kids = (id) => list.filter((r) => r.parent === id);
  return resolved(find(rows, words, { kinds, path: true, parts: true, limit: 3, ...opts }), { rows, kinds, kids });
};

test('a thing on a thing: its path, the thing it is on, and its acts as commands, walking first', () => {
  const [k] = ready('the kettle on the cafe counter').found;
  assert.equal(k.id, 'c-3');
  assert.deepEqual(k.on, { id: 'c-2', name: 'cafe-counter-1' });
  assert.equal(k.path, 'Eden / Cafe / cafe-counter-1 / cafe-kettle');
  assert.deepEqual(k.acts, ['act c-3', 'act switch_on:c-3', 'act pour:c-3 [into=<id>]']);
});

test('a thing that holds things names them by id; a room is on nothing', () => {
  const [c] = ready('cafe counter').found;
  assert.equal(c.id, 'c-2');
  assert.deepEqual(c.holds, { things: [{ id: 'c-3', name: 'cafe-kettle' }] });
  assert.equal(c.on, undefined, 'a room is where it stands, not a thing it is on');
});

test('a seat is a ready sit, and its state says how many places are free', () => {
  const [b] = ready('window bench').found;
  assert.ok(b.acts.includes('act sit:c-4'), b.acts.join(', '));
  assert.ok(b.state?.some((s) => /^free/.test(s)), JSON.stringify(b.state));
});

test('soulsimulation#11820: to a raised deck, up onto its floor comes first, then the walk that ends beneath it', () => {
  const deck = [{ id: 'd-1', name: 'lookout-bay', kind: 'eden:deck', scale: 'thing', parent: null }, { id: 'd-2', name: 'floor 98', kind: 'eden:floor', scale: 'place', parent: 'd-1', surfaces: [[2000, []]] }];
  assert.deepEqual(ready('lookout-bay', deck).found[0].acts, ['act d-2', 'act d-1']);
  assert.equal(meantOf(ready('lookout-bay', deck).found, 'visit the lookout-bay')[0].act, 'act d-2 --wait');
  const low = [deck[0], { ...deck[1], surfaces: [[100, []]] }];
  assert.deepEqual(ready('lookout-bay', low).found[0].acts, ['act d-1']);
});

test('a named part: its state and the act that uses it', () => {
  const [p] = ready('the left seat of the window bench').found;
  assert.equal(p.id, 'c-4/left');
  assert.equal(p.scale, 'part');
  assert.equal(p.acts.length, 1);
  assert.match(p.acts[0], /^act (sit|walk):c-4/);
  assert.deepEqual(p.state, ['free']);
});

test('a Soul by name: the commands to go to it and talk with it, never its body\'s own acts', () => {
  const [a] = ready('Ana').found;
  assert.equal(a.id, 'c-5');
  assert.equal(a.scale, 'soul');
  assert.deepEqual(a.acts, ['act walk:c-5', 'converse start Ana "<words>"', 'say --to Ana "<words>"']);
});

test('nothing meant: the note and the nearest names, as find gives them', () => {
  const r = ready('the swimming pool');
  assert.deepEqual(r.found, []);
  assert.match(r.note, /Nothing here/);
});

test('contents and acts are capped, the rest counted or left to inspect', () => {
  const many = [...cafe, ...Array.from({ length: HOLDS_SHOWN + 2 }, (_, i) => ({ id: `m-${i}`, name: `cup-${i}`, kind: 'eden:cup', scale: 'thing', parent: 'c-2', path: ['Eden', 'Cafe', 'cafe-counter-1'] }))];
  const [c] = ready('cafe counter', many).found;
  assert.equal(c.holds.things.length, HOLDS_SHOWN);
  assert.equal(c.holds.more, 3);
  const busy = { ...kinds, 'eden:counter': { forms: Object.fromEntries(Array.from({ length: ACTS_SHOWN + 2 }, (_, i) => [`f${i}`, { takes: {} }])) } };
  const rows = rowsOf(cafe), r = resolved(find(rows, 'cafe counter', { kinds: busy, path: true }), { rows, kinds: busy, kids: () => [] });
  assert.equal(r.found[0].acts.length, ACTS_SHOWN);
  assert.equal(r.found[0].more_acts, 'inspect c-2');
});

test('a Soul named whole among words that say what to do with it is that Soul, the rest unmatched', () => {
  const r = ready('sit with Ana');
  assert.equal(r.found[0]?.id, 'c-5');
  assert.deepEqual(r.unmatched, ['sit', 'with']);
  assert.deepEqual(ready('sit with Bo').found, [], 'no Soul of that name: nothing');
});

test('a thing is found by the things on it: the counter with the kettle', () => {
  assert.equal(ready('the counter with the kettle on it').found[0]?.id, 'c-2');
  assert.equal(ready('the kettle on the counter').found[0]?.id, 'c-3', 'the word wanted still decides');
});

test('"X by Y": the Xs that stand near a Y, nearest first, when no row holds every word', () => {
  const at = (x, z) => [x * 1e6, 0, z * 1e6];
  const park = [
    { id: 'p-1', name: 'duck pond', kind: 'eden:pond', scale: 'thing', parent: null, path: ['Park'] },
    { id: 'p-2', name: 'bench-north', kind: 'eden:bench', scale: 'thing', parent: null, path: ['Park'] },
    { id: 'p-3', name: 'bench-south', kind: 'eden:bench', scale: 'thing', parent: null, path: ['Park'] },
    { id: 'p-4', name: 'bench-far', kind: 'eden:bench', scale: 'thing', parent: null, path: ['Park'] },
  ];
  const pos = { 'p-1': at(0, 0), 'p-2': at(0, 12), 'p-3': at(0, -6), 'p-4': at(200, 0) };
  const r = ready('a free bench by the pond', park, { spot: (id) => pos[id] });
  assert.deepEqual(r.found.map((f) => f.id), ['p-3', 'p-2'], 'the far bench is left out, the nearest first');
  assert.deepEqual(r.read, ['near "duck pond"']);
  assert.deepEqual(ready('a free bench by the pond', park).found, [], 'with no positions, nothing is near');
});

test('souls#7175: "X by Y" to a wide area measures to its nearest edge, not its middle', () => {
  const at = (x, z) => [x * 1e6, 0, z * 1e6];
  const lake = [
    { id: 'l-1', name: 'west lake', kind: 'eden:place', scale: 'place', parent: null, path: ['Park'] },
    { id: 'l-2', name: 'bench-shore', kind: 'eden:bench', scale: 'thing', parent: null, path: ['Park'] },
    { id: 'l-3', name: 'bench-field', kind: 'eden:bench', scale: 'thing', parent: null, path: ['Park'] },
  ];
  // a lake 160 m by 60 m, its middle at 0,0: the shore bench 3 m off its east edge, 83 m from the middle
  const ring = [[-80e6, -30e6], [80e6, -30e6], [80e6, 30e6], [-80e6, 30e6]];
  const pos = { 'l-1': Object.defineProperty(at(0, 0), 'ring', { value: ring }), 'l-2': at(83, 0), 'l-3': at(0, 70) };
  const r = ready('a bench by the lake', lake, { spot: (id) => pos[id] });
  assert.deepEqual(r.found.map((f) => f.id), ['l-2'], 'the shore bench is by it; the field bench, 40 m off its north edge, is not');
});

test('"X with Y in Z": the X that holds a Y, even when the Y\'s own name says every word', () => {
  const lib = [
    { id: 'l-1', name: 'Library', kind: 'eden:room', scale: 'place', parent: null, path: ['Eden'] },
    { id: 'l-2', name: 'library-desk', kind: 'eden:desk', scale: 'thing', parent: 'l-1', path: ['Eden', 'Library'] },
    { id: 'l-3', name: 'library-desk-lamp', kind: 'eden:desk_lamp', scale: 'thing', parent: 'l-2', path: ['Eden', 'Library', 'library-desk'] },
    { id: 'l-4', name: 'library-table', kind: 'eden:table', scale: 'thing', parent: 'l-1', path: ['Eden', 'Library'] },
  ];
  assert.equal(ready('the desk with the lamp in the library', lib).found[0]?.id, 'l-2');
  assert.equal(ready('the lamp on the desk in the library', lib).found[0]?.id, 'l-3', 'the lamp itself, asked for');
  assert.equal(ready('the table with the lamp', lib).found[0]?.id, undefined, 'no table holds a lamp');
});

test('a word before the one wanted that a name holds before a word between is no name said otherwise', () => {
  const tv = { 'eden:television': { card: { synonyms: ['telly'] } }, 'eden:pond': { card: { synonyms: ['pool'] } } };
  const list = [
    { id: 't-1', name: 'office-lounge-television', kind: 'eden:television', scale: 'thing', parent: null, path: ['Eden'] },
    { id: 't-2', name: 'swimming pond', kind: 'eden:pond', scale: 'thing', parent: null, path: ['Eden'] },
  ];
  const rows = rowsOf(list), ids = (w) => find(rows, w, { kinds: tv }).found.map((f) => f.id);
  assert.deepEqual(ids('the office telly'), ['t-1']);
  assert.deepEqual(ids('swimming pool'), [], 'the pond called swimming pond is still no swimming pool');
});

test('meant: at most three rows, each with the act its words ask for, sent for the message', () => {
  const found = [
    { id: 'b-1', name: 'bench-north', scale: 'thing', in: 'Park', metres: 4, state: ['free'], acts: ['act b-1', 'act sit:b-1 [seat=<left|right>]', 'act paint:b-1 colour=<text>'] },
    { id: 's-1', name: 'Ana', scale: 'soul', doing: 'sitting', acts: ['act walk:s-1', 'converse start Ana "<words>"'] },
    { id: 'p-1', name: 'pond', scale: 'thing', acts: ['act paint:p-1 colour=<text>'] },
    { id: 'x-1', name: 'four', acts: [] },
  ];
  const m = meantOf(found, 'Sit on the bench', { forId: 'm_7' });
  assert.equal(m.length, 3);
  assert.deepEqual(m[0], { id: 'b-1', name: 'bench-north', scale: 'thing', in: 'Park', metres: 4, state: ['free'], act: 'act sit:b-1 --for m_7 --wait' });
  assert.equal(m[1].act, 'act walk:s-1 --for m_7 --wait', 'no act by their words: the first');
  assert.equal(m[2].act, undefined, 'an act with a placeholder is not sent as it is');
  assert.equal(meantOf(found, 'walk to the bench')[0].act, 'act b-1 --wait', 'with no message, no --for');
});
