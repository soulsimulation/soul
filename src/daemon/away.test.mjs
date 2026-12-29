import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Wakes } from '../wake/wake.mjs';
import { Away } from './away.mjs';

function fixture(saved = {}, mode = { enabled: true, generation: 'g1' }) {
  const state = structuredClone(saved), wakes = new Wakes('me', { saved: state.wake });
  let barrier = mode, writes = 0;
  const a = new Away({ state, wakes, save: () => writes++, barrier: () => barrier, mail: () => [], now: () => 1000 });
  return { a, state, wakes, writes: () => writes, off: () => { barrier = { enabled: false, generation: 'g2' }; } };
}
const queued = f => f.wakes.merge([{ rule: 's1', why: 'meet for dinner', count: 1, at: 900 }]);
const claim = (f, ids) => f.a.op({ do: 'claim', generation: 'g1', turnId: 't1', wakeIds: ids });

test('snapshot is nonconsuming; claim persists and charges once, including after restart', () => {
  const f = fixture(); queued(f);
  const p = f.a.op({ do: 'snapshot' }).pending;
  assert.equal(p.length, 1); assert.equal(f.wakes.delivered.length, 0);
  assert.equal(claim(f, p.map(x => x.wakeId)).ok, true);
  assert.equal(claim(f, p.map(x => x.wakeId)).ok, true);
  assert.equal(f.wakes.delivered.length, 1); assert.ok(f.writes() > 0);
  const g = fixture(f.state);
  assert.equal(claim(g, p.map(x => x.wakeId)).ok, true);
  assert.equal(g.wakes.delivered.length, 1);
});

test('partial confirmation and release retain unhandled work and later arrivals', () => {
  const f = fixture(); queued(f);
  const id = f.a.op({ do: 'snapshot' }).pending[0].wakeId; claim(f, [id]);
  queued(f);
  assert.equal(f.a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: [id] }).ok, true);
  f.a.op({ do: 'release', generation: 'g1', turnId: 't1' });
  const pending = f.a.op({ do: 'snapshot' }).pending;
  assert.equal(pending.length, 1); assert.notEqual(pending[0].wakeId, id);
});

test('an owner message a turn answered and then confirmed is recorded as handled, one it only claimed is not', () => {
  const mail = [{ id: 'm_1', at: 0 }, { id: 'm_2', at: 0 }], a = new Away({ state: {}, wakes: new Wakes('me', {}), save: () => {}, barrier: () => ({ enabled: true, generation: 'g1' }), mail: () => mail, now: () => 1000 });
  a.op({ do: 'claim', generation: 'g1', turnId: 't1', wakeIds: ['m_1', 'm_2'] });
  mail.shift(); // `ack` closes it
  a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: ['m_1'], outcome: 'answered' });
  a.op({ do: 'release', generation: 'g1', turnId: 't1' });
  assert.deepEqual(a.op({ do: 'snapshot' }).outcomes.map((o) => [o.wakeId, o.turnId, o.event, o.outcome]), [['m_1', 't1', 'completed', 'answered']]);
});

test('a wake an Away turn confirms has been taken, one it releases has not', () => {
  const took = [], wakes = new Wakes('me', { took: (rules) => took.push(...rules) });
  const a = new Away({ state: {}, wakes, save: () => {}, barrier: () => ({ enabled: true, generation: 'g1' }), mail: () => [], now: () => 1000 });
  wakes.merge(['s1', 's2'].map((rule) => ({ rule, why: 'x', count: 1, at: 900 })));
  const ids = a.op({ do: 'snapshot' }).pending.map((x) => x.wakeId);
  a.op({ do: 'claim', generation: 'g1', turnId: 't1', wakeIds: ids });
  assert.deepEqual(took, []);
  a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: [ids[0]] });
  a.op({ do: 'release', generation: 'g1', turnId: 't1' });
  assert.deepEqual([took, wakes.queue.map((w) => w.rule)], [['s1'], ['s2']]);
});

test('presence revokes a turn; the durable off barrier is consulted without mode IPC', () => {
  const f = fixture(); queued(f);
  claim(f, f.a.op({ do: 'snapshot' }).pending.map(x => x.wakeId));
  assert.equal(f.a.authorize({ turnId: 't1', generation: 'g1' }), true);
  f.a.presence({ do: 'claim', sessionId: 'owner' });
  assert.throws(() => f.a.authorize({ turnId: 't1', generation: 'g1' }), { code: 'away-owner-present' });
  f.a.presence({ do: 'release', sessionId: 'owner' });
  assert.throws(() => f.a.authorize({ turnId: 't1', generation: 'g1' }), { code: 'away-claim-missing' });
  f.off();
  assert.equal(f.a.authorize(null, true), true, 'off stops unattended turns, not the owner\'s reflexes or scheduled acts');
  assert.equal(f.a.authorize(null), true, 'direct owner commands remain available');
});

