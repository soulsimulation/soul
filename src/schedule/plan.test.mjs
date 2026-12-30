// K28 (#6079): plans run with no model turn between steps, across a restart of the client, a step never sent twice.
// The runner (`plan-run.mjs`) with the daemon's parts as plain functions: a clock, a send that numbers as the daemon
// does, and the wake queue as a list. The daemon test runs one on a real local world.

import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { NEVER_PASSED, newPlan, parseStep, stateOf } from './plan.mjs';
import { COPY_WAIT_MS, planRunner } from './plan-run.mjs';
import { CURRENT_MS, notLookedUp } from '../check/check.mjs';
import { filterAnswer, filterChanged, parseFilter } from './filter.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-plan-'));
after(() => rmSync(dir, { recursive: true, force: true }));
let files = 0;
const settle = () => new Promise((r) => setImmediate(r));

/** A client: its numbers (as on disk), the intents it sent, and the items it handed. `world` holds what survives a restart. */
function client(file, world, { found = null, check = null, rise = undefined } = {}) {
  const c = { now: world.now, items: [], sent: world.sent, paused: false, found, served: [] };
  c.runner = planRunner(file, 's_me', {
    now: () => world.now,
    paused: () => c.paused,
    check: check ?? (async (acts) => ({ keep: acts.filter((a) => !a.startsWith('bad:')).map((a) => ({ verb: a })), dropped: acts.filter((a) => a.startsWith('bad:')).map((a) => ({ verb: a, this: a.slice(4), form: 'open', reason: 'field_differs', detail: 'it is not open; it must be', facts: { field: 'open', found: false, wanted: { is: true } } })) })),
    send: (keep) => {
      world.numbers.sequence++;
      if (world.online) { world.numbers.sent = world.numbers.sequence; world.numbers.unanswered.push(world.numbers.sequence); }
      world.sent.push({ sequence: world.numbers.sequence, verbs: keep.map((k) => k.verb) });
      return { sequence: world.numbers.sequence };
    },
    command: (words) => c.command(words),
    near: async (n) => c.near?.(n) ?? null,
    numbers: () => world.numbers,
    ...(rise ? { rise } : {}),
    achieved: (a) => a === 1 || a === 4,
    worldDeadline: () => null,
    filter: () => c.found,
    handBack: (item) => c.items.push(item),
    served: (id, state, outcome) => c.served.push([id, state, outcome]),
    log: () => {},
  });
  return c;
}
const freshWorld = () => ({ now: Date.parse('2026-12-05T12:00:00Z'), sent: [], online: true, numbers: { sequence: 10, sent: 10, unanswered: [] } });
const answer = (c, world, sequence, kind = 1, reason) => {
  world.numbers.unanswered = world.numbers.unanswered.filter((s) => s !== sequence);
  c.runner.answered({ sequence, answer: kind, ...(reason ? { reason } : {}) });
};

test('steps parse in one line each; a bad one is refused by name, with its number', () => {
  assert.deepEqual(parseStep('act walk:cafe sit:bench'), { kind: 'act', acts: ['walk:cafe', 'sit:bench'], text: 'act walk:cafe sit:bench' });
  assert.equal(parseStep('wait 10m').ms, 600_000);
  assert.equal(parseStep('wait until 2026-12-05T20:00:00Z').at, Date.parse('2026-12-05T20:00:00Z'));
  assert.equal(parseStep('wait until world 20:00').world, '20:00');
  const ev = parseStep('wait for {"event":"souls:said","toMe":true} within 30m');
  assert.deepEqual([ev.event.event, ev.limitMs], [['souls:said'], 1_800_000]);
  const f = parseStep('wait until {"find":"chair","near":"library","within":20}');
  assert.deepEqual([f.filter.find, f.limitMs], ['chair', 3_600_000]);
  assert.equal(parseStep('wake "the talk starts: listen, then decide"').note, 'the talk starts: listen, then decide');
  assert.throws(() => newPlan(['act walk:cafe', 'jump'], 0), { code: 'plan-step-unknown', message: /step 2/ });
  // soulsimulation#9535: what the world would refuse for certain is refused when it is set; a routine kept earlier runs as it was
  const unlike = ['wait 1m', 'act walk:library sit:bench walk:oak-1'];
  assert.throws(() => newPlan(unlike, 0), { code: 'act-fallback-not-alike', message: /step 2: .*: after a walk, .* sit:bench is not a walk\. One step per act: 'act walk:library' 'act sit:bench'$/ });
  assert.equal(newPlan(unlike, 0, { asSet: false }).steps.length, 2);
  assert.throws(() => newPlan(['act join:0a-5'], 0), { code: 'act-is-a-command' });
  // a command put after `act`, refused by its word alone, before the first act is sent: nothing in it is looked up
  for (const step of ['act set-down cup-1 on table-2', "act 'set-down cup-1 on table-2'", 'act set-down cup-1 on table-2 --wait']) {
    assert.throws(() => newPlan(['act pick_up cup-1', 'act walk:table-2', step], 0), { code: 'act-is-a-command', message: /step 3: .*set-down is a command for a turn, not an act: .*`set-down cup-1 on table-2 --wait`/ }, step);
  }
  assert.throws(() => newPlan(['act set-down "blue cup" on table-2'], 0), { message: /`set-down "blue cup" on table-2 --wait`/ });
  assert.equal(newPlan(['act drive:the set-down bay'], 0).steps.length, 1, 'a place called so');
  assert.equal(newPlan(['act set-down cup-1 on table-2'], 0, { asSet: false }).steps.length, 1, 'a routine kept earlier runs as it was');
  for (const good of ['act walk:cafe walk:pier gait=run', 'act sit:chair sit:bench', 'act sit:t1 seat=left lean:t1', 'act eden:walk:a-1 walk:b-2', 'act join_diner:0a-5', 'act serve:t1 wave', 'act walk:sit']) assert.equal(newPlan([good], 0).steps.length, 1, good);
  assert.throws(() => newPlan(Array(21).fill('wait 1s'), 0), { code: 'plan-steps' });
  assert.throws(() => parseStep('wait until {"find":"chair","kind":"x"}'), { code: 'filter-find-or-kind' });
});

