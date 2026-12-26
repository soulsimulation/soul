// K29 (#6080): one turn budget for the home. Two Souls' wakes, Away's turns and the pause, over one list; no world.
import { strict as assert } from 'node:assert';
import fs, { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, test } from 'node:test';
import { Wakes } from './wake.mjs';
import { budgetOf, chargeTurn, readAutomation, readTurns, recordTurn, setAutomation, unchargedWhy } from './turns.mjs';
import { Away } from '../daemon/away.mjs';

const MIN = 60_000, HOUR = 3_600_000, T0 = Date.UTC(2026, 11, 5, 12);
const homeDir = () => mkdtempSync(join(tmpdir(), 'k29-'));
const fire = (w, why, at) => w.merge([{ rule: why, why, count: 1, at }]);

test('one budget for the home: two Souls\' deliveries count on one list, 4 an hour by default', () => {
  const home = homeDir(), a = new Wakes('s_a', { home }), b = new Wakes('s_b', { home });
  for (let k = 0; k < 3; k++) { fire(a, `a${k}`, T0 + k); assert.equal(a.deliver(T0 + k).length, 1); a.confirm(); }
  fire(b, 'b0', T0 + 10); assert.equal(b.deliver(T0 + 10).length, 1, 'the fourth turn, from the other Soul');
  fire(b, 'b1', T0 + 11); assert.equal(b.deliver(T0 + 11).length, 0, 'the fifth waits, whichever Soul');
  fire(a, 'a3', T0 + 12); assert.equal(a.deliver(T0 + 12).length, 0);
  assert.equal(b.nextFree(T0 + 11), T0 + HOUR, 'free again an hour after the first');
  assert.equal(a.deliver(T0 + HOUR).length, 0, 'K59: then the Soul with more charged today gives way');
  assert.equal(b.deliver(T0 + HOUR).length, 2, 'to the one that waited with fewer (its unconfirmed wake comes again with it)');
  const rows = readTurns(home);
  assert.deepEqual(rows.map((r) => [r.souls[0], r.mode, r.charged]), [['s_a', 'live', true], ['s_a', 'live', true], ['s_a', 'live', true], ['s_b', 'live', true], ['s_b', 'live', true]]);
  assert.equal(rows[3].cause, 'b0', 'each row says what caused it');
  const v = b.view(T0 + HOUR).budget;
  assert.deepEqual([v.hour, v.day, v.home, v.deliveredLast24h], [4, 24, true, 5]);
});

test('a delivery that holds an owner\'s message is free, and a turn that found nothing is counted, never charged', () => {
  const home = homeDir(), w = new Wakes('s_a', { home });
  for (let k = 0; k < 6; k++) { fire(w, `x${k}`, T0 + k); assert.equal(w.deliver(T0 + k, { charge: false }).length, 1); w.confirm(); }
  recordTurn(home, { at: T0 + 7, cause: 'a wait reached its time limit', souls: ['s_a'], charged: false, why: 'found nothing' });
  const b = budgetOf(readAutomation(home), readTurns(home), T0 + 8);
  assert.deepEqual([b.spentLastHour, b.hourLeft], [0, 4]);
  assert.equal(readTurns(home).length, 7, 'all seven are listed');
  assert.equal(readTurns(home)[0].why, 'with an owner message');
});

