// soulsimulation/soulsimulation#10277: a thing that takes no more is told to each whose act that shuts, from the entry alone.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { NextQueue } from '../daemon/next-queue.mjs';
import { lineOf } from '../daemon/stream-lines.mjs';
import { topNotes, topOver, topsHeld } from './tops.mjs';

const id = (n) => `${'cd'.repeat(16)}-${n}`;
const [me, meBody, bo, boBody, thing] = [1, 2, 3, 4, 5].map(id);
const KIT = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/together/harvest_together.json', import.meta.url), 'utf8'));
// the harvest as the world serves it now: the first of the two empties the basket. The kit's copy may be older, with no such act.
const FREE = { need: 'hand', free: true }, empty = { who: { link: 'one' }, starts: 'act', needs: [{ need: 'state', field: 'picked', at_least: 1 }, FREE], effects: [{ change: 'set', field: 'picked', to: 0 }] };
const HARVEST = { ...KIT, forms: { ...KIT.forms, empty_basket: empty } };
const { empty_basket: _none, ...picks } = KIT.forms, NO_ROOM = { ...KIT, forms: picks };
/** Two at a thing of kind `entry`, `me` by the link `mine`, the other by `theirs`, its count as `fields` has it. */
const rowsAt = (entry, fields, { one = 'one', other = 'other' } = {}) => new Map([
  [meBody, { id: meBody, name: 'Mira', kind: 'souls:body', soul: me }], [boBody, { id: boBody, name: 'Bo', kind: 'souls:body', soul: bo }],
  [thing, { id: thing, name: 'harvest basket', kind: entry.kind, linked: { [`eden:${one}`]: [meBody], [`eden:${other}`]: [boBody] }, fields: new Map(fields) }],
]);
/** What the holder of `mine` is told as the count goes through `counts`: the notes of each step. */
function told(entry, mine, counts, links) {
  let before = new Map();
  return counts.map((v) => {
    const rows = rowsAt(entry, v === null ? [] : [[Object.values(entry.state)[0].n, v]], links), of = (r) => (r?.id === thing ? entry : null);
    const now = topsHeld(rows, { mine, entryOf: of }), notes = topNotes(rows, before, now, of);
    before = now;
    return notes;
  });
}

test('a basket of twelve: full, each picker is told once, the one who can empty it with that act, the other when there is room again', () => {
  const counts = [null, 1, 11, 12, 12, 0, 5];
  const mira = told(HARVEST, [me, meBody], counts), others = told(HARVEST, [bo, boBody], counts);
  assert.deepEqual(mira.map((n) => n.map((x) => x.what)), [[], [], [], ['takes-no-more'], [], [], []], 'her own emptying is no news to her');
  assert.deepEqual(others.map((n) => n.map((x) => x.what)), [[], [], [], ['takes-no-more'], [], ['takes-again'], []]);
  const [full] = mira[3], [shut] = others[3], [again] = others[5];
  assert.equal(full.command, `act empty_basket:${thing}`);
  assert.equal(full.note, HARVEST.text.basket_full, 'in the kind\'s own words');
  assert.equal(shut.command, undefined);
  assert.equal(again.command, `act pick_too:${thing}`);
  for (const n of [full, shut, again]) {
    const line = lineOf(n);
    assert.deepEqual([line.kind, line.activity, line.name, typeof line.try], ['member', thing, 'harvest basket', 'string']);
    assert.equal(new NextQueue().add(line, 0), true, 'it wakes a listener');
  }
  assert.match(lineOf(full).try, /empty_basket/);
});

test('where no act makes room each is told so once, and is not told to wait for one; an act for anyone makes room for each', () => {
  for (const mine of [[me, meBody], [bo, boBody]]) {
    const [full, ...more] = told(NO_ROOM, mine, [11, 12, 12]).flat();
    assert.deepEqual([full.what, full.stays, full.command, more], ['takes-no-more', true, undefined, []]);
    assert.match(lineOf(full).try, new RegExp(`leave ${thing}`));
  }
  const anyone = { ...KIT, forms: { ...picks, empty_basket: { ...empty, who: 'anyone' } } };
  assert.equal(told(anyone, [bo, boBody], [11, 12]).flat()[0].command, `act empty_basket:${thing}`);
});

test('joined when it is full already, or holding no link there: nothing is told', () => {
  assert.deepEqual(told(HARVEST, [me, meBody], [12, 12]).flat(), []);
  assert.deepEqual(told(HARVEST, [id(9)], [11, 12, 0]).flat(), []);
});

test('by the rule, not the kind: a top an act does not raise, a role with a turn and an act for anyone say nothing; a kind with no words is told plainly', () => {
  const kind = (over) => ({ kind: 'w:jar', state: { sweets: { n: 40, type: 'int', default: 0 } }, links: {}, roles: {},
    forms: { put_in: { who: { link: 'one' }, needs: [{ need: 'state', field: 'sweets', at_most: 2 }], effects: [{ change: 'set', field: 'sweets', by: 1 }], ...over } } });
  const what = (entry) => told(entry, [me, meBody], [2, 3]).flat().map((n) => [n.what, n.note]);
  assert.deepEqual(what(kind({})), [['takes-no-more', 'it takes no more']]);
  assert.deepEqual(what(kind({ effects: [] })), []);
  assert.deepEqual(what(kind({ who: 'anyone' })), []);
  assert.deepEqual(what({ ...kind({}), roles: { one: { turn: { field: 'sweets', is: 1 } } } }), []);
});

test('a line not read yet goes when it is so no more', () => {
  const at = (n) => topsHeld(rowsAt(HARVEST, [[HARVEST.state.picked.n, n]]), { mine: [bo, boBody], entryOf: (r) => (r.id === thing ? HARVEST : null) });
  const q = new NextQueue(), [full] = topNotes(rowsAt(HARVEST, []), at(11), at(12), () => HARVEST);
  q.add(lineOf(full), 0);
  assert.equal(q.drop(topOver(at(12))), 0);
  assert.equal(q.drop(topOver(at(0))), 1);
});
