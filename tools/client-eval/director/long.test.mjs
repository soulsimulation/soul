// The long run's own arithmetic (long.mjs, conductor.mjs, records.mjs): no world and no client is started here.
import { TEST_HOME } from '../../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { askOf, castLine, readNotes, stretch, wishOf } from './conductor.mjs';
import { dayOf, mailPlan, sendPlan, stopRun } from './long.mjs';
import { ALL_HOURS, endOf, gapOf, ledger, stillWindows, toAct, toldOf, whole, whyStill, windows } from './records.mjs';

const MIN = 60_000, HOUR = 3_600_000, names = ['Mira', 'Bo', 'Cass'];

test('the day: 24 hours hold every fault once, an hour a line, and no message in the night', () => {
  const d = dayOf(24);
  assert.deepEqual([d.lineMs, d.windowMs, d.gapMs, d.mailMs], [HOUR, HOUR, 40 * MIN, 40 * MIN]);
  assert.ok(d.chatEnds < d.chatBack && d.chatBack < d.restart && d.restart < d.kill && d.kill < d.nightSaid && d.nightSaid < d.night.from);
  const mails = mailPlan(d, names);
  assert.ok(mails.length > 20);
  assert.ok(mails.every((m) => m.after < d.night.from - 2 * MIN || m.after > d.night.to));
  assert.equal(windows(0, 24 * HOUR, HOUR, d.night).length, 16, 'the hours that touch the night are not counted');
});

test('the owner\'s words are read as they are written', () => {
  assert.deepEqual(askOf('Go to the commons notice board, please.'), { kind: 'go', place: 'commons notice board' });
  assert.equal(askOf('What are you up to?').kind, 'answer');
  assert.deepEqual(wishOf('Everybody at the commons-pavilion at 2026-12-24T04:41:08.017Z, please.'), { kind: 'gather', at: Date.parse('2026-12-24T04:41:08.017Z'), place: 'commons-pavilion' });
  assert.equal(wishOf('Be in for the night from 2026-12-24T04:18:37.935Z to 2026-12-24T04:21:19.935Z.').kind, 'night');
  assert.deepEqual(wishOf('Host a "Picnic by the notice board" in 5 minutes and ask everybody.'), { kind: 'host', title: 'Picnic by the notice board', in: 5 });
});

test('a stretch is a plan the client takes: twenty steps at most, and the night one wait', () => {
  const now = Date.parse('2026-12-24T00:00:00Z'), night = { from: now + 2 * HOUR, to: now + 8 * HOUR };
  const steps = stretch({ name: 'Mira', now, gapMs: 40 * MIN, places: ['oak-1', 'oak-2'], seats: ['bench'], night });
  assert.ok(steps.length <= 20);
  assert.equal(steps.filter((s) => s === 'wait until 2026-12-24T08:00:00Z').length, 1);
  assert.deepEqual(steps, stretch({ name: 'Mira', now, gapMs: 40 * MIN, places: ['oak-1', 'oak-2'], seats: ['bench'], night }), 'the same each time');
});

test('what the conductor reads: a cast line, and the notes of a chat before it', () => {
  assert.equal(castLine('Mira s_ab-0 commons | no plan | no wake | home').idle, true);
  assert.equal(castLine('a line of something else'), null);
  const file = join(mkdtempSync(join(TEST_HOME, 'notes-')), 'NOTES.md');
  writeFileSync(file, '# Notes\n\n## Cast\n- Mira (s_ab-0): kind\n\n## Standing directions\n- be in at night\n\n## Story so far\nThey met.\n');
  const n = readNotes(file);
  assert.deepEqual([n.cast, n.directions, n.story], [[{ name: 'Mira', id: 's_ab-0' }], ['- be in at night'], ['They met.']]);
});

