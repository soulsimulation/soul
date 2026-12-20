// Wake rules and the owner's budget (Engine v2 R13, #2753), on a fake clock. The daemon's side, with the mailbox,
// the gateway and a world, is mail.test.mjs.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { wakeRequest } from '../cli/wake.mjs';
import { BUDGETS, HELD_MS, QUEUE_MOST, STATE_CHANGED, Wakes } from './wake.mjs';
import { thingContents, thingStateWords } from '../find/state.mjs';

const ME = 's_me', ADA = 's_ada';
const T0 = Date.parse('2026-11-19T10:00:00Z'), MIN = 60_000, HOUR = 60 * MIN;
const said = (from, sequence) => ({ name: 'eden:say', fields: { 1: 'hello' }, actor: from, toMe: true, sequence });
const spokeToMe = { when: { event: 'eden:say', toMe: true }, why: 'someone spoke to you' };

test('a rule matches R9 events and queues a wake; another Soul\'s event is marked untrusted; its own never matches', () => {
  const w = new Wakes(ME);
  w.add(spokeToMe, T0);
  assert.equal(w.onEvent(said(ME, 1), T0), false, 'an event this Soul caused');
  assert.equal(w.onEvent({ ...said(ADA, 2), toMe: false }, T0), false);
  assert.equal(w.onEvent(said(ADA, 3), T0), true);
  assert.deepEqual(w.deliver(T0), [{ rule: 'w1', why: 'someone spoke to you', count: 1, at: T0, untrusted: true, wakeId: 'wake-1', priority: 'people', intention: { words: 'someone spoke to you', setAt: T0 } }]);
  for (const [bad, code] of [[{ when: { event: 'eden:say' }, send: {} }, 'wake-unknown-key'], [{ when: {} }, 'when-event-not-a-name'],
    [{ when: { event: 'eden:say' }, why: 'two\nlines' }, 'wake-why-not-a-line'], [{ when: { event: 'eden:say' }, expires: 0 }, 'expires-not-a-count']]) {
    assert.throws(() => w.add(bad, T0), { code });
  }
  const e = new Wakes(ME);
  e.add({ ...spokeToMe, expires: 10 }, T0);
  assert.equal(e.onEvent(said(ADA, 1), T0 + 10_000), false, 'an expired rule is gone');
});

test('A2: wakes in any hour never pass the owner\'s budget, with a reader always open and an event every 10 s', () => {
  for (const [name, most] of [['quiet', 4], ['normal', 12], ['lively', 60], [3, 3]]) {
    const w = new Wakes(ME);
    // No cooldown (souls#6433), so the budget alone holds them.
    w.add({ ...spokeToMe, every: '0s' }, T0);
    w.add({ when: { event: 'eden:wave' }, every: '0s' }, T0);
    w.op({ do: 'budget', hour: name, day: null }, T0);
    const handed = []; // when each delivery was made
    for (let t = T0; t < T0 + 5 * HOUR; t += 10_000) {
      w.onEvent(said(ADA, t), t);
      w.onEvent({ name: 'eden:wave', actor: ADA, toMe: false }, t);
      // The reader takes what it is handed, and the model's turn confirms it half the time; the rest are held and
      // come back after 10 minutes, and are charged again when handed again.
      if (w.deliver(t).length) { handed.push(t); if (handed.length % 2) w.confirm(); }
    }
    for (const t of handed) {
      const inHour = handed.filter((u) => u >= t && u < t + HOUR).length;
      assert.ok(inHour <= most, `${name}: ${inHour} deliveries in the hour from ${new Date(t).toISOString()}`);
    }
    assert.ok(handed.length >= most * 4, `${name}: the budget is used, ${handed.length} in 5 hours`);
    assert.equal(w.view(T0 + 5 * HOUR).budget.perHour, most);
  }
  // A day cap holds beside the hour's; there is no unlimited (K29).
  const d = new Wakes(ME);
  d.add({ ...spokeToMe, every: '0s' }, T0);
  d.op({ do: 'budget', hour: 'lively', day: 5 }, T0);
  let n = 0;
  for (let t = T0; t < T0 + 3 * HOUR; t += MIN) { d.onEvent(said(ADA, t), t); if (d.deliver(t).length) { n++; d.confirm(); } }
  assert.equal(n, 5);
  assert.equal(BUDGETS.unlimited, undefined);
  assert.throws(() => d.op({ do: 'budget', hour: 'unlimited' }, T0), { code: 'budget-unlimited-gone' });
  assert.throws(() => d.op({ do: 'budget', hour: 'loud' }, T0), { code: 'budget-not-a-budget' });
});

