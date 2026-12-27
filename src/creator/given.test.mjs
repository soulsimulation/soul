// soulsimulation/soulsimulation#11537: what `own` says a Soul can do now with what they were given.
import assert from 'node:assert/strict';
import test from 'node:test';
import { givenSaid, ownersActs, soulNamed } from './given.mjs';
import { layerOf, runLayer } from './souls-god.mjs';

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

test('the answer of own names who can do what now; the Soul may be named by their body', async () => {
  const own = async (node, to, rows = world(), ok = true) => {
    let sent;
    const ask = async (r) => {
      if (r.op === 'given') return { ok: true, ...(r.owner === body || r.owner === soul ? { soul: soulNamed(rows, r.owner) } : {}), can: ownersActs(rows, kinds, r.node, (x) => x.marks) };
      sent = r.ops;
      return ok ? { ok } : { ok, code: 'edit.claimed' };
    };
    return { ...(await runLayer(layerOf('own', [node, to]), ask)), sent };
  };
  for (const to of [body, soul]) {
    const out = await own(house, to);
    assert.equal(out.say, 'Ada can lock and unlock the front door and the shed door now, and nobody else');
    assert.deepEqual([out.can.length, out.sent], [2, [{ op: 'set', node: house, field: 143, value: soul }]]);
  }
  assert.equal((await own(house, 'god')).say, 'no Soul can lock or unlock the front door and the shed door now: that is their owner\'s');
  for (const out of [await own(house, 'none'), await own(bench, soul), await own(house, soul, world(), false)]) assert.deepEqual([out.say, out.can], [undefined, undefined]);
});

test('many doors are counted, and a Soul this copy does not know goes by the id given', () => {
  const can = Array.from({ length: 6 }, (_, n) => ({ id: id(n), name: `door ${n}`, acts: ['lock'] }));
  assert.equal(givenSaid(id(9), { id: id(9), name: 'Ada' }, can).say, 'Ada can lock door 0, door 1, door 2, door 3 and 2 more now, and nobody else');
  assert.deepEqual(soulNamed(world(), id(77)), { id: id(77) });
});

test('things with other acts are said apart', () => {
  const ada = { id: soul, name: 'Ada' }, door = (n) => ({ id: id(n), name: `door ${n}`, acts: ['lock', 'unlock'] }), bar = { id: id(3), name: 'the gate', acts: ['bar'] };
  assert.equal(givenSaid(soul, ada, [door(1), bar, door(2)]).say, 'Ada can lock and unlock door 1 and door 2, and bar the gate now, and nobody else');
  assert.equal(givenSaid('group:guild', undefined, [door(1), bar]).say, 'no Soul can lock or unlock door 1, or bar the gate now: that is their owner\'s');
  const many = Array.from({ length: 6 }, (_, n) => ({ id: id(n), name: `thing ${n}`, acts: [`turn_${n}`] }));
  assert.match(givenSaid(soul, ada, many).say, /, and turn 3 thing 3, and more \(`can`\) now, and nobody else$/);
});
