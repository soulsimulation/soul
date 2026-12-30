// The creator's own edits the world keeps for undo, named and put into `history` (soulsimulation/soulsimulation#8862).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DAY, history, memoryLines } from './history.mjs';
import { CLOSED_NOTE, countOf, entriesOf, keptWords, toldEdit, turnedBy } from './kept.mjs';

const S = '1a'.repeat(16), ME = `${'c0'.repeat(16)}-3`, MUG = `${S}-7`, CHEST = `${S}-4`, ROOM = `${S}-2`;
const mug = { did: 'placed', id: MUG, kind: 'eden:coffee_mug', in: CHEST, in_kind: 'eden:chest', closed: true };
const bench = { did: 'moved', id: `${S}-9`, kind: 'eden:park_bench', in: ROOM, in_kind: 'souls:room' };
const rows = new Map([[ROOM, { id: ROOM, name: 'hall', parent: null }], [CHEST, { id: CHEST, name: 'sea chest', parent: ROOM }]]);

test('an edit is said by its things\' names, one that is gone by its kind', () => {
  assert.equal(keptWords({ things: [mug, bench] }, rows), 'placed coffee mug in "sea chest"; moved park bench to hall');
  const pine = (n) => ({ did: 'placed', id: `p-${n}`, kind: 'eden:pine@1', in: 'g', in_kind: 'eden:ground@1' });
  assert.equal(keptWords({ things: [bench, ...[1, 2, 3, 4].map(pine)], more: 11 }, rows), 'placed 4 pines; moved park bench to hall and 11 more things', 'the most first, and the open ground goes unsaid');
  assert.deepEqual(toldEdit({ first: 9, at: 0, state: 'redone', turned: 7200e6, build: 'wood', step: 'pines', things: [pine(1)] }, rows, 7500e6), { edit: 9, did: 'placed pine', when: '2 h ago', redone: '5 min ago', build: 'wood', step: 'pines', things: ['p-1'] });
  const theirs = (by, yours) => { const { yours: y, by: b } = toldEdit({ first: 9, at: 0, state: 'made', by, things: [pine(1)] }, rows, 60e6, yours); return [y, b]; };
  assert.deepEqual([theirs(`${S}-${2n ** 45n + 3n}`), theirs(`${S}-${2n ** 45n + 3n}`, true), theirs(`${S}-1`)], [[undefined, 'an operator of the site'], [true, undefined], [undefined, undefined]]);
  assert.equal(keptWords({ things: [1, 2, 3, 4].map((n) => ({ ...mug, id: `m-${n}` })), more: 1 }), 'placed 4 coffee mugs in chest and 1 more thing');
});

test('soulsimulation/soulsimulation#11173: things of one kind are said by their number and plural, and those the world only counts stay a count', () => {
  const of = (kind, n, did = 'changed') => Array.from({ length: n }, (_, i) => ({ did, id: `${kind}-${i}`, kind: `eden:${kind}@1`, in: 'g', in_kind: 'eden:ground@1' }));
  const said = (things, more, names = new Map()) => keptWords({ things, ...(more ? { more } : {}) }, names);
  assert.deepEqual([1, 2, 3, 8].map((n) => said(of('chair', n))), ['changed chair', 'changed 2 chairs', 'changed 3 chairs', 'changed 8 chairs'], 'an edit of one kind');
  assert.equal(said([...of('bench', 1), ...of('chair', 5)]), 'changed 5 chairs; changed bench', 'of several kinds, the most first');
  assert.equal(said([...of('chair', 4), ...of('bench', 2), ...of('bookshelf', 1), ...of('lamp', 1)], 3), 'changed 4 chairs; changed 2 benches; changed bookshelf and 4 more things');
  // the world names eight things of an edit and gives the number of the others: they may be of any kind
  assert.equal(said(of('chair', 8), 4), 'changed 8 chairs and 4 more things');
  const named = new Map([['chair-0', { id: 'chair-0', name: 'Rose' }], ['chair-1', { id: 'chair-1', name: 'Rose' }]]);
  assert.equal(said(of('chair', 3), 0, named), 'changed Rose; changed Rose; changed chair', 'a few are told by the names they have');
  const twice = of('chair', 1);
  assert.equal(said([...twice, ...twice]), 'changed chair', 'one thing written twice is one');
});

