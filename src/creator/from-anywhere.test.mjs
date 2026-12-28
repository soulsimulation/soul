import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { withoutNotes } from './define-place.mjs';
import { fromAnywhere, fromAnywhereNote } from './from-anywhere.mjs';
import { creatorPageText } from './souls-god.mjs';

const act = (more) => ({ who: 'anyone', starts: 'act', steps: [], needs: [], effects: [], ...more });

test('an act of anyone that asks for nothing near is named; one that walks there, needs reach, a hold or a link is not', () => {
  const forms = {
    ring: act({ needs: [{ need: 'state', field: 'ringing', is: false }] }), walks: act({ steps: [{ step: 'walk_to', point: 'front' }] }), reaches: act({ needs: [{ need: 'within_reach', point: 'front' }] }),
    held: act({ needs: [{ need: 'held_by_actor' }] }), sits: act({ needs: [{ need: 'linked', link: 'sitter', end: 'actor' }] }), linked: act({ needs: [{ need: 'linked', link: 'sitter' }] }),
    fade: act({ who: 'world', starts: 'timer' }), holder: act({ who: 'holder' }), swings: act({ steps: [{ step: 'move', move: 'swing' }] }),
    // the world does these at the thing alone: a cup taken, a latch pressed, a seat taken
    takes: act({ steps: [{ step: 'take' }], needs: [{ need: 'hand' }] }), presses: act({ steps: [{ step: 'move', move: 'press', at: 'latch' }] }), seat: act({ steps: [{ step: 'sit', slot: 'left' }] }),
  };
  assert.deepEqual(fromAnywhere({ forms }), ['ring', 'linked', 'swings']);
  assert.deepEqual([fromAnywhere(null), fromAnywhere({}), fromAnywhere({ forms: { broken: null } })], [[], [], []]);
});

test('no act of a cup, a gate or a chair of the library is said to be done from anywhere', () => {
  const kind = (f) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${f}.json`, import.meta.url)));
  assert.deepEqual(['kitchen/cup', 'containers/garden_gate', 'seating/chair', 'storage/book'].map((f) => fromAnywhere(kind(f))), [[], [], [], []]);
  assert.deepEqual(fromAnywhere(kind('celebration/toast')), ['join_proposer', 'join_guest'], 'and one that is, is');
});

test('the answer to a definition says so once for each kind, beside a warning it has already; nothing for any other edit', () => {
  const req = { op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify({ kind: 'garden:bell', forms: { ring: act() } }) }, { op: 'place', kind: 'garden:bell' }] };
  const a = fromAnywhereNote(req, { ok: true, warning: 'under the ground' });
  assert.deepEqual(a.from_anywhere, { 'garden:bell': ['ring'] });
  assert.match(a.warning, /^under the ground\. ring of garden:bell: done from anywhere, however far\. .*walk_to that point: help acts$/);
  assert.deepEqual([fromAnywhereNote({ op: 'edit', ops: [{ op: 'place' }] }), fromAnywhereNote({ op: 'describe' }), fromAnywhereNote({ op: 'edit', ops: [{ op: 'define', entry: '{' }] })], [{}, {}, {}]);
});

test('the record `help acts` gives to copy has the Soul come to it', () => {
  assert.deepEqual(fromAnywhere(JSON.parse(withoutNotes(/```json\n([\s\S]*?)```/.exec(creatorPageText('acts'))[1]))), []);
});
