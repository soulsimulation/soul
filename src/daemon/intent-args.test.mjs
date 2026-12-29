// What an act carries to the world (`intentArgs`): a planned walk went without its point and its pace, since only the
// act sent at once had them put in. One encoder now; here a plan's step, read from its file, and the same act sent at
// once give the same intent. No world, no socket: the wire is a stand-in.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { rowsOf } from '../brief/copy.mjs';
import { parseStep } from '../schedule/plan.mjs';
import { actsOf, bind, intentArgs, sendIntent } from './intents.mjs';

const ground = `${'aa'.repeat(16)}-1`, thing = `${'bb'.repeat(16)}-2`, other = `${'bb'.repeat(16)}-3`;
const copy = { roots: () => '{}' }, rows = rowsOf(copy), kinds = {}, sent = [];
bind({ NS: 'dev', copy, groundIn: () => ground, heldKinds: () => kinds, state: { sequence: 0 }, movesOf: new Map(), nextNumber: () => 1, seat: { grant: { counter: 1 } },
  daemon: { signedIn: true }, awayControl: { authorize() {}, sent() {} }, receiptSent() {}, send() {}, wire: { wireIntent: (...xs) => { sent.push(xs); } } });

const planned = (...words) => actsOf(JSON.parse(JSON.stringify(parseStep(`act ${words.join(' ')}`))).acts);
const went = (list, keep = list) => {
  const { args, params } = intentArgs(keep, { listed: list });
  sendIntent(keep.map((c) => c.verb), { target: keep.map((c) => c.this ?? '').join(' '), args, params, automatic: true });
  const w = sent.pop();
  return { verbs: w[2], target: w[6], args: w[8], params: w[9] && JSON.parse(w[9]) };
};

test('a planned walk to a point carries the point and its pace, as the act sent at once does', () => {
  for (const [point, x, z] of [['95,10', 95e6, 10e6], ['0,0', 0, 0], ['-0.25,2.1135', -250000, 2113500]]) {
    for (const gait of [null, 'walk', 'jog', 'run']) {
      const words = [`walk:${point}`, ...(gait ? [`gait=${gait}`] : [])], out = went(planned(...words));
      assert.deepEqual(out, { verbs: 'dev:walk', target: ground, args: undefined, params: { 1: [x, 0, z], ...(gait ? { 2: `gait:${gait}` } : {}) } }, words.join(' '));
      assert.deepEqual(out, went(actsOf(words)));
    }
  }
});

test('a pace goes as the pace, not as an argument, and counts for the whole list, whichever walk names it', () => {
  assert.deepEqual(went(planned(`walk:${thing}`, 'gait=run')), { verbs: 'dev:walk', target: thing, args: undefined, params: { 2: 'gait:run' } });
  assert.equal(went(planned(`walk:${thing}`)).params, undefined);
  assert.deepEqual(went(planned('walk:95,10', `walk:${thing}`, 'gait=jog')).params, { 1: [95e6, 0, 10e6], 2: 'gait:jog' });
  const list = planned(`walk:${thing}`, 'gait=run', `walk:${other}`);
  assert.deepEqual(went(list, [list[1]]).params, { 2: 'gait:run' }, 'also when the local check drops the walk that names it');
});

test('what one intent cannot carry is refused by name, and nothing is sent', () => {
  assert.throws(() => went(planned(`walk:${thing}`, 'walk:1,2')), { code: 'act-walk-point-first' });
  assert.throws(() => went(planned('walk:1,2', 'gait=run', `walk:${thing}`, 'gait=jog')), { code: 'act-gait-twice' });
  assert.throws(() => went(planned('walk:1,2', `walk:${thing}`, 'extra=3')), { code: 'act-args-not-first' });
  assert.equal(sent.length, 0);
});

test('an act\'s own arguments and a wheel\'s point go as before', () => {
  const act = { verb: 'dev:label', this: thing, form: 'label' }, steer = { verb: 'carrier:steer', carrier: true, this: thing };
  assert.deepEqual(went([{ ...act, args: { count: 2, title: { 23: 'tea' } } }]).params, { 1: [['count', 2], ['title', { 23: 'tea' }]] });
  assert.equal(went([{ ...act, args: { object: ground } }]).args, `object=${ground}`);
  assert.deepEqual(went([{ ...steer, args: { x: 0.2, z: -2 } }]).params, { 1: [200000, -2000000] });
  assert.throws(() => went([{ ...steer, args: { x: 2 } }]), { code: 'steer-needs-a-point' });
});

test('a walk to a part\'s place goes to the place\'s own point, unless a point was given', () => {
  kinds['test:structure'] = { geometry: { floors: [{ at_mm: [100, 200], top_mm: 345 }] } };
  rows.set(thing, { id: thing, parent: ground, level: 1, kind: 'eden:floor' });
  rows.set(ground, { id: ground, kind: 'test:structure' });
  try {
    assert.deepEqual(went(planned(`walk:${thing}`, 'gait=run')).params, { 1: [100000, 345000, 200000], 2: 'gait:run' });
    assert.deepEqual(intentArgs(planned(`walk:${thing}`), { params: { 1: [1, 2, 3] } }).params, { 1: [1, 2, 3] });
  } finally { rows.clear(); delete kinds['test:structure']; }
});
