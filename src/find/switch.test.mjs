// A thing's switch (`on`, yes or no) shares its name with where a body sits (`on`, a row): the words of a state took the
// switch for a seat and dropped it, so `find --state on`, `resolve` and a wake on a lamp or a radio never saw it change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { find } from './find.mjs';
import { resolved } from './resolve.mjs';
import { stateDefsOf, stateOf, stateWordsOf, thingStateWords } from './state.mjs';
import { STATE_CHANGED, Wakes } from '../wake/wake.mjs';

const id = `${'a'.repeat(32)}-1`, everyone = { audience: { rule: 'everyone' } };
const kinds = {
  'my:radio': { state: { on: { n: 28, type: 'bool', default: false, ...everyone }, station: { n: 29, type: 'enum', default: 'quiet_piano', values: ['quiet_piano', 'spoken_word'], ...everyone } } },
  'my:chair': { slots: { seat: { admits: 'body', posture: 'sit' } } },
};
const radio = (on) => ({ id, name: 'radio', kind: 'my:radio', scale: 'thing', parent: null, path: [], fields: new Map(on === undefined ? [] : [[28, on]]) });

test('find by state and resolve say whether a thing is switched on, beside its other states', () => {
  for (const v of [undefined, 0, 1]) {
    const rows = new Map([[id, radio(v)]]), by = (state) => find(rows, 'radio', { kinds, state }).found.length;
    assert.deepEqual([by('on'), by('off'), by('quiet_piano')], v ? [1, 0, 1] : [0, 1, 1], `${v}`);
    assert.deepEqual(resolved(find(rows, 'radio', { kinds }), { rows, kinds }).found[0].state, [v ? 'on' : 'off (on: no)', 'quiet_piano (station)']);
  }
  const theirs = { state: { on: { n: 28, type: 'bool', audience: { rule: 'linked' } } } };
  assert.deepEqual(stateWordsOf(stateOf(radio(1), stateDefsOf(theirs))), [], 'one not everybody may know stays unsaid');
});

test('a body that sits is sitting, never switched on; one that stands is neither on nor off', () => {
  const body = (name, parent) => [name, { id: name, kind: 'souls:body', scale: 'soul', name, soul: `s-${name}`, parent, path: [] }];
  const rows = new Map([['chair', { id: 'chair', kind: 'my:chair', scale: 'thing', name: 'chair', path: [] }], body('Ada', 'chair'), body('Bo', null)]);
  const by = (state) => find(rows, '', { kinds, state }).found.map((r) => r.id);
  assert.deepEqual([by('sitting'), by('on'), by('off')], [['Ada'], [], []]);
});

test('a wake on a switch comes once for each change, and not for one of its own', () => {
  const w = new Wakes('me'), now = 1_000_000, watch = (state) => w.add({ when: { thing: id, state }, every: '0s' }, now).id, on = watch('on'), off = watch('off');
  const words = (v) => thingStateWords(radio(v), kinds);
  const change = (before, after, sequence, actor = null) => {
    if (words(before) !== words(after)) w.onEvent({ name: STATE_CHANGED, fields: { 1: id, 2: words(after), 3: words(before), 4: 'radio' }, actor, sequence }, now);
    const told = w.deliver(now).map((t) => t.rule);
    w.confirm();
    return told;
  };
  assert.deepEqual([change(0, 1, 1), change(1, 1, 2), change(1, 0, 3), change(0, 1, 4, 'me')], [[on], [], [off], []]);
});