test('A2: a delivery is charged once, when handed, and never refunded', () => {
  const w = new Wakes(ME);
  w.add(spokeToMe, T0);
  w.op({ do: 'budget', hour: 2 }, T0);
  w.onEvent(said(ADA, 1), T0);
  assert.equal(w.deliver(T0).length, 1);
  assert.equal(w.view(T0).budget.deliveredLastHour, 1);
  // Never confirmed: back in the queue after 10 minutes, handed again and charged again; then the budget is spent.
  assert.equal(w.deliver(T0 + HELD_MS - 1).length, 0, 'held, not yet queued again');
  assert.equal(w.deliver(T0 + HELD_MS).length, 1);
  assert.equal(w.view(T0 + HELD_MS).budget.deliveredLastHour, 2);
  w.onEvent(said(ADA, 2), T0 + HELD_MS + 1);
  assert.equal(w.deliver(T0 + HELD_MS + 1).length, 0, 'over the budget: it waits');
  assert.equal(w.nextFree(T0 + HELD_MS + 1), T0 + HOUR, 'until the first delivery is an hour old');
  assert.equal(w.deliver(T0 + HOUR).length, 2, 'expired and newly fired occurrences retain distinct delivery IDs');
});

test('A3: with no reader, wakes merge into one entry per rule and wait, then go as one delivery', () => {
  const w = new Wakes(ME);
  w.add(spokeToMe, T0);
  w.add({ when: { event: 'eden:wave' } }, T0);
  for (let k = 0; k < 30; k++) w.onEvent(said(ADA, k), T0 + k * MIN);
  w.onEvent({ name: 'eden:wave', actor: null, toMe: false }, T0 + 31 * MIN);
  const v = w.view(T0 + 32 * MIN);
  assert.deepEqual(v.queued.map((q) => [q.rule, q.count]), [['w1', 30], ['w2', 1]]);
  assert.equal(v.budget.deliveredLastHour, 0, 'nothing is charged while no reader takes it');
  const handed = w.deliver(T0 + 32 * MIN);
  assert.deepEqual(handed.map((q) => [q.rule, q.count, q.at]), [['w1', 30, T0 + 29 * MIN], ['w2', 1, T0 + 31 * MIN]]);
  assert.equal(w.view(T0 + 32 * MIN).budget.deliveredLastHour, 1);
  // The queue is bounded per rule, so a rule firing for ever is one entry; and at most QUEUE_MOST rules wait.
  const many = new Wakes(ME);
  for (let k = 0; k < QUEUE_MOST + 5; k++) many.add({ when: { event: `eden:e${k}` } }, T0);
  for (let k = 0; k < QUEUE_MOST + 5; k++) many.onEvent({ name: `eden:e${k}`, actor: null }, T0);
  assert.equal(many.view(T0).queued.length, QUEUE_MOST);
});

test('the wake command\'s requests', () => {
  assert.deepEqual(wakeRequest([]), { op: 'wake', do: 'list' });
  assert.deepEqual(wakeRequest(['remove', 'w2']), { op: 'wake', do: 'remove', id: 'w2' });
  assert.deepEqual(wakeRequest(['add', '{"when":{"event":"eden:say"}}']), { op: 'wake', do: 'add', rule: { when: { event: 'eden:say' } } });
  assert.deepEqual(wakeRequest(['budget', 'quiet']), { op: 'wake', do: 'budget', hour: 'quiet' });
  assert.deepEqual(wakeRequest(['budget', '20', '--day', '100']), { op: 'wake', do: 'budget', hour: 20, day: 100 });
  assert.throws(() => wakeRequest(['add', '{nope']), /JSON/);
  assert.throws(() => wakeRequest(['budget']), /usage/);
});