test('lost, answered twice, handed again: counted from what was handed and what was taken, and the directory\'s word', () => {
  const mails = ['m1', 'm2', 'm3', 'm4'].map((id, k) => ({ id, at: k * 1000 }));
  const item = (id, again = false) => ({ what: 'handed', items: [{ kind: 'mail', id, again }] }), turn = (id, how, at, ok = true) => ({ what: 'turn', at, served: [{ id, how, ok, at }] });
  const rows = [item('m1'), turn('m1', 'act', 5000), item('m2'), item('m2', true), turn('m2', 'ack', 6000), turn('m2', 'ack', 7000), item('m3'), turn('m3', 'act', 8000, false)];
  const of = (now) => Object.fromEntries(ledger(mails, rows, { m1: 'done', m2: 'done', m3: 'open', m4: null }, now).map((m) => [m.id, m]));
  const late = of(HOUR);
  assert.deepEqual(mails.map((m) => late[m.id].lost), [false, false, true, true]);
  assert.deepEqual(mails.map((m) => late[m.id].twice), [false, true, false, false]);
  assert.equal(late.m2.again, 1); assert.equal(late.m1.answeredAfterMs, 5000); assert.equal(late.m3.answeredAfterMs, null);
  assert.equal(of(9000).m4.lost, false, 'one just sent is not lost yet');
  const closed = (id, served) => ledger([{ id, at: 0 }], [turn(id, ...served)], { [id]: 'failed' }, HOUR)[0].lost;
  assert.deepEqual([ledger([mails[0]], [], { m1: 'failed' }, HOUR)[0].lost, closed('m1', ['ack', 5000]), closed('m1', ['ack', 5000, false])], [true, false, true], 'closed as failed: lost, unless an answer said so (soulsimulation#10469)');
});

test('an owner who only sends: each Soul every 10 to 20 minutes, no night; and how long a Soul stood after it arrived', () => {
  const day = dayOf(2, { sends: true }), names = ['Mira', 'Bo'], plan = sendPlan(day, names);
  assert.deepEqual(day.night, { from: day.T, to: day.T });
  assert.equal(day.gapMs, dayOf(23.5).gapMs, 'the plans of a day');
  for (const n of names) {
    const at = plan.filter((m) => m.name === n).map((m) => m.after / MIN);
    assert.ok(at.length >= 6 && at.slice(1).every((x, k) => x - at[k] >= 10 && x - at[k] <= 20), `${n}: ${at}`);
  }
  assert.ok(plan.every((m) => /^Go to the .*, please\.$/.test(m.text)));
  const turn = (id, at, served = []) => ({ id, name: id, at, served }), went = (phase) => [{ how: 'act', ok: true, phase }];
  const turns = [turn('a', 0, went('running')), turn('a', 40_000), turn('b', 0, went('done')), turn('b', 90_000, went('running')), turn('c', 0, went('running')), turn('c', 5000)];
  const outcomes = { a: [{ at: 35_000 }], b: [{ at: 1000 }, { at: 100_000 }], c: [{ at: 9000 }] };
  assert.deepEqual(toldOf(turns, (id) => outcomes[id], 200_000), [{ name: 'a', at: 35_000, s: 5, told: true }, { name: 'b', at: 100_000, s: 100, told: false }]);
});

test('a window with nothing begun is named; an act is the first thing begun after the words', () => {
  const rows = [{ at: 5, soul: 'a' }, { at: 25, soul: 'a' }, { at: 12, soul: 'b' }], wins = windows(0, 30, 10);
  assert.deepEqual(stillWindows(rows, ['a', 'b'], wins), [{ soul: 'a', from: 10 }, { soul: 'b', from: 0 }, { soul: 'b', from: 20 }]);
  assert.equal(toAct([{ at: 90_000, soul: 'a' }, { at: 104_000, soul: 'a' }], 'a', 100_000, 100_000), 4000);
  assert.equal(toAct([], 'a', 100_000, 100_000), null);
});

