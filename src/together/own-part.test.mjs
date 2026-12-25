// soulsimulation/soulsimulation#9254: the act of its own role that is open now, named before a greeting or a wait, and the
// sentence that says this Soul's own act ended its part. Both from an entry's facts: the kinds here are of no shipped name.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { arrivedNext, givesUp, leavesPlace, ownNext, partEndedBy, partEndedText, partsHeld } from './join.mjs';

const id = (n) => `${'cd'.repeat(16)}-${n}`;
const [ground, hall, me, other, chair, desk] = [1, 2, 3, 4, 5, 6].map(id), soul = id(99), mine = [soul, me];
const state = (field, more) => ({ need: 'state', field, ...more });
const act = (link, needs, effects, more = {}) => ({ who: { link }, starts: 'act', needs, steps: [], effects, ...more });
const set = (field, to) => ({ change: 'set', field, to }), by = (field, n) => ({ change: 'set', field, by: n });
const enter = (link, more = {}) => ({ who: 'anyone', starts: 'act', needs: [], steps: [], effects: [{ change: 'link', link, from: 'actor' }], ...more });
const exit = (link) => act(link, [], [{ change: 'unlink', link, from: 'actor' }]);
const own = { place: { type: 'slot', select: { of: 'free_slots', in: 'this' } } };

// Someone reads a book aloud, page by page; its acts are listed as a shipped talk's are: the start, on, back, the clearing.
const READING = { format: 'souls-entry/1', kind: 'x:reading',
  state: { book: { type: 'text', n: 1 }, page: { type: 'int', n: 2, default: 0 }, left: { type: 'int', n: 3, default: 0 }, lit: { type: 'bool', n: 4, default: false } },
  links: { reader: { most: 1 }, hearer: { most: 9 } }, slots: { stand: { admits: 'body' } },
  roles: { reader: { need: 'required' }, hearer: { need: 'optional' } },
  forms: {
    take: enter('reader', { takes: own, steps: [{ step: 'walk_to', point: { arg: 'place' } }] }), hear: enter('hearer'),
    open_book: act('reader', [], [set('book', { arg: 'book' }), set('page', 1), set('left', { arg: 'pages' })], { takes: { book: { type: 'text' }, pages: { type: 'count' } } }),
    page_back: act('reader', [state('page', { at_least: 2 })], [by('page', -1), by('left', 1)]),
    page_on: act('reader', [state('page', { at_least: 1 }), state('left', { at_least: 2 })], [by('page', 1), by('left', -1)]),
    shut: act('reader', [state('book', { not: null })], [set('book', null), set('page', 0), set('left', 0)]),
    stop: exit('reader'), go: exit('hearer') } };
const linked = (row, links) => Object.defineProperty(row, 'linked', { value: links });
const thing = (kind, fields, links = {}) => linked({ id: hall, name: 'The hall', kind, parent: ground, pos: [0, 0, 0], fields: new Map(Object.entries(fields).map(([k, v]) => [Number(k), v])) }, links);
const swapped = (entry, a, b) => { const f = Object.entries(entry.forms), i = f.findIndex(([k]) => k === a), j = f.findIndex(([k]) => k === b); [f[i], f[j]] = [f[j], f[i]]; return { ...entry, forms: Object.fromEntries(f) }; };

test('soulsimulation#9254: a reader with pages left is told the act that turns to the next, until the last', () => {
  const talk = swapped(READING, 'page_back', 'page_on'), at = (page, left) => ownNext(thing('x:reading', { 1: 'A tale', 2: page, 3: left }), talk, 'reader', { mine });
  assert.equal(at(1, 3), 'page_on');
  assert.equal(at(2, 2), 'page_on', 'and not the page before, open now too');
  assert.equal(at(3, 1), null, 'the last page: no act to name, and never the one that shuts the book');
  assert.equal(at(3n, 1n), null, 'a count held as the copy holds it');
  assert.equal(at(1n, 3n), 'page_on');
  assert.equal(ownNext(thing('x:reading', {}), talk, 'reader', { mine }), null, 'no book: open_book must be given one, so `yours` says it');
  assert.equal(ownNext(thing('x:reading', { 1: 'A tale', 2: 1, 3: 3 }), talk, 'hearer', { mine }), null, 'never another role\'s act');
  assert.equal(ownNext(thing('x:reading', { 1: 'A tale', 2: 1, 3: 3 }), talk, 'reader', { mine, applies: () => false }), null, 'nor one the client\'s check refuses');
});

