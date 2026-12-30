// soulsimulation/soulsimulation#8261: what an act's answer says of its length (`actEnd`, act-wait.mjs), with no world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { actEnd, putNear } from './act-wait.mjs';
import { requestOf } from './request.mjs';

// A short sit was answered "about 1800 s left": the world's 30-minute limit read as
// its length, so an agent told it sat for half an hour saw it stand after seconds. The answer gives the length the act
// will really last (the world's expected end, else the length its form repeats for), and the limit only as a limit.
test('#8261: a sit answered at once gives its own length, and the world\'s limit only as a limit', async () => {
  const at = (s) => new Date(Date.now() + s * 1000).toISOString();
  const ask = (accepted) => async (r) => (r.op === 'act-end-line' ? { ok: true, sequence: 7 }
    : { ok: true, receipt: { sequence: 7, answers: [{ answer: 'accepted', ...(typeof accepted === 'function' ? accepted() : accepted) }, ...(r.quiet ? [] : [{ answer: 'receipt' }])] }, ...(r.quiet ? { mail: [], listener: true } : {}) });
  const limit = { left_s: 1800, ends_by: at(1800) };
  // a sit whose form sits 45 s: about 45 s, the limit by its end
  const sit = await actEnd(ask(limit), { ok: true, sequence: 7, sent: true, lasts_s: 45 }, { early: true, sleep: async () => {} });
  assert.equal(sit.phase, 'running');
  assert.ok(Math.abs(sit.left_s - 45) <= 1, `its own length: ${sit.left_s}`);
  assert.doesNotMatch(sit.detail, /1800|1799/);
  assert.equal(sit.ends_by, limit.ends_by, 'the limit, as the latest it ends');
  // the world says nothing of its length: none is claimed, the limit is only a limit
  // (its deadline set as the world answers: one set before the first act's wait read 1798 s on a slow Windows runner)
  // it is waited for the first 20 s all the same: most such acts are done by then
  let went = Date.now();
  const began = went;
  const plain = await actEnd(ask(() => ({ left_s: 1800, ends_by: at(1800) })), { ok: true, sequence: 7, sent: true }, { early: true, now: () => went, sleep: async (ms) => { went += ms; } });
  assert.ok(went - began >= 20_000 && went - began < 21_000, `${went - began} ms`);
  assert.equal(plain.left_s, undefined, JSON.stringify(plain));
  assert.ok(Math.abs(plain.limit_s - 1800) <= 1);
  assert.match(plain.detail, /at the latest/);
  assert.doesNotMatch(plain.detail, /about 1[78]\d\d s/);
  // a sit that lasts 10 s is not answered early: it is waited for to its end, on a clock that moves as it sleeps (soul#316:
  // the real one spun a minute here)
  let t = Date.now();
  const short = await actEnd(ask(limit), { ok: true, sequence: 7, sent: true, lasts_s: 10 }, { early: true, now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal(short.phase, 'done');
});

// soulsimulation/soulsimulation#4932: with a listener open, `act board:<car> --wait` answered `ok` at once, on its way (the world
// gives a sit no length, only a limit of half an hour). It was read as "in it", and the car drove off without its riders.
test('#4932: an act that is over once the body sits is answered then, a listener open or not', async () => {
  const run = async (sent, places, ends = 30) => {
    let t = 0;
    const asked = [], ends_by = new Date(Date.now() + 1_800_000).toISOString();
    const ask = async (r) => {
      asked.push(r.op);
      if (r.op === 'act-end-line') return { ok: true, sequence: 7 };
      const answers = [{ answer: 'accepted', left_s: 1800, ends_by }, ...(t >= ends * 1000 ? [{ answer: 'receipt' }] : [])];
      return { ok: true, receipt: { sequence: 7, answers }, ...(r.quiet ? { mail: [], listener: true, ...(places ? { places } : {}) } : {}) };
    };
    const end = await actEnd(ask, { ok: true, sequence: 7, sent: true, ...sent }, { early: true, now: () => t, sleep: async (ms) => { t += ms; } });
    return { phase: end.phase, running: end.stillRunning, after: t, lines: asked.filter((op) => op === 'act-end-line').length };
  };
  assert.deepEqual(await run({}, true, 2.8), { phase: 'done', running: undefined, after: 2800, lines: 0 });
  // also one that takes longer than any other act is waited for (somebody stands in the door)
  assert.deepEqual(await run({}, true), { phase: 'done', running: undefined, after: 30_000, lines: 0 });
  // one that keeps something up for a time of its own is still answered at once
  assert.deepEqual(await run({ lasts_s: 45 }, true), { phase: 'running', running: true, after: 0, lines: 1 });
  assert.deepEqual(await run({}, false), { phase: 'running', running: true, after: 20_000, lines: 1 });
});

// The same act left running: from a seat far off (a walk of a minute and more, during which nothing else is heard), when the
// wait runs out and when the owner speaks. It never reads as if the Soul sat.
test('#4932: an act that ends once the body sits says "not in it yet" whenever it is left running', async () => {
  const run = async (places, near, { mailAt = Infinity } = {}) => {
    let t = 0;
    const ends_by = new Date(Date.now() + 1_800_000).toISOString();
    const ask = async (r) => (r.op === 'act-end-line' ? { ok: true, sequence: 7 } : { ok: true, receipt: { sequence: 7, answers: [{ answer: 'accepted', left_s: 1800, ends_by }] },
      ...(r.quiet ? { mail: t >= mailAt ? [{ id: 3, text: 'wait', at: ends_by }] : [], listener: true, near_m: near(t), at_m: [near(t), 0], ...(places ? { places } : {}) } : {}) });
    const end = await actEnd(ask, { ok: true, sequence: 7, sent: true }, { early: true, now: () => t, sleep: async (ms) => { t += ms; } });
    return { after: Math.round(t / 1000), ok: end.ok, phase: end.phase, seated: end.seated, says: end.detail.split(/[.;:] /).slice(0, 2).join(': ') };
  };
  const left = { ok: true, phase: 'running', seated: false };
  assert.deepEqual(await run(true, () => 50), { ...left, after: 0, says: 'you are not in it yet: on your way to it, 50 m from it' });
  assert.deepEqual(await run(true, () => 0.6), { ...left, after: 60, says: 'you are not in it yet: still running after 60 s, not done yet' });
  assert.deepEqual(await run(true, (t) => Math.max(2, 20 - t / 1000)), { ...left, after: 60, says: "you are not in it yet: don't report this done" });
  assert.deepEqual(await run(true, () => 6, { mailAt: 2000 }), { ...left, after: 2, says: 'you are not in it yet: a new message from your owner came while this act runs' });
  // any other act is as it was
  const walk = await run(false, () => 50);
  assert.deepEqual([walk.after, walk.seated, /^under way/.test(walk.says)], [20, undefined, true]);
});

// soulsimulation/soulsimulation#8396. The wait has a sequence, so a lost read
// cannot require another submission. A later detail read can lose less than that.
const timeout = () => { throw Object.assign(new Error('daemon-not-answering'), { code: 'daemon-not-answering' }); };
const known = { ok: true, sent: true, sequence: 8 };
const seen = (answer) => ({ ok: true, receipt: { sequence: 8, answers: [answer] } });

test('#8396 a quiet timeout keeps the sent sequence, even through leave', async () => {
  const { joinSteps } = await import('../together/join.mjs');
  const plan = { ok: true, leave: 'crew', word: 'carry', send: { op: 'carry', do: 'leave', crew: 'crew' }, world_run: true };
  const sent = [], reads = [];
  const wait = () => actEnd(async (r) => { reads.push(r); timeout(); }, known);
  const result = await joinSteps(async () => plan, { activity: 'crew', leave: true }, async (request) => {
    sent.push(request);
    return wait();
  });
  assert.deepEqual(sent, [plan.send]);
  assert.deepEqual(reads, [{ op: 'receipt', sequence: 8, quiet: true }]);
  assert.equal(result.left, false);
  assert.equal(result.pending, true);
  assert.equal(result.sequence, 8);
  assert.match(result.next, /receipt 8 --wait/);
  assert.equal(result.phase, 'sent');
  assert.equal(result.arrived, undefined);
});

test('#8396 a final detail timeout preserves the observed terminal answer', async () => {
  for (const answer of ['receipt', 'refused', 'unread', 'resolved']) {
    const end = answer === 'receipt' ? { answer } : { answer, reason: 'observed' };
    const requests = [];
    const result = await actEnd(async (r) => {
      requests.push(r);
      return r.quiet ? { ...seen(end), mail: [{ id: 'private' }], listener: true } : timeout();
    }, known);
    assert.deepEqual(requests.map(r => r.op), ['receipt', 'receipt']);
    assert.equal(result.phase, answer === 'receipt' ? 'done' : answer);
    assert.equal(result.ok, !['refused', 'unread'].includes(answer));
    assert.equal(result.reason, end.reason);
    assert.deepEqual(result.receipt, seen(end).receipt);
    assert.equal(result.mail, undefined);
    assert.equal(result.listener, undefined);
    assert.equal(result.sequence, 8);
    assert.equal(result.in_place, undefined);
    assert.equal(result.arrived, undefined);
  }
});

test('#8396 receipt wait retains a known end and a pending read stays pending', async () => {
  const done = await actEnd(async () => timeout(), seen({ answer: 'receipt' }));
  assert.equal(done.phase, 'done');
  assert.equal(done.sequence, 8);
  assert.deepEqual(done.receipt, seen({ answer: 'receipt' }).receipt);
  const pending = await actEnd(async (r) => r.quiet ? seen({ answer: 'accepted' }) : timeout(), known, { ms: 0 });
  assert.equal(pending.stillRunning, true);
  assert.equal(pending.sequence, 8);
  assert.equal(pending.phase, 'running');
  assert.match(pending.detail, /receipt 8 --wait/);
});

test('#8396 no sequence is guessed and unrelated failures stay visible', async () => {
  const unsent = { ok: false, code: 'daemon-not-answering' };
  assert.equal(await actEnd(timeout, unsent), unsent);
  await assert.rejects(actEnd(async () => { throw new Error('unrelated'); }, known), /unrelated/);
});

test('#8396 an explicit missing receipt is visible with its sequence', async () => {
  const missing = { ok: false, code: 'receipt-not-found', detail: 'unknown' };
  const result = await actEnd(async () => missing, known, { ms: 0 });
  assert.equal(result.ok, false);
  assert.equal(result.code, missing.code);
  assert.equal(result.sequence, 8);
  assert.equal(result.stillRunning, undefined);
});

test('#8396 pending steps stop before any dependent join, goal, leave or put', async () => {
  const { joinSteps, openSteps, roleSteps } = await import('../together/join.mjs');
  const { putFromAdmitted, ADMITTED_AT } = await import('../carry/carry.mjs');
  const list = { ok: true, crews: [{ id: 'c', with: [], holds: [] }] };
  const plan = { ok: true, activity: 'c', role: 'front', walk: { point: [0, 0] } };
  const put = { op: 'carry', kind: 'part', do: 'put', crew: 'c', into: 'b', slot: '5' };
  const refused = { ok: false, code: 'part.grip-out-of-reach', detail: ADMITTED_AT + ' x=12350 z=-4800 mm' };
  const runPut = (end) => {
    let reads = 0;
    return putFromAdmitted(refused, put, (r) => {
      if (r.do !== 'list') return end(r);
      return ++reads === 1 ? list : { ok: true, crews: [{ id: 'c', holds: [{ id: 'p' }] }] };
    });
  };
  const runOpen = (end) => openSteps(async () => list, { load: 'p', bay: 'b', slot: '5' }, end);
  const cases = [
    [(end) => joinSteps(async () => plan, {}, end), ['act', 'take', 'start']],
    [(end) => roleSteps(async () => null, {}, end, { ...plan, from: { act: ['exit'] }, act: ['enter'] }), ['act']],
    [runOpen, ['grip', 'open', 'take', 'goal']],
    [runOpen, ['grip', 'open', 'take', 'goal', 'leave']],
    [runPut, ['to', 'put']],
    [runPut, ['to', 'put', 'set-down']],
  ];
  for (const [run, steps] of cases) {
    for (const missing of [false, true]) for (let i = 0; i < steps.length; i++) {
      const sent = [];
      const result = await run(async (r) => {
        const step = r.step ?? r.do ?? r.op;
        sent.push(step);
        if (sent.length === i + 1) return actEnd(missing ? async () => ({ ok: false, code: 'receipt-not-found' }) : timeout, known);
        return { ok: !['goal', 'put'].includes(step) };
      });
      assert.deepEqual(sent, steps.slice(0, i + 1));
      assert.equal(result.sequence, 8);
      assert.equal(missing ? result.receiptUnavailable : result.stillRunning, true);
      assert.notEqual(result.started, true);
      assert.equal(result.goal, undefined);
      if (missing) assert.equal(result.code, 'receipt-not-found');
      else assert.match(result.detail, /receipt 8 --wait/);
    }
  }
});

test('#8396 a pending grip does not say that the crew can form or that its end was reached', async () => {
  const { joinSteps, openSteps } = await import('../together/join.mjs');
  const grip = { ...known, next: 'you are at your end: carry offer', before: [] };
  const end = () => actEnd(timeout, grip);
  const plan = { ok: true, walk: { carry: { thing: 'load', end: 'front' } } };
  for (const r of [await joinSteps(async () => plan, {}, end), await openSteps(null, {}, end)]) {
    assert.equal(r.stillRunning, true);
    assert.equal(r.sequence, 8);
    assert.equal(r.next, undefined);
    assert.equal(r.before, undefined);
  }
});

test('#8396 the daemon’s carry advice applies only on success', async () => {
  const { nextStep } = await import('../carry/carry.mjs');
  const { joinSteps } = await import('../together/join.mjs');
  const leave = { op: 'carry', do: 'leave', crew: 'c' };
  const plan = { ok: true, leave: 'c', word: 'crew', send: leave };
  for (const step of [leave, { op: 'carry', do: 'grip', thing: 'p', end: 'front' }]) {
    const sent = { ok: true, sequence: 8, sent: [{ sequence: 8 }], next: nextStep(step) };
    assert.ok(sent.next);
    for (const answer of ['refused', 'unread', 'accepted', 'receipt']) {
      for (const details of [false, true]) {
        const ask = async (r) => r.quiet || details ? seen({ answer }) : timeout();
        const end = () => actEnd(ask, sent, { ms: 0, line: false });
        const result = await end();
        assert.equal(result.next, answer === 'receipt' ? sent.next : undefined);
        assert.deepEqual(result.sent, sent.sent);
        if (step === leave && answer !== 'receipt') {
          const out = await joinSteps(async () => plan, { leave: true }, end);
          assert.equal(out.left, false);
          assert.notEqual(out.next, sent.next);
        }
      }
    }
  }
});

test('#8396 a second timeout looking for moves or a crew keeps the confirmed outcome', async () => {
  const { joinSteps } = await import('../together/join.mjs');
  const { newCrew } = await import('./act-wait.mjs');
  const end = () => actEnd(async (r) => r.quiet ? seen({ answer: 'receipt' }) : timeout(), known);
  const role = { ok: true, form: 'ride', thing: 'ride', word: 'ride', role: 'rider', act: ['ride'] };
  for (const extra of [{ acts: ['choose'] }, { turn: true }, { part: { act: 'ride', while: { field: 'active', is: true } } }]) {
    const reads = [];
    const result = await joinSteps(async (r) => {
      if (r.step === 'plan') return { ...role, ...extra };
      reads.push(r.step);
      timeout();
    }, {}, end);
    assert.deepEqual(reads, [extra.turn ? 'turn' : extra.part ? 'part' : 'moves']);
    assert.equal(result.joined, 'ride');
    assert.equal(result.role, 'rider');
    assert.equal(result.sequence, 8);
    assert.equal(result.move, undefined);
    assert.equal(result.turn, undefined);
    assert.equal(result.part, undefined);
  }
  const offer = Object.assign(await end(), await newCrew(async () => timeout(), []));
  assert.equal(offer.receipt.sequence, 8);
  assert.equal(offer.crew, null);
  assert.match(offer.note, /carry list/);
  await assert.rejects(newCrew(async () => { throw new Error('different'); }, []), /different/);
});

test('soulsimulation#8826: a set-down --wait past the reach walks to what it named once and puts it down once; refused again, the world\'s words', async () => {
  const asked = requestOf(['set-down', 'ab-5', 'next_to', 'ab-7', '--wait']), { req } = asked;
  assert.deepEqual([asked.wait, requestOf(['set-down', 'ab-5', 'next_to', 'ab-7']).wait], [true, undefined], 'waited for when asked');
  const hint = { act: 'walk:ab-7', name: 'walk', checked: 'unknown', then: 'set-down ab-5 next_to ab-7' }, words = '1900 mm to where it would be put down, reach 1500 mm; next: stand at (1000, 2000) mm, then ask again';
  const far = [{ answer: 'refused', reason: 'out-of-reach', detail: words }, { try: hint }], done = [{ answer: 'receipt' }, {}];
  const world = (...ends) => {
    const sent = [], ask = async (r) => {
      if (r.op === 'act' || r.op === 'set-down') { sent.push(r.op === 'act' ? r.acts.join(' ') : `${r.op} ${r.this} ${r.word} ${r.anchor}`); return { ok: true, sequence: sent.length, sent: true }; }
      const [answer, extra] = ends[r.sequence - 1];
      return { ok: true, receipt: { sequence: r.sequence, answers: [answer], ...(r.quiet ? {} : extra) } };
    };
    return { sent, ask };
  };
  const end = (ask, s, o) => actEnd(ask, s, { ...o, sleep: async () => {} });
  const put = async (w) => putNear(w.ask, req, await end(w.ask, await w.ask(req)), { end });
  const PUT = 'set-down ab-5 next_to ab-7';
  const near = world(far, done, done), out = await put(near);
  assert.deepEqual(near.sent, [PUT, 'walk:ab-7', PUT]);
  assert.deepEqual([out.ok, out.phase, out.walked], [true, 'done', { to: 'ab-7', sequence: 2 }]);
  const still = world(far, done, far), no = await put(still);
  assert.equal(still.sent.length, 3, 'one walk, one put, no more');
  assert.deepEqual([no.ok, no.code, no.detail, no.try, no.receipt.try], [false, 'out-of-reach', words, undefined, undefined], 'the same walk is not offered again');
  const stuck = world(far, [{ answer: 'refused', reason: 'goal-unreachable' }, {}]), held = await put(stuck);
  assert.equal(stuck.sent.length, 2, 'nothing put down from where the walk failed');
  assert.deepEqual([held.ok, held.code, held.walked], [false, 'out-of-reach', { to: 'ab-7', sequence: 2, arrived: false, reason: 'goal-unreachable' }]);
  // Put down at once (an older world, or near enough), or refused for another reason: nothing more is sent.
  for (const first of [done, [{ answer: 'refused', reason: 'setdown.no-room' }, {}]]) { const w = world(first); await put(w); assert.deepEqual(w.sent, [PUT]); }
});

// A daemon for the two below: each act or put gets the next sequence, a key it knows gets its first answer and sends
// nothing (intents.mjs `keyed`), and the world answers by where the body is: put down only near, held while seated.
function near8826({ seated = false, sees = true, aboard = false } = {}) {
  const hint = { act: 'eden:rise', name: 'rise', checked: 'unknown', then: 'ab-7', from: 'the oak bench' };
  const w = { sent: [], near: false, down: 0, seated }, ends = new Map(), kept = new Map();
  const act = (r) => {
    if (r.op === 'set-down') {
      if (w.near) { w.down++; return [{ answer: 'receipt' }]; }
      return [{ answer: 'refused', reason: 'out-of-reach' }, { act: 'walk:ab-7', name: 'walk', checked: 'unknown', then: 'set-down ab-5 next_to ab-7' }];
    }
    if (r.acts[0] === 'eden:rise') { if (aboard) return [{ answer: 'refused', reason: 'boarding-frame-away' }]; w.seated = false; return [{ answer: 'receipt' }]; }
    if (w.seated) return [{ answer: 'refused', reason: 'resource-held' }, hint];
    w.near = true;
    return [{ answer: 'receipt' }];
  };
  w.ask = async ({ key, ...r }) => {
    if (r.op === 'receipt') { const [answer, hinted] = ends.get(r.sequence); return { ok: true, receipt: { sequence: r.sequence, answers: [answer], ...(hinted && !r.quiet ? { try: hinted } : {}) } }; }
    const k = key === undefined ? null : `${r.op} ${key}`;
    if (k) assert.match(key, /^[\x21-\x7e]{1,100}$/, 'a key the daemon takes');
    if (k && kept.has(k)) return { ...kept.get(k), sent: false, repeat: true };
    if (r.op === 'act' && r.rise && w.seated && sees) return { ok: false, code: 'rise-first', sent: false, try: hint };
    w.sent.push(r.op === 'act' ? r.acts[0] : r.op);
    ends.set(w.sent.length, act(r));
    const first = { ok: true, sequence: w.sent.length, sent: true };
    if (k) kept.set(k, first);
    return first;
  };
  const end = (ask, s, o) => actEnd(ask, s, { ...o, sleep: async () => {} });
  w.put = async (...more) => { const { req } = requestOf(['set-down', 'ab-5', 'next_to', 'ab-7', '--wait', ...more]); return putNear(w.ask, req, await end(w.ask, await w.ask(req)), { end }); };
  return w;
}

test('soulsimulation#8826: a set-down --wait with a --key puts down once from afar, and the same command again puts nothing more', async () => {
  for (const key of ['k1', 'k'.repeat(100)]) {
    const w = near8826(), out = await w.put('--key', key);
    assert.deepEqual([w.sent, w.down, out.ok, out.phase, out.sequence], [['set-down', 'walk:ab-7', 'set-down'], 1, true, 'done', 3]);
    const again = await w.put('--key', key);
    assert.deepEqual([w.sent.length, w.down, again.ok, again.phase, again.sequence, again.repeat], [3, 1, true, 'done', 3, true], 'nothing sent again: the first answer');
    // Also from where the first refusal would be given again, and another key is another command.
    w.near = false;
    await w.put('--key', key);
    assert.equal(w.sent.length, 3);
    await w.put('--key', `${key.slice(0, 99)}x`);
    assert.deepEqual([w.sent.length, w.down], [6, 2]);
  }
  // Seated, its walk refused by the world or not sent: still once each, and nothing on the same command again.
  for (const sees of [true, false]) {
    const w = near8826({ seated: true, sees }), out = await w.put('--key', 'k1'), sent = w.sent.length;
    assert.deepEqual([out.phase, w.down], ['done', 1], JSON.stringify(out));
    const again = await w.put('--key', 'k1');
    assert.deepEqual([w.sent.length, w.down, again.phase], [sent, 1, 'done']);
  }
});

test('soulsimulation#8826: seated, a set-down --wait past the reach rises for its walk, once, and says rose', async () => {
  const PUT = ['eden:rise', 'walk:ab-7', 'set-down'];
  // The daemon's own check holds the walk back; or its copy does not show the seat, and the world refuses it.
  for (const [sees, sent] of [[true, ['set-down', ...PUT]], [false, ['set-down', 'walk:ab-7', ...PUT]]]) {
    const w = near8826({ seated: true, sees }), out = await w.put(), n = sent.length;
    assert.deepEqual(w.sent, sent);
    assert.deepEqual([out.ok, out.phase, w.down, out.rose, out.walked], [true, 'done', 1, { from: 'the oak bench', sequence: n - 2 }, { to: 'ab-7', sequence: n - 1 }]);
  }
  // It cannot rise (aboard, away from the stop): nothing is put down, and no walk is claimed.
  const w = near8826({ seated: true, aboard: true }), out = await w.put();
  assert.deepEqual(w.sent, ['set-down', 'eden:rise']);
  assert.deepEqual([out.ok, out.code, out.rose, out.walked], [false, 'out-of-reach', undefined, { to: 'ab-7', arrived: false, reason: 'boarding-frame-away' }]);
});

// soulsimulation/soulsimulation#8853: a sit the world holds while a body stands still in its way (its receipt's
// `way_waits`, the world's words) answers at once for `join` (`waits`), running, so another free seat is tried now; any
// other wait goes on to the act's end as before.
test('soulsimulation#8853: a sit held by a still body answers at once with the world\'s words only when asked', async () => {
  const words = 'audience: Bo stands in the way and is told so; your sit waits, at most 60 s, and starts by itself once the way is clear';
  let reads = 0;
  const ask = async (r) => (r.op === 'act-end-line' ? { ok: true, sequence: 9 }
    : (reads++, { ok: true, receipt: { sequence: 9, answers: [{ answer: 'accepted' }, ...(reads > 3 && !r.quiet ? [{ answer: 'receipt' }] : [])], ...(reads > 1 ? { way_waits: words } : {}) }, ...(r.quiet ? { mail: [], listener: false } : {}) }));
  const held = await actEnd(ask, { ok: true, sent: true, sequence: 9 }, { waits: true, mail: false, sleep: async () => {} });
  assert.deepEqual([held.ok, held.stillRunning, held.phase, held.waits, held.sequence], [true, true, 'running', words, 9], JSON.stringify(held));
  assert.match(held.detail, /^held: audience: Bo stands in the way/);
  reads = 0;
  let t = Date.now();
  const plain = await actEnd(ask, { ok: true, sent: true, sequence: 9 }, { mail: false, line: false, ms: 1000, now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal(plain.waits, undefined, JSON.stringify(plain));
});

// soulsimulation/soulsimulation#9559: a leave the world keeps (its receipt's `leave_waits`) stands, however long the way
// is not clear. The command says so after ten seconds, never that it is done or refused, and how its end is heard.
test('soulsimulation#9559: a leave that waits comes back as waiting, with why; its end is heard later', async () => {
  const wait = { why: 'Bo (ab-4) stands where the load would come down', next: 'ask them to step aside: `say --to ab-4 "<words>"`' };
  const world = (leave_waits, doneAt = Infinity) => {
    const w = { t: 0, asked: [] };
    w.ask = async (r) => {
      w.asked.push(r.op);
      if (r.op === 'act-end-line') return { ok: true, sequence: 9 };
      const done = w.t >= doneAt;
      return { ok: true, receipt: { sequence: 9, answers: [{ answer: 'accepted' }, ...(done ? [{ answer: 'receipt' }] : [])], ...(leave_waits && !done ? { leave_waits } : {}) }, ...(r.quiet ? { mail: [], listener: true } : {}) };
    };
    w.end = (sent, more = {}) => actEnd(w.ask, sent, { mail: false, now: () => w.t, sleep: async (ms) => { w.t += ms; }, ...more });
    return w;
  };
  const sent = { ok: true, sent: true, sequence: 9 };
  const w = world(wait), held = await w.end(sent, { ms: 300_000 });
  assert.equal(w.t, 10_000, 'not the 60 s or 300 s of an act that runs');
  assert.deepEqual([held.ok, held.phase, held.stillRunning, held.sequence, held.end], [true, 'running', true, 9, 'comes as an act-end line']);
  assert.equal(held.detail, `you are still in it: your leave waits: ${wait.why}. It goes through by itself, so don't ask again; to clear the way: ${wait.next}. You hear that it is done as an act-end line, or with \`receipt 9 --wait\``);
  // the world has not said why, and no listener is marked
  const bare = await world({}).end(sent, { line: false });
  assert.equal(bare.detail, 'you are still in it: your leave is under way, not done yet. It goes through by itself, so don\'t ask again. To hear that it is done: `receipt 9 --wait`');
  // done within the ten seconds: done, as before
  const soon = world(wait, 4000), done = await soon.end(sent);
  assert.deepEqual([done.phase, done.stillRunning, soon.t], ['done', undefined, 4000]);
  // `receipt 9 --wait` waits on it, past the ten seconds
  const on = world(wait, 40_000), ended = await on.end({ ok: true, receipt: { sequence: 9, answers: [{ answer: 'accepted' }] } });
  assert.deepEqual([ended.phase, on.t], ['done', 40_000]);
  // any other act that runs is waited for as before
  const other = world(null), runs = await other.end(sent);
  assert.deepEqual([runs.phase, other.t], ['running', 60_000]);
  // `leave <crew>`: not left, pending
  const { joinSteps } = await import('../together/join.mjs');
  const plan = { ok: true, leave: 'crew', word: 'carry', send: { op: 'carry', do: 'leave', crew: 'crew' } };
  const left = await joinSteps(async () => plan, { activity: 'crew', leave: true }, () => world(wait).end(sent, { ms: 300_000 }));
  assert.deepEqual([left.ok, left.left, left.pending], [true, false, true]);
  assert.match(left.next, /`receipt 9 --wait`/);
});

test('what a Soul\'s client did by itself, told once with the act, is still in the answer after the wait', async () => {
  const ask = async (r) => ({ ok: true, receipt: { sequence: 7, answers: [{ answer: 'receipt' }] }, ...(r.quiet ? {} : { changed: { names: ['Bo'], habits: [{ habit: 'h2' }] } }) });
  const sent = { ok: true, sequence: 7, sent: true, changed: { names: ['Ada'], habits: [{ habit: 'h1' }], reflexes: [{ reflex: 'r1' }] } };
  assert.deepEqual((await actEnd(ask, sent, { sleep: async () => {} })).changed, { names: ['Bo'], reflexes: [{ reflex: 'r1' }], habits: [{ habit: 'h1' }, { habit: 'h2' }] });
});

test('an act that moved an amount says it on the waited row too, and one without says nothing of it', async () => {
  const amounts = { moved: '1,200 g of water from "butt" (b) into "can" (c)', now: [{ id: 'c', name: 'can', field: 'water', amount: 3700, unit: 'g' }] };
  const row = (receipt) => actEnd(async () => ({ ok: true, receipt: { ...seen({ answer: 'receipt' }).receipt, ...receipt } }), known, { sleep: async () => {} });
  assert.deepEqual((await row({ amounts })).amounts, amounts);
  assert.equal('amounts' in (await row({})), false);
  assert.deepEqual((await row({ here: { at: [2, 3.1, 4], room: '"attic"' } })).here, { at: [2, 3.1, 4], room: '"attic"' });
  assert.deepEqual((await row({ state: { coins: 5, lit: true } })).state, { coins: 5, lit: true });
});

// Getting up from a boat's seat was answered `done` while the world still carried the Soul over the water to where it stands.
test('a rise waited for is over where the Soul stands, not where its move ends', async () => {
  const world = (lands, landing) => {
    let t = 0;
    const ask = async () => ({ ok: true, receipt: { sequence: 4, answers: [{ answer: 'receipt' }], ...(t < lands ? { landing, carried: true } : {}) }, mail: [] });
    return { ask, o: { now: () => t, sleep: async (ms) => { t += ms; } }, at: () => t };
  };
  const landing = 'getting off: the world is still taking you to where you will stand', sent = { ok: true, sequence: 4, sent: true };
  const w = world(4000, landing), done = await actEnd(w.ask, sent, w.o);
  assert.equal(done.phase, 'done');
  assert.equal(done.landing, undefined);
  assert.ok(w.at() >= 4000 && w.at() < 5000, `${w.at()} ms`);
  // one the world never sets down ends the wait at its own length, and is not told as standing
  const never = world(Infinity, landing), out = await actEnd(never.ask, sent, { ...never.o, ms: 10_000 });
  assert.equal(out.landing, landing);
  assert.ok(never.at() >= 10_000 && never.at() < 11_000, `${never.at()} ms`);
});
