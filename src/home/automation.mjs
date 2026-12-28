// The Automation view (K29, #6080; v2/docs/automation-contract.md section 4): one reader for everything that runs
// by itself, drawn by `automation` in chat and by the dashboard's Automation page.
//
//   automation                                     each Soul: listening and how, wake rules, scheduled items, the
//                                                  plan, reflexes, Away, open messages; the home's one turn budget
//                                                  with what was spent in the last hour and day, and on what
//   automation pause | resume                      stop or start all of it at once; the owner's messages still pass
//   automation budget quiet|normal|lively|<n> [--day <n>]   the one budget: turns an hour (and a day)
//   automation share <Soul> <n a day>|even         K59 (#6211): a Soul's share of the day; with none, an even split
//   automation startup yes|no                      souls#7216: the owner's answer to starting with the computer: the
//                                                  start entry written, or taken away (`./startup.mjs`)
//
// A read asks running clients only and never starts one: a stopped client's rules are read from its saved state.
// Only the owner changes the budget or pauses: an unattended (Away) turn is refused.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { runtimeOf, soulsWithTokens } from './home.mjs';
import { readState } from '../away/state.mjs';
import { ownerBudget } from '../away/budget.mjs';
import { costOf, readRows } from '../away/log.mjs';
import { listed, readSchedule } from '../schedule/schedule.mjs';
import { planFile, readPlan, stateOf } from '../schedule/plan.mjs';
import { listeningOf } from '../daemon/stream-lines.mjs';
import { budgetOf, chargedToday, homeSouls, readAutomation, readTurns, setAutomation, sharesOf } from '../wake/turns.mjs';
import { everyOf, everyText, ruleMaker, todayOf } from '../wake/wake.mjs';
import { habitDoes, habitSaid } from '../reflex/habit.mjs';
import { missedSaid, runsByItself } from '../schedule/paused.mjs';
import { chooseSoul, listSouls } from './commands.mjs';
import { setStartup, startupRun, startupView } from './startup.mjs';
import { call } from '../daemon/client.mjs';
import { fileURLToPath } from 'node:url';

const HOUR_MS = 3_600_000, DAY_MS = 86_400_000, ROWS_SHOWN = 50;
const iso = (t) => (Number.isFinite(t) ? new Date(t).toISOString() : null);
const ask = (home) => (soul, req) => request(runtimeOf(home, soul).socket, req, 3000);

function savedState(home, soul) {
  try { return JSON.parse(readFileSync(runtimeOf(home, soul).state, 'utf8')); } catch { return {}; }
}

/** What was spent: the rows of the last day, newest first, Away's with the tokens its harness reported. */
export function spending(rows, now, awayLog = []) {
  const tokens = new Map();
  for (const r of awayLog) if (r.turnId && r.tokens && !tokens.has(r.turnId)) tokens.set(r.turnId, r.tokens);
  const day = rows.filter((r) => now - r.at < DAY_MS && r.at <= now);
  const count = (list) => ({ charged: list.filter((r) => r.charged).length, free: list.filter((r) => !r.charged).length,
    live: list.filter((r) => r.charged && r.mode === 'live').length, away: list.filter((r) => r.charged && r.mode === 'away').length });
  return {
    lastHour: count(day.filter((r) => now - r.at < HOUR_MS)), lastDay: count(day),
    turns: day.slice(-ROWS_SHOWN).reverse().map((r) => ({ at: iso(r.at), cause: r.cause, souls: r.souls, mode: r.mode, charged: r.charged,
      ...(r.why ? { why: r.why } : {}), ...(r.turnId && tokens.has(r.turnId) ? { tokens: tokens.get(r.turnId) } : {}) })),
  };
}

/** Whether a repeating entry of the schedule's comes again, whatever became of its last time. */
const goesOn = (e, now) => Boolean(e.every) && !(e.until && Date.parse(e.until) <= now);

