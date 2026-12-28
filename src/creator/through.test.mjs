// soulsimulation/soulsimulation#11654: a thing that is meant to stand through another: the word, what is sent, and what the
// answer says.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { answerMeant, answerFree, keepsOpen } from '../daemon/next-step.mjs';
import { bind, creatorOp, NO_THROUGH } from '../daemon/ops-creator.mjs';
import { adoptOf } from './adopt.mjs';
import { putOf } from './define-place.mjs';
import { askAside } from './free-place.mjs';
import { makeOf } from './make.mjs';
import { requestOf } from './souls-god.mjs';
import { reparentOps } from './state.mjs';
import { movedInto, saysThrough, THROUGH_FIX, withKeepsOpen } from './through.mjs';

const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), id = (n) => [SCOPE, n], text = (n) => `${'4d'.repeat(16)}-${n}`;
const Q = 2 ** 30, BUILDING = 5, TURN = [Q, 0, 0, 0], AT = [-1_000_000, 0, 2_000_000];

test('--through is one thing\'s word: on a place, a move by a point or a distance, a check, a line and what a define, a make or an adopt places', () => {
  const ops = (...words) => requestOf(words).req.ops;
  assert.deepEqual(ops('place', 'eden:trunk', '--in', text(2), '--at', '3,4', '--through').map((o) => [o.op, o.through]), [['place', true]]);
  assert.deepEqual(ops('check', 'move', text(3), '--at', '3,0,4', '--through').map((o) => [o.op, o.through]), [['move', true]]);
  assert.equal(ops('place', 'eden:trunk', '--in', text(2), '--at', '3,4')[0].through, undefined);
  assert.equal(requestOf(['place', 'eden:trunk', '--in', text(2), '--at', '3,4', '--through']).exact, true, 'it stands there or not at all');
  assert.equal(requestOf(['move', text(3), '--by', '1,0', '--through']).req.world.through, true);
  assert.equal(ops('batch', JSON.stringify([{ op: 'place', name: 1, kind: 'eden:trunk', in: text(2), at: [3, 0, 4], through: true }]))[0].through, true);
  assert.throws(() => requestOf(['place', 'eden:trunk', '--each', 'eden:oak', '--beside', '1', '--through']), /--through is one thing's/);
  assert.deepEqual(putOf(['--place', '--at', '3,4', '--through']), { at: [3, 4], through: true });
  assert.throws(() => putOf(['--instead', text(3), '--through']));
  assert.equal(makeOf(['--name', 'mine:trunk', '--like', 'eden:oak', '--place', '--at', '3,4', '--through']).place.through, true);
  assert.throws(() => makeOf(['--name', 'mine:trunk', '--like', 'eden:oak', '--through']), /--through go with --place/);
  assert.equal(adoptOf(['hull.glb', '--name', 'mine:hull', '--place', '--at', '3,4', '--through']).place.through, true);
});

const answerFrame = (kind, field) => encode(new Map([[1, 7], [2, new Map([[3, kind], ...(field ? [[10, new Map(field)]] : [])])]]));

test('the refusal\'s fact: it may be meant so, and where the thing is in the building whose floor it stands on', () => {
  const spot = [[7, 1], [8, id(BUILDING)], [9, AT]];
  assert.deepEqual(answerMeant(2, answerFrame(2, [[11, 1]])), { op: 1 });
  assert.deepEqual(answerMeant(2, answerFrame(2, [...spot, [11, 1]])), { op: 1 }, 'a free spot beside it is no building');
  assert.deepEqual(answerMeant(2, answerFrame(2, [...spot, [10, TURN]])), { op: 1, into: { in: text(BUILDING), atUm: AT, turn: TURN } }, 'as the world says it once the word is there: without 11');
  assert.deepEqual([answerFree(2, answerFrame(2, [...spot, [11, 1]]))?.op, answerFree(2, answerFrame(2, [...spot, [10, TURN], [11, 1]]))], [1, null], 'nor is that place a free spot');
  for (const f of [null, spot, [[11, -1]]]) assert.equal(answerMeant(2, answerFrame(2, f)), null);
  assert.equal(answerMeant(1, answerFrame(1, [[11, 1]])), null);
});

/** A creator's daemon on a small world: the ground 2, a bench 3 and a house 5 on it. `answers`: the world's, in turn, each
 *  `[answer, the receipt's field 10]`; `old`: a kit that leaves the word out. Gives `ask` and what was `sent`. */
function world(t, answers, { old = false } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'souls-through-')), records = new Map(), sent = [], editsWaiting = new Map(), state = { sequence: 0 };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const node = (n, kind, { at, fields = [], kids = [] } = {}) => put(new Map([[1, id(n)], [2, `${kind}@1220aa`], [3, id(n === 2 ? 1 : 2)], ...(fields.length ? [[6, new Map(fields)]] : []), ...(at ? [[7, new Map([[2, at.map((v) => v * 1_000_000)], [3, TURN]])]] : []), ...(kids.length ? [[10, kids]] : [])]));
  const flat = [0, 0, new Uint8Array(100), new Uint8Array(16)], ground = node(2, 'eden:ground', { fields: [[24, 32_000], [25, [flat]]], kids: [node(3, 'eden:bench', { at: [4, 0, 4] }), node(BUILDING, 'eden:house', { at: [20, 0, 20] })] });
  const root = Buffer.from(put(new Map([[1, id(1)], [2, 'souls:place@1220dd'], [10, [ground]]]))).toString('hex');
  bind({
    ageAfter: async () => 0, closing: (a, more) => ({ ...a, ...(more ? more(new Map()) : {}) }), copy: { roots: () => JSON.stringify({ local: root }), record: (h) => records.get(h) ?? null }, creatorTrace: { add() {} }, editsWaiting, heldKinds: () => ({}), home, INTENT_MOST: 4096, note() {}, queued: [], save() {},
    scope: '', seat: { world: 'local', grant: { actor: 'creator', counter: 1 } }, state, unhex: () => new Uint8Array(),
    send: (_bytes, sequence) => queueMicrotask(() => { const [a, field] = answers.shift(); editsWaiting.get(sequence)({ kind: 'answer', sequence, ...a }, a.answer === 1 ? new Map([[2, new Map([[3, 1], ...(field ? [[10, new Map(field)]] : [])])]]) : null); }),
    wire: { editCheck: () => '{"ok":true}', wireEdit: (_s, _c, _r, _n, _v, batch) => { const b = JSON.parse(batch); sent.push(b); return encode(new Map([[4, new Map([[1, []], ...(b.through && !old ? [[12, b.through]] : [])])]])); }, definedKinds: () => '{}' }, daemon: { copyVersion: '00', signedIn: true },
  });
  return { ask: (ops) => creatorOp({ op: 'edit', ...(Array.isArray(ops) ? { ops } : { world: ops }) }), sent, state };
}
const trunk = (more = {}) => ({ op: 'place', name: 1, kind: 'eden:trunk@1220ab', in: text(2), at: [19_000, 0, 22_000], through: true, ...more });
const refused = (more) => [{ answer: 2, reason: 'edit.overlaps-thing', op: 0, detail: 'it would stand through a house', ...more }];

