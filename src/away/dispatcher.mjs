// One owner, one turn. Snapshots never consume work. The per-Soul daemon owns wake claims and the send barrier.
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { uptime } from 'node:os';
import { call, request } from '../daemon/client.mjs';
import { fileURLToPath } from 'node:url';
import { clientOf, outdated, runtimeOf, soulsWithTokens } from '../home/home.mjs';
import { TAKEN } from '../home/taken.mjs';
import { jobLoaded, launchError } from './install.mjs';
import { unproven } from './process.mjs';
import { lock, readState, writeState, withControl } from './state.mjs';
import { costCap, keptSpending, ownerBudget, startedAt } from './budget.mjs';
import { settingsView } from './settings.mjs';
import { costOf, droppedLogRows, logWake, plainRow, readRows, spendingOf, tokenSummary } from './log.mjs';
import { chargeTurn, readAutomation } from '../wake/turns.mjs';
let boot;
/** macOS' id of this start of the computer, read once; null where it is refused (a sandbox). */
function bootId() {
  try { boot ??= execFileSync('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid'], { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { boot = ''; }
  return boot || null;
}
/** How long this computer is up, in ms, and since which start of it; null where either is not known. On macOS alone, whose
 * uptime counts sleep (now minus kern.boottime): a Linux guest's stands still while its host sleeps, and its clock is then set on. */
export const upFor = () => { try { return process.platform === 'darwin' && bootId() && { ms: uptime() * 1000, boot: bootId() } || null; } catch { return null; } };
/** Only Souls holding a token can be served. Off and status ask running daemons alone, and never start one. The owner's
 * `quit` leaves a marker in the Soul's runtime folder (its next start removes it): dispatch restarts, once per dispatch,
 * only a daemon that is not running and has no marker, one that crashed or was ended by a signal. A quit Soul stays down.
 * So it does too while Away starts no turn (paused, resting, or at its cost cap): the Soul's rules and plans are the daemon's. */
/** It asks each Soul itself, and is no command of a chat: what it starts wakes no other (`wakeRest`). */
export const startAlone = (home, start = call) => (soul, req) => start(home, soul, req, { wakeRest: null });
const askDaemon = (home) => (soul, req) => req.do === 'mode' && req.enabled ? startAlone(home)(soul, req) : request(runtimeOf(home, soul).socket, req);
const notRunning = (e) => ['ENOENT', 'ECONNREFUSED'].includes(e?.code);
// #5893: the client this dispatcher runs; null from source, where no daemon is taken as older.
const MINE = clientOf(fileURLToPath(import.meta.url)).version;
const defaults = (o) => ({ ...o, souls: o.souls ?? soulsWithTokens(o.home), ask: o.ask ?? askDaemon(o.home), now: o.now ?? Date.now, up: o.up ?? (o.now ? () => null : upFor), client: o.client === undefined ? MINE : o.client,
  restart: o.restart ?? startAlone(o.home), quit: o.quit ?? ((soul) => existsSync(runtimeOf(o.home, soul).quit)) });
/** A Soul whose daemon is not running and was not quit is started again, asked for this snapshot. A failure is kept with
 * its reason for status to show; a later success clears it. Gives the snapshot, or null. */
async function restarted(o, soul, generation) {
  if (o.quit(soul)) return null;
  let snap = null, failure = null;
  try {
    snap = await o.restart(soul, { op: 'away', do: 'snapshot' });
    if (snap?.code === TAKEN) failure = { code: TAKEN, say: String(snap.detail).slice(0, 300), at: new Date(o.now()).toISOString() };
  }
  catch (e) { failure = { code: e.code ?? 'daemon-not-started', say: String(e.message ?? e).slice(0, 300), at: new Date(o.now()).toISOString() }; }
  await withControl(o.home, () => {
    const current = readState(o.home); if (current.generation !== generation) return;
    const { [soul]: _gone, ...rest } = current.restartFailed ?? {};
    current.restartFailed = failure ? { ...rest, [soul]: failure } : rest; writeState(o.home, current);
  });
  return snap?.code === TAKEN ? null : snap;
}
/** Each Soul Away serves whose daemon is not running and was not quit, started again: for a dispatch that starts no turn. */
async function broughtBack(o, state) {
  for (const soul of o.souls) {
    if ((state.skip ?? []).includes(soul)) continue;
    try { await o.ask(soul, { op: 'away', do: 'snapshot' }); } catch (e) { if (notRunning(e)) await restarted(o, soul, state.generation); }
  }
}
/** #5893: a daemon on a client older than this dispatcher's (after an upgrade it did not hand over) is stopped and
 * started again from this one. Gives the new daemon's snapshot; the old one's when it would not stop; null when the
 * new one did not start. */
async function renewed(o, soul, generation, snap) {
  try { if ((await o.ask(soul, { op: 'stop' }))?.ok !== true) return snap; } catch { return snap; }
  return restarted(o, soul, generation);
}
/** `launch` (harness, command, PATH) is saved in the same write that enables; off keeps none of it. */
export async function setMode(options, enabled, launch) {
  const o = defaults(options);
  return withControl(o.home, async () => {
    const prior = readState(o.home), { path: _p, harness: _h, command: _c, template: _t, ...kept } = prior;
    // #5887: since when away has been on, for its tokens per away hour.
    const enabledAt = enabled ? (prior.enabled && prior.enabledAt ? prior.enabledAt : o.now()) : null;
    // A new launch replaces the last one's template too, so a custom harness's is never kept for claude or codex.
    const state = { ...(enabled ? { ...prior, ...(launch ? { template: undefined } : {}), ...launch } : kept), enabled, enabledAt, generation: randomUUID(), failedStarts: 0, restingReason: null };
    // Disable locally first: even a disconnected daemon cannot let the dispatcher start another turn.
    writeState(o.home, state);
    // soulsimulation/soulsimulation#11063: a Soul its owner took from this computer has no part in Away, and holds up no other
    const failures = [], taken = [];
    for (const soul of o.souls) {
      try {
        const a = await o.ask(soul, { op: 'away', do: 'mode', enabled, generation: state.generation });
        if (a.code === TAKEN) taken.push({ soul, ...(a.name ? { name: a.name } : {}), code: TAKEN, say: a.detail });
        else if (a.ok !== true) failures.push({ soul, code: a.code ?? 'away-mode-refused' });
      } catch (e) {
        // A daemon that is not running cannot act: for off it is already off, and it is not started just to be told.
        if (!enabled && notRunning(e)) continue;
        failures.push({ soul, code: e.code ?? 'daemon-unavailable' });
      }
    }
    if (enabled && taken.length && taken.length === o.souls.length) failures.push(...taken); // nobody left to serve
    return { ok: failures.length === 0, enabled, generation: state.generation, failures, ...(taken.length ? { taken } : {}) };
  });
}
const matches = (home, generation) => { const state = readState(home); return state.enabled && state.generation === generation; };
export async function awayStatus(options) {
  const o = defaults(options), state = readState(o.home), souls = [];
  for (const soul of o.souls) {
    try { souls.push({ soul, ...await o.ask(soul, { op: 'away', do: 'snapshot' }) }); }
    catch (e) {
      const down = notRunning(e), failed = down ? state.restartFailed?.[soul] : null;
      souls.push({ soul, connected: false, code: !down ? e.code ?? 'daemon-unavailable' : o.quit(soul) ? 'owner-quit' : 'not-running',
        ...(failed ? { restartFailed: failed } : {}) });
    }
  }
  const read = readRows(o.home), log = read.rows, unread = read.unread.length, recent = log.slice(-20);
  // `enabled` is the saved switch; `job.loaded` is what the OS scheduler holds now (null: it could not say).
  const loaded = state.job ? await (o.jobLoaded ?? jobLoaded)({ ...o, job: state.job }) : false;
  const missing = state.enabled && loaded === false, launch = state.enabled ? launchError(o.home) : null;
  // A turn known by its number alone, or whose record cannot be read, holds the owner's one turn: no other starts meanwhile.
  // Where the process table cannot be read this is left out, and the rest is still told.
  let left = null; try { left = unproven(o.home, options); } catch { /* not known */ }
  const able = state.enabled && loaded === true && !launch, running = able && !left, b = ownerBudget(state, o.now());
  const budget = { ...b, hourLeft: Math.max(0, b.hour - b.deliveredLastHour), dayLeft: Math.max(0, b.day - b.deliveredLast24h) };
  const cost = costOf(state, read, o.now());
  const restingReason = launch?.reason ?? state.restingReason ?? cost.restingReason ?? b.restingReason;
  const view = awayView(state, { log, unread, budget, cost, souls, loaded, running, restingReason, left: able ? left : null });
  return { ok: true, beta: true, enabled: state.enabled, running, job: view.job, fallback: FALLBACK, cost: { ...cost, nextAt: cost.nextAt ? new Date(cost.nextAt).toISOString() : null },
    ...(missing ? { code: 'away-job-not-loaded', say: 'Away is switched on, but its background job is not loaded, so no away turn can start. Run away on again.' }
      : launch ? { code: launch.reason, say: 'Away is switched on, but its job could not find node or the Soul client (moved or upgraded), so no away turn can start. Run away on again.' }
        : left ? { code: left.code, say: left.until ? `No away turn starts before ${left.until}; then Away goes on by itself. ${left.say}` : `No away turn starts until this is settled. ${left.say}` } : {}),
    restingReason, failedStarts: state.failedStarts ?? 0,
    budget, settings: settingsView(state), runs: view.runs, tokens: tokenSummary(log, { now: o.now(), enabledAt: state.enabled ? state.enabledAt ?? null : null, state }),
    souls, summary: view.summary, recent, lines: recent.map(plainRow), discardedLogRows: droppedLogRows(o.home), unreadableLogRows: unread,
    note: 'This computer must stay awake. A closed or sleeping computer cannot run its Souls. The local log keeps the newest 1000 rows.' };
}
const rowsSay = (n) => `${n} row${n === 1 ? '' : 's'}`;
const SCHEDULER = { darwin: 'launchd', linux: 'systemd user timer', win32: 'Task Scheduler' };
/** souls#6432: Away is an optional beta, said in these words wherever it is named. */
export const BETA = 'Away is a beta: slower than a live chat, each turn starts without this chat\'s memory, and nothing runs while the computer sleeps.';
/** K30: how Away is labelled wherever it is shown (the automation contract's recipe F). */
export const FALLBACK = 'Away is the fallback (recipe F) for when your agent app is closed: a fresh run, slower and without the chat\'s memory. With the app open, a listener in the chat (stream, help listening) answers sooner and is the better way.';
/**
 * #5923: what away installed and where, its last turn and when the next can start, the budget left, and each Soul's
 * presence and bell, as fields and as plain lines for the owner.
 */
export function awayView(state, { log = [], unread = 0, budget, cost = costCap(state, [], 0), souls = [], loaded = false, running = false, restingReason = null, left = null }) {
  const j = state.job;
  const job = j ? { installed: true, id: j.id ?? null, platform: j.platform ?? null, scheduler: SCHEDULER[j.platform] ?? null, file: j.file ?? null, ...(j.service ? { service: j.service } : {}), loaded }
    : { installed: false, platform: null, loaded: false };
  const started = log.findLast((r) => r.event === 'started');
  const ended = started && log.findLast((r) => r.turnId === started.turnId && ['completed', 'failed', 'cancelled'].includes(r.event));
  const next = state.enabled && running && budget.nextAt ? new Date(budget.nextAt).toISOString() : null;
  const costAt = cost.nextAt ? new Date(cost.nextAt).toISOString() : null;
  const nextSay = !state.enabled ? 'none: away is off.'
    : left ? `none ${left.until ? `before ${left.until}; then Away goes on by itself` : 'until this is settled'}. ${left.say}`
    : !running ? `none: ${restingReason ?? (loaded === null ? 'the scheduler could not say whether the job is loaded' : 'the job is not loaded')}; run away on again.`
      : restingReason === 'away-cost-cap' ? `none: Away is paused, its cap of ${cost.tokensDay} tokens a day is reached (${cost.spentLastDay} in the last 24 hours); it starts again by itself at ${costAt}, owner messages too, or sooner if the owner raises it (away cost).`
        : restingReason === 'away-cost-unread' ? `none: Away is paused: ${rowsSay(cost.unread)} of its log cannot be read and may hide what a turn spent, so its cap of ${cost.tokensDay} tokens a day could be passed. It starts again by itself at ${costAt}, owner messages too, or sooner if the owner takes the cap away (away cost off).`
        : restingReason && restingReason !== 'wake-budget-exhausted' ? `none: resting (${restingReason}); run away on to retry.`
          : next ? `Away is paused for wakes: its cap of ${budget.hourLeft === 0 ? `${budget.hour} turns an hour` : `${budget.day} turns a day`} is reached; wake turns wait until ${next}; owner messages are served at the next check.`
            : 'the job checks each minute and starts a turn only when work waits.';
  const runs = { last: started?.at ?? null, lastOutcome: ended ? `${ended.event}: ${ended.outcome ?? 'no outcome'}` : started ? 'still running or unknown' : null, next, say: nextSay };
  const where = j?.file ? ` at ${j.file}${j.service ? ` and ${j.service}` : ''}` : '';
  const summary = [
    BETA,
    FALLBACK,
    job.installed ? `Installed: the ${job.scheduler ?? job.platform} job ${job.id}${where}, ${loaded === true ? 'loaded' : loaded === false ? 'not loaded' : 'load state unknown'}.` : 'Installed: nothing. away on installs one job.',
    `Last turn: ${runs.last ?? 'none yet'}${runs.lastOutcome ? ` (${runs.lastOutcome})` : ''}.`,
    `Next turn: ${nextSay}`,
    `Budget left: ${budget.hourLeft} of ${budget.hour} wake turns this hour, ${budget.dayLeft} of ${budget.day} today; owner messages are outside it.`,
    `Cost cap: ${cost.tokensDay === null ? 'none set (away cost <tokens a day> sets one)' : `${cost.tokensDay} tokens a day, ${cost.spentLastDay} spent in the last 24 hours`}${cost.unreported ? `; ${cost.unreported} turn${cost.unreported === 1 ? '' : 's'} reported no cost, so only the turn cap holds that harness` : ''}.`,
    ...(unread ? [`The away log has ${rowsSay(unread)} that cannot be read (cut off, as by a power cut or a full disk); ${unread === 1 ? 'it is' : 'they are'} kept in .souls/away/log.jsonl as ${unread === 1 ? 'it is' : 'they are'}, and every other row counts.`] : []),
    ...souls.map((s) => `${s.soul}: ${s.code ? `client not answering (${s.code})` : `${s.connected === false ? 'not connected to its world, ' : ''}${s.ownerPresent ? 'owner present, so no away turn starts' : 'owner away'}`}; bell ${s.bell ? `on: ${String(s.bell.say).replace(/\.$/, '')}` : 'off'}.`),
  ];
  return { job, runs, summary };
}
/** Keeps in the state when each spending in the log counts from (`keptSpending`). */
const keepSpending = (o, generation) => withControl(o.home, () => {
  const current = readState(o.home); if (generation !== undefined && current.generation !== generation) return;
  writeState(o.home, { ...current, ...keptSpending(current, spendingOf(readRows(o.home)), o.now(), o.up()) });
});
export async function dispatch(options) {
  const o = defaults(options);
  let state = readState(o.home);
  if (!state.enabled) return { ok: true, reason: 'off' };
  const without = async (answer) => { await broughtBack(o, state); return { ok: true, ...answer }; };
  if (state.restingReason) return without({ reason: state.restingReason });
  // K29: the owner paused automation: Away starts no turn, for wakes or messages.
  if (readAutomation(o.home).paused) return without({ reason: 'automation-paused' });
  // K30: Away's daily cost cap reached: Away is paused, owner messages too, until the day's spending ages out.
  // What is dated ahead of the clock, spending or a turn started, counts from now on, whatever time it gives.
  await keepSpending(o, state.generation);
  state = readState(o.home);
  const now = o.now(), cost = costOf(state, readRows(o.home), now);
  // soulsimulation/soulsimulation#9897: held by a row nobody can read. Kept with the state, so each Soul's client tells
  // the owner at the chat's next `look` or `next` (daemon/away.mjs `heldNews`), without being asked.
  const held = cost.restingReason === 'away-cost-unread' && state.costHeld?.until !== cost.nextAt;
  const early = (state.delivered ?? []).some((t) => t > now);
  if (held || early) {
    await withControl(o.home, () => {
      const current = readState(o.home); if (current.generation !== state.generation) return;
      writeState(o.home, { ...current, ...(early ? { delivered: startedAt(current.delivered, now) } : {}), ...(held ? { costHeld: { since: now, until: cost.nextAt } } : {}) });
    });
  }
  if (cost.over) return without({ reason: cost.restingReason, nextAt: cost.nextAt });
  const unlock = lock(o.home);
  if (!unlock) return { ok: true, reason: 'turn-running' };
  const budget = ownerBudget(readState(o.home), o.now());
  const generation = state.generation, turnId = randomUUID(), claims = [];
  const controller = new AbortController(); let timer, cancelReason;
  const eachWake = (event, outcome, tokens) => { for (const c of claims) for (const w of c.pending) logWake(o.home, w, event, { soul: c.soul, turnId, outcome, tokens, now: o.now() }); };
  const release = async (complete) => { for (const c of claims) await o.ask(c.soul, { op: 'away', do: complete ? 'confirm' : 'release', generation, turnId }).catch(() => {}); };
  try {
    // Re-read after the atomic lock: another setup/off may have run while this process waited.
    if (!matches(o.home, generation)) return { ok: true, reason: 'off' };
    // #5889: a Soul the owner skipped is left out of away turns; status still lists it.
    const skipped = new Set(state.skip ?? []), noAnswers = state.answers === false; // words said to a Soul wait for its owner
    for (const soul of o.souls) {
      if (skipped.has(soul)) continue;
      let snap;
      try { snap = await o.ask(soul, { op: 'away', do: 'snapshot' }); }
      catch (e) { if (!notRunning(e) || !(snap = await restarted(o, soul, generation))) continue; }
      if (snap.ok === true && outdated(snap.daemonClient, o.client) && !(snap = await renewed(o, soul, generation, snap))) continue;
      if (snap.ok !== true) continue;
      const observed = readState(o.home).observed?.[soul] ?? [];
      for (const wake of snap.pending ?? []) if (!observed.includes(wake.wakeId)) logWake(o.home, wake, 'queued', { soul, now: o.now(), outcome: wake.kind !== 'message' && (wake.eligible === false || budget.restingReason) ? 'waiting for wake budget' : snap.ownerPresent ? 'waiting in the owner chat' : 'waiting for review' });
      await withControl(o.home, () => {
        const current = readState(o.home); if (current.generation !== generation) return;
        current.observed = { ...current.observed, [soul]: (snap.pending ?? []).map((w) => w.wakeId) }; writeState(o.home, current);
      });
      if (snap.ownerPresent) continue;
      await o.ask(soul, { op: 'away', do: 'resting', generation, reason: budget.restingReason, nextAt: budget.nextAt }).catch(() => {});
      const pending = (snap.pending ?? []).filter((w) => !(noAnswers && w.rule === 'kept-inbox')).filter((w) => w.kind === 'message' || (!budget.restingReason && w.eligible !== false));
      if (!pending.length) continue;
      if (!matches(o.home, generation)) break;
      const claim = await o.ask(soul, { op: 'away', do: 'claim', turnId, generation, wakeIds: pending.map((w) => w.wakeId) });
      if (claim.ok === true && claim.pending?.length) claims.push({ soul, pending: claim.pending });
    }
    if (!claims.length) return { ok: true, reason: budget.restingReason ?? 'idle', budget };
    if (!matches(o.home, generation)) { await release(false); eachWake('cancelled', 'away off'); return { ok: true, reason: 'off' }; }
    // Presence is checked again before launch; the daemon repeats this check before every act.
    for (const c of claims) {
      const snap = await o.ask(c.soul, { op: 'away', do: 'snapshot' });
      if (snap.ownerPresent) { await release(false); eachWake('cancelled', 'owner returned'); return { ok: true, reason: 'owner-present' }; }
    }
    let checking = false;
    if (o.monitor !== false) {
      timer = setInterval(async () => {
        if (checking || controller.signal.aborted) return; checking = true;
        try {
          if (!matches(o.home, generation)) cancelReason = 'away off';
          else for (const c of claims) { const s = await o.ask(c.soul, { op: 'away', do: 'snapshot' }); if (s.ownerPresent) { cancelReason = 'owner returned'; break; } }
          if (cancelReason) controller.abort(cancelReason);
        } catch { cancelReason = 'connection lost'; controller.abort(cancelReason); }
        finally { checking = false; }
      }, o.pollMs ?? 250); timer.unref();
    }
    if (!matches(o.home, generation)) { await release(false); eachWake('cancelled', 'away off'); return { ok: true, reason: 'off' }; }
    // The owner budget is charged only once the last presence and off checks pass, just before launch.
    // K29: the turn is one row on the home's list, charged to the one budget unless an owner's message rides with it.
    const withMessage = claims.some((c) => c.pending.some((w) => w.kind === 'message'));
    // #6349: checked and charged as one step under the home's lock; refused (live turns spent it meanwhile), no turn.
    const row = chargeTurn(o.home, { at: o.now(), mode: 'away', turnId, souls: claims.map((c) => c.soul), charged: !withMessage,
      ...(withMessage ? { why: 'with an owner message' } : {}),
      cause: claims.flatMap((c) => c.pending.map((w) => w.kind === 'message' ? 'owner message' : w.reason ?? w.why ?? 'a wake')).join('; ') });
    if (!row) { await release(false); return { ok: true, reason: 'wake-budget-exhausted' }; }
    if (claims.some((c) => c.pending.some((w) => w.kind !== 'message'))) {
      await withControl(o.home, () => {
        const current = readState(o.home);
        if (current.generation !== generation) return;
        current.delivered = [...(current.delivered ?? []).filter((t) => o.now() - t < 86_400_000), o.now()];
        writeState(o.home, current);
      });
    }
    let loggedStart = false;
    const turn = { turnId, generation, souls: claims, signal: controller.signal, onStarted: () => { loggedStart = true; eachWake('started', 'agent turn started'); } };
    let result;
    try { result = await o.run(turn); } catch (e) { result = { ok: false, started: false, code: e.code ?? 'agent-start-failed' }; }
    if (cancelReason || !matches(o.home, generation)) {
      await release(false); eachWake('cancelled', cancelReason ?? 'away off', result?.tokens ?? null); return { ok: true, reason: cancelReason ?? 'off' };
    }
    if (!loggedStart && result?.started !== false && result?.ok !== false) eachWake('started', 'agent turn started');
    // Process exit does not prove a wake handled. The agent confirms handled IDs explicitly; release the rest.
    if (result?.handled) for (const c of claims) {
      const wakeIds = result.handled[c.soul] ?? [];
      if (wakeIds.length) await o.ask(c.soul, { op: 'away', do: 'confirm', generation, turnId, wakeIds });
    }
    await release(false);
    for (const c of claims) {
      let after; try { after = await o.ask(c.soul, { op: 'away', do: 'snapshot' }); } catch { /* unverified */ }
      for (const w of c.pending) {
        const terminal = (after?.outcomes ?? []).findLast((v) => v.wakeId === w.wakeId && v.turnId === turnId);
        const event = terminal?.event === 'completed' ? 'completed' : terminal?.event === 'cancelled' ? 'cancelled' : 'failed';
        logWake(o.home, w, event, { soul: c.soul, turnId, now: o.now(), tokens: result?.tokens ?? null,
          outcome: terminal?.outcome ?? result?.code ?? 'turn ended; handled outcome is unknown without daemon confirmation',
          ...(terminal?.action ? { action: terminal.action } : {}), ...(terminal?.receipt ? { receipt: terminal.receipt } : {}) });
      }
    }
    await withControl(o.home, () => {
      const current = readState(o.home);
      if (current.generation !== generation) return;
      // Spawning a process does not prove the harness ran: login/config errors can exit immediately.
      // Deliberate owner-return/off cancellation already yielded above without counting a failure.
      current.failedStarts = result?.ok === true ? 0 : (current.failedStarts ?? 0) + 1;
      if (current.failedStarts >= 3) { current.restingReason = 'three-failed-starts'; eachWake('resting', 'three failed agent starts; run away on to retry'); }
      writeState(o.home, current);
    });
    if (readState(o.home).restingReason === 'three-failed-starts') for (const soul of o.souls) await o.ask(soul, { op: 'away', do: 'resting', generation, reason: 'three-failed-starts', nextAt: null }).catch(() => {});
    return { ok: result?.ok === true, turnId, served: claims.length, reason: result?.ok === true ? 'completed' : 'agent-start-failed', ...(result?.code ? { code: result.code } : {}) };
    // A turn may take long: what it spent is kept at once, so a clock set before the next look moves it too.
  } finally { clearInterval(timer); await release(false); unlock(); if (claims.length) await keepSpending(o).catch(() => { /* the next look keeps it */ }); }
}