test('the plural of a kind\'s name', () => {
  const plural = (name) => countOf(2, name).slice(2);
  for (const [one, many] of Object.entries({
    chair: 'chairs', 'park bench': 'park benches', box: 'boxes', bus: 'buses', glass: 'glasses', library: 'libraries', tray: 'trays', bookshelf: 'bookshelves', loaf: 'loaves', roof: 'roofs', knife: 'knives', piano: 'pianos',
    snowman: 'snowmen', ottoman: 'ottomans', sheep: 'sheep', stairs: 'stairs', wildflowers: 'wildflowers', 'cup of coffee': 'cups of coffee', 'beam 6m': 'beam 6m', constructor: 'constructors',
  })) assert.equal(plural(one), many);
  assert.equal(countOf(1, 'chair'), 'chair');
});

test('an undo is named by its receipt\'s own entries alone: one the creator\'s page turned meanwhile is never named for it', () => {
  // B undone (61), A undone (71, 72), then A redone (81): B is not what the undo of A took back. And the other way.
  const edits = [{ first: 81, state: 'redone' }, { first: 61, state: 'undone' }];
  assert.deepEqual([turnedBy(edits, 'undo', [71, 72]), turnedBy(edits, 'undo', [61])?.first, turnedBy(edits, 'redo', [81, 82])?.first], [null, 61, 81]);
  assert.equal(turnedBy([{ first: 81, state: 'undone' }, { first: 61, state: 'redone' }], 'redo', [71]), null);
  assert.equal(turnedBy(edits, 'undo', entriesOf(new Map([[2, new Map([[3, 1], [5, []]])]]))), null, 'a world before this lists none');
  assert.deepEqual(entriesOf(new Map([[2, new Map([[3, 1], [5, [71, 72n]]])]])), [71, 72]);
});

test('after a hand-over the creator before\'s edits are told as theirs, never as mine', async () => {
  const edits = [{ first: 9, at: DAY + 60e6, state: 'undone', turned: DAY + 120e6, by: `${'c1'.repeat(16)}-1`, turned_by: ME, things: [mug] }];
  const ask = async (q) => (await history(q, { get: async () => null, rows, me: ME, kept: async () => edits })).lines.map((l) => l.slice(9));
  assert.deepEqual(await ask({ by: 'thing', id: MUG }), ['me undid: placed in "sea chest" (closed)', 'the creator placed in "sea chest" (closed)']);
  assert.deepEqual(await ask({ by: 'soul', id: ME }), ['undid: placed coffee mug in "sea chest" (closed)']);
});

test('history tells the creator of its edits in a closed container, of the thing, the container, its room and its own; anyone else has none to tell', async () => {
  const edits = [{ first: 9, at: DAY + 60e6, state: 'undone', turned: DAY + 120e6, by: ME, turned_by: ME, things: [mug] }, { first: 3, at: DAY + 30e6, state: 'made', by: ME, things: [bench] }];
  const ask = (q, kept = async () => edits) => history(q, { get: async () => null, rows, me: ME, kept });
  const said = async (q) => (await ask(q)).lines.map((l) => l.slice(9));
  assert.deepEqual(await said({ by: 'thing', id: MUG }), ['me undid: placed in "sea chest" (closed)', 'me placed in "sea chest" (closed)']);
  assert.deepEqual(await said({ by: 'thing', id: CHEST }), ['me undid: placed coffee mug (closed)', 'me placed coffee mug (closed)']);
  for (const q of [{ by: 'place', id: ROOM }, { by: 'soul', id: ME }]) {
    const own = q.by === 'soul' ? '' : 'me ';
    assert.deepEqual(await said(q), [`${own}undid: placed coffee mug in "sea chest" (closed)`, `${own}placed coffee mug in "sea chest" (closed)`], 'the open bench is the public history\'s to tell');
  }
  assert.deepEqual(await said({ by: 'thing', id: MUG, until: DAY + 90e6 }), ['me placed in "sea chest" (closed)']);
  const none = await ask({ by: 'thing', id: MUG }, async () => []);
  assert.deepEqual([none.lines, none.closed], [[], CLOSED_NOTE], 'a restart leaves none, and the answer says why');
  const other = await ask({ by: 'thing', id: MUG }, async () => null);
  assert.deepEqual([other.lines, 'closed' in other], [[], false], 'a Soul, or a world that cannot say');
});