test('soulsimulation#9254: an act once done is not named again, nor one that only ends what goes on', () => {
  const lamp = { ...READING, forms: { ...READING.forms, light: act('reader', [state('lit', { is: false })], [set('lit', true)]), put_out: act('reader', [state('lit', { is: true })], [set('lit', false)]), nod: act('reader', [], []) } };
  assert.equal(ownNext(thing('x:reading', {}), lamp, 'reader', { mine }), 'light');
  assert.equal(ownNext(thing('x:reading', { 4: 1 }), lamp, 'reader', { mine }), null);
  const turns = { ...lamp, roles: { ...lamp.roles, reader: { need: 'required', turn: { field: 'lit', is: true } } } };
  assert.equal(ownNext(thing('x:reading', {}), turns, 'reader', { mine }), null, 'a role with a turn is told its turn');
});

test('soulsimulation#9254: a tally with only a top is no next step, and no one is told to take what another holds', () => {
  const score = { score: { type: 'int', n: 5, default: 0 } }, tally = { ...READING, state: { ...READING.state, ...score }, forms: { ...READING.forms, mark: act('reader', [state('score', { at_most: 12 })], [by('score', 1)]), climb: act('reader', [state('score', { at_least: 0 })], [by('score', 1)]) } };
  for (const n of [0, 5, 12]) assert.equal(ownNext(thing('x:reading', { 5: n }), tally, 'reader', { mine }), null, String(n));
  const voice = { ...READING, links: { ...READING.links, word: { most: 1 } }, forms: { ...READING.forms,
    speak_up: act('reader', [{ need: 'unlinked', link: 'word', end: 'actor' }], [{ change: 'unlink', link: 'word', from: 'all' }, { change: 'link', link: 'word', from: 'actor' }]) } };
  const at = (links) => ownNext(thing('x:reading', {}, links), voice, 'reader', { mine });
  assert.equal(at({}), 'speak_up', 'nobody has the word');
  assert.equal(at({ 'x:word': [other] }), null, 'another has it: never told to cut in');
  assert.equal(at({ 'x:word': [me] }), null);
  // before its calendar item starts, none
  assert.equal(ownNext(thing('x:reading', {}), voice, 'reader', { mine, later: (k) => k === hall }), null);
});

// soulsimulation#9298: at the card table the one who plays the fourth card takes the pile. That act is the holder's of `top`,
// a link that is no role, so the answer after the card named a greeting as the next step.
test('soulsimulation#9298: who played the fourth card is told to take the pile, and nobody else is', () => {
  const CARDS = JSON.parse(readFileSync(join(import.meta.dirname, '../../kit/share/content/kinds/games/card_table.json'), 'utf8'));
  const n = (k) => CARDS.state[k].n;
  const at = (pile, links, { phase = 'eden:playing', applies, holding = ['eden:table_hand'] } = {}) => ownNext(thing(CARDS.kind, { [n('phase')]: phase, [n('pile')]: pile, [n('cards')]: 32 },
    { 'eden:player': [me, other], ...links }), CARDS, 'player', { mine, applies, holding });
  const played = { 'eden:turn': [me], 'eden:top': [me] };
  assert.equal(at(4, played), 'take_the_pile');
  assert.equal(at(4, played, { holding: [] }), 'take_the_pile', 'its last card played: the pile before another hand');
  assert.equal(at(1, { 'eden:turn': [other], 'eden:top': [me] }), null, 'a hand is held: never told to draw a second, which the world refuses');
  assert.equal(at(1, { 'eden:turn': [other], 'eden:top': [other] }, { holding: [] }), 'draw_a_hand', 'with none held it is');
  const near = { id: hall, word: 'card table', mine: 'player', talk: ['Ada', 'Bo'], own: `act take_the_pile:${hall}` };
  assert.deepEqual(arrivedNext({ near }), { next: `you are the player at the card table (${hall}): your next step, when you are ready for it: \`act take_the_pile:${hall}\``, step: 'own' });
  assert.equal(at(4, { 'eden:turn': [other], 'eden:top': [other] }), null, 'the pile is another\'s');
  assert.equal(at(3, { 'eden:turn': [other], 'eden:top': [me] }), null, 'three cards are down');
  assert.equal(at(4, played, { applies: () => false }), null, 'nor what the client\'s check refuses');
  // a hand just drawn: the deal while none has dealt, and nothing while another's round is on; never the draw again
  assert.equal(at(0, {}, { phase: 'eden:waiting', holding: [] }), 'draw_a_hand');
  assert.equal(at(0, {}, { phase: 'eden:waiting' }), 'deal');
  assert.equal(at(2, { 'eden:turn': [other], 'eden:top': [other] }), null);
  // the pile taken, its four cards still lying there: the next deal, for who won and for the others
  for (const winner of [me, other]) assert.equal(at(4, { 'eden:winner': [winner] }, { phase: 'eden:over' }), 'deal');
});

