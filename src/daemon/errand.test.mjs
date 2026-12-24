// soulsimulation/soulsimulation#10194: the end of an act sent while the plan was paused, as `next` hands it: once, and
// only while the plan still waits for the agent's word (the real world: ../cli/next-act-end.world.test.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { OVERDUE_MS } from '../schedule/plan.mjs';
import { DECIDE, Errand } from './errand.mjs';
import { NextQueue } from './next-queue.mjs';
import { lineOf } from './stream-lines.mjs';

/** A Soul whose plan `m_1` paused: `ends` is an act's final answer, as daemon.mjs queues it; `again` a new process. */
function soul({ status = 'paused' } = {}) {
  const w = { now: 1000, plan: { id: 'p1', status, step: 1, steps: [{ text: 'wait 1m' }, { text: 'wait 39m' }], paused: status === 'paused' ? { what: 'owner' } : null }, closed: new Map(), state: {}, queue: new NextQueue() };
  w.errand = new Errand(w.state, () => w.plan);
  w.sent = new Map(); // which message an act was sent for: this process's memory
  w.act = (sequence, id, o) => { w.sent.set(sequence, id ?? null); return w.errand.sent(sequence, id, w.now, o); };
  w.close = (id, how) => { w.closed.set(id, how); w.queue.closed(id, how); };
  w.ends = (sequence, answer = 1, reason) => {
    const e = { kind: 'answer', sequence, answer, ...(reason ? { reason } : {}) };
    w.errand.answered(e, w.now);
    const l = lineOf(e, { forOf: (s) => (w.sent.has(s) ? w.sent.get(s) : w.errand.forOf(s)), planAt: (s) => w.errand.planAt(s), closed: (id) => w.closed.get(id) ?? null });
    if (l && !(l.closed !== null && !l.plan)) w.queue.add(l, w.now);
  };
  w.next = () => { w.queue.settled((s) => w.errand.open(s)); return w.queue.hand(w.now, { start: true }); };
  w.again = () => { w.state = JSON.parse(JSON.stringify(w.state)); w.queue = new NextQueue(JSON.parse(JSON.stringify(w.queue.snapshot()))); w.errand = new Errand(w.state, () => w.plan); w.sent = new Map(); };
  return w;
}
const said = (lines) => lines.map((l) => [l.sequence, l.phase, l.closed, l.plan?.what ?? null]);

test('the end that closed the message is handed once, with the plan it leaves to decide on', () => {
  const w = soul();
  w.act(7, 'm_1'); w.close('m_1', 'done'); w.ends(7);
  const got = w.next();
  assert.deepEqual(said(got), [[7, 'done', 'done', 'owner']]);
  assert.deepEqual([got[0].try, got[0].plan.id, got[0].plan.on], [DECIDE, 'p1', 'wait 39m']);
  assert.deepEqual(w.next(), []);
  assert.equal(w.plan.status, 'paused', 'nothing here carries the plan on');
});

test('closed by a reply before the end, or after it while it waits: once each', () => {
  const w = soul();
  w.act(7, 'm_1'); w.close('m_1', 'replied'); w.ends(7);
  assert.deepEqual(said(w.next()), [[7, 'done', 'replied', 'owner']]);
  const v = soul();
  v.act(8, 'm_1'); v.ends(8, 2, 'seat-taken'); // refused at its start: the message stays open
  v.close('m_1', 'replied');
  const got = v.next();
  assert.deepEqual([said(got), got[0].try], [[[8, 'refused', 'replied', 'owner']], 'receipt 8']);
  assert.deepEqual(v.next(), []);
  const u = soul();
  u.act(9, 'm_1'); u.ends(9, 4, 'cancelled');
  assert.equal(u.next().length, 1); // read while the message was open: its close hands nothing more
  u.close('m_1', 'replied');
  assert.deepEqual(u.next(), []);
});

test('nothing to decide, no turn: no plan, a running one, `plan go` before the end or before it is read, an act waited for', () => {
  const none = soul(); none.plan = null;
  const running = soul({ status: 'running' });
  for (const w of [none, running]) { w.act(7, 'm_1'); w.close('m_1', 'done'); w.ends(7); assert.deepEqual(w.next(), []); assert.equal(w.state.errand, undefined); }
  const w = soul();
  w.act(7, 'm_1'); w.close('m_1', 'done'); w.ends(7);
  w.plan.status = 'running'; w.errand.settled(); // `plan go`
  assert.deepEqual(w.next(), []);
  w.plan.status = 'paused'; // by a later message: the old end is not its
  assert.deepEqual(w.next(), []);
  const v = soul();
  v.act(7, 'm_1', { waits: true }); v.close('m_1', 'done'); v.ends(7);
  assert.deepEqual(v.next(), [], '--wait: the turn read the end itself');
});

test('a newer act of the turn: only its end is handed', () => {
  const w = soul();
  w.act(7, 'm_1'); w.act(8, 'm_1');
  w.close('m_1', 'done'); w.ends(7, 4, 'claim-taken'); w.ends(8);
  assert.deepEqual(said(w.next()), [[8, 'done', 'done', 'owner']]);
  assert.deepEqual(w.next(), []);
});

test('while the message is open its act\'s end is handed as before; decided on, it says nothing of the plan', () => {
  const w = soul();
  w.act(7, 'm_1'); w.ends(7);
  w.plan.status = 'running'; w.errand.settled();
  const got = w.next();
  assert.deepEqual([said(got), got[0].try], [[[7, 'done', null, null]], undefined]);
});

test('a new process during the act, or with its end waiting: handed once', () => {
  const w = soul();
  w.act(7, 'm_1'); w.again(); w.ends(7);
  assert.deepEqual(said(w.next()), [[7, 'done', null, 'owner']], 'the message is still open: this process did not close it');
  const v = soul();
  v.act(7, 'm_1'); v.close('m_1', 'done'); v.ends(7); v.again();
  assert.deepEqual(said(v.next()), [[7, 'done', 'done', 'owner']]);
  v.again();
  assert.deepEqual(v.next(), []);
});

test('an end that never comes is handed as unknown once overdue, and a late one is not handed after it', () => {
  const w = soul(), over = () => w.errand.overdue(w.now, (id) => w.closed.get(id) ?? null);
  w.act(7, 'm_1');
  w.now += 60_000; w.errand.answered({ sequence: 7, answer: 3, left_ms: 300_000 }, w.now); // under way, five minutes at most
  w.now += OVERDUE_MS + 299_000;
  assert.equal(over(), null);
  w.now += 1000;
  w.again();
  const line = over();
  assert.deepEqual([line.phase, line.sequence, line.for, line.plan.what, line.try], ['unknown', 7, 'm_1', 'owner', DECIDE]);
  assert.equal(over(), null, 'once');
  w.closed.set('m_1', 'done'); w.ends(7);
  assert.deepEqual(w.next(), []);
  const v = soul();
  v.act(7, 'm_1'); v.ends(7); v.now += 2 * OVERDUE_MS;
  assert.equal(v.errand.overdue(v.now, () => null), null, 'it came');
});