test('confirmed, released and cancelled outcomes are explicit; action evidence must belong to the turn', () => {
  const f = fixture(); queued(f);
  const wakeId = f.a.snapshot().pending[0].wakeId; claim(f, [wakeId]);
  assert.throws(() => f.a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: [wakeId], receipt: 9 }), { code: 'away-receipt-not-owned' });
  f.a.sent({ turnId: 't1', generation: 'g1' }, 9, ['walk']);
  f.a.received(9, { phase: 'accepted' });
  f.a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: [wakeId], receipt: 9 });
  assert.equal(f.a.snapshot().outcomes[0].receipt.phase, 'accepted');
  f.a.received(9, { phase: 'done' });
  assert.equal(f.a.snapshot().outcomes[0].receipt.phase, 'done');
  f.a.op({ do: 'release', generation: 'g1', turnId: 't1' }); queued(f);
  const next = f.a.snapshot().pending[0].wakeId;
  f.a.op({ do: 'claim', generation: 'g1', turnId: 't2', wakeIds: [next] });
  f.a.cancel('s1', 'cancelled by owner');
  assert.equal(f.a.snapshot().pending.length, 0);
  assert.equal(f.a.snapshot().outcomes.at(-1).event, 'cancelled');
  assert.throws(() => f.a.authorize({ turnId: 't2', generation: 'g1' }), { code: 'away-claim-missing' });
});

test('kept inbox is durable with its people wake; handled replay stays gone while later arrivals stay queued', async () => {
  const { KeptInbox } = await import('./inbox.mjs');
  const state = {}, wakes = new Wakes('me'); let saved;
  const save = () => { state.wake = wakes.snapshot(); saved = structuredClone(state); };
  const inbox = new KeptInbox({ state, save, now: () => 5000, wake: inboxIds => wakes.merge([{ rule: 'kept-inbox', why: 'words', at: 1000, count: 1, inboxIds, priority: 'people' }]) });
  const barrier = () => ({ enabled: true, generation: 'g1', delivered: [1000] });
  const a = new Away({ state, wakes, save, inbox, barrier, mail: () => [], now: () => 5000 });
  const frame = id => ({ version: 1, items: [{ id, speaker: 'Ada', kind: 'whisper', words: 'old words', saidAt: 1000, untrusted: true }], losses: { overflow: 0, expired: 0 }, lossId: 'zero', coverage: { complete: false } });
  inbox.receive(frame('one'), () => { assert.equal(saved.wake.queue[0].inboxIds[0], 'one'); });
  const id = a.snapshot().pending[0].wakeId;
  a.op({ do: 'claim', generation: 'g1', turnId: 't', wakeIds: [id] });
  const b = a.brief({ generation: 'g1', turnId: 't' });
  assert.equal(b.inbox.items[0].ageMs, 4000); assert.equal(b.inbox.items[0].untrusted, true);
  assert.equal(b.budget.hourLeft, 3); assert.equal(b.ownerBudget.hourLeft, 3);
  inbox.receive(frame('two'), () => {});
  inbox.handedKept(b.inbox.items, () => false); // shown whole, as the client does for the turn's brief
  a.op({ do: 'confirm', generation: 'g1', turnId: 't', wakeIds: [id] });
  inbox.receive(frame('one'), () => {});
  assert.deepEqual(inbox.view().items.map(i => i.id), ['two']);
  assert.deepEqual(saved.inbox.items.map(i => i.id), ['two']);
  assert.equal(a.snapshot().pending.length, 1);
});

test('owner off releases a persisted claim before delivering; with away off the owner reader is charged as without away', () => {
  const f = fixture(); queued(f);
  claim(f, f.a.snapshot().pending.map(w => w.wakeId));
  f.off();
  assert.equal(f.a.ownerWakes().length, 1);
  assert.equal(f.wakes.delivered.length, 2, 'handed again is charged again, as any re-handed wake');
  f.a.ownerConfirm();
  assert.equal(f.wakes.held.length, 0);
  const writes = f.writes();
  f.a.ownerConfirm();
  assert.equal(f.writes(), writes, 'nothing held, nothing confirmed: a read writes nothing (souls#6642)');
});

