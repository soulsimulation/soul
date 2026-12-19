// The creator's own edits the world keeps for undo, named and put into `history` (soulsimulation/soulsimulation#8862).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DAY, history } from './history.mjs';
import { CLOSED_NOTE, keptWords, turnedBy } from './kept.mjs';

const S = '1a'.repeat(16), ME = `${'c0'.repeat(16)}-3`, MUG = `${S}-7`, CHEST = `${S}-4`, ROOM = `${S}-2`;
const mug = { did: 'placed', id: MUG, kind: 'eden:coffee_mug', in: CHEST, in_kind: 'eden:chest', closed: true };
const bench = { did: 'moved', id: `${S}-9`, kind: 'eden:park_bench', in: ROOM, in_kind: 'souls:room' };
const rows = new Map([[ROOM, { id: ROOM, name: 'hall', parent: null }], [CHEST, { id: CHEST, name: 'sea chest', parent: ROOM }]]);

test('an edit is said by its things\' names, one that is gone by its kind', () => {
  assert.equal(keptWords({ things: [mug, bench] }, rows), 'placed coffee mug in sea chest; moved park bench to hall');
  assert.equal(keptWords({ things: [mug, mug, mug, mug], more: 2 }), 'placed coffee mug in chest; placed coffee mug in chest; placed coffee mug in chest and 3 more');
});

test('an undo is the newest undone before its receipt, never one undone after it', () => {
  const edits = [{ first: 9, state: 'undone' }, { first: 7, state: 'undone' }, { first: 5, state: 'redone' }];
  assert.deepEqual([turnedBy(edits, 'undo', 8)?.first, turnedBy(edits, 'undo', 12)?.first, turnedBy(edits, 'redo', 12)?.first, turnedBy(edits, 'undo', 7)], [7, 9, 5, null]);
});

test('history tells the creator of its edits in a closed container, of the thing, the container, its room and its own; anyone else has none to tell', async () => {
  const edits = [{ first: 9, at: DAY + 60e6, state: 'undone', turned: DAY + 120e6, things: [mug] }, { first: 3, at: DAY + 30e6, state: 'made', things: [bench] }];
  const ask = (q, kept = async () => edits) => history(q, { get: async () => null, rows, me: ME, kept });
  const said = async (q) => (await ask(q)).lines.map((l) => l.slice(9));
  assert.deepEqual(await said({ by: 'thing', id: MUG }), ['me undid: placed in sea chest (closed)', 'me placed in sea chest (closed)']);
  assert.deepEqual(await said({ by: 'thing', id: CHEST }), ['me undid: placed coffee mug (closed)', 'me placed coffee mug (closed)']);
  for (const q of [{ by: 'place', id: ROOM }, { by: 'soul', id: ME }]) {
    const own = q.by === 'soul' ? '' : 'me ';
    assert.deepEqual(await said(q), [`${own}undid: placed coffee mug in sea chest (closed)`, `${own}placed coffee mug in sea chest (closed)`], 'the open bench is the public history\'s to tell');
  }
  assert.deepEqual(await said({ by: 'thing', id: MUG, until: DAY + 90e6 }), ['me placed in sea chest (closed)']);
  const none = await ask({ by: 'thing', id: MUG }, async () => []);
  assert.deepEqual([none.lines, none.closed], [[], CLOSED_NOTE], 'a restart leaves none, and the answer says why');
  const other = await ask({ by: 'thing', id: MUG }, async () => null);
  assert.deepEqual([other.lines, 'closed' in other], [[], false], 'a Soul, or a world that cannot say');
});
