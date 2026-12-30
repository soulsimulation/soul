// soulsimulation/soulsimulation#12044, #12046: ten visitors walked through a town. "Coffee" named a drawer 1.9 km away and not the counter
// with four cups 16 m off; "nearest chair" one 291 m away beside free chairs at 4 m; "somewhere to sit" named eight other Souls.
// Of the sort asked for, the nearest comes first; what bears just the name said stays first however far.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { rowsOf } from '../brief/copy.mjs';
import { actsOf, bind } from '../daemon/intents.mjs';
import { exactlyNamed } from './exact.mjs';
import { find, verbsOf } from './find.mjs';

const text = (s) => ({ card: { text: 'card', category: s[0] }, text: { card: s[1] } });
const gives = (kind) => ({ who: 'anyone', starts: 'act', effects: [{ change: 'create', kind, into: 'actor_hand' }] });
const hand = { take: { who: 'anyone', starts: 'act', effects: [{ change: 'reparent', what: 'this', into: 'actor_hand' }] } };
const seat = (posture) => ({ slots: { place: { admits: 'body', posture } }, forms: { [posture === 'sit' ? 'sit' : 'lie_down']: {}, ...(posture === 'lie' ? { lie: {} } : {}) } });
const kinds = {
  'eden:humanoid': { forms: { sit_down: {}, lie_down: {} } },
  'eden:counter': { ...text(['kitchen', 'A counter with cupboards.']), forms: { take: gives('eden:cup_of_coffee') } },
  'eden:cup_of_coffee': { ...text(['drink', 'A cup of coffee: pick it up and sip it.']), forms: { ...hand, sip: {} } },
  'eden:shop_counter': { ...text(['shop', 'A counter.']), forms: { take_apple: gives('eden:apple') } },
  'eden:apple': { ...text(['food', 'An apple: eat it.']), forms: { ...hand, eat: {} } },
  'eden:drinks_fridge': { ...text(['shop', 'Cold bottles to drink.']), forms: { open: {} } },
  'eden:chair': seat('sit'), 'eden:bench': seat('sit'), 'eden:bed': seat('lie'), 'eden:toilet': seat('sit'),
};
const id = (n) => `${'ab'.repeat(16)}-${n}`;
let n = 100;
const thing = (name, kind, m, more = {}) => ({ id: id(++n), name, kind: `eden:${kind}`, scale: 'thing', path: ['town'], m, ...more });
const soul = (name, m) => thing(name, 'humanoid', m, { scale: 'soul', soul: `soul-${name}` });
const ask = (rows, words, opts = {}) => find(new Map(rows.map((r) => [r.id, r])), words, { kinds, metres: (r) => r.m, ...opts });
const names = (a) => a.found.map((f) => f.name);

const town = () => [
  thing('colab-drawer-coffee', 'mars_drawer', 1890), thing('coffee-table-ceramic-cup', 'mars_cup', 1819), thing('coffee-table-ceramic-cup-2', 'mars_cup', 1819),
  thing('kitchen-counter', 'counter', 16), thing('shop-fridge', 'drinks_fridge', 303), thing('bar', 'shop_counter', 14), thing('apple 7', 'apple', 307),
  ...[291, 292].map((m, i) => thing(`chair ${84 + i}`, 'chair', m)), ...[4, 5, 8].map((m, i) => thing(`cafe-chair-${i}b`, 'chair', m)),
  thing('toilet', 'mars_fidelity_toilet_1', 2003), thing('bath-toilet', 'toilet', 2),
];

test('a sort of thing: the near one first, whether by its name, its kind or what it gives, and the far ones after it', () => {
  const rows = town();
  for (const words of ['coffee', 'coffee near me', 'nearest coffee', 'coffee close by', 'some coffee nearby', 'a cup of coffee', 'cup', 'something to drink']) {
    const a = ask(rows, words);
    assert.deepEqual([a.found[0].name, a.found[0].metres, a.found[0].act, a.unmatched], ['kitchen-counter', 16, `take:${a.found[0].id}`, undefined], words);
  }
  assert.ok(names(ask(rows, 'coffee')).includes('colab-drawer-coffee'), 'what is far stays in the answer');
  for (const words of ['chair', 'nearest chair', 'the closest chair', 'a chair near me']) assert.deepEqual(names(ask(rows, words)).slice(0, 4), ['cafe-chair-0b', 'cafe-chair-1b', 'cafe-chair-2b', 'chair 84'], words);
  assert.deepEqual(names(ask(rows, 'apple')), ['bar', 'apple 7']);
  assert.deepEqual(names(ask(rows, 'toilet')), ['bath-toilet', 'toilet'], 'a name that only says the sort is no name of its own');
});

