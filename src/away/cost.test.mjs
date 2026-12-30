// K30 (#6081): Away's daily cap on recorded cost, set by the owner; reaching it pauses Away and says so. Away's turn
// cap pausing wake turns says so too, and Away is labelled as the fallback for a closed agent app wherever it is shown.
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { awayCommand } from './away.mjs';
import { BETA, FALLBACK, awayStatus, dispatch, setMode, upFor } from './dispatcher.mjs';
import { costCap } from './budget.mjs';
import { readState, writeState } from './state.mjs';
import { automationView } from '../home/automation.mjs';
import { readAwayReview } from '../home/away-review.mjs';
import { help } from '../cli/souls.mjs';

const root = fileURLToPath(new URL('../../.local/6081/', import.meta.url)); mkdirSync(root, { recursive: true });
const H = 3_600_000, T0 = Date.parse('2026-12-05T10:00:00Z');
function fixture(t) {
  const home = mkdtempSync(join(root, 'home-')); t.after(() => rmSync(home, { recursive: true, force: true }));
  const pending = { s_a: [{ wakeId: 'w_1', kind: 'wake', reason: 'appointment', happenedAt: 0 }] }, asked = [];
  const ask = async (soul, req) => {
    asked.push({ soul, ...req });
    if (req.do === 'snapshot') return { ok: true, ownerPresent: false, pending: pending[soul] };
    if (req.do === 'claim') return { ok: true, pending: pending[soul].filter((w) => req.wakeIds.includes(w.wakeId)) };
    return { ok: true };
  };
  let clock = T0;
  const f = { home, souls: ['s_a'], ask, asked, pending, monitor: false, jobLoaded: async () => true, now: () => clock };
  return { f, tick: (ms) => { clock += ms; }, at: () => clock };
}
/** Away on, with its job loaded, as `away on` leaves it. */
async function on(f) { await setMode(f, true); writeState(f.home, { ...readState(f.home), job: { platform: 'test', id: 'x' } }); }
const turn = (f, tokens, turns) => dispatch({ ...f, run: async (x) => { turns.push(x); return { ok: true, ...(tokens === undefined ? {} : { tokens }) }; } });

test('the cost cap: the owner sets it, an unattended turn cannot, and status shows it', async (t) => {
  const { f } = fixture(t);
  for (const bad of [['cost'], ['cost', '0'], ['cost', '-5'], ['cost', '1.5'], ['cost', 'lots'], ['cost', '5', '6']]) assert.equal((await awayCommand(bad, f)).code, 'away-cost-usage', bad.join(' '));
  assert.equal((await awayCommand(['cost', '500000'], { ...f, env: { SOULS_AWAY_TURN_ID: 't', SOULS_AWAY_GENERATION: 'g' } })).code, 'away-owner-only');
  assert.equal((await awayStatus(f)).settings.costCap, null, 'none by default');
  assert.deepEqual((await awayCommand(['cost', '500000'], f)).settings.costCap, { tokensDay: 500000 });
  const s = await awayStatus(f);
  assert.equal(s.cost.tokensDay, 500000);
  assert.ok(s.summary.includes('Cost cap: 500000 tokens a day, 0 spent in the last 24 hours.'), s.summary.join('\n'));
  assert.equal((await awayCommand(['cost', 'off'], f)).settings.costCap, null);
});

test('reaching the cost cap pauses Away, owner messages too, says so, and lifts once the spending is a day old', async (t) => {
  const { f, tick, at } = fixture(t); await on(f);
  await awayCommand(['cost', '1000'], f);
  const turns = [];
  await turn(f, { total: 600 }, turns);
  tick(H); f.pending.s_a = [{ wakeId: 'w_2', kind: 'wake', reason: 'appointment', happenedAt: 0 }];
  await turn(f, { total: 500 }, turns);
  assert.equal(turns.length, 2, 'under the cap, turns start; the turn that passes it is known only when it ends');
  tick(H); f.pending.s_a = [{ wakeId: 'm_1', kind: 'message', reason: 'owner message', happenedAt: 0 }];
  f.asked.length = 0;
  const held = await turn(f, { total: 1 }, turns);
  assert.equal(held.reason, 'away-cost-cap');
  assert.equal(turns.length, 2, 'no turn starts, not even for an owner message');
  assert.equal(f.asked.some((r) => r.do === 'claim'), false, 'nothing is claimed');
  assert.equal(held.nextAt, T0 + 24 * H, 'free again once the first turn is a day old: 500 left is under 1000');
  const s = await awayStatus(f);
  assert.equal(s.restingReason, 'away-cost-cap');
  assert.equal(s.cost.spentLastDay, 1100);
  assert.match(s.runs.say, /Away is paused, its cap of 1000 tokens a day is reached \(1100 in the last 24 hours\); it starts again by itself at 2026-12-06T10:00:00.000Z/);
  const v = await automationView({ home: f.home, souls: [], askSoul: f.ask, now: at() });
  assert.equal(v.away.resting, 'away-cost-cap');
  assert.match(v.lines[3], /^Away \(the fallback for a closed agent app\): on, .*1000 tokens a day \(spent 1100\), paused: away-cost-cap until 2026-12-06T10:00:00\.000Z, for your messages too\.$/);
  tick(22 * H + 1);
  assert.equal((await turn(f, { total: 1 }, turns)).reason, 'completed', 'a day after the first turn, Away runs again');
  assert.equal(turns.length, 3);
});

