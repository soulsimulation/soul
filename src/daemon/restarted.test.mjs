// soulsimulation#8470: what a world's restart did with this Soul's body, from the world's `souls:restarted` entries as
// the daemon gets them (fixtures, as worldd's restart writes them).
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { BOXED_NEXT, boxedFact, restartedOf, restartNote } from './restarted.mjs';
import { lineOf } from './stream-lines.mjs';

const fx = JSON.parse(readFileSync(join(import.meta.dirname, '../../test/fixtures/restarted-entries.json'), 'utf8'));
const body = fx.boxed_in.fields[1], thing = fx.boxed_in.fields[3], mine = ['soul-1', body];
const rows = new Map([[thing, { id: thing, name: 'Lectern', kind: 'eden:lectern' }]]);

test('soulsimulation#8470: held in a place it cannot rise from, the Soul is told the world\'s words and what the owner can do', () => {
  const r = restartedOf(fx.boxed_in, mine);
  assert.equal(r.how, 'resume-boxed-in');
  const n = restartNote(r, rows, 41);
  assert.deepEqual(n, { kind: 'restarted', what: 'boxed-in', place: thing, sequence: 41,
    note: `the world restarted with you held in Lectern (${thing}), which you cannot rise from: place-no-way-out: 3d:50: no rise, no climb out and no straight way out to its floor within 3000000 µm of 3d:1's place; held there`,
    next: BOXED_NEXT });
  assert.match(BOXED_NEXT, /wait/);
  assert.match(BOXED_NEXT, /`act rise`/);
  // `pending`'s and `next`'s line: its words and its one next step
  assert.deepEqual(lineOf(n), { kind: 'restarted', what: 'boxed-in', note: n.note, try: BOXED_NEXT });
  // The brief says it while the body is held there, and no longer once it is out.
  const fact = boxedFact(r, rows, { id: body, soul: 'soul-1', parent: thing });
  assert.equal(fact.next, BOXED_NEXT);
  assert.match(fact.note, /^you are held in Lectern .*place-no-way-out: /);
  assert.equal(boxedFact(r, rows, { id: body, soul: 'soul-1', parent: 'ground-1' }), null, 'out of it');
});

test('soulsimulation#8470: let out by a restart, the Soul is told once where it stands; the brief says nothing of it', () => {
  const r = restartedOf(fx.let_out, mine);
  assert.deepEqual(r, { how: 'resume-let-out', node: fx.let_out.fields[3], to: '-15.5,42.8' });
  const n = restartNote(r, rows, 42);
  assert.equal(n.what, 'let-out');
  assert.match(n.note, /let you out of a place you could not rise from: it took you along its way out to -15\.5,42\.8 on the ground/);
  assert.equal(lineOf(n).try, '`look`');
  assert.equal(boxedFact(r, rows, { id: body, parent: fx.let_out.fields[3] }), null, 'said once, as its note');
});

test('soulsimulation#8470: another restart name, or another body\'s entry, says nothing', () => {
  assert.equal(restartedOf(fx.placed, mine), null, 'resume-placed: as before');
  assert.equal(restartedOf(fx.boxed_in, ['soul-2', 'body-2']), null, 'another body');
  assert.equal(restartedOf({ name: 'souls:order-ended', fields: fx.boxed_in.fields }, mine), null);
});
