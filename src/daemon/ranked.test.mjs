// #5919: a ranked list's own arguments as the world receives them. A walk's gait from whichever walk names it, an
// argument a fallback would lose refused by name, and the parameters an act's answer echoes.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { dropUnnamed, moveFormOf, rankedArgs, receivedParams, unlikeFallbacks } from './ranked.mjs';

const walk = (id, args) => ({ verb: 'eden:walk', this: id, ...(args ? { args } : {}) });

test('a gait on the last walk of the list is the whole walk list\'s, and leaves that walk\'s arguments', () => {
  const list = [walk('a1'), walk('b2'), walk('c3', { gait: 'run' })];
  assert.deepEqual(rankedArgs(list, list), { gait: 'run' });
  assert.deepEqual(list[2].args, {}, 'taken out, so nothing is left on the fallback');
  const first = [walk('a1', { gait: 'jog' }), walk('b2')];
  assert.deepEqual(rankedArgs(first, first), { gait: 'jog' }, 'on the first, as before');
  const same = [walk('a1', { gait: 'run' }), walk('b2', { gait: 'run' })];
  assert.deepEqual(rankedArgs(same, same), { gait: 'run' }, 'the same gait twice is one gait');
  assert.deepEqual(rankedArgs([walk('a1')], [walk('a1')]), { gait: undefined }, 'none named: a plain walk');
});

test('two different gaits are refused by name before anything is sent', () => {
  const list = [walk('a1', { gait: 'jog' }), walk('b2', { gait: 'run' })];
  const r = rankedArgs(list, list);
  assert.equal(r.code, 'act-gait-twice');
  assert.match(r.detail, /jog and run/);
});

test('another argument on a kept fallback is refused by name, saying which and where', () => {
  const list = [{ verb: 'eden:dance', this: 'me', form: 'dance' }, { verb: 'eden:yoga', this: 'me', form: 'yoga', args: { for: 60 } }];
  const r = rankedArgs(list, list);
  assert.equal(r.code, 'act-args-not-first');
  assert.match(r.detail, /for=60 on yoga:me/);
  assert.match(r.detail, /on the first act, or send that act in its own call/);
  // soulsimulation/soulsimulation#4932: two seats of a car, best first, read `seat=[object Object]`
  const seats = ['left', 'right'].map((s) => ({ verb: 'eden:board', this: 'car', form: 'board', args: { seat: { node: 'car', slot: `back_${s}` } } }));
  assert.match(rankedArgs(seats, seats).detail, /seat=car\/back_right on board:car/);
  // A fallback the local check dropped carries nothing to lose; a fallback kept as the first act sends its own.
  assert.deepEqual(rankedArgs(list, [list[1]]), { gait: undefined }, 'the first kept act carries its own arguments');
  assert.deepEqual(rankedArgs(list, [list[0]]), { gait: undefined }, 'a dropped fallback is not sent at all');
  // A gait on a fallback walk is not one of these: it is the list's.
  const walks = [walk('a1'), walk('b2', { gait: 'run' })];
  assert.deepEqual(rankedArgs(walks, walks), { gait: 'run' });
});

test('the answer echoes what the world received: targets, gait and the first act\'s arguments', () => {
  assert.deepEqual(receivedParams('a1 b2 c3', 'run', {}), { targets: ['a1', 'b2', 'c3'], gait: 'run' });
  assert.deepEqual(receivedParams('me', undefined, { for: 60, note: { 23: 'hello there' } }), { targets: ['me'], args: { for: 60, note: 'hello there' } });
  assert.deepEqual(receivedParams(undefined, undefined, undefined), { targets: [] });
});