test('souls#6651: an act step splits on spaces as a shell does; a quoted act keeps its spaces', () => {
  assert.deepEqual(parseStep("act 'walk:living room' sit:armchair").acts, ['walk:living room', 'sit:armchair']);
  assert.deepEqual(parseStep('act walk:"notice board"').acts, ['walk:notice board']);
  assert.deepEqual(parseStep('act walk:library').acts, ['walk:library']);
  assert.throws(() => parseStep("act 'walk:living room"), { code: 'plan-step-act' });
  assert.throws(() => parseStep("act ''"), { code: 'plan-step-act' });
});

test('souls#6651: a step that names its thing is sent as the one thing it names; a name two share is handed back with the choices', async () => {
  // The daemon's check (`namedActs`, as the act op reads acts): one best match is that id with `resolved`; a tie
  // throws the wrong form, its try and choices, and nothing is sent.
  const names = { library: 'L1' };
  const check = async (acts) => {
    const keep = acts.map((a) => {
      const [verb, said] = a.split(':');
      if (said === 'bench') throw Object.assign(new Error('walk:bench is not an act: try walk:B1 (bench)'), { code: 'act-needs-an-id', try: { act: 'walk:B1', name: 'bench' }, choices: [{ act: 'walk:B1', name: 'bench' }, { act: 'walk:B2', name: 'bench' }] });
      return names[said] ? { verb: `${verb}:${names[said]}`, resolved: { words: said, id: names[said], name: said } } : { verb: a };
    });
    return { keep, dropped: [], resolved: keep.filter((c) => c.resolved).map((c) => c.resolved) };
  };
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world, { check });
  c.runner.op({ do: 'set', steps: ['act walk:library', 'act walk:bench'] });
  await settle();
  assert.deepEqual(world.sent.map((s) => s.verbs), [['walk:L1']], 'the name sent as its one thing');
  answer(c, world, 11, 1);
  await settle();
  assert.equal(world.sent.length, 1, 'a tie is never guessed: nothing sent');
  const back = c.items.at(-1).plan;
  assert.deepEqual([back.what, back.reason, back.step, back.try.act, back.choices.map((x) => x.act)], ['refused', 'act-needs-an-id', 2, 'walk:B1', ['walk:B1', 'walk:B2']]);
  assert.deepEqual(back.done, [{ step: 1, resolved: { words: 'library', id: 'L1', name: 'library' } }], 'the done step says what its name meant');
});

test('souls#7441: the daemon reads a name on a copy not current as not looked up, its refusal marked `stale`', () => {
  // `namedActs` throws what `notLookedUp` gives for a name its copy would look up (`resolvable`)
  const e = () => Object.assign(new Error('walk:windmill names 3 things'), { code: 'act-needs-an-id', resolvable: true });
  const stale = notLookedUp(e(), { age: CURRENT_MS + 1 });
  assert.deepEqual([stale.code, stale.stale], ['act-needs-an-id', true]);
  assert.equal(stale.message, 'the copy is not current, so the name was not looked up (look --fresh): walk:windmill names 3 things');
  assert.equal(notLookedUp(e(), { age: 0, stale: true }).stale, true, 'a copy still syncing is not current');
  assert.equal(notLookedUp(e(), { age: CURRENT_MS }), null, 'on a current copy the name is looked up');
});

