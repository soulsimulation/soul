// A body in no seat says how it holds itself, by the posture its own kind declares.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { brief } from '../brief/brief.mjs';
import { postureSaid } from './state.mjs';

const posture = { n: 28, type: 'enum', values: ['stand', 'sit', 'kneel', 'lie', 'lean'], default: 'stand', audience: { rule: 'everyone' } }; // souls:body's
const kinds = { 'souls:body': { state: { posture } } };
const body = (value, more = {}) => ({ id: 'body', soul: 'me', kind: 'souls:body', fields: new Map(value ? [[28, value]] : []), ...more });

test('every posture souls:body declares is said, and none written is standing', () => {
  const said = Object.fromEntries(posture.values.map((v) => [v, postureSaid(body(`souls:${v}`), kinds)]));
  assert.deepEqual(said, { stand: 'standing', sit: 'sitting', kneel: 'kneeling', lie: 'lying', lean: 'leaning' });
  assert.equal(postureSaid(body(null), kinds), 'standing');
  assert.equal(postureSaid(body('sit'), kinds), 'sitting'); // as a seat writes it, with no owner in front
});

test("a creator's own body: another number, its own postures and default, never called standing", () => {
  const own = { ...kinds, 'mine:heron': { state: { posture: { ...posture, n: 41, values: ['stand', 'crouch', 'on_one_leg'], default: 'crouch' } } } };
  const heron = (v) => body(null, { kind: 'mine:heron', fields: new Map([[28, 'souls:sit'], ...(v ? [[41n, v]] : [])]) });
  assert.equal(postureSaid(heron('mine:on_one_leg'), own), 'in the posture "on one leg"');
  assert.equal(postureSaid(heron(null), own), 'in the posture crouch'); // its default
  assert.equal(postureSaid(heron('mine:stand'), own), 'standing');
  assert.equal(postureSaid(body(null, { entry: 'mine:heron', fields: new Map([[41, 'crouch']]) }), own), 'in the posture crouch'); // the entry it borrows
});

test('a kind with no posture, one not for everyone, or one not known here: standing, as before', () => {
  assert.equal(postureSaid(body('souls:sit'), {}), 'standing');
  assert.equal(postureSaid(body('souls:sit'), { 'souls:body': {} }), 'standing');
  assert.equal(postureSaid(body('souls:sit'), { 'souls:body': { state: { posture: { ...posture, audience: { rule: 'owner' } } } } }), 'standing');
});

test('a look says it, with no seat', () => {
  const floor = { id: 'floor', name: 'floor', kind: 'eden:floor', path: [] };
  const me = body('souls:kneel', { parent: floor.id });
  const look = brief(new Map([[floor.id, floor], [me.id, me]]), { me: 'me', now: postureSaid(me, kinds) });
  assert.equal(look.doing, 'kneeling');
  assert.equal(look.seat, undefined);
});
