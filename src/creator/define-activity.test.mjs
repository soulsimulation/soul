// souls#7307: `define-activity` writes a short activity file out as its record, with the writer carried from
// soulsimulation/soulsimulation (tools/entry/activity.mjs), and sends it as one define; a file the writer refuses is refused by
// path, and nothing is sent.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { opsOf } from './souls-god.mjs';

const TOAST = {
  format: 'souls-activity/1',
  kind: 'eden:raise_a_toast',
  card: 'A toast for two to three Souls.',
  category: 'celebration',
  synonyms: ['toast'],
  geometry: { bounds_mm: [3000, 100, 3000] },
  roles: {
    proposer: { need: 'required', most: 1, places: { in: 'here', within_mm: 3000, slots: { head: { at_mm: [0, 0, -1200], yaw_mdeg: 270000 } } }, move: 'raise_glass', on_beat: true },
    guest: { need: 'required', most: 2, places: { in: 'here', within_mm: 3000, slots: { g1: { at_mm: [1039, 0, 600], yaw_mdeg: 150000 }, g2: { at_mm: [-1039, 0, 600], yaw_mdeg: 30000 } } }, move: 'raise_glass', on_beat: true },
  },
};
/** A role with a place on the thing gets the writer's join and leave forms. */
const BENCH = {
  format: 'souls-activity/1',
  kind: 'eden:story_bench',
  card: 'One tells a story at the bench; one listens.',
  category: 'talk',
  synonyms: ['story'],
  geometry: { bounds_mm: [2000, 900, 2000] },
  roles: {
    teller: { need: 'required', most: 1, places: { in: 'this', slots: { at_the_front: { at_mm: [0, 0, -800] } } } },
    listener: { need: 'optional', most: 1, places: { in: 'this', slots: { at_the_side: { at_mm: [800, 0, 0] } } } },
  },
};

const withFile = (name, body, fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'define-activity-'));
  try {
    const f = join(dir, name);
    writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    return fn(f);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test('a short file is one define of its record, in the namespace given, with its roles and the short file it is from', () => {
  const [op] = withFile('raise_a_toast.json', TOAST, (f) => opsOf('define-activity', [f, '--ns', 'party']));
  assert.equal(op.op, 'define');
  const record = JSON.parse(op.entry);
  assert.equal(record.format, 'souls-entry/1');
  assert.equal(record.kind, 'party:raise_a_toast');
  assert.equal(record.from, 'content/activities/raise_a_toast.json');
  assert.deepEqual(Object.keys(record.roles), ['proposer', 'guest']);
  assert.deepEqual(record.links.guest, { n: 2, from: 'body', most: 2, audience: { rule: 'everyone' } });
  assert.deepEqual(Object.keys(record.slots), ['head', 'g1', 'g2']);
});

test('a role with its own place on the thing gets its join and leave forms', () => {
  const [op] = withFile('story bench.json', BENCH, (f) => opsOf('define-activity', [f, '--ns', 'yard']));
  const record = JSON.parse(op.entry);
  assert.equal(record.kind, 'yard:story_bench');
  assert.equal(record.from, undefined, 'a file name that is not a short file\'s is not named');
  assert.deepEqual(Object.keys(record.forms), ['join_teller', 'leave_teller', 'join_listener', 'leave_listener']);
  assert.deepEqual(record.forms.join_listener.effects[0], { change: 'link', link: 'listener', from: 'actor', event: 'joined_as_listener' });
});

test('what the writer refuses is refused by path as activity.invalid, and nothing is sent', () => {
  const refused = (body) => withFile('x.json', body, (f) => {
    try { opsOf('define-activity', [f]); } catch (e) { return e; }
    assert.fail('refused');
  });
  const unknown = refused({ ...TOAST, colour: 'red' });
  assert.equal(unknown.code, 'activity.invalid');
  assert.match(unknown.message, /colour: unknown key/);
  assert.equal(refused({ ...TOAST, format: 'souls-entry/1' }).code, 'activity.invalid');
  assert.equal(refused('{"format": "souls-activity/1", "kind": "a:b", "geometry": {"bounds_mm": [1.5, 1, 1]}}').code, 'activity.invalid');
  assert.match(withFile('x.json', TOAST, (f) => { try { opsOf('define-activity', []); } catch (e) { return e.message; } }), /define-activity <activity.json>/);
});