test('souls#7441: a name not looked up because the copy was not yet current waits for the copy, then goes; a tie on a current copy is still refused', async () => {
  // The daemon's check as `namedActs` reads a name: on a copy not current within CURRENT_MS the name is not looked up
  // and the refusal is marked `stale`; on a current copy `windmill` is one thing and `bench` two.
  let current = false;
  const check = async (acts) => {
    const keep = acts.map((a) => {
      const [verb, said] = a.split(':');
      if (!current) throw Object.assign(new Error(`the copy is not current, so the name was not looked up (look --fresh): ${a} names 3 things`), { code: 'act-needs-an-id', stale: true });
      if (said === 'bench') throw Object.assign(new Error('walk:bench is not an act: try walk:B1 (bench)'), { code: 'act-needs-an-id', try: { act: 'walk:B1', name: 'bench' } });
      return { verb: `${verb}:W1`, resolved: { words: said, id: 'W1', name: said } };
    });
    return { keep, dropped: [], resolved: keep.map((c) => c.resolved) };
  };
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world, { check });
  c.runner.op({ do: 'set', steps: ['act walk:windmill', 'act walk:bench'] });
  await settle();
  world.now += 5_000; await c.runner.tick();
  assert.deepEqual([world.sent.length, c.items.length], [0, 0], 'a stale copy is no refusal: nothing sent, nothing handed back');
  current = true;
  world.now += 3_000; await c.runner.tick();
  assert.deepEqual(world.sent.map((s) => s.verbs), [['walk:W1']], 'checked again once the copy is current, and sent');
  answer(c, world, 11, 1);
  await settle();
  const back = c.items.at(-1).plan;
  assert.deepEqual([back.what, back.reason, back.step, world.sent.length], ['refused', 'act-needs-an-id', 2, 1], 'a tie on a current copy is still refused');

  // A copy that stays not current is handed back by that cause after COPY_WAIT_MS, never as the name's fault.
  current = false;
  const file2 = join(dir, `p${files++}.json`), world2 = freshWorld(), c2 = client(file2, world2, { check });
  c2.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  world2.now += COPY_WAIT_MS - 1; await c2.runner.tick();
  assert.equal(c2.items.length, 0, 'still waiting inside the bound');
  world2.now += 1; await c2.runner.tick();
  assert.deepEqual([c2.items.at(-1).plan.reason, world2.sent.length], ['copy-not-current', 0]);
  assert.match(c2.items.at(-1).plan.detail, /not current/);

  // Time the step was not checked (the owner's pause, the client off) never counts: the wait starts afresh after it.
  const file3 = join(dir, `p${files++}.json`), world3 = freshWorld(), c3 = client(file3, world3, { check });
  c3.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  c3.paused = true;
  world3.now += COPY_WAIT_MS * 2; await c3.runner.tick();
  c3.paused = false;
  world3.now += 1_000; await c3.runner.tick();
  assert.equal(c3.items.length, 0, 'after a pause the step waits again, not refused at once');
  const c4 = client(file3, world3, { check }); // started again: the wait starts afresh
  world3.now += COPY_WAIT_MS - 1; c4.runner.resume(); await c4.runner.tick();
  assert.equal(c4.items.length, 0, 'after a restart the step waits again, not refused at once');
});