test('soulsimulation/soulsimulation#8881: edits of one tick are told newest first by their number, and the newest are never the ones left out', async () => {
  const at = DAY + 60e6, thing = (kind) => ({ ...mug, kind: `eden:${kind}` });
  const ask = async (edits) => { const a = await history({ by: 'thing', id: CHEST }, { get: async () => null, rows, me: ME, kept: async () => edits }); return [a.found, a.lines.map((l) => l.slice(9))]; };
  const made = (first, kind) => ({ first, at, state: 'made', by: ME, things: [thing(kind)] });
  assert.deepEqual(await ask([made(12, 'bowl'), made(11, 'mug')]), [2, ['me placed bowl (closed)', 'me placed mug (closed)']]);
  const [found, lines] = await ask(['f', 'e', 'd', 'c', 'b', 'a'].map((k, n) => made(16 - n, k)));
  assert.deepEqual([found, lines[0]], [6, 'me placed f (closed)'], 'the newest of six');
  // both undone in one later tick, the bowl first: the world tells the mug first, the next to redo
  const undone = (first, kind) => ({ ...made(first, kind), state: 'undone', turned: at + 60e6, turned_by: ME });
  assert.deepEqual(await ask([undone(22, 'mug'), undone(21, 'bowl')]), [4, ['me undid: placed mug (closed)', 'me undid: placed bowl (closed)', 'me placed bowl (closed)', 'me placed mug (closed)']]);
});

test('an act kept with its thing is told by the thing\'s name, and with the thing asked about', () => {
  const act = (at, more) => ({ value: { type: 'outcome', at, phase: 'completed', summary: 'x', met: [], produced: [], ...more } });
  const kept = [act('2026-12-05T15:00:00.000Z', { act: 'eat_a_slice:cd-7', seen: { 'cd-7': 'cherry\npie' } }), act('2026-12-05T15:01:00.000Z', { act: 'clap' })];
  assert.deepEqual(memoryLines(kept, { by: 'thing', id: 'cd-7', me: 's_me' }), ['2026-12-05 15:00 "eat a slice (cherry pie)" completed']);
  assert.deepEqual(memoryLines(kept, { by: 'soul', id: 's_me', me: 's_me' }), ['2026-12-05 15:01 "clap" completed', '2026-12-05 15:00 "eat a slice (cherry pie)" completed']);
  const oven = { value: { type: 'outcome', at: '2026-12-05T15:02:00.000Z', phase: 'failed', act: 'open:o-2', seen: { 'o-2': 'oven (the "big" one)' }, met: [], produced: [] } };
  assert.deepEqual(memoryLines([oven], { by: 'thing', id: 'o-2', me: 's_me' }), ['2026-12-05 15:02 "open (oven (the \\"big\\" one))" failed']);
  // done to a Soul: the act has its body's id, the question its Soul's
  const wave = { value: { type: 'outcome', at: '2026-12-05T15:03:00.000Z', phase: 'completed', act: 'wave_at:b-2', seen: { 'b-2': 'Ada' }, met: [], produced: [] } };
  assert.deepEqual(memoryLines([wave], { by: 'soul', id: 's_ada', me: 's_me', bodies: ['b-2'] }), ['2026-12-05 15:03 "wave at (Ada)" completed']);
  assert.deepEqual(memoryLines([wave], { by: 'soul', id: 's_bo', me: 's_me', bodies: ['b-3'] }), []);
});
