// soulsimulation/soulsimulation#11484: the one rule for a spot that is taken. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { askAside, asideSaid, freeIn, heldSaid, offSpot, solidsOf, stepAside, TAKEN } from './free-place.mjs';
import { requestOf } from './souls-god.mjs';
import { copySpace } from './space.mjs';

const op = (more = {}) => ({ op: 'place', name: 1, kind: 'eden:bench', in: '1-1', at: [3000, 0, 4000], ...more });
const no = (x, z, more = {}) => ({ ok: false, code: 'edit.overlaps-thing', op: 0, detail: `it would stand through a table; free spot: (${x}, 0.0, ${z})`, ...more });
const inRoom = (x, z, y = 0) => ({ ...no(x, z), free: { op: 0, in: '1-5', atUm: [x * 1e6, y * 1e6, z * 1e6] } });
const ground = { parent: '1-1' }, room = { parent: '1-5', indoors: true };

test('the free spot is the world\'s fact, else its words', () => {
  assert.deepEqual(freeIn(no(4.2, 4)), { at: [4200, 0, 4000] });
  assert.deepEqual(freeIn({ free: { op: 0, in: '1-1', atUm: [4.2e6, 0, -4e6] }, detail: 'free spot: (9, 0, 9)' }), { parent: '1-1', at: [4200, 0, -4000] });
  assert.equal(freeIn({ free: { op: 0, atUm: [0, 0, 0] } }).parent, null, 'the open ground');
  for (const none of [{}, null, { detail: 'no room at all' }, { free: { op: 0 } }]) assert.equal(freeIn(none), null);
});

test('up to 2 m on the open ground, 0.5 m in a room or by the thing it was put beside', () => {
  assert.deepEqual(stepAside(op(), no(5, 4), ground), { to: [5000, 0, 4000], by_mm: 2000 });
  assert.match(stepAside(op(), no(5.1, 4), ground).no, /2\.1 m away/);
  for (const [where, said] of [[room, inRoom], [{ ...ground, close: true }, no]]) {
    assert.deepEqual(stepAside(op(), said(3.5, 4), where), { to: [3500, 0, 4000], by_mm: 500 });
    assert.match(stepAside(op(), said(3.6, 4), where).no, /0\.6 m away/);
  }
  assert.equal(stepAside(op(), no(3.2, 4), room), null, 'words that name no parent: the open ground');
  const words = (where) => no(0, 0, { detail: `the edit's place 1 would stand through 4e:7 at (3.00, 0.00, 4.00) m; free spot: (3.20, 0.00, 4.00) m in ${where}` }), hall = { parent: '4e4e4e4e-5', indoors: true };
  assert.deepEqual(stepAside(op(), words('4e:5'), hall), { to: [3200, 0, 4000], by_mm: 200 }, 'the world\'s words for a room');
  for (const other of ['4e:55', '4f:5']) assert.match(stepAside(op(), words(other), hall).no, /not in the same place/, other);
});

test('never into another parent, to another height in a room, or where the guard says no', () => {
  assert.match(stepAside(op(), { ...no(3.2, 4), free: { op: 0, in: '1-9', atUm: [3.2e6, 0, 4e6] } }, room).no, /not in the same place/);
  const out = { ...no(3.2, 4), free: { op: 0, atUm: [3.2e6, 0, 4e6] } };
  assert.match(stepAside(op(), out, room).no, /not in the same place/, 'a room\'s thing is not put out on the ground');
  assert.equal(stepAside(op(), out, ground).by_mm, 200);
  assert.match(stepAside(op(), inRoom(3.2, 4, 0.8), room).no, /another height/);
  assert.equal(stepAside(op(), inRoom(3.2, 4, 0.03), room).by_mm, 200, 'a rug');
  assert.equal(stepAside(op(), no(3.2, 4, { detail: 'free spot: (3.2, 0.8, 4)' }), ground).by_mm, 200, 'the ground rises');
  assert.match(stepAside(op({ at: [3000, 2500, 4000] }), no(3.2, 4), ground).no, /another height/, 'a lamp on a wall is not set on the ground');
  for (const [why, words] of [['road', /on a way/], ['door', /before a door/], ['water', /in water/], ['room', /out of its room/]]) {
    const asked = [], step = stepAside(op(), no(4, 4), { ...ground, guard: (to) => { asked.push(to); return why; } });
    assert.match(step.no, words);
    assert.deepEqual(asked, [[4000, 0, 4000]]);
  }
});

test('a move too; not one in a slot, one refused for something else, or one the world names no spot for', () => {
  assert.ok(stepAside(op({ op: 'move', node: '1-7' }), no(4, 4), ground).to);
  assert.equal(stepAside(op({ slot: 2 }), no(4, 4), ground), null);
  assert.equal(stepAside(op({ at: undefined }), no(4, 4), ground), null);
  assert.equal(stepAside(op(), no(4, 4, { detail: 'nothing free near by' }), ground), null);
  for (const code of ['edit.claimed', 'edit.outside-claim', 'edit.off-ground', 'edit.child-not-admitted']) assert.ok(!TAKEN.has(code) && stepAside(op(), no(4, 4, { code }), ground) === null, code);
  assert.equal(stepAside(op(), { ok: true }, ground), null);
});

test('the words: both spots when it stepped aside, the reason when it did not', () => {
  assert.equal(asideSaid([3000, 0, 4000], { to: [3420, 0, 4000], by_mm: 420 }, { what: 'the bench' }), 'the bench stands at 3.42,4, 0.42 m from 3,4, which is taken (--exact refuses instead)');
  assert.equal(heldSaid('taken', { to: [1, 0, 1], no: 'it is on a way' }), 'taken. Not taken by itself: it is on a way');
  assert.equal(heldSaid('taken', null), 'taken');
});