test('a five-step plan runs across a client restart with no model turn between steps, and no step goes twice', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld();
  let c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act walk:cafe', 'wait 30s', 'act sit:chair sit:bench', 'wait until {"find":"talk","near":"me","within":20}', 'wake "the talk starts: listen"'] });
  await settle();
  assert.deepEqual(world.sent.map((s) => s.verbs), [['walk:cafe']]);
  answer(c, world, 11, 3); // accepted: still walking
  answer(c, world, 11, 1); // arrived
  await settle();
  assert.equal(c.runner.plan.step, 1, 'on the wait, with no turn');
  assert.equal(c.items.length, 0);

  // The client stops during the wait and starts again after its end: the time is taken as reached.
  world.now += 45_000;
  c = client(file, world);
  c.runner.resume();
  await c.runner.tick();
  assert.deepEqual(world.sent.map((s) => s.verbs), [['walk:cafe'], ['sit:chair', 'sit:bench']]);
  assert.equal(stateOf(c.runner.plan).done[1].lateMs, 15_000, 'it says how late');

  // Restarted again while the sit is going: the step marked sent is waited for, not sent again.
  c = client(file, world);
  c.runner.resume();
  await c.runner.tick();
  assert.equal(world.sent.length, 2);
  answer(c, world, 12, 1);
  await settle();
  assert.equal(c.runner.plan.step, 3, 'on the condition');
  await c.runner.tick();
  assert.equal(c.runner.plan.step, 3, 'the filter finds nothing yet');
  c.found = { ids: ['n-9'], names: ['the talk'] };
  await c.runner.tick();
  assert.equal(c.items.length, 1, 'the wake point is the first hand-back');
  const [item] = c.items;
  assert.equal(item.plan.what, 'wake');
  assert.equal(item.plan.note, 'the talk starts: listen');
  assert.deepEqual(item.plan.done.map((d) => d.step), [1, 2, 3, 4]);
  assert.deepEqual(item.plan.done[3].found, ['the talk']);

  // The turn answers `plan go`: the plan finishes and hands one item.
  c.runner.op({ do: 'go' });
  await settle();
  assert.equal(c.items.length, 2);
  assert.equal(c.items[1].plan.status, 'done');
  assert.equal(c.items[1].plan.what, 'finished');
  assert.equal(world.sent.length, 2, 'two acts, each sent once');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).status, 'done');
});

test('after a restart, a reserved step that never reached the world goes again; one answered while off is handed back', async () => {
  // Reserved and numbered while offline (held for the next sign-in): never handed to a socket, it goes again.
  let file = join(dir, `p${files++}.json`), world = freshWorld();
  world.online = false;
  let c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act walk:cafe'] });
  await settle();
  assert.equal(world.sent.length, 1);
  world.online = true;
  c = client(file, world);
  c.runner.resume();
  await c.runner.tick();
  assert.equal(world.sent.length, 2, 'sent once to the world: the first never left the client');
  assert.equal(world.numbers.sent, 12);

  // Sent, then answered while the client was off (no answer kept): never guessed.
  file = join(dir, `p${files++}.json`); world = freshWorld();
  c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act walk:cafe', 'wake back'] });
  await settle();
  world.numbers.unanswered = [];
  c = client(file, world);
  c.runner.resume();
  assert.equal(c.items.at(-1).plan.what, 'unconfirmed');
  assert.equal(world.sent.length, 1);
  c.runner.op({ do: 'go', skip: true });
  await settle();
  assert.equal(c.items.at(-1).plan.what, 'wake');
});

test('a refused step pauses the plan and hands it back; plan go sends it again, --skip goes past it', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act sit:chair', 'act bad:door', 'wait 1s'] });
  await settle();
  answer(c, world, 11, 2, 'resource-held');
  await settle();
  assert.equal(c.items.length, 1);
  assert.deepEqual([c.items[0].plan.what, c.items[0].plan.reason, c.items[0].plan.step], ['refused', 'resource-held', 1]);
  assert.equal(c.runner.plan.status, 'paused');
  c.runner.op({ do: 'go' });
  await settle();
  assert.equal(world.sent.length, 2, 'sent again on the turn\'s word, never by itself');
  answer(c, world, 12, 1);
  await settle();
  // The local check drops every act of step 2: handed back, nothing sent.
  assert.equal(c.items.at(-1).plan.what, 'refused');
  assert.equal(c.items.at(-1).plan.reason, 'stopped-locally');
  // #8435: the dropped acts in words, by form and thing; their reasons apart, never R2's JSON
  assert.equal(c.items.at(-1).plan.detail, 'not sent: open on door: it is not open; it must be');
  assert.deepEqual(c.items.at(-1).plan.reasons, ['field_differs']);
  assert.equal(world.sent.length, 2);
  c.runner.op({ do: 'go', skip: true });
  await settle();
  world.now += 2000;
  await c.runner.tick();
  assert.equal(c.items.at(-1).plan.what, 'finished');
  assert.deepEqual(c.items.at(-1).plan.done.map((d) => d.skipped ?? false), [false, true, false]);
});