test('owner presence and away off stop only unattended turns: reflexes and scheduled acts run in every mode', () => {
  // The last mode is what the daemon's barrier reads from an unreadable away file.
  for (const mode of [null, { enabled: true, generation: 'g1' }, { enabled: false, generation: 'g1' }, { enabled: false, generation: null }]) {
    const f = fixture({}, mode);
    f.a.presence({ do: 'claim', sessionId: 'owner' });
    assert.equal(f.a.present(), true);
    assert.equal(f.a.authorize(null, true), true, `automatic sends run with presence held, mode ${JSON.stringify(mode)}`);
    assert.equal(f.a.authorize(null), true, 'direct owner commands run');
  }
  const viaOp = fixture({}, null);
  viaOp.a.op({ do: 'mode', enabled: false, generation: 'g1' });
  assert.equal(viaOp.a.authorize(null, true), true, 'off through the mode operation keeps automatic sends');
  const f = fixture(); queued(f);
  claim(f, f.a.snapshot().pending.map(w => w.wakeId));
  f.a.presence({ do: 'claim', sessionId: 'owner' });
  assert.throws(() => f.a.authorize({ turnId: 't1', generation: 'g1' }), { code: 'away-owner-present' });
  assert.throws(() => f.a.op({ do: 'claim', generation: 'g1', turnId: 't2', wakeIds: [] }), { code: 'away-owner-present' });
});

test('K29: an owner reader is charged whether or not away is on; with an owner message open it is free', () => {
  for (const mode of [null, { enabled: true, generation: 'g1' }]) {
    const f = fixture({}, mode); queued(f);
    f.a.presence({ do: 'claim', sessionId: 'owner' });
    assert.equal(f.a.ownerWakes().length, 1);
    assert.equal(f.wakes.delivered.length, 1, `mode ${JSON.stringify(mode)}`);
  }
  const state = {}, wakes = new Wakes('me', {});
  const a = new Away({ state, wakes, save: () => {}, barrier: () => null, mail: () => [{ id: 'm1', text: 'hi', at: 1 }], now: () => 1000 });
  wakes.merge([{ rule: 's1', why: 'meet for dinner', count: 1, at: 900 }]);
  assert.equal(a.ownerWakes().length, 1);
  assert.equal(wakes.delivered.length, 0, 'a delivery while an owner message is open is free');
});

test('souls#6643: Away\'s claim honours a rule\'s cooldown: a firing in it is not eligible nor claimed, and is claimed at its end', () => {
  const MIN = 60_000;
  let t = 1000;
  const state = {}, wakes = new Wakes('me');
  const a = new Away({ state, wakes, save: () => {}, barrier: () => ({ enabled: true, generation: 'g1' }), mail: () => [], now: () => t });
  const r = wakes.add({ when: { event: 'eden:wave' }, every: '30m' }, t);
  const fire = () => wakes.merge([{ rule: r.id, why: 'a wave', count: 1, at: t }]);
  const turn = (turnId) => {
    const pending = a.op({ do: 'snapshot' }).pending;
    return { pending, got: a.op({ do: 'claim', generation: 'g1', turnId, wakeIds: pending.map(x => x.wakeId) }).pending };
  };
  fire();
  assert.equal(turn('t1').got.length, 1);
  a.op({ do: 'confirm', generation: 'g1', turnId: 't1', wakeIds: a.data.claims.t1.wakes.map(w => w.wakeId) });
  a.op({ do: 'release', generation: 'g1', turnId: 't1' });
  assert.equal(r.handedAt, 1000);
  // Fired again 5 minutes on: listed, not eligible, and a claim naming it takes nothing and charges nothing.
  t += 5 * MIN; fire();
  const cooling = turn('t2');
  assert.deepEqual(cooling.pending.map(w => w.eligible), [false]);
  assert.deepEqual(cooling.got, []);
  assert.equal(wakes.delivered.length, 1);
  assert.equal(a.op({ do: 'snapshot' }).nextAt, 1000 + 30 * MIN);
  // At the cooldown's end it is claimed, as one entry.
  t = 1000 + 30 * MIN;
  const ended = turn('t3');
  assert.deepEqual(ended.pending.map(w => w.eligible), [true]);
  assert.equal(ended.got.length, 1);
  assert.equal(wakes.delivered.length, 2);
  // A claim released unhandled is not taken: its wake is eligible again at once, not after another cooldown.
  a.op({ do: 'release', generation: 'g1', turnId: 't3' });
  assert.equal(turn('t4').got.length, 1);
});

