// soulsimulation/soulsimulation#11537: what `own` says a Soul can do now with what they were given.
import assert from 'node:assert/strict';
import test from 'node:test';
import { givenSaid, ownersActs } from './given.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`;
const mine = { who: { link: 'owner' } }, all = { who: 'anyone' };
const kinds = { 'eden:door': { forms: { open: all, lock: mine, unlock: mine } }, 'mine:gate@1.h': { forms: { bar: mine } }, 'eden:bench': { forms: { sit: all } } };
const [town, house, door, shed, shedDoor, gate, bench, body, soul] = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(id);
const world = (marks = {}) => {
  const row = (at, parent, kind, name, more) => [at, { id: at, parent, kind, name, ...more, marks: marks[at] ?? {} }];
  return new Map([row(town, null, 'souls:place@1'), row(house, town, 'souls:place@1', 'the mill'), row(door, house, 'eden:door@3', 'the front door'), row(shed, house, 'souls:room@1', 'the shed'),
    row(shedDoor, shed, 'eden:door@3', 'the shed door'), row(gate, town, 'mine:gate@1.h', 'the gate'), row(bench, house, 'eden:bench@1', 'the bench'), row(body, town, 'souls:body', 'Ada', { soul })]);
};
const names = (rows, node) => ownersActs(rows, kinds, node, (r) => r.marks).map((c) => c.name);

test('a house brings its doors, but those that are somebody else\'s or private in it', () => {
  assert.deepEqual(ownersActs(world(), kinds, house, (r) => r.marks)[0], { id: door, name: 'the front door', acts: ['lock', 'unlock'] });
  assert.deepEqual(names(world(), house), ['the front door', 'the shed door']);
  assert.deepEqual(names(world(), gate), ['the gate']);
  assert.deepEqual(names(world(), bench), []);
  assert.deepEqual(names(world({ [shed]: { owner: id(20) } }), house), ['the front door']);
  assert.deepEqual(names(world({ [shed]: { access: 2 } }), house), ['the front door']);
  assert.deepEqual(names(world({ [shed]: { owner: 'none', access: 1 } }), house), ['the front door', 'the shed door']);
  // A gate that its first user claims is theirs in anybody's town, until it is itself given.
  const claim = { ...kinds, 'mine:gate@1.h': { forms: { bar: mine, claim: { who: 'anyone', effects: [{ change: 'link', link: 'owner', from: 'actor' }] } } } };
  const by = (node) => ownersActs(world(), claim, node, (r) => r.marks).map((c) => c.name);
  assert.deepEqual([names(world(), town).includes('the gate'), by(town).includes('the gate'), by(gate)], [true, false, ['the gate']]);
  // The house's own mark is the one that is written now.
  assert.deepEqual(names(world({ [house]: { owner: 'owner:god', access: 2 } }), house), ['the front door', 'the shed door']);
});

test('one sentence: who can do what now; the god and a group lock nothing', () => {
  const can = ownersActs(world(), kinds, house, (r) => r.marks);
  assert.equal(givenSaid('Ada', can), 'Ada can lock and unlock the front door and the shed door, and nobody else');
  assert.equal(givenSaid(null, can), 'no Soul can lock or unlock the front door and the shed door now: that is their owner\'s');
  assert.equal(givenSaid('Ada', []), '');
});

test('many doors are counted', () => {
  const can = Array.from({ length: 6 }, (_, n) => ({ id: id(n), name: `door ${n}`, acts: ['lock'] }));
  assert.equal(givenSaid('Ada', can), 'Ada can lock door 0, door 1, door 2, door 3 and 2 more, and nobody else');
});

test('things with other acts are said apart', () => {
  const door = (n) => ({ id: id(n), name: `door ${n}`, acts: ['lock', 'unlock'] }), bar = { id: id(3), name: 'the gate', acts: ['bar'] };
  assert.equal(givenSaid('Ada', [door(1), bar, door(2)]), 'Ada can lock and unlock door 1 and door 2, and bar the gate, and nobody else');
  assert.equal(givenSaid(null, [door(1), bar]), 'no Soul can lock or unlock door 1, or bar the gate now: that is their owner\'s');
  const many = Array.from({ length: 6 }, (_, n) => ({ id: id(n), name: `thing ${n}`, acts: [`turn_${n}`] }));
  assert.match(givenSaid('Ada', many), /, and turn 3 thing 3, and more, and nobody else$/);
});
