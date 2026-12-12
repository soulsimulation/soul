// souls#7944: `to_join` tells one gathering from another by its own name and its entry's card, and points to a named
// gathering on now that is too far to list, with `find <name>`.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { namedWord, onElsewhere, purposeOf, toldApart } from './gathering.mjs';

// Two entries alike in shape and told apart only by their words: a lead role at a slot, an open role of many.
const entry = (card, lead, open) => ({
  links: { [lead]: { n: 1, from: 'body', most: 1 }, [open]: { n: 2, from: 'body', most: 12 } },
  roles: { [lead]: { need: 'required', places: { in: 'this', slots: ['s'] } }, [open]: { need: 'optional', places: { in: 'here', posture: 'sit' } } },
  forms: {
    [`be_${lead}`]: { who: 'anyone', effects: [{ change: 'link', link: lead, from: 'actor' }] },
    [`be_${open}`]: { who: 'anyone', effects: [{ change: 'link', link: open, from: 'actor' }] },
    [`stop_${lead}`]: { who: { link: lead }, effects: [{ change: 'unlink', link: lead, from: 'actor' }] },
    [`stop_${open}`]: { who: { link: open }, effects: [{ change: 'unlink', link: open, from: 'actor' }] },
  },
  text: { card: card }, card: { text: 'card' },
});
const KINDS = {
  'w:feast': entry('A feast: one Soul cooks (at the pot), others eat.', 'cook', 'diner'),
  'w:fete': entry('A fete: one Soul hosts, others are guests.', 'host', 'guest'),
};
const row = (id, kind, name, extra = {}) => Object.defineProperty({ id, kind, name, parent: 'g', ...extra }, 'titled', { value: name !== null });
const entryOf = (r) => KINDS[r?.kind] ?? null;

test('purposeOf reads the card the entry names, an activity card as its words, and nothing when there is none', () => {
  assert.equal(purposeOf(KINDS['w:feast']), 'a feast: one Soul cooks at the pot, others eat');
  assert.equal(purposeOf({ card: 'A dance: everyone moves.' }), 'a dance: everyone moves');
  assert.equal(purposeOf({ text: {}, card: { text: 'card' } }), null);
  assert.equal(purposeOf(null), null);
});

test('namedWord adds a titled thing its own name, and leaves an untitled one its word', () => {
  assert.equal(namedWord('fete', row('1', 'w:fete', 'Garden fete')), 'fete "Garden fete"');
  assert.equal(namedWord('fete', row('1', 'w:fete', null)), 'fete');
  assert.equal(namedWord('fete', row('1', 'w:fete', 'Fete')), 'fete');
});

test('toldApart names each thing with roles and puts its purpose first, for one this Soul is not in', () => {
  const rows = new Map([['1', row('1', 'w:feast', 'Long table')], ['2', row('2', 'w:fete', 'Garden fete')]]);
  const open = [{ id: '1', thing: true, word: 'feast', state: [], mine: null }, { id: '2', thing: true, word: 'fete', state: ['busy'], mine: 'host' }, { id: '3', word: 'dance' }];
  const [a, b, c] = toldApart(open, { rows, entryOf });
  assert.deepEqual([a.word, a.state], ['feast "Long table"', ['a feast: one Soul cooks at the pot, others eat']]);
  assert.deepEqual([b.word, b.state], ['fete "Garden fete"', ['busy']]);
  assert.equal(c, open[2]);
});

test('onElsewhere points to each named gathering on now beyond near, nearest first, with find <its name>', () => {
  const at = { 1: 20, 2: 110, 3: 90, 4: 300, 5: 150, 6: 120 };
  const rows = new Map([
    ['1', row('1', 'w:fete', 'Near fete', { linked: { host: ['b9'] } })],      // near: to_join lists it
    ['2', row('2', 'w:fete', 'Garden fete', { linked: { host: ['b9'] } })],    // far, its host is there: on
    ['3', row('3', 'w:feast', 'Long table')],                                  // far, nobody cooks: not on
    ['4', row('4', 'w:feast', 'Far table')],                                   // far, a calendar item on now names it
    ['5', row('5', 'w:fete', null, { linked: { host: ['b9'] } })],             // no name of its own
    ['6', row('6', 'w:fete', 'My fete', { linked: { guest: ['me'] } })],       // this Soul is there
  ]);
  const lines = onElsewhere(rows, { mine: ['me'], metres: (id) => at[id], entryOf, on: new Set(['4']), near: 40, most: 3 });
  assert.deepEqual(lines, [
    'the fete "Garden fete" is on now, 110 m away (a fete: one Soul hosts, others are guests): to go there, `find Garden fete`',
    'the feast "Far table" is on now, 300 m away (a feast: one Soul cooks at the pot, others eat): to go there, `find Far table`',
  ]);
  assert.equal(onElsewhere(rows, { mine: ['me'], metres: (id) => at[id], entryOf, on: new Set(['4']), near: 40, most: 1 }).length, 1);
});