test('the batch says which operations are meant so, by their places; one that is not is refused with the word that would do it', async (t) => {
  const w = world(t, [[{ answer: 1, names: { 1: text(9) } }], refused({ meant: { op: 0 } }), refused(), [{ answer: 1, names: {} }]]);
  assert.equal((await w.ask([trunk({ name: 7, through: undefined, at: [0, 0, 0] }), trunk()])).ok, true);
  assert.deepEqual([w.sent[0].through, w.sent[0].ops.map((o) => 'through' in o)], [[1], [false, false]]);
  const no = await w.ask([trunk({ through: undefined })]);
  assert.deepEqual([Array.isArray(w.sent[1]), no.code, no.fix], [true, 'edit.overlaps-thing', THROUGH_FIX]);
  assert.equal((await w.ask([trunk({ through: undefined })])).fix, undefined, 'nothing goes through a build');
  const by = await w.ask({ verb: 'move', refs: [text(3)], by: '1,0', through: true });
  assert.deepEqual([by.ok, w.sent.at(-1).through, w.sent.at(-1).ops.map((o) => o.op)], [true, [0], ['move']], JSON.stringify(by));
});

test('what stands on a building\'s floor is put into that building, at the same spot, once, and the answer says so', async (t) => {
  const into = { in: text(BUILDING), atUm: AT, turn: [Q / 2, 0, Q / 2, 0] }, again = refused({ meant: { op: 0, into } });
  const w = world(t, [again, [{ answer: 1, names: { 1: text(9) } }], again, again]);
  const a = await w.ask([trunk({ yaw: 90_000 })]);
  const [op] = w.sent[1].ops;
  assert.deepEqual([op.in, op.at, op.orientation, op.yaw, w.sent[1].through], [text(BUILDING), AT, into.turn, undefined, [0]]);
  assert.deepEqual([a.ok, a.housed.map((h) => [h.id, h.in])], [true, [[text(9), text(BUILDING)]]]);
  const no = await w.ask([trunk()]);
  assert.deepEqual([no.ok, w.sent.length], [false, 4], 'the second refusal stands');
  // a thing that is there already gets a new id by it: the command does that (movedInto), a batch is told how
  const m = world(t, [again]), moved = await m.ask([{ op: 'move', node: text(3), at: [19_000, 0, 22_000], through: true }]);
  assert.match(moved.fix, new RegExp(`god move ${text(3)} --in ${text(BUILDING)} --at -1,0,2 --yaw 90deg --through$`));
  // and that command keeps the word on its way: the thing is placed again with it
  const [mv] = requestOf(moved.fix.split(' god ')[1].split(' ')).req.ops, still = { at: [0, 0, 0], orientation: TURN };
  const nodes = [{ id: text(2), kind: 'eden:ground', parent: null }, { id: text(3), kind: 'eden:bench', parent: text(2), pose: still }, { id: text(BUILDING), kind: 'eden:house', parent: text(2), pose: still }];
  assert.deepEqual(reparentOps({ ...mv, into: mv.in }, { nodes }).ops.map((o) => [o.op, o.in, o.through, o.yaw]), [['remove', undefined, undefined, undefined], ['place', text(BUILDING), true, 90_000]]);
  const req = { op: 'edit', ops: [{ op: 'move', node: text(3), through: true }] }, its = { op: 'move', node: text(3), into: text(BUILDING), atUm: AT, orientation: into.turn };
  assert.deepEqual([movedInto(req, moved), movedInto({ op: 'edit', world: { verb: 'move', refs: [text(3)], by: '1,0', through: true } }, moved)], [its, its]);
  assert.deepEqual([movedInto({ op: 'edit', ops: [{ op: 'move', node: text(3) }] }, moved), movedInto({ op: 'edit', world: { verb: 'move', refs: [text(3)], by: '1,0' } }, moved), movedInto(req, { ok: true })], [null, null, null]);
});