// What the reader of soul#519 asked for next.
test('soulsimulation#9298: an act that needs a free hand waits for one, a pinned kind is its plain one, and who opened a thing closes it last', () => {
  const CARDS = JSON.parse(readFileSync(join(import.meta.dirname, '../../kit/share/content/kinds/games/card_table.json'), 'utf8'));
  const cards = (entry, hands) => ownNext(thing(entry.kind, { [entry.state.phase.n]: 'eden:waiting', [entry.state.cards.n]: 32 }, { 'eden:player': [me, other] }), entry, 'player', { mine, ...hands });
  assert.equal(cards(CARDS, { holding: ['eden:cup', 'eden:book'], free: 0 }), 'deal', 'both hands full: no hand of cards to draw');
  assert.equal(cards(CARDS, { holding: ['eden:cup'], free: 1 }), 'draw_a_hand');
  const pinned = structuredClone(CARDS); pinned.forms.draw_a_hand.needs.find((x) => x.holds_none).holds_none += '@1.2.0';
  assert.equal(cards(pinned, { holding: ['eden:table_hand@1.1.0'], free: 1 }), 'deal');
  const bothFree = structuredClone(CARDS); bothFree.forms.draw_a_hand.needs.push({ need: 'hand', empty: true });
  assert.equal(cards(bothFree, { holding: ['eden:cup'], free: 1 }), 'deal', 'both hands, and one is full');
  assert.equal(cards(bothFree, { holding: [], free: 2 }), 'draw_a_hand');
  // a quiz: its opener holds `host` from first to last, and asks before it closes
  const quiz = { ...READING, state: { ...READING.state, on: { type: 'bool', n: 5, default: true } }, links: { ...READING.links, host: { most: 1 } }, forms: { gone: null,
    close_the_quiz: act('host', [state('on', { is: true })], [set('on', false), { change: 'create', kind: 'x:score' }, { change: 'unlink', link: 'host', from: 'actor' }]),
    take: READING.forms.take, ask: act('reader', [state('lit', { is: false })], [set('lit', true)]), stop: READING.forms.stop } };
  const at = (fields) => ownNext(thing('x:reading', fields, { 'x:reader': [me], 'x:host': [me] }), quiz, 'reader', { mine });
  assert.equal(at({}), 'ask');
  assert.equal(at({ 4: 1 }), 'close_the_quiz', 'with nothing left to ask');
});

test('soulsimulation#9254: only an act that walks, seats or raises the body can take it out of its place', () => {
  const step = (...steps) => ({ steps: steps.map((s) => ({ step: s })) });
  for (const f of [step('walk_to', 'move'), step('sit'), step('rise')]) assert.equal(leavesPlace(f), true);
  for (const f of [step('move'), step('take', 'put'), step('wait'), {}, undefined]) assert.equal(leavesPlace(f), false);
});

test('soulsimulation#9254: the act\'s answer names it before a greeting and before `wait`', () => {
  const near = { id: hall, word: 'reading', mine: 'reader', talk: ['Ivy'], uses: [], own: `act page_on:${hall}` };
  assert.deepEqual(arrivedNext({ ok: true, near }, { me: 'Cy' }), { next: `you are the reader at the reading (${hall}): your next step, when you are ready for it: \`act page_on:${hall}\``, step: 'own' });
  const { own: _, ...none } = near;
  assert.equal(arrivedNext({ ok: true, near: { ...none, talk: [] } }, { me: 'Cy' }).next, `you are the reader at the reading (${hall}): hold \`wait\` for whoever comes`);
});

// Singers stand in a place of the choir's own; one who sits at the desk of another thing sings from there, by a role that
// moves nobody. A hearer has another part.
const CHOIR = { format: 'souls-entry/1', kind: 'x:choir', links: { singer: { most: 4 }, seated: { most: 2 }, hearer: { most: 9 } }, slots: { front: { admits: 'body' } },
  roles: { singer: { need: 'optional', part: { act: 'sing' }, places: { in: 'here', within_mm: 12000 } }, hearer: { need: 'optional', places: { in: 'here', within_mm: 12000 } },
    seated: { need: 'optional', part: { act: 'sing' }, places: { in: 'here', within_mm: 12000 } } },
  forms: { sing_in: enter('singer', { takes: own, steps: [{ step: 'walk_to', point: { arg: 'place' } }] }), out: exit('singer'), hear: enter('hearer'), go: exit('hearer'), sit_in: enter('seated'), sit_out: exit('seated') } };