test('the budget: named levels, at most 60 an hour and 1440 a day, no unlimited, and never set by an unattended turn', () => {
  const home = homeDir(), w = new Wakes('s_a', { home });
  assert.deepEqual(readAutomation(home).budget, { hour: 4, day: 24, default: true });
  w.op({ do: 'budget', hour: 'lively' }, T0);
  assert.deepEqual(readAutomation(home).budget, { hour: 60, day: 60 }, 'a day limit always stands, raised to the hour');
  w.op({ do: 'budget', hour: 12, day: 100 }, T0);
  assert.deepEqual(readAutomation(home).budget, { hour: 12, day: 100 });
  assert.throws(() => w.op({ do: 'budget', hour: 'unlimited' }, T0), { code: 'budget-unlimited-gone' });
  assert.throws(() => w.op({ do: 'budget', hour: 61 }, T0), { code: 'budget-not-a-budget' });
  assert.throws(() => w.op({ do: 'budget', hour: 4, day: 1441 }, T0), { code: 'budget-day-not-a-count' });
  assert.throws(() => w.op({ do: 'budget', hour: 'quiet', away: { turnId: 't', generation: 'g' } }, T0), { code: 'automation-owner-only' });
  assert.throws(() => setAutomation(home, { paused: true }, { unattended: true }), { code: 'automation-owner-only' });
  assert.deepEqual(readAutomation(home).budget, { hour: 12, day: 100 }, 'nothing changed by the refusals');
});

test('pause holds every wake, reflex, scheduled act and Away turn; the owner\'s own act passes; resume hands what waited', () => {
  const home = homeDir(), wakes = new Wakes('s_a', { home });
  const mode = { enabled: true, generation: 'g1' };
  const a = new Away({ state: {}, wakes, save: () => {}, barrier: () => mode, mail: () => [], now: () => T0 });
  fire(wakes, 'meet for dinner', T0);
  setAutomation(home, { paused: true }, { now: T0 }); wakes.turns.read = null;
  assert.deepEqual(wakes.deliver(T0, { charge: false }), [], 'not even a free delivery while paused');
  assert.equal(wakes.due(T0), false);
  assert.equal(wakes.nextFree(T0), T0 + 1000, 'looked at again each second');
  assert.throws(() => a.authorize(null, true), { code: 'automation-paused' }, 'a reflex or a scheduled act');
  assert.equal(a.authorize(null, false), true, 'the owner\'s own act');
  assert.throws(() => a.op({ do: 'claim', generation: 'g1', turnId: 't1', wakeIds: ['wake-1'] }), { code: 'automation-paused' });
  assert.equal(a.op({ do: 'snapshot' }).restingReason, 'automation-paused');
  setAutomation(home, { paused: false }); wakes.turns.read = null;
  a.presence({ do: 'claim', sessionId: 'owner' });
  assert.equal(a.ownerWakes().length, 1, 'resumed: handed within the budget');
  assert.equal(readTurns(home).length, 1);
});

test('an Away turn is charged to the same list, so live turns and Away together stay within the one budget', () => {
  const home = homeDir(), wakes = new Wakes('s_a', { home });
  const mode = { enabled: true, generation: 'g1' };
  const a = new Away({ state: {}, wakes, save: () => {}, barrier: () => mode, mail: () => [], now: () => T0 });
  for (let k = 0; k < 4; k++) recordTurn(home, { at: T0 - k * MIN, cause: 'wake', souls: ['s_a', 's_b'], mode: 'away', charged: true, turnId: `t${k}` });
  fire(wakes, 'meet for dinner', T0);
  assert.equal(a.ownerWakes().length, 0, 'a live delivery waits once Away spent the hour');
  const claimed = a.op({ do: 'claim', generation: 'g1', turnId: 't9', wakeIds: [wakes.queue[0].wakeId] });
  assert.deepEqual(claimed.pending, [], 'and so does another Away turn');
});