test('a way it shuts off is no refusal: the answer has the spot that keeps it open, as a command', async (t) => {
  const field = [[7, 0], [9, [18_500_000, 1_000, 22_000_000]]];
  assert.deepEqual(keepsOpen(new Map([[2, new Map([[3, 1], [10, new Map(field)]])]])), { op: 0, atUm: [18_500_000, 1_000, 22_000_000] });
  const w = world(t, [[{ answer: 1, names: { 1: text(9) } }, field], [{ answer: 1, names: { 1: text(9) } }]]), a = await w.ask([trunk()]);
  assert.match(withKeepsOpen(a, 'c-1').keeps_open[0].fix, new RegExp(`god move ${text(9)} --at 18.5,22 --through --creator c-1$`));
  assert.equal((await w.ask([trunk()])).keeps_open, undefined);
});

test('an older kit and an older world say that they cannot, and nothing goes without the word', async (t) => {
  const kit = world(t, [], { old: true }), a = await kit.ask([trunk()]);
  assert.deepEqual([a.ok, a.code, a.sent, kit.state.sequence], [false, 'edit.through-unavailable', false, 0]);
  assert.equal(saysThrough(new Uint8Array([0xff])), false);
  const w = world(t, [[NO_THROUGH]]);
  assert.equal((await w.ask([trunk()])).code, 'edit.cannot-through');
});

test('it never steps aside; one that does step aside, where it may be meant, names the word', async () => {
  const no = { ok: false, code: 'edit.overlaps-thing', op: 0, detail: 'taken', fix: THROUGH_FIX, aside: { op: 0, from: [3000, 0, 4000], to: [3420, 0, 4000], by_mm: 420 } };
  const run = async (ops, answers) => { const sent = []; return { a: await askAside(async (r) => { sent.push(r); return answers.shift(); }, { op: 'edit', ops }), sent }; };
  const op = { op: 'place', name: 1, kind: 'eden:trunk', in: text(2), at: [3000, 0, 4000] };
  const meant = await run([{ ...op, through: true }], [no]);
  assert.deepEqual([meant.sent.length, meant.sent[0].aside, meant.a.ok], [1, undefined, false]);
  assert.match((await run([op], [no, { ok: true }])).a.says, /\(--exact refuses instead; --through puts it there, through what is there\)$/);
});