test('souls#7920: a move with another act after it is refused before anything is sent, naming one call per act and join', () => {
  const floor = 'a'.repeat(32) + '-7';
  const mixed = [walk(floor), { verb: 'eden:dance', this: 'me', form: 'dance' }];
  const r = unlikeFallbacks(mixed);
  assert.equal(r.code, 'act-fallback-not-alike');
  assert.match(r.detail, /fallbacks/);
  assert.match(r.detail, /dance is not a walk/);
  assert.match(r.detail, new RegExp(`One call per act: act walk:${floor}, then act dance`));
  assert.match(r.detail, /join <id>/);
  assert.equal(unlikeFallbacks([{ verb: 'eden:sit', this: 'b1' }, { verb: 'eden:rise' }]).code, 'act-fallback-not-alike', 'a sit then a rise');
  assert.match(unlikeFallbacks([{ verb: 'eden:walk', this: 'g', point: [1_500_000, -2_000_000] }, { verb: 'eden:wave', this: 'me', form: 'wave' }]).detail, /act walk:1\.5,-2, then act wave/);
  assert.equal(unlikeFallbacks([{ verb: 'eden:sit', this: 't1', args: { seat: 'left' } }, { verb: 'eden:lean', this: 't1', form: 'lean' }]), null, 'a sit naming its seat is its thing\'s form');
});

test('souls#7920: alike moves, and any list whose first act is no move, go as before', () => {
  assert.equal(unlikeFallbacks([walk('a1'), walk('b2'), walk('c3')]), null);
  assert.equal(unlikeFallbacks([{ verb: 'eden:sit', this: 'a1' }, { verb: 'eden:sit', this: 'b2' }]), null);
  assert.equal(unlikeFallbacks([walk('a1')]), null);
  assert.equal(unlikeFallbacks([{ verb: 'eden:dance', this: 'me', form: 'dance' }, walk('a1')]), null, 'a form\'s fallbacks are not a move\'s');
  assert.equal(unlikeFallbacks([{ verb: 'souls:walk', this: 'a1' }, { verb: 'eden:dance' }]), null, 'souls: verbs are the engine\'s, no move');
  assert.deepEqual(['eden:walk', 'life:sit', 'eden:lie', 'eden:rise', 'souls:walk', 'eden:dance', 'walk', undefined].map(moveFormOf),
    ['walk', 'sit', 'lie', 'rise', null, null, null, null]);
});

test('soulsimulation#8277: an alternative that names no thing is dropped, saying so, when another names one; alone it goes as it is', () => {
  const chair = 'a'.repeat(32) + '-7', bare = { verb: 'eden:sit' }, named = { verb: 'eden:sit', this: chair };
  const r = dropUnnamed([bare, named], 'eden');
  assert.deepEqual(r.keep, [named]);
  assert.equal(r.dropped.length, 1);
  assert.equal(r.dropped[0].verb, 'eden:sit');
  assert.equal(r.dropped[0].reason, 'act-names-no-thing');
  assert.deepEqual(dropUnnamed([named, bare], 'eden').keep, [named], 'wherever it stands in the list');
  // not a seat: any form on a thing, and a walk
  const loaf = { verb: 'eden:eat', this: chair, form: 'eat' }, pond = { verb: 'eden:walk', this: chair };
  assert.deepEqual(dropUnnamed([{ verb: 'eden:eat' }, loaf], 'eden').keep, [loaf]);
  assert.deepEqual(dropUnnamed([{ verb: 'eden:walk' }, pond], 'eden').keep, [pond]);
  // one alone is the world's to place (souls#7290), and what takes no thing is no bare alternative
  assert.deepEqual(dropUnnamed([bare], 'eden'), { keep: [bare], dropped: [] });
  for (const c of [{ verb: 'eden:rise' }, { verb: 'life:wave' }, { verb: 'eden:walk', this: 'g', point: [1, 2] }, { verb: 'eden:wave', this: 'me', form: 'wave' }])
    assert.deepEqual(dropUnnamed([c, named], 'eden').dropped, [], c.verb);
  assert.deepEqual(dropUnnamed([bare, { verb: 'eden:lie' }], 'eden').keep, [], 'every one of them: none is left to send');
});