test('soulsimulation#9535: a plan set with --refused skip goes on past a refused act with no item, and says which and why', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world);
  const set = c.runner.op({ do: 'set', refused: 'skip', steps: ['act sit:chair', 'wait 1s', 'act sit:bench', 'act bad:door', 'act walk:gate', 'act walk:oak'] });
  assert.equal(set.plan.refused, 'skip');
  await settle();
  answer(c, world, 11, 2, 'resource-held');
  await settle(); await settle();
  assert.deepEqual([c.items.length, c.runner.plan.status, c.runner.plan.step], [0, 'running', 1], 'nobody is woken; the wait runs');
  assert.deepEqual(c.runner.op({ do: 'list' }).plan.done, [{ step: 1, skipped: true, on: 'act sit:chair', reason: 'resource-held' }]);
  // Kept on disk: a client started again knows it too, and the bench is the second in a row if refused
  const later = client(file, world);
  world.now += 2000;
  await later.runner.tick(); await settle();
  assert.deepEqual(world.sent.at(-1).verbs, ['sit:bench']);
  answer(later, world, 12, 1);
  await settle(); await settle();
  // An act done between them: the door, stopped by the local check, is passed over too, and the gate goes at once
  assert.deepEqual([later.items.length, world.sent.at(-1).verbs], [0, ['walk:gate']]);
  assert.equal(later.runner.op({ do: 'list' }).plan.done.at(-1).reason, 'stopped-locally');
  answer(later, world, 13, 2, 'souls:no-way');
  await settle(); await settle();
  assert.deepEqual([later.items.length, later.items[0].plan.step, later.items[0].plan.reason], [1, 5, 'souls:no-way'], 'two in a row: handed back, the second still to do');
  assert.match(later.items[0].plan.say, /^2 refused steps were skipped \(`done` says which and why\); a step was refused/);
  later.runner.op({ do: 'go', skip: true });
  await settle();
  answer(later, world, 14, 1);
  await settle();
  assert.equal(later.items.at(-1).plan.what, 'finished');
  assert.deepEqual(later.items.at(-1).plan.done.map((d) => d.reason ?? null), ['resource-held', null, null, 'stopped-locally', null, null], 'the owner and the next turn read each skip and its reason');
});

test('soulsimulation#9535: with --refused skip the last act, and every refusal the next act would meet too, is still handed back at once', async () => {
  const run = async (steps, reason, extra = { refused: 'skip' }) => {
    const world = freshWorld(), c = client(join(dir, `p${files++}.json`), world);
    c.runner.op({ do: 'set', ...extra, steps });
    await settle();
    answer(c, world, 11, 2, reason);
    await settle(); await settle();
    return { items: c.items, sent: world.sent.length };
  };
  assert.equal((await run(['act sit:chair', 'wait 1s'], 'resource-held')).items.length, 1, 'no act is left after it');
  for (const reason of NEVER_PASSED) {
    const { items, sent } = await run(['act sit:chair', 'act walk:gate'], reason);
    assert.deepEqual([items.length, items[0]?.plan.reason, items[0]?.plan.step, sent], [1, reason, 1, 1], reason);
  }
  // Without the flag: as before, byte for byte
  const { items } = await run(['act sit:chair', 'act walk:gate'], 'resource-held', {});
  assert.deepEqual(items.map(({ rule, intentionId, plan, why, ...rest }) => [rest, { ...plan, id: '' }]), [[{ count: 1, at: freshWorld().now, priority: 'promises' },
    { id: '', status: 'paused', what: 'refused', step: 1, of: 2, on: 'act sit:chair', reason: 'resource-held', done: [], left: ['act walk:gate'], ends: '2026-12-06T12:00:00.000Z',
      say: 'a step was refused: plan go sends it again, plan go --skip skips it, plan stop ends it' }]]);
  assert.deepEqual(Object.keys(newPlan(['act a:b'], 0)), ['v', 'id', 'setAt', 'endsAt', 'status', 'step', 'steps', 'current', 'done', 'paused']);
  assert.throws(() => newPlan(['act a:b'], 0, { refused: 'stop' }), { code: 'plan-refused' });
});

test('the owner\'s message and the agent\'s own act pause it; plan stop ends it; automation pause sends nothing', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world);
  c.paused = true;
  c.runner.op({ do: 'set', steps: ['act walk:cafe', 'act sit:chair'] });
  await settle();
  assert.equal(world.sent.length, 0, 'paused: no step is sent');
  c.paused = false;
  await c.runner.tick();
  assert.equal(world.sent.length, 1);
  c.runner.owner();
  assert.equal(c.items.at(-1).plan.what, 'owner');
  answer(c, world, 11, 1); // the act under way is left to end
  await settle();
  assert.equal(world.sent.length, 1, 'no new step once the owner wrote');
  c.runner.op({ do: 'go' });
  await settle();
  assert.equal(world.sent.length, 2);
  const said = c.runner.hand();
  assert.equal(said.what, 'agent');
  assert.match(said.say, /paused by your own act/);
  assert.equal(c.items.length, 1, 'the agent\'s own act hands nothing back: it is in its turn');
  assert.equal(c.runner.op({ do: 'stop' }).plan.status, 'stopped');
  assert.throws(() => c.runner.op({ do: 'go' }), { code: 'plan-none' });
});