test('one certain thing by its own name stays first, however far; only "nearest" asks for another', () => {
  const place = (name, kind, m, scale = 'building') => thing(name, kind, m, { scale });
  const rows = [place('Library', 'hall', 300), thing('library shelf', 'bookcase', 5), place('Lighthouse', 'tower', 1800), thing('lighthouse lamp', 'lamp', 16), place('old lighthouse', 'tower', 40),
    thing('bus-stop-beach', 'tram_stop', 700), thing('bus-stop-beach-2', 'tram_stop', 20), soul('Jude', 900), thing('jude bench', 'bench', 3),
    soul('Rose', 800), thing('rose 9', 'rose', 2), place('Pantry', 'room', 600, 'place'), thing('pantry 3', 'pantry', 6), place('Kitchen', 'room', 90, 'place'), place('Kitchen', 'room', 40, 'place')];
  for (const [words, name] of [['the library', 'Library'], ['library', 'Library'], ['the lighthouse', 'Lighthouse'], ['bus-stop-beach', 'bus-stop-beach'], ['Jude', 'Jude'], ['Rose', 'Rose'], ['the pantry', 'Pantry'], ['nearest pantry', 'pantry 3'], ['nearest library', 'Library'], ['nearest lighthouse', 'old lighthouse']]) assert.equal(ask(rows, words).found[0].name, name, words);
  assert.deepEqual(ask(rows, 'kitchen').found.map((f) => f.metres), [40, 90], 'of two called just so, the nearer');
});

test('what is made on the spot is not given: the campfire comes before the site one could lay another on', () => {
  const own = { ...kinds, 'eden:campfire': { ...text(['camp', 'A fire.']), ...seat('sit') }, 'eden:fire_site': { card: { text: 'card', category: 'camp', synonyms: ['s1'] }, text: { card: 'Stones and wood.', s1: 'campfire' }, forms: { lay: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'eden:campfire', into: 'out' }] } } } };
  const rows = [thing('campfire', 'campfire', 120), thing('fire laying site', 'fire_site', 47)];
  for (const words of ['campfire', 'the campfire', 'nearest campfire', 'somewhere to sit by the campfire', 'somewhere to sit']) {
    const [first] = ask(rows, words, { kinds: own }).found;
    assert.deepEqual([first?.name, first?.act], ['campfire', undefined], words);
  }
});

test('"nearest to the pond" is near the pond, not near the one who asks', () => {
  const spots = { 1: [0, 0, 0], 2: [90e6, 0, 0], 3: [100e6, 0, 0], 4: [98e6, 0, 0] }, rows = [thing('bench a', 'bench', 1), thing('bench b', 'bench', 90), thing('pond', 'pond', 100), thing('bench c', 'bench', 98)];
  const spot = (i) => spots[rows.findIndex((r) => r.id === i) + 1];
  for (const words of ['bench nearest to the pond', 'bench near the pond', 'a bench by the pond']) assert.deepEqual(names(ask(rows, words, { spot })), ['bench c', 'bench b'], words);
});

test('a Soul the words fit just as well is still asked about, and never taken for the sort', () => {
  const rows = [soul('Mark Light', 3), thing('hall light', 'floor_lamp', 5), thing('desk light', 'floor_lamp', 60)], a = ask(rows, 'light');
  assert.deepEqual([names(a), a.tied], [['hall light', 'desk light', 'Mark Light'], 3]);
});

test('somewhere to sit or lie: free seats before taken ones, the nearest first, and never a Soul', () => {
  const souls = Array.from({ length: 8 }, (_, i) => soul(`Soul${i}`, i + 1)), rows = [...souls, thing('chair 1', 'chair', 4, { seated: 1 }), thing('bench 2', 'bench', 9), thing('chair 3', 'chair', 30), thing('bed 4', 'bed', 12), thing('bed 5', 'bed', 7)];
  for (const words of ['somewhere to sit', 'something to sit on', 'a place to sit', 'where can I sit', 'somewhere to sit near me']) {
    const a = ask(rows, words);
    if (words.includes('near me')) assert.equal(a.found[0].metres, 4, 'near me: the distance alone');
    else assert.deepEqual(names(a), ['bench 2', 'chair 3', 'chair 1'], words);
  }
  assert.deepEqual(names(ask(rows, 'somewhere to lie down')), ['bed 5', 'bed 4']);
  assert.deepEqual(ask(souls, 'somewhere to sit').found, [], 'no seat: none, and no Soul for one');
  assert.equal(ask(rows, 'who can I sit with').found[0].name, 'Soul0', 'asked for people, Souls are found');
  assert.equal(ask(rows, 'something to say to Soul3').found[0]?.name, 'Soul3', 'a Soul the words name');
});

test('what gives it is taken from the nearest, though several give it; two loose cups are still asked about', () => {
  const me = soul('Gia', 0), counters = [thing('kitchen-counter', 'counter', 16), thing('house counter', 'counter', 18), thing('coffee-table-ceramic-cup', 'mars_cup', 1819)];
  const room = (rows) => {
    const copy = { roots: () => '{}' }, held = rowsOf(copy), metres = (r) => r.m;
    for (const r of [me, ...rows]) held.set(r.id, r);
    const findOne = (words, verb) => ({ ...find(held, words, { verb, kinds, self: me.soul, metres }), exact: exactlyNamed(held, words, { self: me.soul, metres, can: (r) => !verb || verbsOf(kinds[r.kind]).includes(verb) }) });
    bind({ copy, NS: 'eden', ME: me.soul, heldKinds: () => kinds, findOne, findRows: (w, v) => findOne(w, v).found, readyChoices: () => [] });
  };
  room(counters);
  for (const words of ['take:coffee', 'take:cup', 'take:a cup of coffee']) assert.deepEqual(actsOf([words], { resolve: true }).map((c) => [c.form, c.this]), [['take', counters[0].id]], words);
  const cups = [thing('cup_of_coffee 1', 'cup_of_coffee', 2), thing('cup_of_coffee 2', 'cup_of_coffee', 3)];
  room(cups);
  assert.throws(() => actsOf(['take:coffee'], { resolve: true }), /names 2 things/);
});
