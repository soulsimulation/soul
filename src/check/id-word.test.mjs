// An id in brackets that came as a word of its own belongs to the name before it (soulsimulation/soulsimulation#11707): read alone, the
// name took another thing that bears it now, and the id went to the world as a verb.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actOnId, idsJoined } from './id-word.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { actsOf, bind } from '../daemon/intents.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { find, verbsOf } from '../find/find.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, X = `(${id(70)})`, T = `(${id(37)})`;
const isAct = (w) => ['take', 'grab', 'rise', 'pick'].includes(w), joined = (...w) => idsJoined(w, isAct);

test('the id goes with the act and the name it was said with, and with the place after it', () => {
  assert.deepEqual(joined('grab', 'prep-spoon', X), [`grab prep-spoon ${X}`]);
  assert.deepEqual(joined('grab:prep-spoon', X), [`grab:prep-spoon ${X}`]);
  assert.deepEqual(joined('rise', 'take:prep-spoon', X), ['rise', `take:prep-spoon ${X}`]);
  assert.deepEqual(joined('take:prep-spoon', X, 'on', 'prep-table', T, 'rise'), [`take:prep-spoon ${X} on prep-table ${T}`, 'rise']);
  assert.deepEqual(joined('take:prep-spoon', `(${id(70)},`, '2.3', 'm', 'NE)', 'grab:bowl', T), [`take:prep-spoon (${id(70)}, 2.3 m NE)`, `grab:bowl ${T}`]);
  assert.deepEqual(joined('prep-spoon', X), [`prep-spoon ${X}`]);
});

test('nothing else is joined: an id without brackets, an argument, an id that stands first, words without one', () => {
  for (const w of [['give', id(70)], ['put_on', `thing=${id(70)}`, T], [X, 'grab'], ['take:prep-spoon', 'on', 'prep-table'], ['take', `(${id(70)},`, 'a', 'b', 'c', 'd', 'e)']]) assert.deepEqual(joined(...w), w);
  assert.equal(actOnId(`take prep-spoon ${X} on prep-table ${T}`, isAct), `take:prep-spoon ${X} on prep-table ${T}`);
  for (const w of [`library ${X}`, 'take prep-spoon', `take:prep-spoon ${X}`]) assert.equal(actOnId(w, isAct), null, w);
});

const kinds = {
  'my:body': { forms: { pick_up: { takes: { thing: { type: 'thing' } }, needs: [{ need: 'moves', by: 'carry' }] } } },
  'my:spoon': { motion: { how: 'one_hand' } }, 'my:table': { motion: { how: 'fixed' } }, 'my:bowl': { motion: { how: 'one_hand' }, forms: { take: {} }, card: { text: 'card' }, text: { card: 'A bowl, four spoonfuls.' } },
};
/** What the client would send for `words` in a kitchen where spoon 70 is called `name`, beside a bowl and `more`; null when nothing. */
function sent(words, name, more = []) {
  const thing = (n, called, kind, parent) => ({ id: id(n), name: called, kind: `my:${kind}`, scale: 'thing', parent: id(parent), path: [] });
  const me = { id: id(1), soul: id(2), scale: 'soul', kind: 'my:body', name: 'Ada', parent: id(3), path: [] };
  const copy = { roots: () => '{}' }, rows = rowsOf(copy);
  for (const r of [me, thing(37, 'prep-table', 'table', 3), thing(69, 'greens-bowl', 'bowl', 37), thing(70, name, 'spoon', 37), ...more.map((m) => thing(...m))]) rows.set(r.id, r);
  const findOne = (w, verb) => ({ ...find(rows, w, { verb, kinds, self: me.soul }), exact: exactlyNamed(rows, w, { self: me.soul, can: (r) => !verb || verbsOf(kinds[r.kind]).includes(verb) }) });
  bind({ copy, NS: 'my', ME: me.soul, heldKinds: () => kinds, unreachedNow: () => new Map(), readyChoices: () => [], slidesNow: () => null, findRows: (w, v) => findOne(w, v).found ?? [], findOne });
  try { return actsOf(words, { resolve: true }).map((c) => [c.form ?? c.verb, c.args?.thing ?? c.this]); } catch (e) { assert.ok(e.code, e.stack); return null; }
}

const WAYS = [['grab', 'prep-spoon', X], ['grab:prep-spoon', X], [`grab prep-spoon ${X}`], [`grab:prep-spoon ${X}`], ['pick', 'up', 'prep-spoon', X],
  ['take:prep-spoon', X, 'on', 'prep-table', T], [`take prep-spoon ${X} on prep-table ${T}`], [`take:prep-spoon ${X} on prep-table`]];

test('a name with its id takes that very thing, in one word or in several', () => {
  for (const w of WAYS) assert.deepEqual(sent(w, 'prep-spoon'), [['pick_up', id(70)]], w.join(' | '));
});

test('one renamed since, with another under its old name: nothing is sent, and no second verb', () => {
  for (const w of WAYS) assert.equal(sent(w, 'soup ladle', [[171, 'prep-spoon', 'spoon', 37]]), null, w.join(' | '));
  assert.deepEqual(sent(['take:prep-spoon', 'on', 'prep-table', T], 'soup ladle', [[171, 'prep-spoon', 'spoon', 37]]), [['pick_up', id(171)]], 'said with the table\'s id: the one so named there');
});

test('two acts in one command, the second with its id apart: both are sent, whatever the first is', () => {
  const bowl = ['pick_up', id(69)], spoon = ['pick_up', id(70)];
  for (const first of [[`grab:${id(69)}`], ['grab:greens-bowl'], ['grab', 'greens-bowl'], [`grab:greens-bowl`, `(${id(69)})`]]) for (const then of [['grab', 'prep-spoon', X], ['pick', 'up', 'prep-spoon', X], ['grab:prep-spoon', X]]) {
    const said = [...first, ...then];
    assert.deepEqual(sent(said, 'prep-spoon'), [bowl, spoon], said.join(' | '));
    assert.equal(sent(said, 'soup ladle', [[171, 'prep-spoon', 'spoon', 37]]), null, `renamed since: ${said.join(' | ')}`);
  }
  assert.deepEqual(joined(`walk:${id(37)}`, 'grab', 'prep-spoon', X), [`walk:${id(37)}`, `grab prep-spoon ${X}`]);
  assert.deepEqual(joined('say:hello there', 'grab', 'prep-spoon', X), ['say:hello there', `grab prep-spoon ${X}`]);
});

test('a name that holds an act\'s word, not quoted, stays one name while the thing is called so; since renamed, nothing is taken', () => {
  const said = ['grab:light', 'take', 'box', `(${id(80)})`], more = (name) => [[80, name, 'spoon', 37], [81, 'light', 'spoon', 37], [82, 'box', 'spoon', 37]];
  assert.deepEqual(sent(said, 'prep-spoon', more('light take box')), [['pick_up', id(80)]]);
  assert.equal(sent(said, 'prep-spoon', more('lamp')), null);
});