test('stopping a run touches only processes whose command names its folder', { skip: process.platform === 'win32' && 'the run starts a world with bash and finds its processes with ps: it is not for Windows' }, async () => {
  const dir = realpathSync(mkdtempSync(join(TEST_HOME, 'run-'))), up = (...more) => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', ...more], { stdio: 'ignore' });
  const ours = up(join(dir, 'home')), other = up('another'), gone = new Promise((ok) => ours.on('exit', () => ok(true)));
  try {
    writeFileSync(join(dir, 'pids.json'), JSON.stringify({ world: ours.pid, clients: { Mira: other.pid, Bo: null } }));
    const stopped = await stopRun(dir);
    assert.deepEqual(stopped, [`${ours.pid} SIGTERM`]); assert.equal(await gone, true); assert.equal(other.exitCode, null);
  } finally { ours.kill('SIGKILL'); other.kill('SIGKILL'); }
});

test('why a Soul with an open plan stands: a turn it waits for, its own wait, an act with no end, its client gone, or none of these', () => {
  const now = Date.parse('2026-12-24T05:20:00Z'), steps = Array(18).fill({}), of = (plan, o = {}) => whyStill(plan && { steps, ...plan }, { now, ...o });
  assert.equal(of(null), null); assert.equal(of({ status: 'done' }), null);
  assert.deepEqual(of({ status: 'paused', current: { n: 8 }, paused: { what: 'refused', reason: 'resource-held', at: now - 14 * MIN } }, { left: 0 }),
    { kind: 'turn', from: now - 14 * MIN, cause: 'its plan stopped at step 9 of 18 (refused, resource-held) at 05:06Z and waits for a turn; the home has 0 left this hour' });
  assert.equal(of({ status: 'running', current: { n: 1, startedAt: now - 20 * MIN, until: now + 5 * MIN } }).kind, 'own-wait');
  assert.equal(of({ status: 'running', current: { n: 2, startedAt: now - 20 * MIN, sequence: 9, sentAt: now - 20 * MIN } }).kind, 'act');
  assert.equal(of({ status: 'running', current: { n: 4, startedAt: now - 3000, sequence: 9, sentAt: now - 2000 } }).from, now - 2000, 'an act sent two seconds ago is no standing');
  assert.equal(of({ status: 'running', current: { n: 1, startedAt: now - 40 * MIN, until: now - 20 * MIN } }).kind, 'overdue');
  assert.equal(of({ status: 'running', current: { n: 1 } }, { up: false }).kind, 'client');
});

test('a machine that slept: the gap is named, and no window it touches is counted', () => {
  const from = 90 * MIN, to = 130 * MIN;
  assert.deepEqual([gapOf(from, to, to - 5000).asleep, gapOf(from, to, from - HOUR).asleep, gapOf(from, to, null).asleep], [true, false, null]);
  assert.deepEqual(whole(windows(0, 4 * HOUR, HOUR), [gapOf(from, to, to)]).map((w) => w.from / HOUR), [0, 3]);
  assert.equal(whole(windows(0, 4 * HOUR, HOUR), []).length, 4);
});

test('a run that broke off is not one that is over: it ends where it wrote last, and says the machine started again', () => {
  const rows = [{ what: 'mail', at: HOUR }], samples = [{ at: HOUR + MIN }], of = (o) => endOf(rows, samples, { runnerUp: false, bootAt: null, planned: 24 * HOUR, now: 5 * HOUR, ...o });
  assert.deepEqual(of({ runnerUp: true }), { at: 5 * HOUR, why: 'not yet', whole: false });
  const off = of({ bootAt: 2 * HOUR });
  assert.deepEqual([off.at, off.whole], [HOUR + MIN, false]);
  assert.match(off.why, /^BROKE OFF: the machine was started again at 1970-01-01T02:00Z$/);
  assert.match(of({ bootAt: 1000 }).why, /^BROKE OFF: its runner is gone/);
  assert.equal(endOf([...rows, { what: 'end', at: 24 * HOUR, why: ALL_HOURS }], samples, { runnerUp: false, bootAt: null }).whole, true);
  assert.equal(endOf([...rows, { what: 'end', at: 2 * HOUR, why: 'stopped by SIGTERM' }], samples, { runnerUp: false, bootAt: null }).whole, false);
});
