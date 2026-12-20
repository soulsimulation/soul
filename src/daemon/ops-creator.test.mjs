// A creator's edit the world refuses, as the daemon answers it and `apply-batch` prints it (soulsimulation/soulsimulation#8001).
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sendPlan } from '../creator/named.mjs';
import { bind, creatorOp, keptEdits } from './ops-creator.mjs';

test('souls#8001: the world\'s own words for a refused edit reach the creator, and each refused op of a plan', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-refused-edit-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const editsWaiting = new Map(), detail = 'the edit\'s place 1 would stand through the table';
  let said = { answer: 2, reason: 'edit.overlaps-thing', op: 0, detail };
  bind({
    ageAfter: async () => 0, closing: (a) => a, copy: null, creatorTrace: { add() {} }, editsWaiting, home, INTENT_MOST: 1024, note() {}, queued: [], save() {},
    scope: '', seat: { world: 'local', grant: { actor: 'creator', counter: 1 } }, state: { sequence: 0 }, unhex: () => new Uint8Array(),
    // The world's answer, as the daemon gives an edit's waiter the frame it read.
    send: (_bytes, sequence) => queueMicrotask(() => editsWaiting.get(sequence)({ kind: 'answer', sequence, ...said })),
    wire: { editCheck: () => '{"ok":true}', wireEdit: () => new Uint8Array(8) },
    daemon: { copyVersion: '00', signedIn: true },
  });
  const ops = [{ op: 'set', node: 'a-1', field: 4, value: 1 }];
  const a = await creatorOp({ op: 'edit', ops });
  assert.deepEqual([a.ok, a.code, a.op, a.detail], [false, 'edit.overlaps-thing', 0, detail]);
  const plan = [{ i: 0, op: 'about', node: 'a', status: 'ready', ops }];
  await sendPlan(plan, creatorOp);
  assert.deepEqual([plan[0].status, plan[0].code, plan[0].detail], ['refused', 'edit.overlaps-thing', detail]);
  // A refusal with no words of its own says none.
  said = { answer: 2, reason: 'edit.stale' };
  assert.equal('detail' in await creatorOp({ op: 'edit', ops }), false);
});

test('soulsimulation/soulsimulation#8271: a check-only edit is asked by its own intent, answered as the world answers it, and kept out of the edits undone', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-check-edit-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const editsWaiting = new Map(), made = [], state = { sequence: 0 };
  let said = { answer: 1, names: { 1: 'n-1' } };
  const wire = {
    editCheck: () => '{"ok":true}',
    wireEdit: (...a) => { made.push(['edit', a.at(-1)]); return new Uint8Array(8); },
    wireEditCheck: (...a) => { made.push(['check', a.at(-1)]); return new Uint8Array(8); },
  };
  bind({
    ageAfter: async () => 0, closing: (a) => a, copy: null, creatorTrace: { add() {} }, editsWaiting, home, INTENT_MOST: 1024, note() {}, queued: [], save() {},
    scope: '', seat: { world: 'local', grant: { actor: 'creator', counter: 1 } }, state, unhex: () => new Uint8Array(),
    send: (_bytes, sequence) => queueMicrotask(() => editsWaiting.get(sequence)({ kind: 'answer', sequence, ...said })),
    wire, daemon: { copyVersion: '00', signedIn: true },
  });
  const ops = [{ op: 'set', node: 'a-1', field: 4, value: 1 }];
  const a = await creatorOp({ op: 'edit', check: true, ops });
  assert.deepEqual([a.ok, a.checked, a.names], [true, true, { 1: 'n-1' }]);
  assert.deepEqual(made.map(([k]) => k), ['check'], 'asked by the check-only intent, never as an edit');
  assert.equal(state.edits, undefined, 'a check is no edit to undo');
  said = { answer: 2, reason: 'edit.overlaps-thing', op: 0, detail: 'through the table' };
  const no = await creatorOp({ op: 'edit', check: true, ops });
  assert.deepEqual([no.ok, no.code, no.detail], [false, 'edit.overlaps-thing', 'through the table']);
  // A kit without the check never sends one as an edit.
  delete wire.wireEditCheck;
  const old = await creatorOp({ op: 'edit', check: true, ops });
  assert.deepEqual([old.ok, old.code, old.sent], [false, 'edit.check-unavailable', false]);
  assert.deepEqual(made.map(([k]) => k), ['check', 'check'], 'nothing sent');
});