// soulsimulation/soulsimulation#10035.
test('tokens in a row dated 31 days ahead count from the first look, for one day, and never again', async (t) => {
  const { f, tick, at } = fixture(t); await on(f);
  await awayCommand(['cost', '1000'], f);
  const turns = [], month = 31 * 24 * H, next = (id) => { f.pending.s_a = [{ wakeId: id, kind: 'wake', reason: 'appointment', happenedAt: 0 }]; return turn(f, { total: 1 }, turns); };
  tick(month); await turn(f, { total: 1100 }, turns); tick(-month); // the clock stood ahead for one turn, and is right again
  const from = at(), until = new Date(from + 24 * H).toISOString();
  const seen = async () => {
    const s = await awayStatus(f), page = await readAwayReview(f.home, [], at()), v = await automationView({ home: f.home, souls: [], askSoul: f.ask, now: at() });
    return [s.cost.spentLastDay, s.tokens.last24h, page.tokens.last24h, v.away.cap.tokensLastDay, s.cost.nextAt];
  };
  assert.deepEqual(await seen(), [1100, 1100, 1100, 1100, until], 'counted before the job has looked too');
  assert.deepEqual([await next('w_2').then((r) => [r.reason, r.nextAt]), turns.length], [['away-cost-cap', from + 24 * H], 1]);
  tick(5 * H);
  assert.equal((await next('w_2')).nextAt, from + 24 * H, 'no later look moves it on');
  assert.deepEqual(await seen(), [1100, 1100, 1100, 1100, until]);
  tick(19 * H + 1);
  assert.equal((await next('w_2')).reason, 'completed', 'a day after the first look');
  tick(month - 24 * H + 1000); // the time the row gives
  assert.deepEqual(await seen(), [0, 0, 0, 0, null]);
  assert.equal((await next('w_3')).reason, 'completed', 'it held Away once');
});

test('a clock set on or back while the computer is up frees nothing and holds nothing longer', async (t) => {
  for (const month of [31 * 24 * H, -31 * 24 * H]) {
    const { f, tick, at } = fixture(t); await on(f);
    let up = 5 * H; f.up = () => ({ ms: up, boot: 'a' });
    const pass = (ms) => { tick(ms); up += ms; }, turns = [], look = () => turn(f, { total: 1 }, turns);
    await awayCommand(['cost', '1000'], f);
    await turn(f, { total: 1100 }, turns); f.pending.s_a = [{ wakeId: 'w_2', kind: 'wake', reason: 'appointment', happenedAt: 0 }];
    pass(H); assert.equal((await look()).nextAt, at() + 23 * H);
    tick(month); pass(H); // set wrong
    assert.deepEqual([(await look()).nextAt, turns.length], [at() + 22 * H, 1], 'the turn is two hours old, whatever the clock says');
    tick(-month); pass(H); // and right again
    assert.equal((await look()).nextAt, T0 + 24 * H);
    pass(21 * H + 1);
    assert.equal((await look()).reason, 'completed', 'a day after the turn');
  }
});

test('off for a night, then up longer than before: not held; nor where the system gives no id of its start', async (t) => {
  for (const boot of ['b', null]) {
    const { f, tick } = fixture(t); await on(f);
    let up = { ms: 2 * 60_000, boot: boot && 'a' }; f.up = () => (boot ? up : null);
    await awayCommand(['cost', '1000'], f);
    const turns = []; await turn(f, { total: 1100 }, turns);
    tick(15 * H); up = { ms: 10 * 60_000, boot }; f.pending.s_a = [{ wakeId: 'w_2', kind: 'wake', reason: 'appointment', happenedAt: 0 }];
    assert.equal((await turn(f, { total: 1 }, turns)).nextAt, T0 + 24 * H, 'the night counts: held to the turn\'s own day and no longer');
    tick(9 * H + 1); up = { ms: up.ms + 9 * H + 1, boot };
    assert.equal((await turn(f, { total: 1 }, turns)).reason, 'completed', 'a day after the turn');
  }
});