test('nothing sits silently: an act with no final receipt and a wait past its limit are handed back', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act dance:floor', 'wait for {"event":"souls:said","toMe":true} within 5m'] });
  await settle();
  c.runner.answered({ sequence: 11, answer: 3, left_ms: 60_000 }); // the world gives it a minute
  world.now += 60_000 + 599_000;
  await c.runner.tick();
  assert.equal(c.items.length, 0);
  world.now += 2000;
  await c.runner.tick();
  assert.equal(c.items.at(-1).plan.what, 'overdue');
  c.runner.op({ do: 'go' }); // waits again
  answer(c, world, 11, 1);
  await settle();
  c.runner.event({ name: 'souls:said', fields: {}, actor: 's_other', toMe: false, sequence: 1 }); // not to me: no match
  world.now += 301_000;
  await c.runner.tick();
  assert.equal(c.items.at(-1).plan.what, 'overdue');
  c.runner.op({ do: 'go' });
  c.runner.event({ name: 'souls:said', fields: {}, actor: 's_other', toMe: true, sequence: 2 });
  await settle();
  assert.equal(c.items.at(-1).plan.what, 'finished');
});

test('a filter is a catalog question; its wake rule fires when the answer changes, not on the first look', () => {
  const rows = new Map([
    ['g', { id: 'g', name: 'ground', kind: 'eden:ground', parent: null, path: [] }],
    ['lib', { id: 'lib', name: 'library', kind: 'eden:place', parent: 'g', path: ['ground'], pos: [0, 0, 0] }],
    ['c1', { id: 'c1', name: 'reading chair', kind: 'eden:chair', parent: 'g', path: ['ground'], pos: [5_000_000, 0, 0] }],
  ]);
  const f = parseFilter({ find: 'chair' });
  const rule = { filter: f };
  assert.equal(filterChanged(rule, filterAnswer(rows, f)), false, 'the first look records');
  assert.equal(filterChanged(rule, filterAnswer(rows, f)), false);
  // A new copy version: the daemon reads its rows afresh.
  const next = new Map([...rows, ['c2', { id: 'c2', name: 'garden chair', kind: 'eden:chair', parent: 'g', path: ['ground'], pos: [9_000_000, 0, 0] }]]);
  assert.equal(filterChanged(rule, filterAnswer(next, f)), true);
  assert.deepEqual(filterAnswer(next, f).ids, ['c1', 'c2']);
  assert.throws(() => parseFilter({ find: 'chair', near: 3 }), { code: 'filter-near' });
});

test('souls#7174: a plan set for an owner\'s message replaces the running one, says it serves it, and closes it at its end', async () => {
  const file = join(dir, `p${files++}.json`), world = freshWorld(), c = client(file, world);
  c.runner.op({ do: 'set', steps: ['act walk:cafe', 'act walk:bench'] });
  await settle();
  const set = c.runner.op({ do: 'set', steps: ['act walk:square'], for: 'm_4' });
  assert.deepEqual([set.ok, set.plan.for, set.plan.status, typeof set.replaced], [true, 'm_4', 'running', 'string'], JSON.stringify(set));
  await settle();
  assert.deepEqual(world.sent.map((s) => s.verbs), [['walk:cafe'], ['walk:square']], 'the new plan\'s first act goes at once');
  answer(c, world, 12, 2, 'path.blocked');
  await settle();
  assert.deepEqual([c.items.at(-1).plan.what, c.items.at(-1).plan.for, c.served], ['refused', 'm_4', []], 'a refusal leaves the message open: the agent decides');
  c.runner.op({ do: 'go' });
  await settle();
  answer(c, world, 13, 1);
  await settle();
  assert.deepEqual([c.items.at(-1).plan.what, c.served], ['finished', [['m_4', 'done', 'plan-finished']]]);
});

test('soul#194: a walk from a seat rises first, as act --wait does, and goes once the rise is done; a refused rise pauses the plan', async () => {
  // The daemon's own check (`riseBefore`), as a plain function: while seated, a walk waits for a rise.
  const file = join(dir, `p${files++}.json`), world = { ...freshWorld(), seated: true };
  const rise = async (keep) => (world.seated && keep.every((k) => k.verb.startsWith('walk:')) ? [{ verb: 'eden:rise' }] : null);
  const c = client(file, world, { rise });
  c.runner.op({ do: 'set', steps: ['act walk:windmill', 'wait 1m', 'act walk:fountain'] });
  await settle();
  assert.deepEqual(world.sent.map((x) => x.verbs), [['eden:rise']], 'the rise goes first; the walk waits for it');
  world.seated = false;
  answer(c, world, 11, 1);
  await settle();
  assert.deepEqual(world.sent.map((x) => x.verbs), [['eden:rise'], ['walk:windmill']], 'then step 1 walks');
  assert.equal(c.runner.plan.status, 'running');
  answer(c, world, 12, 1);
  await settle();
  assert.equal(c.runner.plan.step, 1, 'step 1 done');
  // A rise the world refuses pauses the plan at that step, named, and sends nothing more.
  const file2 = join(dir, `p${files++}.json`), world2 = { ...freshWorld(), seated: true };
  const c2 = client(file2, world2, { rise: async () => (world2.seated ? [{ verb: 'eden:rise' }] : null) });
  c2.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  answer(c2, world2, 11, 2, 'boarding-frame-away');
  await settle();
  assert.deepEqual([c2.items.at(-1).plan.what, c2.items.at(-1).plan.reason], ['refused', 'boarding-frame-away']);
  assert.equal(world2.sent.length, 1, 'the walk is not sent');
});

