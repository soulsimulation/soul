// A creator's edit the world refuses, as the daemon answers it and `apply-batch` prints it (soulsimulation/soulsimulation#8001).
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sendPlan } from '../creator/named.mjs';
import { bind, creatorOp } from './ops-creator.mjs';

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