// #6349: the check and the charge are one step under the home's lock. Five Souls' background processes, each handed a
// wake at the same moment with one turn left in the hour: one is delivered, four stay queued, in every round.
test('five Souls woken together with one turn left: one is charged, the four others stay queued', async () => {
  const { spawn } = await import('node:child_process');
  const wakeUrl = new URL('./wake.mjs', import.meta.url).href;
  // Each child: on a line {home, at, go}, waits for the shared start time, fires one wake and asks for a delivery.
  const child = `
    import { Wakes } from ${JSON.stringify(wakeUrl)};
    import { createInterface } from 'node:readline';
    const soul = process.argv[1];
    for await (const line of createInterface({ input: process.stdin })) {
      const { home, at, go } = JSON.parse(line);
      const w = new Wakes(soul, { home });
      w.merge([{ rule: 'r', why: 'an event where five stand', count: 1, at }]);
      while (Date.now() < go) { /* all five start together */ }
      const handed = w.deliver(at).length;
      process.stdout.write(JSON.stringify({ handed, queued: w.queue.length }) + '\\n');
    }`;
  const souls = ['s_a', 's_b', 's_c', 's_d', 's_e'];
  const kids = souls.map((s) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', child, s], { stdio: ['pipe', 'pipe', 'inherit'] });
    const lines = []; let buf = '', want = null, ended = null;
    p.stdout.on('data', (d) => { buf += d; let k; while ((k = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, k))); buf = buf.slice(k + 1); want?.(); } });
    // souls#6700: a child that ends (an error it threw is on stderr) fails the round; it is never waited for.
    p.on('exit', (code, signal) => { ended = `${s} ended (${code ?? signal})`; want?.(); });
    const next = () => new Promise((ok, fail) => {
      const take = () => { if (lines.length) { want = null; ok(lines.shift()); } else if (ended) { want = null; fail(new Error(ended)); } };
      want = take; take();
    });
    return { p, next };
  });
  try {
    const charged = [];
    for (let round = 0; round < 20; round++) {
      const home = homeDir(), at = Date.now();
      for (let k = 1; k <= 3; k++) recordTurn(home, { at: at - k * MIN, cause: 'earlier', souls: ['s_z'], charged: true });
      const go = Date.now() + (round ? 100 : 500); // the first round waits for the five to load
      for (const k of kids) k.p.stdin.write(JSON.stringify({ home, at, go }) + '\n');
      const got = await Promise.all(kids.map((k) => k.next()));
      const n = readTurns(home).filter((r) => r.charged).length;
      charged.push(n);
      assert.ok(n <= 4, `round ${round}: ${n} charged turns where the budget is 4`);
      assert.equal(got.filter((g) => g.handed === 1).length, n - 3, `round ${round}: a wake delivered is a wake charged`);
      assert.equal(got.filter((g) => g.queued === 1).length, 5 - (n - 3), `round ${round}: the others' wakes stay queued`);
    }
    assert.ok(charged.some((n) => n === 4), `the one turn left is used: ${charged.join(' ')}`);
  } finally { for (const k of kids) k.p.kill(); }
});

test('#6349 A4: a delivery of only a person\'s words is handed with the budget spent, and listed once, uncharged', () => {
  const home = homeDir();
  for (let k = 0; k < 4; k++) recordTurn(home, { at: T0 - k * MIN, cause: 'wake', souls: ['s_a'], charged: true });
  assert.equal(chargeTurn(home, { at: T0, cause: 'a wake', souls: ['s_a'] }, { soul: 's_a' }), null, 'a charged turn is refused');
  const called = { kind: 'called', from: 'Otto', words: 'Wren, come here' };
  assert.equal(unchargedWhy([called]), 'a person');
  assert.equal(unchargedWhy([{ kind: 'invite', from: 'Otto' }]), 'a person');
  assert.equal(unchargedWhy([{ kind: 'act-end' }]), 'an act\'s end');
  // souls#7209: an activity's end (a member line with its try) is a reason; a member's other words are not.
  assert.equal(unchargedWhy([{ kind: 'member', what: 'ended', try: 'leave a-1' }]), 'an activity\'s end');
  assert.equal(unchargedWhy([{ kind: 'member', what: 'event-changed', try: 'calendar not-coming a-1' }]), 'an event it is coming to changed');
  assert.equal(unchargedWhy([{ kind: 'member', what: 'joined', who: 'Ada' }]), null);
  assert.equal(unchargedWhy([called, { kind: 'mail', id: 'm1' }]), 'with an owner message');
  assert.equal(unchargedWhy([{ kind: 'daemon' }, { ...called, again: true }]), null, 'nothing new for a turn');
  assert.ok(chargeTurn(home, { at: T0, cause: 'called from Otto', souls: ['s_a'], charged: false, why: unchargedWhy([called]) }, { soul: 's_a' }));
  const rows = readTurns(home).filter((r) => !r.charged);
  assert.deepEqual(rows.map((r) => [r.charged, r.why]), [[false, 'a person']]);
});