test('souls#7405, soulsimulation#9773: a kept-inbox wake next handed is taken at once; its words are done with at the next command after they were shown, not before', async () => {
  const { KeptInbox } = await import('./inbox.mjs');
  const state = {}, wakes = new Wakes('me');
  const save = () => { state.wake = wakes.snapshot(); };
  const inbox = new KeptInbox({ state, save, now: () => 5000, wake: inboxIds => wakes.merge([{ rule: 'kept-inbox', why: 'words', at: 1000, count: 1, inboxIds, priority: 'people' }]) });
  const a = new Away({ state, wakes, save, inbox, barrier: () => ({ enabled: false }), mail: () => [], now: () => 5000 });
  inbox.receive({ version: 1, items: [{ id: 'one', speaker: 'Ada', kind: 'whisper', words: 'hello', saidAt: 1000, untrusted: true }], losses: { overflow: 0, expired: 0 }, lossId: 'zero', coverage: { complete: false } }, () => {});
  const handed = a.ownerWakes();
  assert.equal(handed.length, 1);
  assert.equal(wakes.taken(handed.map(w => w.wakeId)), 1);
  assert.equal(wakes.held.length, 0);
  a.ownerConfirm();
  assert.deepEqual(inbox.view().items.map(i => i.id), ['one'], 'the wake alone was handed');
  inbox.handedKept(inbox.view().items, () => false); wakes.inboxShown(['one']);
  assert.deepEqual(inbox.view().items.map(i => i.id), ['one'], 'the turn still reads the words');
  a.ownerConfirm();
  assert.deepEqual(inbox.view().items, []);
});

test('soulsimulation#9773: kept words an unattended turn confirms and was not shown whole stay, and wake once more, not for ever', async () => {
  const { KeptInbox } = await import('./inbox.mjs');
  const state = {}, wakes = new Wakes('me'), save = () => { state.wake = wakes.snapshot(); };
  const inbox = new KeptInbox({ state, save, now: () => 5000, wake: inboxIds => wakes.merge([{ rule: 'kept-inbox', why: 'words', at: 1000, count: 1, inboxIds, priority: 'people' }]) });
  const a = new Away({ state, wakes, save, inbox, barrier: () => ({ enabled: true, generation: 'g1' }), mail: () => [], now: () => 5000 });
  const item = id => ({ id, speaker: 'Ada', kind: 'whisper', words: `words ${id}`, saidAt: 1000, untrusted: true });
  inbox.receive({ version: 1, items: [item('one'), item('two')], losses: { overflow: 0, expired: 0 }, lossId: 'zero', coverage: { complete: true } }, () => {});
  /** A turn that takes what waits, is shown `shown` whole, and confirms: the kept words left, and the wakes. */
  const turn = (turnId, shown) => {
    const wakeIds = a.snapshot().pending.map(w => w.wakeId);
    a.op({ do: 'claim', generation: 'g1', turnId, wakeIds });
    inbox.handedKept(shown.map(id => ({ id })), () => false);
    a.op({ do: 'confirm', generation: 'g1', turnId, wakeIds }); a.op({ do: 'release', generation: 'g1', turnId });
    return [inbox.view().items.map(i => i.id), wakes.queue.map(w => w.inboxIds)];
  };
  assert.deepEqual(turn('t1', ['one']), [['two'], [['two']]]);
  assert.deepEqual(turn('t2', []), [['two'], []], 'kept, and no third wake');
  assert.deepEqual(Object.keys(inbox.view().items[0]).filter(k => ['shown', 'again', 'twice'].includes(k)), []);
});

test('soulsimulation/soulsimulation#9897: a hold by a row nobody can read is told to the owner once, also when it is over', () => {
  const mode = (costHeld, enabled = true) => ({ enabled, generation: 'g1', costHeld });
  const f = fixture({}, mode({ since: 500, until: 5000 }));
  assert.match(f.a.heldNews(), /^Tell your owner: Away starts no turn until 1970-01-01T00:00:05\.000Z, for owner messages too\. .*cut off.*could be passed\. Away starts again by itself then, or sooner .*`away cost off`/);
  assert.equal(f.a.heldNews(), null);
  assert.equal(fixture(f.state, mode({ since: 500, until: 5000 })).a.heldNews(), null, 'nor after a restart');
  assert.match(fixture(f.state, mode({ since: 100, until: 900 })).a.heldNews(), /^Tell your owner: Away started no turn from 1970-01-01T00:00:00\.100Z to 1970-01-01T00:00:00\.900Z.*could have been passed\.$/);
  assert.equal(fixture({}, mode({ since: 500, until: 5000 }, false)).a.heldNews(), null, 'Away is off');
  assert.equal(fixture({}, mode(undefined)).a.heldNews(), null);
});