test('soul#196: a step the world refuses as held, sent with no rise before it, rises first and goes once more; standing, or refused again, it is handed back', async () => {
  // The daemon's check (`riseBefore`): its local check sees nothing to rise from; the world's refusal is its word.
  const file = join(dir, `p${files++}.json`), world = { ...freshWorld(), seated: true }, asked = [];
  const rise = async (keep, { refused = false } = {}) => { asked.push(refused); return refused && world.seated ? [{ verb: 'eden:rise' }] : null; };
  const c = client(file, world, { rise });
  c.runner.op({ do: 'set', steps: ['act walk:windmill', 'wait 1m', 'act walk:fountain'] });
  await settle();
  assert.deepEqual(world.sent.map((x) => x.verbs), [['walk:windmill']], 'no rise is seen before the walk goes');
  answer(c, world, 11, 2, 'resource-held');
  await settle();
  assert.deepEqual(world.sent.map((x) => x.verbs), [['walk:windmill'], ['eden:rise']], 'the held refusal rises first');
  assert.deepEqual([asked, c.items.length, c.runner.plan.status], [[false, true], 0, 'running'], 'nothing handed back while it rises');
  world.seated = false;
  answer(c, world, 12, 1);
  await settle();
  assert.deepEqual(world.sent.map((x) => x.verbs).at(-1), ['walk:windmill'], 'then the walk goes once more');
  answer(c, world, 13, 1);
  await settle();
  assert.equal(c.runner.plan.step, 1, 'step 1 done');
  // Refused as held again after its rise: handed back, nothing more sent.
  const file2 = join(dir, `p${files++}.json`), world2 = { ...freshWorld(), seated: true };
  const c2 = client(file2, world2, { rise: async (keep, { refused = false } = {}) => (refused && world2.seated ? [{ verb: 'eden:rise' }] : null) });
  c2.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  answer(c2, world2, 11, 2, 'resource-held');
  await settle();
  answer(c2, world2, 12, 1);
  await settle();
  answer(c2, world2, 13, 2, 'resource-held');
  await settle();
  assert.deepEqual([c2.items.at(-1)?.plan.what, c2.items.at(-1)?.plan.reason, world2.sent.length], ['refused', 'resource-held', 3]);
  // Its rise refused: the step's own refusal is handed back, the rise's as its detail; nothing more is sent.
  const file4 = join(dir, `p${files++}.json`), world4 = { ...freshWorld(), seated: true };
  const c4 = client(file4, world4, { rise: async (keep, { refused = false } = {}) => (refused ? [{ verb: 'eden:rise' }] : null) });
  c4.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  answer(c4, world4, 11, 2, 'resource-held');
  await settle();
  answer(c4, world4, 12, 2, 'carry-held');
  await settle();
  const back4 = c4.items.at(-1)?.plan;
  assert.deepEqual([back4?.what, back4?.reason, /rise was refused carry-held/.test(back4?.detail ?? ''), world4.sent.length], ['refused', 'resource-held', true, 2], JSON.stringify(back4));
  // Standing (no seat in the copy, no sit of its own): the world's refusal is handed back as it came.
  const file3 = join(dir, `p${files++}.json`), world3 = { ...freshWorld(), seated: false };
  const c3 = client(file3, world3, { rise: async () => null });
  c3.runner.op({ do: 'set', steps: ['act walk:windmill'] });
  await settle();
  answer(c3, world3, 11, 2, 'resource-held');
  await settle();
  assert.deepEqual([c3.items.at(-1)?.plan.what, c3.items.at(-1)?.plan.reason, world3.sent.length], ['refused', 'resource-held', 1]);
});