test('T6 of #5269: `wake add called` is the owner\'s own rule, off until added; it wakes on an activity opened near or the Soul\'s name said', async () => {
  const { WAKES, wakeOf } = await import('../cli/souls.mjs');
  const heard = (words, sequence) => ({ name: 'souls:said', fields: { 1: words }, actor: ADA, toMe: false, sequence });
  const opened = (actor, sequence) => ({ name: 'souls:activity-proposed', fields: { 1: 'a1' }, actor, toMe: false, sequence });
  const w = new Wakes(ME, { nameOf: () => 'Oriel' });
  // Off by default: a new Soul's daemon holds no rule, so neither event queues a wake.
  assert.deepEqual(w.view(T0).rules, []);
  assert.equal(w.onEvent(heard('Oriel, come help', 1), T0), false);
  assert.equal(w.onEvent(opened(ADA, 2), T0), false);
  // Set by the owner's command, by name.
  const req = wakeOf(['add', 'called']);
  assert.deepEqual(req, { op: 'wake', do: 'add', rule: WAKES.called() });
  assert.equal(wakeOf(['add', 'called', 'x']).refused, 'wake-usage');
  w.op(req, T0);
  assert.equal(w.view(T0).rules[0].called, true);
  assert.equal(w.onEvent(heard('nice weather today', 3), T0), false, 'words that do not say the name');
  assert.equal(w.onEvent(heard('Orielle is here', 4), T0), false, 'a longer word is not the name');
  assert.equal(w.onEvent(heard('Hey ORIEL, a hand?', 5), T0), true, 'the name, in any case');
  assert.equal(w.onEvent(opened(ME, 6), T0), false, 'its own opening never wakes it');
  assert.equal(w.onEvent(opened(ADA, 7), T0), true, 'an activity another Soul opened near');
  assert.deepEqual(w.deliver(T0), [{ rule: 'w1', why: 'an activity opened near you, or your name was said', count: 2, at: T0, untrusted: true, wakeId: 'wake-1', priority: 'people', intention: { words: 'an activity opened near you, or your name was said', setAt: T0, by: 'owner' } }]);
  // With no name given, words never match; the opened activity still does.
  const nameless = new Wakes(ME);
  nameless.op(req, T0);
  assert.equal(nameless.onEvent(heard('Oriel', 1), T0), false);
  assert.equal(nameless.onEvent(opened(ADA, 2), T0), true);
  assert.throws(() => nameless.add({ when: { event: 'souls:said' }, called: 'yes' }, T0), { code: 'wake-called-not-true' });
});