test('soulsimulation/soulsimulation#8862: an undo says what it took back, from the edits the world keeps; a world or a kit that cannot say leaves the answer as it was', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-kept-edits-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const editsWaiting = new Map(), asked = [], state = { sequence: 0 }, S = '1a'.repeat(16);
  const mug = { did: 'placed', id: `${S}-7`, kind: 'eden:coffee_mug', in: `${S}-4`, in_kind: 'eden:chest', closed: true };
  // entry 11 is the undo's, 14 one the creator's page undid since
  const kept = { edits: [{ first: 14, at: 5, state: 'undone', turned: 9, things: [{ ...mug, kind: 'eden:bench' }] }, { first: 11, at: 4, state: 'undone', turned: 8, things: [mug] }], older: 0 };
  let answer = () => ({ kept }), entries = [11];
  const wire = { wireEditAsked: () => new Uint8Array(8), wireEditsKept: (...a) => { asked.push(a.at(-1)); return new Uint8Array(9); } };
  const grant = { actor: 'creator', counter: 1 };
  bind({
    ageAfter: async () => 0, closing: (a) => a, copy: { roots: () => '{}', record: () => null }, creatorTrace: { add() {} }, editsWaiting, home, INTENT_MOST: 1024, note() {}, queued: [], save() {},
    scope: '', seat: { world: 'local', grant }, state, unhex: () => new Uint8Array(),
    send: (bytes, sequence) => queueMicrotask(() => editsWaiting.get(sequence)(...(bytes.length === 9 ? [answer()] : [{ kind: 'answer', sequence, answer: 1 }, new Map([[2, new Map([[3, 1], [5, entries]])]])]))),
    wire, daemon: { copyVersion: '00', signedIn: true },
  });
  const a = await creatorOp({ op: 'undo' });
  assert.deepEqual([a.ok, a.undone, a.what, a.closed], [true, true, 'placed coffee mug in chest', true]);
  // soulsimulation/soulsimulation#8936: the newest is asked with no first (`{8: []}`); 0 would ask for those before edit 0
  assert.deepEqual([asked, state.edits], [[undefined], { done: [], undone: [] }], 'the question is no edit');
  assert.equal((await keptEdits(0)).length, 2);
  entries = [8]; // the page redid it, then: it is no longer undone by this undo
  const since = await creatorOp({ op: 'undo' });
  assert.deepEqual([since.undone, 'what' in since], [true, false], 'the general answer, never another edit');
  entries = [11];
  answer = () => ({ kept: null }); // a world before the question
  const old = await creatorOp({ op: 'undo' });
  assert.deepEqual([old.ok, old.undone, 'what' in old, await keptEdits(0)], [true, true, false, null]);
  grant.actor = 'soul';
  const n = asked.length;
  assert.deepEqual([await keptEdits(0), asked.length], [null, n], 'a Soul asks nothing');
  grant.actor = 'creator';
  delete wire.wireEditsKept;
  assert.deepEqual([(await creatorOp({ op: 'undo' })).undone, asked.length], [true, n]);
});

test('soulsimulation/soulsimulation#8881: with more edits left undone than one page holds, those redone since are read too', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-kept-pages-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  // 100 edits made at 1 to 100, undone at 201 to 300 (the newest first), the oldest 30 redone at 401 to 430. The world
  // tells the undone ones first, the next to redo at their head, then the rest, newest first.
  const undone = Array.from({ length: 70 }, (_, k) => ({ first: 1_270 - k, at: 31 + k, state: 'undone', turned: 270 - k, things: [] }));
  const redone = Array.from({ length: 30 }, (_, k) => ({ first: 1_430 - k, at: 30 - k, state: 'redone', turned: 430 - k, things: [] }));
  let all = [...undone, ...redone];
  const asked = [], editsWaiting = new Map();
  bind({
    editsWaiting, home, save() {}, scope: '', seat: { world: 'local', grant: { actor: 'creator', counter: 1 } }, state: { sequence: 0 }, unhex: () => new Uint8Array(),
    send: (bytes, sequence) => queueMicrotask(() => {
      const before = asked.at(-1), rest = all.slice(before === 'newest' ? 0 : all.findIndex((e) => e.first === before) + 1);
      editsWaiting.get(sequence)({ kept: { edits: rest.slice(0, 64), older: Math.max(0, rest.length - 64) } });
    }),
    wire: { wireEditsKept: (...a) => { asked.push(a.at(-1) === undefined ? 'newest' : Number(a.at(-1))); return new Uint8Array(9); } }, daemon: { copyVersion: '00', signedIn: true },
  });
  const told = await keptEdits(350); // between the undoing and the redoing
  assert.equal(told.filter((e) => e.state === 'redone').length, 30);
  assert.deepEqual(asked, ['newest', undone[63].first]);
  asked.length = 0;
  all = Array.from({ length: 100 }, (_, k) => ({ first: 100 - k, at: 100 - k, state: 'made', things: [] }));
  assert.equal((await keptEdits(90)).length, 64);
  assert.deepEqual(asked, ['newest'], 'one page when its last was made before that time');
});
