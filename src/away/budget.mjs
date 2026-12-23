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
/** When an unread row counts as written: its own time, or for one ahead of the clock when it was first seen. */
const writtenAt = (state, r, now) => { const seen = state.costSeen?.[r.key]; return Math.min(r.at, seen <= now ? seen : now); };
/** The rows of `unread` whose time lies ahead of the clock and that have not been seen before: to be kept in `costSeen`. */
export const aheadOf = (state, unread, now) => unread.filter((r) => r.at > now && !(state.costSeen?.[r.key] <= now));
/**
 * K30 (#6081): Away's daily cap on recorded cost, in tokens (`away cost <n>`; unset, none). `turns` are the away turns
 * of the last 24 hours with what their harness reported, `{at, tokens}` (../away/log.mjs `turnTokens`). A turn whose
 * harness reported nothing counts as 0 here and is named in `unreported`: such a harness is held by the turn cap
 * alone. A turn's cost is known only once it ends, so one turn can pass the cap; the next does not start. Over it,
 * Away is paused, owner messages too, until enough of the day's spending is more than 24 hours old (`nextAt`).
 * soulsimulation/soulsimulation#9897: `unread` are the log's rows that cannot be read and may hide what a turn spent,
 * `{at, key}`. Nobody knows how much, so under a cap one holds Away as a reached cap does, until it is a day old. One
 * whose time lies ahead of the clock (the clock was wrong then, or was set back since) counts from when it was first
 * seen (`costSeen` in the state, by the row's key), so none holds Away for more than a day.
 */
export function costCap(state, turns, now, unread = []) {
  const cap = Number.isSafeInteger(state.costCap?.tokensDay) ? state.costCap.tokensDay : null;
  const day = turns.filter((t) => t.at <= now && now - t.at < 86_400_000).sort((a, b) => a.at - b.at);
  const total = (t) => (Number.isFinite(t.tokens?.total) ? t.tokens.total : 0);
  let spent = day.reduce((n, t) => n + total(t), 0), nextAt = null;
  const over = cap !== null && spent >= cap;
  if (over) for (const t of day) { spent -= total(t); if (spent < cap) { nextAt = t.at + 86_400_000; break; } }
  const hidden = cap === null ? [] : unread.map((r) => writtenAt(state, r, now)).filter((at) => now - at < 86_400_000);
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