test('#6349: the lock of the home is taken over from a holder that ended, and not had while one lives', async () => {
  const { takeHomeLock, withHomeLock } = await import('../home/lock.mjs');
  const { writeFileSync } = await import('node:fs');
  const home = homeDir(), release = takeHomeLock(home, 'turns');
  assert.ok(release);
  assert.equal(takeHomeLock(home, 'turns'), null, 'held');
  assert.equal(withHomeLock(home, 'turns', () => 'ran', { waitMs: 20 }), null, 'not had in time: not run');
  release();
  assert.equal(withHomeLock(home, 'turns', () => 'ran'), 'ran');
  takeHomeLock(home, 'turns');
  writeFileSync(join(home, 'locks', 'turns.lock', 'holder.json'), JSON.stringify({ pid: 2 ** 31 - 2, token: 'gone' }));
  assert.ok(takeHomeLock(home, 'turns'), 'a holder that ended');
});

// soulsimulation/soulsimulation#9871: read as "no settings yet", a file that could not be read unpaused every Soul, and
// the next change wrote the defaults over the owner's pause, budget and shares.
const FULL = { budget: { hour: 2, day: 10 }, paused: true, pausedAt: T0, shares: { s_a: 6 } };
const UNREAD = {
  'held by another program': { code: 'EPERM' }, 'not the reader\'s to open': { code: 'EACCES' }, 'a folder': { code: 'EISDIR' },
  'cut short': { text: JSON.stringify(FULL).slice(0, 20) }, 'empty': { text: '' }, 'no settings in it': { text: 'null' }, 'a list': { text: '[]' }, 'a pause that is neither yes nor no': { text: '{"paused":"yes"}' },
};
for (const [how, { code, text }] of Object.entries(UNREAD)) {
  test(`automation.json ${how}: nothing runs by itself and no change is written over it; the owner's own act passes`, (t) => {
    const home = homeDir(), file = join(home, 'automation.json');
    t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); rmSync(home, { recursive: true, force: true }); });
    const held = text ?? JSON.stringify(FULL);
    writeFileSync(file, held);
    if (code) {
      const real = fs.readFileSync;
      mock.method(Atomics, 'wait', () => 'timed-out'); // the tries again, without their second
      mock.method(fs, 'readFileSync', (at, ...more) => { if (at === file) throw Object.assign(new Error(code), { code }); return real(at, ...more); });
      syncBuiltinESMExports();
    }
    const wakes = new Wakes('s_a', { home }), a = new Away({ state: {}, wakes, save: () => {}, barrier: () => ({ enabled: true, generation: 'g1' }), mail: () => [], now: () => T0 });
    fire(wakes, 'meet for dinner', T0);
    assert.equal(readAutomation(home).paused, true);
    assert.deepEqual(wakes.deliver(T0), []);
    assert.equal(chargeTurn(home, { at: T0, cause: 'a wake', souls: ['s_a'] }, { soul: 's_a' }), null, 'no turn is charged');
    assert.throws(() => a.authorize(null, true), (e) => e.code === 'automation-paused' && /automation\.json (is damaged|cannot be read)/.test(e.message), 'a reflex or a scheduled act');
    assert.throws(() => a.op({ do: 'claim', generation: 'g1', turnId: 't1', wakeIds: ['wake-1'] }), { code: 'automation-paused' });
    assert.equal(a.authorize(null, false), true, 'the owner\'s own act');
    // whichever change is asked: refused, with what to do inside the 200 characters a command prints
    const says = code ? /cannot be read \(E[A-Z]+\): run the same command again; refused again, .*tell your owner$/ : /is damaged: your owner can put back a copy, or remove it .* set the budget, shares and pause again$/;
    for (const change of [{ share: { soul: 's_b', n: 3 } }, { hour: 12 }, { paused: true }, { paused: false }]) {
      assert.throws(() => setAutomation(home, change), (e) => e.code === 'automation-unread' && /nothing was changed/.test(e.message) && says.test(e.message) && e.message.length <= 200, JSON.stringify(change));
    }
    assert.throws(() => wakes.op({ do: 'budget', hour: 12 }, T0), { code: 'automation-unread' });
    mock.restoreAll(); syncBuiltinESMExports();
    assert.equal(readFileSync(file, 'utf8'), held, 'the file is as it was');
    if (!code) return;
    assert.deepEqual(readAutomation(home), FULL, 'read again, the owner\'s settings are all there');
    assert.deepEqual(setAutomation(home, { share: { soul: 's_b', n: 3 } }), { ...FULL, shares: { s_a: 6, s_b: 3 } });
  });
}

