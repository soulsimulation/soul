// A combined owner turn counts once even when it serves five Souls. Owner messages are outside this budget.
export const OWNER_HOUR = 4, OWNER_DAY = 24;
const minutes = (hhmm) => { const m = /^(\d\d):(\d\d)$/.exec(String(hhmm)); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** #5889: when the owner's quiet hours (this computer's local time) end, if `now` is inside them; else null. */
export function quietUntil(quiet, now) {
  const from = minutes(quiet?.from), to = minutes(quiet?.to);
  if (from === null || to === null || from === to) return null;
  const d = new Date(now), at = d.getHours() * 60 + d.getMinutes();
  if (!(from < to ? at >= from && at < to : at >= from || at < to)) return null;
  const end = new Date(now); end.setHours(Math.floor(to / 60), to % 60, 0, 0);
  if (end.getTime() <= now) end.setDate(end.getDate() + 1);
  return end.getTime();
}
const CLOCK_STEP = 60_000;
/** When the spending `r` (`{key, at}`: a turn, or a row nobody can read) counts from: as kept at a look of the job (`costSeen`), else its row's own time; never ahead of the clock. */
export const countsFrom = (state, r, now) => Math.min(Number.isFinite(state.costSeen?.[r.key]) ? state.costSeen[r.key] : r.at, now);
/**
 * soulsimulation/soulsimulation#10035: what the state keeps of `spending`, all the log holds, at a look of the job: when each counts from
 * (`costSeen`, by its key), and this look by the clock and by how long the computer is up (`up`: `{ms, boot}`; null: not known).
 * Spending dated ahead of the clock counts from now, once. A clock that was set, on or back, since the last look (it and the
 * uptime went on by different lengths) moves the time of all that was kept with it, so what was spent keeps its age: the
 * cap is neither free again early nor held for longer. After a restart of the computer (another `boot`) nobody knows, and the clock is believed.
 * The time of a row nobody can read (`text`) is a guess that later rows may better: kept only if it lies ahead.
 */
export function keptSpending(state, spending, now, up = null) {
  const was = state.clock, apart = up && was?.boot === up.boot ? (now - was.at) - (up.ms - was.ms) : 0, step = Math.abs(apart) > CLOCK_STEP ? apart : 0;
  const from = (r) => (Number.isFinite(state.costSeen?.[r.key]) ? state.costSeen[r.key] + step : r.at);
  const kept = spending.filter((r) => r.text === undefined || r.at > now || Number.isFinite(state.costSeen?.[r.key]));
  return { costSeen: Object.fromEntries(kept.map((r) => [r.key, Math.min(from(r), now)])), clock: up ? { at: now, ...up } : undefined };
}
/**
 * K30 (#6081): Away's daily cap on recorded cost, in tokens (`away cost <n>`; unset, none). `turns` are the away turns
 * of the last 24 hours with what their harness reported, `{at, tokens}` (../away/log.mjs `turnTokens`). A turn whose
 * harness reported nothing counts as 0 here and is named in `unreported`: such a harness is held by the turn cap
 * alone. A turn's cost is known only once it ends, so one turn can pass the cap; the next does not start. Over it,
 * Away is paused, owner messages too, until enough of the day's spending is more than 24 hours old (`nextAt`).
 * soulsimulation/soulsimulation#9897: `unread` are the log's rows that cannot be read and may hide what a turn spent,
 * `{at, key}`. Nobody knows how much, so under a cap one holds Away as a reached cap does, until it is a day old. Such
 * a row, or a turn, dated ahead of the clock (the clock was wrong then, or was set back since) counts from when it was
 * first seen (`keptSpending`), so none holds Away for more than a day, and none is left out of the day it was spent in.
 */
export function costCap(state, turns, now, unread = []) {
  const cap = Number.isSafeInteger(state.costCap?.tokensDay) ? state.costCap.tokensDay : null;
  const day = turns.filter((t) => t.at <= now && now - t.at < 86_400_000).sort((a, b) => a.at - b.at);
  const total = (t) => (Number.isFinite(t.tokens?.total) ? t.tokens.total : 0);
  let spent = day.reduce((n, t) => n + total(t), 0), nextAt = null;
  const over = cap !== null && spent >= cap;
  if (over) for (const t of day) { spent -= total(t); if (spent < cap) { nextAt = t.at + 86_400_000; break; } }
  const hidden = cap === null ? [] : unread.map((r) => countsFrom(state, r, now)).filter((at) => now - at < 86_400_000);
  if (hidden.length) nextAt = Math.max(nextAt ?? 0, ...hidden.map((at) => at + 86_400_000));
  return { tokensDay: cap, spentLastDay: day.reduce((n, t) => n + total(t), 0), unreported: day.filter((t) => !Number.isFinite(t.tokens?.total)).length,
    over: over || hidden.length > 0, nextAt, restingReason: over ? 'away-cost-cap' : hidden.length ? 'away-cost-unread' : null, ...(hidden.length ? { unread: hidden.length } : {}) };
}
/** When wake turns were started: one ahead of the clock counts as started now (the dispatcher keeps it so in the state). */
export const startedAt = (delivered, now) => (delivered ?? []).map((t) => Math.min(t, now));
export function ownerBudget(state, now) {
  const delivered = startedAt(state.delivered, now).filter((t) => now - t < 86_400_000), recent = delivered.filter((t) => now - t < 3_600_000);
  const hour = state.budget?.hour ?? OWNER_HOUR, day = state.budget?.day ?? OWNER_DAY;
  const overHour = recent.length >= hour, overDay = delivered.length >= day;
  // A budget of 0 holds every wake: it is free again an hour or a day on, and then held again.
  const budgetAt = overHour || overDay ? Math.max(overHour ? (recent[recent.length - hour] ?? now) + 3_600_000 : now, overDay ? (delivered[delivered.length - day] ?? now) + 86_400_000 : now) : null;
  const quietAt = quietUntil(state.quiet, now), restAt = Math.max(budgetAt ?? 0, quietAt ?? 0) || null;
  return { hour, day, deliveredLastHour: recent.length, deliveredLast24h: delivered.length, nextAt: restAt,
    restingReason: budgetAt ? 'wake-budget-exhausted' : quietAt ? 'quiet-hours' : null };
}
