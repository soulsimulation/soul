// C14 (#3442): `can` on a move answers from replica's `move_check` in the WASM build (v2/target/wasm-load/pkg), the
// function the world runs; the world's side of the same verdicts is `worldd/tests/moves.rs`
// (`c14_a_walk_to_a_place_ranked_fallbacks_and_the_local_check`).

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { moveForm, onGround, moveVerdict, seatedAfter, waitsForRise } from './moves.mjs';

const pkg = process.env.SOULS_REPLICA_PKG ?? join(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), 'kit/lib');
const wire = await import(pathToFileURL(join(pkg, 'replica.js')).href);
wire.initSync({ module: readFileSync(join(pkg, 'replica_bg.wasm')) });

test('C14 A3: can on a walk, sit, lie or rise answers from the move check, not unknown', () => {
  const square = '07070707070707070707070707070707-12', chair = '07070707070707070707070707070707-9002';
  const nodes = { [square]: { kind: 'eden:area' } };
  const can = (intent, seated) => moveVerdict(wire.move_check, intent, { nodes, seated });
  assert.deepEqual(can({ verb: 'eden:walk', this: square }, false), { verdict: 'yes' });
  assert.deepEqual(can({ verb: 'eden:walk' }, false), { verdict: 'no', reason: 'move.no-target' });
  assert.deepEqual(can({ verb: 'eden:walk', this: square, point: [1, 2] }, false), { verdict: 'no', reason: 'move.bad-point' });
  assert.deepEqual(can({ verb: 'eden:walk', this: square }, true), { verdict: 'no', reason: 'resource-held' });
  // 0.135 G1: a walk's gait, as `act`'s `gait=` argument.
  assert.deepEqual(can({ verb: 'eden:walk', this: square, args: { gait: 'run' } }, false), { verdict: 'yes' });
  assert.deepEqual(can({ verb: 'eden:walk', this: square, args: { gait: 'sprint' } }, false), { verdict: 'no', reason: 'move.unknown-gait' });
  assert.deepEqual(can({ verb: 'eden:sit', this: chair }, true), { verdict: 'no', reason: 'place-already-held' });
  assert.deepEqual(can({ verb: 'eden:lie', this: chair }, false), { verdict: 'unknown', why: 'not-in-copy' });
  assert.deepEqual(can({ verb: 'eden:rise' }, false), { verdict: 'no', reason: 'not-seated' });
  assert.deepEqual(can({ verb: 'eden:rise' }, true), { verdict: 'yes' });
  assert.deepEqual(can({ verb: 'eden:rise' }, null), { verdict: 'unknown', why: 'posture-not-known' });
  assert.equal(moveForm('souls:walk'), null, 'the engine\'s own verbs are not moves');
  assert.equal(moveForm('eden:toggle'), null);
  // The posture follows the body's own receipts: a sit's makes it seated, a rise's or a walk's standing.
  assert.equal(seatedAfter('sit', 1, null), true);
  assert.equal(seatedAfter('rise', 1, true), false);
  assert.equal(seatedAfter('walk', 2, true), true, 'a refusal leaves it as it was');
});

test('soul#196: what waits for a rise: on the local check, a move elsewhere it refuses as held; on the world\'s refusal, any act but a rise or one on the seat itself', () => {
  const held = () => ({ reason: 'resource-held' }), free = () => ({ verdict: 'yes' });
  const walk = { verb: 'eden:walk', this: 'w1' }, jump = { verb: 'eden:jump' }, onSeat = { verb: 'eden:sit', this: 's1' }, rise = { verb: 'eden:rise' };
  assert.equal(waitsForRise([walk], { onId: 's1', verdict: held }), true);
  assert.equal(waitsForRise([walk], { onId: 's1', verdict: free }), false, 'the local check says it goes');
  assert.equal(waitsForRise([jump], { onId: 's1', verdict: held }), false, 'not a move: the local check does not judge it');
  assert.equal(waitsForRise([walk], { onId: 's1', refused: true, verdict: free }), true, 'the world\'s refusal stands for the check');
  assert.equal(waitsForRise([jump], { onId: null, refused: true, verdict: free }), true, 'no seat in the copy and no target: still rises');
  assert.equal(waitsForRise([onSeat], { onId: 's1', refused: true, verdict: free }), false, 'an act on the seat itself');
  assert.equal(waitsForRise([rise], { onId: null, refused: true, verdict: free }), false);
  assert.equal(waitsForRise([], { refused: true, verdict: free }), false);
});

test('a sit or a lie that names its place, waited for alone, is asked of the world before this Soul gets up', () => {
  const held = () => ({ verdict: 'no', reason: 'place-already-held' }), of = { onId: 's1', verdict: held, alone: true };
  const left = { verb: 'eden:sit', this: 't1', args: { seat: { node: 't1', slot: 'left' } } }, bare = { verb: 'eden:sit', this: 't1' };
  assert.equal(waitsForRise([left], of), false);
  assert.equal(waitsForRise([{ ...left, verb: 'eden:lie' }], of), false);
  assert.equal(waitsForRise([bare], of), true, 'no place named: any free one, so it rises first as before');
  assert.equal(waitsForRise([{ verb: 'eden:walk', this: 't1', args: { gait: 'run' } }], of), true);
  assert.equal(waitsForRise([left, bare], of), true, 'a ranked list');
  assert.equal(waitsForRise([left], { ...of, alone: false }), true, 'a plan\'s and a rule\'s steps rise first as before');
  assert.equal(waitsForRise([left], { ...of, refused: true }), true, 'the world itself says it is held by its seat: it rises');
});

test('soulsimulation#11396: a walk to a point as an act\'s words give it is asked about as it is sent', () => {
  assert.deepEqual(onGround({ verb: 'eden:walk', point: [3e6, -4e6] }).point, [3e6, 0, -4e6]);
  const whole = { verb: 'eden:walk', point: [1, 2, 3] }, thing = { verb: 'eden:walk', this: 'x' };
  assert.deepEqual([onGround(whole), onGround(thing), onGround(undefined)], [whole, thing, undefined]);
});
