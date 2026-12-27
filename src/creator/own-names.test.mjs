// soulsimulation/soulsimulation#11115: a file's kind of a name this world has otherwise comes in under a name of its own.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { plainKind } from '../brief/copy.mjs';
import { FORMAT, importOf } from './genesis.mjs';
import { ownNames } from './own-names.mjs';

const S = '0'.repeat(32), T = 'f'.repeat(32), hexOf = (t) => Buffer.from(t, 'utf8').toString('hex'), textOf = (n) => Buffer.from(n.fields[2].hex, 'hex').toString('utf8');
// as the engine names a record: its kind, and the hash of its bytes with the keys in order
const inOrder = (v) => (Array.isArray(v) ? v.map(inOrder) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, inOrder(v[k])])) : v);
const nameOf = (text) => { const r = JSON.parse(text); return `${r.kind}@1220${createHash('sha256').update(JSON.stringify(inOrder(r))).digest('hex')}`; };
const kind = (name, more = {}) => ({ kind: name, format: 'souls-entry/1', ...more }), full = (record) => nameOf(JSON.stringify(record));
const node = (id, of, parent, fields = {}, x = 0) => ({ id, kind: of, parent, fields, pose: { frame: parent, at: [x * 1e6, 0, 0], orientation: [1073741824, 0, 0, 0], support: { which: 1, node: parent, height: 0 } } });
/** A world of `scope` that defines `records`, with `things` (`[kind, x, fields]`) on its ground. */
const world = (scope, records, things = []) => ({ format: FORMAT, nodes: [{ id: `${scope}-0`, kind: 'souls:place@1', parent: null, fields: {} }, node(`${scope}-1`, 'eden:ground@1', `${scope}-0`),
  ...records.map((r, k) => node(`${scope}-${10 + k}`, 'souls:kind@1', `${scope}-0`, { 1: full(r), 2: { hex: hexOf(JSON.stringify(r)) } })), ...things.map(([of, x, fields], k) => node(`${scope}-${50 + k}`, of, `${scope}-1`, fields, x))] });
/** What an import of `file` into `target` brings: `[kinds, things]`, and the world after it. */
function brought(file, target) {
  const { file: its, renamed } = ownNames(file, target, { nameOf }), plan = importOf(its, target), after = structuredClone(target), kinds = [], things = [];
  let id = 900;
  for (let ops; (ops = plan.next());) plan.took(Object.fromEntries(ops.filter((o) => o.op === 'place').map((o) => {
    const at = `${T}-${id++}`, def = plainKind(o.kind) === 'souls:kind', name = def ? nameOf(textOf(o)) : o.kind;
    (def ? kinds : things).push(def ? name : `${plainKind(name)}${o.fields[27] ? ` as ${o.fields[27]}` : ''}`);
    after.nodes.push({ id: at, kind: o.kind, parent: o.in, fields: { ...o.fields, ...(def ? { 1: name } : {}) }, pose: { frame: o.in, at: o.atUm, orientation: o.orientation, support: { which: 1, node: o.in, height: 0 } } });
    return [o.name, at];
  })));
  return { kinds, things, renamed, after, its };
}
const low = kind('mine:bench', { slots: { 1: { at: [0, 400, 0] } } }), high = kind('mine:bench', { slots: { 1: { at: [0, 700, 0] } } });

test('the file\'s bench gets a name of its own, its things are of it, and the bench here is not touched', () => {
  const here = world(T, [low], [[full(low), 1]]), file = world(S, [high], [[full(high), 9], ['eden:stool@1', 12, { 27: 'mine:bench' }], ['eden:sign@1', 14, { 4: 'mine:bench' }]]);
  const { kinds, things, renamed, its } = brought(file, here);
  assert.deepEqual(renamed, { 'mine:bench': 'mine:bench_2' });
  assert.deepEqual(kinds, [full({ ...high, kind: 'mine:bench_2' })]);
  assert.deepEqual(things, ['mine:bench_2', 'eden:stool as mine:bench_2', 'eden:sign']);
  assert.equal(its.nodes.at(-1).fields[4], 'mine:bench', 'a word someone wrote stays');
  assert.equal(file.nodes.find((n) => n.fields[1]).fields[1], full(high), 'the file as read is not changed');
});

test('a kind that makes a movement of a renamed one names it by its new full name', () => {
  const bench = kind('mine:bench', { moves: { wave: {} } }), cup = kind('mine:cup', { forms: { go: { steps: [{ step: 'move', move: `${full(bench)}/wave` }] } } });
  const { kinds, renamed } = brought(world(S, [cup, bench], [[full(cup), 9]]), world(T, [low, kind('mine:cup')]));
  assert.deepEqual(renamed, { 'mine:bench': 'mine:bench_2', 'mine:cup': 'mine:cup_2' });
  const bench2 = full({ ...bench, kind: 'mine:bench_2' });
  assert.deepEqual(kinds.toSorted(), [bench2, full({ ...cup, kind: 'mine:cup_2', forms: { go: { steps: [{ step: 'move', move: `${bench2}/wave` }] } } })].toSorted());
  assert.deepEqual(brought(world(S, [cup, bench], [[full(cup), 9]]), world(T, [low])).renamed, renamed, 'a kind whose record names one of them is another record, so it has another name too');
});

