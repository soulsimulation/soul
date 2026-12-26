// soulsimulation/soulsimulation#11212: `act <id>:ride`, the thing before the act: it was sent to the world as an act by the name `<id>:ride` on no thing, and
// the world took the nearest that offers `ride`, so a Soul boarded a ride it had not named and was not told.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from 'cborg';
import { actsOf, bind } from './intents.mjs';

const scope = Buffer.from('scope').toString('hex').padEnd(32, '0'), id = (n) => `${scope}-${n}`, ref = (n) => [Buffer.from(scope, 'hex'), n];
const form = { steps: [{ step: 'move', move: 'open' }] };
const kinds = { 'eden:humanoid': { forms: { wave: form } }, 'eden:room': { forms: {} }, 'eden:chair': { forms: { sit: form } },
  'eden:wheel': { forms: { ride: { ...form, takes: { seat: { type: 'slot' } } }, get_off: form } } };

/** A room with this Soul's body (1), two rides, the nearer (2) and the farther (3), and a chair (4). */
function world() {
  const held = new Map(), put = (m) => { const raw = encode(new Map(m)), h = `1220${createHash('sha256').update(raw).digest('hex')}`; held.set(h, raw); return Buffer.from(h, 'hex'); };
  const node = (n, kind, links = []) => put([[1, ref(n)], [2, kind], [3, ref(9)], [7, new Map([[2, [n * 1e6, 0, 0]]])], [9, links], [10, []]]);
  const room = put([[1, ref(9)], [2, 'eden:room'], [9, []], [10, [node(1, 'eden:humanoid', [[1, new Map([[1, 'souls:body-of'], [2, [ref(1), ref(101)]]])]]),
    node(2, 'eden:wheel'), node(3, 'eden:wheel'), node(4, 'eden:chair')]]]);
  bind({ NS: 'eden', ME: id(101), arrivalNow: () => null, heldKinds: () => kinds, copy: { roots: () => JSON.stringify({ 0: room.toString('hex') }), record: (h) => held.get(h) },
    driveCtx: () => ({}), unreachedNow: () => null, findRows: () => [], findOne: () => null });
}
/** What `words` are sent as, or the refusal's code: with the names looked up, as a sent act is, and without. */
const read = (...words) => [true, false].map((resolve) => { try { return actsOf(words, { resolve }); } catch (e) { return e.code ?? String(e); } });

test('an act written after its thing (`<id>:ride`) is that act on that thing, as `ride:<id>` is, never the nearest', () => {
  world();
  assert.deepEqual(read(`${id(3)}:ride`)[0], [{ verb: 'eden:ride', this: id(3), form: 'ride' }]);
  for (const [turned, right] of [[[`${id(3)}:ride`], [`ride:${id(3)}`]], [[`${id(3)}:eden:ride`], [`eden:ride:${id(3)}`]], [[`${id(3)}:get-off`], [`get-off:${id(3)}`]],
    [[`${id(3)}:walk`], [`walk:${id(3)}`]], [[`${id(3)}:ride`, 'seat=a'], [`ride:${id(3)}`, 'seat=a']], [[`${id(3)}:ride seat=a`], [`ride:${id(3)} seat=a`]],
    [[`${id(3)}:ride`, `sit:${id(4)}`], [`ride:${id(3)}`, `sit:${id(4)}`]], [[`sit:${id(4)}`, `${id(3)}:ride`], [`sit:${id(4)}`, `ride:${id(3)}`]]]) {
    assert.deepEqual(read(...turned), read(...right), turned.join(' '));
  }
});

test('an act the thing does not offer, written after it, is refused with what the thing offers, and nothing is sent', () => {
  world();
  for (const word of ['ride', 'zoom']) {
    assert.throws(() => actsOf([`${id(4)}:${word}`], { resolve: true }), (e) => e.code === 'act-not-offered' && e.message.includes(`offers no ${word}`), word);
    assert.deepEqual(read(`${id(4)}:${word}`), read(`${word}:${id(4)}`), word);
  }
});

test('two ids in one word are no act turned round, and are read once', () => {
  world();
  const [a, b] = [`${'ab'.repeat(16)}-3`, `${'cd'.repeat(16)}-4`];
  for (const word of [`${a}:${b}`, `${a}:eden:${b}`]) assert.ok(read(word).length, word);
});