test('what keeps it off a spot: its room\'s outline, the way through a doorway, and the guard of the open ground', () => {
  const Q = [2 ** 30, 0, 0, 0], node = (id, kind, parent, x, z, more = {}) => ({ id, kind, parent, pos: [x * 1e6, 0, z * 1e6], rot: Q, ...more });
  const nodes = [node('1', 'eden:ground@1', null, 0, 0), node('2', 'eden:cottage@1', '1', 10, 0), node('3', 'eden:floor@1', '2', 0, 0),
    node('4', 'eden:room@1', '3', 0, 0, { outline: [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]], doors: [[0, 3000, 0, 1000]] })];
  const asked = [], chair = { kind: 'eden:chair', solids: solidsOf({ geometry: { bounds_mm: [500, 900, 500] } }), rot: Q };
  const off = offSpot(copySpace(nodes), (...a) => { asked.push(a); return null; }, chair, { parent: '4', indoors: true, from: [500, 0, 0] });
  assert.equal(off([1000, 0, 0]), null);
  assert.deepEqual(asked, [[[11, 0], [0.5, 0.5], [10.5, 0], true]], 'in the world\'s plan, with the size it takes');
  assert.equal(off([3200, 0, 0]), 'room');
  assert.equal(off([0, 0, 2700]), 'door');
  assert.equal(offSpot(copySpace(nodes), () => 'road', chair, { parent: '1', indoors: false, from: [0, 0, 0] })([1000, 0, 0]), 'road');
});

/** What `askAside` makes of a daemon that answers `answers` in turn: its answer, and what it sent. */
async function asked(answers, more = {}, req = { op: 'edit', ops: [op({ on_ground: true })] }) {
  const sent = [], left = [...answers];
  return { said: await askAside(async (r) => { sent.push(r); return left.shift(); }, req, more), sent };
}
const aside = { op: 0, from: [3000, 0, 4000], to: [3420, 700, 4000], by_mm: 420 };

test('one thing at a taken spot is sent again at the free one, once, and both spots are said first', async () => {
  const { said, sent } = await asked([{ ...no(3.42, 4), aside }, { ok: true, names: { 1: '1-9' } }]);
  assert.deepEqual([sent.length, sent[0].aside, sent[1].aside, sent[1].ops[0].at], [2, { close: [] }, undefined, [3420, 0, 4000]], 'its height stays the ground\'s');
  assert.deepEqual(Object.keys(said).slice(0, 2), ['ok', 'says']);
  assert.deepEqual([said.says, said.shifted, said.names], ['it stands at 3.42,4, 0.42 m from 3,4, which is taken (--exact refuses instead)', { from: [3, 4], at: [3.42, 4], by_m: 0.42 }, { 1: '1-9' }]);
  const check = await asked([{ ...no(3.42, 4), aside }, { ok: true }], { hint: false, close: true }, { op: 'check', ops: [op()] });
  assert.deepEqual([check.said.says, check.sent[0].aside, check.sent[1].ops[0].at], ['it would stand at 3.42,4, 0.42 m from 3,4, which is taken', { close: [0] }, [3420, 700, 4000]]);
  assert.match((await asked([{ ...no(3.42, 4), aside }, { ok: true, sent: false, held: 3 }])).said.says, /^it would stand at /, 'held until a Soul has moved');
  assert.equal((await asked([{ ...no(3.42, 4), aside }, { ok: true }], { turned: (o) => ({ ...o, yaw: o.at[0] }) })).sent[1].ops[0].yaw, 3420, 'it faces what it faced');
});

test('--exact, a row, a refusal with a reason and a second refusal: nothing is moved, and the answer says why', async () => {
  const exact = await asked([no(3.42, 4)], { exact: true });
  assert.deepEqual([exact.sent.length, exact.sent[0].aside, exact.said], [1, undefined, no(3.42, 4)]);
  assert.equal((await asked([no(3.42, 4)], {}, { op: 'edit', ops: [op(), op({ name: 2 })] })).sent[0].aside, undefined);
  const held = await asked([{ ...no(3.42, 4), aside: { ...aside, no: 'it is on a way' } }]);
  assert.deepEqual([held.sent.length, held.said.aside], [1, undefined]);
  assert.match(held.said.detail, /free spot: .*Not taken by itself: it is on a way$/);
  const twice = await asked([{ ...no(3.42, 4), aside }, no(9, 9)]);
  assert.deepEqual([twice.sent.length, twice.said.ok], [2, false]);
  assert.match(twice.said.detail, /\(3\.42, 0\.0, 4\).*the world refused that too/);
  const lost = { ok: false, code: 'edit.unanswered', sent: true };
  assert.deepEqual((await asked([{ ...no(3.42, 4), aside }, lost])).said, lost, 'it may stand there: never told as refused');
});

test('--exact is a word of place, move and batch, and of each line of one; of no other command', () => {
  for (const words of [['place', 'eden:bench', '--at', '1,2'], ['move', '1-7', '--at', '1,2'], ['check', 'place', 'eden:bench', '--at', '1,2'], ['batch', '[{"op":"remove","node":"1-7"}]']]) {
    const plain = requestOf(words), exact = requestOf([...words, '--exact']);
    assert.deepEqual([exact.exact, exact.req, plain.exact], [true, plain.req, undefined], words.join(' '));
  }
  assert.equal(requestOf(['batch', 'market.txt', '--exact']).lines.exact, true);
  assert.throws(() => requestOf(['remove', '1-7', '--exact']), { code: 'usage' });
});