test('nothing is renamed where no name is there with another record', () => {
  const file = world(S, [high, kind('mine:cup')], [[full(high), 9]]);
  for (const here of [world(T, []), world(T, [high]), world(T, [kind('mine:table')]), world(T, [low, high])]) {
    const out = ownNames(file, here, { nameOf });
    assert.deepEqual(out.renamed, {});
    assert.equal(out.file, file);
  }
});

test('the same import once more, or by a stopped one, makes no third', () => {
  const here = world(T, [low], [[full(low), 1]]), file = world(S, [high], [[full(high), 9]]), one = brought(file, here), two = brought(file, one.after);
  assert.deepEqual([two.kinds, two.things, two.renamed], [[], [], one.renamed]);
  // `bench_2` is somebody's own by now, or was before: the next number, and that one again
  const mine2 = kind('mine:bench_2', { card: 'mine too' }), taken = brought(file, world(T, [low, mine2]));
  assert.deepEqual(taken.renamed, { 'mine:bench': 'mine:bench_3' });
  taken.after.nodes = taken.after.nodes.filter((n) => n.fields[1] !== full(mine2));
  assert.deepEqual(brought(file, taken.after).kinds, [], 'found by its record, though `bench_2` is free now');
  // a file that has a `bench_2` too keeps it
  assert.deepEqual(brought(world(S, [high, mine2]), here).renamed, { 'mine:bench': 'mine:bench_3' });
});

test('what names it goes with it, by its plain or its full name, and what is here by its full name stays', () => {
  const rack = kind('mine:rack', { slots: { 1: { admits: ['mine:bench', 'eden:cup'] } } }), game = kind('mine:game', { forms: { go: { effects: [{ change: 'create', kind: full(high) }] } }, roles: { 'mine:rack': 1 } }), lamp = kind('mine:lamp');
  const file = world(S, [game, rack, lamp, high], [[full(rack), 9], [full(lamp), 10], ['mine:game_activity@1', 12]]), here = world(T, [low]);
  const { renamed, kinds, its, after } = brought(file, here);
  assert.deepEqual(renamed, { 'mine:bench': 'mine:bench_2', 'mine:rack': 'mine:rack_2', 'mine:game': 'mine:game_2' });
  const made = its.nodes.filter((n) => n.fields[1]).map((n) => JSON.parse(textOf(n)));
  assert.deepEqual(made[0].forms.go.effects[0].kind, full({ ...high, kind: 'mine:bench_2' }));
  assert.deepEqual([made[0].roles, made[1].slots[1].admits, made[2].kind], [{ 'mine:rack_2': 1 }, ['mine:bench_2', 'eden:cup'], 'mine:lamp']);
  assert.equal(its.nodes.at(-1).kind, 'mine:game_2_activity@1');
  assert.equal(kinds.length, 4);
  assert.deepEqual(brought(file, after).kinds, []);
  // a rack that is here by its full name is the one here, and its things are found
  const both = world(T, [low, rack], [[full(rack), 9]]), old = brought(world(S, [rack, high], [[full(rack), 9]]), both);
  assert.deepEqual([old.renamed, old.things], [{ 'mine:bench': 'mine:bench_2' }, []]);
});

test('a record that cannot be read, or names itself in a ring, ends nowhere else than before', () => {
  const here = world(T, [low]), file = world(S, [high]), def = file.nodes.find((n) => n.fields[1]);
  def.fields[2] = { hex: hexOf('no JSON') };
  assert.deepEqual(ownNames(file, here, { nameOf }).renamed, {});
  const a = 'mine:bench@1220aa', b = 'mine:rack@1220bb', ring = world(S, []);
  ring.nodes.push(node(`${S}-20`, 'souls:kind@1', `${S}-0`, { 1: a, 2: { hex: hexOf(JSON.stringify(kind('mine:bench', { of: b }))) } }), node(`${S}-21`, 'souls:kind@1', `${S}-0`, { 1: b, 2: { hex: hexOf(JSON.stringify(kind('mine:rack', { of: a }))) } }));
  assert.deepEqual(ownNames(ring, here, { nameOf }).renamed, { 'mine:bench': 'mine:bench_2', 'mine:rack': 'mine:rack_2' });
  // one the world would refuse keeps its record's hash: the import names it
  assert.match(ownNames(world(S, [high]), here, { nameOf: () => null }).file.nodes[2].fields[1], /^mine:bench_2@1220/);
});
