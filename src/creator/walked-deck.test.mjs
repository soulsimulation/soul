import test from 'node:test';
import assert from 'node:assert/strict';
import { SAID_MOST, deckWalked, walkedIn } from './walked-deck.mjs';

/** Planks a metre long and 2 m wide, one after another along x, at `ys` mm. */
const planks = (ys) => ys.map((y, i) => [BigInt(y), [[i * 1000, 0], [i * 1000, 2000], [(i + 1) * 1000, 2000], [(i + 1) * 1000, 0]]]);
const laid = (parent, ys, key = Number) => ({ parent, kind: 'eden:floor@1', fields: new Map([[key(14), planks(ys)], [key(173), 1]]) });

test('soulsimulation/soulsimulation#11070: how a bridge, a pier and a level path are walked', () => {
  const say = (ys) => deckWalked(planks(ys));
  assert.deepEqual(say([120, 270, 382, 458, 495, 495, 458, 383, 270, 120]), { rises_m: 0.375, long_m: 10, step_m: 0.15, words: 'rises 0.38 m in the middle' });
  assert.equal(say([120, 270, 400, 400, 400]).words, 'rises 0.28 m from one end to the other');
  assert.equal(say([400, 540, 540, 400, 260, 120]).words, 'rises 0.42 m from its lower end');
  assert.deepEqual(say([120, 120, 121]), { rises_m: 0.001, long_m: 3, step_m: 0.001, words: 'is level' });
});

test('soulsimulation/soulsimulation#11070: an edit says it of the things it lays or changes, and of no other', () => {
  const rows = new Map([
    ['b1', { kind: 'eden:bridge@12', entry: 'eden:bridge', parent: 'g' }], ['f1', laid('b1', [120, 270, 420, 270, 120])],
    ['b2', { kind: 'way:rope_walk@12', parent: 'g' }], ['f2', laid('b2', [120, 120], BigInt)],
    ['hut', { kind: 'eden:hut@1', parent: 'g' }], ['f3', { parent: 'hut', fields: new Map([[14, planks([0])]]) }],
  ]);
  assert.deepEqual(walkedIn(rows, ['b1', 'hut']), { walked: [{ id: 'b1', rises_m: 0.3, long_m: 5, step_m: 0.15, say: 'this bridge rises 0.30 m in the middle, counted from its end planks, which may lie up to 20 cm over the ground themselves, and a Soul walks its 5 m with no step on it higher than 15 cm' }] });
  assert.equal(walkedIn(rows, ['b2']).walked[0].say, 'this rope walk is level, and a Soul walks its 2 m');
  assert.deepEqual([walkedIn(rows, ['hut']), walkedIn(rows, []), walkedIn(rows, ['gone'])], [{}, {}, {}]);
  // its ends may lie up to 20 cm over the ground: only the steps on it are spoken of
  assert.deepEqual([deckWalked(planks([170, 300, 430])).step_m, deckWalked(planks([180, 180])).step_m], [0.13, 0]);
  // a marked floor of another form, brought by a file: passed over, never an error for an edit that stands
  const odd = new Map([['t', { kind: 'way:odd', parent: 'g' }], ['f', { parent: 't', fields: new Map([[14, [[120, [[0, 0], [1, 0], [0, 1]]], [130]]], [173, 1]]) }]]);
  assert.deepEqual(walkedIn(odd, ['t']), {});
  const many = new Map(Array.from({ length: SAID_MOST + 3 }, (_, i) => [[`t${i}`, { kind: 'eden:pier', parent: 'g' }], [`f${i}`, laid(`t${i}`, [120, 120])]]).flat());
  const all = walkedIn(many, [...many.keys()]);
  assert.deepEqual([all.walked.length, all.walked_more], [SAID_MOST, 3]);
});