/** One Soul's automation, from its running client when it answers, else from what it saved. */
async function soulView(home, soul, { askSoul, now, away, turnsToday, pausedAt }) {
  let status = null, snap = null;
  try { status = await askSoul(soul, { op: 'status', peek: true }); } catch { /* not running */ }
  if (status?.ok) try { snap = await askSoul(soul, { op: 'away', do: 'snapshot' }); } catch { /* answered once, not twice */ }
  const saved = savedState(home, soul), running = status?.ok === true;
  const answer = listeningOf(join(home, 'souls', soul))?.answer ?? null;
  // K25: a `next` listener (a harness running `next` again after each turn) attaches as a stream does.
  const nexts = status?.listener?.next ? 1 : 0, streams = (status?.listener?.streams ?? 0) + nexts;
  const how = status?.listener?.streams ? `a stream (${status.listener.streams} open since ${status.listener.since})` : nexts ? `next, run again after each turn (since ${status.listener.next.since})`
    : away.enabled ? 'not in chat; Away\'s job serves it while you are away' : null;
  const rules = (saved.wake?.rules ?? []).filter((r) => r.expiresAt === null || r.expiresAt > now)
    // souls#6433: per rule, the last 24 hours: fired, turns it caused, firings held by the budget or its cooldown.
    .map((r) => ({ id: r.id, by: ruleMaker(r), why: r.why, when: r.when, fired: r.fired, ...(r.called ? { called: true } : {}), expiresAt: iso(r.expiresAt),
      every: everyText(everyOf(r)), today: todayOf(r, now) }));
  const reflexes = (saved.reflex?.rules ?? []).filter((r) => r.expiresAt > now && r.fired < r.max)
    .map((r) => ({ id: r.id, when: r.when, send: r.send, fired: r.fired, max: r.max, expiresAt: iso(r.expiresAt),
      lastFired: iso(r.lastFired), recent: (r.firings ?? []).map((f) => ({ ...f, at: iso(f.at) })) })); // K30: its firings
  const habits = (saved.habits?.rules ?? []).map((r) => ({ id: r.id, says: habitSaid(r, now), does: habitDoes(r) }));
  const schedule = listed(readSchedule(join(home, 'souls', soul, 'memory', 'schedule.md')), saved.schedule?.marks ?? {}, now);
  const open = (snap?.pending ?? []).filter((p) => p.kind === 'message').map((m) => ({ id: m.id, since: iso(m.happenedAt) }));
  return {
    soul, client: running ? 'running' : 'not running',
    listening: { answer, attached: streams > 0, how, ...(answer === 'yes' && !streams ? { warning: 'your owner said yes to listening, but no listener is attached' } : {}) },
    wakeRules: rules, waiting: snap?.pending ? snap.pending.filter((p) => p.kind !== 'message').length : (saved.wake?.queue ?? []).length,
    schedule: schedule.entries.filter((e) => e.status === 'waiting' || goesOn(e, now)), plan: stateOf(readPlan(planFile(home, soul))),
    reflexes, habits, ...(pausedAt !== null && saved.schedule?.inPause?.since === pausedAt ? { missedInPause: missedSaid(saved.schedule.inPause.missed) } : {}), away: { ownerPresent: snap?.ownerPresent ?? null, skipped: (away.skip ?? []).includes(soul) },
    // Only a running client knows them; without its answer an empty list is no "none" (soulsimulation/soulsimulation#9920).
    openMessages: open, ...(snap?.pending ? {} : { openUnknown: running ? 'its client did not answer' : 'its client is not running' }), turnsToday,
  };
}

/** The whole view: the home's budget and pause, Away, and each Soul. `souls`, `askSoul`, `now` are for tests. */
export async function automationView({ home, souls = soulsWithTokens(home), askSoul = ask(home), now = Date.now(), startup: startupOpts = {} }) {
  const settings = readAutomation(home), rows = readTurns(home), b = budgetOf(settings, rows, now);
  const awayState = readState(home), cap = ownerBudget(awayState, now);
  let read = { rows: [], unread: [] };
  try { read = readRows(home); } catch { /* unreadable: no tokens shown */ }
  const awayLog = read.rows;
  const cost = costOf(awayState, read, now); // K30: Away's cost cap
  const away = { enabled: awayState.enabled === true, skip: awayState.skip ?? [], fallback: 'the fallback for a closed agent app',
    cap: { hour: cap.hour, day: cap.day, spentLastHour: cap.deliveredLastHour, spentLastDay: cap.deliveredLast24h, tokensDay: cost.tokensDay, tokensLastDay: cost.spentLastDay },
    quiet: awayState.quiet ?? null, resting: awayState.restingReason ?? cost.restingReason ?? cap.restingReason ?? null,
    ...(!awayState.restingReason && cost.nextAt ? { restingUntil: iso(cost.nextAt) } : {}) };
  // K59: each Soul's charged turns in the last day against its share.
  const used = chargedToday(rows, now), shares = sharesOf(settings, homeSouls(home, [...souls, ...used.keys()]));
  const each = [];
  for (const soul of souls) {
    const turnsToday = { charged: used.get(soul) ?? 0, share: shares.get(soul).n, set: shares.get(soul).set };
    each.push(await soulView(home, soul, { askSoul, now, away: awayState, turnsToday, pausedAt: settings.pausedAt }));
  }
  const spent = spending(rows, now, awayLog);
  const budget = { hour: b.hour, day: b.day, ...(settings.budget.default ? { default: true } : {}), hourLeft: b.hourLeft, dayLeft: b.dayLeft,
    nextAt: iso(b.nextAt), spentLastHour: b.spentLastHour, spentLastDay: b.spentLastDay };
  const startup = await startupView(home, startupOpts);
  const unread = settings.unread ? { unread: settings.unread } : {};
  return { ok: true, paused: settings.paused, ...unread, pausedAt: iso(settings.pausedAt), budget, spent, away, startup, souls: each,
    lines: linesOf({ paused: settings.paused, ...unread, budget, spent, away, startup, souls: each }) };
}

