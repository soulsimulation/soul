// What one command sent as several edits is one to undo (soulsimulation/soulsimulation#12198).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { noteOfSet, SETS_MOST, setOf, turnedSaid, withSet } from './as-one.mjs';
import { runNamed } from './named.mjs';

const e = (at, id, more = {}) => ({ first: at * 10, at, things: [{ id }], state: 'made', ...more });

test('a set is known by when its edits were made and what they made, not by their numbers, which an undo changes', () => {
  const sets = withSet([], [e(3, 'c'), e(2, 'b'), e(1, 'a')], 'the import of 3 things');
  assert.equal(setOf(sets, { ...e(2, 'b'), first: 999, state: 'undone' }).what, 'the import of 3 things');
  assert.equal(setOf(sets, e(2, 'z')), null);
  assert.equal(setOf(sets, undefined), null);
  assert.equal(setOf(undefined, e(1, 'a')), null);
  // one kept by a client from before: the bare list
  assert.deepEqual(setOf([['1 a', '2 b']], e(2, 'b')), { edits: ['1 a', '2 b'] });
});

test('an import that stopped and went on is one set, and two commands in one build of the creator\'s are two', () => {
  const b = { build: 'import-x1' }, first = withSet([], [e(2, 'b', b), e(1, 'a', b)], 'the import of 2 things');
  const both = withSet(first, [e(4, 'd', b), e(3, 'c', b), e(2, 'b', b), e(1, 'a', b)], 'the import of 4 things');
  assert.deepEqual(both.map((s) => [s.name, s.edits.length, s.what]), [['import-x1', 4, 'the import of 4 things']]);
  const hut = { build: 'hut', step: 'walls' }, two = withSet(withSet([], [e(2, 'b', hut), e(1, 'a', hut)]), [e(4, 'd', hut), e(3, 'c', hut)]);
  assert.equal(two.length, 2); assert.notEqual(two[0].name, two[1].name);
  let many = []; for (let k = 0; k < SETS_MOST + 5; k++) many = withSet(many, [e(k * 2 + 1, 'y'), e(k * 2, 'x')]);
  assert.equal(many.length, SETS_MOST);
});

test('the answer says what went, and that not all of it did', () => {
  const [s] = withSet([], [e(2, 'b'), e(1, 'a')], 'the import of 2 things');
  assert.equal(turnedSaid('undo', s, 2), 'Taken back: the import of 2 things, 2 edits as one.');
  assert.equal(turnedSaid('redo', s, 2), 'Brought back: the import of 2 things, 2 edits as one.');
  assert.equal(noteOfSet("nothing is taken back; what has no undo stays (1): the floor a:1's shape; the rest is taken back; what has no undo stays (1): b"), "what has no undo stays (1): the floor a:1's shape; what has no undo stays (1): b");
  assert.equal(noteOfSet('the rest is as it was'), 'the rest is as it was');
  assert.equal(turnedSaid('undo', { ...s, edits: ['1 a', '2 b', '3 c'] }, 2), 'Taken back: what stood of the import of 2 things, 2 edits as one.');
});

test('a batch file sent as several edits asks for them to be one to undo; one edit, a dry run and a client from before do not', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'as-one-')), file = join(dir, 'batch.json'), ids = Array.from({ length: 300 }, (_, k) => `ab-${k + 2}`);
  const world = { nodes: [{ id: 'ab-1', kind: 'souls:place@x', links: [], fields: {} }, ...ids.map((id) => ({ id, kind: 'eden:lamp@x', parent: 'ab-1', links: [], fields: {}, pose: { at: [0, 0, 0], orientation: [2 ** 30, 0, 0, 0], support: { which: 1, node: 'ab-1' } } }))] };
  const run = async (n, dry, last = { ok: true }) => {
    writeFileSync(file, JSON.stringify({ schema: 'souls-named-batch/1', ops: ids.slice(0, n).map((id) => ({ op: 'about', id, title: `lamp ${id}` })) }));
    const asked = []; let k = 0;
    const said = await runNamed({ file, dry }, async (r) => { asked.push(r); if (r.op === 'export') { writeFileSync(r.file, JSON.stringify(world)); return { ok: true }; } if (r.op === 'as-one') return last; return { ok: true, sequence: ++k }; }, () => {});
    return { said, one: asked.filter((r) => r.op === 'as-one') };
  };
  try {
    const a = await run(300, false);
    assert.deepEqual([a.said.counts, a.said.edits, a.said.undo, a.one], [{ applied: 300 }, 2, 'undo', [{ op: 'as-one', sequences: [1, 2], what: "the batch file's 300 changes" }]]);
    assert.deepEqual((await run(3, false)).one, []);
    assert.deepEqual((await run(300, true)).one, []);
    const old = await run(300, false, { ok: false, code: 'unknown-op' });
    assert.deepEqual([old.said.ok, old.said.undo], [true, undefined]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
