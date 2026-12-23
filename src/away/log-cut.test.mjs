// soulsimulation/soulsimulation#9897: a row of the away log cut off by a power cut or a full disk. Every readable row
// still counts, the row is kept, away turns go on, and the owner's cost cap never gets looser through it.
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { awayCommand } from './away.mjs';
import { awayStatus, dispatch, setMode } from './dispatcher.mjs';
import { LOG_LIMIT, droppedLogRows, logWake, readLog } from './log.mjs';
import { readState, writeState } from './state.mjs';
import { automationView } from '../home/automation.mjs';
import { readAwayReview } from '../home/away-review.mjs';
import { awayModeLine } from '../home/inbox-review.mjs';

const root = fileURLToPath(new URL('../../.local/9897/', import.meta.url)); mkdirSync(root, { recursive: true });
const H = 3_600_000, T0 = Date.parse('2026-12-05T10:00:00Z');
const wake = (id) => ({ wakeId: id, kind: 'wake', reason: 'appointment', happenedAt: 0 });
async function fixture(t, { cap = null } = {}) {
  const home = mkdtempSync(join(root, 'home-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(home, 'away', 'log.jsonl');
  let clock = T0, n = 0; const turns = [], pending = [];
  const ask = async (_, req) => req.do === 'snapshot' ? { ok: true, ownerPresent: false, pending } : req.do === 'claim' ? { ok: true, pending } : { ok: true };
  const f = { home, souls: ['s_a'], ask, monitor: false, jobLoaded: async () => true, now: () => clock };
  await setMode(f, true); writeState(home, { ...readState(home), job: { platform: 'test', id: 'x' } });
  if (cap) await awayCommand(['cost', String(cap)], f);
  /** One check of the job with a new wake waiting; `tokens` is what the turn reports, if one starts. */
  const turn = (tokens, kind = 'wake') => { pending.splice(0, 9, { ...wake(`w_${++n}`), kind }); return dispatch({ ...f, run: async (x) => { turns.push(x); return { ok: true, tokens: { total: tokens } }; } }); };
  /** The last row cut `bytes` before its end, written when the clock stands now. */
  const cut = (bytes) => { truncateSync(file, statSync(file).size - bytes); utimesSync(file, clock / 1000, clock / 1000); return readFileSync(file, 'utf8').split('\n').at(-1); };
  return { f, home, file, turns, turn, cut, tick: (ms) => { clock += ms; }, at: () => clock, lines: () => readFileSync(file, 'utf8').split('\n').filter(Boolean) };
}

test('a cut-off row stops no away turn: the readable rows count, the next row has a line of its own, and the row is kept', async (t) => {
  const x = await fixture(t);
  await x.turn(600); x.tick(60_000);
  const before = readLog(x.home).length, piece = x.cut(20);
  assert.equal(readLog(x.home).length, before - 1);
  const s = await awayStatus(x.f);
  assert.equal(s.unreadableLogRows, 1);
  assert.equal(s.restingReason, null);
  assert.ok(s.summary.some((l) => /^The away log has 1 row that cannot be read \(cut off, as by a power cut or a full disk\); it is kept/.test(l)), s.summary.join('\n'));
  assert.equal((await x.turn(5)).reason, 'completed', 'with no cap set, a turn starts');
  assert.equal(x.turns.length, 2);
  assert.ok(x.lines().includes(piece), 'the cut row is as it was, alone on its line');
  assert.equal(x.lines().length, readLog(x.home).length + 1);
  assert.equal(readLog(x.home).at(-1).tokens.total, 5);
});

test('a whole last row that lacks only its line end is a row like any other', async (t) => {
  const x = await fixture(t);
  await x.turn(600); x.cut(1);
  const rows = readLog(x.home).length;
  logWake(x.home, wake('w_9'), 'queued', { soul: 's_a', now: x.at() });
  assert.equal(readLog(x.home).length, rows + 1);
  assert.equal((await awayStatus(x.f)).unreadableLogRows, 0);
});

test('a row an earlier client glued to a cut one is read, and its tokens count', async (t) => {
  const x = await fixture(t, { cap: 1000 });
  await x.turn(100);
  const [end] = readLog(x.home).slice(-1);
  x.cut(30);
  appendFileSync(x.file, JSON.stringify({ ...end, wakeId: 'w_b', turnId: 'turn-b', reason: 'say {"version":1,"wakeId":"x"', tokens: { total: 950 } }) + '\n');
  x.tick(25 * H - 1); // the cut row is over a day old
  assert.equal(readLog(x.home).at(-1).wakeId, 'w_b');
  assert.equal((await awayStatus(x.f)).unreadableLogRows, 1);
});

test('under a cost cap, a row that may hide what a turn spent holds Away until it is a day old, and says so', async (t) => {
  const x = await fixture(t, { cap: 1000 });
  await x.turn(900); const wrote = x.at();
  x.cut(25);
  x.tick(H);
  const held = await x.turn(1, 'message');
  assert.equal(held.reason, 'away-cost-unread');
  assert.equal(held.nextAt, wrote + 24 * H);
  assert.equal(x.turns.length, 1, 'no turn starts, not even for an owner message');
  const s = await awayStatus(x.f);
  assert.equal(s.restingReason, 'away-cost-unread');
  assert.equal(s.cost.unread, 1);
  assert.match(s.runs.say, /^none: Away is paused: 1 row of its log cannot be read and may hide what a turn spent, so its cap of 1000 tokens a day could be passed\. It starts again by itself at 2026-12-06T10:00:00\.000Z, owner messages too, or sooner if the owner takes the cap away \(away cost off\)\.$/);
  const v = await automationView({ home: x.home, souls: [], askSoul: x.f.ask, now: x.at() });
  assert.equal(v.away.resting, 'away-cost-unread');
  assert.ok(v.lines.some((l) => l.includes('paused: away-cost-unread until 2026-12-06T10:00:00.000Z, for your messages too (a row of its log cannot be read and may hide what a turn spent)')), v.lines.join('\n'));
  // The local page's own line.
  const page = () => readAwayReview(x.home, [], x.at()).then((r) => awayModeLine(r));
  assert.deepEqual(await page(), { code: 'away-cost-unread',
    text: 'Away is switched on, but starts no turn until 2026-12-06T10:00:00.000Z, not for your messages either: a row of its log cannot be read and may hide what a turn spent, so its cap of tokens a day could be passed. It starts again by itself.' });
  assert.deepEqual(readState(x.home).costHeld, { since: wrote + H, until: wrote + 24 * H }, 'kept for each Soul\'s client to tell the owner');
  await awayCommand(['cost', 'off'], x.f);
  assert.equal(readState(x.home).costHeld, undefined);
  assert.equal((await x.turn(1)).reason, 'completed', 'the owner took the cap away');
  await awayCommand(['cost', '1000'], x.f);
  assert.equal((await x.turn(1)).reason, 'away-cost-unread', 'later rows do not move the row\'s time');
  x.tick(23 * H + 1);
  assert.equal((await x.turn(1)).reason, 'completed', 'a day after the row');
  assert.equal((await page()).code, null);
});

test('a row or a file dated ahead of the clock holds Away for a day from when it is seen, and never again', async (t) => {
  const month = 31 * 24 * H;
  for (const dated of ['row', 'file']) {
    const x = await fixture(t, { cap: 1000 });
    await x.turn(900);
    // Written while the clock stood 31 days ahead; the clock is right again.
    x.tick(month); await x.turn(5); x.cut(dated === 'row' ? 25 : x.lines().at(-1).length - 20); x.tick(-month);
    const from = x.at(), held = await x.turn(1);
    assert.deepEqual([held.reason, held.nextAt], ['away-cost-unread', from + 24 * H], dated);
    x.tick(5 * H);
    assert.equal((await x.turn(1)).nextAt, from + 24 * H, 'it does not move on with the clock');
    assert.equal((await awayStatus(x.f)).cost.nextAt, new Date(from + 24 * H).toISOString());
    x.tick(19 * H);
    assert.equal((await x.turn(1)).reason, 'completed');
    x.tick(month - 24 * H + 1000); // the time the row gives
    assert.equal((await x.turn(1)).reason, 'completed', 'it held Away once');
  }
});

test('two rows dated ahead, the second seen later than the first: each keeps its own time, and Away starts again', async (t) => {
  const month = 31 * 24 * H, x = await fixture(t, { cap: 1000 });
  /** A turn's row written under a clock 31 days ahead and cut off; then the clock is right again. */
  const ahead = (id) => { x.tick(month); logWake(x.home, wake(id), 'completed', { soul: 's_a', now: x.at(), outcome: 'done' }); x.cut(25); x.tick(-month); };
  const from = x.at();
  ahead('w_a'); assert.equal((await x.turn(1)).nextAt, from + 24 * H);
  x.tick(5 * H); ahead('w_b');
  for (let i = 0; i < 6; i++) { assert.deepEqual([(await x.turn(1)).nextAt, i], [from + 29 * H, i], 'no look moves it on'); x.tick(4 * H - 1); }
  assert.equal((await x.turn(1)).reason, 'away-cost-unread');
  x.tick(6);
  assert.equal((await x.turn(1)).reason, 'completed');
});

test('a cut row that can hide no spending holds nothing: one written before a turn, or of a turn another row counts', async (t) => {
  const x = await fixture(t, { cap: 1000 });
  logWake(x.home, wake('w_q'), 'queued', { soul: 's_a', now: x.at(), outcome: 'waiting for review' }); x.cut(10);
  assert.equal((await x.turn(100)).reason, 'completed');
  const [end] = readLog(x.home).slice(-1);
  appendFileSync(x.file, JSON.stringify({ ...end, wakeId: 'w_other' }).slice(0, -15));
  assert.equal((await x.turn(100)).reason, 'completed');
  const s = await awayStatus(x.f);
  assert.equal(s.cost.spentLastDay, 200);
  assert.equal(s.unreadableLogRows, 2);
});

test('a row cut before its own time counts as old as the next row at most, or as the file', async (t) => {
  const x = await fixture(t, { cap: 1000 });
  await x.turn(900);
  const last = x.lines().at(-1);
  x.cut(last.length - 20);
  assert.equal((await x.turn(1)).nextAt, T0 + 24 * H, 'the file\'s time');
  x.tick(2 * H); logWake(x.home, wake('w_z'), 'queued', { soul: 's_a', now: x.at() });
  assert.equal((await x.turn(1)).nextAt, T0 + 26 * H, 'the next row\'s time');
  // A time that does not lie between its neighbours' is not believed.
  writeFileSync(x.file, x.lines().map((l) => (l.length === 20 ? last.replace(/"at":"[^"]+"/, '"at":"2020-01-01T00:00:00.000Z"').slice(0, -9) : l)).join('\n') + '\n');
  assert.equal((await x.turn(1)).nextAt, T0 + 26 * H);
});

test('rotation keeps a row that cannot be read, in a file of its own, and never cuts the log short', async (t) => {
  const x = await fixture(t);
  logWake(x.home, wake('w_0'), 'queued', { soul: 's_a', now: T0 });
  const piece = x.cut(15);
  for (let i = 1; i <= LOG_LIMIT; i++) logWake(x.home, wake(`w_${i}`), 'queued', { soul: 's_a', now: T0 + i });
  assert.equal(readLog(x.home).length, LOG_LIMIT);
  assert.equal(readLog(x.home)[0].wakeId, 'w_1');
  assert.equal(droppedLogRows(x.home), 1);
  assert.equal(readFileSync(join(x.home, 'away', 'log-unread.jsonl'), 'utf8'), `${piece}\n`);
  assert.equal(existsSync(`${x.file}.tmp`), false);
});