/** The view as plain lines for the owner. */
export function linesOf({ paused, unread, budget, spent, away, startup, souls }) {
  const on = (s) => s.turns.filter((t) => t.charged).slice(0, 3).map((t) => `${t.mode}: ${t.cause}`).join('; ');
  const lines = [
    unread ? `Nothing runs by itself, and your pause, budget and shares are not known: ${unread}. Your messages still reach your Souls.` : paused ? 'Automation is paused: nothing runs by itself; your messages still reach your Souls. automation resume starts it again.' : 'Automation is running. automation pause stops all of it at once.',
    `Budget: ${unread ? 'not known' : `${budget.hour} turns an hour, ${budget.day} a day`}, for every Soul and Away together; your own messages are outside it. Spent ${budget.spentLastHour} in the last hour, ${budget.spentLastDay} in the last day${budget.nextAt ? `; the next is free at ${budget.nextAt}` : ''}. ` +
      'Each Soul has a share of the day (below; automation share sets it); past it, a Soul takes only turns the others\' shares leave, and when turns are short the Soul with fewer goes first.',
    `Last day: ${spent.lastDay.live} live, ${spent.lastDay.away} Away, ${spent.lastDay.free} free (with your message, or found nothing)${on(spent) ? `; latest: ${on(spent)}` : ''}.`,
    `Away (${away.fallback}): ${away.enabled ? `on, its own cap ${away.cap.hour} an hour and ${away.cap.day} a day inside the budget (spent ${away.cap.spentLastHour} and ${away.cap.spentLastDay})${away.cap.tokensDay !== null ? `, ${away.cap.tokensDay} tokens a day (spent ${away.cap.tokensLastDay})` : ''}${away.resting ? `, paused: ${away.resting}${away.restingUntil ? ` until ${away.restingUntil}, for your messages too` : ''}${away.resting === 'away-cost-unread' ? ' (a row of its log cannot be read and may hide what a turn spent)' : ''}` : ''}` : 'off'}.`,
  ];
  for (const s of souls) {
    lines.push(`${s.soul}: client ${s.client}; listening ${s.listening.attached ? s.listening.how : s.listening.how ?? 'none'}${s.listening.warning ? ` (${s.listening.warning})` : ''}; ` +
      `${s.wakeRules.length} wake rule${s.wakeRules.length === 1 ? '' : 's'}${s.wakeRules.length ? ` (${s.wakeRules.map((r) => `${r.id}: fired ${r.today.fired} today, ${r.today.turns} turn${r.today.turns === 1 ? '' : 's'}, ${r.today.held} held, every ${r.every}`).join('; ')})` : ''}, ${s.waiting} waiting; ${s.schedule.length} scheduled; plan ${s.plan ? `${s.plan.id} ${s.plan.status}${s.plan.step ? ` at step ${s.plan.step} of ${s.plan.of}` : ''}` : 'none'}; ${s.reflexes.length} reflex${s.reflexes.length === 1 ? '' : 'es'}${s.reflexes.some((x) => x.lastFired) ? ` (last fired ${s.reflexes.map((x) => x.lastFired).filter(Boolean).sort().at(-1)})` : ''}${s.habits.length ? `; ${s.habits.map((x) => `${x.id}: ${x.says}`).join(' ')}` : ''}` +
      `${s.openMessages.length ? `; ${s.openMessages.length} open message${s.openMessages.length === 1 ? '' : 's'} from you, the oldest since ${s.openMessages[0].since}` : s.openUnknown ? `; your open messages are not known: ${s.openUnknown}` : ''}` +
      `; turns today ${s.turnsToday.charged} of its share of ${s.turnsToday.share}${s.turnsToday.set ? '' : ' (an even split)'}.`);
  }
  if (startup) lines.push(`Start with this computer: ${startup.say}`);
  return lines;
}

