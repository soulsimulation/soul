// How old an answer's data is (Engine v2 R10, #2702). Every answer the daemon gives carries `age`: the milliseconds
// since its copy was last confirmed current, on this machine's steady clock (`performance.now()`), never from two
// machines' wall clocks. A copy is confirmed current when the gateway answers a compare (R5b): the scope's hashes at
// version V. Nothing is pushed while a world is still, so the daemon confirms on its own every 3 to 5 s (its beat). K08
// (souls#6058): a read answers at once from the copy as the last finished sync left it and starts a compare behind it;
// a read with `--fresh`, and the answers that must be current (a creator's edit, an act's check), ask first (R7's refresh).
//
// - **age** counts from the state the world answered with, never from when the answer came: the compare's own time is in
//   it, and the FOLLOW_AGAIN_MS the world's seal may be older than the ask (soulsimulation#8243). So a copy just confirmed
//   says 250 ms and more. Whether a copy is current enough to refuse an act on (`check.mjs` `isCurrent`) goes by the time
//   since it was confirmed, as before (SINCE_CONFIRMED): on a slow link a compare alone can take longer than that bound.
// - **gap**: present while the copy is not known current, with how long and why: `loaded` (read from disk at start, K07,
//   and not yet confirmed by the world; its age runs from its last confirmation before the stop), `not-connected` (no signed-in socket),
//   `no-answer` (signed in, but the gateway did not confirm in time), `syncing` (a compare under way), `unconfirmed`
//   (an answer that does not ask, an act's or a read's, from a copy older than FRESH_MS), `replaced` (another client of this Soul
//   holds it), `behind` (a sync's answer is late while frames still arrive, or the gateway let its socket go for a
//   full queue, #4979), `world-archived` (taken down on purpose, with `say` in words for the owner: `archived.mjs`).
//   The answer also says `stale: true`.
// - **unchangedMs**: a copy confirmed current whose world has written nothing for ASLEEP_AFTER_MS is a still world, not
//   a stale copy: `unchangedMs`, how long ago it last wrote. (First day, 26 Nov: it was `asleep: { sinceMs }`, which a
//   new agent read as its Soul asleep, a body state of its own.)

/** A copy older than this is not called current without asking (today's PUSHED_FRESH_MS). */
export const FRESH_MS = 8000;
/** A world that has written nothing for this long, its copy confirmed current, is shown as unchanged for that long. */
export const ASLEEP_AFTER_MS = 10_000;

/** On an age: the ms since the copy was confirmed, for `isCurrent`. A symbol, so no answer says it. */
export const SINCE_CONFIRMED = Symbol('ms since the copy was confirmed');
/** When the state was sealed that the world answers a compare asked at `askedAt` with, at the earliest. */
export const sealedBy = (askedAt) => askedAt - FOLLOW_AGAIN_MS;
/** A steady time (`performance.now()`) as wall-clock milliseconds, for what outlives this process; null for none. */
export const wallOf = (steady) => (steady == null ? null : Math.floor(Date.now() - (performance.now() - steady)));

/**
 * The age fields of an answer at steady time `now`. `confirmedAt` is when the copy was last confirmed current, `asOf`
 * the time its state is of at the earliest (`sealedBy`; none: `confirmedAt`),
 * `changedAt` when its version last changed, `cutAt` when the copy stopped being known current (null while it is),
 * `why` the reason, `asked` whether this answer asked the gateway first. Times are steady milliseconds.
 */
export function ageOf({ now, startedAt, confirmedAt, asOf = confirmedAt, changedAt, cutAt, why, asked = true }) {
  const age = Math.round(now - (asOf ?? confirmedAt ?? startedAt)), since = Math.round(now - (confirmedAt ?? startedAt));
  if (cutAt != null) return { age, stale: true, gap: { ms: Math.round(now - cutAt), why } };
  if (!asked && since > FRESH_MS) return { age, stale: true, gap: { ms: Math.round(now - confirmedAt - FRESH_MS), why: 'unconfirmed' } };
  const still = changedAt == null ? 0 : now - changedAt;
  return { age, ...(since !== age ? { [SINCE_CONFIRMED]: since } : {}), ...(still >= ASLEEP_AFTER_MS ? { unchangedMs: Math.round(still) } : {}) };
}