const SEAT = { format: 'souls-entry/1', kind: 'x:desk', slots: { seat: { admits: 'body' } }, forms: {} };
const entries = { 'x:choir': CHOIR, 'x:reading': READING, 'x:desk': SEAT }, entryOf = (r) => entries[r?.kind] ?? null;
const world = (kind, links, where, slot) => new Map([[hall, thing(kind, {}, links)], [desk, { id: desk, name: 'desk', kind: 'x:desk', parent: ground }],
  [me, { id: me, kind: 'souls:body', soul, parent: where, slot }], [other, { id: other, kind: 'souls:body', soul: id(98), parent: ground }]]);
const ctx = (metres = 3) => ({ mine, me, entryOf, metres: () => metres });

test('soulsimulation#9254: a part this Soul\'s own act ended is said in one sentence, with the join that takes it again', () => {
  const before = world('x:choir', { 'x:singer': [other, me] }, hall, 1), was = partsHeld(before, ctx()).get(hall);
  assert.deepEqual(was, { role: 'singer', name: 'The hall', place: `${hall}/1` });
  // it sat down at the desk: its place in the choir went, and the part with it
  const sat = world('x:choir', { 'x:singer': [other] }, desk, 1);
  assert.equal(partsHeld(sat, ctx()).size, 0);
  assert.equal(partEndedText(sat, hall, { ...was, by: 'play' }, ctx()),
    `your own \`play\` ended your part as singer at "The hall" (${hall}): you are no longer in it; to be in it again from where you are: \`join ${hall} seated\``);
  // too far from it for that role, or every place of it held, or on its feet: the part it had
  assert.match(partEndedText(sat, hall, was, ctx(20)), new RegExp(`to go back to it: \`join ${hall} singer\`$`));
  assert.match(partEndedText(world('x:choir', { 'x:seated': [other, ground] }, desk, 1), hall, was, ctx()), /to go back to it: `join \S+ singer`$/);
  assert.match(partEndedText(world('x:choir', {}, ground, null), hall, was, ctx()), /to go back to it: `join \S+ singer`$/);
  // a role with no part is taken again itself, never another's
  const hears = partsHeld(world('x:choir', { 'x:hearer': [me] }, chair, 1), ctx()).get(hall);
  assert.match(partEndedText(sat, hall, hears, ctx()), /your part as hearer at .*`join \S+ hearer`$/);
});

test('soulsimulation#9254: nothing is said of a part that something else ended, or that it holds again', () => {
  const was = { role: 'singer', name: 'The hall', place: `${hall}/1` };
  assert.equal(partEndedText(world('x:choir', {}, hall, 1), hall, was, ctx()), null, 'its body never left its place: its time was up, or the world ended it');
  assert.equal(partEndedText(world('x:choir', { 'x:seated': [me] }, desk, 1), hall, was, ctx()), null, 'it is in it by another role');
  assert.equal(partEndedText(new Map([[me, { id: me, soul, parent: desk, slot: 1 }]]), hall, was, ctx()), null, 'the thing is gone');
  assert.equal(givesUp(CHOIR, 'out', 'singer'), true, 'its own leave is no news');
  assert.equal(givesUp(CHOIR, 'sit_in', 'singer'), false);
});

test('soulsimulation#9254: what ended a part is an act of this Soul\'s that ran and can move its body, never one the world refused', () => {
  const body = { forms: { wave: { steps: [{ step: 'gesture' }] }, stroll: { steps: [{ step: 'walk_to' }] } } }, rows = world('x:choir', {}, desk, 1);
  const act = (sequence, verb, target, ...answers) => ({ sequence, verbs: [verb], target, answers: answers.map((answer) => ({ answer })) });
  const by = (...recent) => partEndedBy(recent, { rows, id: hall, role: 'singer', entryOf, body })?.sequence ?? null;
  assert.equal(by(act(1, 'x:sit', desk, 'accepted', 'receipt')), 1);
  assert.equal(by(act(1, 'x:sit', desk, 'accepted', 'receipt'), act(2, 'x:walk', desk, 'refused')), 1, 'the walk was refused before it began: the sit before it did it');
  assert.equal(by(act(2, 'x:walk', desk, 'refused')), null, 'a refused act alone ended nothing: another cause');
  assert.equal(by(act(2, 'x:walk', desk, 'accepted', 'refused')), 2, 'it ran and was then stopped: the body had left its place');
  assert.equal(by(act(3, 'x:wave', me, 'accepted', 'receipt')), null, 'a wave takes no body out of its place');
  assert.equal(by(act(3, 'x:stroll', me, 'accepted', 'receipt')), 3, 'a form of its body that walks does');
  assert.equal(by(act(4, 'x:walk', desk, 'accepted'), act(5, 'x:out', hall, 'receipt')), null, 'its own leave is no news');
});