/** The dashboard's Automation page (./automation-page.mjs draws it from /api/automation). */
export const AUTOMATION_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Souls · Automation</title><link rel="stylesheet" href="/style.css"><script type="module" src="/automation-page.mjs"></script></head>
<body><header><p class="eyebrow">SOULS / YOUR HOME</p><h1>Automation</h1><p class="intro">Everything that runs by itself, and the one budget it runs within.</p><div class="toolbar"><span id="state">Reading…</span><button id="refresh" type="button">Refresh</button></div><p class="local">On this machine only. In chat: automation, automation pause, automation resume.</p></header><main><p id="notice" role="status" aria-live="polite"></p><section id="budget"></section><section id="away"></section><div id="souls"></div><section id="turns"></section></main></body></html>
`;

const USAGE = 'automation | automation pause | automation resume | automation budget quiet|normal|lively|<n an hour> [--day <n>] | automation share <Soul> <n a day>|even | automation startup yes|no';
/** The client the start entry's launcher runs (as `away on` gives it its own file). */
const CLIENT = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));

/** `automation [pause|resume|budget ...]`. `env` tells an unattended turn, which may only read. */
export async function automationCommand(args, { home, env = process.env, ...rest }) {
  const [sub, ...more] = args;
  if (sub === undefined) return automationView({ home, ...rest });
  const unattended = Boolean(env.SOULS_AWAY_TURN_ID || env.SOULS_AWAY_GENERATION);
  if ((sub === 'pause' || sub === 'resume') && !more.length) {
    const was = sub === 'resume' ? await automationView({ home, ...rest }) : null; // what the pause that ends now missed
    setAutomation(home, { paused: sub === 'pause' }, { unattended });
    const view = await automationView({ home, ...rest });
    const bySoul = (of, souls) => souls.map((s) => ({ soul: s.soul, ...(names[s.soul] ? { name: names[s.soul] } : {}), what: of(s) })).filter((s) => s.what.length);
    const names = Object.fromEntries(listSouls(home).map((s) => [s.id, s.name]));
    const rules = bySoul(runsByItself, view.souls);
    if (sub === 'pause') return { ...view, held: rules, say: `Paused. ${rules.length ? 'None of what `held` lists' : 'Nothing'} runs by itself, and Away starts no turn, until automation resume; the rules stay. ` +
      'What a Soul has already begun or joined goes on to its ordinary end; a plan waits at its step. A timed act whose moment passes meanwhile is not done late: automation resume lists it. An offer that comes meanwhile is not answered by itself. Your messages still reach your Souls.' };
    const missed = bySoul((s) => s.missedInPause ?? [], was.souls);
    return { ...view, runs: rules, ...(missed.length ? { missed } : {}), say: `Running again${rules.length ? ': what `runs` lists' : ''}. ${missed.length ? '`missed` lists the timed acts whose moment passed in the pause: they were not done and are not sent now; a repeating one goes on at its next time. ' : was.paused ? 'No timed act was missed. ' : ''}Wakes that waited are handed within the budget.` };
  }
  if (sub === 'budget') {
    const req = {};
    for (let k = 0; k < more.length; k++) {
      if (more[k] === '--day') { req.day = /^\d+$/.test(more[k + 1] ?? '') ? Number(more[++k]) : NaN; continue; }
      if ('hour' in req) return { ok: false, code: 'automation-usage', detail: USAGE };
      req.hour = /^\d+$/.test(more[k]) ? Number(more[k]) : more[k];
    }
    if (!('hour' in req) && !('day' in req)) return { ok: false, code: 'automation-usage', detail: USAGE };
    setAutomation(home, req, { unattended });
    return { ...await automationView({ home, ...rest }), say: 'Saved: the one budget for every Soul here and for Away. Away keeps its own cap inside it (away budget).' };
  }
  if (sub === 'share' && more.length === 2 && (more[1] === 'even' || /^\d+$/.test(more[1]))) {
    // K59: by name or id; `even` gives the Soul the even split again. A share divides the day; it never adds to it.
    const soul = chooseSoul(home, more[0]), n = more[1] === 'even' ? null : Number(more[1]);
    setAutomation(home, { share: { soul, n } }, { unattended });
    return { ...await automationView({ home, ...rest }), say: n === null
      ? `Saved: ${more[0]} has an even split of the day again.`
      : `Saved: ${more[0]} is sure of ${n} turns a day out of the one budget; the others split what is left evenly unless you set theirs.` };
  }
  // souls#7216: the owner's answer to starting with the computer; `run` is what the start entry runs (no model, no turn).
  if (sub === 'startup' && more.length === 1 && ['yes', 'no', 'run'].includes(more[0])) {
    if (more[0] === 'run') return startupRun(home, { call: rest.call ?? ((h, soul, req) => call(h, soul, req, { wakeRest: null })) });
    if (unattended) return { ok: false, code: 'automation-owner-only', detail: 'only your owner says whether Souls start with the computer' };
    try { return await setStartup(home, more[0], { script: CLIENT, env, ...(rest.startup ?? {}) }); }
    catch (e) { return { ok: false, code: e.code ?? 'startup-failed', detail: String(e.message ?? e).slice(0, 200) }; }
  }
  return { ok: false, code: 'automation-usage', detail: USAGE };
}