test('macOS alone gives the uptime, with the same id of the computer\'s start at each read', () => {
  const a = upFor(), b = upFor();
  if (process.platform !== 'darwin') return assert.deepEqual([a, b], [null, null]);
  if (a === null) return assert.equal(b, null); // refused, as in a sandbox
  assert.equal(a.boot, b.boot); assert.ok(a.boot.length > 8 && b.ms >= a.ms);
});

test('a harness that reports no cost is held by the turn cap alone, and status says so', async (t) => {
  const { f, tick } = fixture(t); await on(f);
  await awayCommand(['cost', '10'], f);
  const turns = [];
  await turn(f, undefined, turns);
  tick(H); f.pending.s_a = [{ wakeId: 'w_2', kind: 'wake', reason: 'appointment', happenedAt: 0 }];
  await turn(f, undefined, turns);
  assert.equal(turns.length, 2, 'the cost cap does not hold what it cannot read');
  const s = await awayStatus(f);
  assert.equal(s.cost.unreported, 2);
  assert.ok(s.summary.some((l) => l.includes('2 turns reported no cost, so only the turn cap holds that harness')), s.summary.join('\n'));
});

test('costCap: the rolling day, and when it frees', () => {
  const turns = [{ at: T0, tokens: { total: 400 } }, { at: T0 + H, tokens: { total: 400 } }, { at: T0 + 2 * H, tokens: { total: 400 } }, { at: T0 - 25 * H, tokens: { total: 9999 } }];
  assert.deepEqual(costCap({}, turns, T0 + 3 * H), { tokensDay: null, spentLastDay: 1200, unreported: 0, over: false, nextAt: null, restingReason: null });
  const c = costCap({ costCap: { tokensDay: 900 } }, turns, T0 + 3 * H);
  assert.equal(c.over, true);
  assert.equal(c.nextAt, T0 + 24 * H, 'dropping the first turn leaves 800, under 900');
  assert.equal(costCap({ costCap: { tokensDay: 500 } }, turns, T0 + 3 * H).nextAt, T0 + 25 * H, 'two must age out');
  assert.equal(costCap({ costCap: { tokensDay: 1300 } }, turns, T0 + 3 * H).over, false);
});

test('reaching the turn cap pauses Away for wakes and says so', async (t) => {
  const { f, tick } = fixture(t); await on(f);
  await awayCommand(['budget', '1', '1'], f);
  const turns = [];
  await turn(f, { total: 1 }, turns);
  tick(60_000); f.pending.s_a = [{ wakeId: 'w_2', kind: 'wake', reason: 'appointment', happenedAt: 0 }];
  await turn(f, { total: 1 }, turns);
  assert.equal(turns.length, 1);
  const s = await awayStatus(f);
  assert.match(s.runs.say, /^Away is paused for wakes: its cap of 1 turns an hour is reached; wake turns wait until /);
});

test('Away is labelled the fallback for a closed agent app: status, away on, help away and help listening', async (t) => {
  const { f } = fixture(t);
  const s = await awayStatus(f);
  assert.equal(s.fallback, FALLBACK);
  assert.equal(s.beta, true); // souls#6432
  assert.deepEqual(s.summary.slice(0, 2), [BETA, FALLBACK]);
  assert.match(FALLBACK, /agent app is closed/);
  assert.match(FALLBACK, /better way/);
  const on = await awayCommand(['on', '--harness', 'claude', '--model', 'default'], { ...f, resolveHarness: () => '/bin/claude-stand-in', install: async () => ({ platform: 'test', id: 'x' }), env: { PATH: '' } });
  assert.equal(on.fallback, FALLBACK);
  assert.match(on.say, /as the fallback for when your agent app is closed/);
  const away = help('/nowhere', null, 'away').text;
  assert.match(away, /Away is the fallback for a closed agent app/);
  assert.match(away, /With the app open, a listener in the chat \(`stream`\) is the better way/);
  // K32 (#6083): the tuning is in help away-setup, and help listening prints the automation page.
  assert.match(help('/nowhere', null, 'away-setup').text, /`away cost <tokens a day>`/);
  assert.match(help('/nowhere', null, 'listening').text, /no chat open: away mode, a beta/);
});