// #1960: the world's sync copy seals at most every 250 ms (worldd `syncs::SEAL_EVERY`) and answers a hashes request
// sooner than that from its last seal, at that seal's version. A follow can then end behind the version a receipt or
// an entry named; the daemon follows again FOLLOW_AGAIN_MS later, once the world has sealed the change.

/** How long after a follow that ended behind the daemon follows again: worldd's `SEAL_EVERY`. */
export const FOLLOW_AGAIN_MS = 250;
/** At most this many follows again in a row: past it, the next entry or receipt asks again. */
export const FOLLOW_AGAIN_MOST = 8;

/**
 * soulsimulation#8796: what `look` adds when its copy lacks a change the world told this Soul of: a thing taken away at
 * that moment may still be listed. `applies`: the stream's entries are applied, and `lacking` is the least version named
 * that the copy does not hold (none: Infinity). Else the copy is at `at`, and `owed` is the newest version named. An
 * event that changes no record (a nod) names none, so it is never behind for one.
 */
export const behindOf = ({ applies, lacking, at, owed }) => ((applies ? lacking < Infinity : at < owed) ? { behind: BEHIND } : {});
const BEHIND = 'the world has changed since this copy: a thing listed may have moved or gone; `look --fresh` waits for it';
/** The most `behindOf` adds to an answer, bytes, kept free in `look`'s bound. */
export const BEHIND_BYTES = Buffer.byteLength(JSON.stringify({ behind: BEHIND })) - 1;

/**
 * Whether a follow that ended at sequence `at` follows again: the copy is behind `owed` (the newest version a receipt
 * or an entry named since sign-in), and fewer than FOLLOW_AGAIN_MOST follows again were made in a row (`again`).
 */
export const followsAgain = ({ at, owed, again }) => at < owed && again < FOLLOW_AGAIN_MOST;

/** An age in words: `12 seconds`, `1 minute`, `3 hours`, `2 days`. */
export function ageWords(ms) {
  const s = Math.max(1, Math.round(ms / 1000));
  const [n, unit] = s < 90 ? [s, 'second'] : s < 5400 ? [Math.round(s / 60), 'minute'] : s < 129_600 ? [Math.round(s / 3600), 'hour'] : [Math.round(s / 86_400), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** Why the world cannot confirm the kept copy, and what helps, by the reason: `look --fresh` only where it can. */
const NOT_CONFIRMED = {
  'token-refused': ['the world refused this client\'s login: it moved to another device, or was retired or revoked', 'Asking again does not help; `status` says more.'],
  'not-an-operator': ['this account is no operator of this site (or no more), so the world lets this client in no longer', 'Asking again does not help while that is so.'],
  'client-too-old': ['the world accepts only a newer client than this one', 'Run `upgrade`.'],
  replaced: ['another client of this Soul is connected in place of this one', 'This one signs in again at its next command.'],
  'world-archived': ['this world is archived: it was taken down on purpose', 'This client checks now and then, and goes on by itself once the world is back.'],
};
/** The reasons for which waiting a moment for the world is no use. */
export const NO_USE_WAITING = new Set(Object.keys(NOT_CONFIRMED));

/** Why a creator's command has no copy of the world to go by, for its answer: `why` as above, else by whether the client is signed in.
 *  Where asking again is no use, `fix` says what is; else the command's own (`souls-god.mjs`) says to run it again. */
export function noCopyWords(why, signedIn) {
  const [because, fix] = NOT_CONFIRMED[why] ?? [signedIn ? 'it is still arriving' : 'the world has not answered since this client started'];
  return { detail: `no copy of the world yet: ${because}`, ...(fix ? { fix: `nothing was sent. ${fix.replace('`status`', '`god status`')}` } : {}) };
}

/**
 * soulsimulation#10109: what a read says before anything else while its copy is the one kept from before this client
 * started and the world has not confirmed it. `ageMs`: how old that copy is, null when it does not say; `why`: `cutWhy`.
 */
export function oldCopyWords(ageMs, why = null) {
  const [because, then] = NOT_CONFIRMED[why] ?? ['the world has not answered since this client started', '`look --fresh` asks again.'];
  return `Old: ${because}. What follows is how it was ${ageMs === null ? 'at some time before that' : `${ageWords(ageMs)} ago`}, and much may have changed. ${then}`;
}