test('soulsimulation#11826: what works alone works in a plan: a command, an act without its word, seconds, steps with their quotes left out', () => {
  assert.deepEqual(parseStep('set-down cup on "long table" --wait'), { kind: 'do', words: ['set-down', 'cup', 'on', 'long table'], text: 'set-down cup on "long table" --wait' });
  assert.deepEqual(parseStep('say "good morning" --to bo').words, ['say', 'good morning', '--to', 'bo']);
  for (const [step, acts] of [['take:cup', ['take:cup']], ['rise', ['rise']], ['act take:cup --wait', ['take:cup']], ['walk the long bench', ['walk:the long bench']], ['walk 2 m N of oak-1 --wait', ['walk:2 m N of oak-1']], ['play:t1 place=break_end', ['play:t1', 'place=break_end']]]) {
    assert.deepEqual(parseStep(step), { kind: 'act', acts, text: step });
  }
  assert.equal(parseStep('wait 30').ms, 30_000);
  // two of the last round of play, as they were sent
  assert.deepEqual(newPlan(['act', 'take:0a-8502', 'act', 'walk:int-bakery'], 0).steps.map((s) => s.acts), [['take:0a-8502'], ['walk:int-bakery']]);
  assert.deepEqual(newPlan(['act', 'walk:living room', 'wait', '10s', 'act', 'sit:t1', 'seat=left'], 0).steps.map((s) => s.text), ["act 'walk:living room'", 'wait 10s', 'act sit:t1 seat=left']);
  assert.throws(() => newPlan(['act walk:cafe', 'inspect 0a-1'], 0), { code: 'plan-step-unknown', message: /step 2: .*any other command is for a turn of your own$/ });
  assert.throws(() => parseStep('act walk:cafe --for m1'), { code: 'plan-step-act', message: /--for: a step's act takes no flag/ });
});

test('soulsimulation#11826: a step that is a command goes as one, its intent is waited for, and a refused one stops the plan', async () => {
  const world = freshWorld(), file = join(dir, `${++files}.json`), c = client(file, world), ran = [];
  let next = null;
  c.command = async (words) => {
    ran.push(words);
    if (next) return next;
    world.numbers.sequence++; world.numbers.sent = world.numbers.sequence; world.numbers.unanswered.push(world.numbers.sequence);
    return { ok: true, sequence: world.numbers.sequence };
  };
  const r = c.runner.op({ do: 'set', steps: ['set-down cup here', 'say "done"', 'give cup --to bo'] });
  assert.equal(r.ok, true);
  await settle(); await settle();
  assert.deepEqual(ran, [['set-down', 'cup', 'here']]);
  assert.equal(c.runner.plan.step, 0, 'it waits for the end');
  answer(c, world, 11);
  await settle(); await settle();
  assert.equal(ran.length, 2);
  // an answer that came before the command returned
  answer(c, world, 12);
  next = { ok: false, code: 'give.too-far', detail: 'bo is 9 m away' };
  await settle(); await settle();
  assert.equal(c.items.at(-1).plan.reason, 'give.too-far');
  assert.equal(c.items.at(-1).plan.step, 3);
  // carried on: it goes again, and what sends nothing is done as it answers
  next = { ok: true };
  c.runner.op({ do: 'go' });
  await settle(); await settle();
  assert.equal(c.items.at(-1).plan.what, 'finished');
  // put down out of reach: the walk its refusal asks for, as an act of the same step, then the command again, each once
  next = null; ran.length = 0;
  c.near = () => 'walk:3,4';
  c.runner.op({ do: 'set', steps: ['set-down cup on table'] });
  await settle(); await settle();
  answer(c, world, world.numbers.sequence, 2, 'out-of-reach');
  await settle(); await settle();
  assert.deepEqual([world.sent.at(-1).verbs, ran.length], [['walk:3,4'], 1]);
  answer(c, world, world.numbers.sequence);
  await settle(); await settle();
  assert.equal(ran.length, 2);
  answer(c, world, world.numbers.sequence, 2, 'out-of-reach');
  await settle(); await settle();
  assert.deepEqual([ran.length, c.items.at(-1).plan.what, c.items.at(-1).plan.reason], [2, 'refused', 'out-of-reach']);
  // started again with a command under way whose number is not known: handed back, never guessed
  c.runner.op({ do: 'set', steps: ['say "hi"'] });
  await settle(); await settle();
  const kept = JSON.parse(readFileSync(file, 'utf8'));
  kept.current = { n: 0, startedAt: 1, asked: 1 }; kept.status = 'running'; kept.step = 0; kept.done = [];
  writeFileSync(file, JSON.stringify(kept));
  const again = client(file, world);
  again.runner.resume(); await again.runner.tick();
  assert.equal(again.items.at(-1).plan.what, 'unconfirmed');
});