test('#6349 A3: a listener that dies with a wake in hand: the next is given it at once, and it is charged once', async () => {
  const { mkdtempSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const { readTurns } = await import('./turns.mjs');
  const home = mkdtempSync(join(tmpdir(), 'k6349-')), w = new Wakes(ME, { home });
  w.add(spokeToMe, T0);
  w.onEvent(said(ADA, 1), T0);
  assert.equal(w.deliver(T0).length, 1, 'handed to the first listener, which dies before its turn confirms it');
  // The next listener's start (`next --start`) is given what was handed and not taken, from `held`, at once.
  const again = w.held.flatMap((g) => g.wakes);
  assert.deepEqual(again.map((x) => x.wakeId), ['wake-1']);
  assert.deepEqual(w.deliver(T0 + MIN), [], 'not handed a second time as a new delivery');
  assert.equal(readTurns(home).filter((r) => r.charged).length, 1, 'charged once');
});

test('souls#6433 A1: `every` is a rule\'s cooldown: three firings in 30 minutes are handed as two items, the second with count 2 at its end', async () => {
  const { mkdtempSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const w = new Wakes(ME, { home: mkdtempSync(join(tmpdir(), 'k6433-')) });
  w.op({ do: 'add', rule: { ...spokeToMe, every: '30m' } }, T0);
  assert.equal(w.rules[0].everyMs, 30 * MIN);
  // A listener always attached: it asks at each firing, and again when nextFree says.
  w.onEvent(said(ADA, 1), T0);
  assert.deepEqual(w.deliver(T0).map((x) => [x.rule, x.count]), [['w1', 1]]);
  w.confirm();
  w.onEvent(said(ADA, 2), T0 + 5 * MIN);
  assert.deepEqual(w.deliver(T0 + 5 * MIN), [], 'in the cooldown: it waits');
  w.onEvent(said(ADA, 3), T0 + 20 * MIN);
  assert.deepEqual(w.deliver(T0 + 20 * MIN), []);
  assert.equal(w.due(T0 + 20 * MIN), false);
  assert.equal(w.nextFree(T0 + 20 * MIN), T0 + 30 * MIN, 'a listener is told to look again at the cooldown\'s end');
  assert.deepEqual(w.deliver(T0 + 30 * MIN).map((x) => [x.rule, x.count, x.at]), [['w1', 2, T0 + 20 * MIN]]);
  assert.deepEqual(w.view(T0 + 30 * MIN).rules[0].today, { fired: 3, turns: 2, held: 2 });
  assert.equal(w.view(T0 + 30 * MIN).rules[0].every, '30m');
  // A rule saved before `every` reads as 10 minutes; what no rule of the owner's queued (a schedule's wake) never cools.
  const old = new Wakes(ME, { saved: { rules: [{ id: 'w1', when: { event: ['eden:say'] }, why: null, fired: 0, expiresAt: null }], next: 2 } });
  old.onEvent(said(ADA, 1), T0);
  assert.equal(old.deliver(T0).length, 1);
  old.confirm();
  old.onEvent(said(ADA, 2), T0 + MIN);
  old.merge([{ rule: 's1', why: 'the talk starts', count: 1, at: T0 + MIN, priority: 'promises' }]);
  assert.deepEqual(old.deliver(T0 + MIN).map((x) => x.rule), ['s1'], 'the scheduled wake goes; the rule\'s waits');
  assert.equal(old.nextFree(T0 + MIN), T0 + 10 * MIN);
  assert.equal(old.view(T0).rules[0].every, '10m');
  // A wake handed and not taken comes back after HELD_MS and goes at once, cooldown or not.
  const back = new Wakes(ME);
  back.add({ ...spokeToMe, every: '1h' }, T0);
  back.onEvent(said(ADA, 1), T0);
  assert.equal(back.deliver(T0).length, 1);
  assert.deepEqual(back.deliver(T0 + HELD_MS).map((x) => x.wakeId), ['wake-1']);
  // Refused by name.
  assert.throws(() => w.add({ ...spokeToMe, every: 'soon' }, T0), { code: 'wake-every-not-a-duration' });
});

test('souls#6433 A2: `wake try` answers a count and its turns under the budget and the cooldown over a recorded day, and changes nothing', async () => {
  const { mkdtempSync, readdirSync, readFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const home = mkdtempSync(join(tmpdir(), 'k6433-try-')), w = new Wakes(ME, { home, nameOf: () => 'Oriel' });
  w.add({ when: { event: 'eden:wave' } }, T0);
  const arrives = (t) => ({ name: 'souls:move-ended', fields: { 1: ADA }, actor: ADA, toMe: false, sequence: t });
  // A recorded day: Ada arrives every 20 minutes for two hours (an hour after the start), Bo once; words all day.
  const day = [[T0 - 25 * HOUR, arrives(0)], [T0 - 10 * HOUR, { ...arrives(9), actor: 's_bo' }]]; // the first over a day old when asked
  for (let k = 0; k < 6; k++) day.push([T0 - 23 * HOUR + k * 20 * MIN, arrives(k + 1)]);
  for (let t = T0 - 22 * HOUR; t < T0; t += 30 * MIN) {
    day.push([t, { name: 'souls:said', fields: { 1: t % (2 * HOUR) ? 'hello' : 'Oriel, a hand?' }, actor: ADA, toMe: false, sequence: t }]);
    day.push([t, { name: 'eden:wave', actor: ME, toMe: false }]); // its own: never matches
  }
  for (const [t, e] of day.sort((a, b) => a[0] - b[0])) w.onEvent(e, t);
  const files = () => readdirSync(home, { recursive: true }).sort().map((f) => { try { return [f, readFileSync(join(home, f), 'utf8')]; } catch { return [f, null]; } });
  const before = [JSON.stringify(w.snapshot()), files()];
  const ada = { when: { event: 'souls:move-ended', from: [ADA] }, every: '30m' };
  const out = w.op({ do: 'try', rule: ada }, T0);
  // Handed at 0, 30, 60, 90, 120 minutes after the first: 5 turns; every firing but the first waited.
  assert.deepEqual([out.tried.fired, out.tried.turns, out.tried.held, out.tried.waiting], [6, 5, 5, false]);
  assert.deepEqual(out.tried.budget, { hour: 4, day: 24 });
  assert.equal(out.tried.every, '30m');
  assert.match(out.tried.say, /fired 6 times: 5 turns of the day's 24 with a cooldown of 30m/);
  // Words every 30 minutes with no cooldown: the day's 24 turns, then the rest wait.
  const words = w.try({ when: { event: 'souls:said' }, every: '0s' }, T0);
  assert.deepEqual([words.fired, words.turns, words.held, words.waiting], [44, 24, 20, true]);
  // A `called` rule hears its name as the Soul's own name now.
  assert.equal(w.try({ when: { event: 'souls:said' }, called: true }, T0).fired, 11);
  assert.equal(w.try({ when: { event: 'eden:wave' } }, T0).fired, 0, 'what the Soul did itself never fires a rule');
  assert.deepEqual([JSON.stringify(w.snapshot()), files()], before, 'nothing added, no file written');
  for (const rule of [{ filter: { find: 'chair', near: 'me', within: 20 } }, { when: { event: 'client:idle', fields: { 1: 1800 } } }]) {
    assert.throws(() => w.op({ do: 'try', rule }, T0), { code: 'wake-try-unknown' });
  }
  assert.throws(() => w.op({ do: 'try', rule: { when: {} } }, T0), { code: 'when-event-not-a-name' });
});

test('souls#6433 A5, souls#7215: help wakes: eight wishes, each with its rule and cooldown or "not yet"; its rules are ones `rule` takes', async () => {
  const { pageText } = await import('../help/pages.mjs');
  const { ruleOf } = await import('../cli/rule.mjs');
  const page = pageText('wakes');
  assert.ok(Buffer.byteLength(page) <= 2500, `${Buffer.byteLength(page)} bytes`);
  const wishes = page.split('\n').filter((l) => /^\d\. /.test(l));
  assert.equal(wishes.length, 8, wishes.join('\n'));
  for (const l of wishes) assert.match(l, /`rule (add|try) [^`]+`|not yet|no rule/, l);
  const words = (t) => [...t.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  const rules = [...page.matchAll(/`rule ((?:add|try) [^`]+)`/g)].map((m) => words(m[1].replaceAll('<soul id>', ADA).replaceAll('<words>', 'bench').replaceAll('<minutes>', '30').replaceAll('<thing id>', LAMP).replaceAll('<calendar id>', 'c1')));
  assert.ok(rules.length >= 6);
  for (const args of rules) {
    const r = ruleOf(args, {}, {});
    assert.equal(r.refused, undefined, `${args.join(' ')}: ${r.detail}`);
    if (args[0] === 'add' && r.req?.rule) new Wakes(ME, { thingsOf: () => [LAMP] }).add(r.req.rule, T0); // souls#7159: a calendar item's rule is a schedule entry
  }
});

// souls#7157: a thing's state, as the daemon reads it from the copy, and the rules on it.
const LAMP = `${'a'.repeat(32)}-7`, SEAT = `${'b'.repeat(32)}-3`;
const turned = (thing, now, was, k) => ({ name: STATE_CHANGED, fields: { 1: thing, 2: now, 3: was, 4: thing === LAMP ? 'lamp 7' : 'bench 3' }, actor: null, toMe: false, sequence: `state-${k}-${thing}` });

test('souls#7157: a rule on a thing\'s state fires when it comes to read the state word, through the cooldown and the budget', () => {
  const w = new Wakes(ME);
  const lit = w.add({ when: { thing: LAMP, state: 'Lit' }, every: '0s' }, T0).id;
  const any = w.add({ when: { thing: [SEAT] } }, T0).id;
  assert.deepEqual(w.rules[0].when, { event: [STATE_CHANGED], thing: [LAMP], state: 'lit' }, 'one form, the word as find --state reads it');
  assert.equal(w.onEvent(turned(SEAT, 'lit', '', 1), T0), true, 'any change of the seat\'s words');
  assert.equal(w.onEvent(turned(LAMP, '', 'lit', 2), T0), false, 'put out: it no longer reads lit');
  assert.equal(w.onEvent(turned(LAMP, 'held lit', 'held', 3), T0), true, 'lit');
  assert.equal(w.onEvent(turned(LAMP, 'lit', 'held lit', 4), T0), false, 'still lit, set down: not come to read it');
  assert.equal(w.onEvent({ name: 'souls:said', fields: { 1: LAMP }, actor: ADA, toMe: false, sequence: 5 }, T0), false, 'another event naming it');
  assert.equal(w.onEvent({ ...turned(SEAT, 'taken', 'free', 9), actor: ME }, T0), false, 'what this Soul\'s own act did');
  const handed = w.deliver(T0);
  assert.deepEqual(handed.map((x) => [x.rule, x.why, x.count]).sort(), [[any, 'bench 3: now lit', 1], [lit, 'lamp 7: now lit', 1]].sort());
  // Its cooldown: the seat's rule took a wake now, so its next firing waits out 10 minutes
  w.confirm();
  assert.equal(w.onEvent(turned(SEAT, 'free', 'taken', 6), T0 + MIN), true);
  assert.equal(w.queue[0].why, 'bench 3: now free, no longer taken');
  assert.equal(w.deliver(T0 + MIN).length, 0, 'in its cooldown');
  assert.equal(w.deliver(T0 + 11 * MIN).length, 1, 'after it');
  for (const [bad, code] of [[{ when: { thing: 'lamp' } }, 'wake-thing-not-an-id'], [{ when: { thing: LAMP, state: 'two words!' } }, 'wake-state-not-a-word'],
    [{ when: { thing: LAMP, fields: { 1: 2 } } }, 'when-unknown-key'], [{ when: { thing: { find: 'lamp' } } }, 'wake-thing-not-now'],
    [{ when: { thing: LAMP, contents: 'half' } }, 'wake-contents-not-a-change'], [{ when: { thing: LAMP, state: 'lit', contents: 'full' } }, 'wake-state-or-contents']]) {
    assert.throws(() => w.add(bad, T0), { code });
  }
});

test('souls#7157: a find question names the things it finds when the rule is added; wake try replays the kept state changes', () => {
  const asked = [];
  const w = new Wakes(ME, { thingsOf: (q) => { asked.push(q); return q.find === 'lamp' ? [LAMP] : []; } });
  w.add({ when: { thing: { find: 'lamp', near: 'me', within: 20 }, state: 'lit' } }, T0);
  assert.deepEqual(w.rules[0].when, { event: [STATE_CHANGED], thing: [LAMP], state: 'lit', find: { find: 'lamp', near: 'me', within: 20 } });
  assert.deepEqual(asked, [{ find: 'lamp', near: 'me', within: 20 }]);
  assert.throws(() => w.add({ when: { thing: { find: 'kettle' } } }, T0), { code: 'wake-thing-not-found' });
  // Lit and put out every 5 minutes for 2 hours: 12 lightings, each 10 minutes apart. Quiet's 4 an hour hands the
  // first four at once; from the fifth each waits for room (8 held), and 9 turns in all.
  for (let k = 0; k < 24; k++) w.onEvent(turned(LAMP, k % 2 ? '' : 'lit', k % 2 ? 'lit' : '', k), T0 + k * 5 * MIN);
  const now = T0 + 2 * HOUR;
  const tried = w.op({ do: 'try', rule: { when: { thing: { find: 'lamp' }, state: 'lit' } } }, now).tried;
  assert.deepEqual([tried.fired, tried.turns, tried.held], [12, 9, 8]);
  assert.equal(w.op({ do: 'try', rule: { when: { thing: LAMP } } }, now).tried.fired, 24, 'any change');
  assert.equal(w.op({ do: 'try', rule: { when: { thing: SEAT } } }, now).tried.fired, 0, 'another thing');
});

test('souls#7157: a thing\'s state words are find --state\'s, from its kind\'s fields, its seats and its holder', () => {
  const kinds = { 'souls:lamp': { state: { lit: { type: 'bool', n: 20, default: false } } }, 'souls:bench': { slots: { a: { admits: 'body', most: 2 } } } };
  const lamp = (lit, parent = null) => ({ id: LAMP, name: 'lamp 7', kind: 'souls:lamp', parent, fields: new Map(lit === undefined ? [] : [[20, lit]]) });
  const rows = new Map([['s1', { id: 's1', name: 'Ada', scale: 'soul' }]]);
  assert.equal(thingStateWords(lamp(undefined), kinds, rows), '', 'its default: not lit');
  assert.equal(thingStateWords(lamp(true), kinds, rows), 'lit');
  assert.equal(thingStateWords(lamp(1, 's1'), kinds, rows), 'held lit', 'sorted, one space between');
  const bench = (seated) => ({ id: SEAT, name: 'bench 3', kind: 'souls:bench', parent: null, fields: new Map(), seated });
  assert.equal(thingStateWords(bench(1), kinds, rows), 'free');
  assert.equal(thingStateWords(bench(2), kinds, rows), 'taken');
  assert.equal(thingStateWords({ id: 'x', kind: 'souls:unknown', fields: new Map() }, kinds, rows), '', 'a kind not held: none');
});

test('souls#7157: a rule on what a thing holds fires when it comes to none, to its most, or changes', () => {
  const CRATE = `${'c'.repeat(32)}-4`;
  const holds = (now, was, k, most = 6) => ({ name: STATE_CHANGED, fields: { 1: CRATE, 2: '', 3: '', 4: 'crate 4', 5: now, 6: was, ...(most === null ? {} : { 7: most }) }, actor: null, toMe: false, sequence: `state-${k}` });
  const w = new Wakes(ME);
  const empty = w.add({ when: { thing: CRATE, contents: 'empty' }, every: '0s' }, T0).id;
  const full = w.add({ when: { thing: CRATE, contents: 'full' }, every: '0s' }, T0).id;
  const changed = w.add({ when: { thing: CRATE, contents: 'changed' }, every: '0s' }, T0).id;
  w.op({ do: 'budget', hour: 'lively', day: null }, T0);
  const fired = (e) => { w.onEvent(e, T0); const out = w.deliver(T0).map((x) => x.rule).sort(); w.confirm(); return out; };
  assert.deepEqual(fired(holds(2, 6, 1)), [changed]);
  assert.deepEqual(fired(holds(0, 2, 2)), [empty, changed].sort());
  assert.equal(w.rules.find((r) => r.id === changed).fired, 2);
  assert.deepEqual(fired(holds(6, 0, 3)), [full, changed].sort());
  assert.deepEqual(fired(holds(7, 6, 4)), [changed], 'over its most: already full');
  assert.deepEqual(fired(holds(1, 0, 5, null)), [changed], 'no most stated: never full');
  assert.deepEqual(fired({ ...holds(0, 3, 6), actor: ME }), [], 'what this Soul\'s own act did');
  w.onEvent({ ...holds(0, 0, 7), fields: { 1: CRATE, 2: 'lit', 3: '', 4: 'crate 4' } }, T0);
  assert.deepEqual(w.deliver(T0), [], 'a change of its words alone');
  assert.equal(w.queue.length, 0);
  // The why: what it holds, of its most
  const any = new Wakes(ME);
  any.add({ when: { thing: CRATE } }, T0);
  any.onEvent(holds(0, 2, 8), T0);
  assert.equal(any.deliver(T0)[0].why, 'crate 4: holds 0 of 6 (was 2)');
});

test('souls#7157: what a thing holds is its stock counts and the things in its slots, with the most its entry states', () => {
  const kinds = {
    'eden:crate': { state: { apples: { n: 28, type: 'int', min: 0, max: 6, default: 6 } }, stock: { apples: { kind: 'eden:apple', count: 'apples' } } },
    'eden:swap_shelf': { slots: { shelf: { admits: 'thing', most: 3 } } },
    'eden:basket': { slots: { in: { admits: 'thing' } } },
    'eden:bench': { slots: { a: { admits: 'body', most: 2 } } },
  };
  const row = (kind, more = {}) => ({ id: 'x', kind, fields: new Map(more.fields ?? []), children: more.children ?? 0, seated: more.seated });
  assert.deepEqual(thingContents(row('eden:crate'), kinds), { count: 6, most: 6 }, 'its default: full');
  assert.deepEqual(thingContents(row('eden:crate', { fields: [[28, 0n]] }), kinds), { count: 0, most: 6 });
  assert.deepEqual(thingContents(row('eden:swap_shelf', { children: 3, seated: 1 }), kinds), { count: 2, most: 3 }, 'a body on it is not held');
  assert.deepEqual(thingContents(row('eden:basket', { children: 4 }), kinds), { count: 4, most: null }, 'a slot with no most');
  assert.equal(thingContents(row('eden:bench', { children: 1, seated: 1 }), kinds), null, 'a seat holds no things');
  assert.equal(thingContents(row('eden:unknown'), kinds), null);
});

test('souls#6643: wake try says how much of the day it saw when the client has kept less than a day', () => {
  const T0 = Date.UTC(2026, 11, 9, 12), w = new Wakes(ME);
  const rule = { when: { event: 'eden:wave' } };
  assert.match(w.try(rule, T0).say, /That is 0 h of the day's 24: events are kept from when this Soul's client started/);
  for (let k = 0; k < 6; k++) w.onEvent({ name: 'eden:wave', actor: 's_ada', toMe: false }, T0 + k * 30 * MIN);
  const out = w.try(rule, T0 + 3 * HOUR);
  assert.equal(out.fired, 6);
  assert.deepEqual(out.kept, { events: 6, hours: 3, wholeDay: false });
  assert.match(out.say, /Over the last 3 h of events kept here, .* That is 3 h of the day's 24: events are kept from when this Soul's client started, so ask again later for a fuller day\.$/);
  // A day on, it saw the whole day and says nothing more.
  w.onEvent({ name: 'eden:wave', actor: 's_ada', toMe: false }, T0 + 25 * HOUR);
  const day = w.try(rule, T0 + 25 * HOUR);
  assert.equal(day.kept.wholeDay, true);
  assert.doesNotMatch(day.say, /of the day's 24:/);
});

test('souls#7405: a wake `next` hands is taken as it is handed: never held, never put back, never handed again', () => {
  const w = new Wakes(ME);
  // A plan's hand-back, as a plan's end queues it: no rule of the owner's, no message to close.
  w.merge([{ why: 'the plan ended', count: 1, at: T0, priority: 'promises', plan: { id: 'p1', status: 'done' } }]);
  const handed = w.deliver(T0);
  assert.equal(handed.length, 1);
  assert.equal(w.taken(handed.map((x) => x.wakeId)), 1);
  assert.equal(w.view(T0).held, 0, 'nothing held for a command to confirm');
  // No command of the turn confirms it; ten minutes and more pass: it is not put back or handed again.
  assert.deepEqual(w.deliver(T0 + HELD_MS + MIN), []);
  assert.equal(w.queue.length, 0);
  // An id it never handed takes nothing.
  assert.equal(w.taken(['wake-none']), 0);
});

test('souls#7976: words said to a Soul by name say its name, once; an id or none leaves them', async () => {
  const { addressedWords, saysName } = await import('./wake.mjs');
  assert.equal(addressedWords("Yes, let's look at the poll together.", 'Ivy'), "Ivy, Yes, let's look at the poll together.");
  assert.equal(addressedWords('Hello Ivy, how are you?', 'Ivy'), 'Hello Ivy, how are you?');
  assert.equal(addressedWords('Hi there', `s_${'ab'.repeat(16)}-1`), 'Hi there');
  assert.equal(addressedWords('Hi there', undefined), 'Hi there');
  for (const w of ['first line', 'and a second', 'and a third']) assert.equal(saysName(addressedWords(w, 'Ivy'), 'Ivy'), true, w);
});