test('automation.json let go within a second is changed as asked; one that cannot be written is refused by name and stays', (t) => {
  const home = homeDir(), file = join(home, 'automation.json');
  t.after(() => { mock.restoreAll(); syncBuiltinESMExports(); rmSync(home, { recursive: true, force: true }); });
  writeFileSync(file, JSON.stringify(FULL));
  const real = { readFileSync: fs.readFileSync, renameSync: fs.renameSync };
  const refuse = (step, times) => { mock.method(fs, step, (...args) => { if (args.includes(file) && times-- > 0) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return real[step](...args); }); syncBuiltinESMExports(); };
  refuse('readFileSync', 2);
  assert.deepEqual(setAutomation(home, { hour: 3 }), { ...FULL, budget: { hour: 3, day: 10 } });
  mock.restoreAll(); mock.method(Atomics, 'wait', () => 'timed-out'); refuse('renameSync', Infinity);
  assert.throws(() => setAutomation(home, { paused: false }), (e) => e.code === 'automation-unread' && /nothing was changed.*automation\.json could not be written \(EBUSY\)/.test(e.message) && e.message.length <= 200);
  mock.restoreAll(); syncBuiltinESMExports();
  assert.equal(readAutomation(home).paused, true);
});

test('soulsimulation/soulsimulation#10193: one delivery of several Souls is one turn; what was not printed gives its charge back', () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-one-delivery-')), t = Date.now(), left = () => budgetOf(readAutomation(home), readTurns(home), t + 100).hourLeft;
  const of = (soul) => { const w = new Wakes(soul, { home }); w.merge([{ rule: 'r', why: 'x', count: 1, at: t }]); return w; };
  try {
    const [a, b, c] = ['s_a', 's_b', 's_c'].map(of), ids = (ws) => ws.map((w) => w.wakeId);
    const got = [a, b, c].map((w) => w.deliver(t, { delivery: 'L1' }));
    assert.deepEqual(got.map((g) => g.length), [1, 1, 1]);
    assert.equal(left(), 3, 'three Souls, one turn');
    a.confirm();
    assert.equal(a.notPrinted('L1', ids(got[0]), t + 1, { again: true }), 1, 'a command of a turn does not take it');
    assert.equal(left(), 3, 'the charge stays with what was printed');
    b.taken(ids(got[1]));
    c.notPrinted('L1', ids(got[2]), t + 2);
    assert.equal(left(), 3);
    const again = a.deliver(t + 3, { delivery: 'L2' });
    assert.equal(again[0].again, true); assert.equal(left(), 2);
    // Its client ended before the word came: the wake waits again at its next start, and nothing was charged for it.
    const back = new Wakes('s_a', { home, saved: a.snapshot() });
    assert.equal(left(), 3);
    assert.equal(back.deliver(t + 4, { delivery: 'L3' }).length, 1);
    // A run with no word to give is charged as before.
    assert.equal(c.deliver(t + 5).length, 1); assert.equal(left(), 1);
  } finally { rmSync(home, { recursive: true, force: true }); }
});
